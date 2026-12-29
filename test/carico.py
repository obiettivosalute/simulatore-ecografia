"""
Prova di carico: simula N telefoni (di default 100) che giocano un caso sul database vero (Supabase).

Ogni telefono virtuale fa le stesse richieste della pagina del partecipante, con gli stessi tempi:
  - ogni 4 s legge lo stato del game (come student() -> db.current);
  - si iscrive (players) appena "entra", invia le risposte (responses) dopo aver "giocato";
  - se un invio non riesce (rete, errore 5xx) lo riprova al giro successivo, come la coda outbox;
  - a game concluso legge una volta il riepilogo (db.get), poi continua a leggere lo stato.
Il docente resta una persona vera: apre #presenta-caso-N, preme «Inizia il game» e poi «Termina game
e analisi di gruppo». Così si prova anche la pagina del proiettore con 100 iscritti.

Uso (Python 3.10+, nessuna dipendenza):
  py test/carico.py                               100 telefoni sul caso 1
  py test/carico.py --caso caso-2 --telefoni 300  margine: 300 telefoni sul caso 2
  py test/carico.py --raffica                     tutti entrano in 5 s e inviano quasi insieme
  py test/carico.py --caso caso-8                 caso 8, guidato dal docente (percorso B): stato ogni 2 s, 8 votazioni.
                                                  Il docente apre #test-b (partita non ancora iniziata) e la conduce fino al finale.
                                                  --gioco = secondi tra l'apertura del voto e l'invio (def. 3-20; raffica 1-3)
Opzioni: --arrivo S (in quanti secondi entrano tutti, def. 60), --gioco A-B (secondi di gioco, def. 45-150).

Lascia nel database un game di prova con N iscritti e N risposte: si elimina dallo Storico.
Il riepilogo finale è salvato anche in test/schermate/carico-AAAAMMGG-HHMMSS.txt.
"""
import argparse, http.client, json, os, random, re, statistics, sys, threading, time
from datetime import datetime
from pathlib import Path

QUI = Path(__file__).resolve().parent
HTML = (QUI.parent / 'index.html').read_text(encoding='utf-8')
SB_HOST = re.search(r"SB_URL='https://([^']+)'", HTML).group(1)
SB_KEY = re.search(r"SB_KEY='([^']+)'", HTML).group(1)
GSEL = 'id,case_id,status,started_at,ended_at,reveal'

ap = argparse.ArgumentParser()
ap.add_argument('--caso', default='caso-1')
ap.add_argument('--telefoni', type=int, default=100)
ap.add_argument('--arrivo', type=float, default=60)
ap.add_argument('--gioco')
ap.add_argument('--raffica', action='store_true')
ap.add_argument('--attesa-max', type=float, default=1800, help='durata massima della prova in secondi')
A = ap.parse_args()
B = A.caso in ('caso-8', 'test-b')      # guidato dal docente
if B:
    A.caso = 'test-b'
if A.raffica:
    A.arrivo, A.gioco = 5, '1-3' if B else '30-33'
A.gioco = A.gioco or ('3-20' if B else '45-150')
G_MIN, G_MAX = (float(x) for x in A.gioco.split('-'))

# ---------- il caso, letto da index.html (DEFAULT_CASES e ALT) ----------
def leggi_caso(cid):
    i = HTML.index("{id:'%s'" % cid)
    j = HTML.find("{id:'caso-", i + 5)
    blocco = HTML[i:j if j > 0 else HTML.index('];', i)]
    fin = [dict(id=m[0], g=m[1], a=m[2] or None) for m in
           re.findall(r"\{id:'(\w+)',[^{}]*?giudizio:'(\w+)'(?:,alterazione:'([^']*)')?", blocco)]
    def domanda(nome):
        m = re.search(nome + r":\{opzioni:\[(.*?)\],corretta:(\d+)\}", blocco)
        return len(re.findall(r"'(?:[^'\\]|\\.)*'", m.group(1))), int(m.group(2))
    return fin, domanda('diagnosi'), domanda('decisione')

FIN, DIAG, DEC = ([], None, None) if B else leggi_caso(A.caso)
WIN_K = dict(re.findall(r"^ (\w+):\{n:'[^']*',t:'[^']*',k:'(\w+)'", HTML, re.M))
ALT = {k: re.findall(r"'((?:[^'\\]|\\.)*)'", v) for k, v in re.findall(r"^ (\w+):\[(.*)\],?$", HTML[HTML.index('const ALT='):HTML.index('};', HTML.index('const ALT='))], re.M)}

def risposte_casuali(anon, t0):
    w = {}
    for f in FIN:
        if random.random() < .15:
            continue
        g = f['g'] if random.random() < .75 else ('alterato' if f['g'] == 'normale' else 'normale')
        a = None
        if g == 'alterato':
            a = f['a'] if f['g'] == 'alterato' and random.random() < .7 else random.choice(ALT[WIN_K[f['id']]])
        w[f['id']] = {'g': g, 'a': a}
    pick = lambda q, p: q[1] if random.random() < p else random.randrange(q[0])
    return {'t': int(time.time() * 1000), 'id': anon, 'w': w, 'd': pick(DIAG, .6), 'c': pick(DEC, .55),
            's': round(time.time() - t0) if t0 else None}

# ---------- misure ----------
LOCK = threading.Lock()
MIS = {}          # tipo -> {'ms': [...], 'ok': n, 'err': {codice: n}}
FINESTRA = []     # (istante, ms, ok) per il riepilogo ogni 10 s

def registra(tipo, ms, codice):
    ok = codice is not None and codice < 400 or codice == 409
    with LOCK:
        m = MIS.setdefault(tipo, {'ms': [], 'ok': 0, 'err': {}})
        m['ms'].append(ms)
        if ok:
            m['ok'] += 1
        else:
            m['err'][str(codice)] = m['err'].get(str(codice), 0) + 1
        FINESTRA.append((time.time(), ms, ok))

class Conn:
    """Una connessione HTTPS tenuta aperta, come fa il browser del telefono."""
    def __init__(self):
        self.c = None
    def req(self, tipo, metodo, path, corpo=None, extra=None):
        h = {'apikey': SB_KEY, 'Content-Type': 'application/json', **(extra or {})}
        dati = json.dumps(corpo).encode() if corpo is not None else None
        t = time.perf_counter()
        try:
            if self.c is None:
                finto = os.environ.get('ECOSIM_FINTO')      # solo per collaudare lo script con un server locale
                self.c = http.client.HTTPConnection(finto, timeout=20) if finto else http.client.HTTPSConnection(SB_HOST, timeout=20)
            self.c.request(metodo, path, body=dati, headers=h)
            r = self.c.getresponse()
            testo = r.read()
            codice = r.status
        except Exception as e:
            if self.c:
                self.c.close()
            self.c = None
            registra(tipo, (time.perf_counter() - t) * 1000, None)
            return None, type(e).__name__
        registra(tipo, (time.perf_counter() - t) * 1000, codice)
        return codice, testo

# ---------- telefoni ----------
STATO = {'game': None, 'fine': False}
CONTA = {'entrati': 0, 'iscritti': 0, 'inviati': 0, 'rifiutati': 0, 'riepiloghi': 0, 'riprove': 0}
ACCETTATI = set()

def conta(k, n=1):
    with LOCK:
        CONTA[k] += n

def telefono(anon, ritardo):
    time.sleep(ritardo)
    conta('entrati')
    c = Conn()
    coda = [('join', None)]
    gid = STATO['game']['id']
    t_invio = None
    visto_fine = False
    dopo_fine = 0
    while not STATO['fine']:
        inizio = time.time()
        # 1) svuota la coda (iscrizione / risposte), come sb.flush()
        while coda:
            tipo, corpo = coda[0]
            if tipo == 'join':
                cod, _ = c.req('iscrizione', 'POST', '/rest/v1/players', {'game_id': gid, 'anon_id': anon}, {'Prefer': 'return=minimal'})
            else:
                cod, _ = c.req('invio risposte', 'POST', '/rest/v1/responses',
                               {'case_id': A.caso, 'game_id': gid, 'anon_id': anon, 'payload': corpo}, {'Prefer': 'return=minimal'})
            if cod is None or cod >= 500 or cod == 429:
                conta('riprove')
                break                       # riprova al prossimo giro
            if tipo == 'join':
                conta('iscritti')
            elif cod in (200, 201):
                conta('inviati')
                with LOCK:
                    ACCETTATI.add(anon)
            elif cod == 409:
                conta('inviati')            # già registrato (come nella pagina)
            else:
                conta('rifiutati')
            coda.pop(0)
        # 2) legge lo stato del game, come db.current()
        cod, testo = c.req('stato del game', 'GET', f'/rest/v1/games?case_id=eq.{A.caso}&select={GSEL}&order=created_at.desc&limit=1')
        g = None
        if cod == 200:
            try:
                a = json.loads(testo)
                g = a[0] if a else None
            except ValueError:
                pass
        if g and g['id'] == gid:
            if g['status'] == 'running' and t_invio is None:
                t0 = datetime.fromisoformat(g['started_at']).timestamp() if g.get('started_at') else time.time()
                t_invio = time.time() + random.uniform(G_MIN, G_MAX)
                t_start = t0
            if t_invio and time.time() >= t_invio and t_invio > 0:
                coda.append(('resp', risposte_casuali(anon, t_start)))
                t_invio = -1
            if g['status'] == 'ended' and not visto_fine:
                cod, testo = c.req('riepilogo finale', 'GET', f'/rest/v1/games?id=eq.{gid}&select=*')
                if cod == 200:
                    visto_fine = True
                    conta('riepiloghi')
            if visto_fine:
                dopo_fine += 1
                if dopo_fine >= 5:          # ancora 20 s di lettura dello stato, poi il telefono "si chiude"
                    break
        time.sleep(max(0.0, 4 - (time.time() - inizio) + random.uniform(-0.3, 0.3)))  # mai negativa (16/12: 31 telefoni virtuali si fermavano qui)

# ---------- caso 8, guidato dal docente ----------
def leggi_b():
    i = HTML.index('const TBQ={'); blocco = HTML[i:HTML.index('const TBS=', i)]
    dom = {}
    for m in re.finditer(r"^ (\d):\{t:.*?,o:\[(.*?)\],c:(null|\d)", blocco, re.M):
        dom[int(m[1])] = (len(re.findall(r"'(?:[^'\\]|\\.)*'", m[2])), None if m[3] == 'null' else int(m[3]))
    i = HTML.index('const TBS='); scene = [None]
    for riga in HTML[i:HTML.index('const tbL=', i)].split('\n')[1:]:
        scene += [int(x) if x else None for x in re.findall(r"\{(?:q:(\d)|et:|k:)", riga)]
    return dom, scene

DOM, SCENE = leggi_b() if B else ({}, [])
VOTI = {}        # (domanda, id) -> (risposta, sicurezza) accettati dal database
VISTO = {}       # (scena, fase) -> [istanti in cui ogni telefono l'ha vista]

def telefono_b(anon, ritardo):
    time.sleep(ritardo)
    conta('entrati')
    c, gid, coda, visti, dopo, g = Conn(), STATO['game']['id'], [('iscrizione', anon, None)], set(), 0, None
    quando, votato = {}, set()
    def flush():
        while coda:
            tipo, aid, corpo = coda[0]
            if tipo == 'iscrizione':
                cod, _ = c.req(tipo, 'POST', '/rest/v1/players', {'game_id': gid, 'anon_id': aid}, {'Prefer': 'return=minimal'})
            else:
                cod, _ = c.req(tipo, 'POST', '/rest/v1/responses', {'case_id': 'test-b', 'game_id': gid, 'anon_id': aid, 'payload': corpo}, {'Prefer': 'return=minimal'})
            if cod is None or cod >= 500 or cod == 429:
                conta('riprove'); return
            if tipo == 'iscrizione':
                conta('iscritti')
            elif cod in (200, 201, 409):
                conta('inviati')
                with LOCK:
                    VOTI[corpo['q'], anon] = (corpo['a'], corpo['s'])
            else:
                conta('rifiutati')
            coda.pop(0)
    prossimo = time.time()
    while not STATO['fine']:
        flush()
        if g is not None and g['status'] == 'ended':     # a partita conclusa la pagina controlla solo se ce n'è una nuova
            c.req('stato (conclusa)', 'GET', f'/rest/v1/games?case_id=eq.test-b&select={GSEL}&order=created_at.desc&limit=1')
            dopo += 1
            if dopo >= 5:
                return
        else:
            cod, testo = c.req('stato del game', 'GET', f'/rest/v1/games?id=eq.{gid}&select=*')
            if cod == 200:
                a = json.loads(testo)
                g = a[0] if a else g
                L = (g or {}).get('summary') or {}
                if L and (L.get('i'), L.get('fase')) not in visti:
                    visti.add((L.get('i'), L.get('fase')))
                    with LOCK:
                        VISTO.setdefault((L['i'], L['fase']), []).append(time.time())
                if g['status'] == 'ended':
                    conta('riepiloghi')
                q = SCENE[L['i']] if L and L['i'] < len(SCENE) else None
                if q and L['fase'] == 'aperta' and q not in quando:
                    quando[q] = time.time() + random.uniform(G_MIN, G_MAX)
                aperta = q if q and L['fase'] == 'aperta' else None
        # tra una lettura e l'altra il partecipante può votare (l'invio parte subito, come nella pagina)
        prossimo = max(prossimo + 2, time.time())
        while time.time() < prossimo and not STATO['fine']:
            if g and g['status'] == 'running' and aperta and aperta not in votato and time.time() >= quando[aperta]:
                n, giusta = DOM[aperta]
                r = giusta if giusta is not None and random.random() < .6 else random.randrange(n)
                votato.add(aperta)
                coda.append(('voto', f'{anon}#{aperta}', {'id': anon, 'q': aperta, 'a': r, 's': random.randint(1, 3)}))
                flush()
            time.sleep(min(.2, max(0.01, prossimo - time.time())))

def verifica_b(sm):
    righe, ok = [], bool(sm.get('lb')) and not sm.get('stop')
    es = sm.get('es') or {}
    for n, (k, giusta) in DOM.items():
        v = [x for (q, _), x in VOTI.items() if q == n]
        cnt = [sum(1 for a, _ in v if a == i) for i in range(k)]
        e = es.get(str(n)) or {}
        bene = e.get('cnt') == cnt
        ok &= bene and len(v) == A.telefoni
        righe.append(f'  domanda {n}: voti accettati {len(v):3d}/{A.telefoni}, contati dal docente {e.get("n", 0):3d}  ' + ('uguali' if bene else f'DIVERSI (attesi {cnt}, contati {e.get("cnt")})'))
    att = {}
    for (q, i), (a, s) in VOTI.items():
        g = DOM[q][1]
        att[i] = att.get(i, 0) + (0 if g is None else s if a == g else -s)
    lb = {r['id']: r['s'] for r in sm.get('lb') or []}
    ok &= lb == att
    righe.append(f'Classifica: {len(lb)} righe, ' + ('punti tutti esatti' if lb == att else f'DIVERSA da quella attesa ({len(att)} telefoni; differenze {sum(1 for i in set(att) | set(lb) if att.get(i) != lb.get(i))})'))
    sc = sorted(max(t) - min(t) for t in VISTO.values() if len(t) > A.telefoni * .8)
    if sc:
        righe.append(f'Cambio di schermata: tra il primo e l\'ultimo telefono passano in mediana {statistics.median(sc):.1f} s, al massimo {sc[-1]:.1f} s')
    return righe, ok

def perc(v, p):
    if not v:
        return 0
    v = sorted(v)
    return v[min(len(v) - 1, int(round(p / 100 * (len(v) - 1))))]

def main():
    random.seed()
    print(f'Prova di carico: {A.telefoni} telefoni sul {A.caso} ({len(FIN)} punti), database {SB_HOST}')
    c = Conn()
    print('Cerco il game del caso in sala d\'attesa o in corso…')
    t_cerca = time.time()
    while True:
        cod, testo = c.req('stato del game', 'GET', f'/rest/v1/games?case_id=eq.{A.caso}&select={GSEL}&order=created_at.desc&limit=1')
        a = json.loads(testo) if cod == 200 else []
        if a and a[0]['status'] in (('lobby',) if B else ('lobby', 'running')):      # caso 8: mai entrare in una partita già avviata
            STATO['game'] = a[0]
            break
        if time.time() - t_cerca > 600:
            print('Nessun game aperto da 10 minuti: esco.'); return 2
        if int(time.time() - t_cerca) % 30 < 3:
            print('  apri il caso 8: deve essere sulla pagina con regole e QR; se la partita è già avviata premi «Ferma e ricomincia»…' if B else
                  f'  nessun game aperto: apri #presenta-{A.caso} e premi «Nuovo game» se serve…', flush=True)
        time.sleep(3)
    gid = STATO['game']['id']
    MIS.clear(); FINESTRA.clear()
    print(f'Game {gid} (stato: {STATO["game"]["status"]}). I telefoni entrano in {A.arrivo:.0f} s.')
    print('Sul proiettore: ' + ('premi «Inizia» e conduci la partita fino al finale.' if B else 'quando vuoi premi «Inizia il game»; quando hanno inviato tutti, «Termina game e analisi di gruppo».') + '\n', flush=True)
    ids = set()
    while len(ids) < A.telefoni:
        L = 'ABCDEFGHJKLMNPRSTUVWXYZ'
        ids.add(random.choice(L) + random.choice(L) + '-' + str(random.randint(1000, 9999)))
    th = [threading.Thread(target=telefono_b if B else telefono, args=(a, random.uniform(0, A.arrivo)), daemon=True) for a in ids]
    t0 = time.time()
    for t in th:
        t.start()
    ultimo = 0
    while any(t.is_alive() for t in th):
        time.sleep(1)
        if time.time() - t0 > A.attesa_max:
            print('Tempo massimo raggiunto: chiudo.'); STATO['fine'] = True; break
        if time.time() - ultimo >= 10:
            ultimo = time.time()
            with LOCK:
                rec = [x for x in FINESTRA if x[0] > ultimo - 10]
                FINESTRA[:] = rec
                ms = [x[1] for x in rec]
                err = sum(1 for x in rec if not x[2])
                cc = dict(CONTA)
            st = STATO['game']
            print(f'{int(time.time() - t0):4d}s  entrati {cc["entrati"]:3d}  iscritti {cc["iscritti"]:3d}  inviati {cc["inviati"]:3d}  '
                  f'riepiloghi {cc["riepiloghi"]:3d} | {len(rec) / 10:5.1f} rich/s  mediana {perc(ms, 50):4.0f} ms  '
                  f'p95 {perc(ms, 95):5.0f} ms  max {max(ms or [0]):5.0f} ms  errori {err}', flush=True)
    STATO['fine'] = True
    durata = time.time() - t0

    # ---------- verifica sul database: il riepilogo scritto dal docente contiene tutti? ----------
    for _ in range(4):                    # connessione nuova: quella iniziale, ferma da minuti, può essere stata chiusa dal server (29/12)
        cod, testo = Conn().req('verifica', 'GET', f'/rest/v1/games?id=eq.{gid}&select=status,partecipanti,summary')
        if cod == 200:
            break
        time.sleep(2)
    if cod != 200:
        print('ATTENZIONE: riepilogo non letto dal database, la verifica qui sotto non vale.')
    g = json.loads(testo)[0] if cod == 200 else {}
    sm = g.get('summary') or {}
    in_cl = {r['id'] for r in sm.get('lb', [])}
    mancanti = sorted(ACCETTATI - in_cl)

    righe = [f'Prova di carico del {datetime.now():%d/%m/%Y %H:%M}: {A.telefoni} telefoni, {A.caso}, game {gid}',
             f'Durata {durata / 60:.1f} min; ingresso in {A.arrivo:.0f} s; gioco {G_MIN:.0f}-{G_MAX:.0f} s' + (' (raffica)' if A.raffica else ''), '',
             f'{"richiesta":18s} {"n":>6s} {"ok":>6s} {"mediana":>8s} {"p95":>7s} {"p99":>7s} {"max":>7s}  errori']
    for k, m in MIS.items():
        if k == 'verifica':
            continue
        v = m['ms']
        righe.append(f'{k:18s} {len(v):6d} {m["ok"]:6d} {statistics.median(v):6.0f}ms {perc(v, 95):5.0f}ms {perc(v, 99):5.0f}ms {max(v):5.0f}ms  '
                     + (', '.join(f'{c}×{n}' for c, n in m['err'].items()) or 'nessuno'))
    righe += ['', f'Iscritti {CONTA["iscritti"]}/{A.telefoni}, risposte registrate {CONTA["inviati"]}/{A.telefoni * (len(DOM) if B else 1)}, '
                  f'rifiutate {CONTA["rifiutati"]}, invii ripetuti dopo un errore {CONTA["riprove"]}, riepiloghi letti {CONTA["riepiloghi"]}',
              f'Game sul database: stato {g.get("status")}, partecipanti {g.get("partecipanti")}, '
              f'risposte nel riepilogo {sm.get("n")}, righe in classifica {len(in_cl)}',
              'Classifica completa: sì' if sm and not mancanti else
              ('Riepilogo non ancora scritto (game non concluso)' if not sm else f'MANCANO in classifica {len(mancanti)}: {", ".join(mancanti[:20])}')]
    if B:
        righe = righe[:-2] + [f'Game sul database: stato {g.get("status")}, partecipanti {g.get("partecipanti")}' + (', INTERROTTA' if sm.get('stop') else '')]
        extra, bene = verifica_b(sm)
        righe += extra
    rep = '\n'.join(righe)
    print('\n' + rep)
    out = QUI / 'schermate'
    out.mkdir(exist_ok=True)
    (out / f'carico-{datetime.now():%Y%m%d-%H%M%S}.txt').write_text(rep, encoding='utf-8')
    if B:
        return 0 if bene and CONTA['rifiutati'] == 0 and CONTA['iscritti'] == A.telefoni else 1
    return 0 if sm and not mancanti and CONTA['rifiutati'] == 0 else 1

if __name__ == '__main__':
    sys.exit(main())
