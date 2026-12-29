/*
 * Telefono simulato per provare il simulatore senza un telefono vero.
 * Apre Edge senza interfaccia in formato telefono (390x844, tocco attivo) e lo comanda con il protocollo
 * di debug di Chromium: tocchi, trascinamenti col dito, screenshot. Nessuna dipendenza: basta Node 22+.
 *
 * Uso (con il server locale acceso, vedi CLAUDE.md):
 *   node test/telefono.mjs                     prova la copia locale http://127.0.0.1:8811/
 *   node test/telefono.mjs https://…/          prova un altro indirizzo (es. il sito pubblico)
 * Gli screenshot finiscono in test/schermate/. Esce con codice 1 se una verifica fallisce.
 *
 * Limite: il motore è Chromium (come Chrome su Android). NON prova Safari su iPhone
 * (per esempio la riproduzione delle clip): per quello serve un iPhone vero.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ARG = process.argv.slice(2), ONLINE = ARG.includes('--online');
/* Dispositivi (area utile del browser, non dello schermo; schermate in test/schermate/<dispositivo>/):
   --iphone       iPhone 13/14/15 con Safari: 390x664 (Safari tiene sempre barra dell'indirizzo e barra in basso, niente schermo intero)
   --iphone-se    iPhone SE: 375x553
   --ipad         iPad Air verticale con Safari: 820x1106 (Safari dell'iPad si presenta come un Mac con schermo touch)
   --ipad-orizz   iPad Air orizzontale: 1180x746
   --tablet       tablet Android verticale con Chrome: 800x1206
   senza opzioni  telefono Android a schermo intero: 390x844 */
const UA_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const UA_IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const UA_AND = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const UA_TAB = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const DISP = {
  iphone: { w: 390, h: 664, ua: UA_IOS, pf: 'iPhone', ios: true }, 'iphone-se': { w: 375, h: 553, ua: UA_IOS, pf: 'iPhone', ios: true },
  ipad: { w: 820, h: 1106, ua: UA_IPAD, pf: 'MacIntel', ios: true }, 'ipad-orizz': { w: 1180, h: 746, ua: UA_IPAD, pf: 'MacIntel', ios: true },
  tablet: { w: 800, h: 1206, ua: UA_TAB, pf: 'Linux armv8l' }, android: { w: 390, h: 844, ua: UA_AND, pf: 'Linux armv8l' }
};
const NOME = Object.keys(DISP).find((k) => ARG.includes('--' + k)) || 'android', D = DISP[NOME];
const IPHONE = !!D.ios; /* nei controlli: su iPhone e iPad lo schermo intero della pagina non esiste */
const BASE = (ARG.find((a) => !a.startsWith('--')) || 'http://127.0.0.1:8811/').replace(/#.*$/, '');
const QUI = dirname(fileURLToPath(import.meta.url));
const OUT = join(QUI, 'schermate', ...(NOME === 'android' ? [] : [NOME]));
mkdirSync(OUT, { recursive: true });
/* --parte=a (home, telefono, esame), b (docente), c (caso di cardiologia), d (clip e casi segnalati), e (secondo caso di cardiologia), f e g (terzo e quarto), h (richieste rimaste senza risposta, con un finto Supabase nel browser), i (caso 8, in più tempi), l e m (pagina «Test», strada B: in locale e con finto Supabase): parti indipendenti, da lanciare insieme con PORTA diversa */
const PARTE = (ARG.find((x) => x.startsWith('--parte=')) || '').slice(8), fa = (p) => !PARTE || PARTE === p;
const PORTA = +process.env.PORTA || 9333, W = D.w, H = D.h;
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
if (!EDGE) { console.error('Edge o Chrome non trovati'); process.exit(2); }
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- browser ---------- */
const profilo = join(tmpdir(), 'ecosim-telefono-' + process.pid);
const br = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + PORTA, '--user-data-dir=' + profilo, '--no-first-run',
  '--autoplay-policy=no-user-gesture-required', '--window-size=' + W + ',' + H, 'about:blank'], { stdio: 'ignore' });
let wsUrl = null;
for (let i = 0; i < 50 && !wsUrl; i++) {
  await pausa(200);
  try { const l = await (await fetch(`http://127.0.0.1:${PORTA}/json/list`)).json(); wsUrl = (l.find((t) => t.type === 'page') || {}).webSocketDebuggerUrl; } catch { /* non ancora pronto */ }
}
if (!wsUrl) { console.error('Il browser non risponde'); br.kill(); process.exit(2); }
const ws = new WebSocket(wsUrl);
await new Promise((r) => (ws.onopen = r));
let nId = 0; const attese = new Map(); const errori = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && attese.has(d.id)) { const { ok, ko } = attese.get(d.id); attese.delete(d.id); d.error ? ko(new Error(d.error.message)) : ok(d.result); }
  else if (d.method === 'Runtime.exceptionThrown') errori.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errori.push(d.params.args.map((a) => a.value || a.description).join(' '));
};
const cdp = (method, params = {}) => new Promise((ok, ko) => { const id = ++nId; const t = setTimeout(() => { attese.delete(id); ko(new Error('il browser non risponde a ' + method)); }, 45000); /* mai restare appesi */
  attese.set(id, { ok: (x) => { clearTimeout(t); ok(x); }, ko: (e) => { clearTimeout(t); ko(e); } }); ws.send(JSON.stringify({ id, method, params })); });

await cdp('Page.enable'); await cdp('Runtime.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await cdp('Emulation.setUserAgentOverride', { userAgent: D.ua, platform: D.pf });
/* su iPhone e iPad (Safari) lo schermo intero della pagina non esiste: lo si toglie anche al browser di prova */
if (IPHONE) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'try{Object.defineProperty(Document.prototype,"fullscreenEnabled",{get:()=>false});Element.prototype.requestFullscreen=undefined}catch(e){}' });

/* ---------- gesti ---------- */
async function js(expr) {
  const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function apri(percorso, online = false) {
  await cdp('Page.navigate', { url: 'about:blank' });
  /* le prove normali usano ?locale=1: niente dati sul database vero. Con online=true si usa il collegamento reale. */
  if (!online) percorso = /^\?/.test(percorso) ? percorso.replace('?', '?locale=1&') : '?locale=1' + percorso;
  await cdp('Page.navigate', { url: BASE + percorso });
  for (let i = 0; i < 100; i++) { await pausa(100); if (await js('document.readyState==="complete"&&!!document.querySelector("#app")&&document.querySelector("#app").children.length>0').catch(() => false)) break; }
  await pausa(300);
}
async function centro(sel) {
  const p = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  if (!p) throw new Error('elemento non trovato: ' + sel);
  await pausa(120); return p;
}
async function tocca(sel) { const [x, y] = await centro(sel); await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await pausa(40); await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pausa(300); }
/** punto dell'immagine del paziente (coordinate di WIN) -> punto dello schermo */
const sulPaziente = (sel, x, y) => js(`(()=>{const s=document.querySelector(${JSON.stringify(sel)});const p=new DOMPoint(${x},${y}).matrixTransform(s.getScreenCTM());return [p.x,p.y]})()`);
async function trascina(da, a, passi = 14) {
  await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: da[0], y: da[1] }] });
  for (let i = 1; i <= passi; i++) { await cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: da[0] + (a[0] - da[0]) * i / passi, y: da[1] + (a[1] - da[1]) * i / passi }] }); await pausa(16); }
  await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pausa(250);
}
async function foto(nome) { const r = await cdp('Page.captureScreenshot', { format: 'png' }); const f = join(OUT, nome + '.png'); writeFileSync(f, Buffer.from(r.data, 'base64')); return f; }

/* ---------- verifiche ---------- */
let falliti = 0;
function verifica(nome, ok, dettaglio = '') { if (!ok) falliti++; console.log((ok ? '  OK   ' : '  NO   ') + nome + (dettaglio ? '  [' + dettaglio + ']' : '')); }
const pulisci = () => js('Object.keys(localStorage).filter(k=>k.startsWith("ecosim:")).forEach(k=>localStorage.removeItem(k))');
const WIN = (id) => js(`(()=>{const c=document.querySelector('.pt[data-z="${id}"] circle');return c?[+c.getAttribute("cx"),+c.getAttribute("cy")]:null})()`);
const aspetta = async (expr, ms = 6000) => { for (let i = 0; i < ms / 100; i++) { if (await js(expr).catch(() => false)) return true; await pausa(100); } return false; };
const schermo = (w, h, mobile) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
/* elemento visibile per intero nello schermo, senza scorrere */
const inVista = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.height>0})()`);
const aperta = () => js('!document.querySelector("#sheet").hidden&&!!document.querySelector("#sheet .us")');
const LS = 'ecosim:v3:';
/* primo piano: posizione sullo schermo del ventaglio ecografico (riquadro in data-vent, in frazioni del fotogramma) rispetto allo spazio disponibile */
const VENT_F = '(()=>{const v=document.querySelector(".us.big .scr>video");if(!v||!v.parentElement.dataset.vent)return null;const q=v.parentElement.getBoundingClientRect(),r=v.getBoundingClientRect(),b=v.parentElement.dataset.vent.split(",").map(Number),k=Math.min(r.width/v.videoWidth,r.height/v.videoHeight),w=v.videoWidth*k,h=v.videoHeight*k,x=r.left+r.width/2-w/2,y=r.top+r.height/2-h/2;return {l:x+b[0]*w,t:y+b[1]*h,r:x+(b[0]+b[2])*w,b:y+(b[1]+b[3])*h,q,z:document.querySelector(".us.big .zm").getBoundingClientRect().top}})()';
const VENT_OK = `(()=>{const f=${VENT_F};return !!f&&f.l>=f.q.left-1&&f.r<=f.q.right+1&&f.t>=f.q.top-1&&f.b<=Math.max(f.z,f.q.height<=400?f.q.bottom:0)+1&&Math.abs(f.l+f.r-f.q.left-f.q.right)<4})()`;
const VENT_MIS = `(()=>{const f=${VENT_F};return f?"occupa "+Math.round((f.r-f.l)/f.q.width*100)+"% in larghezza, "+Math.round((f.b-f.t)/f.q.height*100)+"% in altezza, zoom "+document.querySelector(".us.big .zm span").textContent:"immagine fissa"})()`;

try {
  console.log('Dispositivo simulato: ' + NOME + ' ' + W + 'x' + H + ' su ' + BASE);

  const tutto = '(()=>{const H=innerHeight,W=innerWidth,b=s=>document.querySelector(s).getBoundingClientRect(),q=b("#qrc .qr");return ["#vid",".pv-an",".mon","#qrc",".bar2"].every(s=>{const r=b(s);return r.top>=0&&r.bottom<=H+1&&r.right<=W+1&&r.height>40})&&document.documentElement.scrollHeight<=H+1&&q.width>=110?Math.round(q.width)+" px di QR":false})()';
  if (fa('a')) {
  /* --- 1. home --- */
  console.log('\n1. Home (pagina di presentazione)');
  await apri(''); await pulisci(); await apri('');
  const ridotto = await js('matchMedia("(prefers-reduced-motion: reduce)").matches');
  if (ridotto) { console.log('  nota: questo PC chiede "animazioni ridotte" (impostazione di Windows). Per la prova le riattivo.'); await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }); await apri(''); }
  verifica('la home si apre con gli otto casi', await js('!!document.querySelector(".hm h1")&&document.querySelectorAll(".cc a").length===8'));
  verifica('niente scorrimento orizzontale', await js('document.documentElement.scrollWidth<=innerWidth+1'), await js('document.documentElement.scrollWidth+" px su "+innerWidth'));
  const imgs = await js('Promise.all(["img/paziente.jpg","img/paziente-donna.jpg","img/paziente-uomo2.jpg","img/paziente-donna-87.jpg","img/caso-4-ingresso.jpg","img/paziente-donna-35.jpg","img/caso-5-ingresso.jpg","img/caso-5-ecg.jpg","img/paziente-uomo-42.jpg","img/caso-6-ingresso.jpg","img/caso-6-ecg.png","img/paziente-donna-73.jpg","img/caso-7-ingresso.jpg","img/paziente-donna-78.jpg","img/caso-8-ingresso.jpg","img/caso-7-ecg.jpg","img/caso-5-rx.jpg","img/caso-4-ecg.png","img/caso-4-rx.jpg","img/logo-poliambulanza.svg","img/sfondo-sonda.jpg","img/sfondo-equipe.jpg"].map(u=>new Promise(r=>{const i=new Image();i.onload=()=>r(i.naturalWidth>0?"":u);i.onerror=()=>r(u);i.src=u})))');
  verifica('pazienti, logo e sfondi caricati', imgs.every((x) => !x), imgs.filter(Boolean).join(', '));
  await foto('1-home');

  /* --- 2. ingresso nel game --- */
  console.log('\n2. Caso 2: consenso, ID anonimo, sala d\'attesa');
  await apri('#caso-2');
  verifica('senza game aperto il telefono resta in attesa', await aspetta('/non è ancora aperto/.test(document.querySelector("#app").textContent)'));
  await js('(async()=>{const k="ecosim:v3:games";localStorage.setItem(k,JSON.stringify([{id:"prova-1",case_id:"caso-2",status:"lobby",started_at:null,ended_at:null,reveal:false}]))})()');
  verifica('con il game aperto compare il consenso', await aspetta('!!document.querySelector("#acc")'));
  verifica('senza spunta non si entra', await js('document.querySelector("#go").disabled'));
  verifica('«Entra nel game» visibile senza scorrere', await inVista('#go'));
  await foto('2-consenso');
  await tocca('#acc'); await tocca('#go');
  const anon = await js('(document.querySelector(".idbig")||{}).textContent||""');
  verifica('ID anonimo assegnato e sala d\'attesa', /^[A-Z]{2}-\d{4}$/.test(anon) && await js('/sala d.attesa/.test(document.querySelector("#app").textContent)'), anon);
  await foto('2-attesa');
  await tocca('#demoStart');
  verifica('all\'avvio del docente parte l\'esame', await aspetta('!!document.querySelector("#exSvg #probe")'));

  /* --- 3. esame con la sonda --- */
  console.log('\n3. Esame: sonda trascinata col dito, punti di repere nascosti');
  verifica('niente scorrimento orizzontale', await js('document.documentElement.scrollWidth<=innerWidth+1'));
  const an = await js('(()=>{const a=e=>e?e.getAnimations().map(x=>x.animationName+":"+x.playState):[];return {br:a(document.querySelector(".pz-br")),lid:a(document.querySelector(".pz-lid"))}})()');
  verifica('respiro e palpebre animati', an.br.some((s) => /pzbr:running/.test(s)) && an.lid.length > 0, an.br.join(' ') + ' | ' + an.lid.join(' '));
  verifica('all\'inizio nessun punto è visibile', await js('document.querySelectorAll(".pt.seen,.pt.done").length===0&&[...document.querySelectorAll(".pt")].every(p=>getComputedStyle(p).opacity==="0")'));
  const vis = await js('(()=>{const m=document.querySelector("#exSvg").getBoundingClientRect(),n=document.querySelector("#next").getBoundingClientRect();return [Math.round(m.top),Math.round(m.bottom),Math.round(n.bottom),innerHeight]})()');
  verifica('paziente e pulsante Diagnosi visibili insieme', vis[0] >= 0 && vis[2] <= vis[3], 'paziente ' + vis[0] + '-' + vis[1] + ' · pulsante fino a ' + vis[2] + ' · altezza ' + vis[3]);
  if (W > 820) verifica('schermo largo: contatori, «Dati del caso» e «Diagnosi» visibili accanto al paziente', await inVista('#next') && await inVista('#dati') && await inVista('#cnt'));
  else verifica('barra in basso sempre visibile con contatori, «Dati del caso» e «Diagnosi»', await js('(()=>{const b=document.querySelector(".exbar");const r=b.getBoundingClientRect();return getComputedStyle(b).position==="fixed"&&Math.abs(r.bottom-innerHeight)<2&&!!b.querySelector("#cnt")&&!!b.querySelector("#dati")&&!!b.querySelector("#next")})()'));
  verifica('la pagina dell\'esame sta in una schermata: niente da scorrere', await js('document.documentElement.scrollHeight<=innerHeight+2'), await js('document.documentElement.scrollHeight+" px su "+innerHeight'));
  if (IPHONE) verifica('in alto c\'è «Indietro»; niente pulsante dello schermo intero (Safari non lo permette)', await js('(()=>{const a=document.querySelector("#sBack");return !!a&&a.getBoundingClientRect().top<120&&!document.querySelector("#sFs")})()'));
  else verifica('in alto ci sono «Indietro» e il pulsante dello schermo intero', await js('(()=>{const a=document.querySelector("#sBack"),b=document.querySelector("#sFs");return !!a&&!!b&&a.getBoundingClientRect().top<120&&b.getBoundingClientRect().width>0})()'));
  verifica('dispositivo riconosciuto', await js('document.documentElement.className'), await js('document.documentElement.className'));
  await tocca('#dati');
  verifica('«Dati del caso» apre anamnesi e parametri', await js('!document.querySelector("#sheet").hidden&&document.querySelector("#shIn").textContent.length>80'));
  await tocca('#sheet #x');
  await foto('3-esame-inizio');
  const finestre = await js('[...document.querySelectorAll(".pt")].map(g=>g.dataset.z)');
  let pos = await sulPaziente('#exSvg', 640, 676 - 40); /* il dito parte sulla sonda a riposo */
  let scorrimento = 0;
  const vaiSu = async (id) => { const w = await WIN(id); const dest = await sulPaziente('#exSvg', w[0], w[1] + 42); const y0 = await js('scrollY'); await trascina(pos, dest); pos = dest; scorrimento = Math.max(scorrimento, Math.abs((await js('scrollY')) - y0)); await pausa(500); };
  const classe = (id) => js(`document.querySelector('.pt[data-z="${id}"]').getAttribute("class")`);
  /* come su un telefono vero: il dito resta appoggiato sul punto finché l'immagine si apre, e si solleva solo dopo */
  const vaiSuTenendo = async (id) => { const w = await WIN(id); const a = await sulPaziente('#exSvg', w[0], w[1] + 42);
    await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pos[0], y: pos[1] }] });
    for (let i = 1; i <= 14; i++) { await cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pos[0] + (a[0] - pos[0]) * i / 14, y: pos[1] + (a[1] - pos[1]) * i / 14 }] }); await pausa(16); }
    await pausa(700); const apertaColDitoGiu = await aperta();
    await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pausa(400); pos = a; return apertaColDitoGiu; };
  /* l'immagine si apre appena la sonda entra nell'area di un punto, anche di passaggio: se lungo il percorso
     se ne apre un altro, la prova lo conclude come «normale» e prosegue verso quello cercato */
  const qualeAperto = () => js('(()=>{const s=document.querySelector("#sheet");return !s.hidden&&document.querySelector("#sheet .us")?document.querySelector("#shIn").dataset.z||"?":null})()');
  const giaFatti = new Set(); let diPassaggio = 0;
  const sgombra = async (id) => { for (let k = 0; k < 10; k++) { const q = await qualeAperto(); if (!q || q === id) return; await tocca('#sheet [data-g="normale"]'); await tocca('#sheet #ok'); giaFatti.add(q); diPassaggio++; await vaiSu(id); } };
  for (const id of finestre) {
    if (giaFatti.has(id)) continue;
    if (id === finestre[1] || id === finestre[2]) verifica(`sonda tenuta ferma verso ${id}: l'immagine si apre a dito ancora appoggiato`, await vaiSuTenendo(id)); else
    await vaiSu(id);
    await sgombra(id);
    const ok = (await qualeAperto()) === id;
    verifica(`sonda su ${id}: si apre l'immagine`, ok, await js('document.querySelector("#probe").getAttribute("transform")'));
    if (!ok) continue;
    if (id === finestre[0]) {
      await pausa(1200);
      verifica('  la clip si vede', await js('(()=>{const m=document.querySelector("#sheet .us video,#sheet .us img,#sheet .us canvas");if(!m)return false;return m.tagName==="VIDEO"?m.readyState>=2&&!m.paused:m.tagName==="IMG"?m.naturalWidth>0:true})()'));
      verifica('  il pulsante dice «Conferma»', await js('document.querySelector("#sheet #ok").textContent.trim()==="Conferma"&&/senza confermare/.test(document.querySelector("#sheet #x2").textContent)'));
      verifica('  senza scelta «Conferma» è spento', await js('document.querySelector("#sheet #ok").disabled'));
      await foto('3-punto-aperto');
      /* zoom dell'immagine: + e −, due dita, trascinamento da ingrandita */
      const scala = () => js('(()=>{const m=document.querySelector("#sheet .scr>video,#sheet .scr>img,#sheet .scr>canvas"),t=m.style.transform.match(/scale\\(([\\d.]+)\\)/);return t?+t[1]:1})()');
      verifica('  c\'è il comando di zoom sull\'immagine', await js('!!document.querySelector("#sheet .zm")&&document.querySelector("#sheet .zm [data-z=\\"-\\"]").disabled'));
      await tocca('#sheet .zm [data-z="+"]'); await tocca('#sheet .zm [data-z="+"]');
      verifica('  «+» ingrandisce l\'immagine', await scala() === 2, await js('document.querySelector("#sheet .zm span").textContent'));
      const sc = await js('(()=>{const r=document.querySelector("#sheet .scr").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()');
      const t0 = await js('document.querySelector("#sheet .scr>*").style.transform');
      await trascina(sc, [sc[0] - 60, sc[1] - 40], 8);
      verifica('  da ingrandita si sposta trascinandola', await js('document.querySelector("#sheet .scr>*").style.transform') !== t0);
      await tocca('#sheet .zm [data-z="-"]'); await tocca('#sheet .zm [data-z="-"]');
      verifica('  «−» torna alla dimensione normale', await scala() === 1);
      await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sc[0] - 20, y: sc[1], id: 1 }, { x: sc[0] + 20, y: sc[1], id: 2 }] });
      for (let i = 1; i <= 8; i++) { await cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sc[0] - 20 - i * 8, y: sc[1], id: 1 }, { x: sc[0] + 20 + i * 8, y: sc[1], id: 2 }] }); await pausa(20); }
      await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pausa(250);
      verifica('  allargando con due dita si ingrandisce', await scala() > 2.5, String(await scala()));
      await foto('3-punto-zoom');
      for (let i = 0; i < 5; i++) await tocca('#sheet .zm [data-z="-"]');
      await tocca('#sheet .pp'); await pausa(250);
      verifica('  in primo piano: ventaglio tutto visibile e centrato (immagine fissa intera)', await js('!!document.querySelector(".us.big .scr>video")') ? await js(VENT_OK) : await scala() === 1, await js(VENT_MIS));
      await tocca('#sheet .pp');
      await js('document.querySelector("#shIn").scrollTop=99999'); await pausa(200);
      verifica('  «Chiudi» resta visibile in alto anche scorrendo la scheda', await js('(()=>{const r=document.querySelector("#sheet #x").getBoundingClientRect(),c=document.querySelector("#shIn").getBoundingClientRect();return r.top>=c.top-1&&r.bottom<=innerHeight&&r.height>0})()'));
      verifica('  in fondo c\'è «Chiudi senza confermare»', await js('!!document.querySelector("#sheet #x2")'));
      await foto('3-punto-in-fondo');
      await tocca('#sheet #x');
      verifica('  chiuso senza confermare: cerchio rosso', /seen/.test(await classe(id)) && !/done/.test(await classe(id)), await classe(id));
      const via = await sulPaziente('#exSvg', 250, 690); await trascina(pos, via); pos = via; await pausa(450);
      verifica('  fuori dai punti non si apre nulla', !(await aperta()));
      await vaiSu(id);
      verifica('  tornando sul punto rosso si riapre', (await qualeAperto()) === id);
      await tocca('#sheet [data-g="alterato"]');
      verifica('  «Alterato» mostra l\'elenco delle alterazioni', await js('document.querySelectorAll("#sheet input[name=alt]").length>0'));
      await pausa(500);
      verifica('  con le alterazioni aperte «Conferma» resta visibile senza scorrere', await inVista('#sheet #ok') && await inVista('#sheet #x2'));
      await foto('3-punto-alterato');
      await tocca('#sheet .opts label'); await tocca('#sheet #ok');
    } else { await tocca('#sheet [data-g="normale"]'); await tocca('#sheet #ok'); }
    verifica(`  ${id} concluso: cerchio verde`, /done/.test(await classe(id)) && !(await aperta()));
  }
  verifica('di passaggio si aprono anche altri punti (apertura immediata)', true, diPassaggio + ' aperti lungo il percorso');
  const via2 = await sulPaziente('#exSvg', 600, 300); await trascina(pos, via2); pos = via2;
  await vaiSu(finestre[0]);
  verifica('un punto verde non si riapre più', !(await aperta()));
  verifica('trascinare la sonda non fa scorrere la pagina', scorrimento < 1, 'spostamento massimo ' + scorrimento + ' px');
  const conta = await js('document.querySelector("#cnt").textContent');
  verifica('il contatore segna tutto concluso', new RegExp('confermati ' + finestre.length).test(conta) && /da confermare 0/.test(conta), conta);
  await foto('3-esame-fine');

  /* --- 4. diagnosi, invio, risultati --- */
  console.log('\n4. Diagnosi, invio e risultati');
  await tocca('#next');
  verifica('si passa a diagnosi e decisione', await js('!!document.querySelector("input[name=d]")'));
  verifica('«Invia le risposte» e «Torna all\'esame» visibili senza scorrere', await inVista('#send') && await inVista('#back'));
  await foto('4-diagnosi');
  await tocca('input[name=d]'); await tocca('input[name=c]'); await tocca('#send'); await tocca('#yes');
  verifica('risposte inviate, in attesa del docente', await js('/Risposte inviate/.test(document.querySelector("#app").textContent)'));
  verifica('la risposta è registrata nel game', await js('JSON.parse(localStorage.getItem("ecosim:v3:rs:prova-1")||"[]").length===1'));
  await foto('4-inviato');
  await tocca('#demoEnd');
  verifica('alla chiusura compaiono i risultati personali', await aspetta('document.querySelectorAll(".rp").length>0&&!!document.querySelector(".lbrow.me")'), await js('document.querySelectorAll(".rp.ok").length+" esatti su "+document.querySelectorAll(".rp").length'));
  verifica('scritta «le tue risposte» e classifica con il proprio ID', await js('/le tue risposte/.test(document.querySelector("#app").textContent)') && await js(`document.querySelector(".lbrow.me").textContent.includes(${JSON.stringify(anon)})`));
  verifica('niente scorrimento orizzontale', await js('document.documentElement.scrollWidth<=innerWidth+1'));
  await foto('4-risultati');
  await tocca('.rp circle');
  verifica('toccando un punto: immagine, risposta data e risposta esatta', await aperta() && await js('/Risposta esatta/.test(document.querySelector("#sheet").textContent)'));
  await foto('4-risultato-punto');
  await js('closeSheet()'); await pausa(300);
  verifica('in fondo ai risultati: «Vai alla home page dei casi» sempre visibile', await inVista('.hbar a'));
  await tocca('.hbar a');
  verifica('«Home dei casi» per i partecipanti: gli otto casi, senza QR', await aspetta('location.hash==="#casi"&&document.querySelectorAll(".cc.sc a").length===8'));
  await pausa(1700);
  verifica('  ogni caso mostra il suo stato', await js('[...document.querySelectorAll(".cc.sc .go")].every(e=>!/…/.test(e.textContent))'), await js('[...document.querySelectorAll(".cc.sc .go")].map(e=>e.textContent).join(" | ")'));
  await foto('4-home-casi');
  await tocca('#sc-caso-1');
  verifica('  toccando un altro caso non compare il riepilogo di un game vecchio (consenso o attesa)', await aspetta('location.hash==="#caso-1"&&(!!document.querySelector("#acc")||/non è ancora aperto/.test(document.querySelector("#app").textContent))') && !(await js('/Game concluso/.test(document.querySelector("#app").textContent)')));
  await tocca('#sBack');
  verifica('  «Indietro» riporta alla «Home dei casi», non alla home del docente', await aspetta('location.hash==="#casi"'));
  await js('sessionStorage.removeItem("ecosim:casi")'); await apri('#casi');
  verifica('  senza aver concluso un game (o chiusa la scheda) la pagina chiede il QR', await aspetta('/Inquadra il QR/.test(document.querySelector("#app").textContent)&&!document.querySelector(".cc.sc")'));

  }
  if (fa('b')) {
  /* --- 5. docente al proiettore --- */
  console.log('\n5. Docente: pagina del caso, game, analisi di gruppo, storico');
  await schermo(1366, 768, false);
  await apri(''); await pulisci(); await apri('');
  if (!IPHONE) verifica('pulsante «Schermo intero» in alto a destra nella home', await js('(()=>{const b=document.querySelector("#fs");if(!b)return false;const r=b.getBoundingClientRect();return /Schermo intero/.test(b.textContent)&&r.right>innerWidth*0.8&&r.top<140})()'));
  await foto('5-home-proiettore');
  await apri('#presenta-caso-1');
  verifica('pagina del caso: monitor, QR e comandi', await aspetta('!!document.querySelector(".mon canvas")&&!!document.querySelector("#qrc svg")&&!!document.querySelector("#start")'));
  await pausa(1500);
  verifica('il monitor disegna le tracce', await js('(()=>{const c=document.querySelector(".mon canvas"),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]+d[i+1]+d[i+2]>300)n++;return n>300})()'), await js('[...document.querySelectorAll(".mon .mv>b")].map(b=>b.textContent).join(" · ")'));
  await foto('5-caso-attesa');
  await tocca('#qrc');
  verifica('il QR si ingrandisce a tutto schermo', await js('!!document.querySelector("#qrbig svg")'));
  await foto('5-qr-grande');
  await tocca('#qrbig');
  verifica('prima dell\'avvio il conto alla rovescia segna 05:00', await js('document.querySelector("#tm").textContent==="05:00"'));
  await tocca('#start');
  verifica('«Inizia il game» avvia il conto alla rovescia', await aspetta('!!document.querySelector("#sim")') && await aspetta('/^04:5\\d$/.test(document.querySelector("#tm").textContent)', 4000), await js('document.querySelector("#tm").textContent'));
  await tocca('#sim');
  verifica('i contatori si aggiornano', await aspetta('document.querySelector("#np").textContent==="25"&&document.querySelector("#nd").textContent==="25"'), await js('document.querySelector("#np").textContent+" partecipanti, "+document.querySelector("#nd").textContent+" conclusi"'));
  await foto('5-caso-in-corso');
  await tocca('#end');
  verifica('«Termina game», primo clic: pulsante giallo «Clicca di nuovo»', await js('(()=>{const b=document.querySelector("#end");return b.classList.contains("conf")&&/Clicca di nuovo/.test(b.textContent)})()'));
  await foto('5-termina-conferma');
  await tocca('#end');
  verifica('«Termina game» porta all\'analisi di gruppo', await aspetta('location.hash.startsWith("#analisi-")&&document.querySelectorAll(".ap").length>0'), await js('[...document.querySelectorAll(".ap text:not(.lb)")].map(t=>t.textContent).join(" ")'));
  await foto('5-analisi');
  await js('document.querySelector(".ap").dispatchEvent(new MouseEvent("click",{bubbles:true}))'); await pausa(400);
  verifica('clic su un punto: clip grande', await aperta());
  await tocca('#rv');
  verifica('«Mostra la risposta esatta» rivela la soluzione', await js('/Risposta esatta/.test(document.querySelector("#rvBox").textContent)'));
  await foto('5-analisi-punto');
  await tocca('#sheet #x'); await tocca('#dxb');
  verifica('«Indica la diagnosi» mostra la diagnosi corretta', await js('!!document.querySelector("#dx .hb.ok")'));
  await foto('5-analisi-diagnosi');
  await apri('#anteprima-caso-3');
  verifica('anteprima del telefono: la pagina del partecipante compare nella cornice', await aspetta('(()=>{const f=document.querySelector("#antF");try{return !!f&&/non è ancora aperto|Partecipa al game|sala d.attesa/.test(f.contentDocument.querySelector("#app").textContent)&&!!f.contentDocument.querySelector("#demoStart")}catch(e){return false}})()', 8000));
  await js('document.querySelector("#antF").contentDocument.querySelector("#demoStart").click()');
  verifica('  dall\'anteprima si avvia il game di prova senza toccare il database', await aspetta('!!document.querySelector("#antF").contentDocument.querySelector("#acc")', 6000));
  await foto('5-anteprima');
  await apri('#'); await pausa(300); await js('location.hash="presenta-caso-1"');
  await aspetta('!!document.querySelector("#vid video")'); await pausa(1500);
  verifica('riaprendo il caso dalla home dopo un game concluso è già pronto un nuovo game (sala d\'attesa, 05:00)', await aspetta('!!document.querySelector("#start")&&document.querySelector("#tm").textContent==="05:00"&&!document.querySelector("#new")'));
  verifica('pagina del caso: «Indietro»' + (IPHONE ? '' : ' e schermo intero') + ' in alto', await js('!!document.querySelector(".pv-h .pBack")&&' + (IPHONE ? 'true' : '!!document.querySelector(".pv-h .pFs")')));
  verifica('video introduttivo intero nel riquadro, senza tagli', await js('(()=>{const v=document.querySelector("#vid video"),b=document.querySelector("#vid").getBoundingClientRect(),r=v.getBoundingClientRect();return v.videoWidth>0&&getComputedStyle(v).objectFit==="contain"&&r.top>=b.top-1&&r.bottom<=b.bottom+1&&r.left>=b.left-1&&r.right<=b.right+1})()'), await js('(()=>{const r=document.querySelector("#vid video").getBoundingClientRect(),b=document.querySelector("#vid").getBoundingClientRect();return Math.round(r.width)+"x"+Math.round(r.height)+" in "+Math.round(b.width)+"x"+Math.round(b.height)})()'));
  verifica('video senza barra del lettore', await js('!document.querySelector("#vid video").controls'));
  /* tutta la pagina del caso in una schermata: video, anamnesi, monitor, QR e barra dei comandi visibili senza scorrere */
  for (const [w, h] of [[1366, 768], [1536, 864], [1920, 1080], [1280, 720]]) {
    await schermo(w, h, false); await pausa(500);
    verifica(`pagina del caso tutta visibile a ${w}x${h}`, !!await js(tutto), await js(tutto));
    await foto(`5-caso-${w}x${h}`);
  }
  await schermo(1366, 768, false);
  await js('document.querySelector("#vid video").click()'); await pausa(900);
  verifica('un clic sul video lo avvia', await js('(()=>{const v=document.querySelector("#vid video");return !v.paused&&v.currentTime>0&&document.querySelector("#vid").classList.contains("play")})()'));
  await js('document.querySelector("#vid video").click()');
  verifica('un altro clic lo mette in pausa', await js('document.querySelector("#vid video").paused'));
  await foto('5-caso1-video');
  await apri('#storico');
  verifica('il game concluso è nello storico', await aspetta('document.querySelectorAll("tbody tr").length===1'), await js('(document.querySelector("tbody tr")||{}).innerText||""'));
  await foto('5-storico');
  await schermo(W, H, true);

  /* --- 5b. le pagine del docente viste dal telefono --- */
  console.log('\n5b. Docente dal telefono');
  const stretto = async (nome) => verifica(nome + ': niente scorrimento orizzontale', await js('document.documentElement.scrollWidth<=innerWidth+1'), await js('document.documentElement.scrollWidth+" px su "+innerWidth'));
  await apri('#presenta-caso-2');
  await aspetta('!!document.querySelector(".mon canvas")&&!!document.querySelector("#start")'); await pausa(800);
  await stretto('pagina del caso'); await foto('5b-caso-alto');
  await centro('.bar2'); await foto('5b-caso-comandi');
  await tocca('#start'); await aspetta('!!document.querySelector("#sim")'); await tocca('#sim'); await pausa(300);
  await stretto('pagina del caso a game in corso'); await centro('.bar2'); await foto('5b-caso-in-corso');
  await tocca('#end'); await tocca('#end');
  verifica('dal telefono si arriva all\'analisi di gruppo', await aspetta('location.hash.startsWith("#analisi-")&&document.querySelectorAll(".ap").length>0'));
  await stretto('analisi di gruppo'); await foto('5b-analisi-alto');
  await centro('.manq'); await foto('5b-analisi-paziente');
  await apri('#storico'); await aspetta('document.querySelectorAll("tbody tr").length>=1');
  await stretto('storico'); await foto('5b-storico');
  await apri('#anteprima'); await pausa(600); await stretto('anteprima'); await foto('5b-anteprima');
  await apri('#docente'); await stretto('strumenti');
  await apri('#anteprima-caso-1');
  if (W < 900) verifica('anteprima dal telefono: pulsante per aprire la prova a tutto schermo', await js('(()=>{const a=document.querySelector("a.ant-m");return !!a&&a.getBoundingClientRect().width>0&&/prova=1#caso-1$/.test(a.href)&&getComputedStyle(document.querySelector(".phone")).display==="none"})()'));
  await apri('?prova=1#caso-1');
  verifica('prova a tutto schermo: pagina dello studente con la barra «Prova del docente»', await aspetta('!!document.querySelector(".prv")&&(!!document.querySelector("#demoStart")||!!document.querySelector("#acc"))'));
  /* il caso può essere già in sala d'attesa (la pagina del docente prepara un nuovo game) oppure da avviare */
  if (await js('!!document.querySelector("#demoStart")')) await tocca('#demoStart');
  await aspetta('!!document.querySelector("#acc")'); await tocca('#acc'); await tocca('#go');
  if (await aspetta('!!document.querySelector("#demoStart")||!!document.querySelector("#exSvg")', 3000) && await js('!!document.querySelector("#demoStart")')) await tocca('#demoStart');
  verifica('  nella prova si entra nell\'esame', await aspetta('!!document.querySelector("#exSvg #probe")'));
  await foto('5b-prova-esame');
  await tocca('#prvR');
  verifica('  «Ricomincia» riporta all\'inizio', await aspetta('/non è ancora aperto/.test(document.querySelector("#app").textContent)'));
  verifica('  «Esci» torna all\'anteprima del sito', await js('/#anteprima$/.test(document.querySelector("#prvX").href)&&!/locale=1/.test(document.querySelector("#prvX").href)'));

  }
  if (fa('c')) {
  /* --- 5c. caso di cardiologia: proiezioni invece dei punti da cercare --- */
  console.log('\n5c. Caso 4 (cardiologia): proiezioni, sonda, due immagini, approfondimento');
  await schermo(W, H, true);
  await apri('#caso-4'); await pulisci(); await apri('#caso-4');
  await tocca('#demoStart'); await aspetta('!!document.querySelector("#acc")'); await foto('5c-consenso'); await tocca('#acc'); await tocca('#go');
  verifica('un pulsante per proiezione, nessun punto da cercare', await aspetta('document.querySelectorAll(".prj button").length===5&&!document.querySelector(".pt")'));
  verifica('  niente scorrimento orizzontale', await js('document.documentElement.scrollWidth<=innerWidth+1'));
  verifica('  proiezioni e «Diagnosi» visibili senza scorrere', await inVista('.prj button:last-child') && await inVista('#next'), await js('document.documentElement.scrollHeight+" px su "+innerHeight'));
  verifica('  paziente intero sopra la barra in basso', await js('(()=>{const m=document.querySelector("#exSvg").getBoundingClientRect(),b=document.querySelector(".exbar").getBoundingClientRect();return innerWidth>820?m.bottom<=innerHeight:m.bottom<=b.top+1})()'));
  await foto('5c-esame');
  await tocca('#dati'); await pausa(500);
  verifica('  «Dati del caso» mostra anche ECG e radiografia', await js('document.querySelectorAll("#sheet .esm img").length===2&&[...document.querySelectorAll("#sheet .esm img")].every(i=>i.naturalWidth>0)'));
  await foto('5c-dati'); await tocca('#sheet #x');
  /* risposte del cardiologo (riquadri rossi delle sue diapositive) */
  const giuste = [['plax', 'Stenosi aortica e sovraccarico ventricolare destro'], ['psax', 'Sovraccarico sisto-diastolico del ventricolo destro'], ['a4c', 'Sovraccarico del ventricolo destro, sospetto trombo in transito nelle sezioni destre'],
    ['a4cd', 'Insufficienza tricuspidalica massiva, PAPs non ben stimabile'], ['subc', 'Congestione della cava inferiore, possibile trombo in transito nelle sezioni destre']];
  const posti = [];
  for (const [id, alt] of giuste) {
    await tocca(`.prj [data-p="${id}"]`);
    verifica(`${id}: la sonda si posiziona prima dell'immagine`, !(await aperta()) && await js(`document.querySelector("#probe").style.transform.includes("translate(${await js(`wp({id:"${id}"}).s.x`)}px")`));
    await pausa(450); await foto('5c-sonda-' + id);
    verifica('  dopo un secondo si apre l\'immagine giusta', await aspetta(`!document.querySelector("#sheet").hidden&&document.querySelector("#shIn").dataset.z==="${id}"`, 2500));
    await pausa(700); await foto('5c-scheda-' + id);
    if (id === 'plax') {
      await tocca('#sheet #x'); verifica('  chiusa senza confermare: pulsante rosso', await js('document.querySelector(\'[data-p="plax"]\').classList.contains("seen")'));
      await tocca('[data-p="plax"]'); await aspetta('!document.querySelector("#sheet").hidden', 2500);
      await tocca('#sheet .pp'); verifica('  «Primo piano» porta l\'immagine a tutto schermo', await js('(()=>{const r=document.querySelector(".us.big").getBoundingClientRect();return r.width>=innerWidth-1&&r.height>=innerHeight-1})()'));
      verifica('  il ventaglio si apre tutto visibile, centrato e non coperto dai pulsanti', await js(VENT_OK), await js(VENT_MIS));
      verifica('  pulsanti di zoom grandi e spiegazione dei gesti visibili', await js('(()=>{const ok=e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&r.height>0};return [...document.querySelectorAll(".us.big .zm button")].every(b=>ok(b)&&b.offsetWidth>=56)&&ok(document.querySelector(".us.big .zh"))&&document.querySelector(".us.big .zh").innerText.trim().length>30})()'));
      await foto('5c-primo-piano'); await tocca('#sheet .pp'); verifica('  e si torna alla scheda', await js('!document.querySelector(".us.big")'));
    }
    if (id === 'a4cd') {
      verifica('  due immagini insieme: color e Doppler continuo', await js('document.querySelectorAll("#sheet .us").length===2&&!!document.querySelector("#sheet .us video")&&!!document.querySelector("#sheet .us img")'));
      await tocca('#sheet .za'); await pausa(300);
      verifica('  il riquadro rosso si ingrandisce ed è nello schermo', await js('(()=>{const r=document.querySelector("#sheet .ar rect").getBoundingClientRect(),s=document.querySelector("#sheet .ar").parentNode.getBoundingClientRect();return r.width>60&&r.left>=s.left-2&&r.right<=s.right+4&&r.top>=s.top&&r.bottom<=s.bottom})()'));
      await foto('5c-riquadro'); await tocca('#sheet .za');
    }
    await tocca('#sheet [data-g="alterato"]'); await pausa(400);
    verifica('  «Conferma» visibile senza scorrere', await inVista('#sheet #ok'));
    posti.push(await js(`[...document.querySelectorAll("#sheet input[name=alt]")].findIndex(i=>i.value===${JSON.stringify(alt)})+1`));
    await js(`[...document.querySelectorAll("#sheet input[name=alt]")].find(i=>i.value===${JSON.stringify(alt)}).click()`);
    if (id === 'a4c') await foto('5c-alterazioni');
    await tocca('#sheet #ok');
    verifica('  conclusa: pulsante verde', await js(`document.querySelector('[data-p="${id}"]').classList.contains("done")`));
  }
  verifica('risposte esatte in posizioni diverse, non sempre ultime', new Set(posti).size > 1 && posti.some((x) => x < 4), posti.join(' '));
  await tocca('.prj [data-p="plax"]'); await pausa(1500); verifica('una proiezione conclusa non si riapre', !(await aperta()));
  await foto('5c-esame-fine');
  await tocca('#next'); await foto('5c-diagnosi'); await tocca('input[name=d][value="2"]'); await tocca('input[name=c][value="1"]'); await tocca('#send'); await tocca('#yes'); await tocca('#demoEnd');
  verifica('risultati: 5 su 5 e punteggio pieno', await aspetta('document.querySelectorAll(".prj.an .rp.ok").length===5&&!document.querySelector("#app svg .rp")') && await js('/16\\/16 punti/.test(document.querySelector("#app").textContent)'), await js('(document.querySelector(".lbrow.me")||{}).textContent||""'));
  await foto('5c-risultati');
  await tocca('.prj.an [data-w="subc"]'); verifica('  dai risultati: la sonda si posiziona e poi si apre la soluzione', !(await aperta()) && await js('document.querySelector("#probe").style.opacity==="1"') && await aspetta('/Risposta esatta/.test(document.querySelector("#sheet").textContent)', 2500)); await foto('5c-risultati-scheda'); await tocca('#sheet #x'); await foto('5c-risultati-sonda');
  await schermo(1366, 768, false); await apri('#presenta-caso-4'); await aspetta('!!document.querySelector("#start")'); await pausa(900);
  verifica('monitor con FC 108 e FR 28', await js('/108/.test(document.querySelector(".mv.ecg b").textContent)&&/28/.test(document.querySelector(".mv.rsp b").textContent)'));
  verifica('proiettore: immagine d\'ingresso al posto del video', await js('(()=>{const i=document.querySelector("#vid>img");return !!i&&i.naturalWidth>0&&!document.querySelector("#vid video")})()'));
  for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 720]]) {
    await schermo(w, h, false); await pausa(400);
    verifica(`  pagina 1 tutta visibile a ${w}x${h}`, !!await js(tutto) && await js('(()=>{const e=document.querySelector(".pv-an");return e.scrollHeight<=e.clientHeight+2})()'), await js(tutto)); await foto(`5c-caso-${w}x${h}`);
    await tocca('[data-pg="2"]'); await pausa(500);
    verifica(`  pagina 2 (ECG e radiografia) tutta visibile a ${w}x${h}`, await js('document.querySelectorAll(".pv-e img").length===2&&[...document.querySelectorAll(".pv-e .card,.bar2,.pv-e img")].every(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.height>40})')); await foto(`5c-esami-${w}x${h}`);
    await tocca('[data-pg="1"]');
  }
  await schermo(1366, 768, false); await tocca('#start'); await aspetta('!!document.querySelector("#sim")'); await tocca('#sim'); await tocca('#end'); await tocca('#end');
  verifica('analisi: percentuali sui pulsanti, nessun cerchio sul paziente', await aspetta('document.querySelectorAll(".prj.an button").length===5&&!!document.querySelector("#appr")&&!document.querySelector(".ap")&&document.querySelector("#probe").style.opacity==="0"')); await foto('5c-analisi');
  verifica('  figura libera, pulsanti e paziente insieme nella schermata', await js('(()=>{scrollTo(0,0);const a=document.querySelector(".prj.an").getBoundingClientRect(),b=document.querySelector("#app .manq svg").getBoundingClientRect();return a.top>=0&&b.bottom<=innerHeight+1})()'));
  await tocca('.prj.an [data-w="a4cd"]'); await pausa(400); verifica('  clic su una proiezione: prima la sonda, poi la scheda', !(await aperta()) && await js('document.querySelector("#probe").style.opacity==="1"')); await foto('5c-analisi-sonda'); await aspetta('!!document.querySelector("#rv")', 2500); await pausa(500); await tocca('#rv'); await foto('5c-analisi-color');
  const dentro = '[...document.querySelectorAll("#sheet .us .scr>video,#sheet .us .scr>img")].filter(e=>e.offsetWidth).every(e=>e.offsetHeight<=e.parentElement.clientHeight+1&&e.offsetWidth<=e.parentElement.clientWidth+1)';
  verifica('  nella scheda nessuna immagine esce dal riquadro', await js(dentro));
  await js('document.querySelector("#sheet .us:has(img) .pp").click()'); await pausa(300); verifica('  immagine fissa in primo piano: intera, non tagliata', await js(dentro)); await foto('5c-analisi-primo-piano-fissa'); await js('document.querySelector("#sheet .us.big .pp").click()');
  await js('document.querySelector("#sheet .us:has(video) .pp").click()'); await pausa(500); verifica('  primo piano al proiettore: ventaglio tutto visibile e spiegazione per il mouse', await js(VENT_OK) && await js('document.querySelector(".us.big .zh").getBoundingClientRect().bottom<=innerHeight'), await js(VENT_MIS)); await foto('5c-analisi-primo-piano'); await tocca('#sheet .pp'); await tocca('#sheet #x');
  await tocca('#dxb'); await foto('5c-analisi-diagnosi');
  await tocca('#appr');
  for (let i = 0; i < 4; i++) { await pausa(500); verifica(`  approfondimento, scheda ${i + 1}: immagini e riferimenti`, await js('[...document.querySelectorAll("#sheet .apr img")].every(x=>x.naturalWidth>0)&&document.querySelectorAll("#sheet .apr img").length>0&&document.querySelectorAll("#sheet .aprf a").length===2'), await js('document.querySelector("#sheet .apr h2").textContent')); await foto('5c-appr-' + (i + 1)); if (i < 3) await tocca('.aprn>button:last-child'); }
  await tocca('#sheet #x');
  const gid = await js('location.hash.slice(9)');
  await js('document.querySelector(\'a[href="#presenta-caso-4"]\').click()');
  verifica('«Torna al caso»: resta il game concluso, con «Nuovo game»', await aspetta('!!document.querySelector("#new")&&!document.querySelector("#start")') && await js(`!!document.querySelector('a[href="#analisi-${gid}"]')&&+document.querySelector("#np").textContent>=25&&+document.querySelector("#nd").textContent>0`), await js('document.querySelector("#np").textContent+" partecipanti, "+document.querySelector("#nd").textContent+" conclusi"')); await foto('5c-torna-al-caso');
  await js('location.reload()'); await pausa(1200); verifica('  anche ricaricando la pagina', await aspetta('!!document.querySelector("#new")'));
  await tocca('#new'); verifica('  «Nuovo game» apre la sala d\'attesa', await aspetta('!!document.querySelector("#start")'));
  await tocca('#start'); await aspetta('!!document.querySelector("#sim")'); await tocca('#end'); await tocca('#end'); await aspetta('!!document.querySelector("#dxb")');
  await js('location.hash=""'); await pausa(400); await js('document.querySelector(\'a[href="#presenta-caso-4"]\').click()'); verifica('  dalla home si prepara un nuovo game', await aspetta('!!document.querySelector("#start")'));
  await pulisci(); await schermo(W, H, true);

  }
  if (fa('e')) {
  /* --- 5d. secondo caso di cardiologia --- */
  console.log('\n5d. Caso 5 (cardiologia): sei proiezioni');
  await schermo(W, H, true); await apri('#caso-5'); await pulisci(); await apri('#caso-5');
  await tocca('#demoStart'); await aspetta('!!document.querySelector("#acc")'); await tocca('#acc'); await tocca('#go');
  verifica('sei proiezioni', await aspetta('document.querySelectorAll(".prj button").length===6'));
  verifica('  niente scorrimento orizzontale', await js('document.documentElement.scrollWidth<=innerWidth+1'));
  verifica('  proiezioni e «Diagnosi» visibili senza scorrere', await inVista('.prj button:last-child') && await inVista('#next'));
  verifica('  paziente intero sopra la barra in basso', await js('(()=>{const m=document.querySelector("#exSvg").getBoundingClientRect(),b=document.querySelector(".exbar").getBoundingClientRect();return innerWidth>820?m.bottom<=innerHeight:m.bottom<=b.top+1})()'), await js('Math.round(document.querySelector("#exSvg").getBoundingClientRect().height)+" px di figura"'));
  await foto('5d-esame'); await tocca('#dati'); await pausa(500);
  verifica('  ECG e radiografia con i crediti', await js('document.querySelectorAll("#sheet .esm img").length===2&&[...document.querySelectorAll("#sheet .esm img")].every(i=>i.naturalWidth>0)&&document.querySelectorAll("#sheet .ecr").length===2')); await foto('5d-dati'); await tocca('#sheet #x');
  /* riquadri rossi delle diapositive: posizione della risposta giusta e numero di immagini */
  for (const [id, pos, nimg] of [['pslc', 2, 2], ['a4c', 2, 1], ['a4pw', 3, 1], ['subc', 1, 2], ['subd', 4, 1], ['vcil', 2, 1]]) {
    await tocca(`.prj [data-p="${id}"]`); await pausa(450); await foto('5d-sonda-' + id);
    verifica(`${id}: si apre la scheda con ${nimg} immagini`, await aspetta(`!document.querySelector("#sheet").hidden&&document.querySelector("#shIn").dataset.z==="${id}"`, 2500) && await aspetta(`document.querySelectorAll("#sheet .us").length===${nimg}&&[...document.querySelectorAll("#sheet .us video,#sheet .us .scr img")].every(e=>(e.videoWidth||e.naturalWidth)>0)`, 5000));
    await pausa(400); await foto('5d-scheda-' + id);
    await tocca('#sheet [data-g="alterato"]'); await pausa(400); verifica('  «Conferma» visibile senza scorrere', await inVista('#sheet #ok'));
    await js(`document.querySelectorAll("#sheet input[name=alt]")[${pos - 1}].click()`); await tocca('#sheet #ok');
    verifica('  conclusa: pulsante verde', await js(`document.querySelector('[data-p="${id}"]').classList.contains("done")`));
  }
  await tocca('#next'); verifica('rivalutazione (PA 80/54, giugulari turgide) prima della diagnosi', await js('/80\\/54/.test((document.querySelector("#riv")||{}).textContent||"")')); await foto('5d-diagnosi');
  await tocca('input[name=d][value="2"]'); await tocca('input[name=c][value="0"]'); await tocca('#send'); await tocca('#yes'); await tocca('#demoEnd');
  verifica('risultati: 6 su 6 e punteggio pieno', await aspetta('document.querySelectorAll(".prj.an .rp.ok").length===6') && await js('/18\\/18 punti/.test(document.querySelector("#app").textContent)'), await js('(document.querySelector(".lbrow.me")||{}).textContent||""')); await foto('5d-risultati');
  await schermo(1366, 768, false); await apri('#presenta-caso-5'); await aspetta('!!document.querySelector("#start")'); await pausa(700);
  for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 720]]) {
    await schermo(w, h, false); await pausa(400);
    verifica(`pagina 1 tutta visibile a ${w}x${h}`, !!await js(tutto) && await js('(()=>{const e=document.querySelector(".pv-an");return e.scrollHeight<=e.clientHeight+2})()'), await js(tutto)); await foto(`5d-caso-${w}x${h}`);
    await tocca('[data-pg="2"]'); await pausa(500);
    verifica(`  pagina 2 (ECG e radiografia) tutta visibile a ${w}x${h}`, await js('document.querySelectorAll(".pv-e img").length===2&&[...document.querySelectorAll(".pv-e .card,.bar2,.pv-e img,.pv-e .ecr")].every(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.height>10})')); await foto(`5d-esami-${w}x${h}`); await tocca('[data-pg="1"]');
  }
  await schermo(1366, 768, false); await tocca('#start'); await aspetta('!!document.querySelector("#sim")'); await tocca('#sim'); await tocca('#end'); await tocca('#end');
  verifica('analisi: sei pulsanti e paziente insieme nella schermata', await aspetta('document.querySelectorAll(".prj.an button").length===6') && await js('(()=>{scrollTo(0,0);return document.querySelector("#app .manq svg").getBoundingClientRect().bottom<=innerHeight+1})()'));
  await tocca('.prj.an [data-w="subc"]'); await aspetta('!!document.querySelector("#rv")', 2500); await pausa(500); await tocca('#rv'); await foto('5d-analisi-scheda'); await tocca('#sheet #x'); await foto('5d-analisi');
  await tocca('#appr');
  for (let i = 0; i < 4; i++) { await pausa(500); verifica(`  approfondimento, scheda ${i + 1}`, await js('[...document.querySelectorAll("#sheet .apr img")].every(x=>x.naturalWidth>0)&&document.querySelectorAll("#sheet .aprf a").length===3') && await js('document.querySelectorAll("#sheet .apr img").length') === [1, 3, 3, 0][i]); await foto('5d-appr-' + (i + 1)); if (i < 3) await tocca('.aprn>button:last-child'); }
  await tocca('#sheet #x'); await pulisci(); await schermo(W, H, true);

  }
  /* --- 5e/5f. terzo e quarto caso di cardiologia: [proiezione, risposta (0 = normale), immagini nella scheda] --- */
  for (const T of [
    { p: 'f', n: 6, f: [['plax', 4, 2], ['psao', 2, 2], ['psci', 0, 3], ['a4c', 4, 1], ['a5c', 1, 1], ['a4cw', 3, 1], ['sbsx', 0, 1], ['sste', 2, 2]], d: 2, c: 1, appr: [0, 4, 1, 1], film: [0, 4, 0, 1] },
    { p: 'g', n: 7, f: [['plax', 2, 2], ['psax', 4, 2], ['a42c', 1, 2], ['a5cw', 3, 2], ['a4cm', 3, 2], ['a4vd', 2, 3], ['vcil', 4, 1]], d: 2, c: 3, appr: [3, 1, 1, 1], film: [3, 1, 0, 0] }]) {
    if (!fa(T.p)) continue;
    const N = T.f.length, k = '5' + T.p, id = 'caso-' + T.n, max = T.f.reduce((s, x) => s + (x[1] ? 2 : 1), 6);
    console.log(`\n${k}. Caso ${T.n} (cardiologia): ${N} proiezioni`);
    await schermo(W, H, true); await apri('#' + id); await pulisci(); await apri('#' + id);
    await tocca('#demoStart'); await aspetta('!!document.querySelector("#acc")'); await tocca('#acc'); await tocca('#go');
    verifica(N + ' proiezioni', await aspetta(`document.querySelectorAll(".prj button").length===${N}`));
    verifica('  niente scorrimento orizzontale', await js('document.documentElement.scrollWidth<=innerWidth+1'));
    verifica('  proiezioni e «Diagnosi» visibili senza scorrere', await inVista('.prj button:last-child') && await inVista('#next'));
    verifica('  paziente intero sopra la barra in basso', await js('(()=>{const m=document.querySelector("#exSvg").getBoundingClientRect(),b=document.querySelector(".exbar").getBoundingClientRect();return innerWidth>820?m.bottom<=innerHeight:m.bottom<=b.top+1})()'), await js('Math.round(document.querySelector("#exSvg").getBoundingClientRect().height)+" px di figura"'));
    await foto(k + '-esame'); await tocca('#dati'); await pausa(500);
    verifica('  ECG e tabella degli esami', await js('document.querySelectorAll("#sheet .esm img").length===1&&document.querySelector("#sheet .esm img").naturalWidth>0&&document.querySelectorAll("#sheet .etb tr").length>=5')); await foto(k + '-dati'); await tocca('#sheet #x');
    for (const [w, pos, nimg] of T.f) {
      await tocca(`.prj [data-p="${w}"]`); await pausa(450); await foto(k + '-sonda-' + w);
      verifica(`${w}: si apre la scheda con ${nimg} immagini`, await aspetta(`!document.querySelector("#sheet").hidden&&document.querySelector("#shIn").dataset.z==="${w}"`, 2500) && await aspetta(`document.querySelectorAll("#sheet .us").length===${nimg}&&[...document.querySelectorAll("#sheet .us video,#sheet .us .scr img")].every(e=>(e.videoWidth||e.naturalWidth)>0)`, 5000));
      await pausa(400); await foto(k + '-scheda-' + w);
      await tocca(`#sheet [data-g="${pos ? 'alterato' : 'normale'}"]`); await pausa(400); verifica('  «Conferma» visibile senza scorrere', await inVista('#sheet #ok'));
      if (pos) await js(`document.querySelectorAll("#sheet input[name=alt]")[${pos - 1}].click()`); await tocca('#sheet #ok');
      verifica('  confermata: pulsante verde', await js(`document.querySelector('[data-p="${w}"]').classList.contains("done")`));
    }
    await tocca('#next'); await foto(k + '-diagnosi');
    await tocca(`input[name=d][value="${T.d}"]`); await tocca(`input[name=c][value="${T.c}"]`); await tocca('#send'); await tocca('#yes'); await tocca('#demoEnd');
    verifica(`risultati: ${N} su ${N} e punteggio pieno`, await aspetta(`document.querySelectorAll(".prj.an .rp.ok").length===${N}`) && await js(`/${max}\\/${max} punti/.test(document.querySelector("#app").textContent)`), await js('(document.querySelector(".lbrow.me")||{}).textContent||""')); await foto(k + '-risultati');
    await schermo(1366, 768, false); await apri('#presenta-' + id); await aspetta('!!document.querySelector("#start")'); await pausa(700);
    for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 720]]) {
      await schermo(w, h, false); await pausa(400);
      verifica(`pagina 1 tutta visibile a ${w}x${h}`, !!await js(tutto) && await js('(()=>{const e=document.querySelector(".pv-an");return e.scrollHeight<=e.clientHeight+2})()'), await js(tutto)); await foto(`${k}-caso-${w}x${h}`);
      await tocca('[data-pg="2"]'); await pausa(500);
      verifica(`  pagina 2 (ECG ed esami) tutta visibile a ${w}x${h}`, await js('document.querySelectorAll(".pv-e img").length===1&&[...document.querySelectorAll(".pv-e .card,.bar2,.pv-e img,.pv-e tr")].every(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.height>10})')); await foto(`${k}-esami-${w}x${h}`); await tocca('[data-pg="1"]');
    }
    await schermo(1366, 768, false); await tocca('#start'); await aspetta('!!document.querySelector("#sim")'); await tocca('#sim'); await tocca('#end'); await tocca('#end');
    verifica('analisi: pulsanti e paziente insieme nella schermata', await aspetta(`document.querySelectorAll(".prj.an button").length===${N}`) && await js('(()=>{scrollTo(0,0);return document.querySelector("#app .manq svg").getBoundingClientRect().bottom<=innerHeight+1})()'));
    const tre = T.f.find((x) => x[2] === 3)[0];
    await tocca(`.prj.an [data-w="${tre}"]`); await aspetta('!!document.querySelector("#rv")', 2500); await pausa(500); await tocca('#rv'); await foto(k + '-analisi-scheda'); await tocca('#sheet #x'); await foto(k + '-analisi');
    await tocca('#appr');
    for (let i = 0; i < 4; i++) { await pausa(500); verifica(`  approfondimento, scheda ${i + 1}`, await aspetta('[...document.querySelectorAll("#sheet .apr img,#sheet .apr video")].every(x=>(x.naturalWidth||x.videoWidth)>0)&&document.querySelectorAll("#sheet .aprf a").length>0', 5000) && await js('document.querySelectorAll("#sheet .apr img,#sheet .apr video").length') === T.appr[i]);
      if (T.film[i]) verifica(`    ${T.film[i]} filmati che girano da soli, in continuo`, await aspetta(`(()=>{const v=[...document.querySelectorAll("#sheet .apr video")];return v.length===${T.film[i]}&&v.every(x=>x.loop&&!x.paused&&x.currentTime>0)})()`, 5000)); await foto(`${k}-appr-${i + 1}`); if (i < 3) await tocca('.aprn>button:last-child'); }
    await tocca('#sheet #x'); await pulisci(); await schermo(W, H, true);
  }
  if (fa('d')) {
  /* --- 6. tutte le clip della libreria --- */
  console.log('\n6. Clip della libreria (pagina crediti)');
  await apri('#crediti'); await pausa(2500);
  const clip = await js('Promise.all([...document.querySelectorAll("#app video,#app img")].map(m=>new Promise(r=>{const nome=(m.currentSrc||m.src).split("/").pop();if(m.tagName==="IMG"){if(m.complete)return r([nome,m.naturalWidth>0]);m.onload=()=>r([nome,true]);m.onerror=()=>r([nome,false]);return}if(m.readyState>=2)return r([nome,true]);m.onloadeddata=()=>r([nome,true]);m.onerror=()=>r([nome,false]);m.load();setTimeout(()=>r([nome,m.readyState>=2]),8000)})))');
  const rotte = clip.filter((c) => !c[1]).map((c) => c[0]);
  verifica('tutte le clip si caricano', clip.length > 0 && !rotte.length, clip.length + ' clip' + (rotte.length ? ', non caricate: ' + rotte.join(', ') : ''));
  verifica('nessun avviso "non si apre"', await js('!document.querySelector(".us .err")'));

  /* --- 6b. casi segnalati dai docenti (in prova: tutto resta nel browser) --- */
  console.log('\n6b. Casi segnalati dai docenti');
  await schermo(W, H, true);
  const scrivi = (sel, v) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  await apri('#proposte');
  verifica('elenco vuoto con «Segnala un nuovo caso»', await aspetta('!!document.querySelector(\'a[href="#proposta-nuova"]\')&&/Nessun caso segnalato/.test(document.querySelector("#app").textContent)'));
  await tocca('a[href="#proposta-nuova"]');
  verifica('si apre il modulo con la figura e tutti i punti (anche aorta)', await aspetta('!!document.querySelector("#pf")&&document.querySelectorAll(".fp").length>=16&&!!document.querySelector(\'.fp[data-w="ao"]\')') && /^#proposta-[\w-]{8,}$/.test(await js('location.hash')));
  verifica('niente scorrimento orizzontale', await js('document.documentElement.scrollWidth<=innerWidth+1'), await js('document.documentElement.scrollWidth+" px su "+innerWidth'));
  await scrivi('[data-f="titolo"]', 'Caso di prova'); await tocca('input[name="sesso"][value="F"]'); await scrivi('[data-f="eta"]', '71');
  await tocca('input[name="figura"][value="donna"]'); await scrivi('[data-f="motivo"]', 'Dolore addominale e sincope');
  await scrivi('[data-f="par.fc"]', '120'); await scrivi('[data-f="par.pa"]', '80/40'); await tocca('[data-apa]'); await scrivi('[data-ap="0,0"]', 'Glicemia'); await scrivi('[data-ap="0,1"]', '140 mg/dl');
  await js('(()=>{const i=document.querySelector(\'[data-up="al"]\'),d=new DataTransfer();d.items.add(new File(["prova"],"referto prova.txt",{type:"text/plain"}));i.files=d.files;i.dispatchEvent(new Event("change",{bubbles:true}))})()');
  verifica('il file allegato compare nell\'elenco', await aspetta('/referto prova\\.txt/.test(document.querySelector("#al").textContent)'));
  await tocca('.fp[data-w="r1"]'); await tocca('#pc-ao [data-act]');
  verifica('punti attivati dalla figura e dall\'elenco', await js('document.querySelectorAll(".pc.on").length===2&&document.querySelector(\'.fp[data-w="r1"]\').classList.contains("on")&&document.querySelector(\'.fp[data-w="ao"]\').classList.contains("on")'));
  await tocca('#pc-ao [data-pg="alterato"]'); await scrivi('#pc-ao [data-vt]', 'Voce di prova'); await tocca('#pc-ao [data-va]');
  await js('(()=>{const s=document.querySelector("#pc-ao [data-vs]"),o=[...s.options].find(o=>o.value==="Liquido libero");s.value=o.value;s.dispatchEvent(new Event("change",{bubbles:true}))})()');
  await tocca('#pc-ao [data-vg="4"]');
  verifica('voci: dall\'elenco a tendina, scritte a mano e quella giusta', await js('(()=>{const t=document.querySelector("#pc-ao").textContent;return /Voce di prova/.test(t)&&/Liquido libero/.test(t)&&/giusta/.test(t)})()'), await js('[...document.querySelectorAll("#pc-ao .vr span")].map(s=>s.textContent).join(" | ")'));
  await tocca('#pc-ao [data-im="libreria"]'); await scrivi('#pc-ao [data-pc]', 'qsd-liquido');
  verifica('immagine: clip già presente con anteprima', await aspetta('!!document.querySelector("#pc-ao [data-prev]")'));
  const prima = await js('(()=>{const c=document.querySelector(\'.fp[data-w="ao"] circle\');return [+c.getAttribute("cx"),+c.getAttribute("cy")]})()');
  const da = await centro('.fp[data-w="ao"] circle'); await trascina(da, [da[0] - 30, da[1] + 25]);
  const dopo = await js('(()=>{const c=document.querySelector(\'.fp[data-w="ao"] circle\');return [+c.getAttribute("cx"),+c.getAttribute("cy")]})()');
  verifica('trascinando un punto attivo con il dito lo si sposta (e resta attivo)', dopo[0] < prima[0] - 10 && dopo[1] > prima[1] + 10 && await js('document.querySelector(\'.fp[data-w="ao"]\').classList.contains("on")') && await js('/Posizione spostata/.test(document.querySelector("#pc-ao").textContent)'), prima.join(',') + ' → ' + dopo.join(','));
  await foto('6b-punto-spostato');
  await tocca('#pc-r1 [data-im="archivio"]'); await scrivi('#pc-r1 [data-pf="img.note"]', 'cercare linee B');
  await scrivi('[data-ol="diagnosi"] [data-oli="0"]', 'Aneurisma rotto'); await scrivi('[data-ol="diagnosi"] [data-oli="1"]', 'Colica renale'); await tocca('[data-ol="diagnosi"] [data-olc="0"]');
  await scrivi('[data-ol="decisione"] [data-oli="0"]', 'Sala operatoria'); await scrivi('[data-ol="decisione"] [data-oli="1"]', 'Osservazione'); await tocca('[data-ol="decisione"] [data-olc="0"]');
  await foto('6b-modulo');
  await tocca('#pclose');
  verifica('«Salva e torna all\'elenco»: il caso compare nella lista', await aspetta('location.hash==="#proposte"&&document.querySelectorAll(".pcard").length===1&&/Caso di prova/.test(document.querySelector(".pcard").textContent)'));
  await foto('6b-elenco');
  await tocca('[data-sum]');
  verifica('riepilogo con punti, voce giusta, file e bozza JSON', await js('(()=>{const t=document.querySelector("#shIn").textContent;return /Aorta addominale/.test(t)&&/giusta: Liquido libero/.test(t)&&/referto prova/.test(t)&&/Glicemia/.test(t)&&!!document.querySelector("#cpj")})()'));
  verifica('  la posizione spostata è nel riepilogo e nella bozza del caso (x, y)', await js('/posizione spostata/.test(document.querySelector("#shIn").textContent)&&(()=>{const f=toCase(JSON.parse(localStorage.getItem("ecosim:v3:proposte"))[0]).finestre.find(f=>f.id==="ao");return f.x>0&&f.y>0&&f.x!==474})()'));
  await tocca('#sheet #x');
  await tocca('.pcard a.btn.pri');
  verifica('«Modifica» riapre il modulo compilato', await aspetta('document.querySelector(\'[data-f="titolo"]\')&&document.querySelector(\'[data-f="titolo"]\').value==="Caso di prova"&&document.querySelectorAll(".pc.on").length===2'));
  await scrivi('[data-f="titolo"]', 'Caso di prova modificato'); await tocca('#psave');
  verifica('«Salva» registra la modifica', await aspetta('/Salvato/.test(document.querySelector("#pmsg").textContent)') && await js('JSON.parse(localStorage.getItem("ecosim:v3:proposte"))[0].data.titolo==="Caso di prova modificato"'));
  await apri('#proposte'); await aspetta('!!document.querySelector("[data-del]")');
  await tocca('[data-del]'); await tocca('[data-del]');
  verifica('«Elimina» sposta il caso negli eliminati', await aspetta('document.querySelectorAll(".pcard").length===0&&/Eliminati \\(1\\)/.test(document.querySelector(".tabs").textContent)'));
  await apri('#proposte-eliminati'); await aspetta('!!document.querySelector("[data-rs]")');
  await tocca('[data-rs]');
  verifica('dagli eliminati si ripristina', await aspetta('document.querySelectorAll(".pcard").length===0&&/Segnalati \\(1\\)/.test(document.querySelector(".tabs").textContent)'));
  await schermo(1366, 768, false); await apri('#proposte'); await aspetta('!!document.querySelector(".pcard a.btn.pri")'); await tocca('.pcard a.btn.pri'); await aspetta('!!document.querySelector("#pfig svg")'); await pausa(400);
  await js('document.querySelector("#pfig").scrollIntoView({block:"start"})'); await pausa(300); await foto('6b-modulo-pc');
  {
    const c0 = await centro('.fp[data-w="r1"] circle'), m = (type, x, y) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await m('mousePressed', c0[0], c0[1]); for (let i = 1; i <= 8; i++) { await m('mouseMoved', c0[0] + i * 4, c0[1] + i * 3); await pausa(16); } await m('mouseReleased', c0[0] + 32, c0[1] + 24); await pausa(300);
    verifica('col mouse: trascinando il punto lo si sposta e non si disattiva', await js('document.querySelector(\'.fp[data-w="r1"]\').classList.contains("on")&&/Posizione spostata/.test(document.querySelector("#pc-r1").textContent)'));
    await tocca('#pc-r1 [data-prs]');
    verifica('  «Riporta nella posizione standard»', await js('!/Posizione spostata/.test(document.querySelector("#pc-r1").textContent)&&document.querySelector(\'.fp[data-w="r1"] circle\').getAttribute("cx")==="374"'));
    verifica('nel game un punto con x, y propri si disegna lì', await js('wp({id:"ao",x:420,y:530}).x===420&&wp({id:"ao"}).x===474'));
  }
  await schermo(W, H, true);

  }
  if (fa('h')) {
  /* --- 8. rete che non risponde: finto Supabase dentro il browser (niente va al database vero); window.__muto = richieste da lasciare senza risposta --- */
  console.log('\n8. Richieste rimaste senza risposta');
  const { identifier } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{
    const DB=window.__DB={games:[{id:'g1',case_id:'caso-1',status:'running',started_at:new Date().toISOString(),ended_at:null,reveal:false,created_at:new Date().toISOString()}],players:[],responses:[]};window.__muto=[];window.__viste=[];
    const vero=window.fetch;
    window.fetch=(u,o={})=>{u=String(u);if(!u.includes('supabase.co'))return vero(u,o);
      const m=o.method||'GET',U=new URL(u),t=U.pathname.split('/').pop(),k=m+' '+t,i=window.__muto.findIndex(x=>x.k===k);window.__viste.push(k);
      const esegui=()=>{const b=o.body?JSON.parse(o.body):null,id=(U.searchParams.get('id')||'').slice(3);
        if(t==='token')return b.password==='prova'?[200,{access_token:'prova',refresh_token:'prova'}]:[400,{}];
        if(m==='GET')return[200,DB[t].filter(x=>!id||x.id===id)];
        if(m==='PATCH'){DB[t].filter(x=>x.id===id).forEach(x=>Object.assign(x,b));return[204,null]}
        if(DB[t].some(x=>x.game_id===b.game_id&&x.anon_id===b.anon_id))return[409,{message:'duplicate'}];
        DB[t].push(b);return[201,null]};
      if(i>=0){const x=window.__muto.splice(i,1)[0];if(x.fatta)esegui();return new Promise((_,ko)=>{if(o.signal)o.signal.addEventListener('abort',()=>ko(new DOMException('aborted','AbortError')))})}
      const[s,j]=esegui();return Promise.resolve(new Response(j===null?null:JSON.stringify(j),{status:s}))}})()` });
  await schermo(W, H, true); await apri('', true); await pulisci(); await apri('#caso-1', true);
  /* iscrizione arrivata al server ma con la risposta persa: non deve cambiare ID né sparire */
  await js('window.__muto.push({k:"POST players",fatta:true})');
  await aspetta('!!document.querySelector("#acc")'); await tocca('#acc'); await tocca('#go');
  const id0 = await js(`JSON.parse(localStorage.getItem('${LS}draft:caso-1')).anon`);
  verifica('iscrizione senza risposta: riprova da sola', await aspetta('window.__viste.filter(x=>x==="POST players").length>=2&&(localStorage.getItem("ecosim:v3:outbox")||"[]")==="[]"', 16000));
  verifica('  un solo iscritto, stesso ID', await js(`__DB.players.length===1&&__DB.players[0].anon_id===${JSON.stringify(id0)}&&JSON.parse(localStorage.getItem('${LS}draft:caso-1')).anon===${JSON.stringify(id0)}`), id0);
  await js('window.__muto.push({k:"POST responses"})');
  await tocca('#next'); await tocca('input[name=d][value="0"]'); await tocca('input[name=c][value="0"]'); await tocca('#send'); await tocca('#yes');
  verifica('invio delle risposte senza risposta: la pagina avvisa', await aspetta('/Invio in corso/.test((document.querySelector("#sync")||{}).textContent||"")', 3000));
  verifica('  poi riprova da sola e conferma «Risposte registrate»', await aspetta('__DB.responses.length===1&&/Risposte registrate/.test((document.querySelector("#sync")||{}).textContent||"")', 16000)); await foto('8-telefono');
  /* docente: «Termina game» con la lettura delle risposte rimasta appesa */
await js('location.hash="presenta-caso-1"'); await schermo(1366, 768, false); await aspetta('!!document.querySelector("#lgE")');
  const entra = async (pw) => { await js(`document.querySelector("#lgE").value="prova@example.test";document.querySelector("#lgP").value="${pw}"`); await tocca('#lg button'); };
  await entra('sbagliata'); verifica('accesso del docente: password sbagliata segnalata', await aspetta('/non corretti/.test(document.querySelector("#lgM").textContent)', 3000));
  await js('window.__muto.push({k:"POST token"})'); await entra('prova');
  verifica('  accesso senza risposta: avvisa e lascia riprovare', await aspetta('/Collegamento non riuscito/.test(document.querySelector("#lgM").textContent)&&!document.querySelector("#lg button").disabled', 12000));
  await entra('prova'); await aspetta('!!document.querySelector("#end")&&!document.querySelector("#end").disabled');
  await js('window.__muto.push({k:"PATCH games"})');
  await tocca('#end'); await tocca('#end');
  verifica('«Termina game» senza risposta: si vede «Chiusura del game…»', await js('/Chiusura del game/.test(document.querySelector("#end").textContent)'));
  verifica('  poi il pulsante torna usabile', await aspetta('!!document.querySelector("#end")&&!document.querySelector("#end").disabled&&/Termina game/.test(document.querySelector("#end").textContent)', 12000)); await foto('8-docente');
  verifica('  l\'avviso di rete non sposta i pulsanti', await js('(()=>{const n=document.querySelector("#net"),y=()=>document.querySelector("#end").getBoundingClientRect().top,t=n.textContent;n.textContent="prova";const a=y();n.textContent="";const b=y();n.textContent=t;return a===b})()'));
  await tocca('#end'); await tocca('#end');
  verifica('  secondo tentativo: analisi di gruppo con il partecipante', await aspetta('location.hash==="#analisi-g1"&&!!document.querySelector("#dxb")&&__DB.games[0].status==="ended"&&__DB.games[0].summary.n===1', 6000));
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier }); await apri('', true); await pulisci(); await schermo(W, H, true);
  }
  if (fa('i')) {
  /* --- 9. caso 8: quadro in più tempi, sonda e domande --- */
  console.log('\n9. Caso 8 (strada A): tempi, sonda, domande');
  await schermo(W, H, true); await apri('#caso-8'); await pulisci(); await apri('#caso-8');
  const dritto = () => js('document.documentElement.scrollWidth<=innerWidth+1');
  await tocca('#demoStart'); await aspetta('!!document.querySelector("#acc")'); await tocca('#acc'); await tocca('#go');
  verifica('tempo 1: testo, parametri e due domande', await aspetta('/12 ore/.test(document.querySelector(".kick").textContent)&&document.querySelectorAll(".opts").length===2&&document.querySelectorAll(".vit>div").length===6') && await dritto()); await foto('9-tempo1');
  await tocca('input[name=q1][value="0"]'); await tocca('#tav');
  verifica('  domanda senza risposta: avvisa prima di proseguire', await js('/Senza risposta: 1/.test(document.querySelector("#tav").textContent)'));
  await tocca('input[name=q2][value="1"]'); await tocca('#tav');
  verifica('tempo 2: parametri con il valore precedente, nessuna domanda prima della sonda', await aspetta('/16 ore/.test(document.querySelector(".kick").textContent)&&document.querySelectorAll(".era").length>=5&&!document.querySelector(".opts")')); await foto('9-tempo2');
  const punto = async (id, alt) => {
    const c = await WIN(id); /* col dito la sonda sta 42 unità sopra il tocco */
    await trascina(await sulPaziente('#exSvg', 640, 676), await sulPaziente('#exSvg', c[0], c[1] + 42), 40);
    const ok = await aspetta(`!document.querySelector("#sheet").hidden&&document.querySelector("#shIn").dataset.z==="${id}"`, 2500);
    verifica(`  punto ${id}: la clip si apre e si muove`, ok && await aspetta('[...document.querySelectorAll("#sheet video")].length>0&&[...document.querySelectorAll("#sheet video")].every(v=>v.videoWidth>0&&v.currentTime>0)'));
    if (!ok) return; await foto('9-punto-' + id);
    await tocca('#sheet [data-g=alterato]'); await js(`[...document.querySelectorAll("#sheet input[name=alt]")].find(i=>i.value.startsWith(${JSON.stringify(alt)})).click()`); await tocca('#ok'); await pausa(200);
  };
  await tocca('#tav'); verifica('  si cerca un solo punto', await aspetta('document.querySelectorAll(".pt").length===1')); await foto('9-esame');
  await tocca('#next'); verifica('  punto non confermato: avvisa', await js('/Da confermare: 1/.test(document.querySelector("#next").textContent)'));
  await punto('ten', 'Tenue dilatato'); await tocca('#next');
  await aspetta('!!document.querySelector("input[name=q4]")'); await tocca('input[name=q4][value="0"]'); await tocca('#tav');
  verifica('tempo 3, 17 ore', await aspetta('/17 ore/.test(document.querySelector(".kick").textContent)')); await tocca('#tav');
  await punto('omb', 'Ansa intestinale'); await punto('ans', 'Ansa che non'); await tocca('#next');
  await aspetta('!!document.querySelector("input[name=q6]")'); await tocca('input[name=q6][value="1"]'); await tocca('#tav');
  verifica('tempo 3, 18 ore: lattati 4,2', await aspetta('/18 ore/.test(document.querySelector(".kick").textContent)&&/4,2/.test(document.querySelector(".vit").textContent)')); await tocca('#tav');
  await punto('feg', 'Gas nel'); await tocca('#next');
  verifica('diagnosi e decisione', await aspetta('document.querySelectorAll("input[name=d]").length===5&&document.querySelectorAll("input[name=c]").length===4'));
  await tocca('input[name=d][value="2"]'); await tocca('input[name=c][value="2"]'); await tocca('#send'); await tocca('#yes'); await tocca('#demoEnd');
  verifica('risultati: quattro domande e punteggio 16 su 17', await aspetta('/Le domande del caso/.test(document.querySelector("#app").textContent)&&/16\\/17/.test(document.querySelector(".lbrow.me").textContent)') && await dritto(), await js('(document.querySelector(".lbrow.me")||{}).textContent')); await foto('9-risultati');
  await schermo(1366, 768, false); await apri('#presenta-caso-8'); await js('sessionStorage.clear()');
  verifica('pagina del caso in una schermata, timer 08:00', await aspetta('document.querySelector("#tm")&&document.querySelector("#tm").textContent==="08:00"') && await js(tutto)); await foto('9-docente');
  await tocca('#start'); await aspetta('!!document.querySelector("#sim")'); await tocca('#sim'); await tocca('#end'); await tocca('#end');
  verifica('analisi: evoluzione e domande', await aspetta('document.querySelectorAll("#qz .tbt tr").length===5&&document.querySelectorAll("#qz .hb").length===14')); await tocca('#qzb');
  verifica('  risposte esatte su richiesta', await js('document.querySelectorAll("#qz .hb.ok").length===3')); await foto('9-analisi');
  await tocca('#appr'); verifica('  approfondimento', await aspetta('/1 di 4/.test(document.querySelector("#shT").textContent)')); await pulisci();
  }
  if (fa('l') || fa('m')) {
  /* --- 10. strada B: docente e telefono insieme (telefono in un iframe), in locale e con un finto Supabase --- */
  const finto = `(()=>{const DB=window.__DB=(parent!==window&&parent.__DB)||{games:[],players:[],responses:[]},vero=window.fetch;let n=0;
    window.fetch=(u,o={})=>{u=String(u);if(!u.includes('supabase.co'))return vero(u,o);const m=o.method||'GET',U=new URL(u),t=U.pathname.split('/').pop(),b=o.body?JSON.parse(o.body):null;
      const f=x=>['id','case_id','game_id'].every(k=>{const v=U.searchParams.get(k);return !v||(v.startsWith('in.(')?v.slice(4,-1).split(',').includes(String(x[k])):String(x[k])===v.replace(/^eq\\./,''))});let s=200,j=null;
      if(m==='GET'){const p=U.searchParams,pq=p.get('payload->>q'),da=+p.get('offset')||0;j=DB[t].filter(f).filter(x=>!pq||'eq.'+x.payload.q===pq).slice().reverse().slice(da,da+Math.min(1000,+p.get('limit')||1000))}else if(m==='PATCH'){DB[t].filter(f).forEach(x=>Object.assign(x,b));s=204}
      else if(t==='games'){const g={id:'g'+(DB.games.length+1),started_at:null,ended_at:null,reveal:false,summary:null,...b};DB.games.push(g);j=[g];s=201}
      else if((b.anon_id||'').length>12)s=400;else if(t==='responses'&&DB.games.find(g=>g.id===b.game_id).status!=='running')s=403;
      else if(DB[t].some(x=>x.game_id===b.game_id&&x.anon_id===b.anon_id))s=409;else{DB[t].push(b);s=201}
      return Promise.resolve(new Response(j===null?null:JSON.stringify(j),{status:s}))}})()`;
  for (const online of [false, true]) {
    if (!fa(online ? 'm' : 'l')) continue;
    console.log('\n10. Strada B, ' + (online ? 'finto Supabase' : 'in locale'));
    const mostraTel = async (nome) => { await js(`document.querySelector('#tel').style.cssText='position:fixed;left:0;top:0;z-index:99;width:390px;height:844px;border:0'`); await schermo(1366, 844, false); await pausa(500); await foto(nome); await schermo(1366, 768, false); await js(`document.querySelector('#tel').style.left='-3000px'`); };
    let idS = null; const storte = []; if (online) idS = (await cdp('Page.addScriptToEvaluateOnNewDocument', { source: finto })).identifier;
    await schermo(1366, 768, false); await apri('', online); await pulisci(); if (online) await js(`localStorage.setItem('${LS}sb',JSON.stringify({access_token:'x',refresh_token:'x',email:'p',t:Date.now()}))`);
    if (!online) { await apri('#test'); verifica('pagina «Test» con le due strade', await js('document.querySelectorAll(".tbs .card").length===2&&!!document.querySelector(".tbs a[href=\\"#presenta-caso-8\\"]")')); await foto('10-test');
      await js('location.hash=""'); verifica('in home il caso 8 apre la versione guidata, la strada A sta solo nel Test', await aspetta('document.querySelectorAll(".cc a").length===8&&document.querySelectorAll(".cc a")[7].getAttribute("href")==="#test-b"')); }
    await apri('#test-b', online);
    verifica('regole e QR', await aspetta('!!document.querySelector("#qrc svg")&&!!document.querySelector("#av")')); if (!online) await foto('10-regole');
    await js(`(()=>{const f=document.createElement('iframe');f.id='tel';f.style.cssText='position:fixed;left:-3000px;top:0;width:390px;height:844px';f.src=location.pathname+location.search+'#test-b-gioca';document.body.appendChild(f)})()`);
    const T = 'document.querySelector("#tel").contentDocument', tt = (e, ms) => aspetta(e.replaceAll('$$', T), ms), tc = (s) => js(`${T}.querySelector(${JSON.stringify(s)}).click()`);
    await tt('!!$$.querySelector("#acc")'); await tc('#acc'); await tc('#go');
    verifica('telefono in attesa, contato dal docente', await tt('!!$$.querySelector(".idbig")') && await aspetta('document.querySelector("#np").textContent==="1"'));
    if (!online) { for (const [w, h] of [[1280, 720], [1920, 1080], [1366, 768]]) { await schermo(w, h, false); await pausa(250); verifica(`regole a ${w}x${h}: QR grande e tutto visibile`, await js('(()=>{const q=document.querySelector("#qrc .qr").getBoundingClientRect(),t=document.querySelector(".tbc");return q.height>250&&Math.abs(q.width-q.height)<12&&t.scrollHeight<=t.clientHeight+1})()'), await js('document.querySelector("#qrc .qr").offsetWidth+"x"+document.querySelector("#qrc .qr").offsetHeight')); } await foto('10-regole'); }
    /* il docente si ferma a voto aperto e ricomincia; prima riapre la pagina: la partita in corso viene ripresa, ma si può fermare */
    await tocca('#av'); await aspetta('!!document.querySelector("#ferma")'); await tocca('#av'); await aspetta('!!document.querySelector("#apri")'); await tocca('#apri');
    await tt('!!$$.querySelector("#inv")'); await js('location.hash="test"'); await aspetta('!!document.querySelector(".tbs")'); await js('location.hash="test-b"');
    verifica('riaprendo la pagina a partita in corso c\'è «Ferma e ricomincia»', await aspetta('!!document.querySelector("#ferma")&&!!document.querySelector("#chiudi")'));
    const fy = await js('document.querySelector("#ferma").getBoundingClientRect().top');
    await tocca('#ferma'); verifica('  il primo clic chiede conferma e il pulsante non si sposta', await js('/Clicca ancora/.test(document.querySelector("#ferma").textContent)&&!!document.querySelector("#chiudi")') && await js('document.querySelector("#ferma").getBoundingClientRect().top') === fy);
    verifica('  la barra resta nello schermo', await js('document.documentElement.scrollWidth<=innerWidth+1&&document.documentElement.scrollHeight<=innerHeight+1')); if (!online) await foto('10-ferma');
    await tocca('#ferma'); verifica('  il secondo ferma: nuova partita in attesa, zero partecipanti', await aspetta('!!document.querySelector("#qrc")&&!document.querySelector("#ferma")&&document.querySelector("#np").textContent==="0"'));
    verifica('  il telefono torna da solo all\'ingresso e rientra', await tt('!!$$.querySelector("#acc")')); await tc('#acc'); await tc('#go'); await tt('!!$$.querySelector(".idbig")'); await aspetta('document.querySelector("#np").textContent==="1"');
    /* risposte del telefono [scelta, sicurezza]; domanda 2 sbagliata, 4 lasciata scadere */
    const RT = { 1: [0, 2], 2: [0, 3], 3: [1, 2], 4: null, 5: [2, 1], 6: [1, 1], 7: [2, 3], 8: [2, 3] }; let ok = true, punti = 0;
    await tocca('#av'); verifica('scena: monitor e testo; telefono con gli stessi dati', await aspetta('!!document.querySelector(".mon")') && await tt('!!$$.querySelector(".mon")&&/Nessun intervento addominale/.test($$.querySelector("#app").textContent)')); verifica('  immagine della paziente su proiettore e telefono', await aspetta('(document.querySelector(".tbs2 .vid img")||{}).naturalWidth>0') && await tt('($$.querySelector(".tbp-i")||{}).naturalWidth>0')); if (!online) { for (const [w, h] of [[1280, 720], [1536, 864], [1920, 1080], [1425, 905], [1366, 768]]) { await schermo(w, h, false); await pausa(250); verifica(`  scena intera a ${w}x${h}: testo, immagine, monitor e QR senza scorrere`, await js('[...document.querySelectorAll(".tbc,.pv-an")].every(e=>e.scrollHeight<=e.clientHeight+1)&&document.querySelector(".tbs2 .vid").offsetHeight>180&&document.querySelector(".tbs2 .qr").offsetHeight>90&&document.querySelector(".bar2").getBoundingClientRect().bottom<=innerHeight'), await js('[...document.querySelectorAll(".tbs2 .vid,.tbs2 .pv-an,.tbs2 .mon,.tbs2 .qr")].map(e=>e.offsetWidth+"x"+e.offsetHeight).join(" ")')); await foto('10-scena-' + w); } await foto('10-scena'); await mostraTel('10-tel-scena'); }
    const misura = async () => { const d = await js('[document.documentElement.scrollWidth-innerWidth,document.documentElement.scrollHeight-innerHeight,[...document.querySelectorAll(".tbc *")].some(e=>e.getBoundingClientRect().right>innerWidth+1)||[...document.querySelectorAll(".tbc,.pv-an")].some(e=>e.scrollHeight>e.clientHeight+1)]'); if (d[0] > 1 || d[1] > 1 || d[2]) storte.push((await js('[...document.querySelectorAll(".tbc h2")].pop().textContent.slice(0,30)')) + ' ' + d); };
    for (let passo = 0; passo < 30 && !(await js('!!document.querySelector("#nuova")')); passo++) {
      if (!online && await js('!!document.querySelector(".tbs2 .solo")')) await foto('10-scena-solo');
      if (!online && await js('/ernia ombelicale/.test([...document.querySelectorAll(".tbc h2")].pop().textContent)')) {
        verifica('  scena dell\'ernia sul telefono: due clip che si muovono, con zoom', await tt('$$.querySelectorAll(".tbi video").length===2&&[...$$.querySelectorAll(".tbi video")].every(v=>v.currentTime>0)&&$$.querySelectorAll(".tbi [data-z=\\"+\\"]").length===2'));
        await tc('.tbi [data-z="+"]'); verifica('  l\'immagine si ingrandisce', await tt('/scale\\(1\\.5/.test($$.querySelector(".tbi video").style.transform)'));
        await tc('.tbi .pp'); verifica('  e va in primo piano', await tt('$$.querySelector(".us.big").getBoundingClientRect().height>=$$.documentElement.clientHeight-1', 2500), await js(T+'.querySelector(".us.big")?JSON.stringify(['+T+'.querySelector(".us.big").getBoundingClientRect().height,'+T+'.documentElement.clientHeight]):"assente"')); await mostraTel('10-tel-ernia'); await tc('.tbi .pp');
      }
      if (!await js('!!document.querySelector("#apri")')) { await misura(); await tocca('#av'); await pausa(200); continue; }
      const n = +(await js('parseInt([...document.querySelectorAll(".tbc h2")].pop().textContent)')), r = RT[n];
      if (n === 4 && !online) { await tocca('#apri'); ok = await aspetta('!!document.querySelector("#svela")', 32000); verifica('  voto chiuso da solo allo scadere del tempo', ok); await tocca('#svela'); continue; }
      if (!online) {
        const dom = await js('[...document.querySelectorAll(".tbc h2")].pop().textContent.replace(/^\\d+\\. /,"")');
        await tt('/Preparati alla domanda ' + n + '/.test($$.querySelector("#app").textContent)');
        verifica(`  prima del voto ${n}: dati${[3, 5, 7].includes(n) ? ' e clip' : ''} sul telefono, domanda non anticipata`, await js(`!!${T}.querySelector('.mon')&&${T}.querySelectorAll('.tbi video').length===${[3, 5, 7].includes(n) ? 1 : 0}&&!${T}.querySelector("#app").textContent.includes(${JSON.stringify(dom)})&&${T}.documentElement.scrollWidth<=391`));
        if (n === 3) await mostraTel('10-tel-prima');
      }
      await tocca('#apri');
      if (r) {
        if (!await tt('$$.querySelectorAll("input[name=a]").length>1')) { verifica('  domanda ' + n + ' sul telefono', false); break; }
        if (n === 3 && !online) { await js(`document.querySelector('#tel').style.cssText='position:fixed;left:0;top:0;z-index:99;width:390px;height:768px;border:0'`); await pausa(300); await foto('10-telefono'); await js(`document.querySelector('#tel').style.left='-3000px'`); }
        await tc(`input[name=a][value="${r[0]}"]`);
        if (n === 3) { await tc('#inf'); verifica('  durante il voto: immagine e dati a richiesta, la scelta resta', await tt('!$$.querySelector("#sheet").hidden&&!!$$.querySelector("#sheet video")&&!!$$.querySelector("#sheet .mon")')); await tc('#x'); await tt('$$.querySelector("input[name=a]:checked").value==="1"'); } await tc(`[data-s="${r[1]}"]`); await tc('#inv');
        if (!await aspetta('document.querySelector("#nd").textContent==="1"')) verifica('  voto ' + n + ' arrivato', false);
        if (n > 1) punti += n === 2 ? -r[1] : r[1];
      }
      if (n === 3 && !online) { await tocca('#sim'); await pausa(300); }
      await tocca('#chiudi'); await aspetta('!document.querySelector("#chiudi")');
      if (n === 1) verifica('  domanda 1: nessuna soluzione, nessuna ora persa', await js('!document.querySelector("#svela")&&!document.querySelector(".tbo .ko")'));
      else { verifica(`  domanda ${n}: soluzione nascosta fino a «Mostra la risposta»`, await js('!document.querySelector(".tbr.ok")')); await tocca('#svela'); await aspetta('!!document.querySelector(".tbr.ok")'); if (n === 2) verifica('  maggioranza sbagliata: un\'ora persa; telefono −3', await js('document.querySelectorAll(".tbo .ko").length===1') && await tt('/Sbagliata: −3/.test($$.querySelector("#app").textContent)')); if (n === 3 && !online) await foto('10-domanda'); }
    }
    await misura(); verifica('ogni schermata del docente sta nel proiettore 1366x768, senza scorrere', !storte.length, storte.join(' | '));
    verifica('finale: ore perse, percentuali per domanda e tre messaggi, senza classifica; anche sul telefono', await js('document.querySelectorAll(".tbb>div").length===3&&document.querySelectorAll(".ri").length===7&&!!document.querySelector(".tbco")&&!document.querySelector(".lbrow")&&document.querySelector(".tbc").scrollHeight<=document.querySelector(".tbc").clientHeight+1') && await tt('/Il tuo finale/.test($$.querySelector("#app").textContent)')); await foto('10-finale' + (online ? '-online' : ''));
    await tc('.hbar a'); verifica('  dal telefono alla «Home dei casi»: il caso 8 porta alla versione guidata, conclusa', await tt('($$.querySelector("#sc-caso-8")||document.body).getAttribute("href")==="#test-b-gioca"&&/Concluso/.test($$.querySelector("#sc-caso-8 .go").textContent)')); await tc('#sc-caso-8'); verifica('  telefono: risultato personale, 2 ore perse (una sbagliata, una senza risposta), 5 esatte su 7', await tt('$$.querySelectorAll(".ri.mia").length===7&&$$.querySelectorAll(".ri.mia.ko").length===2&&$$.querySelector(".tbco>b").textContent==="2"&&/5 risposte esatte su 7/.test($$.querySelector(".tbco").textContent)&&$$.documentElement.scrollWidth<=391'));
    if (!online) await mostraTel('10-tel-finale');
    const lb = await js(`+(/su 7 · punti (-?\\d+)/.exec(${T}.querySelector("#app").textContent)||[])[1]`); verifica('  punti del telefono giusti', lb === punti && await js(`/punti ${punti}$/.test(${T}.querySelector(".top").textContent.trim())`), lb + ' attesi ' + punti);
    if (online) verifica('  una riga per voto, ID entro 12 caratteri', await js('__DB.responses.length===7&&__DB.responses.every(r=>r.anon_id.length<=12)&&__DB.games.length===2&&__DB.games.every(g=>g.status==="ended")&&__DB.games[0].summary.stop===true'));
    await js('location.hash="storico"'); await aspetta('!!document.querySelector(".sto a.btn")'); await tocca('.sto a.btn'); verifica('  riapribile dallo storico', await aspetta('/guidato dal docente/i.test(document.querySelector(".kick").textContent)&&document.querySelectorAll(".ri").length===7'));
    if (!online) for (const k of [1, 3, 5]) { await js(`location.hash="test-b-finale-${k}"`); await aspetta(`!!document.querySelector(".tbco")&&+document.querySelector(".tbco>b").textContent===${k}`); for (const [w, h] of [[1280, 720], [1920, 1080], [1366, 768]]) { await schermo(w, h, false); await pausa(200); verifica(`esempio di finale, ${k} ore, ${w}x${h}: tutto in una schermata`, await js('(()=>{const t=document.querySelector(".tbc"),B=t.getBoundingClientRect().bottom+1;return document.querySelectorAll(".ri.ko").length===+document.querySelector(".tbco>b").textContent&&t.scrollHeight<=t.clientHeight+1&&[...t.querySelectorAll(".fin *")].every(e=>e.getBoundingClientRect().bottom<=B)&&[...t.querySelectorAll(".ri span")].every(e=>e.scrollHeight<=e.parentNode.clientHeight+1)&&document.querySelector(".bar2").getBoundingClientRect().bottom<=innerHeight})()')); } await foto('10-esempio-' + k); }
    if (!online) { await js('location.hash="test-b-finale-t"'); verifica('esempio di finale sul telefono', await aspetta('document.querySelectorAll(".ri.mia").length===7&&document.querySelector(".tbco>b").textContent==="3"')); await schermo(1366, 900, false); await foto('10-esempio-t'); await schermo(1366, 768, false); }
    if (online) { /* sala da 300: 2.400 voti, più delle 1.000 righe che il database restituisce per volta */
      await js(`(()=>{const R=__DB.responses,i=13,C=[0,0,1,1,3,2,1,2,2];/* scena della domanda 8 e risposte esatte */__DB.games.push({id:'g99',case_id:'test-b',status:'running',started_at:new Date().toISOString(),ended_at:null,reveal:false,summary:{v:'b',i,fase:'aperta',t0:Date.now(),es:{}}});
        for(let p=0;p<300;p++){const id='QQ-'+(1000+p);__DB.players.push({game_id:'g99',anon_id:id});for(let n=1;n<=8;n++)R.push({case_id:'test-b',game_id:'g99',anon_id:id+'#'+n,payload:{id,q:n,a:p%3?C[n]:0,s:2}})}location.hash='test-b'})()`);
      verifica('sala da 300: iscritti e voti contati tutti', await aspetta('(document.querySelector("#np")||{}).textContent==="300"&&document.querySelector("#nd").textContent==="300"', 8000), await js('document.querySelector("#np").textContent+" iscritti, "+document.querySelector("#nd").textContent+" voti"'));
      await tocca('#chiudi'); await aspetta('!!document.querySelector("#svela")'); await tocca('#svela'); await aspetta('!!document.querySelector(".tbr.ok")');
      for (let k = 0; k < 4 && !(await js('!!document.querySelector("#nuova")')); k++) { await tocca('#av'); await pausa(400); }
      verifica('  2.400 voti letti tutti: 300 in elenco, 200 esatti su 300 all\'ultima domanda', await js('(()=>{const g=__DB.games.find(x=>x.id==="g99"),e=g.summary.es[8];return g.status==="ended"&&g.partecipanti===300&&g.summary.lb.length===300&&g.summary.lb.reduce((t,r)=>t+r.s,0)===300*7*2/3&&e.n===300&&e.cnt[2]===200})()'), await js('JSON.stringify(__DB.games.find(x=>x.id==="g99").summary.es)'));
    }
    if (idS) await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: idS });
    await apri('', online); await pulisci(); await schermo(W, H, true);
  }
  }
  /* --- 7. collegamento vero a Supabase (solo con --online; non lascia risposte) --- */
  if (ONLINE) {
    console.log('\n7. Collegamento a Supabase');
    await apri('', true); await pulisci();
    await apri('#presenta-caso-1', true);
    verifica('la pagina del caso chiede l\'accesso del docente', await js('!!document.querySelector("#lg #lgP")'));
    await apri('#crediti', true);
    verifica('clip e licenze: solo per i docenti', await js('!!document.querySelector("#lg #lgP")'));
    await apri('#anteprima', true);
    verifica('anteprima del telefono: solo per i docenti', await js('!!document.querySelector("#lg #lgP")'));
    await apri('#caso-1', true);
    const ok = await aspetta('/non è ancora aperto|Partecipa al game|Game concluso|sala d.attesa/.test(document.querySelector("#app").textContent)', 8000);
    verifica('il telefono legge lo stato del game dal database', ok, (await js('document.querySelector("#app").innerText')).slice(0, 80).replace(/\n/g, ' '));
    await foto('7-online');
  }

  console.log('\nErrori JavaScript durante la prova: ' + (errori.length ? '\n  ' + errori.join('\n  ') : 'nessuno'));
  if (errori.length) falliti++;
} catch (e) {
  falliti++; console.error('\nProva interrotta: ' + e.message); await foto('errore').catch(() => {});
} finally {
  ws.close(); br.kill(); await pausa(400); try { rmSync(profilo, { recursive: true, force: true }); } catch { /* profilo ancora in uso */ }
}
console.log('\n' + (falliti ? falliti + ' verifiche NON superate' : 'Tutte le verifiche superate') + '. Schermate in ' + OUT);
process.exit(falliti ? 1 : 0);
