// ══════════════════════════════════════════════════════════
//  PREVENTIVO — il flusso in 3 passi
//  ① Misure (la pianta, o l'elenco delle stanze)  ② Lavori  ③ Costi, poi la firma
//  La stessa pianta azzurra fa da indice: si tocca una stanza e il foglio
//  bianco sotto parla di lei. Le quantità arrivano dalle misure.
//  Documento v2:
//   {v:2, id, numero, data, dataISO, stato, mod, via,
//    cliente:{nome,tel,email,indirizzo},
//    locali:[{id,nome,L,W,H, lav:{id:true}, imp:{el:{on,p,nota},id:{…}},
//             inf:[{tipo,lung,alt,ante,apr,prezzo}], man:[{nome,q,u,p}], note}],
//    prezzi:{idLavoro:€, miei:[{id,nome,su}]} (un locale può avere i suoi: l.prezzi), sconto, iva, validita, totale,
//    firma:{t,nome,il,tot} (firma.js: solo se il cliente ha firmato sul telefono)}
// ══════════════════════════════════════════════════════════

/* ── lavori più usati: ognuno sa su quale superficie si applica ── */
const LAVORI_STD=[
  {id:'dp', nome:'Demolizione pavimento',  su:'pavimento'},
  {id:'ms', nome:'Massetto',               su:'pavimento'},
  {id:'pp', nome:'Posa pavimento',         su:'pavimento'},
  {id:'ir', nome:'Intonaco e rasatura',    su:'pareti'},
  {id:'tp', nome:'Tinteggiatura pareti',   su:'pareti'},
  {id:'ts', nome:'Tinteggiatura soffitto', su:'soffitto'},
  {id:'cs', nome:'Controsoffitto',         su:'soffitto'},
  {id:'bt', nome:'Posa battiscopa',        su:'battiscopa'},
  // solo dove serve (bagni, cucine): si spuntano nella scheda del locale
  {id:'dr', nome:'Demolizione rivestimento', su:'rivestimento', solo:true},
  {id:'rv', nome:'Posa rivestimento',        su:'rivestimento', solo:true}
];
const LAVORI_COMUNI=LAVORI_STD.filter(x=>!x.solo);
const aMetri=x=>x.su==='battiscopa' || x.su==='perimetro';
const umLav=x=> x.su==='corpo' ? 'a corpo' : (aMetri(x) ? 'ml' : 'm²');
const euLav=x=> x.su==='corpo' ? '€ a corpo' : (aMetri(x) ? '€ al ml' : '€ al m²');
/* ── lavori scritti dall'impresa ──
   prezzi.miei: stanno insieme ai prezzi, così valgono dove valgono loro (un preventivo,
   il listino), e l'app li conta dalle misure come quelli dell'elenco. Quelli che si
   contano a mano (a corpo, pezzi, ore…) sono voci: l.man in una stanza, d.cantiere per la casa. */
const CONTA_APP=['pavimento','pareti','soffitto','battiscopa','perimetro'];
const eMio=id=>/^m[a-z0-9]{5,20}$/.test(id);
const mieiPuliti=a=>(Array.isArray(a)?a:[]).filter(x=>x && eMio(x.id) && CONTA_APP.includes(x.su) && String(x.nome||'').trim()).slice(0,60).map(x=>({id:String(x.id), nome:String(x.nome).trim().slice(0,90), su:x.su}));
// quelli che si contano a mano, tenuti ne "I miei prezzi": {id,nome,u}
const manoPulite=a=>(Array.isArray(a)?a:[]).filter(x=>x && eMio(x.id) && UNITA.includes(x.u) && String(x.nome||'').trim()).slice(0,60).map(x=>({id:String(x.id), nome:String(x.nome).trim().slice(0,90), u:x.u}));
const mieiLav=p=>(p && Array.isArray(p.miei)) ? p.miei.filter(x=>x && x.id) : [];
const tuttiLav=p=>LAVORI_STD.concat(mieiLav(p));
// Voci per tutto il cantiere (una volta sola, non per locale)
const VOCI_CANTIERE=[
  {nome:'Smaltimento macerie', p:250},
  {nome:'Pulizia finale di cantiere', p:150},
  {nome:'Impianto elettrico', p:0},
  {nome:'Impianto idraulico', p:0},
  {nome:'Trabattello / ponteggio', p:0},
  {nome:'Pratiche edilizie (CILA)', p:0}
];
const PREZZI_BASE={dp:12, ms:18, pp:30, ir:22, tp:6.5, ts:7, cs:35, bt:8, dr:15, rv:35, sm:250};
const SU_LBL={pareti:'m² di pareti', soffitto:'m² di soffitto', pavimento:'m² di pavimento', battiscopa:'ml di battiscopa', perimetro:'ml di perimetro', rivestimento:'m² di rivestimento', corpo:'a corpo'};
const IMPIANTI=[
  {id:'el', nome:'Impianto elettrico', es:'es. 6 punti luce, 4 prese, 1 punto TV'},
  {id:'id', nome:'Impianto idraulico', es:'es. 5 punti acqua, spostamento scarichi'}
];
const TIPI_INF={
  finestra:      {lbl:'Finestra',      lung:1200, alt:1400, ante:2, prezzo:650},
  portafinestra: {lbl:'Portafinestra', lung:1400, alt:2300, ante:2, prezzo:950},
  porta:         {lbl:'Porta interna', lung:800,  alt:2100, ante:1, prezzo:380}
};
const APR={battente:'Battente', ribalta:'Anta-ribalta', scorrevole:'Scorrevole', fissa:'Fissa'};
const UNITA=['m²','ml','pz','ore','a corpo'];
const NOMI_LOCALI=['Soggiorno','Cucina','Camera','Cameretta','Bagno','Corridoio','Ingresso','Ripostiglio','Studio','Lavanderia'];
const H_BASE=2.7, H_RIV=2;      // altezza delle pareti; altezza del rivestimento (bagni)
const PAGAMENTI=['30% all\'accordo, 40% a metà lavori, 30% a fine lavori','50% all\'accordo, 50% a fine lavori','Saldo a fine lavori'];

/* ── numeri ── */
// Come si scrive in Italia: "1.500" e "1.500,50" sono migliaia, "6,5" è decimale.
function prDec(v, migliaia){
  if(typeof v==='number') return Number.isFinite(v)&&v>0?v:0;
  let t=String(v==null?'':v).replace(/[\s€']/g,'');
  if(t.includes(',')) t=t.replace(/\./g,'').replace(',','.');
  else if(migliaia && /^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t=t.replace(/\./g,'');
  const n=parseFloat(t); return Number.isFinite(n)&&n>0?n:0;
}
const prNum=v=>prDec(v, true);       // importi e quantità
// Misure in metri: qui il punto è sempre decimale (il laser manda "4.255"); un intero
// di tre cifre è in centimetri (340 → 3,40 m), da quattro in su in millimetri (3400 → 3,40 m).
function misNum(v){ const n=prDec(v); return n>=100 && /^\s*\d+\s*$/.test(String(v)) ? n/(n>=1000?1000:100) : n; }
// Da 20 a 99, e da 1000 a 1999, senza virgola può essere l'uno o l'altro: si chiede.
const misDubbia=v=>{ const n=/^\s*\d+\s*$/.test(String(v)) ? prDec(v) : 0; return n>=20&&n<100 ? [n,'centimetri',n/100,'metri',n] : (n>=1000&&n<2000 ? [n,'millimetri',n/1000,'centimetri',n/100] : null); };
function misConferma(v){
  const n=prDec(v), d=misDubbia(v);
  if(d && n>=1000) return confirm(`Hai scritto ${n}. Sono millimetri, cioè ${prF2(d[2])} m?\n\nOK = ${prF2(d[2])} m\nAnnulla = ${prF2(d[4])} m`) ? prIn(d[2]) : prIn(d[4]);
  if(n>=20 && n<100 && /^\s*\d+\s*$/.test(String(v)) && confirm(`Hai scritto ${n}. Sono centimetri, cioè ${prF2(n/100)} m?\n\nOK = ${n} centimetri\nAnnulla = ${n} metri`)) return prIn(n/100);
  return v;
}
const prF2=n=>(Number(n)||0).toLocaleString('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:'always'});
const prF1=n=>(Number(n)||0).toLocaleString('it-IT',{minimumFractionDigits:1,maximumFractionDigits:1,useGrouping:'always'});
const prEur=n=>'€ '+prF2(n);
const prIn=v=> v>0 ? String(Math.round(v*100)/100).replace('.',',') : '';

/* ── modello ── */
function impVuoti(){ return {el:{on:false,p:0,nota:''}, id:{on:false,p:0,nota:''}}; }
function nuovoLocale(id, nome){ return {id, nome:nome||'', L:0, W:0, H:H_BASE, lav:{}, corpo:{}, prezzi:{}, imp:impVuoti(), inf:[], man:[], foto:[], note:''}; }
function nuovoInfisso(tipo){ const d=TIPI_INF[tipo]||TIPI_INF.finestra; return {tipo:TIPI_INF[tipo]?tipo:'finestra', lung:d.lung, alt:d.alt, ante:d.ante, apr:'battente', prezzo:d.prezzo}; }
// Prezzi proposti: quelli base, sostituiti da quelli del listino dell'impresa.
function prezziListino(){
  const l=Store.loadListino(), p=Object.assign({}, PREZZI_BASE), m=mieiPuliti(l.miei);
  if(m.length) p.miei=m;
  tuttiLav(p).forEach(x=>{ if(Number.isFinite(l[x.id])) p[x.id]=l[x.id]; });
  return p;
}
// Un locale nuovo riceve i lavori scelti "in tutti i locali".
function conLavoriComuni(l, d){ Object.assign(l.lav, ((d&&d.tutti)||{}).lav||{}); if(d && d.H>0) l.H=d.H; return l; }
// Altezza unica: cambia tutti i locali, tranne quelli a cui ne è stata data una diversa.
function altezzaUnica(d, h){
  if(!(h>0)) return;
  const prima=d.H>0?d.H:H_BASE;
  d.locali.forEach(l=>{ if(!(l.H>0) || Math.abs(l.H-prima)<.001) l.H=h; });
  d.H=h;
}
/* ── quello che l'app ricorda dai preventivi già fatti (niente da compilare) ── */
const preventiviRecenti=()=>(typeof preventivi!=='undefined' ? preventivi : []).filter(p=>p && p.v===2).sort((a,b)=>(b.mod||0)-(a.mod||0));
// Lavorazioni scritte a mano: nome, unità e ultimo prezzo usato.
function vociRicordate(dove){
  const m=new Map(), li=Store.loadListino();
  manoPulite(li.mano).forEach(x=>m.set(x.nome.toLowerCase(), {nome:x.nome, u:x.u, p:prNum(li[x.id])}));
  preventiviRecenti().forEach(p=>{
    const righe= dove==='cantiere' ? (p.cantiere||[]) : (p.locali||[]).flatMap(l=>l.man||[]);
    righe.forEach(x=>{ const n=String((x||{}).nome||'').trim(), k=n.toLowerCase(); if(n && prNum(x.p) && !m.has(k)) m.set(k, {nome:n, u:x.u||'a corpo', p:prNum(x.p)}); });
  });
  return [...m.values()];
}
// Lavori scritti altrove e contati dall'app, col loro ultimo prezzo: quelli che qui non ci sono.
function mieiRicordati(){
  const qui=new Set(tuttiLav(doc.prezzi).flatMap(x=>[x.id, x.nome.toLowerCase()])), m=new Map(), li=prezziListino();
  const metti=(x,p)=>{ const k=x.nome.toLowerCase(); if(!qui.has(x.id) && !qui.has(k) && !m.has(k)) m.set(k, {id:x.id, nome:x.nome, su:x.su, p:prNum(p)}); };
  mieiLav(li).forEach(x=>metti(x, li[x.id]));
  preventiviRecenti().forEach(p=>{ const z=p.prezzi||{}; mieiPuliti(z.miei).forEach(x=>metti(x, z[x.id])); });
  return [...m.values()];
}
function clientiRicordati(testo){
  const t=String(testo||'').trim().toLowerCase(), m=new Map();
  preventiviRecenti().filter(p=>!doc || String(p.id)!==String(doc.id)).forEach(p=>{ const c=p.cliente||{}, n=String(c.nome||'').trim(), k=n.toLowerCase(); if(n && k!==t && k.includes(t) && !m.has(k)) m.set(k, c); });
  return [...m.values()].slice(0,4);
}
function nuovoDoc(){
  const ora=new Date(), ult=preventiviRecenti()[0]||{};   // IVA, validità e pagamento come l'ultima volta
  return {
    v:2, id:Date.now(), numero:nextNum(), data:ora.toLocaleDateString('it-IT'), dataISO:ora.toISOString(),
    stato:'bozza', mod:Date.now(), via:null,
    cliente:{nome:'', tel:'', email:'', indirizzo:''},
    locali:[], prezzi:prezziListino(), tutti:{lav:{}}, cantiere:[],
    sconto:0, iva:Number.isFinite(ult.iva)?ult.iva:22, validita:parseInt(ult.validita,10)||30, pagamento:String(ult.pagamento||''), H:H_BASE, totale:0
  };
}
// Un documento arrivato da backup/cloud può essere incompleto: lo si completa.
function normalizzaDoc(d){
  d.cliente=Object.assign({nome:'',tel:'',email:'',indirizzo:''}, d.cliente||{});
  d.prezzi=Object.assign({}, PREZZI_BASE, d.prezzi||{});
  if(d.prezzi.miei!==undefined){ const m=mieiPuliti(d.prezzi.miei); if(m.length) d.prezzi.miei=m; else delete d.prezzi.miei; }
  d.tutti={lav:Object.assign({}, ((d.tutti||{}).lav)||{})};
  d.cantiere=(Array.isArray(d.cantiere)?d.cantiere:[]).map(x=>Object.assign({nome:'',q:1,u:'a corpo',p:0}, x||{}));
  // smaltimento macerie: prima era un lavoro per locale, ora è una voce del cantiere
  if((d.locali||[]).some(l=>l && l.lav && l.lav.sm)){
    if(!d.cantiere.some(x=>x.nome==='Smaltimento macerie')) d.cantiere.push({nome:'Smaltimento macerie', q:1, u:'a corpo', p:prNum((d.prezzi||{}).sm)||250});
    d.locali.forEach(l=>{ if(l && l.lav) delete l.lav.sm; });
  }
  if(d.tutti.lav.sm) delete d.tutti.lav.sm;
  d.locali=(Array.isArray(d.locali)?d.locali:[]).map((l,i)=>{
    const n=Object.assign(nuovoLocale(i), l||{});
    n.lav=Object.assign({}, n.lav||{});
    n.corpo=Object.assign({}, n.corpo||{});
    n.prezzi=Object.assign({}, n.prezzi||{});
    n.imp=Object.assign(impVuoti(), n.imp||{});
    IMPIANTI.forEach(k=>{ n.imp[k.id]=Object.assign({on:false,p:0,nota:''}, n.imp[k.id]||{}); });
    n.inf=(Array.isArray(n.inf)?n.inf:[]).map(x=>Object.assign(nuovoInfisso(x&&x.tipo), x||{}));
    n.man=(Array.isArray(n.man)?n.man:[]).map(x=>Object.assign({nome:'',q:0,u:'m²',p:0}, x||{}));
    n.foto=(Array.isArray(n.foto)?n.foto:[]).filter(Foto.valido);
    return n;
  });
  d.fotoPdf=d.fotoPdf===true;
  if(d.link!==undefined){ const k=typeof Invio!=='undefined' ? Invio.pulisci(d.link) : null; if(k) d.link=k; else delete d.link; }
  if(d.firma!==undefined){ const f=typeof Firma!=='undefined' ? Firma.valida(d.firma) : null; if(f) d.firma=f; else delete d.firma; }
  if(!Number.isFinite(d.sconto)) d.sconto=prNum(d.sconto);
  if(!Number.isFinite(d.iva)) d.iva=22;
  d.validita=parseInt(d.validita,10)||30;
  d.pagamento=String(d.pagamento||''); if(!(d.H>0)) d.H=H_BASE;
  return d;
}

/* ── calcoli (puri: usati da editor, PDF e test) ── */
const locMisurato=l=>l.L>0 && l.W>0;
const locAreaInfissi=l=>(l.inf||[]).reduce((a,x)=>a+prNum(x.lung)*prNum(x.alt)/1e6,0);
function locSup(l){
  if(!locMisurato(l)) return null;
  // stanze non rettangolari (dalla pianta): l.forma = {a: area/rettangolo, p: perimetro/rettangolo}
  const fa=(l.forma&&l.forma.a>0)?l.forma.a:1, fp=(l.forma&&l.forma.p>0)?l.forma.p:1;
  const H=l.H>0?l.H:H_BASE, per=2*(l.L+l.W)*fp, lordo=per*H, ded=Math.min(locAreaInfissi(l)+(Number(l.dedExtra)||0), lordo);
  // battiscopa e rivestimento si interrompono alle porte (dedP: porte e vani disegnati sull'altro lato del muro)
  const porte=(l.inf||[]).filter(x=>x.tipo!=='finestra').reduce((a,x)=>a+prNum(x.lung)/1000,0)+(Number(l.dedP)||0);
  const battiscopa=Math.max(0, per-porte), hr=Math.min(H, l.hRiv>0?l.hRiv:H_RIV);
  return {pavimento:l.L*l.W*fa, soffitto:l.L*l.W*fa, pareti:lordo-ded, lordo, ded, perimetro:per, battiscopa, rivestimento:battiscopa*hr, hRiv:hr};
}
const descInfisso=x=>`${APR[x.apr]||APR.battente}, ${x.ante} ${x.ante>1?'ante':'anta'}`;
const nomeInfisso=x=>`${(TIPI_INF[x.tipo]||TIPI_INF.finestra).lbl} ${Math.round(prNum(x.lung))}×${Math.round(prNum(x.alt))} mm`;
// Quantità di un lavoro: dove si posa il rivestimento non si tinteggia.
function qLav(l, x, s){
  if(x.su==='corpo') return 1;
  if(x.id==='tp' && (l.lav||{}).rv) return Math.max(0, s.pareti-s.rivestimento);
  return s[x.su];
}
// Prezzo di un lavoro in un locale: quello scritto solo per lui, o quello del preventivo.
const haPrezzoSuo=(l,id)=>Number.isFinite((l.prezzi||{})[id]);
const prezzoLav=(l,id,prezzi)=>haPrezzoSuo(l,id) ? l.prezzi[id] : prNum(prezzi[id]);
// Lavori spuntati in un locale senza misure e senza importo a corpo: non entrano nel totale.
const lavSenzaImporto=(l,prezzi)=> locMisurato(l) ? [] : tuttiLav(prezzi).filter(x=>x.su!=='corpo' && (l.lav||{})[x.id] && !prNum((l.corpo||{})[x.id])).map(x=>x.nome);
const docSenzaImporto=d=>(d.locali||[]).map(l=>({id:l.id, nome:l.nome||'Senza nome', lavori:lavSenzaImporto(l, d.prezzi)})).filter(x=>x.lavori.length);
// Tutto quello che conviene guardare prima di dare il preventivo al cliente.
// Ogni voce: {id del locale (o null), nome, testo}
function docControlli(d){
  const out=docSenzaImporto(d).map(x=>({id:x.id, nome:x.nome, testo:`non ha misure né importo: ${x.lavori.join(', ').toLowerCase()} non ${x.lavori.length>1?'sono':'è'} nel totale`}));
  (d.locali||[]).forEach(l=>{
    const nome=l.nome||'Senza nome', righe=locRighe(l, d.prezzi||{});
    righe.filter(r=>!(r.tot>0)).forEach(r=>out.push({id:l.id, nome, testo:`${r.nome}: ${r.p?'manca la quantità':'manca il prezzo'}, nel PDF esce a € 0,00`}));
    (l.man||[]).filter(x=>!x.off && !String(x.nome||'').trim() && prNum(x.p)).forEach(()=>out.push({id:l.id, nome, testo:'una lavorazione non ha descrizione: non è nel totale'}));
  });
  cantiereRighe(d).filter(r=>!(r.tot>0)).forEach(r=>out.push({id:null, nome:'Cantiere', testo:`${r.nome}: ${r.p?'manca la quantità':'manca il prezzo'}, nel PDF esce a € 0,00`}));
  (d.cantiere||[]).filter(x=>!x.off && !String(x.nome||'').trim() && prNum(x.p)).forEach(()=>out.push({id:null, nome:'Cantiere', testo:'una voce non ha descrizione: non è nel totale'}));
  return out;
}
function confermaControlli(d){
  const m=docControlli(d); if(!m.length) return true;
  return confirm(`Da controllare prima:\n\n${m.map(x=>`• ${x.nome}: ${x.testo}`).join('\n')}\n\nVado avanti lo stesso?`);
}
// "30% all'accordo, 70% alla fine" → con gli importi, se le percentuali fanno 100.
// Le rate, quando il pagamento le dice tutte: "30% all'accordo, saldo a fine lavori". Altrimenti null.
function ratePagamento(d){
  const pezzi=String(d.pagamento||'').split(/[,;+\n]/).map(x=>x.trim()).filter(Boolean);
  const r=pezzi.map(x=>{ const m=x.match(/(\d{1,3})\s*%/); return {pc:m?+m[1]:null, cosa:x.replace(/\d{1,3}\s*%\s*(di\s+)?/,'').trim()||'rata'}; });
  const senza=r.filter(x=>x.pc===null), somma=r.reduce((a,x)=>a+(x.pc||0),0);
  if(r.length>1 && senza.length===1 && /saldo|resto|riman/i.test(senza[0].cosa) && somma<100) senza[0].pc=100-somma;
  else if(senza.length || somma!==100) return null;
  const tot=Math.round(docTotali(d).tot*100); let fatto=0;
  return r.map((x,i)=>{ const v= i===r.length-1 ? tot-fatto : Math.round(tot*x.pc/100); fatto+=v; return {pc:x.pc, cosa:x.cosa, imp:v/100}; });
}
function testoPagamento(d){
  const t=String(d.pagamento||'').trim(), pc=[...t.matchAll(/(\d{1,3})\s*%/g)].map(m=>+m[1]);
  if(pc.reduce((a,x)=>a+x,0)!==100) return t;
  const tot=Math.round(docTotali(d).tot*100); let fatto=0, i=0;
  return t.replace(/(\d{1,3})\s*%/g, m=>{ const v= ++i===pc.length ? tot-fatto : Math.round(tot*pc[i-1]/100); fatto+=v; return `${m} (${prEur(v/100)})`; });
}
// Righe di un locale: {nome, nota, q, u, p, tot, inf?}
function locRighe(l, prezzi){
  const s=locSup(l), out=[];
  tuttiLav(prezzi).forEach(x=>{
    if(!(l.lav||{})[x.id]) return;
    if(!s && x.su!=='corpo'){
      // locale senza misure: il lavoro si prezza a corpo (se manca il prezzo non entra)
      const p=prNum((l.corpo||{})[x.id]);
      if(p) out.push({nome:x.nome, q:1, u:'a corpo', p, tot:p});
      return;
    }
    const q=qLav(l,x,s), p=prezzoLav(l, x.id, prezzi);
    out.push({nome:x.nome, nota: x.su==='rivestimento' ? `altezza ${prF2(s.hRiv)} m` : (x.id==='tp' && l.lav.rv ? 'escluse le parti rivestite' : ''), q, u:umLav(x), su:x.su, p, tot:q*p});
  });
  IMPIANTI.forEach(k=>{
    const x=(l.imp||{})[k.id]; if(!x || !x.on) return;
    const p=prNum(x.p);
    out.push({nome:k.nome, nota:x.nota||'', q:1, u:'a corpo', p, tot:p});
  });
  (l.inf||[]).forEach(x=>{
    const p=prNum(x.prezzo);
    if(x.pid && !p) return;   // disegnato sulla pianta ma senza prezzo: conta solo per le superfici
    out.push({nome:nomeInfisso(x), nota:descInfisso(x), q:1, u:'pz', p, tot:p, inf:x});
  });
  (l.man||[]).forEach(x=>{
    if(x.off || !String(x.nome||'').trim()) return;
    const c=x.u==='a corpo', q=c?1:prNum(x.q), p=prNum(x.p);
    out.push({nome:x.nome, q, u:x.u, p, tot:q*p});
  });
  return out;
}
const locTot=(l,prezzi)=>locRighe(l,prezzi).reduce((a,x)=>a+x.tot,0);
// Voci del cantiere: {nome, q, u, p} come le lavorazioni a mano
function cantiereRighe(d){
  return (d.cantiere||[]).filter(x=>!x.off && String(x.nome||'').trim()).map(x=>{
    const c=x.u==='a corpo', q=c?1:prNum(x.q), p=prNum(x.p);
    return {nome:x.nome, q, u:x.u||'a corpo', p, tot:q*p};
  });
}
const cantiereTot=d=>cantiereRighe(d).reduce((a,x)=>a+x.tot,0);
function docTotali(d){
  const sub=(d.locali||[]).reduce((a,l)=>a+locTot(l,d.prezzi||{}),0)+cantiereTot(d);
  const sc=sub*Math.min(100,prNum(d.sconto))/100, imp=sub-sc, iva=imp*(Number(d.iva)||0)/100;
  return {sub, sc, imp, iva, tot:imp+iva};
}
const qtaTesto=r=> r.u==='a corpo' ? 'a corpo' : (r.su ? `${prF2(r.q)} ${SU_LBL[r.su]}` : `${prF2(r.q)} ${r.u}`);

/* ── disegno tecnico degli infissi (prospetto, vista interna) ──
   la "V" tratteggiata ha il vertice sul lato cerniere; vasistas: cerniere in
   basso; anta-ribalta: entrambi; scorrevole: freccia; fissa: niente */
function apertureInfisso(x){
  const n=Math.min(Math.max(parseInt(x.ante,10)||1,1),4);
  if(x.apr==='fissa') return Array(n).fill('fissa');
  if(x.apr==='scorrevole') return n===1 ? ['scorrevole-dx'] : Array.from({length:n},(_,i)=>i%2?'scorrevole-sx':'fissa');
  let a= n===1?['battente-dx'] : n===2?['battente-sx','battente-dx'] : n===3?['battente-sx','fissa','battente-dx'] : ['battente-sx','fissa','fissa','battente-dx'];
  if(x.apr==='ribalta') a=a.map(v=>v.replace('battente','ribalta'));
  return a;
}
function simboloApertura(tipo,x,y,w,h){
  const tratt=`stroke="#2563EB" stroke-width="1.3" stroke-dasharray="5 3" fill="none" stroke-linejoin="round"`;
  const pieno=`stroke="#2563EB" stroke-width="1.6" fill="none"`;
  const man=(cx,cy)=>`<circle cx="${cx}" cy="${cy}" r="2.4" fill="#111827"/>`;
  const bDx=`<path d="M ${x} ${y} L ${x+w} ${y+h/2} L ${x} ${y+h}" ${tratt}/>`+man(x+4,y+h/2);
  const bSx=`<path d="M ${x+w} ${y} L ${x} ${y+h/2} L ${x+w} ${y+h}" ${tratt}/>`+man(x+w-4,y+h/2);
  const vas=`<path d="M ${x} ${y} L ${x+w/2} ${y+h} L ${x+w} ${y}" ${tratt}/>`;
  const fDx=`<line x1="${x+w*.22}" y1="${y+h/2}" x2="${x+w*.78}" y2="${y+h/2}" ${pieno}/><path d="M ${x+w*.78} ${y+h/2} l -7 -4.5 v 9 z" fill="#2563EB"/>`;
  const fSx=`<line x1="${x+w*.78}" y1="${y+h/2}" x2="${x+w*.22}" y2="${y+h/2}" ${pieno}/><path d="M ${x+w*.22} ${y+h/2} l 7 -4.5 v 9 z" fill="#2563EB"/>`;
  return {'battente-dx':bDx,'battente-sx':bSx,'vasistas':vas,'ribalta-dx':bDx+vas,'ribalta-sx':bSx+vas,'scorrevole-dx':fDx,'scorrevole-sx':fSx}[tipo]||'';
}
// sagoma = senza quote, per le righe dell'elenco
function disegnoInfisso(s, maxW, maxH, sagoma){
  maxW=maxW||110; maxH=maxH||110;
  const L=Math.max(prNum(s.lung),100), H=Math.max(prNum(s.alt),100), Q=sagoma?-4:24;
  const sc=Math.min((maxW-Q-4)/L,(maxH-Q-4)/H), w=L*sc, h=H*sc, x0=2, y0=2;
  const W=Math.ceil(w+Q+6), Vh=Math.ceil(h+Q+6), t=Math.max(Math.min(60*sc,9),2.5);
  const ap=apertureInfisso(s), n=ap.length, ax=x0+t, ay=y0+t, aw=(w-2*t)/n, ah=h-2*t;
  let ante='';
  for(let i=0;i<n;i++) ante+=`<rect x="${(ax+i*aw).toFixed(1)}" y="${ay.toFixed(1)}" width="${aw.toFixed(1)}" height="${ah.toFixed(1)}" fill="#EFF6FF" stroke="#111827" stroke-width="1"/>`;
  for(let i=0;i<n;i++) ante+=simboloApertura(ap[i], ax+i*aw, ay, aw, ah);
  const qy=y0+h+12, qx=x0+w+12, ln='stroke="#6B7280" stroke-width=".8"';
  return `<svg viewBox="0 0 ${W} ${Vh}" width="${W}" height="${Vh}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(nomeInfisso(s))}">`+
    `<rect x="${x0}" y="${y0}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="#fff" stroke="#111827" stroke-width="1.6"/>${ante}`+(sagoma?'</svg>':
    `<line x1="${x0}" y1="${qy}" x2="${x0+w}" y2="${qy}" ${ln}/><line x1="${x0}" y1="${qy-3.5}" x2="${x0}" y2="${qy+3.5}" ${ln}/><line x1="${x0+w}" y1="${qy-3.5}" x2="${x0+w}" y2="${qy+3.5}" ${ln}/>`+
    `<text x="${x0+w/2}" y="${qy+9.5}" text-anchor="middle" font-size="8.5" fill="#374151">${Math.round(L)}</text>`+
    `<line x1="${qx}" y1="${y0}" x2="${qx}" y2="${y0+h}" ${ln}/><line x1="${qx-3.5}" y1="${y0}" x2="${qx+3.5}" y2="${y0}" ${ln}/><line x1="${qx-3.5}" y1="${y0+h}" x2="${qx+3.5}" y2="${y0+h}" ${ln}/>`+
    `<text x="${qx+8}" y="${y0+h/2}" text-anchor="middle" font-size="8.5" fill="#374151" transform="rotate(-90 ${qx+8} ${y0+h/2})">${Math.round(H)}</text></svg>`);
}

/* ══════════ PIANTA AZZURRA (Lavori e Costi) ══════════
   Muri tratteggiati come nei disegni tecnici, stanze da toccare.
   W×H = pixel a disposizione; i colori arrivano dallo stile (modo sole compreso). */
function svgQuadro(d, fase, W, H, scelta, intere){
  const a=d && d.pianta && d.pianta.anteprima; if(!a || !a.muri || !a.muri.length) return '';
  W=W>40?W:178; H=H>40?H:222;
  let [x0,y0,x1,y1]=a.box, bw=Math.max(x1-x0,1), bh=Math.max(y1-y0,1);
  // le porte che si aprono verso fuori restano intere: ognuna può uscire solo quanto il margine della pagina
  const kk=Math.min(W/bw, H/bh), oltre=(v,px)=>Math.max(0, v-(intere?0:px/kk)), B0=[x0,y0,x1,y1];
  const ante=[];
  (a.inf||[]).forEach(f=>{
    if(f.tipo!=='porta' && f.tipo!=='portafinestra') return;
    const or=f.o==='H', z=anta(f.o, or?{x:f.x-f.half,y:f.y}:{x:f.x,y:f.y-f.half}, or?{x:f.x+f.half,y:f.y}:{x:f.x,y:f.y+f.half}, f.v);
    ante.push([Math.min(z.e.x,z.c.x,z.l.x), Math.min(z.e.y,z.c.y,z.l.y), Math.max(z.e.x,z.c.x,z.l.x), Math.max(z.e.y,z.c.y,z.l.y)]);
    x0=Math.min(x0, B0[0]-oltre(B0[0]-z.l.x,12)); x1=Math.max(x1, B0[2]+oltre(z.l.x-B0[2],10));
    y0=Math.min(y0, B0[1]-oltre(B0[1]-z.l.y,4)); y1=Math.max(y1, B0[3]+oltre(z.l.y-B0[3],10));
  });
  const largo=bw>bh*1.25; bw=Math.max(x1-x0,1); bh=Math.max(y1-y0,1);
  const T=Math.max(4.5, Math.min(9, Math.min(W,H)/38)), k=Math.min((W-T-3)/bw, (H-T-3)/bh), u=1/k, m=(T/2+1.5)*u;   // u = quanto vale un pixel
  const n=v=>+v.toFixed(2), p=s=>`${n(s*u)}`, grande=Math.max(0, Math.min(3, (Math.min(W,bw*k)-178)/80));
  const locs=new Map((d.locali||[]).map(l=>[l.id,l])), costo=l=>l?locTot(l,d.prezzi||{}):0;
  const max=Math.max(0, ...(a.stanze||[]).map(s=>costo(locs.get(s.locId))));
  const vie=v=>v.map(q=>`M${n(q[0])} ${n(q[1])}L${n(q[2])} ${n(q[3])}`).join('');
  let out=`<svg class="qs" viewBox="${n(x0-m)} ${n(y0-m)} ${n(bw+2*m)} ${n(bh+2*m)}" preserveAspectRatio="${largo?'xMidYMin':'xMinYMin'} meet" role="group" aria-label="Pianta dei locali" xmlns="http://www.w3.org/2000/svg">
    <defs><pattern id="qTratto" width="${p(4.2)}" height="${p(4.2)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path class="l" d="M${p(1)} 0V${p(4.2)}" stroke-width="${p(1.3)}"/></pattern></defs>`;
  const testi=[];
  (a.stanze||[]).forEach(st=>{
    const l=locs.get(st.locId), s=l?locSup(l):null, nome=l?(l.nome||'?'):'?', sel=l && l.id===scelta, t=costo(l);
    const q= fase==='costi' && max>0 && t>0 ? t/max : 0, o= q ? (q<.7 ? .05+q/.7*.13 : .46+(q-.7)/.3*.24) : 0;
    const accesi= l ? locRighe(l,d.prezzi||{}).length : 0;
    const sotto= fase==='costi' ? (t>0?euBreve(Math.round(t)):'—') : fase==='lavori' ? (accesi?`${accesi} ${accesi===1?'lavoro':'lavori'}`:'—') : (s?`${prF1(s.pavimento)} m²`:'—');
    out+=`<g class="st${sel?' sel':''}${o>.45?' forte':''}"${l?` data-room="${l.id}" role="button" tabindex="0" aria-pressed="${!!sel}" aria-label="${esc(nome)}, ${sotto==='—'?'nessun lavoro':esc(sotto)}"`:''} style="--o:${o.toFixed(3)}">`+
      (st.rect||[]).map(r=>`<rect class="v" x="${n(r[0])}" y="${n(r[1])}" width="${n(r[2])}" height="${n(r[3])}"/>`).join('');
    // il nome si accorcia finché ci sta; sotto (o di fianco, se la stanza è bassa) il numero
    const lar=st.w*k-T-5, alto=st.h*k-T-2, fM=12.5+grande; let f=Math.min(fM, lar/(Math.max(nome.length,2)*.57)), scr=nome;
    if(f<9.5){ const c=Math.floor(lar/(9.5*.57)); scr= c>=3 && nome.length>c ? nome.slice(0,c-1)+'.' : (c>=nome.length?nome:''); f=9.5; }
    const f2=Math.min(11.5+grande, lar/(Math.max(sotto.length,2)*.5));
    const due= alto>=(f+f2)*1.18 && f2>=8, fianco= !due && scr===nome && lar>=nome.length*f*.57+sotto.length*(11+grande)*.5+7;
    const ing= due ? [Math.max(scr.length*f*.57, sotto.length*f2*.5), (scr?f:0)*1.15+f2*1.15] : [fianco ? nome.length*f*.57+sotto.length*(11+grande)*.5+6 : scr.length*f*.57, f*1.15];
    const {x,y}=postoLibero(st.lx, st.ly, (ing[0]+T+2)*u, (ing[1]+T)*u, st.rect||[], ante), tx=(X,Y,F,c,v,an)=>`<text class="${c}" x="${n(X)}" y="${n(Y)}" dy=".35em" font-size="${p(F)}"${an?` text-anchor="${an}"`:''}>${esc(v)}</text>`;
    if(alto>=9){
      if(due) out+= (scr?tx(x, y-f2*.6*u, f, 'n1', scr):'')+tx(x, y+(scr?f*.62*u:0), f2, 'n2', sotto);
      else if(fianco){ const w1=nome.length*f*.57, w2=sotto.length*(11+grande)*.5, sx=x-(w1+w2+6)/2*u; out+=tx(sx, y, f, 'n1', nome, 'start')+tx(sx+(w1+6)*u, y, 11+grande, 'n2', sotto, 'start'); }
      else if(scr) out+=tx(x, y, f, 'n1', scr);
    }
    out+='</g>';
  });
  const muri=vie(a.muri), linea=(cl,sp,extra)=>`<path class="${cl}" d="${muri}" stroke-width="${p(sp)}" stroke-linecap="square"${extra||''}/>`;
  out+=linea('l',T+2.2)+linea('c',T)+linea('t',T,' stroke="url(#qTratto)"');
  if((a.vani||[]).length) out+=`<path class="l" d="${vie(a.vani)}" stroke-width="${p(1)}" stroke-dasharray="${p(4)} ${p(3)}"/>`;
  (a.inf||[]).forEach(f=>{
    const h=f.half, or=f.o==='H', A=or?[f.x-h,f.y]:[f.x,f.y-h], B=or?[f.x+h,f.y]:[f.x,f.y+h], g=T/2*u;
    out+=`<path class="c" d="M${n(A[0])} ${n(A[1])}L${n(B[0])} ${n(B[1])}" stroke-width="${p(T+2.8)}"/>`;
    // spalle dell'apertura
    out+=`<path class="l" d="${[A,B].map(z=>or?`M${n(z[0])} ${n(z[1]-g)}V${n(z[1]+g)}`:`M${n(z[0]-g)} ${n(z[1])}H${n(z[0]+g)}`).join('')}" stroke-width="${p(1)}"/>`;
    if(f.tipo==='porta'||f.tipo==='portafinestra'){
      const z=anta(f.o, {x:A[0],y:A[1]}, {x:B[0],y:B[1]}, f.v);
      out+=`<path class="l" d="M${n(z.e.x)} ${n(z.e.y)}L${n(z.l.x)} ${n(z.l.y)}" stroke-width="${p(1.3)}"/><path class="l" d="M${n(z.c.x)} ${n(z.c.y)}A${n(z.r)} ${n(z.r)} 0 0 ${z.orario?1:0} ${n(z.l.x)} ${n(z.l.y)}" stroke-width="${p(.7)}"/>`;
    }
    if(f.tipo==='finestra'||f.tipo==='portafinestra') out+=`<path class="l" d="${(or?[-g,0,g].map(e=>`M${n(A[0])} ${n(A[1]+e)}H${n(B[0])}`):[-g,0,g].map(e=>`M${n(A[0]+e)} ${n(A[1])}V${n(B[1])}`)).join('')}" stroke-width="${p(.9)}"/>`;
  });
  return out+testi.join('')+'</svg>';
}

/* ══════════ PIANTA 2D (anteprima salvata da pianta.js) ══════════
   fase 'pdf' = disegno per la carta; le altre ('misure', 'lavori', 'costi') sono la pianta azzurra */
function svgPianta(d, fase){
  const a=d && d.pianta && d.pianta.anteprima;
  if(!a || !a.muri || !a.muri.length) return '';
  if(fase!=='pdf') return svgQuadro(d, fase);
  const [x0,y0,x1,y1]=a.box, S=Math.max(x1-x0,y1-y0,a.cell*6), pad=S*.04+a.cell;
  const vbA=[x0-pad,y0-pad,(x1-x0)+2*pad,(y1-y0)+2*pad].map(v=>+v.toFixed(1)), vb=vbA.join(' ');
  // misura in pixel esplicita: senza, chi trasforma la pagina in PDF (html2canvas)
  // può prendere la pianta a dimensione "naturale" e mostrarne solo un angolo
  const kp=Math.min(440/vbA[2], 230/vbA[3]), pxW=Math.round(vbA[2]*kp), pxH=Math.round(vbA[3]*kp);
  const sw=S/170, fs0=S/24;
  const locs=new Map((d.locali||[]).map(l=>[l.id,l]));
  let out=`<svg viewBox="${vb}" width="${pxW}" height="${pxH}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Pianta dei locali" style="display:block;max-width:100%;height:auto">`;
  (a.stanze||[]).forEach(st=>{
    const l=locs.get(st.locId);
    const s=l?locSup(l):null;
    const riga2= s ? `${prF1(s.pavimento)} m²` : '';
    out+='<g>'+(st.rect||[]).map(r=>`<rect x="${r[0]}" y="${r[1]}" width="${r[2]}" height="${r[3]}" fill="#EEF3FB"/>`).join('');
    const nome=l ? (l.nome||'?') : '?';
    const fs=Math.min(fs0, st.w/Math.max(4,nome.length*.62+1), st.h/3.2);
    if(fs>S/90){
      out+=`<text x="${st.lx}" y="${st.ly-(riga2?fs*.35:0)}" font-size="${fs.toFixed(1)}" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="${l&&l.nome?'#111827':'#2563EB'}" font-family="-apple-system,Arial,sans-serif">${esc(nome)}</text>`;
      if(riga2) out+=`<text x="${st.lx}" y="${st.ly+fs*.85}" font-size="${(fs*.78).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="#6B7280" font-family="-apple-system,Arial,sans-serif">${esc(riga2)}</text>`;
    }
    out+='</g>';
  });
  out+=`<path d="${a.muri.map(m=>`M${m[0]} ${m[1]}L${m[2]} ${m[3]}`).join('')}" stroke="#111827" stroke-width="${(sw*2.2).toFixed(2)}" stroke-linecap="round" fill="none"/>`;
  (a.quote||[]).forEach(q=>{
    const fq=(fs0*.8).toFixed(1), off=sw*3, col=q.d?'#6B7280':'#2563EB', peso=q.d?'500':'700';
    out+= q.o==='H' ? `<text x="${q.x}" y="${q.y-off}" font-size="${fq}" font-weight="${peso}" text-anchor="middle" fill="${col}" stroke="#fff" stroke-width="${(sw*1.4).toFixed(2)}" paint-order="stroke" font-family="-apple-system,Arial,sans-serif">${esc(q.txt)}</text>`
                    : `<text x="${q.x-off}" y="${q.y}" font-size="${fq}" font-weight="${peso}" text-anchor="middle" fill="${col}" stroke="#fff" stroke-width="${(sw*1.4).toFixed(2)}" paint-order="stroke" font-family="-apple-system,Arial,sans-serif" transform="rotate(-90 ${q.x-off} ${q.y})">${esc(q.txt)}</text>`;
  });
  (a.inf||[]).forEach(f=>{
    const h=f.half, hor=f.o==='H';
    const A= hor?[f.x-h,f.y]:[f.x,f.y-h], B= hor?[f.x+h,f.y]:[f.x,f.y+h];
    out+=`<line x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}" stroke="#fff" stroke-width="${(sw*3).toFixed(2)}"/>`;
    if(f.tipo==='porta'||f.tipo==='portafinestra'){
      const c=f.tipo==='porta'?'#111827':'#2563EB', g=anta(f.o, {x:A[0],y:A[1]}, {x:B[0],y:B[1]}, f.v);
      out+=`<path d="M${g.e.x} ${g.e.y}L${g.l.x} ${g.l.y}M${g.c.x} ${g.c.y}A${g.r} ${g.r} 0 0 ${g.orario?1:0} ${g.l.x} ${g.l.y}" stroke="${c}" stroke-width="${(sw*.8).toFixed(2)}" fill="none"/>`;
    }
    if(f.tipo!=='porta'){
      const o=sw*1.1, c=f.tipo==='vano'?'#6B7280':'#2563EB';
      out+= hor ? `<path d="M${A[0]} ${A[1]-o}L${B[0]} ${B[1]-o}M${A[0]} ${A[1]+o}L${B[0]} ${B[1]+o}" stroke="${c}" stroke-width="${(sw*.8).toFixed(2)}"/>`
                : `<path d="M${A[0]-o} ${A[1]}L${B[0]-o} ${B[1]}M${A[0]+o} ${A[1]}L${B[0]+o} ${B[1]}" stroke="${c}" stroke-width="${(sw*.8).toFixed(2)}"/>`;
    }
  });
  return out+'</svg>';
}
const haPianta=d=>!!(d && d.pianta && d.pianta.anteprima && d.pianta.anteprima.muri && d.pianta.anteprima.muri.length);

/* ══════════ PDF ══════════ */
// Quantità, misure di una stanza e contatti: scritti allo stesso modo nel PDF e nella pagina del cliente.
const qtaPdf=x=>x.u==='a corpo' ? 'a corpo' : `${x.u==='pz'&&Number.isInteger(x.q)?x.q:prF2(x.q)} ${x.u}`;
function supPdf(l){ const s=locSup(l); return s ? `${prF2(l.L)} × ${prF2(l.W)} m, h ${prF2(l.H>0?l.H:H_BASE)} · pavimento ${prF1(s.pavimento)} m², pareti ${prF1(s.pareti)} m²` : ''; }
const scontoPdf=d=>prF2(d.sconto).replace(/,00$/,'')+'%';
function buildPdfPrev(d){
  d=normalizzaDoc(JSON.parse(JSON.stringify(d)));
  const T=docTotali(d), c=d.cliente;
  const th='background:#111827;color:#fff;text-align:left;font-size:10.5px;padding:5px 7px';
  const td='padding:4px 7px;border-bottom:1px solid #E5E7EB;vertical-align:middle';
  const r='text-align:right;white-space:nowrap';
  const blocchi=d.locali.map(l=>{
    const rr=locRighe(l,d.prezzi);
    if(!rr.length && !String(l.note||'').trim()) return '';
    const s=supPdf(l);
    const testa=`<tr class="no-break" style="background:#F3F4F6"><td colspan="4" style="${td};background:#F3F4F6;font-weight:700">${esc(l.nome||'Locale')}`+
      (s?` <span style="font-weight:400;color:#6B7280">· ${s}</span>`:'')+
      `</td><td style="${td};background:#F3F4F6;${r};font-weight:700">${prEur(locTot(l,d.prezzi))}</td></tr>`;
    const righe=rr.map(x=>`<tr>`+
      `<td style="${td}"><div style="display:flex;gap:8px;align-items:center">${x.inf?`<span style="flex:0 0 50px;width:50px;display:inline-block">${disegnoInfisso(x.inf,90,90).replace('<svg ','<svg style="display:block;width:100%;height:auto" ')}</span>`:''}`+
        `<span>${esc(x.nome)}${x.nota?`<br><span style="color:#6B7280;font-size:10.5px">${esc(x.nota)}</span>`:''}</span></div></td>`+
      `<td style="${td};${r}">${esc(qtaPdf(x))}</td>`+
      `<td style="${td};${r}">${prEur(x.p)}</td><td style="${td}"></td>`+
      `<td style="${td};${r}">${prEur(x.tot)}</td></tr>`).join('');
    const note=String(l.note||'').trim() ? `<tr><td colspan="5" style="${td};color:#374151;font-style:italic">Note: ${esc(l.note)}</td></tr>` : '';
    return `<tbody class="no-break">${testa}${righe}${note}</tbody>`;   // un locale non si spezza tra due pagine
  }).filter(Boolean);
  const rc=cantiereRighe(d);
  if(rc.length) blocchi.push(`<tbody class="no-break"><tr style="background:#F3F4F6"><td colspan="4" style="${td};background:#F3F4F6;font-weight:700">Per tutto il cantiere</td><td style="${td};background:#F3F4F6;${r};font-weight:700">${prEur(cantiereTot(d))}</td></tr>`+
      rc.map(x=>`<tr><td style="${td}">${esc(x.nome)}</td><td style="${td};${r}">${esc(qtaPdf(x))}</td><td style="${td};${r}">${prEur(x.p)}</td><td style="${td}"></td><td style="${td};${r}">${prEur(x.tot)}</td></tr>`).join('')+'</tbody>');
  const chiusura=`<div class="no-break firme" style="padding-top:12px">
  <div style="margin:0 0 0 auto;width:min(270px,100%);font-size:12.5px;font-variant-numeric:tabular-nums">
    <div style="display:flex;justify-content:space-between;padding:3px 0"><span>Subtotale</span><span>${prEur(T.sub)}</span></div>
    ${T.sc>0?`<div style="display:flex;justify-content:space-between;padding:3px 0"><span>Sconto ${scontoPdf(d)}</span><span>− ${prEur(T.sc)}</span></div>
    <div style="display:flex;justify-content:space-between;padding:3px 0"><span>Imponibile</span><span>${prEur(T.imp)}</span></div>`:''}
    <div style="display:flex;justify-content:space-between;padding:3px 0"><span>IVA ${d.iva}%</span><span>${prEur(T.iva)}</span></div>
    <div style="display:flex;justify-content:space-between;padding:7px 0 0;margin-top:4px;border-top:2px solid #111827;font-size:16px;font-weight:800"><span>Totale</span><span>${prEur(T.tot)}</span></div>
  </div>
  ${d.pagamento.trim()?`<div style="margin-top:14px;font-size:12px"><b>Pagamento:</b> ${esc(testoPagamento(d))}</div>`:''}
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 28px;margin-top:${d.firma?10:34}px">
    ${d.firma?`<div>${Firma.svgPdf(d.firma)}</div><div></div>`:''}
    <div style="border-top:1px solid #111827;padding-top:4px;text-align:center;color:#6B7280;font-size:10.5px">Firma cliente per accettazione${d.firma?`<br>${esc(d.firma.nome||c.nome)}, ${Firma.quando(d.firma)}${d.firma.via?', dal suo telefono':''}`:''}</div>
    <div style="border-top:1px solid #111827;padding-top:4px;text-align:center;color:#6B7280;font-size:10.5px">Firma impresa</div>
  </div>
  </div>`;
  // totale e firme non restano mai soli in fondo: vanno a pagina nuova insieme all'ultima stanza (se non è lunghissima)
  const n=blocchi.length-1, insieme= n>0 && blocchi[n].split('<tr').length<=18;
  if(insieme) blocchi[n]=blocchi[n].slice(0,-8)+`<tr><td colspan="5" style="padding:0">${chiusura}</td></tr></tbody>`;
  const indir=[c.indirizzo, c.tel, c.email].filter(Boolean).map(esc).join(' · ');
  return `
  <div style="display:flex;justify-content:space-between;gap:16px;padding-bottom:10px;border-bottom:2px solid #111827">
    ${intestazionePDF()}
    <div style="text-align:right;font-size:11px;color:#6B7280;white-space:nowrap">
      <div style="font-size:14px;font-weight:800;color:#111827">${esc(numDoc(d.numero))}</div>
      <div>${esc(d.data||'')}</div><div>Valido ${d.validita} giorni</div>
    </div>
  </div>
  <div style="background:#F3F4F6;border-radius:8px;padding:8px 12px;margin:12px 0">
    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#6B7280">Cliente</div>
    <div style="font-size:15px;font-weight:700">${esc(c.nome||'')}</div>
    ${indir?`<div style="font-size:11.5px;color:#374151">${indir}</div>`:''}
  </div>
  ${haPianta(d)?`<div class="no-break"><div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#6B7280;margin:12px 0 6px">Pianta dei locali${d.pianta.inScala?'':' (schizzo non in scala)'}</div>
  <div style="text-align:center"><div style="display:inline-block;border:1px solid #E5E7EB;border-radius:6px;padding:8px;max-width:100%">${svgPianta(d,'pdf')}</div></div></div>`:''}
  <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#6B7280;margin:12px 0 6px">Dettaglio lavori per locale</div>
  <table style="width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums">
    <thead><tr style="background:#111827"><th style="${th}">Lavorazione</th><th style="${th};${r}">Quantità</th><th style="${th};${r}">Prezzo</th><th style="${th};width:4px"></th><th style="${th};${r}">Importo</th></tr></thead>
    ${blocchi.join('') || `<tbody><tr><td colspan="5" style="${td}">Nessuna lavorazione inserita.</td></tr></tbody>`}
  </table>
  ${insieme?'':chiusura}${Foto.pdf(d)}`;
}

/* ══════════ PAGINA DEL CLIENTE ══════════
   Quello che parte col link (invio.js) e che cliente.js mostra: le stesse cose del PDF,
   con i testi già pronti e i disegni come immagini. Le foto non ci sono: restano su questo telefono. */
function bustaPrev(d){
  d=normalizzaDoc(JSON.parse(JSON.stringify(d)));
  const T=docTotali(d), c=d.cliente, i=impresa||{}, x=v=>String(v||'').trim(), rate=ratePagamento(d);
  const riga=r=>Object.assign({n:r.nome, q:qtaPdf(r), t:soldi(r.tot)}, r.u==='a corpo'?{}:{p:soldi(r.p)}, r.nota?{o:r.nota}:{}, r.inf?{d:disegnoInfisso(r.inf,90,90)}:{});
  const stanze=d.locali.map(l=>({n:l.nome||'Locale', s:supPdf(l), t:soldi(locTot(l,d.prezzi)), r:locRighe(l,d.prezzi).map(riga), o:x(l.note)})).filter(l=>l.r.length||l.o);
  const rc=cantiereRighe(d); if(rc.length) stanze.push({n:'Per tutto il cantiere', s:'', t:soldi(cantiereTot(d)), r:rc.map(riga), o:''});
  return {v:1, num:numDoc(d.numero), data:x(d.data), vale:d.validita, tot:Math.round(T.tot*100)/100,
    imp:{nome:x(i.nome), piva:x(i.piva), ind:x(i.indirizzo), tel:x(i.tel), mail:x(i.email), sito:x(i.sito)},
    cli:{nome:x(c.nome), ind:x(c.indirizzo)},
    pianta: haPianta(d) ? piantaCliente(d) : '', scala: haPianta(d) && !!d.pianta.inScala, stanze,
    conto:[['Subtotale',soldi(T.sub)]].concat(T.sc>0?[[`Sconto ${scontoPdf(d)}`,'− '+soldi(T.sc)],['Imponibile',soldi(T.imp)]]:[], [[`IVA ${d.iva}%`,soldi(T.iva)]]),
    totale:[d.iva?`Totale con IVA ${d.iva}%`:'Totale', soldi(T.tot)],
    rate: rate ? rate.map(r=>[r.cosa, r.pc+'%', soldi(r.imp)]) : null, pag: rate ? '' : x(testoPagamento(d))};
}
// La pianta azzurra da sola, senza i colori della pagina intorno (nella pagina del cliente è un'immagine).
function piantaCliente(d){
  const [x0,y0,x1,y1]=d.pianta.anteprima.box, W=334, H=Math.max(150, Math.min(380, W*(y1-y0)/Math.max(x1-x0,1)+14));
  return svgQuadro(d,'misure',W,H,null,true).replace('<defs>','<style>.l{stroke:#fff;fill:none}.c{stroke:#12469B;fill:none}.t{fill:none}.v{fill:#fff;fill-opacity:.08}text:not([text-anchor]){text-anchor:middle}text{fill:#fff;font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif}.n1{font-weight:600}.n2{fill:#D4E3FC}</style><defs>');
}

/* ══════════ EDITOR ══════════
   passo 1 = Misure (la pianta, o l'elenco delle stanze) · 2 = Lavori · 3 = Costi
   wzSel = stanza scelta ai passi 2 e 3 (null = tutta la casa)
   wzAperta = riga col righello del prezzo aperto: "c:tp" casa, "q:tp" stanza, "i:el" impianto, "l:tp" listino */
let doc=null, wzStep=0, wzSel=null, wzAperta=null, _wzSaveT=null, _wzToastT=null;
let _wzFoglio=null, _wzMis=null, _wzDopo=null;   // foglio aperto dal basso; stanza di cui si scrivono le misure; cosa fare quando c'è il nome del cliente
const passiLbl=()=>['Misure','Lavori','Costi'];

function wzEl(id){ return document.getElementById(id); }
function wzToast(msg){
  const t=wzEl('wzToast'); if(!t) return;
  t.textContent=msg; t.style.display='block';
  clearTimeout(_wzToastT); _wzToastT=setTimeout(()=>{ t.style.display='none'; }, msg.length>80?6000:3000);
}
function wzNuovo(){ doc=nuovoDoc(); wzStep=0; wzSel=null; wzAperta=null; wzChiudiScheda(true); wzRender(); }
function wzApri(id){
  const p=preventivi.find(x=>String(x.id)===String(id)); if(!p) return false;
  if(p.v!==2){ alert('Questo preventivo è della vecchia versione dell\'app e non si può più aprire. Puoi eliminarlo.'); return false; }
  doc=normalizzaDoc(JSON.parse(JSON.stringify(p)));
  const conLavori=doc.locali.some(l=>locRighe(l,doc.prezzi).length) || cantiereRighe(doc).length;
  wzSel=null; wzAperta=null; wzStep= !doc.locali.length ? 1 : (conLavori ? 3 : 2);
  if(!doc.via) doc.via= haPianta(doc) ? 'disegno' : 'manuale';
  wzRender();
  return true;
}
// Salvataggio: basta il nome del cliente. Un nuovo documento conta per il piano gratuito.
function wzSalvaOra(){
  clearTimeout(_wzSaveT);
  if(!doc || !(String(doc.cliente.nome||'').trim() || doc.locali.length || doc.cantiere.length)) return false;
  doc.mod=Date.now(); doc.totale=docTotali(doc).tot;
  const copia=JSON.parse(JSON.stringify(doc));
  const i=preventivi.findIndex(p=>String(p.id)===String(doc.id)), prima=preventivi[i];
  if(prima && prima.firma && prima.firma.via && !doc.firma && doc.link && doc.link.il){ copia.firma=doc.firma=prima.firma; copia.stato=doc.stato=prima.stato; }   // la firma è arrivata mentre era aperto
  if(i<0){
    if(!Abbo.puoCreare()){ Abbo.paywallSoft(); return false; }
    preventivi.push(copia); Abbo.registraCreazione();
  } else preventivi[i]=copia;
  Store.savePreventivi(preventivi);
  return true;
}
function wzSalva(){ clearTimeout(_wzSaveT); _wzSaveT=setTimeout(wzSalvaOra, 700); }
// I prezzi del preventivo restano nel preventivo: nel listino ci vanno solo se lo si chiede.
const wzDiversiDalListino=()=>{ const p=prezziListino(); return tuttiLav(doc.prezzi).some(x=>prNum(doc.prezzi[x.id])!==prNum(p[x.id]) || (eMio(x.id) && !mieiLav(p).some(y=>y.id===x.id))); };
function wzNelListino(){
  const l=Store.loadListino(), miei=mieiPuliti(mieiLav(doc.prezzi)), ids=new Set(miei.map(x=>x.id));
  tuttiLav(doc.prezzi).forEach(x=>{ l[x.id]=prNum(doc.prezzi[x.id]); });
  if(miei.length) l.miei=mieiPuliti(l.miei).filter(x=>!ids.has(x.id)).concat(miei);
  Store.saveListino(l);
}

/* ── il righello dei prezzi: si trascina la scala sotto l'ago rosso ──
   px = pixel per tacca, u = quanto vale una tacca, passo = a quanto si ferma */
const SCALE={prezzo:{px:15,u:1,passo:.5,max:150}, corpo:{px:13,u:50,passo:50,max:6000}, sconto:{px:17,u:1,passo:1,max:30}};
const righAgo=(el,w)=>el.dataset.righ==='sconto' ? Math.min(62, w/3) : w/2;
function righDisegna(el, v){
  const s=SCALE[el.dataset.righ], w=el.clientWidth||300, c=righAgo(el,w), t=v/s.u;
  const da=Math.max(0, Math.floor(t-c/s.px)-1), a=Math.min(Math.max(s.max, v*1.25)/s.u, Math.ceil(t+(w-c)/s.px)+1);
  let fini='', grosse='', numeri='';
  for(let i=da;i<=a;i++){
    const x=+(c+(i-t)*s.px).toFixed(1);
    if(i%5) fini+=`M${x} 13V30`;
    else { grosse+=`M${x} 6V30`; if(Math.abs(x-c)>13) numeri+=`<span style="left:${x}px">${(i*s.u).toLocaleString('it-IT',{useGrouping:'always'})}</span>`; }
  }
  el.innerHTML=`<svg width="${w}" height="56" viewBox="0 0 ${w} 56" fill="none"><path d="${fini}" stroke="#93A0B4" stroke-width="1.3"/><path d="${grosse}" stroke="#0C1222" stroke-width="1.9"/><path d="M${c} 2V36" stroke="#E5352B" stroke-width="3.5" stroke-linecap="round"/><path d="M${c-6} 50l6-8 6 8z" fill="#E5352B"/></svg>${numeri}`;
}
let _righ=null;
const righCampo=el=>el.closest('[data-rbox]').querySelector('[data-rv]');
// nello sconto il numero sta attaccato al %: la casella è larga quanto le cifre
const righLargo=inp=>{ if(inp.dataset.doc==='sconto') inp.style.width=`${((inp.value||'0').replace(',','').length*.56+(inp.value.includes(',')?.3:0)+.12).toFixed(2)}em`; };
function righTutti(radice){ if(radice && radice.querySelectorAll) radice.querySelectorAll('.righ').forEach(el=>{ const i=righCampo(el); righLargo(i); righDisegna(el, prNum(i.value)); }); }
// il numero scritto a mano muove la scala
function righDaCampo(inp){
  if(!inp.closest) return; righLargo(inp); if(_righ) return;
  const b=inp.closest('[data-rbox]'), el=b && b.querySelector('.righ'); if(el) righDisegna(el, prNum(inp.value));
}
function righMetti(r, v){
  const s=SCALE[r.el.dataset.righ], max=Math.max(s.max, r.v0*1.25);
  v=Math.max(0, Math.min(max, v)); righDisegna(r.el, v);
  const f=Math.round(v/s.passo)*s.passo;
  if(f!==r.v){ r.v=f; r.inp.value= f>0 ? prIn(f) : ''; r.inp.dispatchEvent(new Event('input',{bubbles:true})); }
}
function righEventi(radice){
  if(!radice || !radice.addEventListener) return;
  radice.addEventListener('pointerdown', e=>{
    const el=e.target.closest && e.target.closest('.righ'); if(!el || _righ) return;
    const inp=righCampo(el); _righ={el, inp, id:e.pointerId, x0:e.clientX, v0:prNum(inp.value), v:prNum(inp.value), mosso:false};
    if(document.activeElement===inp) inp.blur();
    try{ el.setPointerCapture(e.pointerId); }catch(x){}
  });
  radice.addEventListener('pointermove', e=>{
    const r=_righ; if(!r || e.pointerId!==r.id) return;
    const dx=r.x0-e.clientX; if(!r.mosso && Math.abs(dx)<4) return;
    r.mosso=true; const s=SCALE[r.el.dataset.righ]; righMetti(r, r.v0+dx/s.px*s.u);
  });
  const su=e=>{
    const r=_righ; if(!r || e.pointerId!==r.id) return;
    // un tocco secco porta l'ago su quel punto
    if(!r.mosso && e.type==='pointerup'){ const b=r.el.getBoundingClientRect(), s=SCALE[r.el.dataset.righ]; righMetti(r, r.v0+(e.clientX-b.left-righAgo(r.el,b.width))/s.px*s.u); }
    _righ=null; righDisegna(r.el, r.v);
  };
  radice.addEventListener('pointerup', su); radice.addEventListener('pointercancel', su);
}

/* ── righe con la spunta, il prezzo e (se aperta) il righello ── */
const euBreve=v=>Number.isInteger(v) ? v.toLocaleString('it-IT',{useGrouping:'always'}) : prF2(v);
const stanze=n=>n===1?'1 stanza':n+' stanze';
const attr=o=>Object.keys(o).map(k=>`data-${k}="${esc(o[k])}"`).join(' ');
const rigaTesta=o=>(o.senzaSpunta
  ? `<button type="button" class="lv-c" data-apri="${o.k}" tabindex="-1"><span class="lv-t"><b>${esc(o.nome)}</b><span>${o.sotto}</span></span></button>`
  : `<button type="button" class="lv-c" data-acc="${o.k}" aria-pressed="${o.stato==='on'?'true':(o.stato==='meta'?'mixed':'false')}"><span class="lv-q">${ico('check','i-si')}${ico('meno','i-meta')}</span><span class="lv-t"><b>${esc(o.nome)}</b><span${o.warn?' class="warn"':''}>${o.sotto}</span></span></button>`)+
  `<button type="button" class="lv-v" data-apri="${o.k}" aria-expanded="${wzAperta===o.k}" aria-label="Cambia il prezzo: ${esc(o.nome)}">${o.val?`<b>${o.val}</b>`:''}<span>${o.prezzo}</span></button>`;
function rigaLav(o){
  const ap=wzAperta===o.k;
  return `<div class="lv${o.stato?' '+o.stato:''}${ap?' aperta':''}" data-lv="${o.k}"><div class="lv-r">${rigaTesta(o)}</div>${ap?`
    <div class="lv-a" data-rbox><div class="lv-n"><input data-rv ${attr(o.campo)} inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${o.v>0?prIn(o.v):''}" placeholder="0" aria-label="Prezzo: ${esc(o.nome)}"><span>${o.unita}</span></div>
      <div class="righ" data-righ="${o.tipo}"></div>${o.dopo?`<div class="lv-e">${o.dopo}</div>`:''}</div>`:''}</div>`;
}
// Un lavoro in tutta la casa: quantità, importo, in quante stanze.
function lavCasa(x){
  const con=doc.locali.filter(l=>l.lav[x.id]); let q=0, tot=0;
  (con.length?con:doc.locali).forEach(l=>{ const s=locSup(l), si=l.lav[x.id]; if(!s){ if(si) tot+=prNum(l.corpo[x.id]); return; } const n=qLav(l,x,s); q+=n; if(si) tot+=n*prezzoLav(l,x.id,doc.prezzi); });
  return {con, q, tot, manca:con.filter(l=>!locMisurato(l) && !prNum(l.corpo[x.id])), suoi:con.filter(l=>locMisurato(l) && haPrezzoSuo(l,x.id)).length};
}
// Con una stanza sola e senza misure "tutta la casa" è quella stanza: l'importo si scrive subito qui.
const unaSola=()=>doc.locali.length===1 && !locMisurato(doc.locali[0]) ? doc.locali[0] : null;
// Un lavoro scritto a mano si può rinominare, contare in un altro modo o togliere.
const mioDopo=x=>!eMio(x.id) ? '' : `<input class="wz-input" data-mio="${x.id}" value="${esc(x.nome)}" maxlength="90" autocomplete="off" enterkeyhint="done" aria-label="Nome del lavoro">
  <div class="sc-su"><label><span>Si conta a</span><select class="wz-input" data-mio-su="${x.id}">${CONTA_APP.map(k=>`<option value="${k}"${k===x.su?' selected':''}>${SU_LBL[k]}</option>`).join('')}</select></label></div>
  <button type="button" class="wz-link-in togli" data-a="del-mio" data-id="${x.id}">Togli questo lavoro</button>`;
function rigaCasa(x){
  const u=unaSola(); if(u) return Object.assign(rigaQui(u,x), {k:'c:'+x.id});
  const c=lavCasa(x), n=doc.locali.length, p=prNum(doc.prezzi[x.id]), stato= c.con.length ? (c.con.length===n?'on':'meta') : '';
  const sotto=[c.q>0?`${prF2(c.q)} ${umLav(x)}`:'a corpo, stanza per stanza', stato==='meta'?`in ${stanze(c.con.length)}`:'', c.suoi?`${stanze(c.suoi)} col suo prezzo`:''].filter(Boolean).join(', ');
  return {k:'c:'+x.id, nome:x.nome, stato, sotto:c.manca.length?`manca l’importo: ${esc(c.manca.map(l=>l.nome||'senza nome').join(', '))}`:sotto, warn:c.manca.length>0,
    val:stato?soldi(c.tot):'', prezzo:`${euBreve(p)} €/${umLav(x)}`, v:p, tipo:'prezzo', unita:euLav(x), campo:{prezzo:x.id}, dopo:mioDopo(x)};
}
function rigaQui(l,x){
  const s=locSup(l), on=!!l.lav[x.id], com=!!doc.tutti.lav[x.id];
  if(!s){
    const p=prNum(l.corpo[x.id]);
    return {k:'q:'+x.id, nome:x.nome, stato:on?'on':'', sotto:on&&!p?'scrivi l’importo':'a corpo', warn:on&&!p, val:on&&p?soldi(p):'', prezzo:p?(on?'a corpo':soldi(p)):'importo', v:p, tipo:'corpo', unita:'€ a corpo', campo:{corpo:x.id}, dopo:mioDopo(x)};
  }
  const q=qLav(l,x,s), p=prezzoLav(l,x.id,doc.prezzi), suo=haPrezzoSuo(l,x.id);
  return {k:'q:'+x.id, nome:x.nome, stato:on?'on':'', sotto:[`${prF2(q)} ${umLav(x)}`, x.id==='tp'&&l.lav.rv?'tolto il rivestimento':'', com&&!on?'qui no':''].filter(Boolean).join(', '),
    val:on?soldi(q*p):'', prezzo:`${euBreve(p)} €/${umLav(x)}${suo?' solo qui':''}`, v:p, tipo:'prezzo', unita:euLav(x), campo:{qui:x.id},
    dopo: (suo ? `<button type="button" class="wz-link-in" data-a="prezzo-casa" data-id="${x.id}">Rimetti ${euBreve(prNum(doc.prezzi[x.id]))} €, come nel resto della casa</button>` : '')+mioDopo(x)};
}
function rigaImp(l,k){
  const x=l.imp[k.id], p=prNum(x.p);
  return {k:'i:'+k.id, nome:k.nome, stato:x.on?'on':'', sotto:x.on&&!p?'scrivi l’importo':esc(x.nota||'a corpo'), warn:x.on&&!p, val:x.on&&p?soldi(p):'', prezzo:x.on&&p?'a corpo':'importo', v:p, tipo:'corpo', unita:'€ a corpo', campo:{'imp-p':k.id},
    dopo:`<input class="wz-input" data-imp-n="${k.id}" value="${esc(x.nota)}" placeholder="${k.es}" aria-label="Dettagli ${k.nome}">`};
}
const lavoriCasa=()=>tuttiLav(doc.prezzi).filter(x=>!x.solo || doc.locali.some(l=>l.lav[x.id]));
function wzRighe(){ const l=wzLoc(); return l ? tuttiLav(doc.prezzi).map(x=>rigaQui(l,x)).concat(righeMano(l.man,'man'), IMPIANTI.map(k=>rigaImp(l,k))) : lavoriCasa().map(rigaCasa).concat(righeMano(doc.cantiere,'gen')); }

/* ── la pagina: testa azzurra, pianta coi dati di fianco, foglio bianco, barra ── */
function wzRender(){
  const root=wzEl('wz'); if(!root) return;
  if(!doc) doc=nuovoDoc();
  if(!wzStep){ root.className=''; root.innerHTML=''; return; }
  if(wzSel!==null && !wzLoc()) wzSel=null;
  const vista=wzStep+'|'+wzSel, prima=root.querySelector('.q-foglio'), y= prima && root.dataset.vista===vista ? prima.scrollTop : 0;
  root.dataset.vista=vista; root.className='quadro q';
  root.innerHTML=wzTesta()+wzAlto()+`<div class="q-foglio" data-lista>${wzSchermata()}</div>`+wzBarra(wzStep);
  const f=root.querySelector('.q-foglio'); if(f && y) f.scrollTop=y;
  wzPianta(); righTutti(root);
  const l=wzLoc(); if(l && wzStep===2 && (l.foto||[]).length) Foto.riempi(wzEl('wzFoto'));
}
const nomeDoc=()=>String(doc.cliente.nome||'').trim();
function wzTesta(){
  const sotto= wzStep===1 ? 'le stanze e le loro misure' : wzStep===2 ? (doc.locali.length?'tocca una stanza':'lavori e prezzi')
    : (wzConPianta() ? '<span class="di-solito">più chiara, più cara</span><span class="col-sole">più scura, più cara</span>' : 'il conto');
  const sole=document.body.classList.contains('sole');
  return `<header class="q-testa"><button type="button" class="q-ib" data-a="chiudi" aria-label="Torna ai preventivi">${ico('back')}</button>
    <button type="button" class="q-tit" data-a="cliente" aria-label="Dati del cliente"><b>${esc(nomeDoc()||'Chi è il cliente?')}</b><span>${sotto}</span></button>
    <button type="button" class="q-ib" data-sole aria-pressed="${sole}" aria-label="Più chiaro per il sole">${ico('sole')}</button></header>`;
}
const wzBarra=ora=>`<div class="q-barra"><div class="q-seg" role="group" aria-label="Cosa guardi">${passiLbl().map((p,i)=>`<button type="button" data-step="${i+1}"${i+1===ora?' class="ora" aria-current="true"':''}>${p}</button>`).join('')}</div><button type="button" class="q-vai" data-a="avanti">${ora<3?'Avanti':'Fai firmare'}</button></div>`;
const wzConPianta=()=>doc.via==='disegno' && haPianta(doc);
function wzAlto(){
  const n=doc.locali.length;
  if(wzStep===1){
    const mis=doc.locali.filter(locMisurato), mq=mis.reduce((a,l)=>a+locSup(l).pavimento,0);
    return `<div class="q-alto uno"><div class="pz-mq${mq?' pieno':''}" id="qMq">${wzMqCasa()}</div>
      <button type="button" class="q-pill" data-a="${doc.via==='disegno'?'disegna':'aggiungi-pianta'}">${doc.via==='disegno'?'Apri il disegno':'Disegna la pianta'}</button></div>`;
  }
  const b=wzConPianta() ? doc.pianta.anteprima.box : null, largo= b && (b[2]-b[0])>(b[3]-b[1])*1.25;
  const elenco=`<div class="q-stanze">${doc.locali.map(l=>{ const t=locTot(l,doc.prezzi); return `<button type="button" data-room="${l.id}" aria-pressed="${wzSel===l.id}"${wzSel===l.id?' class="sel"':''}><span>${esc(l.nome||'Senza nome')}</span><i>${t?euBreve(Math.round(t)):'—'}</i></button>`; }).join('')||'<button type="button" data-step="1"><span>Aggiungi le stanze</span></button>'}</div>`;
  return `<div class="q-alto${largo?' largo':''}"><div class="q-pianta" id="qPianta">${b?'':elenco}</div><div class="q-lato" id="qLato">${wzLato()}</div></div>`;
}
function wzMqCasa(){
  const n=doc.locali.length, mis=doc.locali.filter(locMisurato), mq=mis.reduce((a,l)=>a+locSup(l).pavimento,0);
  return mq ? `<b>${prF2(mq)}<i>m²</i></b><span>in ${stanze(mis.length)}${mis.length<n?`, ${n-mis.length} senza misure`:''}</span>` : `<b>${n?stanze(n):'Nessuna stanza'}</b><span>${n?'senza misure':'aggiungile qui sotto'}</span>`;
}
// la pianta si disegna quando si sa quanto spazio ha
function wzPianta(){
  const el=wzEl('qPianta'); if(!el || !doc || wzStep<2 || !wzConPianta()) return;
  el.innerHTML=svgQuadro(doc, wzStep===2?'lavori':'costi', el.clientWidth, el.clientHeight, wzSel);
}
// La colonna di fianco alla pianta: di cosa si parla e quanto costa.
function wzLato(){
  const l=wzLoc(), T=docTotali(doc), n=doc.locali.length, mq=doc.locali.filter(locMisurato).reduce((a,x)=>a+locSup(x).pavimento,0);
  const num=v=>{ const t=prF2(v); return `<div class="q-num${t.length>9?' lungo2':(t.length>8?' lungo':'')}">${t}<i>€</i></div>`; };
  if(l) return `<div class="q-l1"><h2>${esc(l.nome||'Senza nome')}</h2><p class="q-det">${locMisurato(l)?`${prF2(l.L)} × ${prF2(l.W)} m`:'senza misure'}</p></div>
    <div class="q-l2">${num(locTot(l,doc.prezzi))}<p class="q-det">senza IVA</p></div><div class="q-l3"><button type="button" class="q-pill" data-tutta>Tutta la casa</button></div>`;
  if(wzStep===2) return `<div class="q-l1"><h2>Tutta la casa</h2><p class="q-det">${n?(mq?`${prF2(mq)} m² in ${stanze(n)}`:`${stanze(n)}, senza misure`):'nessuna stanza'}</p></div>
    <div class="q-l2">${num(T.sub)}<p class="q-det">senza IVA</p></div>${n?'<div class="q-l3"><p class="q-det q-aiuto">Tocca una stanza per i suoi lavori.</p></div>':''}`;
  return `<div class="q-l1"><h2>Totale</h2><p class="q-det">${doc.iva?`IVA ${doc.iva}% compresa`:'senza IVA'}</p></div><div class="q-l2">${num(T.tot)}</div>
    <div class="q-l3 q-conti"><div><span>Lavori</span><span>${prF2(T.sub)}</span></div>${T.sc>0?`<div><span>Sconto</span><span>−${prF2(T.sc)}</span></div>`:''}${doc.iva?`<div><span>IVA</span><span>${prF2(T.iva)}</span></div>`:''}</div>`;
}
// Aggiorna i numeri sul posto: un ridisegno completo mangerebbe il dito dal righello e la tastiera dal campo.
function wzAgg(){
  const la=wzEl('qLato'); if(la) la.innerHTML=wzLato();
  const root=wzEl('wz'); if(!root || !root.querySelectorAll || wzStep!==2) return;
  const m=new Map(wzRighe().map(o=>[o.k,o]));
  root.querySelectorAll('.lv').forEach(el=>{ const o=m.get(el.dataset.lv), r=el.querySelector('.lv-r'); if(o && r) r.innerHTML=rigaTesta(o); });
  const nl=wzEl('wzNelListino'); if(nl) nl.hidden=!wzDiversiDalListino();
  const l=wzLoc(); if(l) l.inf.forEach((x,i)=>{ const d=root.querySelector(`[data-dw="${i}"]`), r=root.querySelector(`[data-infr="${i}"]`); if(d) d.innerHTML=disegnoInfisso(x,96,110); if(r) r.innerHTML=infTesta(x,i); });
}
// Cosa ha di diverso un locale rispetto ai lavori comuni.
function wzDiff(l){
  const piu=[], meno=[];
  tuttiLav(doc.prezzi).forEach(x=>{ const c=!!doc.tutti.lav[x.id], on=!!l.lav[x.id]; if(on && !c) piu.push(x.nome); if(!on && c) meno.push(x.nome); });
  IMPIANTI.forEach(k=>{ if(l.imp[k.id].on) piu.push(k.nome); });
  l.inf.forEach(x=>{ if(!x.pid || prNum(x.prezzo)) piu.push((TIPI_INF[x.tipo]||TIPI_INF.finestra).lbl); });
  l.man.forEach(x=>{ if(!x.off && String(x.nome||'').trim()) piu.push(x.nome); });
  return [piu.length?'+ '+piu.join(', '):'', meno.length?'senza '+meno.join(', ').toLowerCase():''].filter(Boolean).join(', ');
}
const wzCliNoti=t=>clientiRicordati(t).map(c=>`<button type="button" class="wz-chip mia" data-clinoto="${esc(c.nome)}">${esc(c.nome)}${c.indirizzo?`, ${esc(c.indirizzo)}`:''}</button>`).join('');
function wzUsaCliente(nome){
  const c=preventiviRecenti().filter(p=>String(p.id)!==String(doc.id)).map(p=>p.cliente||{}).find(x=>x.nome===nome);
  if(!c) return;
  doc.cliente={nome:c.nome||'', tel:c.tel||'', email:c.email||'', indirizzo:c.indirizzo||''}; wzSalva();
}

/* ── il foglio bianco dei tre passi ── */
const campoSm=(d,i,k,v,x)=>`<input class="sm" inputmode="${x||'decimal'}" data-${d}="${i}" data-k="${k}" value="${v}">`;
// Una voce scritta a mano è una riga come le altre: si accende, si spegne, ha il suo righello.
// d = 'gen' (tutta la casa, chiave g:0) o 'man' (una stanza, chiave h:0)
const wzVoce=k=>{ const [t,i]=k.split(':'), l=wzLoc(); return t==='g' ? doc.cantiere[+i] : (l && l.man[+i]); };
function rigaMano(x,i,d){
  const c=x.u==='a corpo', q=c?1:prNum(x.q), p=prNum(x.p), n=String(x.nome||'').trim(), on=!x.off;
  const manca= !n ? 'scrivi che lavoro è' : (!p ? 'scrivi il prezzo' : (!q ? 'scrivi quanti' : ''));
  return {k:(d==='gen'?'g:':'h:')+i, nome:n||'Senza nome', stato:on?'on':'', sotto:on&&manca?manca:(c?'a corpo':`${euBreve(q)} ${esc(x.u)}`), warn:on&&!!manca,
    val:on&&q*p?soldi(q*p):'', prezzo:c?(on&&p?'cambia':(p?soldi(p):'importo')):`${euBreve(p)} €/${esc(x.u)}`, v:p, tipo:c?'corpo':'prezzo', unita:(CONTA_IO[x.u]||CONTA_IO['a corpo'])[1], campo:{[d]:i, k:'p'},
    dopo:`<input class="wz-input" data-${d}="${i}" data-k="nome" value="${esc(x.nome)}" maxlength="90" autocomplete="off" enterkeyhint="done" aria-label="Nome del lavoro">
      <div class="sc-su">${c?'':`<label><span>Quanti</span><input class="wz-input" inputmode="decimal" enterkeyhint="done" data-${d}="${i}" data-k="q" value="${prIn(prNum(x.q))}" placeholder="0"></label>`}<label><span>Si conta a</span><select class="wz-input" data-${d}="${i}" data-k="u">${Object.keys(CONTA_IO).map(u=>`<option value="${u}"${u===x.u?' selected':''}>${CONTA_IO[u][0]}</option>`).join('')}</select></label></div>
      <button type="button" class="wz-link-in togli" data-a="del-${d}" data-i="${i}">Togli questo lavoro</button>`};
}
const righeMano=(v,d)=>v.map((x,i)=>rigaMano(x,i,d));
// Il tasto per scrivere quello che nell'elenco non c'è, coi lavori già scritti altre volte.
const wzTastoScrivi=(dove,chip)=>`<button type="button" class="vo agg" data-a="scrivi" data-d="${dove}"><span class="vo-t">Scrivi un lavoro<span>se nell’elenco non c’è</span></span>${ico('piu')}</button>${chip?`<div class="vo-p agg-c"><div class="wz-chips">${chip}</div></div>`:''}`;
const chipMiei=()=>mieiRicordati().slice(0,8).map(x=>`<button type="button" class="wz-chip mia" data-a="add-mio" data-id="${x.id}">${esc(x.nome)}, ${euBreve(x.p)} €/${umLav(x)}</button>`).join('');
function wzSchermata(){ return wzStep===1 ? wzPassoStanze() : (wzStep===2 ? (wzLoc()?wzLavoriStanza(wzLoc()):wzLavoriCasa()) : wzPassoCosti()); }

function wzPassoStanze(){
  return `<div class="q-tit2">Aggiungi una stanza</div>
    <div class="wz-chips" style="padding:0 16px 14px">${['Lavori generali'].concat(NOMI_LOCALI).map(n=>`<button type="button" class="wz-chip" data-addnome="${esc(n)}">${esc(n)}</button>`).join('')}<button type="button" class="wz-chip mia" data-a="addlocale">Altra…</button></div>
    ${doc.locali.map(l=>{ const s=locSup(l); return `<div class="wz-loc">
      <div class="wz-editrow"><input class="wz-input" data-nome="${l.id}" value="${esc(l.nome)}" placeholder="Nome della stanza" aria-label="Nome della stanza" enterkeyhint="next">
        <button type="button" class="wz-del" data-dellocale="${l.id}" aria-label="Elimina ${esc(l.nome)}">${ico('cestino')}</button></div>
      <div class="wz-loc-m">
        <label>Lunghezza<input class="wz-input" inputmode="decimal" enterkeyhint="next" data-mis="L" data-id="${l.id}" value="${prIn(l.L)}" placeholder="4,20"></label>
        <label>Larghezza<input class="wz-input" inputmode="decimal" enterkeyhint="next" data-mis="W" data-id="${l.id}" value="${prIn(l.W)}" placeholder="3,60"></label>
        <label>Altezza<input class="wz-input" inputmode="decimal" enterkeyhint="next" data-mis="H" data-id="${l.id}" value="${prIn(l.H||H_BASE)}"></label>
        <b class="wz-loc-mq" data-mq="${l.id}">${s?prF1(s.pavimento)+' m²':'—'}</b>
      </div></div>`; }).join('')}
    ${doc.locali.length>1?`<label class="wz-hall"><span>Altezza di tutte le stanze</span><input class="wz-input" inputmode="decimal" data-hall value="${prIn(doc.H)}"><small>m</small></label>`:''}
    <div class="q-dentro"><p class="wz-empty">Le misure sono facoltative: senza, per ogni lavoro scrivi l’importo a corpo.</p></div>`;
}

function wzCantiere(){
  const gia=n=>doc.cantiere.some(x=>x.nome===n), mie=vociRicordate('cantiere').filter(v=>!VOCI_CANTIERE.some(x=>x.nome===v.nome) && !gia(v.nome)).slice(0,6);
  return `<div class="q-tit2">Per tutto il cantiere<small>una volta sola</small></div>${righeMano(doc.cantiere,'gen').map(rigaLav).join('')}<div class="vo-p">
    <div class="wz-chips">${VOCI_CANTIERE.filter(v=>!gia(v.nome)).map(v=>`<button type="button" class="wz-chip" data-addgen="${esc(v.nome)}">${esc(v.nome)}</button>`).join('')}${mie.map(v=>`<button type="button" class="wz-chip mia" data-addgen="${esc(v.nome)}">${esc(v.nome)}</button>`).join('')}<button type="button" class="wz-chip mia" data-a="scrivi" data-d="casa">Altra voce…</button></div></div>`;
}
const wzStanzaPerStanza=()=>`<div class="q-tit2">Stanza per stanza</div>${doc.locali.map(l=>{ const t=locTot(l,doc.prezzi), dd=wzDiff(l), manca=lavSenzaImporto(l, doc.prezzi).length;
  return `<button type="button" class="vo" data-room="${l.id}"><span class="vo-t">${esc(l.nome||'Senza nome')}<span${manca?' class="warn"':''}>${manca?'manca l’importo di qualche lavoro':(dd?esc(dd):(t?'come tutta la casa':'nessun lavoro'))}</span></span><span class="vo-v">${t?soldi(t):'—'}</span>${ico('chev')}</button>`; }).join('')}`;
function wzLavoriCasa(){
  if(!doc.locali.length) return `<div class="q-dentro"><p class="wz-empty">Prima serve almeno una stanza: poi qui accendi i lavori e l’app conta i metri quadri.</p><button type="button" class="btn btn-primary btn-full" data-step="1">Aggiungi le stanze</button></div>${wzCantiere()}<div style="height:24px"></div>`;
  return `${lavoriCasa().map(x=>rigaLav(rigaCasa(x))).join('')}${wzTastoScrivi('casa', chipMiei())}
    <button type="button" class="vo" id="wzNelListino" data-a="nel-listino"${wzDiversiDalListino()?'':' hidden'}><span class="vo-t" style="color:var(--blu)">Tieni lavori e prezzi per i prossimi preventivi</span></button>
    ${wzCantiere()}${wzStanzaPerStanza()}<div style="height:24px"></div>`;
}
// Una porta o finestra: riga col disegno; toccandola si aprono misure, apertura e prezzo.
const infTesta=(x,i)=>`<span class="dw">${wzAperta==='f:'+i?'':disegnoInfisso(x,46,52,true)}</span><span class="lv-t"><b>${(TIPI_INF[x.tipo]||TIPI_INF.finestra).lbl}</b><span>${prNum(x.lung)&&prNum(x.alt)?`${prIn(prNum(x.lung)/10)} × ${prIn(prNum(x.alt)/10)} cm`:'scrivi le misure'}${x.pid?', dalla pianta':''}</span></span><span class="lv-v">${prNum(x.prezzo)?`<b>${soldi(prNum(x.prezzo))}</b><span>cambia</span>`:'<span>prezzo</span>'}</span>`;
function rigaInf(x, i, opt){
  const ap=wzAperta==='f:'+i, dis=x.pid?' disabled':'';
  return `<div class="lv inf on${ap?' aperta':''}"><button type="button" class="inf-r" data-apri="f:${i}" data-infr="${i}" aria-expanded="${ap}">${infTesta(x,i)}</button>${ap?`
      <div class="wz-inf"><div class="dw" data-dw="${i}">${disegnoInfisso(x,96,110)}</div>
        <div class="g">
          <label class="f w2"><span>Tipo</span><select class="sm" data-inf="${i}" data-k="tipo"${dis}>${opt(TIPI_INF,x.tipo)}</select></label>
          <label class="f"><span>Largh. mm</span><input class="sm" inputmode="numeric" data-inf="${i}" data-k="lung" value="${esc(x.lung)}"${dis}></label>
          <label class="f"><span>Alt. mm</span><input class="sm" inputmode="numeric" data-inf="${i}" data-k="alt" value="${esc(x.alt)}"${dis}></label>
          <label class="f w2"><span>Apertura</span><select class="sm" data-inf="${i}" data-k="apr">${opt(APR,x.apr)}</select></label>
          <label class="f"><span>Ante</span><select class="sm" data-inf="${i}" data-k="ante">${[1,2,3,4].map(n=>`<option${n===+x.ante?' selected':''}>${n}</option>`).join('')}</select></label>
          <label class="f"><span>Prezzo €</span>${campoSm('inf',i,'prezzo',prIn(prNum(x.prezzo)))}</label></div>
        ${x.pid?'<p>Le misure vengono dalla pianta. Senza prezzo non va nel conto.</p>':`<button type="button" class="wz-link-in" data-a="del-inf" data-i="${i}">Togli</button>`}</div>`:''}</div>`;
}
function wzLavoriStanza(l){
  const s=locSup(l), opt=(o,v)=>Object.keys(o).map(k=>`<option value="${k}"${k===v?' selected':''}>${typeof o[k]==='string'?o[k]:o[k].lbl}</option>`).join('');
  const ricordate=vociRicordate('locale').filter(v=>!l.man.some(m=>m.nome===v.nome)).slice(0,8);
  return `<button type="button" class="vo" data-a="misure"><span class="vo-t">Misure<span${s?'':' class="warn"'}>${s?`${prF2(l.L)} × ${prF2(l.W)} m, altezza ${prF2(l.H>0?l.H:H_BASE)}, pareti ${prF1(s.pareti)} m²`:'non ci sono: ogni lavoro ha il suo importo a corpo'}</span></span>${ico('chev')}</button>
    ${tuttiLav(doc.prezzi).map(x=>rigaLav(rigaQui(l,x))).join('')}
    ${s&&(l.lav.rv||l.lav.dr)?`<label class="wz-hall"><span>Altezza del rivestimento</span><input class="wz-input" inputmode="decimal" data-hriv value="${prIn(s.hRiv)}"><small>m</small></label>`:''}
    ${righeMano(l.man,'man').map(rigaLav).join('')}${wzTastoScrivi('qui', chipMiei()+ricordate.map(x=>`<button type="button" class="wz-chip mia" data-a="add-voce" data-n="${esc(x.nome)}">${esc(x.nome)}, ${euBreve(x.p)} €${x.u==='a corpo'?'':'/'+esc(x.u)}</button>`).join(''))}
    <div class="q-tit2">Impianti</div>${IMPIANTI.map(k=>rigaLav(rigaImp(l,k))).join('')}
    <div class="q-tit2">Porte e finestre<small>tolte dalle pareti</small></div>${l.inf.map((x,i)=>rigaInf(x,i,opt)).join('')}
      <div class="vo-p" style="padding-top:12px"><div class="wz-chips">${Object.keys(TIPI_INF).map(t=>`<button type="button" class="wz-chip" data-a="add-inf" data-t="${t}">${TIPI_INF[t].lbl}</button>`).join('')}</div></div>
    <div class="q-tit2">Note della stanza<small>vanno nel PDF</small></div><div class="vo-p"><textarea class="wz-input wz-note" data-note rows="2" aria-label="Note della stanza" placeholder="Es. pareti con umidità, piastrelle scelte dal cliente">${esc(l.note||'')}</textarea>
      <div id="wzFoto">${Foto.scheda(l)}</div></div><div style="height:28px"></div>`;
}

// Dove vanno i soldi: gli importi per lavoro, dal più grande.
function vociCosti(l){
  const m=new Map(), metti=r=>{ if(r.tot>0){ const n=r.inf?'Porte e finestre':r.nome; m.set(n,(m.get(n)||0)+r.tot); } };
  (l?[l]:doc.locali).forEach(x=>locRighe(x,doc.prezzi).forEach(metti));
  if(!l) cantiereRighe(doc).forEach(metti);
  const v=[...m].sort((a,b)=>b[1]-a[1]);
  if(v.length>7){ const resto=v.splice(6); v.push([`Altre ${resto.length} voci`, resto.reduce((a,x)=>a+x[1],0)]); }
  return v;
}
function wzPassoCosti(){
  const l=wzLoc(), T=docTotali(doc), voci=vociCosti(l), max=voci.length?Math.max(...voci.map(x=>x[1])):0;
  if(l){
    const rr=locRighe(l,doc.prezzi);
    return `<div class="q-tit2">${rr.length?'Cosa c’è nel conto':'Qui non c’è ancora nessun lavoro'}${rr.length?'<small>senza IVA</small>':''}</div>
      <div class="det">${rr.map(x=>`<div class="det-r">${esc(x.nome)}<span>${esc([x.inf?'1 pezzo':qtaTesto(x), x.nota].filter(Boolean).join(', '))}${(x.u!=='a corpo'&&!x.inf)?` × ${euBreve(x.p)} €`:''}</span><b>${soldi(x.tot)}</b></div>`).join('')}</div>
      <div class="q-dentro"><button type="button" class="btn btn-secondary btn-full" data-a="lavori-qui">Cambia i lavori di questa stanza</button></div>`;
  }
  const senzaImpresa= typeof impresa!=='undefined' && !String((impresa||{}).nome||'').trim(), ctrl=docControlli(doc);
  const avvisi=[
    doc.stato==='accettato'&&!doc.firma?'<div class="wz-nota">Preventivo già accettato dal cliente: se cambi qualcosa, il PDF non sarà più quello che ha visto.</div>':'',
    (doc.link||{}).fermo?'<div class="wz-nota calma">Il link del cliente è fermo: quando hai finito tocca «Fai firmare» e rimandaglielo.</div>':'',
    ctrl.length?`<div class="wz-ctrl"><b>Da controllare</b>${ctrl.map(x=>`<button type="button" data-a="sistema" data-id="${x.id==null?'':x.id}">${esc(x.nome)}: ${esc(x.testo)}</button>`).join('')}</div>`:'',
    senzaImpresa?'<div class="wz-nota calma">Il PDF esce senza il nome della tua impresa. <button type="button" class="wz-link-in" data-a="impresa">Scrivilo adesso</button></div>':''
  ].join('');
  const nf=Foto.quante(doc);
  return `${avvisi?`<div class="q-dentro" style="padding-bottom:0">${avvisi}</div>`:''}
    <div class="q-tit2">${voci.length?'Dove vanno i soldi<small>senza IVA</small>':'Nessun lavoro acceso'}</div>
    ${voci.length?`<div class="barre">${voci.map(v=>`<div class="barra"><div><span>${esc(v[0])}</span><span>${soldi(v[1])}</span></div><i style="width:${Math.max(2,v[1]/max*100).toFixed(1)}%"></i></div>`).join('')}</div>`:'<div class="q-dentro"><button type="button" class="btn btn-secondary btn-full" data-step="2">Scegli i lavori</button></div>'}
    <div class="sconto" data-rbox><div>Sconto<label><input data-rv data-doc="sconto" inputmode="decimal" enterkeyhint="done" value="${doc.sconto?prIn(doc.sconto):''}" placeholder="0" aria-label="Sconto in percentuale">%</label></div><div class="righ" data-righ="sconto"></div></div>
    <label class="opz">IVA<select class="wz-mini" data-doc="iva">${[22,10,4,0].map(v=>`<option value="${v}"${Number(doc.iva)===v?' selected':''}>${v}%${v===10?' ristrutturazione':''}</option>`).join('')}</select></label>
    <div class="opz-int"><label class="wz-lbl" for="wzPag">Pagamento, facoltativo</label><input class="wz-input" id="wzPag" data-doc="pagamento" value="${esc(doc.pagamento)}" placeholder="Es. 30% all'accordo, saldo a fine lavori" autocomplete="off">
      <div class="wz-chips" style="margin-top:9px">${PAGAMENTI.map((p,i)=>`<button type="button" class="wz-chip${doc.pagamento===p?' on':''}" data-pag="${i}">${esc(p)}</button>`).join('')}</div></div>
    <label class="opz">Vale per<select class="wz-mini" data-doc="validita">${[30,60,90].map(v=>`<option value="${v}"${doc.validita===v?' selected':''}>${v} giorni</option>`).join('')}</select></label>
    <label class="opz">Stato<select class="wz-mini" data-doc="stato">${Object.keys(STATI).map(k=>`<option value="${k}"${(doc.stato||'bozza')===k?' selected':''}>${STATI[k]}</option>`).join('')}</select></label>
    ${nf?`<label class="opz"><span>Foto in fondo al PDF<small>${nf===1?'1 foto':nf+' foto'}</small></span><input type="checkbox" class="intr" role="switch" data-doc="fotoPdf"${doc.fotoPdf?' checked':''}></label>`:''}
    <div class="q-dentro"><button type="button" class="btn btn-secondary btn-full" data-a="pdf">${ico('foglio')}Vedi il PDF</button></div>
    ${doc.locali.length?wzStanzaPerStanza():''}<div style="height:24px"></div>`;
}

/* ── spostarsi tra i passi ── */
// Mostra il passo: al primo, se c'è il disegno, si apre il foglio della pianta.
function wzMostra(){ wzRender(); if(wzStep===1 && doc && doc.via==='disegno') wzDisegna(); }
function wzVai(step){
  wzStep=Math.max(1,Math.min(3,step)); wzAperta=null; if(wzStep===1) wzSel=null;
  wzMostra();
  if(wzStep===2 && !Store.loadListino()._ok) wzApriListino(true);
}
function wzChiudi(){ wzSalvaOra(); goPage('lista'); }
function wzAvanti(){
  if(wzStep===1 && !doc.locali.length){ wzToast('Aggiungi almeno una stanza'); return; }
  wzSalvaOra();
  if(wzStep<3){ wzVai(wzStep+1); return; }
  wzFaiFirmare();
}
// Il nome del cliente serve solo adesso: se manca lo si chiede, poi si va avanti da soli.
function wzColNome(poi){ if(nomeDoc()) return true; _wzDopo=poi; wzApriCliente(); return false; }
function wzPdf(){
  if(!wzColNome(wzPdf)) return;
  if(!confermaControlli(doc)) return;
  wzSalvaOra();
  apriPdfModal(buildPdfPrev(doc), numDoc(doc.numero), doc.id);
}
function wzFaiFirmare(){
  if(!(docTotali(doc).tot>0)){ wzToast('Prima accendi almeno un lavoro'); return; }
  if(!wzColNome(wzFaiFirmare)) return;
  const scelta=(i,t,x,a)=>`<button type="button" class="scelta" data-sh="${a}"><i>${ico(i)}</i><span><b>${t}</b>${x}</span>${ico('chev')}</button>`;
  wzFoglio(`<div class="wz-sh-head"><h3>Dove firma il cliente?</h3><button type="button" class="q-x" data-sh="close" aria-label="Chiudi">${ico('x')}</button></div>
    <p class="wz-lead">Non gli serve l’app, in nessun caso.</p>
    ${scelta('mano','È qui con te','Gli passi il telefono e firma col dito.','firma-qui')}
    ${scelta('invia','È lontano','Gli mandi un link: legge e firma dal suo telefono.','firma-link')}
    ${scelta('foglio','Vuole il PDF','Glielo mandi o lo stampi, e firma a penna.','firma-pdf')}`, 'scelte');
}
function wzInizia(via){ doc.via=via; wzStep=1; wzSel=null; wzAperta=null; goPage('nuovo'); }
function wzDisegna(conGiro){
  if(typeof Pianta==='undefined') return;
  const t=wzEl('wzToast'); if(t) t.style.display='none';
  Pianta.apri(doc, {
    cambio:()=>wzSalva(),
    vai:n=>{ wzSalvaOra(); wzVai(n); },
    indietro:wzChiudi,
    cliente:wzApriCliente,
    nome:nomeDoc,
    fuori:id=>{ if(id==null){ const l=wzNuovoLocale('Fuori pianta'); l.inPianta=false; wzSalva(); id=l.id; } wzApriMisure(id); },
    elimina:wzTogliLocale,
    togli:()=>{ wzTogliPianta(); wzMostra(); wzToast('Pianta tolta: le stanze restano'); }
  }, conGiro);
}
// "Usa come modello": stessi locali, lavori e prezzi; cliente nuovo da scrivere.
function wzModello(id){
  const p=preventivi.find(x=>String(x.id)===String(id)); if(!p || p.v!==2) return false;
  const ora=new Date();
  doc=normalizzaDoc(JSON.parse(JSON.stringify(p)));
  Object.assign(doc, {id:Date.now(), numero:nextNum(), data:ora.toLocaleDateString('it-IT'), dataISO:ora.toISOString(), stato:'bozza', mod:Date.now(), totale:0, fotoPdf:false}); delete doc.inviatoIl; delete doc.firma; delete doc.link;
  doc.locali.forEach(l=>{ l.foto=[]; });      // le foto sono dell'altro cantiere
  doc.cliente={nome:'', tel:'', email:'', indirizzo:''};
  wzSel=null; wzAperta=null; wzStep=1; wzRender();
  setTimeout(wzApriCliente, 0);
  return true;
}
// Da pianta a elenco: i locali restano; le porte/finestre disegnate senza prezzo spariscono,
// quelle con un prezzo diventano infissi normali.
function wzTogliPianta(){
  doc.via='manuale'; doc.pianta=null;
  doc.locali.forEach(l=>{
    l.inf=l.inf.filter(x=>!x.pid || prNum(x.prezzo)).map(x=>{ const y=Object.assign({},x); delete y.pid; return y; });
    delete l.daPianta; delete l.inPianta; delete l.auto; l.dedExtra=0; l.dedP=0;
    if(!String(l.nome||'').trim()) l.nome='Locale';
  });
  wzSalva(); wzRender();
}
function wzNuovoLocale(nome){
  const id=doc.locali.length ? Math.max(...doc.locali.map(l=>l.id))+1 : 1;
  let n=nome||'Stanza '+(doc.locali.length+1);
  if(nome){ const stessi=doc.locali.filter(l=>l.nome===nome || l.nome.startsWith(nome+' ')).length; if(stessi) n=nome+' '+(stessi+1); }
  const l=conLavoriComuni(nuovoLocale(id, n), doc); doc.locali.push(l); return l;
}
function wzAddLocale(nome){
  const id=wzNuovoLocale(nome).id; wzSalva(); wzRender();
  // si scrivono subito le misure (o il nome, se è un locale "libero")
  const u=document.querySelector(nome ? `[data-mis="L"][data-id="${id}"]` : `[data-nome="${id}"]`);
  if(u){ u.focus(); if(!nome && u.select) u.select(); if(u.scrollIntoView) u.scrollIntoView({block:'center'}); }
}
function wzTogliLocale(id){
  const l=doc.locali.find(x=>x.id===+id); if(!l) return false;
  const pieno=locMisurato(l) || l.man.length || l.inf.length || l.imp.el.on || l.imp.id.on;
  if(pieno && !confirm(`Eliminare "${l.nome}" con le sue misure e i lavori?`)) return false;
  doc.locali=doc.locali.filter(x=>x.id!==+id); wzSalva(); return true;
}

/* ── tocchi nella pagina ── */
function wzTutti(id, on){
  doc.locali.forEach(l=>{ l.lav[id]=on; });
  if(on) doc.tutti.lav[id]=true; else delete doc.tutti.lav[id];
  wzSalva();
}
function wzAccendi(k){
  const [t,id]=k.split(':'), l=wzLoc();
  if(t==='c'){
    const u=unaSola(); wzTutti(id, doc.locali.some(x=>!x.lav[id]));
    if(u) wzAperta= u.lav[id] && !prNum(u.corpo[id]) ? k : (wzAperta===k ? null : wzAperta);
  }
  else if(t==='q' && l){ l.lav[id]=!l.lav[id]; if(l.lav[id] && !locMisurato(l) && !prNum(l.corpo[id])) wzAperta=k; }
  else if(t==='g' || t==='h'){ const x=wzVoce(k); if(x){ if(x.off) delete x.off; else { x.off=true; if(wzAperta===k) wzAperta=null; } } }
  else if(t==='i' && l){ const x=l.imp[id]; x.on=!x.on; if(x.on && !prNum(x.p)) wzAperta=k; else if(!x.on && wzAperta===k) wzAperta=null; }
  wzSalva(); wzRender(); wzMostraAperta();
}
function wzMostraAperta(){
  const el=document.querySelector('.lv.aperta');
  if(el && el.scrollIntoView) el.scrollIntoView({block:'nearest'});
}
function wzScegliStanza(id){
  wzSel= id===null || wzSel===id ? null : id; wzAperta=null; wzRender();
  const f=document.querySelector('#wz .q-foglio'); if(f) f.scrollTop=0;
}
const ultimo=sel=>{ const v=document.querySelectorAll(sel), u=v[v.length-1]; if(u){ u.focus(); if(u.select) u.select(); if(u.scrollIntoView) u.scrollIntoView({block:'center'}); } };
function wzClick(e){
  const t=e.target, l=wzLoc();
  const st=t.closest('[data-step]'); if(st){ wzSalvaOra(); if(+st.dataset.step!==wzStep) wzVai(+st.dataset.step); return; }
  const ac=t.closest('[data-acc]'); if(ac){ wzAccendi(ac.dataset.acc); return; }
  const ap=t.closest('[data-apri]'); if(ap){ wzAperta= wzAperta===ap.dataset.apri ? null : ap.dataset.apri; wzRender(); wzMostraAperta(); return; }
  if(t.closest('[data-tutta]')){ wzScegliStanza(null); return; }
  const room=t.closest('[data-room]'); if(room){ wzScegliStanza(+room.dataset.room); return; }
  const ft=t.closest('[data-sh="vedi-foto"]'); if(ft){ Foto.apri(ft.dataset.f); return; }
  const pg=t.closest('[data-pag]'); if(pg){ const v=PAGAMENTI[+pg.dataset.pag]; doc.pagamento= doc.pagamento===v ? '' : v; wzSalva(); wzRender(); return; }
  const an=t.closest('[data-addnome]'); if(an){ wzAddLocale(an.dataset.addnome); return; }
  const ag=t.closest('[data-addgen]');
  if(ag){
    // l'ultimo prezzo usato vale più di quello proposto
    const v=vociRicordate('cantiere').find(x=>x.nome===ag.dataset.addgen) || VOCI_CANTIERE.find(x=>x.nome===ag.dataset.addgen);
    doc.cantiere.push({nome:ag.dataset.addgen, q:1, u:(v&&v.u)||'a corpo', p:v?v.p:0}); wzAperta='g:'+(doc.cantiere.length-1); wzSalva(); wzRender();
    ultimo('[data-gen][data-k="p"]'); return;
  }
  const dl=t.closest('[data-dellocale]'); if(dl){ if(wzTogliLocale(dl.dataset.dellocale)) wzRender(); return; }
  const a=t.closest('[data-a]'); if(!a) return;
  const act=a.dataset.a, i=+a.dataset.i;
  if(act==='chiudi') wzChiudi();
  else if(act==='cliente') wzApriCliente();
  else if(act==='avanti') wzAvanti();
  else if(act==='pdf') wzPdf();
  else if(act==='disegna') wzDisegna();
  else if(act==='aggiungi-pianta'){ doc.via='disegno'; wzSalva(); wzRender(); wzDisegna(); }
  else if(act==='addlocale') wzAddLocale();
  else if(act==='misure') wzApriMisure(wzSel);
  else if(act==='lavori-qui'){ wzStep=2; wzAperta=null; wzRender(); }
  else if(act==='sistema'){ wzStep=2; wzAperta=null; wzSel= a.dataset.id ? +a.dataset.id : null;
    if(wzSel===null){ const i=doc.cantiere.findIndex(x=>!x.off && (!String(x.nome||'').trim() || !prNum(x.p) || (x.u!=='a corpo' && !prNum(x.q)))); if(i>=0) wzAperta='g:'+i; }
    wzRender(); if(wzSel===null) ultimo('[data-gen][data-k="p"]'); }
  else if(act==='nel-listino'){
    wzNelListino(); a.hidden=true; wzToast('Fatto: li ritrovi nei prossimi preventivi');
  }
  else if(act==='impresa'){ wzSalvaOra(); goPage('impostazioni'); }
  else if(act==='prezzo-casa' && l){ delete l.prezzi[a.dataset.id]; wzSalva(); wzRender(); }
  else if(act==='del-gen'){ doc.cantiere.splice(i,1); wzAperta=null; wzSalva(); wzRender(); }
  else if(act==='add-inf' && l){ l.inf.push(nuovoInfisso(a.dataset.t)); wzAperta='f:'+(l.inf.length-1); wzSalva(); wzRender(); wzMostraAperta(); }
  else if(act==='del-inf' && l){ l.inf.splice(i,1); wzAperta=null; wzSalva(); wzRender(); }
  else if(act==='scrivi') wzScrivi(a.dataset.d);
  else if(act==='add-mio'){ const x=mieiRicordati().find(y=>y.id===a.dataset.id); if(x){ wzMettiMio(x, x.p, l); wzAperta=null; wzSalva(); wzRender(); wzMostraNuova((l?'q:':'c:')+x.id); } }
  else if(act==='del-mio') wzTogliMio(a.dataset.id);
  else if(act==='del-man' && l){ l.man.splice(i,1); wzAperta=null; wzSalva(); wzRender(); }
  else if(act==='add-voce' && l){
    const v=vociRicordate('locale').find(x=>x.nome===a.dataset.n); if(!v) return;
    l.man.push({nome:v.nome, q:v.u==='a corpo'?1:0, u:v.u, p:v.p}); wzAperta= v.u==='a corpo' ? null : 'h:'+(l.man.length-1); wzSalva(); wzRender();
    if(wzAperta) ultimo('[data-man][data-k="q"]'); else wzMostraNuova('h:'+(l.man.length-1));
  }
}
function wzInput(e){
  const t=e.target, d=t.dataset, l=wzLoc()||unaSola();
  if(d.mio){ const x=mieiLav(doc.prezzi).find(y=>y.id===d.mio); if(x && t.value.trim()){ x.nome=t.value.trim(); wzAgg(); wzSalva(); } return; }
  if(d.nome){ const x=doc.locali.find(y=>y.id===+d.nome); if(x){ x.nome=t.value; wzSalva(); } return; }
  if(d.mis){
    const x=doc.locali.find(y=>y.id===+d.id); if(!x) return;
    x[d.mis]= d.mis==='H' ? (misNum(t.value)||doc.H||H_BASE) : misNum(t.value);
    const s=locSup(x), mq=document.querySelector(`[data-mq="${x.id}"]`); if(mq) mq.textContent= s?prF1(s.pavimento)+' m²':'—';
    const c=wzEl('qMq'); if(c){ c.innerHTML=wzMqCasa(); c.classList.toggle('pieno', doc.locali.some(locMisurato)); }
    wzSalva(); return;
  }
  if(d.doc==='pagamento'){ doc.pagamento=t.value; wzSalva(); return; }
  if(d.prezzo) doc.prezzi[d.prezzo]=prNum(t.value);
  else if(d.doc==='sconto') doc.sconto=Math.min(100,prNum(t.value));
  else if(d.gen!==undefined && t.tagName==='INPUT'){ const x=doc.cantiere[+d.gen]; if(!x) return; x[d.k]= d.k==='nome' ? t.value : prNum(t.value); }
  else if(!l) return;
  else if(d.qui){
    // vale solo in questa stanza; vuoto o uguale agli altri = prezzo del preventivo
    const v=prNum(t.value);
    if(!t.value.trim() || v===prNum(doc.prezzi[d.qui])) delete l.prezzi[d.qui]; else l.prezzi[d.qui]=v;
  }
  else if(d.corpo) l.corpo[d.corpo]=prNum(t.value);
  else if(d.impP) l.imp[d.impP].p=prNum(t.value);
  else if(d.impN) l.imp[d.impN].nota=t.value;
  else if(d.hriv!==undefined) l.hRiv=misNum(t.value);
  else if(d.inf!==undefined && t.tagName==='INPUT') l.inf[+d.inf][d.k]= d.k==='prezzo' ? prNum(t.value) : Math.round(prNum(t.value));
  else if(d.man!==undefined && t.tagName==='INPUT') l.man[+d.man][d.k]= d.k==='nome' ? t.value : prNum(t.value);
  else if(d.note!==undefined) l.note=t.value;
  else return;
  if(d.rv!==undefined) righDaCampo(t);
  wzAgg(); wzSalva();
}
// Tasto "Avanti" della tastiera: alla casella successiva; dal prezzo si chiude la tastiera.
function wzKeydown(e){
  if(e.key!=='Enter' || !e.target.matches) return;
  if(e.target.matches('[data-rv],[data-mio],[data-gen],[data-man]')){ e.preventDefault(); e.target.blur(); return; }
  if(!e.target.matches('.wz-loc input')) return;
  e.preventDefault();
  const tutti=[...document.querySelectorAll('.wz-loc input')], i=tutti.indexOf(e.target);
  if(i>=0 && i<tutti.length-1) tutti[i+1].focus(); else e.target.blur();
}
function wzChange(e){
  const t=e.target, d=t.dataset, l=wzLoc();
  if(d.fotonuova!==undefined){ Foto.aggiungi(t); return; }
  if(d.hall!==undefined){ altezzaUnica(doc, misNum(t.value)); wzSalva(); wzRender(); return; }
  if(d.mis){
    // si riscrive in metri quello che è stato capito (340 → 3,4)
    const x=doc.locali.find(y=>y.id===+d.id);
    if(x && t.value.trim()){ t.value= prIn(misNum(d.mis==='H' ? t.value : misConferma(t.value))); wzInput(e); }
    return;
  }
  if(d.tutti){ wzTutti(d.tutti, t.checked); wzRender(); return; }
  if(d.mioSu){ const x=mieiLav(doc.prezzi).find(y=>y.id===d.mioSu); if(x && CONTA_APP.includes(t.value)){ x.su=t.value; wzSalva(); wzRender(); } return; }
  if(d.k==='u'){ const x= d.gen!==undefined ? doc.cantiere[+d.gen] : (l && l.man[+d.man]); if(x){ x.u=t.value; wzSalva(); wzRender(); } return; }
  if(d.inf!==undefined && l && t.tagName==='SELECT'){
    const i=+d.inf, x=l.inf[i];
    if(d.k==='tipo') l.inf[i]=Object.assign(nuovoInfisso(t.value),{apr:x.apr});
    else if(d.k==='ante') x.ante=parseInt(t.value,10)||1; else x.apr=t.value;
    wzSalva(); wzRender(); return;
  }
  if(d.doc==='iva'){ doc.iva=parseFloat(t.value)||0; wzAgg(); wzSalva(); }
  else if(d.doc==='validita'){ doc.validita=parseInt(t.value,10)||30; wzSalva(); }
  else if(d.doc==='fotoPdf'){ doc.fotoPdf=!!t.checked; wzSalva(); }
  else if(d.doc==='stato'){ doc.stato=t.value; if(t.value==='inviato') doc.inviatoIl=Date.now(); if(t.value!=='accettato' && doc.firma){ Invio.scorda(doc); delete doc.firma; } wzSalvaOra(); wzRender(); }
}

/* ── misure: coerenti con la pianta (tolleranza 0,5 m) ── */
// null se va bene; altrimenti il messaggio (errore, o dubbio non confermato)
function wzControllaPianta(l, L, W){
  if(!(doc.via==='disegno' && l.inPianta && typeof Pianta!=='undefined' && Pianta.controllaLocale)) return null;
  const ck=Pianta.controllaLocale(doc, l.id, L, W);
  if(ck.errore) return ck.errore;
  if(ck.dubbio && !confirm(ck.dubbio)) return 'Misura non salvata';
  return null;
}
/* ── misure: la pianta si mette in scala quando tutte le stanze le hanno ── */
// assi = {L,W}: i lati appena cambiati a mano
function wzDopoMisure(l, assi){
  const cambiate=assi.L || assi.W;
  if(!(doc.via==='disegno' && haPianta(doc) && l.inPianta && typeof Pianta!=='undefined')) return null;
  if(cambiate) doc.pianta.inScala=false;
  const compilate=Pianta.compila ? Pianta.compila(doc, l.id, assi) : [];
  const daMisurare=doc.locali.filter(x=>x.inPianta && !locMisurato(x)).length;
  if(daMisurare || doc.pianta.inScala) return compilate.length ? `Misure ricavate anche per: ${compilate.join(', ')}` : null;
  const r=Pianta.scala(doc);
  if(r.esito!=='ok') return null;
  return r.avvisi.length ? 'Pianta in scala, ma alcune misure non tornano: controllale nel disegno' : 'Tutte le misure ci sono: pianta messa in scala';
}

/* ── fogli che salgono dal basso ── */
function wzLoc(){ return (doc && wzSel!==null && doc.locali.find(x=>x.id===wzSel)) || null; }
const wzLocMis=()=>doc && doc.locali.find(x=>x.id===_wzMis);
function wzFoglio(html, tipo){
  const sh=wzEl('wzSheet'), bg=wzEl('wzSheetBg'); _wzFoglio=tipo||'azioni';
  sh.innerHTML=html; bg.style.display='flex'; sh.scrollTop=0;
  document.body.style.overflow='hidden';
  righTutti(sh);
}
function wzChiudiScheda(silenzioso){
  const bg=wzEl('wzSheetBg'), tipo=_wzFoglio; if(bg) bg.style.display='none';
  document.body.style.overflow=''; _wzFoglio=null; _wzMis=null;
  if(tipo==='prezzi'){ prezziOra(); const l=Store.loadListino(); if(!l._ok){ l._ok=1; Store.saveListino(l); } wzAperta=null; }
  const poi=_wzDopo; _wzDopo=null;
  if(typeof Pianta!=='undefined' && Pianta.testa) Pianta.testa();      // nome del cliente e stanze, se il disegno è aperto
  if(silenzioso || !tipo || !wzStep) return;
  if(tipo!=='scelte') wzRender();
  if(tipo==='cliente' && poi){ if(nomeDoc()) poi(); else wzToast('Senza il nome del cliente il preventivo non si può dare'); }
}
/* le misure (e il nome) di una stanza */
function wzKv(s){
  return s ? `<div><span>Pavimento</span><b>${prF2(s.pavimento)} m²</b></div><div><span>Pareti${s.ded>0?' nette':''}</span><b>${prF2(s.pareti)} m²</b></div><div><span>Perimetro</span><b>${prF2(s.perimetro)} m</b></div>`
           : '<div class="warn"><b>I metri quadri compaiono appena scrivi lunghezza e larghezza.</b></div>';
}
function wzApriMisure(id){
  const l=doc.locali.find(x=>x.id===id); if(!l) return;
  const campo=(k,t,v,p)=>`<label class="wz-field"><span class="wz-lbl">${t}</span><input class="wz-input" id="m${k}" data-smis="${k}" inputmode="decimal" enterkeyhint="${k==='H'?'done':'next'}" autocomplete="off" value="${v}" placeholder="${p}"></label>`;
  wzFoglio(`<div class="wz-sh-head"><input class="wz-sh-title" data-sh-nome value="${esc(l.nome)}" placeholder="Nome della stanza" aria-label="Nome della stanza"><button type="button" class="q-x" data-sh="close" aria-label="Chiudi">${ico('x')}</button></div>
    ${String(l.nome||'').trim()&&!/^(Fuori pianta|Stanza|Locale)/.test(l.nome)?'':`<div class="wz-chips">${NOMI_LOCALI.slice(0,8).map(n=>`<button type="button" class="wz-chip" data-sh="nome" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>`}
    <div class="wz-dims">${campo('L','Lunghezza'+(l.inPianta?' ↔':''),prIn(l.L),'4,20')}${campo('W','Larghezza'+(l.inPianta?' ↕':''),prIn(l.W),'3,60')}${campo('H','Altezza',prIn(l.H||H_BASE),'2,70')}</div>
    <div class="wz-kv" id="mKv">${wzKv(locSup(l))}</div>
    <div class="btn-row" style="margin-top:0"><button type="button" class="btn btn-secondary" data-sh="close">Annulla</button><button type="button" class="btn btn-primary" data-sh="salva-mis">Salva</button></div>`, 'misure');
  _wzMis=id;
}
function wzSalvaMisure(){
  const l=wzLocMis(); if(!l) return;
  const nL=misNum(misConferma(wzEl('mL').value)), nW=misNum(misConferma(wzEl('mW').value)), assi={L:nL!==l.L, W:nW!==l.W};
  const errore=wzControllaPianta(l, nL, nW); if(errore){ wzToast(errore); return; }
  const tn=document.querySelector('.wz-sh-title'); if(tn && tn.value.trim()) l.nome=tn.value.trim();
  l.L=nL; l.W=nW; l.H=misNum(wzEl('mH').value)||doc.H||H_BASE;
  const msg=wzDopoMisure(l, assi), restano=doc.locali.filter(x=>!locMisurato(x)).length;
  wzSalva(); wzChiudiScheda();
  wzToast(msg || (locMisurato(l) ? (restano?`Salvato, ${restano===1?'ne manca una':'ne mancano '+restano}`:'Salvato: tutte le stanze hanno le misure') : 'Salvato, senza misure'));
}
/* scrivere un lavoro che nell'elenco non c'è
   dove: 'casa' (tutta la casa), 'qui' (la stanza scelta), 'listino' (la pagina "I miei prezzi") */
const CONTA_IO={'a corpo':['a corpo','€ a corpo'], pz:['pezzi','€ al pezzo'], ore:['ore','€ all’ora'], 'm²':['m²','€ al m²'], ml:['metri','€ al ml']};
let _scr=null;
const scrAuto=()=>CONTA_APP.includes(_scr.conta);
const scrStanze=()=>_scr.dove==='qui' ? [wzLoc()] : doc.locali;
const scrQ=()=>_scr.conta==='a corpo' ? 1 : (scrAuto() ? scrStanze().reduce((a,l)=>{ const s=locSup(l); return a+(s?s[_scr.conta]:0); },0) : _scr.q);
function scrDett(){
  const c=_scr.conta, lis=_scr.dove==='listino';
  if(scrAuto()){
    if(lis) return 'I metri li conta l’app in ogni preventivo.';
    const st=scrStanze(), mis=st.filter(locMisurato).length, senza=st.length-mis;
    return `${prF2(scrQ())} ${SU_LBL[c]}${_scr.dove==='casa'?` in ${stanze(mis)}`:''}.${senza?` ${senza===1?'Una stanza è':senza+' stanze sono'} senza misure: lì scrivi l’importo.`:''}`;
  }
  if(lis) return c==='a corpo' ? 'Un importo unico.' : 'Quanti sono lo scrivi nel preventivo.';
  const n=_scr.dove==='qui' && String(wzLoc().nome||'').trim();
  return (c==='a corpo'?'Un importo unico, ':'Vale ')+(_scr.dove==='qui' ? (n?`solo per ${n}`:'solo per questa stanza') : 'una volta sola per tutta la casa')+'.';
}
function wzScrivi(dove, conta){
  const mis= dove==='listino' || (dove==='qui' ? locMisurato(wzLoc()) : doc.locali.some(locMisurato));
  _scr={dove, conta:conta||'a corpo', nome:'', q:0, p:0};
  const chip=(k,t)=>`<button type="button" class="wz-chip${k===_scr.conta?' on':''}" data-sc-conta="${k}" aria-pressed="${k===_scr.conta}">${t}</button>`;
  wzFoglio(`<div class="wz-sh-head"><h3>Scrivi un lavoro</h3><button type="button" class="q-x" data-sh="close" aria-label="Chiudi">${ico('x')}</button></div>
    <div class="wz-field"><label class="wz-lbl" for="scNome">Che lavoro è?</label><input class="wz-input" id="scNome" data-sc="nome" maxlength="90" placeholder="Es. ${mis?'Rimozione carta da parati':'Nicchia in cartongesso'}" autocomplete="off" enterkeyhint="done"><p class="sc-d warn" id="scErr" role="alert"></p></div>
    ${mis?`<div class="wz-field"><span class="wz-lbl">Lo conta l’app, dai metri di</span><div class="wz-chips">${CONTA_APP.map(k=>chip(k,k)).join('')}</div></div>`:''}
    <div class="wz-field"><span class="wz-lbl">${mis?'Oppure lo conti tu':'Come si conta?'}</span><div class="wz-chips">${Object.keys(CONTA_IO).map(k=>chip(k,CONTA_IO[k][0])).join('')}</div>
      <p class="sc-d" id="scDett"></p></div>
    <div id="scConto"></div>
    <button type="button" class="btn btn-primary btn-full" data-sh="scritto" id="scOk">Aggiungi</button>`, 'scrivi');
  scrConto(); wzEl('scNome').focus();
}
// quanti e a che prezzo: cambia con il modo di contare, senza toccare il nome già scritto
function scrConto(){
  const c=_scr.conta, uni= scrAuto() ? euLav({su:c}) : CONTA_IO[c][1], q= !scrAuto() && c!=='a corpo' && _scr.dove!=='listino';
  document.querySelectorAll('[data-sc-conta]').forEach(b=>{ const on=b.dataset.scConta===c; b.classList.toggle('on',on); b.setAttribute('aria-pressed',on); });
  wzEl('scDett').textContent=scrDett();
  const b=wzEl('scConto'); b.innerHTML=`${q?`<label class="wz-hall sc-q"><span>${c==='ore'?'Quante ore':(c==='pz'?'Quanti pezzi':(c==='ml'?'Quanti metri':'Quanti m²'))}</span><input class="wz-input" data-sc="q" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${_scr.q?prIn(_scr.q):''}" placeholder="0"></label>`:''}
    <div data-rbox><div class="lv-n"><input data-rv data-sc="p" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${_scr.p?prIn(_scr.p):''}" placeholder="0" aria-label="Prezzo"><span>${uni}</span></div><div class="righ" data-righ="${c==='a corpo'?'corpo':'prezzo'}"></div></div>`;
  righTutti(b); scrTot();
}
function scrTot(){ const t= _scr.dove==='listino' ? 0 : scrQ()*_scr.p; wzEl('scOk').textContent= t>0 ? `Aggiungi, ${soldi(t)}` : 'Aggiungi'; }
const idMio=()=>'m'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
// Mette nel preventivo un lavoro contato dall'app: in una stanza (l) o in tutte.
function wzMettiMio(x, p, l){
  doc.prezzi.miei=mieiLav(doc.prezzi).filter(y=>y.id!==x.id).concat({id:x.id, nome:x.nome, su:x.su}); doc.prezzi[x.id]=p;
  if(l) l.lav[x.id]=true; else { doc.locali.forEach(y=>{ y.lav[x.id]=true; }); doc.tutti.lav[x.id]=true; }
}
function wzTogliMio(id){
  const n=doc.locali.filter(l=>l.lav[id]).length;
  if(n>1 && !confirm(`È acceso in ${n} stanze: lo tolgo da tutto il preventivo?`)) return;
  doc.prezzi.miei=mieiLav(doc.prezzi).filter(x=>x.id!==id); delete doc.prezzi[id]; delete doc.tutti.lav[id];
  doc.locali.forEach(l=>{ delete l.lav[id]; delete l.prezzi[id]; delete l.corpo[id]; });
  wzAperta=null; wzSalva(); wzRender();
}
// la riga appena aggiunta si fa vedere
function wzMostraNuova(k, dentro){
  const el=(dentro||document).querySelector(`[data-lv="${k}"]`); if(!el) return;
  el.classList.add('nuova'); if(el.scrollIntoView) el.scrollIntoView({block:'center'});
}
function wzScritto(){
  const x=_scr, nome=x.nome.trim().replace(/\s+/g,' '), id=idMio(); let k;
  if(!nome){ wzEl('scErr').textContent='Scrivi che lavoro è: finisce nel preventivo così.'; wzEl('scNome').focus(); return; }
  if(x.dove==='listino'){
    prezziOra(); const l=Store.loadListino();
    if(scrAuto()) l.miei=mieiPuliti(l.miei).concat({id,nome,su:x.conta}); else l.mano=manoPulite(l.mano).concat({id,nome,u:x.conta});
    l[id]=x.p; Store.saveListino(l); wzChiudiScheda(true); renderPrezzi(); wzMostraNuova('l:'+id, wzEl('prezziContent')); return;
  }
  const l= x.dove==='qui' ? wzLoc() : null;
  if(scrAuto()){
    const v=mieiRicordati().find(y=>y.nome.toLowerCase()===nome.toLowerCase() && y.su===x.conta), i=v?v.id:id;
    wzMettiMio({id:i, nome, su:x.conta}, x.p, l); k=(l?'q:':'c:')+i;
  } else {
    const dest=l?l.man:doc.cantiere; dest.push({nome, q:x.conta==='a corpo'?1:x.q, u:x.conta, p:x.p}); k=(l?'h:':'g:')+(dest.length-1);
  }
  wzAperta=null; wzSalva(); wzChiudiScheda(); wzMostraNuova(k);
}
/* il cliente */
function wzSetCliente(k, v){
  doc.cliente[k]=v;
  if(k==='nome'){
    const cn=wzEl('wzCliNoti'); if(cn) cn.innerHTML=wzCliNoti(v);
    const b=document.querySelector('#wz .q-tit b'); if(b) b.textContent=String(v).trim()||'Chi è il cliente?';
  }
  wzSalva();
}
function wzApriCliente(){
  const c=doc.cliente, poi=_wzDopo;
  wzFoglio(`<div class="wz-sh-head"><h3>${c.nome?'Il cliente':'Chi è il cliente?'}</h3><button type="button" class="q-x" data-sh="close" aria-label="Chiudi">${ico('x')}</button></div>
    <div class="wz-field"><label class="wz-lbl" for="wzNome">Nome e cognome</label><input class="wz-input" id="wzNome" data-cli="nome" value="${esc(c.nome)}" autocomplete="off" enterkeyhint="next"><div class="wz-chips" id="wzCliNoti">${c.nome?'':wzCliNoti('')}</div></div>
    <div class="wz-field"><label class="wz-lbl" for="wzInd">Indirizzo dei lavori</label><input class="wz-input" id="wzInd" data-cli="indirizzo" value="${esc(c.indirizzo)}" placeholder="Via, numero, città" autocomplete="off" enterkeyhint="next"></div>
    <div class="wz-row2">
      <div class="wz-field"><label class="wz-lbl" for="wzTel">Telefono</label><input class="wz-input" id="wzTel" type="tel" data-cli="tel" value="${esc(c.tel)}" autocomplete="off"></div>
      <div class="wz-field"><label class="wz-lbl" for="wzMail">Email</label><input class="wz-input" id="wzMail" type="email" data-cli="email" value="${esc(c.email)}" autocomplete="off" enterkeyhint="done"></div>
    </div>
    <button type="button" class="btn btn-primary btn-full" data-sh="close">${poi?'Vai avanti':'Fatto'}</button>`, 'cliente');
  _wzDopo=poi;
  const n=wzEl('wzNome'); if(n && !c.nome) setTimeout(()=>n.focus(),50);
}

/* ── i miei prezzi: una pagina dell'app, e un foglio la prima volta che si scelgono i lavori ── */
let _prNuovi={}, _prT=null;
const prezzoMio=id=> id in _prNuovi ? _prNuovi[id] : prNum(eMio(id) ? Store.loadListino()[id] : prezziListino()[id]);
const rigaMia=x=>({k:'l:'+x.id, senzaSpunta:true, stato:'on', nome:x.nome, sotto:x.u ? CONTA_IO[x.u][1].slice(2) : (eMio(x.id) ? SU_LBL[x.su] : (x.su==='battiscopa'?'al metro':'al m²')), val:`${euBreve(prezzoMio(x.id))} €`, prezzo:'cambia', v:prezzoMio(x.id), tipo:x.u==='a corpo'?'corpo':'prezzo', unita:x.u ? CONTA_IO[x.u][1] : euLav(x), campo:{lst:x.id},
  dopo:eMio(x.id) ? `<button type="button" class="wz-link-in togli" data-pm="togli" data-id="${x.id}">Togli dai miei prezzi</button>` : ''});
const mieiListino=()=>{ const l=Store.loadListino(); return mieiPuliti(l.miei).concat(manoPulite(l.mano)); };
const righePrezzi=v=>v.map(x=>rigaLav(rigaMia(x))).join('');
const prezziHTML=()=>`<div class="blocco">${righePrezzi(LAVORI_STD)}</div>`;
function renderPrezzi(){
  const el=wzEl('prezziContent'); if(!el) return;
  el.innerHTML=`${prezziHTML()}<div class="q-tit2 miei">Scritti da te</div><div class="blocco">${righePrezzi(mieiListino())}<button type="button" class="vo agg" data-pm="scrivi"><span class="vo-t">Scrivi un lavoro<span>lo ritrovi in ogni preventivo nuovo</span></span>${ico('piu')}</button></div>`;
  righTutti(el);
}
function wzApriListino(primaVolta){
  wzAperta=null;
  wzFoglio(`<div class="wz-sh-head"><h3>I tuoi prezzi</h3><button type="button" class="q-x" data-sh="close" aria-label="Chiudi">${ico('x')}</button></div>
    <p class="wz-lead">${primaVolta?'Una volta sola: controlla i prezzi dei lavori più usati. Li ritrovi in ogni preventivo e li cambi quando vuoi.':'Li ritrovi in ogni preventivo nuovo.'}</p>
    <div id="prezziFoglio" style="margin:0 -16px">${prezziHTML()}</div><button type="button" class="btn btn-primary btn-full" data-sh="close">Vanno bene</button>`, 'prezzi');
}
// Il prezzo si salva mentre lo si cambia; la bozza aperta lo segue, tranne dove era già stato cambiato apposta.
function prezzoCambia(id, v){ _prNuovi[id]=v; clearTimeout(_prT); _prT=setTimeout(prezziOra, 500); }
function prezziOra(){
  clearTimeout(_prT); const n=_prNuovi, k=Object.keys(n); if(!k.length) return; _prNuovi={};
  const l=Store.loadListino(), prima=prezziListino();
  k.forEach(id=>{ if(doc && (doc.stato||'bozza')==='bozza' && prNum(doc.prezzi[id])===prNum(prima[id])) doc.prezzi[id]=n[id]; l[id]=n[id]; });
  l._ok=1; Store.saveListino(l);
  if(doc && wzStep) wzSalva();
}
function prezziClick(e){
  const pm=e.target.closest('[data-pm]');
  if(pm){
    if(pm.dataset.pm==='scrivi'){ wzScrivi('listino'); return true; }
    prezziOra(); const l=Store.loadListino(), id=pm.dataset.id, via=a=>a.filter(x=>x.id!==id);
    l.miei=via(mieiPuliti(l.miei)); l.mano=via(manoPulite(l.mano)); delete l[id]; Store.saveListino(l); wzAperta=null; renderPrezzi(); return true;
  }
  const ap=e.target.closest('[data-apri^="l:"]'); if(!ap) return false;
  wzAperta= wzAperta===ap.dataset.apri ? null : ap.dataset.apri;
  const f=wzEl('prezziFoglio'), sh=wzEl('wzSheet');
  if(_wzFoglio==='prezzi' && f){ const y=sh.scrollTop; f.innerHTML=prezziHTML(); righTutti(f); sh.scrollTop=y; } else renderPrezzi();
  wzMostraAperta(); return true;
}
function prezziInput(e){
  const t=e.target, id=t.dataset.lst; if(!id) return false;
  prezzoCambia(id, prNum(t.value)); righDaCampo(t);
  const r=t.closest('.lv'), o=rigaMia(LAVORI_STD.concat(mieiListino()).find(x=>x.id===id)); if(r) r.querySelector('.lv-r').innerHTML=rigaTesta(o);
  return true;
}

/* ── eventi dei fogli ── */
function wzSheetInput(e){
  const t=e.target, d=t.dataset;
  if(prezziInput(e)) return;
  if(d.cli){ wzSetCliente(d.cli, t.value); return; }
  if(d.sc){
    if(d.sc==='nome'){ _scr.nome=t.value; wzEl('scErr').textContent=''; return; }
    _scr[d.sc]=prNum(t.value); if(d.sc==='p') righDaCampo(t); scrTot(); return;
  }
  if(d.smis){
    const l=wzLocMis(), kv=wzEl('mKv'); if(!l || !kv) return;
    kv.innerHTML=wzKv(locSup(Object.assign({}, l, {L:misNum(wzEl('mL').value), W:misNum(wzEl('mW').value), H:misNum(wzEl('mH').value)||doc.H||H_BASE})));
  }
}
function wzSheetClick(e){
  if(prezziClick(e)) return;
  const cn=e.target.closest('[data-clinoto]'); if(cn){ wzUsaCliente(cn.dataset.clinoto); const poi=_wzDopo; wzApriCliente(); _wzDopo=poi; return; }
  const sc=e.target.closest('[data-sc-conta]'); if(sc){ _scr.conta=sc.dataset.scConta; scrConto(); return; }
  const a=e.target.closest('[data-sh]'); if(!a) return;
  const act=a.dataset.sh;
  if(act==='close') wzChiudiScheda();
  else if(act==='salva-mis') wzSalvaMisure();
  else if(act==='scritto') wzScritto();
  else if(act==='nome'){
    const ti=document.querySelector('.wz-sh-title'); if(ti) ti.value=a.dataset.n;
    document.querySelectorAll('.wz-sheet .wz-chip').forEach(c=>c.classList.toggle('on', c===a));
    const L=wzEl('mL'); if(L && !L.value) L.focus();
  }
  else if(act==='firma-pdf'){ wzChiudiScheda(true); wzPdf(); }
  else if(act==='firma-link'){ wzChiudiScheda(true); Invio.prepara(); }
  else if(act==='impresa-ok') Invio.impresaOk();
  else if(act==='firma-qui'){
    wzChiudiScheda(true);
    if(!confermaControlli(doc)) return;
    if(!wzSalvaOra()) return;            // piano gratuito finito: si apre la finestra dell'abbonamento
    Firma.apri(doc);
  }
}

/* ── collegamento agli eventi (una volta sola) ── */
function wzInit(){
  const root=wzEl('wz'), sh=wzEl('wzSheet'), bg=wzEl('wzSheetBg'), pr=wzEl('prezziContent');
  if(!root || root._wz) return; root._wz=true;
  root.addEventListener('click', wzClick);
  root.addEventListener('input', wzInput);
  root.addEventListener('change', wzChange);
  root.addEventListener('keydown', wzKeydown);
  if(pr){ pr.addEventListener('click', prezziClick); pr.addEventListener('input', prezziInput); pr.addEventListener('keydown', wzKeydown); }
  if(sh){ sh.addEventListener('click', wzSheetClick); sh.addEventListener('input', wzSheetInput); }
  [root, pr, sh].forEach(righEventi);
  // i numeri si riscrivono da capo: toccando il campo si selezionano
  document.addEventListener('focusin', e=>{ const t=e.target; if(t && t.matches && t.matches('[data-rv],.wz-loc-m input,.wz-dims input')) setTimeout(()=>{ try{ t.select(); }catch(x){} }, 0); });
  if(bg) bg.addEventListener('click', e=>{ if(e.target===bg) wzChiudiScheda(); });
  // scheda misure: Invio (anche dal laser) passa alla casella dopo, poi salva
  if(sh) sh.addEventListener('keydown', e=>{
    if(e.key!=='Enter') return;
    if(e.target.matches && e.target.matches('[data-rv],[data-sc]')){ e.preventDefault(); e.target.blur(); return; }
    const dopo={mL:'mW', mW:'mH', wzNome:'wzInd', wzInd:'wzTel', wzTel:'wzMail'}[e.target.id];
    if(dopo){ e.preventDefault(); const n=wzEl(dopo); if(n) n.focus(); }
    else if(e.target.id==='mH'){ e.preventDefault(); wzSalvaMisure(); }
    else if(e.target.id==='wzMail') e.target.blur();
  });
  document.addEventListener('keydown', e=>{ if(e.key==='Escape' && _wzFoglio) wzChiudiScheda(); });
  let t=null; window.addEventListener('resize', ()=>{ clearTimeout(t); t=setTimeout(()=>{ if(!wzStep || _righ) return; wzPianta(); righTutti(root); }, 120); });
  window.addEventListener('pagehide', ()=>{ prezziOra(); if(doc && wzStep) wzSalvaOra(); });
}
