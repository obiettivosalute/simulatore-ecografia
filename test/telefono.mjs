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
 * (per esempio le clip WebM): per quello serve un iPhone vero.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ARG = process.argv.slice(2), ONLINE = ARG.includes('--online');
const BASE = (ARG.find((a) => !a.startsWith('--')) || 'http://127.0.0.1:8811/').replace(/#.*$/, '');
const QUI = dirname(fileURLToPath(import.meta.url));
const OUT = join(QUI, 'schermate');
mkdirSync(OUT, { recursive: true });
const PORTA = 9333, W = 390, H = 844;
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
const cdp = (method, params = {}) => new Promise((ok, ko) => { const id = ++nId; attese.set(id, { ok, ko }); ws.send(JSON.stringify({ id, method, params })); });

await cdp('Page.enable'); await cdp('Runtime.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await cdp('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' });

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
const WIN = (id) => js(`(()=>{const c=document.querySelector('.pb-z[data-z="${id}"] circle');return c?[+c.getAttribute("cx"),+c.getAttribute("cy")]:null})()`);

try {
  console.log('Telefono simulato ' + W + 'x' + H + ' su ' + BASE);

  /* --- 1. home e animazioni del paziente --- */
  console.log('\n1. Home e paziente animato');
  await apri(''); await pulisci(); await apri('');
  const ridotto = await js('matchMedia("(prefers-reduced-motion: reduce)").matches');
  if (ridotto) { console.log('  nota: questo PC chiede "animazioni ridotte" (impostazione di Windows): la pagina le spegne. Per la prova le riattivo.'); await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }); await apri(''); }
  verifica('la home si apre', await js('!!document.querySelector("svg.pz")'));
  verifica('niente scorrimento orizzontale', await js('document.documentElement.scrollWidth<=innerWidth+1'), await js('document.documentElement.scrollWidth+" px su "+innerWidth'));
  verifica('immagine del paziente caricata', await js('new Promise(r=>{const i=new Image();i.onload=()=>r(i.naturalWidth>0);i.onerror=()=>r(false);i.src="img/paziente.jpg"})'));
  const an = await js('(()=>{const a=e=>e?e.getAnimations().map(x=>x.animationName+":"+x.playState):[];return {br:a(document.querySelector(".pz-br")),lid:a(document.querySelector(".pz-lid"))}})()');
  verifica('respiro in corso', an.br.some((s) => /pzbr:running/.test(s)), an.br.join(' '));
  verifica('palpebre animate', an.lid.length > 0, an.lid.join(' '));
  const sy = (t) => js(`(()=>{const e=document.querySelector(".pz-lid");e.getAnimations().forEach(a=>{a.pause();a.currentTime=a.animationName==="pzopen"?${t}:0});const m=new DOMMatrix(getComputedStyle(e).transform);e.getAnimations().forEach(a=>a.play());return +m.d.toFixed(2)})()`);
  const chiusi = await sy(200), aperti = await sy(2400);
  verifica('occhi chiusi all\'inizio, poi aperti', chiusi === 1 && aperti === 0, 'palpebra ' + chiusi + ' -> ' + aperti);
  const b = (t) => js(`(()=>{const e=document.querySelector(".pz-br");const a=e.getAnimations()[0];a.pause();a.currentTime=a.effect.getComputedTiming().duration*${t};const m=new DOMMatrix(getComputedStyle(e).transform);a.play();return +m.a.toFixed(3)})()`);
  const b0 = await b(0), b1 = await b(0.42);
  verifica('il torace si espande', b0 === 1 && b1 > 1.01, 'scala ' + b0 + ' -> ' + b1);
  await foto('1-home');

  /* --- 2. modalità classica: punti fissi --- */
  console.log('\n2. Caso 2, punti fissi');
  await apri('#caso-2');
  await tocca('#go');
  verifica('si entra nell\'esame', await js('!!document.querySelector(".exam .hs")'));
  const nHs = await js('document.querySelectorAll(".hs").length');
  await tocca('.hs[data-w="ruq"] circle.r');
  verifica('toccando un punto si apre la clip', await js('!document.querySelector("#sheet").hidden&&!!document.querySelector("#sheet .us")'), nHs + ' punti sul paziente');
  await pausa(1200);
  verifica('la clip si vede', await js('(()=>{const m=document.querySelector("#sheet .us video,#sheet .us img,#sheet .us canvas");if(!m)return false;return m.tagName==="VIDEO"?m.readyState>=2&&!m.paused:m.tagName==="IMG"?m.naturalWidth>0:true})()'));
  await foto('2-punti-clip');
  await tocca('#sheet [data-g="normale"]'); await tocca('#sheet #ok');
  verifica('il giudizio viene salvato', await js('document.querySelector(".hs[data-w=\\"ruq\\"]").classList.contains("done")'));

  /* --- 3. modalità sonda --- */
  console.log('\n3. Caso 2, modalità sonda (trascinamento col dito)');
  await apri(''); await pulisci();
  await apri('?sonda=1#caso-2');
  await tocca('#go');
  verifica('si entra nell\'esame con la sonda', await js('!!document.querySelector(".pb-svg #pbProbe")'));
  verifica('niente scorrimento orizzontale', await js('document.documentElement.scrollWidth<=innerWidth+1'), await js('document.documentElement.scrollWidth+" px su "+innerWidth'));
  await centro('.pb-svg');
  const vis = await js('(()=>{const s=document.querySelector(".pb-scr").getBoundingClientRect(),m=document.querySelector(".pb-svg").getBoundingClientRect(),z=[...document.querySelectorAll(".pb-z circle")].map(c=>c.getBoundingClientRect());return {scr:[Math.round(s.top),Math.round(s.bottom)],man:[Math.round(m.top),Math.round(m.bottom)],zone:[Math.round(Math.min(...z.map(r=>r.top))),Math.round(Math.max(...z.map(r=>r.bottom)))],h:innerHeight}})()');
  verifica('schermo ecografico e tutte le finestre visibili insieme', vis.scr[0] >= 0 && vis.zone[0] >= vis.scr[1] && vis.zone[1] <= vis.h, `schermo ${vis.scr} · finestre ${vis.zone} · tronco ${vis.man} · altezza ${vis.h}`);
  verifica('all\'inizio nessuna immagine', await js('!document.querySelector("#pbIdle").hidden'));
  const attiva = () => js('(()=>{const e=[...document.querySelectorAll("[data-us]")].find(x=>!x.hidden);return e?e.dataset.us:null})()');
  const finestre = await js('[...document.querySelectorAll(".pb-z")].map(g=>g.dataset.z)');
  let pos = await sulPaziente('.pb-svg', 585, 676); /* il dito parte sulla sonda a riposo */
  let scorrimento = 0;
  for (const id of finestre) {
    const w = await WIN(id); if (!w) continue;
    const dest = await sulPaziente('.pb-svg', w[0], w[1] + 42); /* col tocco la sonda sta 42 unità sopra il dito */
    const y0 = await js('scrollY'); await trascina(pos, dest); pos = dest; scorrimento = Math.max(scorrimento, Math.abs((await js('scrollY')) - y0));
    const a = await attiva();
    verifica(`sonda su ${id}: compare la sua clip`, a === id, (a ? 'attiva: ' + a : 'nessuna immagine') + ' · sonda ' + await js('document.querySelector("#pbProbe").getAttribute("transform")') + ' · bersaglio ' + w);
    if (id === 'ruq' && a === id) {
      await pausa(900);
      verifica('  la clip si vede a piena luminosità', await js('(()=>{const e=[...document.querySelectorAll("[data-us]")].find(x=>!x.hidden);const s=e.querySelector(".scr"),m=s.querySelector("video,img,canvas");const vis=m&&(m.tagName==="VIDEO"?m.readyState>=2:m.tagName==="IMG"?m.naturalWidth>0:true);return !!vis&&+getComputedStyle(s).opacity>.95})()'));
      await foto('3-sonda-su-ruq');
      await tocca('#pbForm [data-g="alterato"]');
      verifica('  "Alterato" mostra l\'elenco delle alterazioni', await js('document.querySelectorAll("#pbForm input[name=alt]").length>0'));
      await tocca('#pbForm .opts label');
      verifica('  il giudizio è salvato nella bozza', await js('(()=>{const d=JSON.parse(localStorage.getItem("ecosim:v2:draft:caso-2"));return !!(d&&d.w.ruq&&d.w.ruq.g==="alterato"&&d.w.ruq.a)})()'), await js('JSON.stringify(JSON.parse(localStorage.getItem("ecosim:v2:draft:caso-2")).w.ruq)'));
      await centro('.pb-svg');
      pos = await sulPaziente('.pb-svg', w[0], w[1] + 42);
    }
  }
  verifica('trascinare la sonda non fa scorrere la pagina', scorrimento < 1, 'spostamento massimo ' + scorrimento + ' px');
  const fuori = await sulPaziente('.pb-svg', 600, 300 + 42);
  await trascina(pos, fuori);
  verifica('fuori dalle finestre lo schermo torna vuoto', (await attiva()) === null && await js('!document.querySelector("#pbIdle").hidden'));
  const stato = await js('document.querySelector("#pbN").textContent+" · "+[...document.querySelectorAll("#pbChips span")].map(s=>s.textContent).join(" | ")');
  verifica('tutte le finestre risultano trovate', !/da trovare/.test(stato), stato);
  await foto('3-sonda-fine');
  await tocca('#next');
  verifica('si passa a diagnosi e decisione', await js('!!document.querySelector("input[name=d]")'));
  await foto('3-diagnosi');

  /* --- 4. invio e console --- */
  console.log('\n4. Invio delle risposte');
  await tocca('input[name=d]'); await tocca('input[name=c]'); await tocca('#send'); await tocca('#yes');
  verifica('risposte inviate', await js('/Risposte inviate/.test(document.querySelector("#app").textContent)'));
  verifica('la risposta è registrata (su questo dispositivo)', await js('JSON.parse(localStorage.getItem("ecosim:v2:resp:caso-2")||"[]").length===1'));

  /* --- 5. tutte le clip della libreria --- */
  console.log('\n5. Clip della libreria (pagina crediti)');
  await apri('#crediti'); await pausa(2500);
  const clip = await js('Promise.all([...document.querySelectorAll("#app video,#app img")].map(m=>new Promise(r=>{const nome=(m.currentSrc||m.src).split("/").pop();if(m.tagName==="IMG"){if(m.complete)return r([nome,m.naturalWidth>0]);m.onload=()=>r([nome,true]);m.onerror=()=>r([nome,false]);return}if(m.readyState>=2)return r([nome,true]);m.onloadeddata=()=>r([nome,true]);m.onerror=()=>r([nome,false]);m.load();setTimeout(()=>r([nome,m.readyState>=2]),8000)})))');
  const rotte = clip.filter((c) => !c[1]).map((c) => c[0]);
  verifica('tutte le clip si caricano', clip.length > 0 && !rotte.length, clip.length + ' clip' + (rotte.length ? ', non caricate: ' + rotte.join(', ') : ''));
  verifica('nessuna clip WebM o GIF rimasta', !clip.some((c) => /\.(webm|gif)$/i.test(c[0])), clip.filter((c) => /\.mp4$/i.test(c[0])).length + ' in MP4');
  verifica('nessun avviso "non si apre"', await js('!document.querySelector(".us .err")'));
  /* --- 6. collegamento vero a Supabase (solo con --online: lascia UNA risposta di prova sul caso 1) --- */
  if (ONLINE) {
    console.log('\n6. Collegamento a Supabase (risposta di prova sul caso 1)');
    await apri('', true); await pulisci();
    await apri('#docente', true);
    verifica('la console chiede l\'accesso del docente', await js('!!document.querySelector("#lg #lgP")'));
    await apri('#caso-1', true);
    await tocca('#go'); await tocca('#next'); await tocca('input[name=d]'); await tocca('input[name=c]'); await tocca('#send'); await tocca('#yes');
    let msg = ''; for (let i = 0; i < 40; i++) { msg = await js('(document.querySelector("#sync")||{}).textContent||""'); if (/registrate/.test(msg)) break; await pausa(250); }
    verifica('la risposta arriva al database', /Risposte registrate/.test(msg), msg);
    verifica('la coda di invio è vuota', await js('JSON.parse(localStorage.getItem("ecosim:v2:outbox")||"[]").length===0'));
    await foto('6-inviato-online');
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
