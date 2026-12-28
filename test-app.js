// ============================================================
//  Facile Preventivo — Test automatici
//  Uso:  node test-app.js
//  Regola: NON si rilascia se questo script non è 🟢 TUTTO VERDE.
// ============================================================
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const crypto = require('crypto');

const FILES = ['link.js', 'app.js', 'foto.js', 'firma.js', 'preventivo.js', 'pianta.js', 'invio.js'];

let pass = 0, fail = 0;
function check(name, ok, detail) {
  console.log((ok ? '✅ PASS' : '❌ FAIL') + '  ' + name + (!ok && detail ? '  → ' + detail : ''));
  ok ? pass++ : fail++;
}

// --- Carica l'app in una finta pagina (sandbox), con un dato localStorage iniziale.
function loadApp(seed) {
  const code = FILES.map(f => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n;\n');
  const noop = () => {};
  const mk = (id) => ({
    id, style: {}, checked: false, value: '', textContent: '', innerHTML: '', dataset: {},
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    appendChild: noop, remove: noop, click: noop, setAttribute: noop,
    addEventListener: noop, focus: noop, closest: () => null,
    querySelector: () => null, querySelectorAll: () => [],
  });
  const els = {};
  const sb = {
    console, Math, Date, JSON, parseFloat, parseInt, isNaN, isFinite,
    Number, String, Array, Object, Map, Set, Uint8Array, Int32Array, encodeURIComponent, decodeURIComponent,
    setTimeout: noop, clearTimeout: noop, alert: noop, confirm: () => true,
    requestAnimationFrame: noop, performance: { now: () => 0 }, matchMedia: () => ({ matches: false, addEventListener: noop }),
  };
  sb.document = { getElementById: (id) => (els[id] = els[id] || mk(id)), createElement: () => mk('x'), querySelectorAll: () => [], querySelector: () => null, addEventListener: noop, body: mk('body') };
  sb.window = sb; sb.window.addEventListener = noop; sb.scrollTo = noop; sb.navigator = {}; sb.globalThis = sb;
  sb.history = { pushState: noop, back: noop, state: null };
  sb.localStorage = { getItem: (k) => (k in seed ? seed[k] : null), setItem: (k, v) => { seed[k] = String(v); }, removeItem: (k) => { delete seed[k]; } };
  sb.Blob = function (p) { this._ = p.join(''); };
  sb.URL = { createObjectURL: (b) => { sb._json = b._; return 'blob:x'; }, revokeObjectURL: noop };
  sb.FileReader = function () { this.readAsText = () => { this.result = sb._json; if (this.onload) this.onload(); }; };
  sb._els = els;
  vm.createContext(sb);
  vm.runInContext(code, sb);
  return sb;
}
// Simula l'avvio dell'app (quello che gira al caricamento della pagina).
function boot(sb) { sb.wzInit(); sb.wzNuovo(); sb.aggStats(); sb.caricaImpresa(); }
const run = (sb, js) => vm.runInContext(js, sb);
const near = (a, b) => Math.abs(a - b) < 1e-6;

// Documento d'esempio deterministico (usato da più test).
const DOC = {
  v: 2, id: 1, numero: '📄 P–2026/001', data: '10/03/2026', dataISO: '2026-03-10T09:00:00.000Z', stato: 'bozza', mod: 1, via: 'manuale',
  cliente: { nome: 'Mario Rossi', tel: '333', email: '', indirizzo: 'Via Roma 1' },
  prezzi: { dp: 12, ms: 18, pp: 30, ir: 22, tp: 6.5, ts: 7, cs: 35, sm: 250 },
  sconto: 5, iva: 22, validita: 30, totale: 0,
  locali: [
    { id: 1, nome: 'Soggiorno', L: 7, W: 5, H: 2.7, lav: { tp: true, ts: true }, imp: {}, inf: [], man: [], note: '' },
    { id: 2, nome: 'Bagno', L: 2.5, W: 2, H: 2.7, lav: { tp: true, ts: true, pp: true },
      imp: { id: { on: true, p: 1800, nota: '5 punti acqua' } },
      inf: [{ tipo: 'finestra', lung: 600, alt: 900, ante: 1, apr: 'ribalta', prezzo: 420 }],
      man: [{ nome: 'Posa rivestimento', q: 18, u: 'm²', p: 35 }, { nome: '', q: 3, u: 'pz', p: 99 }],
      note: 'Piastrelle scelte dal cliente' },
    { id: 3, nome: 'Ripostiglio', L: 0, W: 0, H: 2.7, lav: { tp: true, sm: true }, imp: {}, inf: [], man: [], note: '' },
  ],
};

console.log('— Test su ' + FILES.join(' + ') + ' —\n');

// 1) Avvio con memoria VUOTA (utente nuovo): non deve crashare.
try { boot(loadApp({})); check('Avvio con memoria vuota (utente nuovo)', true); }
catch (e) { check('Avvio con memoria vuota (utente nuovo)', false, e.message); }

// 2) Avvio con dati CORROTTI o di vecchie versioni: non deve crashare.
try {
  const sb = loadApp({ mv_prev: '{rotto', mv_impresa: 'null', mv_listino: '[1,2]', mv_del: 'x' });
  boot(sb);
  const sb2 = loadApp({ mv_prev: JSON.stringify([{ id: 5, numero: 'P-1', mestiere: 'elettricista', locali: [{ nome: 'Sala', lavori: ['Punto luce'] }] }]) });
  boot(sb2);
  const html = run(sb2, 'prevItemHTML(preventivi[0], false)');
  const apre = run(sb2, 'wzApri(5)');
  check('Avvio con dati corrotti / vecchio formato', html.includes('Vecchia versione') && apre === false, 'vecchio documento non gestito');
} catch (e) { check('Avvio con dati corrotti / vecchio formato', false, e.message); }

// 3) Calcoli: superfici, infissi tolti dalle pareti, quantità automatiche, totali.
try {
  const sb = loadApp({});
  const d = sb.normalizzaDoc(JSON.parse(JSON.stringify(DOC)));
  const bagno = d.locali[1];
  const s = sb.locSup(bagno);
  // pareti lorde 2×(2,5+2)×2,7 = 24,3 − finestra 0,6×0,9 = 0,54 → 23,76
  const supOk = near(s.lordo, 24.3) && near(s.ded, 0.54) && near(s.pareti, 23.76) && near(s.pavimento, 5);
  // Bagno: 23,76×6,5 + 5×7 + 5×30 + 1800 + 420 + 18×35 (la riga senza nome non conta)
  const totBagno = 23.76 * 6.5 + 35 + 150 + 1800 + 420 + 630;
  const totSogg = 64.8 * 6.5 + 35 * 7;
  // Ripostiglio senza misure: tinteggiatura senza importo a corpo → non entra;
  // lo smaltimento (prima lavoro del locale) diventa una voce del cantiere da 250
  const T = sb.docTotali(d);
  const sub = totBagno + totSogg + 250, imp = sub * 0.95;
  const locTot = run(sb, 'locTot');
  const cant = JSON.stringify(d.cantiere.map(x => [x.nome, x.p]));
  const ok = supOk && near(locTot(bagno, d.prezzi), totBagno) && near(locTot(d.locali[2], d.prezzi), 0) && cant === '[["Smaltimento macerie",250]]'
    && near(T.sub, sub) && near(T.imp, imp) && near(T.tot, imp * 1.22) && sb.locRighe(bagno, d.prezzi).length === 6;
  check('Calcoli: superfici, infissi, quantità automatiche e totali', ok, JSON.stringify({ s, T }));
} catch (e) { check('Calcoli: superfici, infissi, quantità automatiche e totali', false, e.message); }

// 4) PDF: contiene cliente, locali, voci, note, disegno dell'infisso e totale;
//    è deterministico (stesso documento → stesso HTML).
try {
  const sb = loadApp({ mv_impresa: JSON.stringify({ nome: 'Rossi Costruzioni', piva: '123' }) });
  boot(sb);
  const h1 = sb.buildPdfPrev(DOC), h2 = sb.buildPdfPrev(DOC);
  const T = sb.docTotali(sb.normalizzaDoc(JSON.parse(JSON.stringify(DOC))));
  const ok = h1 === h2 && h1.includes('Rossi Costruzioni') && h1.includes('Mario Rossi') && h1.includes('P–2026/001')
    && h1.includes('Soggiorno') && h1.includes('Impianto idraulico') && h1.includes('5 punti acqua')
    && h1.includes('Finestra 600×900 mm') && h1.includes('stroke-dasharray') && h1.includes('Posa rivestimento')
    && h1.includes('Piastrelle scelte dal cliente') && h1.includes(run(sb, 'prEur')(T.tot)) && h1.includes('Sconto 5%')
    && h1.includes('Per tutto il cantiere') && h1.includes('Smaltimento macerie');
  const sha = crypto.createHash('sha256').update(h1).digest('hex').slice(0, 16);
  check('PDF del preventivo: contenuti e determinismo (sha ' + sha + ')', ok, 'contenuto mancante');
} catch (e) { check('PDF del preventivo: contenuti e determinismo', false, e.message); }

// 5) Escape HTML: nomi e note con caratteri speciali non rompono il markup.
try {
  const sb = loadApp({});
  boot(sb);
  const evil = JSON.parse(JSON.stringify(DOC));
  evil.cliente.nome = '"><img src=x onerror=1>';
  evil.locali[0].nome = '<script>alert(1)</script>';
  evil.locali[1].note = '</td><b>x';
  evil.locali[1].man[0].nome = '<i onmouseover=1>';
  const pdf = sb.buildPdfPrev(evil);
  const item = sb.prevItemHTML(evil, false);
  run(sb, 'doc=normalizzaDoc(' + JSON.stringify(evil) + '); wzStep=1; wzRender(); wzStep=2; wzRender(); wzStep=3; wzRender();');
  const scr = run(sb, 'wzSchermata()');
  const bad = s => s.includes('"><img') || s.includes('<script>') || s.includes('</td><b>') || s.includes('<i onmouseover');
  check('Escape HTML: PDF, archivio ed editor', !bad(pdf) && !bad(item) && !bad(scr), 'markup non escapato');
} catch (e) { check('Escape HTML: PDF, archivio ed editor', false, e.message); }

// 6) Editor: salvataggio (serve il nome), listino dei prezzi ricordato, riapertura.
try {
  const seed = {};
  const sb = loadApp(seed);
  boot(sb);
  const senzaNome = run(sb, 'wzSalvaOra()');   // documento vuoto: non si salva
  run(sb, `doc.cliente.nome='Anna'; wzAddLocale('Cucina'); doc.locali[0].L=4; doc.locali[0].W=3; doc.locali[0].lav.tp=true;
           doc.prezzi.tp=9; wzNelListino(); wzSalvaOra();`);
  const salvati = JSON.parse(seed.mv_prev);
  const listino = JSON.parse(seed.mv_listino);
  const nuovo = run(sb, 'wzNuovo(); doc.prezzi.tp');
  const riapre = run(sb, `wzApri(${salvati[0].id}) && doc.cliente.nome==='Anna' && wzStep===3`);
  const ok = senzaNome === false && salvati.length === 1 && salvati[0].v === 2 && near(salvati[0].totale, 37.8 * 9 * 1.22)
    && listino.tp === 9 && nuovo === 9 && riapre === true;
  check('Editor: salvataggio, listino prezzi e riapertura', ok, JSON.stringify({ senzaNome, n: salvati.length, tot: salvati[0] && salvati[0].totale, listino, nuovo, riapre }));
} catch (e) { check('Editor: salvataggio, listino prezzi e riapertura', false, e.message); }

// 7) Backup: esporta → svuota → importa, i dati devono tornare identici.
try {
  const seed = {
    mv_prev: JSON.stringify([DOC]),
    mv_impresa: JSON.stringify({ nome: 'MarEva', piva: '123' }),
    mv_listino: JSON.stringify({ tp: 8 }),
  };
  const before = JSON.stringify([seed.mv_prev, seed.mv_impresa, seed.mv_listino]);
  const sb = loadApp(seed);
  sb.esportaBackup();
  ['mv_prev', 'mv_impresa', 'mv_listino'].forEach((k) => delete seed[k]);
  sb.importaBackup({ name: 'b.json' });
  const after = JSON.stringify([seed.mv_prev, seed.mv_impresa, seed.mv_listino]);
  check('Backup: esporta → importa restituisce dati identici', before === after, after.slice(0, 200));
} catch (e) { check('Backup: esporta → importa restituisce dati identici', false, e.message); }

// 8) Sync: fusione documenti per id (vince il piu' recente, pari merito al
//    locale) e tombstone (gli eliminati non "risorgono" dal cloud).
try {
  const sb = loadApp({});
  const locale = [{ id: 1, mod: 10, n: 'a-locale' }, { id: 2, mod: 5, n: 'b-locale' }];
  const cloud = [{ id: 2, mod: 9, n: 'b-cloud' }, { id: 3, mod: 1, n: 'c-cloud' }, { id: 4, mod: 7, n: 'd-cloud' }];
  const fusi = sb.mergeById(locale, cloud);
  const byId = Object.fromEntries(fusi.map(x => [x.id, x.n]));
  const dels = [{ id: '3', ts: 2 }, { id: '4', ts: 3 }];
  const vivi = sb.applicaTombstone(fusi, dels).map(x => x.id).sort().join(',');
  const delFusi = sb.mergeDel([{ id: '9', ts: 1 }], [{ id: '9', ts: 4 }, { id: '8', ts: 2 }]);
  const ok = fusi.length === 4
    && byId[1] === 'a-locale' && byId[2] === 'b-cloud' && byId[3] === 'c-cloud'
    && vivi === '1,2,4'
    && delFusi.length === 2 && delFusi.find(t => t.id === '9').ts === 4;
  check('Sync: fusione per id e tombstone eliminazioni', ok, `fusi=${JSON.stringify(byId)} vivi=${vivi}`);
} catch (e) { check('Sync: fusione per id e tombstone eliminazioni', false, e.message); }

// 9) Guida al primo utilizzo: ogni passo punta a un elemento che esiste
//    davvero in index.html, e avvio/avanzamento/chiusura non crashano.
try {
  const sb = loadApp({});
  boot(sb);
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const passi = JSON.parse(run(sb, 'JSON.stringify(GUIDA_PASSI)'));
  const targetsOk = passi.every(p => !p.el || html.includes('id="' + p.el + '"'));
  const mockOk = ['flusso', 'preventivo', 'pdf'].every(m => run(sb, `mockGuida('${m}')`).includes('<svg'));
  run(sb, 'Guida.avvia(); Guida.avanti(); Guida.chiudi();');
  const vista = run(sb, 'Store.getGuidaVista()');
  check('Guida: passi validi, mockup e ciclo di vita', passi.length >= 5 && targetsOk && mockOk && vista === true,
    `passi=${passi.length} targetsOk=${targetsOk} mockOk=${mockOk} vista=${vista}`);
} catch (e) { check('Guida: passi validi, mockup e ciclo di vita', false, e.message); }

// 10) Abbonamento: gating spento di default (prezzi vuoti), limite e stato
//     abbonato quando acceso, contatore che cresce e non si azzera.
try {
  const sb = loadApp({});
  boot(sb);
  const r1 = run(sb, 'Abbo.gatingAttivo()===false && Abbo.puoCreare()===true');
  run(sb, `STRIPE_PREZZI.mensile='price_test'; localStorage.setItem('mv_stat', JSON.stringify({prevCreati:5}));`);
  const r2 = run(sb, 'Abbo.gatingAttivo()===true && Abbo.puoCreare()===false && Abbo.rimasti()===0');
  run(sb, `localStorage.setItem('mv_abbo', JSON.stringify({attivo:true, fine: Date.now()+86400000}));`);
  const r3 = run(sb, 'Abbo.attivo()===true && Abbo.puoCreare()===true');
  run(sb, `localStorage.setItem('mv_abbo', JSON.stringify({attivo:true, fine: Date.now()-1000}));`);
  const r4 = run(sb, 'Abbo.attivo()===false && Abbo.puoCreare()===false');
  run(sb, 'Abbo.registraCreazione()');
  const r5 = run(sb, 'Abbo.usati()===6');
  run(sb, `localStorage.setItem('mv_stat', JSON.stringify({prevCreati:0})); localStorage.setItem('mv_abbo','{}');`);
  const r6 = run(sb, 'Abbo.usati()===1 && Abbo.puoCreare()===true');
  run(sb, `localStorage.setItem('mv_stat_dev', JSON.stringify({prevCreati:5}));`);
  const r7 = run(sb, 'Abbo.usati()===5 && Abbo.puoCreare()===false');
  // col limite raggiunto un NUOVO preventivo non si salva (i vecchi sì)
  const r8 = run(sb, `wzNuovo(); doc.cliente.nome='X'; wzSalvaOra()===false && preventivi.length===0`);
  check('Abbonamento: gating, limite, stato e contatore (account+dispositivo)', r1 && r2 && r3 && r4 && r5 && r6 && r7 && r8,
    `r1=${r1} r2=${r2} r3=${r3} r4=${r4} r5=${r5} r6=${r6} r7=${r7} r8=${r8}`);
} catch (e) { check('Abbonamento: gating, limite, stato e contatore (account+dispositivo)', false, e.message); }

// 11) Isolamento account: un nuovo account NON eredita i dati locali del
//     precedente; al ritorno del primo account i suoi dati tornano.
try {
  const seed = {
    mv_uid: 'utenteA',
    mv_prev: JSON.stringify([DOC]),
    mv_impresa: JSON.stringify({ nome: 'Impresa A' }),
    mv_listino: JSON.stringify({ tp: 8 }),
    mv_stat_dev: JSON.stringify({ prevCreati: 5 }),
  };
  const sb = loadApp(seed);
  boot(sb);
  const primaN = run(sb, 'preventivi.length');
  run(sb, 'preparaDatiPerUtente("utenteB")');
  const dopo = JSON.parse(run(sb,
    `JSON.stringify({n:preventivi.length, imp:impresa.nome||'', uid:localStorage.getItem('mv_uid'), stash:!!localStorage.getItem('mv_saved_utenteA'), usati:Abbo.usati(), listino:Store.loadListino().tp||0, docNome:doc.cliente.nome})`));
  run(sb, 'preparaDatiPerUtente("utenteA")');
  const ritorno = JSON.parse(run(sb,
    `JSON.stringify({n:preventivi.length, nome:(preventivi[0]||{}).cliente ? preventivi[0].cliente.nome : '', listino:Store.loadListino().tp||0, stashB:!!localStorage.getItem('mv_saved_utenteB'), stashA:!!localStorage.getItem('mv_saved_utenteA')})`));
  const ok = primaN === 1
    && dopo.n === 0 && dopo.imp === '' && dopo.uid === 'utenteB' && dopo.stash === true && dopo.usati === 5 && dopo.listino === 0 && dopo.docNome === ''
    && ritorno.n === 1 && ritorno.nome === 'Mario Rossi' && ritorno.listino === 8 && ritorno.stashB === true && ritorno.stashA === false;
  check('Isolamento account: switch pulito e ripristino al ritorno', ok, `prima=${primaN} dopo=${JSON.stringify(dopo)} ritorno=${JSON.stringify(ritorno)}`);
} catch (e) { check('Isolamento account: switch pulito e ripristino al ritorno', false, e.message); }

// 12) Disegno tecnico degli infissi: aperture corrette e quote in mm.
try {
  const sb = loadApp({});
  const a = (apr, ante) => JSON.stringify(sb.apertureInfisso({ apr, ante }));
  const svg = sb.disegnoInfisso({ tipo: 'portafinestra', lung: 1400, alt: 2300, ante: 2, apr: 'battente' });
  const ok = a('battente', 2) === '["battente-sx","battente-dx"]' && a('ribalta', 1) === '["ribalta-dx"]'
    && a('scorrevole', 2) === '["fissa","scorrevole-sx"]' && a('fissa', 3) === '["fissa","fissa","fissa"]'
    && svg.includes('<svg') && svg.includes('>1400<') && svg.includes('>2300<') && svg.includes('stroke-dasharray');
  check('Infissi: aperture e disegno con quote', ok, svg.slice(0, 80));
} catch (e) { check('Infissi: aperture e disegno con quote', false, e.message); }

// 13) Pianta (senza schermo): stanze disegnate → locali, porta tra due stanze
//     tolta dalle pareti di entrambe (prezzata solo se si mette un prezzo),
//     messa in scala con le misure, pianta nel PDF.
try {
  const sb = loadApp({});
  boot(sb);
  const C = 12, k = 4, P = (x, y) => ({ x: x * k * C, y: y * k * C });
  const seg = (a, b, c, d) => { const p = P(a, b), q = P(c, d); return { x1: Math.min(p.x, q.x), y1: Math.min(p.y, q.y), x2: Math.max(p.x, q.x), y2: Math.max(p.y, q.y) }; };
  // schizzo "a occhio": due stanze 6×8 affiancate (fuori proporzione)
  const d = JSON.parse(JSON.stringify(DOC));
  d.via = 'disegno'; d.locali = [];
  d.pianta = { walls: [seg(0,0,6,0), seg(6,0,12,0), seg(0,8,6,8), seg(6,8,12,8), seg(0,0,0,8), seg(12,0,12,8), seg(6,0,6,8)],
               rooms: [], infissi: [{ id: 'p1', o: 'V', x: 6 * k * C, y: 4 * k * C, tipo: 'porta', w: .8, h: 2.1, sill: 0 }] };
  run(sb, 'doc=normalizzaDoc(' + JSON.stringify(d) + '); Pianta.aggiornaDoc(doc);');
  const r1 = JSON.parse(run(sb, 'JSON.stringify(doc.locali.map(l=>({id:l.id, inPianta:l.inPianta, inf:l.inf.length, ded:l.dedExtra})))'));
  const collegati = r1.length === 2 && r1.every(l => l.inPianta) && r1[0].inf === 1 && r1[1].ded === 1.68 && r1[0].ded === 0;
  const nonPrezzata = run(sb, 'locRighe(doc.locali[0], doc.prezzi).length') === 0;
  // misure vere: 4×5 e 3,5×5 → in scala le due stanze hanno queste proporzioni
  run(sb, `doc.locali[0].nome='Soggiorno'; doc.locali[0].L=4; doc.locali[0].W=5; doc.locali[1].nome='Camera'; doc.locali[1].L=3.5; doc.locali[1].W=5; doc.locali[0].lav.tp=true;`);
  const esito = JSON.parse(run(sb, 'JSON.stringify(Pianta.scala(doc))'));
  const st = JSON.parse(run(sb, 'JSON.stringify(doc.pianta.anteprima.stanze.map(s=>[s.w,s.h]))'));
  const PPM = C * 20;
  const scalaOk = esito.esito === 'ok' && esito.avvisi.length === 0 && run(sb, 'doc.pianta.inScala') === true
    && Math.abs(st[0][0] / PPM - 4) < .06 && Math.abs(st[0][1] / PPM - 5) < .06 && Math.abs(st[1][0] / PPM - 3.5) < .06;
  // pareti Soggiorno: 2×9×2,7 = 48,6 − porta 1,68 = 46,92
  const pareti = run(sb, 'locSup(doc.locali[0]).pareti');
  const pdf = run(sb, 'buildPdfPrev(doc)');
  const pdfOk = pdf.includes('Pianta dei locali') && pdf.includes('aria-label="Pianta dei locali"') && pdf.includes('Soggiorno') && !pdf.includes('Porta interna');
  const svgMis = run(sb, "svgPianta(doc,'misure')");
  check('Pianta: stanze→locali, porte, messa in scala e PDF', collegati && nonPrezzata && scalaOk && near(pareti, 46.92) && pdfOk && svgMis.includes('data-room="1"'),
    JSON.stringify({ r1, nonPrezzata, esito, st, pareti, pdfOk }));
} catch (e) { check('Pianta: stanze→locali, porte, messa in scala e PDF', false, e.message); }

// 14) Lavori "in tutti i locali": una spunta vale per ogni stanza, le eccezioni
//     restano per locale, i locali aggiunti dopo li ricevono; listino col segno _ok.
try {
  const sb = loadApp({ mv_listino: JSON.stringify({ tp: 8, _ok: 1 }) });
  boot(sb);
  run(sb, `doc.cliente.nome='Test'; doc.via='manuale'; wzStep=1;
    wzAddLocale('Soggiorno'); wzAddLocale('Bagno');
    doc.locali.forEach(l=>{ l.L=4; l.W=3; });
    wzStep=2; wzRender();
    wzChange({target:{dataset:{tutti:'tp'}, checked:true}});
    doc.locali[1].lav.tp=false;           // eccezione: niente tinteggiatura nel bagno
    wzAddLocale('Camera');`);
  const r = JSON.parse(run(sb, `JSON.stringify({lav:doc.locali.map(l=>!!l.lav.tp), prezzo:doc.prezzi.tp, ok:'_ok' in doc.prezzi, diff:wzDiff(doc.locali[1]), passi:passiLbl().length})`));
  const ok = r.lav.join() === 'true,false,true' && r.prezzo === 8 && r.ok === false
    && r.diff.includes('senza tinteggiatura pareti') && r.passi === 3;
  check('Lavori in tutti i locali, eccezioni, listino', ok, JSON.stringify(r));
} catch (e) { check('Lavori in tutti i locali, eccezioni, listino', false, e.message); }

// 15) Senza misure: lavori a corpo; togliere la pianta lascia i locali.
try {
  const sb = loadApp({});
  boot(sb);
  run(sb, `doc=normalizzaDoc(${JSON.stringify(DOC)});`);
  const rip = JSON.parse(run(sb, `doc.locali[2].lav.ts=true; doc.locali[2].corpo={tp:300}; JSON.stringify(locRighe(doc.locali[2], doc.prezzi).map(r=>[r.nome,r.u,r.tot]))`));
  // Ripostiglio senza misure: tinteggiatura pareti a corpo 300, soffitto senza importo (escluso)
  const corpoOk = JSON.stringify(rip) === JSON.stringify([['Tinteggiatura pareti','a corpo',300]]);
  run(sb, `doc.via='disegno'; doc.pianta={walls:[]}; doc.locali[1].inPianta=true; doc.locali[1].daPianta=true;
           doc.locali[1].inf.push({tipo:'porta',lung:800,alt:2100,ante:1,apr:'battente',prezzo:0,pid:'p9'});
           doc.locali[1].dedExtra=1.5; wzTogliPianta();`);
  const dopo = JSON.parse(run(sb, `JSON.stringify({via:doc.via, p:doc.pianta, n:doc.locali.length, inf:doc.locali[1].inf.length, pid:doc.locali[1].inf.some(x=>x.pid), ded:doc.locali[1].dedExtra, flag:'daPianta' in doc.locali[1]})`));
  const togliOk = dopo.via === 'manuale' && dopo.p === null && dopo.n === 3 && dopo.inf === 1 && !dopo.pid && dopo.ded === 0 && !dopo.flag;
  check('Senza misure (a corpo) e pianta tolta', corpoOk && togliOk, JSON.stringify({ rip, dopo }));
} catch (e) { check('Senza misure (a corpo) e pianta tolta', false, e.message); }

// 16) Usa come modello: stessi locali e lavori, cliente vuoto, nuovo numero;
//     si salva solo quando c'è il nome. Elimina in blocco dei vecchi.
try {
  const vecchio = { id: 7, numero: 'P-1', mestiere: 'muratore', locali: [] };
  const seed = { mv_prev: JSON.stringify([DOC, vecchio]) };
  const sb = loadApp(seed);
  boot(sb);
  const r = JSON.parse(run(sb, `wzModello(1); JSON.stringify({nome:doc.cliente.nome, tel:doc.cliente.tel, loc:doc.locali.length, num:doc.numero, id:doc.id, stato:doc.stato, step:wzStep, n:preventivi.length})`));
  run(sb, `doc.cliente.nome='Nuovo'; wzSalvaOra(); eliminaVecchi();`);
  const dopo = JSON.parse(run(sb, `JSON.stringify(preventivi.map(p=>[p.id===1?'orig':(p.v===2?'nuovo':'vecchio'), p.cliente&&p.cliente.nome]))`));
  const ok = r.nome === '' && r.tel === '' && r.loc === 3 && r.id !== 1 && r.stato === 'bozza' && r.step === 1 && r.n === 2
    && dopo.length === 2 && dopo.some(x => x[0] === 'orig' && x[1] === 'Mario Rossi') && dopo.some(x => x[0] === 'nuovo' && x[1] === 'Nuovo');
  check('Usa come modello (cliente nuovo) ed eliminazione dei vecchi', ok, JSON.stringify({ r, dopo }));
} catch (e) { check('Usa come modello (cliente nuovo) ed eliminazione dei vecchi', false, e.message); }

// 17) Misure dei muri: da sole bastano per la messa in scala, finiscono nella pianta del PDF.
try {
  const sb = loadApp({});
  boot(sb);
  const C = 12, k = 4, P = (x, y) => ({ x: x * k * C, y: y * k * C });
  const seg = (a, b, c, d) => { const p = P(a, b), q = P(c, d); return { x1: Math.min(p.x, q.x), y1: Math.min(p.y, q.y), x2: Math.max(p.x, q.x), y2: Math.max(p.y, q.y) }; };
  const d = JSON.parse(JSON.stringify(DOC));
  d.via = 'disegno'; d.locali = [];
  d.pianta = { walls: [seg(0,0,6,0), seg(0,8,6,8), seg(0,0,0,8), seg(6,0,6,8)], rooms: [], infissi: [],
               quote: [{ o: 'H', c: 0, a: 0, b: 6 * k * C, val: 4.5 }, { o: 'V', c: 0, a: 0, b: 8 * k * C, val: 3 }] };
  run(sb, 'doc=normalizzaDoc(' + JSON.stringify(d) + '); Pianta.aggiornaDoc(doc);');
  const esito = JSON.parse(run(sb, 'JSON.stringify(Pianta.scala(doc))'));
  const st = JSON.parse(run(sb, 'JSON.stringify(doc.pianta.anteprima.stanze.map(s=>[s.w,s.h]))'));
  const q = JSON.parse(run(sb, 'JSON.stringify(doc.pianta.anteprima.quote.filter(x=>!x.d).map(x=>x.txt))'));
  const qd = JSON.parse(run(sb, 'JSON.stringify(doc.pianta.anteprima.quote.filter(x=>x.d).map(x=>x.txt))'));   // muri opposti: ricavati
  const PPM = C * 20;
  const svg = run(sb, "svgPianta(doc,'pdf')");
  const ok = esito.esito === 'ok' && Math.abs(st[0][0] / PPM - 4.5) < .06 && Math.abs(st[0][1] / PPM - 3) < .06
    && q.join() === '4,50 m,3,00 m' && qd.sort().join() === '3,00 m,4,50 m' && svg.includes('4,50 m');
  check('Misure dei muri: messa in scala e pianta del PDF', ok, JSON.stringify({ esito, st, q }));
} catch (e) { check('Misure dei muri: messa in scala e pianta del PDF', false, e.message); }

// 18) Coerenza: una stanza dentro una misura più grande non può superarla
//     (tolleranza 0,5 m); le misure coerenti passano.
try {
  const sb = loadApp({});
  boot(sb);
  const C = 12, k = 4, P = (x, y) => ({ x: x * k * C, y: y * k * C });
  const seg = (a, b, c, d) => { const p = P(a, b), q = P(c, d); return { x1: Math.min(p.x, q.x), y1: Math.min(p.y, q.y), x2: Math.max(p.x, q.x), y2: Math.max(p.y, q.y) }; };
  const d = JSON.parse(JSON.stringify(DOC));
  d.via = 'disegno'; d.locali = [];
  // casa larga 6 m (misura del muro in alto, per intero), divisa in due stanze
  d.pianta = { walls: [seg(0,0,12,0), seg(0,8,12,8), seg(0,0,0,8), seg(12,0,12,8), seg(6,0,6,8)], rooms: [], infissi: [],
               quote: [{ o: 'H', c: 0, a: 0, b: 12 * k * C, val: 6 }] };
  run(sb, 'doc=normalizzaDoc(' + JSON.stringify(d) + '); Pianta.aggiornaDoc(doc);');
  const id = run(sb, 'doc.locali[0].id');
  const troppo = run(sb, `Pianta.controllaLocale(doc, ${id}, 7, 4).errore`);
  const tolleranza = run(sb, `Pianta.controllaLocale(doc, ${id}, 6.3, 4).errore`);
  const giusta = run(sb, `Pianta.controllaLocale(doc, ${id}, 3.5, 4).errore`);
  // larghezza senza altre misure verticali: non è un errore, ma è 5 volte quel che sembra → conferma
  const dubbio = run(sb, `Pianta.controllaLocale(doc, ${id}, 3.5, 20).dubbio`);
  // con la prima stanza a 3,5 m, la seconda ci sta in ~2,5 m (± 0,5)
  run(sb, `doc.locali[0].L=3.5; doc.locali[0].W=4;`);
  const id2 = run(sb, 'doc.locali[1].id');
  const seconda = run(sb, `Pianta.controllaLocale(doc, ${id2}, 4, 4).errore`);
  const secondaOk = run(sb, `Pianta.controllaLocale(doc, ${id2}, 2.5, 4).errore`);
  const ok = typeof troppo === 'string' && troppo.includes('non torna') && tolleranza === null && giusta === null
    && typeof seconda === 'string' && secondaOk === null && typeof dubbio === 'string' && dubbio.includes('Confermi');
  check('Coerenza delle misure con il disegno (tolleranza 0,5 m)', ok, JSON.stringify({ troppo, tolleranza, giusta, seconda, secondaOk, dubbio }));
} catch (e) { check('Coerenza delle misure con il disegno (tolleranza 0,5 m)', false, e.message); }

// 19) Codine oltre gli angoli: tolte; spallette dei vani porta: lasciate.
try {
  const sb = loadApp({});
  boot(sb);
  const W = (x1, y1, x2, y2) => ({ x1, y1, x2, y2 });
  // rettangolo 0..240 × 0..240, il muro in alto va oltre l'angolo destro di 24 (2 quadretti)
  const conCoda = [W(0,0,264,0), W(0,240,240,240), W(0,0,0,240), W(240,0,240,240)];
  const r1 = JSON.parse(run(sb, 'JSON.stringify(Pianta._tagliaCode(' + JSON.stringify(conCoda) + ', 36))'));
  const codaTolta = r1.length === 4 && !r1.some(w => w.x2 === 264);
  // spalletta: pezzo di traverso che parte da un muro (vano porta): resta
  const spalletta = [W(0,0,240,0), W(0,240,240,240), W(0,0,0,240), W(240,0,240,240), W(120,0,120,24)];
  const r2 = JSON.parse(run(sb, 'JSON.stringify(Pianta._tagliaCode(' + JSON.stringify(spalletta) + ', 36))'));
  const spallettaResta = r2.some(w => w.x1 === 120 && w.y2 === 24);
  // coda lunga (oltre la soglia): resta, è un muro voluto
  const lunga = [W(0,0,340,0), W(0,240,240,240), W(0,0,0,240), W(240,0,240,240)];
  const r3 = JSON.parse(run(sb, 'JSON.stringify(Pianta._tagliaCode(' + JSON.stringify(lunga) + ', 36))'));
  const lungaResta = r3.some(w => w.x2 === 340);
  // angolo a "#": entrambi i muri vanno oltre
  const doppia = [W(0,0,264,0), W(0,240,240,240), W(0,0,0,240), W(240,-24,240,240)];
  const r4 = JSON.parse(run(sb, 'JSON.stringify(Pianta._tagliaCode(' + JSON.stringify(doppia) + ', 36))'));
  const doppiaTolta = !r4.some(w => w.x2 === 264) && !r4.some(w => w.y1 === -24);
  check('Codine oltre gli angoli tolte, spallette e muri lunghi lasciati', codaTolta && spallettaResta && lungaResta && doppiaTolta,
    JSON.stringify({ codaTolta, spallettaResta, lungaResta, doppiaTolta }));
} catch (e) { check('Codine oltre gli angoli tolte, spallette e muri lunghi lasciati', false, e.message); }

// 20) Misure dedotte e stanze a L: muro intero + un pezzo → l'altro pezzo; le
//     stanze collegate da misure si compilano; la stanza a L non conta il bagno.
try {
  const sb = loadApp({});
  boot(sb);
  const C = 12, k = 4, P = (x, y) => ({ x: x * k * C, y: y * k * C });
  const seg = (a, b, c, d) => { const p = P(a, b), q = P(c, d); return { x1: Math.min(p.x, q.x), y1: Math.min(p.y, q.y), x2: Math.max(p.x, q.x), y2: Math.max(p.y, q.y) }; };
  const d = JSON.parse(JSON.stringify(DOC));
  d.via = 'disegno'; d.locali = [];
  // casa 12×8 (schizzo), bagno nell'angolo in alto a destra (x 8..12, y 0..3)
  d.pianta = { walls: [seg(0,0,12,0), seg(0,8,12,8), seg(0,0,0,8), seg(12,0,12,8), seg(8,0,8,3), seg(8,3,12,3)], rooms: [], infissi: [],
    quote: [ { o:'H', c:0, a:0, b:12*k*C, val:6 },      // muro in alto, intero: 6 m
             { o:'H', c:0, a:0, b:8*k*C, val:4 },       // il suo primo pezzo: 4 m → l'altro è 2 m
             { o:'V', c:0, a:0, b:8*k*C, val:5 },       // muro a sinistra: 5 m
             { o:'V', c:8*k*C, a:0, b:3*k*C, val:1.5 } ] }; // muro del bagno: 1,5 m
  run(sb, 'doc=normalizzaDoc(' + JSON.stringify(d) + '); Pianta.aggiornaDoc(doc);');
  const ded = JSON.parse(run(sb, 'JSON.stringify(doc.pianta.anteprima.quote.filter(q=>q.d).map(q=>q.txt))'));
  const compilate = JSON.parse(run(sb, 'JSON.stringify(Pianta.compila(doc))'));
  const loc = JSON.parse(run(sb, 'JSON.stringify(doc.locali.map(l=>({L:l.L, W:l.W, a:l.forma?l.forma.a:1})))'));
  // dopo la messa in scala la stanza a L ha l'area vera: 6×5 − bagno 2×1,5 = 27 m²
  run(sb, 'Pianta.scala(doc)');
  const pav = JSON.parse(run(sb, 'JSON.stringify(doc.locali.map(l=>locSup(l).pavimento))'));
  const grande = Math.max(...pav), bagno = Math.min(...pav);
  const ok = ded.includes('2,00 m') && compilate.length === 2
    && loc.some(l => l.L === 6 && l.W === 5 && l.a < 1) && loc.some(l => l.L === 2 && l.W === 1.5 && l.a === 1)
    && Math.abs(grande - 27) < 0.35 && Math.abs(bagno - 3) < 0.05;
  check('Misure dedotte, stanze compilate e stanza a L senza il bagno', ok, JSON.stringify({ ded, compilate, loc, pav }));
} catch (e) { check('Misure dedotte, stanze compilate e stanza a L senza il bagno', false, e.message); }

// 21) Stanza che non si calcola per una misura mancante: si indica quale muro misurare.
try {
  const sb = loadApp({});
  boot(sb);
  const C = 12, k = 4, P = (x, y) => ({ x: x * k * C, y: y * k * C });
  const seg = (a, b, c, d) => { const p = P(a, b), q = P(c, d); return { x1: Math.min(p.x, q.x), y1: Math.min(p.y, q.y), x2: Math.max(p.x, q.x), y2: Math.max(p.y, q.y) }; };
  const d = JSON.parse(JSON.stringify(DOC));
  d.via = 'disegno'; d.locali = [];
  // casa 10×14: camera in alto a destra (x 5..10, y 0..6), bagno sotto (x 7..10, y 6..14),
  // il soggiorno a L prende il resto. Misure: tutto in alto, i due pezzi, l'altezza a sinistra.
  d.pianta = { walls: [seg(0,0,5,0), seg(5,0,10,0), seg(0,14,7,14), seg(7,14,10,14), seg(0,0,0,14), seg(10,0,10,6), seg(10,6,10,14), seg(5,0,5,6), seg(5,6,7,6), seg(7,6,10,6), seg(7,6,7,14)], rooms: [], infissi: [],
    quote: [ { o:'H', c:14*k*C, a:0, b:10*k*C, val:5.5 }, { o:'H', c:0, a:0, b:5*k*C, val:2.7 },
             { o:'V', c:0, a:0, b:14*k*C, val:8 }, { o:'V', c:5*k*C, a:0, b:6*k*C, val:3.5 } ] };
  run(sb, 'doc=normalizzaDoc(' + JSON.stringify(d) + '); Pianta.aggiornaDoc(doc);');
  run(sb, 'Pianta.compila(doc); Pianta.aggiornaDoc(doc);');
  const sug = JSON.parse(run(sb, 'JSON.stringify(Pianta._suggeriti())'));
  // i muri da misurare sono pezzi orizzontali che arrivano alla linea x=7
  const giusto = sug.length > 0 && sug.every(w => w.y1 === w.y2 && (w.x1 === 7*k*C || w.x2 === 7*k*C));
  // misurato quel muro (7..10 = 2 m), il soggiorno si compila: niente più suggerimenti
  const w = sug.find(w => w.x2 === 10*k*C) || sug[0];
  run(sb, 'doc.pianta.quote.push(' + JSON.stringify({ o:'H', c:w.y1, a:w.x1, b:w.x2, val: w.x2 === 10*k*C ? 2 : 1 }) + '); Pianta.aggiornaDoc(doc); Pianta.compila(doc); Pianta.aggiornaDoc(doc);');
  const dopo = JSON.parse(run(sb, 'JSON.stringify({s:Pianta._suggeriti().length, mis:doc.locali.filter(l=>l.L>0&&l.W>0).length, n:doc.locali.length})'));
  check('Stanza non calcolabile: indica il muro da misurare', giusto && dopo.s === 0 && dopo.mis === dopo.n, JSON.stringify({ sug, dopo }));
} catch (e) { check('Stanza non calcolabile: indica il muro da misurare', false, e.message); }

// 22) Muro diviso da un vano aperto (linea tratteggiata) e totale dei pezzi dal muro opposto.
try {
  const sb = loadApp({});
  boot(sb);
  const C = 12, k = 4, U = k * C, P = (x, y) => ({ x: x * U, y: y * U });
  const seg = (a, b, c, d) => { const p = P(a, b), q = P(c, d); return { x1: Math.min(p.x, q.x), y1: Math.min(p.y, q.y), x2: Math.max(p.x, q.x), y2: Math.max(p.y, q.y) }; };
  const d = JSON.parse(JSON.stringify(DOC));
  d.via = 'disegno'; d.locali = [];
  // il tramezzo x=7 si ferma a 12,5: il pezzo fino al muro in basso è un vano aperto
  d.pianta = { walls: [seg(0,0,5,0), seg(5,0,10,0), seg(0,14,10,14), seg(0,0,0,14), seg(10,0,10,6), seg(10,6,10,14),
                       seg(5,0,5,6), seg(4,6,5,6), seg(5,6,7,6), seg(7,6,10,6), seg(7,6,7,12.5)], rooms: [], infissi: [], chiudiAperture: true,
    quote: [ { o:'H', c:14*U, a:0, b:10*U, val:5.5 }, { o:'H', c:0, a:0, b:5*U, val:2.7 }, { o:'H', c:0, a:5*U, b:10*U, val:2.8 },
             { o:'V', c:0, a:0, b:14*U, val:8 }, { o:'V', c:5*U, a:0, b:6*U, val:3.5 } ] };
  run(sb, 'doc=normalizzaDoc(' + JSON.stringify(d) + '); Pianta.aggiornaDoc(doc); Pianta.compila(doc); Pianta.aggiornaDoc(doc);');
  const muri = JSON.parse(run(sb, 'JSON.stringify(Pianta._muri())'));
  const diviso = muri.some(w => w.y1 === 14*U && w.x1 === 7*U && w.x2 === 10*U) && muri.some(w => w.y1 === 14*U && w.x1 === 0 && w.x2 === 7*U);
  const tot = JSON.parse(run(sb, 'JSON.stringify(Pianta._totali())'));
  const totale = tot.some(q => q.o === 'H' && q.c === 6*U && q.a === 5*U && q.b === 10*U && q.val === 2.8);
  const sug = JSON.parse(run(sb, 'JSON.stringify(Pianta._suggeriti())'));
  const pezzo = sug.some(w => w.y1 === 14*U && w.x1 === 7*U && w.x2 === 10*U);
  run(sb, 'doc.pianta.quote.push({o:"H", c:' + 14*U + ', a:' + 7*U + ', b:' + 10*U + ', val:2}); Pianta.aggiornaDoc(doc); Pianta.compila(doc); Pianta.aggiornaDoc(doc);');
  const loc = JSON.parse(run(sb, 'JSON.stringify(doc.locali.map(l=>[l.L,l.W]))'));
  const tutte = loc.length === 3 && loc.every(([L, W]) => L > 0 && W > 0) && loc.some(([L, W]) => L === 3.5 && W === 8);
  check('Vano aperto divide il muro; totale dei pezzi dal muro opposto', diviso && totale && pezzo && tutte, JSON.stringify({ diviso, tot, pezzo, loc }));
} catch (e) { check('Vano aperto divide il muro; totale dei pezzi dal muro opposto', false, e.message); }

// ── I 9 errori dell'audit: importi e misure ──
const U9 = 48, S9 = (a, b, c, d) => ({ x1: a * U9, y1: b * U9, x2: c * U9, y2: d * U9 });
const RETT = [S9(0,0,10,0), S9(0,10,10,10), S9(0,0,0,10), S9(10,0,10,10)], TRAMEZZO = S9(5,0,5,10);
const pianta9 = (sb, walls, quote) => {
  const d = JSON.parse(JSON.stringify(DOC)); d.via = 'disegno'; d.locali = [];
  d.pianta = { walls, rooms: [], infissi: [], quote: quote || [] };
  run(sb, 'doc=normalizzaDoc(' + JSON.stringify(d) + '); Pianta.compila(doc);');
};
const loc9 = sb => JSON.parse(run(sb, 'JSON.stringify(doc.locali.map(l=>[l.nome,l.L,l.W]))'));
const prova9 = (nome, f) => { try { const sb = loadApp({}); boot(sb); const r = f(sb); check(nome, r.ok, JSON.stringify(r)); } catch (e) { check(nome, false, e.stack); } };

prova9('1. Correggendo un muro la stanza lo segue (e viceversa)', sb => {
  pianta9(sb, RETT, [{ o:'H', c:0, a:0, b:480, val:5 }, { o:'V', c:0, a:0, b:480, val:6 }]);
  const prima = loc9(sb);
  run(sb, 'delete doc.locali[0].auto; Pianta.compila(doc);');   // preventivo salvato prima della v49
  run(sb, 'doc.pianta.quote[0].val=4; Pianta.compila(doc);');
  const dopo = loc9(sb);
  run(sb, 'doc.locali[0].L=4.5; Pianta.compila(doc, doc.locali[0].id, {L:true});');
  const q = JSON.parse(run(sb, 'JSON.stringify(doc.pianta.quote.map(q=>q.val))'));
  return { ok: prima[0][1] === 5 && dopo[0][1] === 4 && loc9(sb)[0][1] === 4.5 && q[0] === 4.5, prima, dopo, q };
});
prova9('2. Stanza misurata divisa in due: i m² non restano quelli interi', sb => {
  pianta9(sb, RETT);
  run(sb, `Object.assign(doc.locali[0],{nome:'Soggiorno',L:5,W:6,auto:{}}); Pianta._modifica(doc, ${JSON.stringify(RETT.concat(TRAMEZZO))});`);
  const l = loc9(sb), q = JSON.parse(run(sb, 'JSON.stringify(doc.pianta.quote.map(q=>[q.o,q.b-q.a,q.val]))'));
  // il 5 resta sul muro intero; ogni metà è alta 6 e larga "da misurare"
  return { ok: l.length === 2 && l.every(x => x[1] === 0 && x[2] === 6) && q.some(x => x[0] === 'H' && x[1] === 480 && x[2] === 5), l, q };
});
prova9('3. Muro tolto tra due stanze: una sola, giusta, con i lavori di tutte e due; rimesso, tornano', sb => {
  const due = RETT.concat(TRAMEZZO);
  pianta9(sb, due);
  run(sb, `Object.assign(doc.locali[0],{nome:'Sala',L:3,W:5,auto:{}}); Object.assign(doc.locali[1],{nome:'Camera',L:3,W:5,auto:{}});
    doc.locali[1].lav.tp=true; doc.locali[1].imp.el={on:true,p:700,nota:''}; Pianta._modifica(doc, ${JSON.stringify(RETT)});`);
  const una = loc9(sb), lav = JSON.parse(run(sb, 'JSON.stringify([doc.locali[0].lav.tp,doc.locali[0].imp.el.p])'));
  run(sb, `Pianta._modifica(doc, ${JSON.stringify(due)});`);
  const torna = loc9(sb), el = JSON.parse(run(sb, 'JSON.stringify(doc.locali.map(l=>l.imp.el.on))'));
  return { ok: una.length === 1 && una[0][1] === 6 && una[0][2] === 5 && lav[0] === true && lav[1] === 700
    && torna.length === 2 && torna.some(x => x[0] === 'Camera' && x[1] === 3 && x[2] === 5) && el.filter(Boolean).length === 1, una, lav, torna, el };
});
prova9('4. Stanza cancellata dal foglio: esce dal preventivo', sb => {
  pianta9(sb, RETT);
  run(sb, `Object.assign(doc.locali[0],{nome:'Soggiorno',L:5,W:6,auto:{}}); doc.locali[0].lav.pp=true;
    doc.locali.push(Object.assign(nuovoLocale(9,'Scale'),{L:2,W:2})); Pianta._modifica(doc, []);`);
  const l = loc9(sb);
  return { ok: l.length === 1 && l[0][0] === 'Scale', l };
});
prova9('5. Lavori senza misure né importo: segnalati prima del PDF', sb => {
  run(sb, 'doc=normalizzaDoc(' + JSON.stringify(DOC) + '); wzStep=3;');
  const m = JSON.parse(run(sb, 'JSON.stringify(docSenzaImporto(doc))')), scr = run(sb, 'wzSchermata()');
  run(sb, 'doc.locali[2].corpo.tp=200;');
  return { ok: m.length === 1 && m[0].nome === 'Ripostiglio' && scr.includes('data-a="sistema"') && run(sb, 'docSenzaImporto(doc).length') === 0, m };
});
prova9('6. Migliaia all\'italiana negli importi, decimali nelle misure', sb => {
  const r = JSON.parse(run(sb, `JSON.stringify(['1.500','1.500,50','1.234.567','6,5','6.5','0.500','12.75','€ 1.200',1.125,''].map(prNum).concat(misNum('4.255'),misNum('3,40')))`));
  return { ok: JSON.stringify(r) === '[1500,1500.5,1234567,6.5,6.5,0.5,12.75,1200,1.125,0,4.255,3.4]', r };
});
prova9('7. Prezzo speciale: solo in quella stanza; il listino non cambia da solo', sb => {
  run(sb, `doc=normalizzaDoc(${JSON.stringify(DOC)}); doc.locali.forEach(l=>{l.lav={pp:true};}); wzStep=2; wzSel=1;
    wzInput({target:{dataset:{qui:'pp'}, value:'99', tagName:'INPUT'}});
    wzInput({target:{dataset:{prezzo:'tp'}, value:'8', tagName:'INPUT'}});`);
  const r = JSON.parse(run(sb, `JSON.stringify({p:doc.locali.slice(0,2).map(l=>locRighe(l,doc.prezzi).find(x=>x.nome==='Posa pavimento').p), doc:doc.prezzi.tp, lst:Store.loadListino()})`));
  run(sb, `wzClick({target:{closest:s=>s==='[data-a]'?{dataset:{a:'nel-listino'}}:null}});`);
  return { ok: r.p[0] === 99 && r.p[1] === 30 && r.doc === 8 && !('pp' in r.lst) && !('tp' in r.lst) && run(sb, 'Store.loadListino().tp') === 8, r };
});
prova9('8. Stanza a L: stessi m² prima e dopo la messa in scala', sb => {
  const L = RETT.concat(S9(5,0,5,6), S9(5,6,10,6));    // nello schizzo il bagno è molto più grande del vero
  pianta9(sb, L, [{ o:'H', c:0, a:0, b:240, val:3 }, { o:'H', c:0, a:240, b:480, val:2.5 }, { o:'V', c:0, a:0, b:480, val:7 }, { o:'V', c:480, a:0, b:288, val:2.5 }]);
  const pav = () => JSON.parse(run(sb, 'JSON.stringify(doc.locali.map(l=>+locSup(l).pavimento.toFixed(2)))'));
  const prima = pav(); run(sb, 'Pianta.scala(doc)'); const dopo = pav();
  // 5,5×7 − 2,5×2,5 = 32,25
  return { ok: Math.abs(prima[0] - 32.25) < .02 && Math.abs(dopo[0] - 32.25) < .02, prima, dopo };
});
prova9('9. Centimetri riconosciuti nelle misure', sb => {
  const r = JSON.parse(run(sb, `JSON.stringify(['340','270','4','4,20','100,5','3500','12000','2700'].map(misNum))`));
  return { ok: JSON.stringify(r) === '[3.4,2.7,4,4.2,100.5,3.5,12,2.7]', r };
});

// ── Preventivo più completo (v50) ──
prova9('Battiscopa (senza porte) e rivestimento (tolto dalla tinteggiatura)', sb => {
  run(sb, `doc=normalizzaDoc(${JSON.stringify(DOC)}); const b=doc.locali[1]; b.L=2.5; b.W=2; b.hRiv=2;
    b.inf=[Object.assign(nuovoInfisso('porta'),{prezzo:0})]; b.lav={bt:true,rv:true,tp:true}; b.imp=impVuoti(); b.man=[];`);
  const r = JSON.parse(run(sb, `JSON.stringify(locRighe(doc.locali[1],doc.prezzi).slice(0,3).map(x=>[x.nome,+x.q.toFixed(2),x.u]))`));
  // perimetro 9 − porta 0,8 = 8,2 ml; × 2 = 16,4 m²; pareti 24,3 − 1,68 − 16,4 = 6,22
  return { ok: JSON.stringify(r) === '[["Tinteggiatura pareti",6.22,"m²"],["Posa battiscopa",8.2,"ml"],["Posa rivestimento",16.4,"m²"]]', r };
});
prova9('Voci, clienti, IVA e pagamento ricordati dai preventivi fatti', sb => {
  run(sb, `var vecchio=normalizzaDoc(${JSON.stringify(DOC)}); vecchio.iva=10; vecchio.pagamento='Saldo a fine lavori'; vecchio.mod=5; preventivi=[vecchio]; doc=null; wzNuovo();`);
  const r = JSON.parse(run(sb, `JSON.stringify({iva:doc.iva, pag:doc.pagamento, voci:vociRicordate('locale').map(v=>[v.nome,v.p]), cli:clientiRicordati('ros').map(c=>c.nome), no:clientiRicordati('zz').length})`));
  run(sb, `wzUsaCliente('Mario Rossi')`);
  return { ok: r.iva === 10 && r.pag === 'Saldo a fine lavori' && JSON.stringify(r.voci) === '[["Posa rivestimento",35]]' && r.cli[0] === 'Mario Rossi' && r.no === 0 && run(sb, 'doc.cliente.nome') === 'Mario Rossi', r };
});
prova9('Pagamento con gli importi: la somma è il totale', sb => {
  run(sb, `doc=normalizzaDoc(${JSON.stringify(DOC)}); doc.pagamento=PAGAMENTI[0];`);
  const t = run(sb, 'testoPagamento(doc)'), tot = run(sb, 'docTotali(doc).tot');
  const imp = [...t.matchAll(/€ ([\d.,]+)/g)].map(m => parseFloat(m[1].replace(/\./g, '').replace(',', '.')));
  run(sb, `doc.pagamento='30% subito';`);
  return { ok: imp.length === 3 && near(imp.reduce((a, b) => a + b, 0), Math.round(tot * 100) / 100) && run(sb, 'testoPagamento(doc)') === '30% subito' && run(sb, `doc.pagamento='X & Y'; buildPdfPrev(doc)`).includes('X &amp; Y'), t };
});
prova9('Controlli prima del PDF e stato "inviato" su conferma', sb => {
  run(sb, `doc=normalizzaDoc(${JSON.stringify(DOC)}); doc.locali[2].corpo.tp=100; preventivi=[doc];`);
  const pulito = JSON.parse(run(sb, 'JSON.stringify(docControlli(doc))'));
  run(sb, `doc.locali[0].man=[{nome:'Nicchia',q:1,u:'pz',p:0}]; doc.cantiere=[{nome:'Pratiche',q:1,u:'a corpo',p:0}];`);
  const due = JSON.parse(run(sb, 'JSON.stringify(docControlli(doc).map(x=>x.nome))'));
  run(sb, `var chiesto=0; confirm=()=>{chiesto++; return false;}; _pdfDocId=doc.id; doc.stato='bozza'; chiediInviato();`);
  const no = run(sb, 'preventivi[0].stato');
  run(sb, `confirm=()=>{chiesto++; return true;}; chiediInviato(); chiediInviato();`);
  return { ok: pulito.length === 1 && due.join() === 'Soggiorno,Bagno,Cantiere' && no === 'bozza' && run(sb, 'preventivi[0].stato') === 'inviato' && run(sb, 'chiesto') === 2, pulito, due, no };
});
prova9('Altezza unica: segue tutti i locali tranne le eccezioni', sb => {
  run(sb, `doc=normalizzaDoc(${JSON.stringify(DOC)}); doc.locali[1].H=2.4; altezzaUnica(doc,3); wzAddLocale('Studio');`);
  const h = JSON.parse(run(sb, 'JSON.stringify(doc.locali.map(l=>l.H))'));
  return { ok: h.join() === '3,2.4,3,3', h };
});

// ── Giro delle misure e spessore dei muri (v51) ──
prova9('Giro delle misure: solo quelle che servono, e bastano per i m²', sb => {
  // soggiorno a L con il bagno nell'angolo
  const muri = RETT.concat(S9(5,0,5,6), S9(5,6,10,6));
  pianta9(sb, muri);
  const giro = () => JSON.parse(run(sb, 'JSON.stringify(Pianta._daMisurare(doc))'));
  const n0 = giro().length; let passi = 0;
  // misure vere (spessore 0): x 0-3-5,5 ; y 0-2,5-7
  const X = { 0: 0, 240: 3, 480: 5.5 }, Y = { 0: 0, 288: 2.5, 480: 7 };
  for (let g = giro(); g.length && passi < 9; g = giro(), passi++) {
    const t = g[0], M = t.o === 'H' ? X : Y;
    run(sb, `doc.pianta.quote.push(${JSON.stringify({ o: t.o, c: t.c, a: t.a, b: t.b, val: M[t.b] - M[t.a] })}); Pianta.compila(doc);`);
  }
  const mq = JSON.parse(run(sb, 'JSON.stringify(doc.locali.map(l=>+locSup(l).pavimento.toFixed(2)))'));
  return { ok: n0 === 4 && passi === 4 && Math.abs(mq[0] - 32.25) < .02 && near(mq[1], 6.25), n0, passi, mq };
});
prova9('Spessore dei tramezzi: 3,00 + 2,50 = 5,60 da muro a muro', sb => {
  const due = [S9(0,0,5,0), S9(5,0,10,0), S9(0,10,10,10), S9(0,0,0,10), S9(10,0,10,10), S9(5,0,5,10)];
  pianta9(sb, due, [{ o:'H', c:0, a:0, b:240, val:3 }, { o:'H', c:0, a:240, b:480, val:2.5 }, { o:'V', c:0, a:0, b:480, val:4 }]);
  run(sb, 'doc.pianta.spess=.1; Pianta.compila(doc);');
  const l = loc9(sb), sotto = JSON.parse(run(sb, 'JSON.stringify([Pianta._totali(),Pianta._dedotte()].flat().filter(q=>q.o==="H"&&q.c===480).map(q=>q.val))'));
  run(sb, 'Pianta.scala(doc)');
  const st = JSON.parse(run(sb, 'JSON.stringify(doc.pianta.anteprima.stanze.map(s=>s.w/240))'));
  return { ok: l[0][1] === 3 && l[1][1] === 2.5 && l[0][2] === 4 && sotto.length > 0 && Math.max(...sotto) === 5.6 && near(st[0], 3.1) && near(st[1], 2.6), l, sotto, st };
});
prova9('Spessore: stanza a L, area interna esatta prima e dopo la scala', sb => {
  pianta9(sb, RETT.concat(S9(5,0,5,6), S9(5,6,10,6)), [{ o:'H', c:480, a:0, b:480, val:5.6 }, { o:'H', c:0, a:240, b:480, val:2.5 }, { o:'V', c:0, a:0, b:480, val:7 }, { o:'V', c:480, a:0, b:288, val:2.5 }]);
  run(sb, 'doc.pianta.spess=.1; Pianta.compila(doc);');
  const pav = () => JSON.parse(run(sb, 'JSON.stringify(doc.locali.map(l=>+locSup(l).pavimento.toFixed(2)))'));
  const prima = pav(); run(sb, 'Pianta.scala(doc)'); const dopo = pav();
  // 5,6×7 − (2,5+0,1)×(2,5+0,1) = 32,44
  return { ok: [prima, dopo].every(v => Math.abs(v[0] - 32.44) < .03 && near(v[1], 6.25)), prima, dopo };
});

// ── Spostare i muri, muri obliqui, verso delle porte (v52) ──
prova9('Spostare un muro in scala: misure, porta e stanze lo seguono', sb => {
  const due = [S9(0,0,5,0), S9(5,0,10,0), S9(0,10,5,10), S9(5,10,10,10), S9(0,0,0,10), S9(10,0,10,10), S9(5,0,5,10)];
  pianta9(sb, due, [{ o:'H', c:0, a:0, b:240, val:3 }, { o:'V', c:0, a:0, b:480, val:4 }]);
  run(sb, `doc.locali[0].nome='Sala'; doc.locali[1].nome='Camera'; doc.locali[1].L=2.5; doc.locali[1].auto.L=false; Pianta.compila(doc); Pianta.scala(doc);
    doc.pianta.infissi=[{id:'p',o:'V',x:720,y:400,tipo:'porta',w:.8,h:2.1,sill:0}];`);
  run(sb, `var im=doc.pianta.walls.findIndex(w=>w.x1===720&&w.x2===720); Pianta._modifica(doc, Pianta._sposta(im, 720+120));`);   // mezzo metro a destra
  const l = loc9(sb), f = JSON.parse(run(sb, 'JSON.stringify([doc.pianta.infissi[0].x, doc.pianta.quote[0].val])'));
  run(sb, `im=doc.pianta.walls.findIndex(w=>w.x1===840&&w.x2===840); Pianta._modifica(doc, Pianta._sposta(im, 99999));`);    // non esce dalla stanza
  const fine = loc9(sb);
  return { ok: l[0][1] === 3.5 && l[1][1] === 2 && l[0][2] === 4 && f[0] === 840 && f[1] === 3.5 && fine.length === 2 && fine[1][0] === 'Camera' && near(fine[0][1] + fine[1][1], 5.5) && fine[1][1] > 0, l, f, fine };
});
prova9('Spostare un muro nello schizzo: le misure scritte restano', sb => {
  pianta9(sb, RETT, [{ o:'H', c:0, a:0, b:480, val:5 }, { o:'V', c:0, a:0, b:480, val:6 }]);
  run(sb, `var im=doc.pianta.walls.findIndex(w=>w.x1===480&&w.x2===480); Pianta._modifica(doc, Pianta._sposta(im, 720));`);
  const l = loc9(sb), q = JSON.parse(run(sb, 'JSON.stringify(doc.pianta.quote[0])'));
  return { ok: l[0][1] === 5 && l[0][2] === 6 && q.b === 720 && q.val === 5, l, q };
});
prova9('Muro obliquo: area e perimetro giusti, anche in scala', sb => {
  pianta9(sb, RETT, [{ o:'H', c:0, a:0, b:480, val:5 }, { o:'V', c:0, a:0, b:480, val:6 }]);
  run(sb, `Pianta._modifica(doc, Pianta._taglio({x:384,y:0},{x:480,y:80}));`);     // 1/5 di 5 m = 1 m; 7 quadretti su 40 di 6 m = 1,05 m
  const dati = () => JSON.parse(run(sb, 'JSON.stringify([doc.pianta.tagli.length, locSup(doc.locali[0]).pavimento, locSup(doc.locali[0]).perimetro, doc.pianta.anteprima.muri.length])'));
  const p = dati(); run(sb, 'Pianta.scala(doc)'); const s = dati();
  const T = JSON.parse(run(sb, 'JSON.stringify(doc.pianta.tagli[0])')), a = Math.abs(T.dx) / 240, b = Math.abs(T.dy) / 240;
  const area = 30 - a * b / 2, per = 22 - a - b + Math.hypot(a, b);
  return { ok: p[0] === 1 && Math.abs(a - 1) < .01 && [p, s].every(v => Math.abs(v[1] - area) < .02 && Math.abs(v[2] - per) < .02) && s[3] === 5, p, s, a, b };
});
prova9('Verso delle porte: quattro posizioni, tutte sul vano', sb => {
  const r = JSON.parse(run(sb, `JSON.stringify([0,1,2,3].map(v=>{const g=anta('H',{x:0,y:0},{x:10,y:0},v); return [g.e.x,g.l.x,g.l.y,g.orario];}))`));
  return { ok: JSON.stringify(r) === '[[0,0,10,true],[10,10,10,false],[0,0,-10,false],[10,10,-10,true]]', r };
});

// ── Foto dei locali (v53) ──
prova9('Foto: nel PDF solo se scelte, codici puliti, non passano al modello', sb => {
  run(sb, `var df=nuovoDoc(); df.cliente.nome='Prova'; var lf=nuovoLocale(1,'Bagno'); lf.foto=['abc123def','"><img src=x>','fgh456ijk']; df.locali=[lf]; df=normalizzaDoc(df);`);
  const r = JSON.parse(run(sb, `JSON.stringify({ids:df.locali[0].foto, no:buildPdfPrev(df).includes('data-foto'), si:(df.fotoPdf=true, (buildPdfPrev(df).match(/<img data-foto=/g)||[]).length)})`));
  run(sb, `preventivi=[df]; wzModello(df.id);`);
  const m = JSON.parse(run(sb, 'JSON.stringify([doc.locali[0].foto, doc.fotoPdf])'));
  return { ok: r.ids.length === 2 && !r.no && r.si === 2 && m[0].length === 0 && m[1] === false, r, m };
});
prova9('Foto: due stanze unite tengono le foto di entrambe', sb => {
  const due = [S9(0,0,5,0), S9(5,0,10,0), S9(0,10,5,10), S9(5,10,10,10), S9(0,0,0,10), S9(10,0,10,10)];
  pianta9(sb, due.concat([S9(5,0,5,10)]));
  run(sb, `doc.locali[0].foto=['aaaaaa1']; doc.locali[1].foto=['bbbbbb2'];`);
  run(sb, `Pianta._modifica(doc, ${JSON.stringify(due)});`);
  const f = JSON.parse(run(sb, 'JSON.stringify(doc.locali.map(l=>l.foto))'));
  return { ok: f.length === 1 && f[0].length === 2, f };
});

// ── Firma del cliente, pagamenti, pianta azzurra (v54) ──
const FIRMA = { t:[[60,180,120,90,180,200,260,110,340,190], [350,190,420,150]], nome:'Anna Bianchi', il:1766800000000, tot:1000 };
prova9('Firma: dati strani scartati, numeri dentro al riquadro, niente codice nel PDF', sb => {
  const r = JSON.parse(run(sb, `JSON.stringify([null, {}, {t:'x'}, {t:[]}, {t:[['a','b'],[NaN,1]]}, {t:[[-50,9999,10.4,20.6]],nome:'<img src=x onerror=1>',il:'x',tot:-3}, {t:Array(500).fill(Array(400).fill(5))}].map(Firma.valida))`));
  run(sb, `var df=normalizzaDoc(Object.assign(${JSON.stringify(DOC)}, {firma:{t:[[60,180,120,90,180,200]],nome:'<img src=x onerror=1>',il:1766800000000,tot:5}}));`);
  const pdf = run(sb, 'buildPdfPrev(df)');
  return { ok: r.slice(0,5).every(x => x === null) && JSON.stringify(r[5].t) === '[[0,300,10,21]]' && r[5].il === 0 && r[5].tot === 0 && r[6].t.flat().length <= 4002
    && pdf.includes('Firma del cliente') && pdf.includes('&lt;img src=x') && !pdf.includes('<img src=x'), r: r.slice(0,6), n: r[6].t.flat().length };
});
prova9('Firma: nel PDF con nome e data; senza firma resta la riga vuota', sb => {
  run(sb, `var da=normalizzaDoc(${JSON.stringify(DOC)}), db=normalizzaDoc(Object.assign(${JSON.stringify(DOC)}, {firma:${JSON.stringify(FIRMA)}}));`);
  const a = run(sb, 'buildPdfPrev(da)'), b = run(sb, 'buildPdfPrev(db)');
  return { ok: a.includes('Firma cliente per accettazione') && !a.includes('aria-label="Firma del cliente"') && b.includes('aria-label="Firma del cliente"') && /Anna Bianchi, \d+ dicembre 2025, ore \d\d:\d\d/.test(b) };
});
prova9('Firma: il tratto si alleggerisce ma tiene la forma', sb => {
  const s = []; for (let i = 0; i <= 200; i++) s.push(40 + i * 2.5, 150 + Math.sin(i / 9) * 60);
  const q = JSON.parse(run(sb, `JSON.stringify(Firma._snellisci(${JSON.stringify(s)}, .9))`));
  let max = 0;                 // distanza dei punti veri dalla spezzata che resta
  for (let i = 0; i < s.length; i += 2) { let m = 1e9; for (let k = 2; k < q.length; k += 2) { const ax = q[k-2], ay = q[k-1], dx = q[k]-ax, dy = q[k+1]-ay, u = Math.max(0, Math.min(1, ((s[i]-ax)*dx + (s[i+1]-ay)*dy) / (dx*dx+dy*dy || 1))); m = Math.min(m, Math.hypot(s[i]-ax-u*dx, s[i+1]-ay-u*dy)); } max = Math.max(max, m); }
  return { ok: q.length < s.length / 3 && max < 1.9, punti: q.length / 2, max };
});
prova9('Firma: chi riapre o copia il preventivo non se la porta dietro', sb => {
  run(sb, `var fp=normalizzaDoc(Object.assign(${JSON.stringify(DOC)}, {id:77, stato:'accettato', firma:${JSON.stringify(FIRMA)}})); preventivi=[fp]; confirm=()=>false; cambiaStato(77,'bozza');`);
  const no = JSON.parse(run(sb, 'JSON.stringify([preventivi[0].stato, !!preventivi[0].firma])'));
  run(sb, `confirm=()=>true; cambiaStato(77,'inviato');`);
  const si = JSON.parse(run(sb, 'JSON.stringify([preventivi[0].stato, !!preventivi[0].firma])'));
  run(sb, `preventivi[0].firma=${JSON.stringify(FIRMA)}; preventivi[0].stato='accettato'; wzModello(77);`);
  const m = JSON.parse(run(sb, 'JSON.stringify([!!doc.firma, doc.stato])'));
  return { ok: no[0] === 'accettato' && no[1] && si[0] === 'inviato' && !si[1] && !m[0] && m[1] === 'bozza', no, si, m };
});
prova9('Pagamenti: le rate fanno sempre il totale, «saldo» prende quello che resta', sb => {
  run(sb, `doc=normalizzaDoc(${JSON.stringify(DOC)});`);
  const r = JSON.parse(run(sb, `JSON.stringify(["33% all'accordo, 33% a metà lavori, 34% a fine lavori", "30% all'accordo, saldo a fine lavori", "alla consegna", "30% subito, 30% dopo"].map(t=>{ doc.pagamento=t; const x=ratePagamento(doc); return x && [x.map(q=>q.pc), Math.round(x.reduce((a,q)=>a+q.imp,0)*100), Math.round(docTotali(doc).tot*100)]; }))`));
  return { ok: r[0][1] === r[0][2] && r[0][2] > 0 && JSON.stringify(r[1][0]) === '[30,70]' && r[1][1] === r[1][2] && r[2] === null && r[3] === null, r };
});
prova9('Pianta azzurra: ogni stanza si tocca, quella scelta è segnata, le porte restano intere', sb => {
  const due = [S9(0,0,5,0), S9(5,0,10,0), S9(0,10,5,10), S9(5,10,10,10), S9(0,0,0,10), S9(10,0,10,10), S9(5,0,5,10)];
  pianta9(sb, due, [{ o:'H', c:0, a:0, b:240, val:3 }, { o:'H', c:0, a:240, b:480, val:2.5 }, { o:'V', c:0, a:0, b:480, val:4 }]);
  run(sb, `doc.locali[0].nome='Sala'; doc.locali[1].nome='Camera'; doc.locali.forEach(l=>{ l.lav.pp=true; }); Pianta.compila(doc); Pianta.scala(doc); doc.pianta.infissi=[{id:'p',o:'V',x:0,y:doc.pianta.anteprima.box[3]/2,tipo:'porta',w:.9,h:2.1,sill:0,verso:0}]; Pianta._modifica(doc, doc.pianta.walls);`);
  const senza = run(sb, `svgQuadro(doc,'lavori',180,220,2)`), box = JSON.parse(run(sb, 'JSON.stringify(doc.pianta.anteprima.box)')), vb = senza.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  return { ok: (senza.match(/data-room=/g) || []).length === 2 && (senza.match(/class="st sel"/g) || []).length === 1 && senza.includes('Sala') && vb[0] < box[0] - 5 && !/NaN|undefined/.test(senza), vb, box };
});
prova9('Nomi delle stanze: scansano la porta se c\'è posto', sb => {
  const r = JSON.parse(run(sb, `JSON.stringify([postoLibero(50,50,30,10,[[0,0,100,100]],[]), postoLibero(50,50,30,10,[[0,0,100,100]],[[40,40,60,60]]), postoLibero(10,10,60,60,[[0,0,20,20]],[[0,0,20,20]])])`));
  const b = r[1], fuori = b.x + 15 <= 40 || b.x - 15 >= 60 || b.y + 5 <= 40 || b.y - 5 >= 60;
  return { ok: r[0].x === 50 && r[0].y === 50 && fuori && b.x >= 15 && b.x <= 85 && b.y >= 5 && b.y <= 95 && r[2].x === 10, r };
});
prova9('PDF: totale e firme vanno a pagina nuova con l\'ultima stanza; con una stanza sola restano sotto la tabella', sb => {
  run(sb, `dt=normalizzaDoc(${JSON.stringify(DOC)}); while(dt.locali.length<2) dt.locali.push(JSON.parse(JSON.stringify(dt.locali[0]))); dt.locali.forEach(l=>{ l.L=4; l.W=3; l.lav.pp=true; }); du=normalizzaDoc(JSON.parse(JSON.stringify(dt))); du.locali.length=1; du.cantiere=nuovoDoc().cantiere;`);
  const conta = h => [(h.match(/<tbody/g) || []).length, h.lastIndexOf('Firma impresa') < h.lastIndexOf('</table>'), (h.match(/Firma impresa/g) || []).length], a = conta(run(sb, 'buildPdfPrev(dt)')), b = conta(run(sb, 'buildPdfPrev(du)'));
  return { ok: a[0] >= 2 && a[1] && a[2] === 1 && b[0] === 1 && !b[1] && b[2] === 1, a, b };
});
// ── Lavori scritti a mano ──
const DUE = `doc=normalizzaDoc({v:2,id:1,numero:'P-1',cliente:{nome:'Anna'},iva:0,sconto:0,locali:[{id:1,nome:'Sala',L:5,W:4,H:2.7},{id:2,nome:'Bagno',L:2,W:2,H:2.7}],prezzi:{}});`;
prova9('Lavoro scritto a mano: contato dalle misure in ogni stanza, col suo nome nel PDF', sb => {
  const r = JSON.parse(run(sb, DUE + `wzSel=null; wzMettiMio({id:'mcarta1',nome:'Rimozione <b>carta</b>',su:'pareti'}, 4, null); wzMettiMio({id:'mcorn1',nome:'Cornice',su:'perimetro'}, 10, doc.locali[0]);
    doc=normalizzaDoc(JSON.parse(JSON.stringify(doc))); const pdf=buildPdfPrev(doc);
    JSON.stringify({tot:docTotali(doc).sub, righe:doc.locali.map(l=>locRighe(l,doc.prezzi).map(x=>[x.nome,x.u,x.tot])), pdf:pdf.includes('Rimozione &lt;b&gt;carta&lt;/b&gt;') && !pdf.includes('<b>carta</b>'), nuova:conLavoriComuni(nuovoLocale(9,'X'),doc).lav, casa:lavoriCasa().length})`));
  // pareti: 18*2.7=48,6 e 8*2.7=21,6 m² × 4 €; perimetro della sala 18 ml × 10 €
  return { ok: near(r.tot, 48.6 * 4 + 21.6 * 4 + 180) && r.righe[0].length === 2 && r.righe[1].length === 1 && r.righe[0][1][1] === 'ml' && r.pdf && r.nuova.mcarta1 === true && !r.nuova.mcorn1 && r.casa === 10, r };
});
prova9('Lavoro scritto a mano: dati strani scartati senza fermare l\'app', sb => {
  const r = JSON.parse(run(sb, `const strano=[null,5,{},{id:'x" onclick="a',nome:'a',su:'pareti'},{id:'mabcdef',nome:'  ',su:'pareti'},{id:'mabcdeg',nome:'b',su:'boh'},{id:'mabcdeh',nome:'Buono',su:'soffitto'}];
    const g={v:2,id:3,locali:[{id:1,L:2,W:2,H:2.7,lav:{mabcdeh:true}}],prezzi:{miei:strano,mabcdeh:5},cantiere:null}; const prima=docTotali(g).sub; doc=normalizzaDoc(g);
    const no=normalizzaDoc({v:2,id:4,prezzi:{miei:'ciao'}}).prezzi.miei; JSON.stringify({prima, miei:doc.prezzi.miei, dopo:docTotali(doc).sub, no:no===undefined, pdf:!buildPdfPrev(doc).includes('onclick')})`));
  return { ok: near(r.prima, 20) && near(r.dopo, 20) && r.miei.length === 1 && r.miei[0].nome === 'Buono' && r.no && r.pdf, r };
});
prova9('Lavoro scritto a mano: resta nei miei prezzi e torna nei preventivi nuovi', sb => {
  const r = JSON.parse(run(sb, DUE + `wzStep=2; wzMettiMio({id:'mcarta1',nome:'Carta da parati',su:'pareti'}, 4, null); const prima=wzDiversiDalListino(); wzNelListino(); const dopo=wzDiversiDalListino();
    const l=Store.loadListino(); l.mano=[{id:'mpunto1',nome:'Punto luce',u:'pz'}]; l.mpunto1=45; Store.saveListino(l); const n=nuovoDoc(); n.locali=[nuovoLocale(1,'A')];
    JSON.stringify({prima, dopo, miei:n.prezzi.miei, p:n.prezzi.mcarta1, tot:docTotali(n).sub, voci:vociRicordate('cantiere').concat(vociRicordate('locale'))})`));
  return { ok: r.prima && !r.dopo && r.miei.length === 1 && r.p === 4 && r.tot === 0 && r.voci.length === 2 && r.voci[0].p === 45 && r.voci[0].u === 'pz', r };
});
prova9('Voci a mano: spente non contano, e si possono togliere del tutto', sb => {
  const r = JSON.parse(run(sb, DUE + `wzSel=null; wzStep=2; doc.cantiere=[{nome:'Nicchia',q:1,u:'a corpo',p:350},{nome:'Ore',q:8,u:'ore',p:30}]; doc.locali[0].man=[{nome:'Spallette',q:6,u:'pz',p:40}]; wzMettiMio({id:'mcarta1',nome:'Carta',su:'pareti'}, 1, doc.locali[1]); const a=docTotali(doc).sub;
    wzAccendi('g:0'); const b=docTotali(doc).sub, pdf=buildPdfPrev(doc).includes('Nicchia'), c1=docControlli(doc).length; wzAccendi('g:0'); const c=docTotali(doc).sub; wzTogliMio('mcarta1'); const d=docTotali(doc).sub;
    JSON.stringify({a,b,c,d,pdf,c1,resto:JSON.stringify(doc).includes('mcarta1')})`));
  return { ok: near(r.a, 350 + 240 + 240 + 21.6) && near(r.a - r.b, 350) && near(r.c, r.a) && near(r.d, 830) && !r.pdf && r.c1 === 0 && !r.resto, r };
});
prova9('Una stanza sola senza misure: l\'importo si scrive dalla pagina di tutta la casa', sb => {
  const r = JSON.parse(run(sb, `doc=normalizzaDoc({v:2,id:1,numero:'P-1',cliente:{nome:'A'},iva:0,locali:[{id:7,nome:''}]}); wzSel=null; wzStep=2; wzAccendi('c:tp'); const ap=wzAperta;
    wzInput({target:{value:'480',tagName:'INPUT',dataset:{corpo:'tp',rv:''}}}); const riga=rigaCasa(LAVORI_STD.find(x=>x.id==='tp')); JSON.stringify({ap, tot:docTotali(doc).sub, k:riga.k, campo:riga.campo, testo:riga.sotto})`));
  return { ok: r.ap === 'c:tp' && near(r.tot, 480) && r.k === 'c:tp' && r.campo.corpo === 'tp' && !/stanza per stanza/.test(r.testo), r };
});
{ // Senza internet deve bastare la copia salvata: tutto quello che la pagina carica è nell'elenco, e ogni file c'è.
  const leggi = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
  const elenco = [...leggi('sw.js').split('const ASSETS')[1].split(']')[0].matchAll(/'\.\/([^']*)'/g)].map(m => m[1]).filter(Boolean);
  const usati = [...leggi('index.html').matchAll(/(?:src|href)="(?!https?:|#|data:|mailto:|tel:)([^"?#]+)/g), ...leggi('style.css').matchAll(/url\(["']?(?!data:|#)([^)"'?#]+)/g)].map(m => m[1].replace(/^\.\//, ''));
  const mancano = [...new Set(usati)].filter(f => !elenco.includes(f)), persi = elenco.filter(f => !fs.existsSync(path.join(__dirname, f)));
  check('Senza internet: tutti i file della pagina sono nella copia salvata', elenco.length > 15 && usati.length > 8 && !mancano.length && !persi.length, JSON.stringify({ mancano, persi }));
}

// ── Schermata per misurare ──
prova9('Misurare: da vicino il muro si vede tutto e la pianta non lascia vuoti', sb => {
  // spazio sullo schermo da 36 a 357, pianta di 9 m, un muro corto a sinistra, in mezzo e a destra
  const r = run(sb, `[[0,200],[1000,1200],[1960,2160]].map(([a,b])=>{ const s=.25, t=Pianta._daVicino(36,357,0,2160,a,b,(a+b)/2,s); return {muro:[a*s+t,b*s+t], pianta:[t,2160*s+t]}; })`);
  const intera = run(sb, `(()=>{ const s=.05, t=Pianta._daVicino(36,357,0,2160,0,200,100,s); return [t,2160*s+t]; })()`);      // ci sta tutta: resta in mezzo
  return { ok: r.every(x => x.muro[0] >= 36 - 1e-6 && x.muro[1] <= 357 + 1e-6 && x.pianta[0] <= 36 + 1e-6 && x.pianta[1] >= 357 - 1e-6) && near(intera[0] - 36, 357 - intera[1]), r, intera };
});
prova9('Fascia in alto dell’iPhone: si fa rileggere quando la schermata cambia colore, e solo allora', sb => {
  const messe = [], passi = [], vista = (id, si) => { sb.document.getElementById(id).hidden = !si; };
  sb.document.body.appendChild = e => { messe.push(e); e.remove = () => { e.tolta = true; }; }; sb.requestAnimationFrame = f => { passi.push(f); };
  vista('piantaOv', true); vista('quotaModal', false); vista('v3d', false); vista('firmaOv', false);
  run(sb, 'tema()'); const altrove = messe.length;                                  // non è un iPhone: niente
  sb.CSS = { supports: (a) => a === '-webkit-touch-callout' };
  vista('quotaModal', true); run(sb, 'tema(); tema()'); vista('quotaModal', false); run(sb, 'tema()');
  while (passi.length) passi.shift()();
  const colori = messe.map(e => (e.style.cssText.match(/background:(#\w+)/) || [])[1]);
  return { ok: altrove === 0 && colori.join() === '#15181D,#12469B' && messe.every(e => e.tolta && /position:fixed/.test(e.style.cssText)), altrove, colori, tolte: messe.map(e => !!e.tolta) };
});

// ── Il link per firmare da lontano (link.js, invio.js, firma.html) ──
prova9('Link: il cliente vede gli stessi conti del PDF, e niente che non lo riguarda', sb => {
  sb._d = JSON.parse(JSON.stringify(DOC)); Object.assign(sb._d.cliente, { tel: '333 9998887', email: 'mario@esempio.it' });
  sb._d.locali[0].foto = [{ id: 'f1', t: 'data:image/jpeg;base64,FOTOSEGRETA' }]; sb._d.pagamento = '30% all\'accordo, saldo a fine lavori';
  const r = run(sb, `(()=>{ impresa={nome:'La tua impresa',tel:'333 1112223'}; const b=bustaPrev(_d), T=docTotali(normalizzaDoc(JSON.parse(JSON.stringify(_d)))), pdf=buildPdfPrev(_d), t=JSON.stringify(b);
    const righe=b.stanze.flatMap(s=>s.r), nel=x=>pdf.includes(esc(String(x).replace(/−|€/g,'').trim()));       // nel PDF l'euro sta davanti
    return {tot:b.tot, T:Math.round(T.tot*100)/100, scritto:b.totale[1], soldi:soldi(T.tot), righe:righe.length, fuori:righe.filter(r=>!nel(r.n)||!nel(r.t)).map(r=>r.n), conto:b.conto.filter(c=>!nel(c[1])), rate:b.rate.reduce((a,r)=>a+parseFloat(r[2].replace(/\\./g,'').replace(',','.')),0),
      privato:/FOTOSEGRETA|9998887|mario@/.test(t), nome:b.cli.nome}; })()`);
  return { ok: near(r.tot, r.T) && r.scritto === r.soldi && r.righe > 6 && !r.fuori.length && !r.conto.length && near(Math.round(r.rate * 100) / 100, r.T) && !r.privato && r.nome === 'Mario Rossi', r };
});
prova9('Link: si tiene solo se è scritto bene, e da un modello non passa', sb => {
  const r = run(sb, `(()=>{ const s='A'.repeat(22), con=k=>{ const d=normalizzaDoc(Object.assign(JSON.parse(${JSON.stringify(JSON.stringify(DOC))}),{link:k})); return d.link; };
    const pieno=con({s,il:5,scade:9,imp:'ab',tot:'12.5',x:'<b>'}), rotti=[con({s:'corto',il:5}),con('ciao'),con(null),con({s:s+'<'})], solo=con({s,il:5}), fermo=con({s,fermo:1});
    preventivi=[Object.assign(JSON.parse(${JSON.stringify(JSON.stringify(DOC))}),{link:{s,il:5,scade:9,imp:'ab',tot:12.5},stato:'inviato'})]; wzModello(1);
    return {pieno:JSON.stringify(pieno), rotti:rotti.map(x=>x===undefined), solo:JSON.stringify(solo), fermo:JSON.stringify(fermo), modello:doc.link===undefined&&doc.stato==='bozza'}; })()`);
  return { ok: r.pieno === `{"s":"${'A'.repeat(22)}","il":5,"scade":9,"imp":"ab","tot":12.5}` && r.rotti.every(Boolean) && r.solo === `{"s":"${'A'.repeat(22)}"}` && /"fermo":true/.test(r.fermo) && r.modello, r };
});
prova9('Link: in elenco "Da firmare", "Link scaduto", "Firmato"', sb => {
  const r = run(sb, `(()=>{ const s='B'.repeat(22), p=x=>Object.assign({v:2,stato:'inviato'},x), l=g=>({s,il:Date.now(),scade:Date.now()+g*864e5,imp:'ab',tot:1});
    return [p({link:l(3)}), p({link:l(-1)}), p({link:{s,fermo:true},stato:'bozza'}), p({link:l(3),stato:'accettato',firma:{t:[[1,2]]}}), p({})].map(x=>statoTesto(x)+(Invio.fuori(x)?'*':'')).join(); })()`);
  return { ok: r === 'Da firmare*,Link scaduto*,Bozza,Firmato,Inviato', r };
});
prova9('Link: numeri per WhatsApp', sb => {
  const r = run(sb, `['333 1112223','+39 333-1112223','0039 3331112223','02 1234567','+39 02 1234567','','+41 79 123 45 67'].map(Link.cellulare).join()`);
  return { ok: r === '393331112223,393331112223,393331112223,,,,41791234567', r };
});
{ // La pagina del cliente: solo i suoi file, niente codice scritto dentro, parla solo con l'archivio online.
  const leggi = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), h = leggi('firma.html');
  const csp = (h.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '', file = [...h.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
  const src = file.map(m => (m[1].match(/src="([^"?]+)/) || [])[1]), v = [...(h + leggi('index.html')).matchAll(/\?v=(\d+)/g)].map(m => m[1]);
  const ok = /default-src 'none'/.test(csp) && /script-src 'self'(;|$)/.test(csp) && /connect-src https:\/\/firestore\.googleapis\.com(;|$)/.test(csp) && !/unsafe-eval/.test(csp)
    && src.join() === 'link.js,firma.js,cliente.js' && file.every(m => !m[2].trim()) && !/\son[a-z]+="/.test(h) && new Set(v).size === 1 && v.length > 8 && !/firebase|gstatic/.test(h) && !/eval\(|new Function/.test(leggi('cliente.js'));
  check('Pagina del cliente: chiusa verso l’esterno e alla stessa versione dell’app', ok, JSON.stringify({ csp, src, v: [...new Set(v)] }));
  const r = leggi('firestore.rules'), blocco = r.slice(r.indexOf('match /firme/{id}'), r.indexOf('Estensione Stripe'));
  check('Regole online: il link si crea e si toglie, non si cambia e non si elenca', blocco.length > 500 && !/allow (read|write|list|update)|allow [^:]*, *(list|update)/.test(blocco) && (blocco.match(/allow create/g) || []).length === 2, blocco.slice(0, 80));
}

(async () => {
  const prova = async (nome, f) => { try { const r = await f(); check(nome, r.ok, JSON.stringify(r)); } catch (e) { check(nome, false, e.stack); } };

  await prova('Senza internet: privacy e pagina del cliente non prendono il posto dell’app', async () => {
    const dentro = new Map(), ascolti = {}; let rete = true;
    const cache = { put: async (k, r) => { dentro.set(String(k), r.testo); }, add: async () => {}, match: async k => dentro.has(String(k)) ? { testo: dentro.get(String(k)) } : undefined };
    const sb = { self: { addEventListener: (n, f) => { ascolti[n] = f; }, skipWaiting() {}, clients: { claim() {} }, location: { origin: 'https://x.it' } }, caches: { open: async () => cache, match: cache.match, keys: async () => [] },
      fetch: async r => { if (!rete) throw new Error('giù'); const testo = 'pagina ' + r.url; return { ok: true, testo, clone: () => ({ testo }) }; }, Response: { error: () => ({ testo: 'errore' }) }, Request: function (u) { this.url = u; }, URL, Promise, console };
    vm.createContext(sb); vm.runInContext(fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8'), sb);
    const vai = async u => { let r; ascolti.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://x.it/app/' + u }, respondWith: p => { r = p; } }); r = await r; await new Promise(k => setImmediate(k)); return r.testo; };
    await vai(''); await vai('privacy.html'); await vai('firma.html#segreto'); rete = false;
    const r = { app: await vai('?x=1'), index: await vai('index.html'), privacy: await vai('privacy.html'), firma: await vai('firma.html'), mai: await vai('altro.html') };
    return { ok: r.app === 'pagina https://x.it/app/' && r.index === r.app && /privacy\.html$/.test(r.privacy) && /firma\.html/.test(r.firma) && r.mai === 'errore' && ![...dentro.keys()].some(k => /segreto/.test(k)), r };
  });

  // Un archivio finto che si comporta come quello di Google per le quattro cose che servono, e ricorda tutto quello che gli arriva.
  const giraLink = async f => {
    const sb = loadApp({}), docs = new Map(), arrivato = []; let ora = Date.now(); const st = { docs, arrivato, sb, avanti: ms => { ora += ms; } };
    Object.assign(sb, { crypto: crypto.webcrypto, TextEncoder, TextDecoder, btoa, atob, AbortController, Error, Promise });
    sb.fetch = async (url, o) => {
      arrivato.push(url + ' ' + o.body); const c = JSON.parse(o.body), ris = (ok, j) => ({ ok, json: async () => j }), qui = new Date(ora).toISOString();
      if (/:batchGet/.test(url)) return ris(true, c.documents.map(n => docs.has(n) ? { found: { name: n, fields: docs.get(n) }, readTime: qui } : { missing: n, readTime: qui }));
      for (const w of c.writes) { const n = w.delete || w.update.name; if (w.currentDocument && w.currentDocument.exists === false && docs.has(n)) return ris(false, { error: { status: 'ALREADY_EXISTS' } }); }
      for (const w of c.writes) { if (w.delete) docs.delete(w.delete); else docs.set(w.update.name, Object.assign({}, w.update.fields, { il: { timestampValue: qui } })); }
      return ris(true, {});
    };
    boot(sb); sb._d = JSON.parse(JSON.stringify(DOC)); sb._st = st;
    run(sb, `impresa={nome:'La tua impresa'}; currentUser={uid:'anna',getIdToken:async()=>'pass'}; Store.savePreventivi=()=>true; doc=normalizzaDoc(_d); preventivi=[doc];
      async function manda_(){ const p=preventivi[0], s=(p.link||{}).s||Link.nuovo(), testo=JSON.stringify(bustaPrev(p)), scade=Date.now()+5*864e5; await Link.metti(s,'anna',testo,scade,'pass'); p.link={s,il:Date.now(),scade,imp:await Link.impronta(testo),tot:Math.round(docTotali(p).tot*100)/100}; p.stato='inviato'; return s; }
      async function firma_(s,cambia){ const l=await Link.leggi(s); await Link.firma(s,l.su,Object.assign({t:[[10,10,200,90,300,40]],nome:'Mario Rossi',imp:l.imp},cambia)); return l; }`);
    return f(sb, st);
  };
  await prova('Link: online non arriva niente di leggibile, e il cliente legge tutto', () => giraLink(async (sb, st) => {
    const r = await run(sb, `(async()=>{ const s=await manda_(), l=await Link.leggi(s), b=JSON.parse(l.testo), id=await Link.id(s); let altro=''; try{ await Link.leggi('Z'.repeat(22)).then(x=>altro=String(x)); }catch(e){ altro=e.tipo; } return {s,id,nome:b.cli.nome,stanze:b.stanze.length,altro,scaduto:l.scaduto}; })()`);
    const tutto = st.arrivato.join('\n'), chiaro = tutto + '\n' + [...tutto.matchAll(/"bytesValue":"([^"]+)"/g)].map(m => Buffer.from(m[1], 'base64').toString('latin1')).join('\n');
    return { ok: r.nome === 'Mario Rossi' && r.stanze > 1 && r.altro === 'null' && !r.scaduto && /^[0-9a-f]{64}$/.test(r.id) && !/Mario|Rossi|Via Roma|Soggiorno|La tua impresa/.test(chiaro) && !chiaro.includes(r.s), r };
  }));
  await prova('Link: la firma arriva nel preventivo giusto, col totale dell’impresa', () => giraLink(async sb => {
    const r = await run(sb, `(async()=>{ const s=await manda_(); const e0=(await Invio.controlla([1])).get('1'); await firma_(s,{tot:1,nome:'  Mario Rossi <b> '}); const e1=(await Invio.controlla([1])).get('1'), p=preventivi[0]; let due=''; try{ await firma_(s); }catch(e){ due=e.tipo; }
      return {e0,e1,stato:p.stato,tot:p.firma.tot,mio:p.link.tot,nome:p.firma.nome,via:p.firma.via,il:p.firma.il>0,due,fuori:Invio.fuori(p)}; })()`);
    return { ok: r.e0 === 'niente' && r.e1 === 'firmato' && r.stato === 'accettato' && r.tot === r.mio && r.tot > 100 && r.via === 'link' && r.il && r.due === 'prima' && !r.fuori, r };
  }));
  await prova('Link: una firma su un altro contenuto non vale e si può rifare', () => giraLink(async sb => {
    const r = await run(sb, `(async()=>{ const s=await manda_(); await firma_(s,{imp:'altro'}); const e1=(await Invio.controlla([1])).get('1'), f1=!!preventivi[0].firma, libero=(await Link.leggi(s)).firma===null; await firma_(s); const e2=(await Invio.controlla([1])).get('1'); return {e1,f1,libero,e2}; })()`);
    return { ok: r.e1 === 'guasta' && !r.f1 && r.libero && r.e2 === 'firmato', r };
  }));
  await prova('Link: si ferma per modificare, ma non se il cliente ha appena firmato', () => giraLink(async (sb, st) => {
    const r = await run(sb, `(async()=>{ const s=await manda_(), a=await Invio.ferma(1), p=preventivi[0], dopo={stato:p.stato,link:JSON.stringify(p.link),online:await Link.ceAncora(await Link.id(s))}; const s2=await manda_(); await firma_(s2); const b=await Invio.ferma(1); return {a,dopo,stesso:s===s2,b,firma:!!p.firma,stato:p.stato,resta:await Link.ceAncora(await Link.id(s2))}; })()`);
    return { ok: r.a === true && r.dopo.stato === 'bozza' && /"fermo":true/.test(r.dopo.link) && !r.dopo.online && r.stesso && r.b === false && r.firma && r.stato === 'accettato' && r.resta, r };
  }));

  console.log('\n' + (fail === 0 ? `🟢 TUTTO VERDE — ${pass} test superati` : `🔴 ${fail} test FALLITI (${pass} superati)`));
  process.exit(fail === 0 ? 0 : 1);
})();
