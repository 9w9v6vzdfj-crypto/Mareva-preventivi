// ══════════════════════════════════════════════════════════
//  PIANTA — il foglio di disegno, passo "Misure" del preventivo
//  Quattro attrezzi (muro, porta, finestra, gomma): linee col dito raddrizzate,
//  stanze riconosciute da sole, misure un muro alla volta (coi tasti grandi o
//  col laser), messa in scala, vista 3D. Il disegno vive in doc.pianta; nome e
//  misure di ogni stanza sono quelli del suo locale nel preventivo.
// ══════════════════════════════════════════════════════════
/* Anta di una porta tra i capi a e b del vano: e = cerniera, c = capo libero,
   l = punta dell'anta aperta. verso: bit 0 = cerniera dall'altra parte, bit 1 = apre dall'altro lato. */
function anta(o, a, b, verso){
  const v=verso||0, e= v&1 ? b : a, c= v&1 ? a : b, r=Math.hypot(b.x-a.x, b.y-a.y), k= v&2 ? -1 : 1;
  const l= o==='H' ? {x:e.x, y:e.y+k*r} : {x:e.x-k*r, y:e.y};
  return {e, c, l, r, orario:(c.x-e.x)*(l.y-e.y)-(c.y-e.y)*(l.x-e.x)>0};
}
// Dove scrivere il nome di una stanza: al centro o, se una porta o una misura lo coprirebbe, nel posto libero più vicino.
// (x,y) centro e w,h ingombro della scritta; rett = la stanza a rettangoli [x,y,largo,alto]; presi = riquadri [x0,y0,x1,y1]
function postoLibero(x, y, w, h, rett, presi){
  const comune=(X,Y,a,b,c,d)=>Math.max(0, Math.min(X+w/2,c)-Math.max(X-w/2,a))*Math.max(0, Math.min(Y+h/2,d)-Math.max(Y-h/2,b));
  const coperto=(X,Y)=>presi.reduce((s,o)=>s+comune(X,Y,o[0],o[1],o[2],o[3]),0);
  let best={x,y,sotto:coperto(x,y)}, costo=best.sotto*1e4; if(!costo || !rett.length) return best;
  const x0=Math.min(...rett.map(r=>r[0])), y0=Math.min(...rett.map(r=>r[1])), x1=Math.max(...rett.map(r=>r[0]+r[2])), y1=Math.max(...rett.map(r=>r[1]+r[3]));
  for(let i=0;i<=12;i++) for(let j=0;j<=12;j++){
    const X=x0+w/2+(x1-x0-w)*i/12, Y=y0+h/2+(y1-y0-h)*j/12;
    if(rett.reduce((s,r)=>s+comune(X,Y,r[0],r[1],r[0]+r[2],r[1]+r[3]),0)<w*h*.985) continue;
    const sotto=coperto(X,Y), c=sotto*1e4+Math.hypot(X-x,Y-y); if(c<costo){ costo=c; best={x:X,y:Y,sotto}; }
  }
  return best;
}
const Pianta=(function(){
  'use strict';
  const CELL = 12;                 // passo della griglia nel foglio (unità del disegno)
  const PPM = CELL*20;             // dopo "Metti in scala": 1 metro = 20 quadretti (1 quadretto = 5 cm)
  const NOMI = ['Soggiorno','Cucina','Camera','Cameretta','Bagno','Corridoio','Ingresso','Ripostiglio','Studio','Lavanderia'];
  const KEY_HELP = 'mv_pianta_help';

  const cv=document.getElementById('cv'), ctx=cv.getContext ? cv.getContext('2d') : null;
  const ov=document.getElementById('piantaOv');
  const $=id=>document.getElementById(id);
  const rowsEl=$('rows'), totalsEl=$('totals'), toastEl=$('toast');

  let W=0, H=0, dpr=1;
  let view={s:1, tx:0, ty:0};       // schermo = foglio × s + t
  let walls=[];                     // pareti dritte {x1,y1,x2,y2} nelle unità del foglio
  let roomsData=[];                 // collegamento stanza → locale del preventivo: {anchor:{gx,gy}, locId}
  let docRef=null, alChiudere=null, aperto=false;   // preventivo collegato
  let regions=[], grid=null;        // locali chiusi trovati sul foglio
  let hist=[], fut=[];              // stati precedenti (Annulla) e annullati (Ripeti)
  let inScala=false;                // il disegno rispecchia le misure inserite
  let chiudiAperture=true;          // vani porta tra spallette = chiusura del locale
  let virtuali=[];                  // chiusure "virtuali" dei vani (tratteggio)
  let angoli=[];                    // angoli quasi chiusi, completati in automatico
  let quote=[];                     // misure dei muri: {o:'H'|'V', c, a, b, val} (c = y o x del muro, a..b il tratto, val in metri)
  let infissi=[];                   // porte e finestre: {x,y,o,tipo,w,h,sill} (x,y sul muro; w,h,sill in metri)
  let troppoGrande=false;           // disegno troppo esteso per cercare i locali
  let spess=0;                      // spessore dei muri interni (m): le misure sono da muro a muro
  let tagli=[], tagliOk=[];         // muri obliqui che smussano un angolo: {x,y,dx,dy} (angolo, e quanto taglia sui due muri)
  let giro=null;                    // giro delle misure in corso: {saltati, loc, alt}
  let spans=null;                   // locId → lati della stanza prima della modifica in corso
  let perse=[];                     // stanze aperte o unite: se si richiudono, tornano con nome e lavori
  let avvisi=[];                    // misure che non tornano dopo la messa in scala
  let strumento='muro';             // attrezzo in mano: muro, porta, finestra, gomma
  const GOMMA=20;                   // quanto è larga la gomma (pixel)
  const ptrs=new Map();
  let drawing=null, gesture=null, gestureLock=false, erasing=null, panning=null;
  let ghost=null, lastTap=null, selRegion=-1, cursor=null, needDraw=false;
  let selWall=-1, flash=null, magnete=null;   // muro toccato, stanze appena chiuse, aggancio sotto il dito

  /* ── utilità ── */
  const f2=prF2, f1=prF1;
  const num=v=>misNum(v);          // metri; un intero è in centimetri (340) o millimetri (3400)
  // porte e finestre: 80 → 0,80 m (centimetri), 1200 → 1,20 m (millimetri)
  const numAp=v=>{ const n=prDec(v); return n>=500 ? n/1000 : (n>=10 ? n/100 : n); };
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const gs=v=>Math.round(v/CELL)*CELL;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const pathLen=p=>{ let s=0; for(let i=1;i<p.length;i++) s+=dist(p[i-1],p[i]); return s; };
  const norm=(a,b)=>({x1:Math.min(a.x,b.x), y1:Math.min(a.y,b.y), x2:Math.max(a.x,b.x), y2:Math.max(a.y,b.y)});
  const toWorld=p=>({x:(p.x-view.tx)/view.s, y:(p.y-view.ty)/view.s});
  const toScreen=p=>({x:p.x*view.s+view.tx, y:p.y*view.s+view.ty});
  function requestDraw(){ if(!needDraw){ needDraw=true; requestAnimationFrame(draw); } }

  /* ── il disegno vive nel preventivo (doc.pianta); i dati delle stanze nei suoi locali ── */
  const locDi=id=>docRef && docRef.locali.find(l=>l.id===id);
  let saveT=null;
  function saveSoon(){ clearTimeout(saveT); saveT=setTimeout(esporta, 250); }
  function carica(d){
    docRef=d;
    const p=(d && d.pianta) || {};
    walls=(Array.isArray(p.walls)?p.walls:[]).filter(w=>w && [w.x1,w.y1,w.x2,w.y2].every(Number.isFinite));
    roomsData=(Array.isArray(p.rooms)?p.rooms:[]).filter(r=>r && r.anchor).map(r=>({anchor:{gx:r.anchor.gx, gy:r.anchor.gy}, locId:r.locId}));
    infissi=(Array.isArray(p.infissi)?p.infissi:[]).map(f=>Object.assign({}, f));
    quote=(Array.isArray(p.quote)?p.quote:[]).filter(q=>q && (q.o==='H'||q.o==='V') && [q.c,q.a,q.b,q.val].every(Number.isFinite)).map(q=>Object.assign({}, q));
    infissi.forEach(f=>{ if(!f.id) f.id=nuovoIdInf(); });
    perse=(Array.isArray(p.perse)?p.perse:[]).filter(x=>x && x.anchor && x.loc); spans=null;
    tagli=(Array.isArray(p.tagli)?p.tagli:[]).filter(t=>t && [t.x,t.y,t.dx,t.dy].every(Number.isFinite) && t.dx && t.dy).map(t=>Object.assign({}, t));
    // i disegni nati prima dello spessore restano com'erano (0)
    spess= Number.isFinite(p.spess) ? p.spess : (walls.length ? 0 : .10); giro=null;
    inScala=!!p.inScala; chiudiAperture= p.chiudiAperture!==false;
    view=(p.view && [p.view.s,p.view.tx,p.view.ty].every(Number.isFinite)) ? Object.assign({},p.view) : {s:1,tx:0,ty:0};
    avvisi=[]; hist=[]; fut=[];
  }
  const nuovoIdInf=()=>'f'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const inRegione=an=>grid ? regionAt({x:(an.gx+.5)*CELL, y:(an.gy+.5)*CELL}) : -1;
  // Lati di ogni stanza collegata, nelle unità del foglio.
  const latiDi=r=>({xa:(r.minx+grid.gx0)*CELL, xb:(r.maxx+1+grid.gx0)*CELL, ya:(r.miny+grid.gy0)*CELL, yb:(r.maxy+1+grid.gy0)*CELL});
  const ASSI={L:{o:'H', a:'xa', b:'xb', c:['ya','yb']}, W:{o:'V', a:'ya', b:'yb', c:['xa','xb']}};
  function spanStanze(){ const m=new Map(); if(grid) regions.forEach(r=>{ if(r.data) m.set(r.data.locId, latiDi(r)); }); return m; }
  // Lavori scritti dentro un locale (per unire due stanze, e tornare indietro).
  const lavoriDi=l=>JSON.stringify({lav:l.lav, corpo:l.corpo, prezzi:l.prezzi, imp:l.imp, inf:l.inf, man:l.man, foto:l.foto||[], note:l.note});
  // Tolto il muro tra due stanze: i lavori della seconda passano a quella che resta.
  function unisci(h, l){
    l=JSON.parse(JSON.stringify(l));
    Object.keys(l.lav||{}).forEach(k=>{ if(l.lav[k]) h.lav[k]=true; });
    Object.keys(l.corpo||{}).forEach(k=>{ h.corpo[k]=(h.corpo[k]||0)+(l.corpo[k]||0); });
    h.prezzi=Object.assign({}, l.prezzi, h.prezzi);
    Object.keys(l.imp||{}).forEach(k=>{
      const x=l.imp[k], y=h.imp[k]; if(!x || !x.on || !y) return;
      if(y.on){ y.p=(y.p||0)+(x.p||0); y.nota=[y.nota,x.nota].filter(Boolean).join(', '); } else h.imp[k]=x;
    });
    h.inf=h.inf.concat(l.inf||[]); h.man=h.man.concat(l.man||[]);
    h.foto=(h.foto||[]).concat(l.foto||[]);
    h.note=[h.note,l.note].filter(x=>String(x||'').trim()).join('\n');
  }
  // Una stanza che si richiude dov'era ritrova il suo locale.
  function ritrova(r){
    let k=-1; perse.forEach((x,i)=>{ if(regions[inRegione(x.anchor)]===r && !locDi(x.loc.id)) k=i; });
    if(k<0) return null;
    const x=perse.splice(k,1)[0], l=x.loc, now=latiDi(r);
    ['L','W'].forEach(d=>{ const A=ASSI[d]; if(!x.span || x.span[A.a]!==now[A.a] || x.span[A.b]!==now[A.b]) l[d]=0; });
    const h=x.ospite && locDi(x.ospite.id);
    if(h && lavoriDi(h)===x.ospite.dopo) Object.assign(h, JSON.parse(x.ospite.prima));
    return l;
  }
  // Ogni stanza chiusa è un locale del preventivo: le nuove lo diventano subito;
  // quelle aperte o unite a un'altra escono dal preventivo (non restano "fantasmi").
  function collegaLocali(){
    if(!docRef || troppoGrande) return;
    const usati=new Set();
    regions.forEach(r=>{ if(r.data && locDi(r.data.locId)) usati.add(r.data.locId); });
    roomsData.forEach(d=>{
      const l=locDi(d.locId); if(!l || usati.has(l.id)) return;
      const ri=inRegione(d.anchor), h=ri>=0 && regions[ri].data && locDi(regions[ri].data.locId);
      const x={anchor:d.anchor, loc:JSON.parse(JSON.stringify(l)), span:(spans && spans.get(l.id))||null};
      if(h){ const prima=lavoriDi(h); unisci(h, l); x.ospite={id:h.id, prima, dopo:lavoriDi(h)}; }
      else if(!l.daPianta) return;         // locale scritto a mano: resta, "non nella pianta"
      perse.push(x); docRef.locali=docRef.locali.filter(y=>y!==l);
    });
    if(perse.length>30) perse=perse.slice(-30);
    regions.forEach(r=>{
      if(r.data && locDi(r.data.locId)) return;
      let l=ritrova(r);
      if(!l){
        const id=Math.max(0, ...docRef.locali.map(l=>l.id), ...perse.map(x=>x.loc.id))+1;
        l=conLavoriComuni(nuovoLocale(id,''), docRef); l.daPianta=true; l.auto={};
      }
      docRef.locali.push(l);
      const d={anchor:{gx:r.lc.gx, gy:r.lc.gy}, locId:l.id};
      roomsData=roomsData.filter(x=>!(x.anchor.gx===d.anchor.gx && x.anchor.gy===d.anchor.gy));
      roomsData.push(d); r.data=vista(d); usati.add(l.id);
    });
    roomsData=roomsData.filter(d=>usati.has(d.locId) && regions.some(r=>r.data && r.data.ref===d));
    docRef.locali=docRef.locali.filter(l=>usati.has(l.id) || !l.daPianta || locMisurato(l) || locRighe(l,docRef.prezzi).length || (l.foto||[]).length || String(l.note||'').trim());
    docRef.locali.forEach(l=>{ l.inPianta=usati.has(l.id); if(!l.inPianta) delete l.forma; });
    impostaForma();
    // ordine dei locali = ordine delle stanze sulla pianta (dall'alto a sinistra)
    const ord=new Map(regions.map((r,i)=>[r.data && r.data.locId, i]));
    docRef.locali.sort((a,b)=>(ord.has(a.id)?ord.get(a.id):1e6)-(ord.has(b.id)?ord.get(b.id):1e6));
    // porte e finestre disegnate → infissi del locale, senza prezzo: entrano nei lavori solo se
    // nel preventivo gli si dà un prezzo (prezzo e aperture scelti lì restano)
    const TIPO={porta:'porta', finestra:'finestra', portafinestra:'portafinestra'};
    docRef.locali.forEach(l=>{ l.dedExtra=0; l.dedP=0; });
    const vivi=new Set(), noti=new Map();
    docRef.locali.forEach(l=>l.inf.forEach(x=>{ if(x.pid && (!noti.has(x.pid) || prNum(x.prezzo))) noti.set(x.pid, x); }));
    infissi.forEach(f=>{
      if(!muroDi(f)) return;
      const lati=latiInfisso(f).map(ri=>regions[ri].data && locDi(regions[ri].data.locId)).filter(Boolean);
      if(!lati.length) return;
      const area=f.w*f.h;
      if(!TIPO[f.tipo]){ lati.forEach(l=>{ l.dedExtra+=area; l.dedP+=f.w; }); return; }   // vano: solo superficie
      const own=lati[0]; vivi.add(f.id);
      lati.slice(1).forEach(l=>{ l.dedExtra+=area; if(f.tipo!=='finestra') l.dedP+=f.w; });
      docRef.locali.forEach(l=>{ if(l!==own) l.inf=l.inf.filter(x=>x.pid!==f.id); });
      let x=own.inf.find(x=>x.pid===f.id);
      if(!x){ x=noti.get(f.id); if(!x){ x=nuovoInfisso(TIPO[f.tipo]); x.pid=f.id; x.prezzo=0; } own.inf.push(x); }
      if(x.tipo!==TIPO[f.tipo]){ const n=nuovoInfisso(TIPO[f.tipo]); x.tipo=n.tipo; x.ante=n.ante; }
      x.lung=Math.round(f.w*1000); x.alt=Math.round(f.h*1000);
    });
    docRef.locali.forEach(l=>{ l.inf=l.inf.filter(x=>!x.pid || vivi.has(x.pid)); l.dedExtra=Math.round(l.dedExtra*1e4)/1e4; });
  }
  // Forma delle stanze non rettangolari: il pavimento toglie la parte che manca.
  function impostaForma(){
    regions.forEach(r=>{ const l=r.data && locDi(r.data.locId); if(!l) return; const f=formaRegione(r); if(f.a<0.999 || f.p>1.001) l.forma={a:f.a, p:f.p}; else delete l.forma; });
  }
  /* ── MISURE SCRITTE E MISURE RICAVATE ──
     l.auto = {L,W}: true se quel lato arriva dalle misure dei muri. I lati
     ricavati si ricalcolano a ogni modifica e non fanno mai da vincolo:
     correggendo un muro, la stanza lo segue. */
  function migraAuto(){
    if(!docRef || !grid) return;
    let dq=null, fatto=false;
    regions.forEach(r=>{
      const l=r.data && locDi(r.data.locId); if(!l || l.auto) return;
      dq=dq||distanzeNote(true);
      const s=latiDi(r), vL=dq.x(s.xa,s.xb), vW=dq.y(s.ya,s.yb), t=spess;
      l.auto={L:l.L>0 && vL!=null && Math.abs(vL-t-l.L)<.011, W:l.W>0 && vW!=null && Math.abs(vW-t-l.W)<.011};
      fatto=true;
    });
    if(fatto) ricalcola();
  }
  // Stanza divisa, unita o allargata: la misura scritta per il lato vecchio non
  // vale più per lei, ma resta vera per quel tratto di muro.
  function salvaMisureVecchie(){
    if(!spans || !grid) return;
    const ora=spanStanze();
    spans.forEach((v,id)=>{
      const l=locDi(id), n=ora.get(id); if(!l) return;
      ['L','W'].forEach(d=>{
        const A=ASSI[d], a=v[A.a], b=v[A.b];
        if(!(l[d]>0) || (n && n[A.a]===a && n[A.b]===b)) return;
        if(!(l.auto||{})[d] && !quoteValide().some(q=>q.o===A.o && q.a===a && q.b===b)){
          const q=A.c.map(k=>({o:A.o, c:v[k], a, b, n:2, val:l[d]})).find(quotaValida);
          if(q) quote.push(q);
        }
        if(n){ l[d]=0; if(l.auto) l.auto[d]=false; }
      });
    });
  }
  // Dopo ogni modifica: stanze, locali, misure ricavate, superfici. Ritorna le stanze compilate.
  function aggiornaModello(){
    ricalcola();
    if(!docRef || troppoGrande) return [];
    migraAuto(); salvaMisureVecchie(); collegaLocali();
    ricalcola();
    const fatti=compilaDaQuote();
    ricalcola(); impostaForma();
    spans=spanStanze();
    return fatti;
  }
  // Una misura scritta nella scheda della stanza vale anche per i muri lunghi quanto la stanza.
  function fissa(r, l, assi){
    const s=latiDi(r), anche=[]; l.auto=l.auto||{};
    ['L','W'].forEach(d=>{
      if(!assi[d]) return;
      const A=ASSI[d]; l.auto[d]=false;
      if(!(l[d]>0)) return;
      quote.forEach(q=>{ if(q.o===A.o && q.a===s[A.a] && q.b===s[A.b]) q.val=l[d]; });
      // stanza tra gli stessi due muri: quel lato è lo stesso
      regions.forEach(x=>{
        const y=x!==r && x.data && locDi(x.data.locId), t=latiDi(x);
        if(y && y[d]>0 && t[A.a]===s[A.a] && t[A.b]===s[A.b] && Math.abs(y[d]-l[d])>TOLL_MISURE){ y[d]=l[d]; anche.push(y.nome||'un\'altra stanza'); }
      });
    });
    return anche;
  }
  function esporta(){
    clearTimeout(saveT);
    if(!docRef) return;
    collegaLocali();
    docRef.pianta={walls, rooms:roomsData, infissi, quote, tagli, perse, spess, inScala, chiudiAperture, view, anteprima:anteprima()};
    if(alChiudere && alChiudere.cambio) alChiudere.cambio();
  }
  // Una stanza a rettangoli: le righe di quadretti uguali messe insieme.
  function rettangoli(r, i){
    if(r.rett) return r.rett;
    const rect=[];
    for(const u of (grid?grid.runs:[]).filter(u=>u.r===i).sort((a,b)=>(a.x-b.x)||(a.w-b.w)||(a.y-b.y))){
      const p=rect[rect.length-1];
      if(p && p[0]===u.x && p[2]===u.w && p[1]+p[3]===u.y) p[3]+=CELL; else rect.push([u.x,u.y,u.w,CELL]);
    }
    return r.rett=rect;
  }
  // Disegno "da stampa": muri, stanze come rettangoli, infissi.
  function anteprima(){
    const tutti=walls.concat(angoli);
    if(!tutti.length) return null;
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const w of tutti){ x0=Math.min(x0,w.x1); y0=Math.min(y0,w.y1); x1=Math.max(x1,w.x2); y1=Math.max(y1,w.y2); }
    const stanze=regions.map((r,i)=>{
      return {locId:r.data?r.data.locId:null, rect:rettangoli(r,i), lx:(r.lc.gx+.5)*CELL, ly:(r.lc.gy+.5)*CELL,
              w:(r.maxx-r.minx+1)*CELL, h:(r.maxy-r.miny+1)*CELL};
    });
    // con una misura sbagliata (un muro di 100 m) porte e finestre restano comunque riconoscibili
    const K=metriPerUnita(), minimo=Math.max(x1-x0,y1-y0)/80;
    const inf=infissi.filter(f=>muroDi(f)).map(f=>({tipo:f.tipo, o:f.o, x:f.x, y:f.y, half:Math.max(f.w/2/K, minimo), v:f.verso||0}));
    const qt=quoteValide().map(q=>Object.assign({d:false},q)).concat(dedotte.map(q=>Object.assign({d:true},q)))
      .map(q=>({o:q.o, x:q.o==='H'?(q.a+q.b)/2:q.c, y:q.o==='H'?q.c:(q.a+q.b)/2, txt:f2(q.val)+' m', d:q.d}));
    return {box:[x0,y0,x1,y1], muri:muriVisti().map(w=>[w.x1,w.y1,w.x2,w.y2]), vani:virtuali.map(w=>[w.x1,w.y1,w.x2,w.y2]), stanze, inf, quote:qt, inScala, cell:CELL};
  }

  /* ── annulla ── */
  const stato=()=>JSON.stringify({walls, roomsData, inScala, infissi, quote, tagli, perse, spess, chiudiAperture, locs: docRef ? docRef.locali : []});
  function bottoniStoria(){ $('btnUndo').disabled=!hist.length; $('btnRedo').disabled=!fut.length; }
  function snapshot(){
    hist.push(stato());
    if(hist.length>60) hist.shift();
    fut=[]; bottoniStoria();
  }
  function ripristina(str){
    const s=JSON.parse(str), scalaCambia= !!s.inScala!==inScala;
    chiudiNomi();
    walls=s.walls; roomsData=s.roomsData; inScala=!!s.inScala; infissi=s.infissi||[]; quote=s.quote||[]; tagli=s.tagli||[]; avvisi=[];
    perse=s.perse||[]; spans=null; spess=s.spess||0; chiudiAperture=s.chiudiAperture!==false; 
    if(docRef) docRef.locali=s.locs||[];
    chiudiPop(); bottoniStoria(); aggiorna();
    if(scalaCambia && walls.length) inquadra(false);
  }
  function undo(){
    if(!hist.length){ toast('Niente da annullare'); return; }
    fut.push(stato()); ripristina(hist.pop()); toast('Annullato', 1000);
  }
  function redo(){
    if(!fut.length){ toast('Niente da ripetere'); return; }
    hist.push(stato()); ripristina(fut.pop()); toast('Ripetuto', 1000);
  }

  /* ── semplificazione del tratto (Ramer–Douglas–Peucker) ── */
  function perp(p,a,b){
    const dx=b.x-a.x, dy=b.y-a.y, L=Math.hypot(dx,dy);
    if(L<1e-6) return dist(p,a);
    return Math.abs(dy*p.x-dx*p.y+b.x*a.y-b.y*a.x)/L;
  }
  function rdp(pts,eps){
    if(pts.length<3) return pts.slice();
    let dmax=0, idx=0; const a=pts[0], b=pts[pts.length-1];
    for(let i=1;i<pts.length-1;i++){ const d=perp(pts[i],a,b); if(d>dmax){ dmax=d; idx=i; } }
    if(dmax>eps){ const l=rdp(pts.slice(0,idx+1),eps), r=rdp(pts.slice(idx),eps); return l.slice(0,-1).concat(r); }
    return [a,b];
  }

  /* ── aggancio alle pareti esistenti (soglie in pixel di schermo) ── */
  function snapCoord(g, tol){
    // 1° tentativo: pareti parallele vicine e affiancate; 2° tentativo: pareti sulla
    // stessa linea anche se lontane (allineamento, es. spallette di un vano porta)
    for(const vicino of [true,false]){
      let best=null, bd=tol;
      for(const w of walls){
        if(g.o==='H' && w.y1===w.y2){
          if(vicino && (w.x2<g.mn-tol || w.x1>g.mx+tol)) continue;
          const d=Math.abs(w.y1-g.c); if(d<bd){ bd=d; best=w.y1; }
        } else if(g.o==='V' && w.x1===w.x2){
          if(vicino && (w.y2<g.mn-tol || w.y1>g.mx+tol)) continue;
          const d=Math.abs(w.x1-g.c); if(d<bd){ bd=d; best=w.x1; }
        }
      }
      if(best!==null) return best;
    }
    return gs(g.c);
  }

  /* ── VANI PORTA E SPALLETTE ──
     Un'estremità "libera" (che non tocca altre pareti) è una spalletta.
     - Due spallette una di fronte all'altra, sulla stessa linea o quasi: il vano
       tra loro chiude il locale.
     - Una spalletta da sola si prolunga fino alla parete che ha davanti, se il
       varco è più corto della spalletta stessa.
     Le chiusure sono "virtuali": servono a riconoscere i locali e si vedono tratteggiate. */
  function contiene(w,p){
    return w.x1===w.x2 ? (p.x===w.x1 && p.y>=w.y1 && p.y<=w.y2)
                       : (p.y===w.y1 && p.x>=w.x1 && p.x<=w.x2);
  }
  function aperture(){
    const TOL=CELL*4;
    const liberi=[];
    walls.forEach((w,i)=>{
      const hor=w.y1===w.y2, len=hor?w.x2-w.x1:w.y2-w.y1;
      [{p:{x:w.x1,y:w.y1}, d:hor?{x:-1,y:0}:{x:0,y:-1}}, {p:{x:w.x2,y:w.y2}, d:hor?{x:1,y:0}:{x:0,y:1}}].forEach(e=>{
        if(!walls.some((o,j)=>j!==i && contiene(o,e.p))) liberi.push({p:e.p, d:e.d, len});
      });
    });
    const usati=new Set(), out=[], angoli=[];
    // 0) ANGOLI QUASI CHIUSI: un'estremità orizzontale e una verticale vicine
    //    (le linee spesse sembrano toccarsi anche quando c'è un piccolo varco)
    const TOLA=CELL*3;
    liberi.forEach((a,ia)=>{
      if(usati.has(ia)) return;
      let best=-1, bd=Infinity;
      liberi.forEach((b,ib)=>{
        if(ib===ia || usati.has(ib)) return;
        const aH=a.d.y===0, bH=b.d.y===0; if(aH===bH) return;
        const H=aH?a:b, V=aH?b:a;
        const dh=Math.abs(V.p.x-H.p.x), dv=Math.abs(H.p.y-V.p.y);
        if(dh>TOLA || dv>TOLA) return;
        if(dh+dv<bd){ bd=dh+dv; best=ib; }
      });
      if(best<0) return;
      usati.add(ia); usati.add(best);
      const b=liberi[best], H=a.d.y===0?a:b, V=a.d.y===0?b:a, k={x:V.p.x, y:H.p.y};
      angoli.push(norm(H.p,k), norm(k,V.p));
    });
    liberi.forEach((a,ia)=>{
      if(usati.has(ia)) return;
      const ver=a.d.x===0;
      let best=-1, bg=Infinity;
      liberi.forEach((b,ib)=>{
        if(ib===ia || usati.has(ib)) return;
        if(a.d.x!==-b.d.x || a.d.y!==-b.d.y) return;
        const gap= ver ? (b.p.y-a.p.y)*a.d.y : (b.p.x-a.p.x)*a.d.x;
        const off= ver ? Math.abs(b.p.x-a.p.x) : Math.abs(b.p.y-a.p.y);
        if(gap<=0 || off>TOL || gap>=bg) return;
        const lo= ver?Math.min(a.p.y,b.p.y):Math.min(a.p.x,b.p.x), hi= ver?Math.max(a.p.y,b.p.y):Math.max(a.p.x,b.p.x);
        const c0= ver?Math.min(a.p.x,b.p.x):Math.min(a.p.y,b.p.y), c1= ver?Math.max(a.p.x,b.p.x):Math.max(a.p.y,b.p.y);
        const traversa=walls.some(w=> ver
          ? (w.y1===w.y2 && w.y1>lo && w.y1<hi && w.x1<=c1 && w.x2>=c0)
          : (w.x1===w.x2 && w.x1>lo && w.x1<hi && w.y1<=c1 && w.y2>=c0));
        if(traversa) return;
        best=ib; bg=gap;
      });
      if(best<0) return;
      usati.add(ia); usati.add(best);
      const b=liberi[best];
      if(ver){
        if(a.p.x===b.p.x) out.push(norm(a.p,b.p));
        else { const m=gs((a.p.y+b.p.y)/2); out.push(norm(a.p,{x:a.p.x,y:m}), norm({x:a.p.x,y:m},{x:b.p.x,y:m}), norm({x:b.p.x,y:m},b.p)); }
      } else {
        if(a.p.y===b.p.y) out.push(norm(a.p,b.p));
        else { const m=gs((a.p.x+b.p.x)/2); out.push(norm(a.p,{x:m,y:a.p.y}), norm({x:m,y:a.p.y},{x:m,y:b.p.y}), norm({x:m,y:b.p.y},b.p)); }
      }
    });
    liberi.forEach((a,ia)=>{
      if(usati.has(ia)) return;
      let hit=null, bd=Infinity;
      for(const w of walls){
        if(a.d.x===0){
          if(w.y1!==w.y2 || a.p.x<w.x1 || a.p.x>w.x2) continue;
          const g=(w.y1-a.p.y)*a.d.y; if(g>0 && g<bd){ bd=g; hit={x:a.p.x, y:w.y1}; }
        } else {
          if(w.x1!==w.x2 || a.p.y<w.y1 || a.p.y>w.y2) continue;
          const g=(w.x1-a.p.x)*a.d.x; if(g>0 && g<bd){ bd=g; hit={x:w.x1, y:a.p.y}; }
        }
      }
      if(hit && bd<=a.len) out.push(norm(a.p,hit));
    });
    const ok=w=>w.x1!==w.x2 || w.y1!==w.y2;
    return {porte:out.filter(ok), angoli:angoli.filter(ok)};
  }
  function snapEnd(p, o, tol){
    let best=null, bd=tol;
    for(const w of walls){
      if(o==='H' && w.x1===w.x2 && p.y>=w.y1-CELL/2 && p.y<=w.y2+CELL/2){
        const d=Math.abs(w.x1-p.x); if(d<bd){ bd=d; best={x:w.x1, y:p.y}; }
      } else if(o==='V' && w.y1===w.y2 && p.x>=w.x1-CELL/2 && p.x<=w.x2+CELL/2){
        const d=Math.abs(w.y1-p.y); if(d<bd){ bd=d; best={x:p.x, y:w.y1}; }
      }
    }
    return best||p;
  }
  const isect=(a,b)=> a.o==='H' ? {x:b.c, y:a.c} : {x:a.c, y:b.c};

  /* ── dallo schizzo a pareti dritte ── */
  let obliqui=[];                    // tratti obliqui trovati nell'ultimo schizzo
  function correggi(raw){
    const s=view.s;
    const simp=rdp(raw, 9/s);
    if(simp.length<2) return [];
    const segs=[];
    for(let i=0;i<simp.length-1;i++){
      const a=simp[i], b=simp[i+1], dx=b.x-a.x, dy=b.y-a.y;
      segs.push({a,b,len:Math.hypot(dx,dy),o:Math.abs(dx)>=Math.abs(dy)?'H':'V'});
    }
    for(let i=0;i<segs.length;i++) if(segs[i].len*s<16 && segs.length>1) segs[i].o = i>0 ? segs[i-1].o : segs[i+1].o;
    obliqui=[];
    for(let i=1;i<segs.length-1;i++){
      const g=segs[i]; if(g.len*s<30 || dritto(g.a,g.b) || segs[i-1].o===segs[i+1].o || !dritto(segs[i-1].a,segs[i-1].b) || !dritto(segs[i+1].a,segs[i+1].b)) continue;
      g.obl=true; obliqui.push([g.a,g.b]);
    }
    let m=[];
    for(const sg of segs) if(!sg.obl){ const last=m[m.length-1]; if(last && last.o===sg.o) last.parts.push(sg); else m.push({o:sg.o, parts:[sg]}); }
    m.forEach(g=>{
      let sw=0, sc=0, mn=Infinity, mx=-Infinity;
      for(const p of g.parts){
        const w=p.len||1, c= g.o==='H' ? (p.a.y+p.b.y)/2 : (p.a.x+p.b.x)/2;
        sw+=w; sc+=c*w;
        const e1= g.o==='H'?p.a.x:p.a.y, e2= g.o==='H'?p.b.x:p.b.y;
        mn=Math.min(mn,e1,e2); mx=Math.max(mx,e1,e2);
      }
      g.c=sc/sw; g.mn=mn; g.mx=mx;
    });
    const start=raw[0], end=raw[raw.length-1], tot=pathLen(raw);
    const closed = tot*s>90 && m.length>=2 && dist(start,end)*s < Math.max(30, 0.12*tot*s);
    if(closed){
      if(m.length>1 && m[0].o===m[m.length-1].o){
        const f=m[0], l=m.pop(), wf=(f.mx-f.mn)||1, wl=(l.mx-l.mn)||1;
        f.c=(f.c*wf+l.c*wl)/(wf+wl); f.mn=Math.min(f.mn,l.mn); f.mx=Math.max(f.mx,l.mx);
      }
      if(m.length<4){
        let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
        raw.forEach(p=>{ x0=Math.min(x0,p.x); y0=Math.min(y0,p.y); x1=Math.max(x1,p.x); y1=Math.max(y1,p.y); });
        m=[{o:'H',c:y0,mn:x0,mx:x1},{o:'V',c:x1,mn:y0,mx:y1},{o:'H',c:y1,mn:x0,mx:x1},{o:'V',c:x0,mn:y0,mx:y1}];
      }
    }
    const tolPar=Math.max(CELL*1.2, 20/s), tolEnd=Math.max(CELL*1.5, 24/s);
    m.forEach(g=>{ g.c=snapCoord(g, tolPar); });
    let P=[];
    if(closed){
      const n=m.length;
      for(let i=0;i<n;i++) P.push(isect(m[(i-1+n)%n], m[i]));
      P.push(P[0]);
    } else {
      const n=m.length, g0=m[0], gl=m[n-1];
      P.push(g0.o==='H' ? {x:start.x, y:g0.c} : {x:g0.c, y:start.y});
      for(let i=1;i<n;i++) P.push(isect(m[i-1], m[i]));
      P.push(gl.o==='H' ? {x:end.x, y:gl.c} : {x:gl.c, y:end.y});
      P[0]=snapEnd(P[0], g0.o, tolEnd);
      P[P.length-1]=snapEnd(P[P.length-1], gl.o, tolEnd);
    }
    P=P.map(p=>({x:gs(p.x), y:gs(p.y)}));
    const out=[];
    for(let i=0;i<P.length-1;i++){
      const a=P[i], b=P[i+1];
      if(a.x===b.x && a.y===b.y) continue;
      if(a.x!==b.x && a.y!==b.y) continue;
      out.push(norm(a,b));
    }
    // un tratto troppo corto (tocco strisciato) non diventa una parete
    const lungh=out.reduce((t,w)=>t+(w.x2-w.x1)+(w.y2-w.y1),0);
    return lungh>=CELL*2 ? out : [];
  }

  /* ── pareti spezzate agli incroci (gomma precisa) e senza doppioni ── */
  /* ── CODINE OLTRE GLI ANGOLI ──
     Col dito si va spesso un po' oltre l'angolo: resta un pezzetto di muro con
     un'estremità libera che prosegue dritto oltre un incrocio. Si toglie se è
     corto (maxLen) e se all'incrocio c'è il suo proseguimento più UN solo muro
     di traverso (angolo o T). Le spallette (pezzi di traverso) non si toccano. */
  function tagliaCode(list, maxLen){
    const tocca=(w,pt)=>list.some(o=>o!==w && contiene(o,pt));
    const cand=list.filter(w=>{
      if((w.x2-w.x1)+(w.y2-w.y1)>maxLen) return false;
      return tocca(w,{x:w.x1,y:w.y1}) !== tocca(w,{x:w.x2,y:w.y2});   // un capo libero, l'altro attaccato
    });
    if(!cand.length) return list;
    const togli=new Set();
    for(const w of cand){
      const hor=w.y1===w.y2, a={x:w.x1,y:w.y1}, b={x:w.x2,y:w.y2};
      const J= tocca(w,a) ? a : b;
      const altri=list.filter(o=>o!==w && contiene(o,J));
      const proseguimento=altri.some(o=>(o.y1===o.y2)===hor && (hor ? (o.x1===J.x||o.x2===J.x) : (o.y1===J.y||o.y2===J.y)));
      const traverso=altri.filter(o=>(o.y1===o.y2)!==hor && !cand.includes(o));
      if(proseguimento && traverso.length===1) togli.add(w);
    }
    return togli.size ? list.filter(w=>!togli.has(w)) : list;
  }
  function sistemaPareti(list){
    const out=[];
    for(const w of list){
      const hor=w.y1===w.y2, cuts=[];
      for(const o of list){
        if(o===w) continue;
        if(hor){
          if(o.x1===o.x2){ if(o.x1>w.x1 && o.x1<w.x2 && w.y1>=o.y1 && w.y1<=o.y2) cuts.push(o.x1); }
          else if(o.y1===w.y1){ [o.x1,o.x2].forEach(v=>{ if(v>w.x1 && v<w.x2) cuts.push(v); }); }
        } else {
          if(o.y1===o.y2){ if(o.y1>w.y1 && o.y1<w.y2 && w.x1>=o.x1 && w.x1<=o.x2) cuts.push(o.y1); }
          else if(o.x1===w.x1){ [o.y1,o.y2].forEach(v=>{ if(v>w.y1 && v<w.y2) cuts.push(v); }); }
        }
      }
      const c=[...new Set(cuts)].sort((a,b)=>a-b).concat([hor?w.x2:w.y2]);
      let prev=hor?w.x1:w.y1;
      for(const v of c){ if(v>prev) out.push(hor?{x1:prev,y1:w.y1,x2:v,y2:w.y1}:{x1:w.x1,y1:prev,x2:w.x1,y2:v}); prev=v; }
    }
    const seen=new Set();
    return out.filter(w=>{ const k=w.x1+','+w.y1+','+w.x2+','+w.y2; if(seen.has(k)) return false; seen.add(k); return true; });
  }

  function spezzaSuVani(list, vani){
    const punti=vani.flatMap(v=>[{x:v.x1,y:v.y1,h:v.y1===v.y2},{x:v.x2,y:v.y2,h:v.y1===v.y2}]);
    const out=[];
    for(const w of list){
      const hor=w.y1===w.y2;
      const cuts=[...new Set(punti.filter(p=>p.h!==hor && (hor ? p.y===w.y1 && p.x>w.x1 && p.x<w.x2 : p.x===w.x1 && p.y>w.y1 && p.y<w.y2)).map(p=>hor?p.x:p.y))].sort((a,b)=>a-b);
      if(!cuts.length){ out.push(w); continue; }
      let prev=hor?w.x1:w.y1;
      for(const v of cuts.concat([hor?w.x2:w.y2])){ out.push(hor?{x1:prev,y1:w.y1,x2:v,y2:w.y1}:{x1:w.x1,y1:prev,x2:w.x1,y2:v}); prev=v; }
    }
    return out;
  }

  /* ── riconoscimento dei locali (zone chiuse), su una griglia che segue il disegno ── */
  function ricalcola(){
    regions=[]; grid=null; troppoGrande=false; tagliOk=[];
    let ap = walls.length ? aperture() : {porte:[], angoli:[]};
    // un vano aperto (linea tratteggiata) che arriva in mezzo a un muro lo
    // divide in due pezzi: così si può misurare anche il pezzo di una stanza sola
    if(ap.porte.length){ const sp=spezzaSuVani(walls, ap.porte); if(sp.length!==walls.length){ walls=sp; ap=aperture(); } }
    angoli = ap.angoli;                       // gli angoli quasi chiusi si chiudono sempre
    virtuali = chiudiAperture ? ap.porte : [];
    if(!walls.length) return;
    const tutte=walls.concat(angoli, virtuali);
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const w of tutte){ x0=Math.min(x0,w.x1); y0=Math.min(y0,w.y1); x1=Math.max(x1,w.x2); y1=Math.max(y1,w.y2); }
    const gx0=Math.floor(x0/CELL)-1, gy0=Math.floor(y0/CELL)-1;
    const cols=Math.ceil(x1/CELL)+1-gx0, rows=Math.ceil(y1/CELL)+1-gy0;
    if(cols*rows>2500000){ troppoGrande=true; return; }
    const n=cols*rows;
    const hB=new Uint8Array((rows+1)*cols), vB=new Uint8Array(rows*(cols+1));
    for(const w of tutte){
      if(w.y1===w.y2){
        const ly=Math.round(w.y1/CELL)-gy0;
        for(let gx=Math.round(w.x1/CELL)-gx0; gx<Math.round(w.x2/CELL)-gx0; gx++) hB[ly*cols+gx]=1;
      } else {
        const lx=Math.round(w.x1/CELL)-gx0;
        for(let gy=Math.round(w.y1/CELL)-gy0; gy<Math.round(w.y2/CELL)-gy0; gy++) vB[gy*(cols+1)+lx]=1;
      }
    }
    const seen=new Int32Array(n).fill(-1), q=new Int32Array(n), found=[];
    for(let s=0;s<n;s++){
      if(seen[s]!==-1) continue;
      const id=found.length; let head=0, tail=0; q[tail++]=s; seen[s]=id;
      const cells=[]; let outside=false, sx=0, sy=0, minx=1e9, miny=1e9, maxx=-1, maxy=-1;
      while(head<tail){
        const c=q[head++], gx=c%cols, gy=(c/cols)|0;
        cells.push(c); sx+=gx; sy+=gy;
        if(gx<minx)minx=gx; if(gx>maxx)maxx=gx; if(gy<miny)miny=gy; if(gy>maxy)maxy=gy;
        if(gx===0||gy===0||gx===cols-1||gy===rows-1) outside=true;
        if(gx+1<cols && !vB[gy*(cols+1)+gx+1] && seen[c+1]===-1){ seen[c+1]=id; q[tail++]=c+1; }
        if(gx>0 && !vB[gy*(cols+1)+gx] && seen[c-1]===-1){ seen[c-1]=id; q[tail++]=c-1; }
        if(gy+1<rows && !hB[(gy+1)*cols+gx] && seen[c+cols]===-1){ seen[c+cols]=id; q[tail++]=c+cols; }
        if(gy>0 && !hB[gy*cols+gx] && seen[c-cols]===-1){ seen[c-cols]=id; q[tail++]=c-cols; }
      }
      found.push({cells, outside, cx:sx/cells.length, cy:sy/cells.length, minx, miny, maxx, maxy});
    }
    const keep=[]; found.forEach((r,i)=>{ if(!r.outside && r.cells.length>=6) keep.push(i); });
    keep.sort((a,b)=>(found[a].miny-found[b].miny)||(found[a].minx-found[b].minx));
    const map=new Int32Array(found.length).fill(-1);
    keep.forEach((fi,ri)=>{ map[fi]=ri; });
    regions=keep.map(fi=>found[fi]);
    const cellRegion=new Int32Array(n);
    for(let c=0;c<n;c++) cellRegion[c]=map[seen[c]];
    // campiture precalcolate a strisce (il disegno resta fluido anche con piante grandi)
    const runs=[];
    grid={gx0, gy0, cols, rows, cellRegion, runs};
    tagliOk=tagli.map(validaTaglio).filter(Boolean);
    let tinta=cellRegion;
    if(tagliOk.length){                              // oltre il muro obliquo non è più quella stanza
      tinta=cellRegion.slice();
      tagliOk.forEach(({t,r,r2})=>{ for(const c of regions[r].cells){
        const u=((c%cols+gx0+.5)*CELL-t.x)/t.dx, v=((((c/cols)|0)+gy0+.5)*CELL-t.y)/t.dy;
        if(u>0 && v>0 && u+v<1) tinta[c]=r2;
      } });
    }
    for(let gy=0;gy<rows;gy++){
      let gx=0;
      while(gx<cols){
        const r=tinta[gy*cols+gx];
        if(r<0){ gx++; continue; }
        let e=gx; while(e<cols && tinta[gy*cols+e]===r) e++;
        runs.push({x:(gx+gx0)*CELL, y:(gy+gy0)*CELL, w:(e-gx)*CELL, r});
        gx=e;
      }
    }
    regions.forEach(r=>{
      let best=r.cells[0], bd=Infinity;
      for(const c of r.cells){ const d=(c%cols-r.cx)**2+(((c/cols)|0)-r.cy)**2; if(d<bd){ bd=d; best=c; } }
      r.lc={gx:best%cols+gx0, gy:((best/cols)|0)+gy0};
      r.data=null;
    });
    for(const d of roomsData){
      const lx=d.anchor.gx-gx0, ly=d.anchor.gy-gy0;
      if(lx<0||ly<0||lx>=cols||ly>=rows || !locDi(d.locId)) continue;
      const ri=cellRegion[ly*cols+lx];
      if(ri>=0 && !regions[ri].data) regions[ri].data=vista(d);
    }
    // porte e finestre: la loro superficie si toglie dalle pareti dei locali su
    // ciascun lato del muro (una porta tra due stanze conta per entrambe)
    calcolaDedotte();
    calcolaSuggeriti();
    regions.forEach(r=>{ r.ded=0; r.nInf=0; });
    for(const f of infissi){
      if(!muroDi(f)) continue;
      for(const ri of latiInfisso(f)){ regions[ri].ded+=f.w*f.h; regions[ri].nInf++; }
    }
  }
  /* ── MURI OBLIQUI ──
     La pianta resta fatta di linee dritte; un muro obliquo è un angolo tagliato.
     Se nell'angolo si incontrano solo i due muri, il pezzo tagliato sparisce (e
     il triangolo passa alla stanza che sta dietro); altrimenti i muri restano. */
  function validaTaglio(t){
    const H={o:'H', c:t.y, a:Math.min(t.x,t.x+t.dx), b:Math.max(t.x,t.x+t.dx)}, V={o:'V', c:t.x, a:Math.min(t.y,t.y+t.dy), b:Math.max(t.y,t.y+t.dy)};
    if(!quotaValida(H) || !quotaValida(V)) return null;
    const sx=Math.sign(t.dx), sy=Math.sign(t.dy), h=CELL/2;
    const r=regionAt({x:t.x+sx*h, y:t.y+sy*h}); if(r<0) return null;
    const puro=!walls.some(w=>contiene(w, w.y1===w.y2 ? {x:t.x-sx, y:t.y} : {x:t.x, y:t.y-sy}));
    return {t, r, puro, r2: puro ? regionAt({x:t.x-sx*h, y:t.y-sy*h}) : -1};
  }
  // I muri come si vedono: senza i pezzi tagliati, con i muri obliqui.
  function muriVisti(){
    let out=walls.concat(angoli);
    tagliOk.forEach(({t,puro})=>{
      if(puro){
        const nuovi=[], xa=Math.min(t.x,t.x+t.dx), xb=Math.max(t.x,t.x+t.dx), ya=Math.min(t.y,t.y+t.dy), yb=Math.max(t.y,t.y+t.dy);
        out.forEach(w=>{
          if(w.obl) nuovi.push(w);
          else if(w.y1===w.y2 && w.y1===t.y && w.x1<xb && w.x2>xa){ if(w.x1<xa) nuovi.push({...w, x2:xa}); if(w.x2>xb) nuovi.push({...w, x1:xb}); }
          else if(w.x1===w.x2 && w.x1===t.x && w.y1<yb && w.y2>ya){ if(w.y1<ya) nuovi.push({...w, y2:ya}); if(w.y2>yb) nuovi.push({...w, y1:yb}); }
          else nuovi.push(w);
        });
        out=nuovi;
      }
      out.push({x1:t.x+t.dx, y1:t.y, x2:t.x, y2:t.y+t.dy, obl:true});
    });
    return out;
  }
  const dritto=(a,b)=>{ const x=Math.abs(b.x-a.x), y=Math.abs(b.y-a.y); return Math.min(x,y)<=.36*Math.max(x,y); };   // entro ~20° da un asse
  // Una riga obliqua da un muro all'altro, attraverso un angolo: diventa un taglio.
  function taglioDa(a, b, tol){
    for(const [h,v] of [[a,b],[b,a]]){                // h sul muro orizzontale, v su quello verticale
      const H=walls.find(w=>w.y1===w.y2 && Math.abs(w.y1-h.y)<=tol && h.x>=w.x1-tol && h.x<=w.x2+tol);
      const V=walls.find(w=>w.x1===w.x2 && Math.abs(w.x1-v.x)<=tol && v.y>=w.y1-tol && v.y<=w.y2+tol);
      if(!H || !V) continue;
      const t={x:V.x1, y:H.y1, dx:gs(h.x-V.x1), dy:gs(v.y-H.y1)};
      if(Math.abs(t.dx)<CELL || Math.abs(t.dy)<CELL || !grid || !validaTaglio(t)) continue;
      return t;
    }
    return null;
  }
  const stessoAngolo=(p,q)=>p.x===q.x && p.y===q.y && Math.sign(p.dx)===Math.sign(q.dx) && Math.sign(p.dy)===Math.sign(q.dy);
  function aggiungiTaglio(t){ tagli=tagli.filter(q=>!stessoAngolo(q,t)); tagli.push(t); }
  function taglioVicino(wp, px){
    let best=null, bd=px/view.s;
    tagliOk.forEach(({t})=>{ const A={x:t.x+t.dx,y:t.y}, B={x:t.x,y:t.y+t.dy}, L2=(B.x-A.x)**2+(B.y-A.y)**2;
      const k=Math.max(0,Math.min(1,((wp.x-A.x)*(B.x-A.x)+(wp.y-A.y)*(B.y-A.y))/L2)), d=Math.hypot(wp.x-A.x-k*(B.x-A.x), wp.y-A.y-k*(B.y-A.y));
      if(d<bd){ bd=d; best=t; } });
    return best;
  }
  function regionAt(wp){
    if(!grid) return -1;
    const lx=Math.floor(wp.x/CELL)-grid.gx0, ly=Math.floor(wp.y/CELL)-grid.gy0;
    if(lx<0||ly<0||lx>=grid.cols||ly>=grid.rows) return -1;
    return grid.cellRegion[ly*grid.cols+lx];
  }

  /* ── calcoli ── */
  const misurato=d=>!!d && d.L>0 && d.W>0;
  // i dati di una stanza sono quelli del suo locale nel preventivo
  function vista(d){ const l=locDi(d.locId)||{}; return {ref:d, locId:d.locId, name:l.nome||'', L:l.L||0, W:l.W||0, H:l.H||0, auto:l.auto||{}}; }
  // r (facoltativo) = il locale sul foglio: serve per togliere porte e finestre
  // Forma di una stanza rispetto al suo rettangolo: a = quota di area occupata
  // (a L: < 1), p = perimetro vero / perimetro del rettangolo (a L: 1, a U: > 1).
  // Le parti si pesano con le misure vere (non con le proporzioni dello schizzo):
  // la superficie è la stessa prima e dopo la messa in scala.
  function metrica(){
    if(grid.met) return grid.met;
    const lv=lineeEVincoli(null, null), s0=metriPerUnita();
    const passi=(L, v, g0, n)=>{
      const P= L.length>1 ? posizioni(L, v, s0) : null, m= P ? mappa(L,P) : (x=>x), out=new Float64Array(n);
      for(let i=0;i<n;i++) out[i]=Math.max(0, m((i+1+g0)*CELL)-m((i+g0)*CELL));
      return out;
    };
    const pos=(L, v)=>{ const P= L.length>1 ? posizioni(L, v, s0) : null; return P ? mappa(L,P) : (x=>x*s0); };
    return grid.met={px:pos(lv.X, lv.vx), py:pos(lv.Y, lv.vy), cw:passi(lv.X, lv.vx, grid.gx0, grid.cols), rh:passi(lv.Y, lv.vy, grid.gy0, grid.rows)};
  }
  function formaRegione(r){
    if(r._forma) return r._forma;
    const {cw,rh}=metrica(), cols=grid.cols, cr=grid.cellRegion, id=cr[r.cells[0]];
    let area=0, bordo=0, w=0, h=0;
    for(let x=r.minx;x<=r.maxx;x++) w+=cw[x];
    for(let y=r.miny;y<=r.maxy;y++) h+=rh[y];
    for(const c of r.cells){
      const x=c%cols, y=(c/cols)|0; area+=cw[x]*rh[y];
      if(cr[c-1]!==id) bordo+=rh[y]; if(cr[c+1]!==id) bordo+=rh[y];
      if(cr[c-cols]!==id) bordo+=cw[x]; if(cr[c+cols]!==id) bordo+=cw[x];
    }
    // dalle mezzerie alle facce interne dei muri (contorno spostato di mezzo spessore)
    const t=spess/2; area+=4*t*t-t*bordo; bordo-=8*t; w-=2*t; h-=2*t;
    const me=regions.indexOf(r), {px,py}=metrica();
    tagliOk.forEach(k=>{
      if(k.r!==me && k.r2!==me) return;
      const a=Math.abs(px(k.t.x+k.t.dx)-px(k.t.x)), b=Math.abs(py(k.t.y+k.t.dy)-py(k.t.y));
      area+= (k.r===me?-1:1)*a*b/2; bordo+=Math.hypot(a,b)-a-b;
    });
    r._forma= w>0 && h>0 && area>0 && bordo>0 ? {a:+(area/(w*h)).toFixed(4), p:+(bordo/(2*(w+h))).toFixed(4)} : {a:1,p:1};
    return r._forma;
  }
  function calcola(d, r){
    const L=d.L, Wd=d.W, Hh=d.H>0?d.H:2.7, f=(r && grid && r.cells) ? formaRegione(r) : {a:1,p:1};
    const floor=L*Wd*f.a, per=2*(L+Wd)*f.p, lordo=per*Hh;
    const ded=Math.min(lordo, r && r.ded ? r.ded : 0), walls=lordo-ded;
    return {floor, ceil:floor, walls, lordo, ded, per};
  }

  /* ── porte e finestre: supporto ── */
  const TIPI={
    porta:         {lbl:'Porta',          w:.80, h:2.10, s:0},
    finestra:      {lbl:'Finestra',       w:1.20, h:1.40, s:.90},
    portafinestra: {lbl:'Portafinestra',  w:1.40, h:2.30, s:0},
    vano:          {lbl:'Vano / nicchia', w:1.00, h:1.00, s:1.00}
  };
  function muroDi(f){
    return walls.concat(angoli).find(w=> (f.o==='H' ? w.y1===w.y2 : w.x1===w.x2) && contiene(w,{x:f.x, y:f.y})) || null;
  }
  function latiInfisso(f){
    const o=CELL*.5;
    const pts= f.o==='H' ? [{x:f.x,y:f.y-o},{x:f.x,y:f.y+o}] : [{x:f.x-o,y:f.y},{x:f.x+o,y:f.y}];
    return [...new Set(pts.map(regionAt).filter(i=>i>=0))];
  }
  // metri per unità del foglio: esatti dopo "Metti in scala", altrimenti ricavati
  // dai locali misurati (serve solo per disegnare porte, finestre e il 3D)
  function metriPerUnita(){
    if(inScala) return 1/PPM;
    // metri per unità ricavati da TUTTE le misure: stanze (lunghezza, larghezza)
    // e muri misurati. Prima contavano solo le stanze: con i soli muri misurati
    // porte e finestre uscivano piccolissime rispetto ai muri.
    let num=0, den=0;
    const lv=lineeEVincoli(null, null);
    [[lv.X,lv.vx],[lv.Y,lv.vy]].forEach(([L,vv])=>vv.forEach(c=>{ const u=L[c.b]-L[c.a]; if(u>0){ num+=c.val; den+=u; } }));
    return den ? num/den : 1/(CELL*4);
  }
  function altezzaMuri(){
    const hs=regions.map(r=>r.data && r.data.H>0 ? r.data.H : 0).filter(Boolean);
    return hs.length ? Math.max(...hs) : 2.7;
  }
  const nomeLocale=(r,i)=>(r.data && r.data.name) || ('Locale '+(i+1));

  /* ── METTI IN SCALA ──
     Ogni parete sta su una "linea" verticale (x) o orizzontale (y) della pianta.
     Le misure dicono quanto devono distare tra loro le linee che chiudono ogni locale
     (lunghezza ↔ in orizzontale, larghezza ↕ in verticale). Si cercano le distanze che
     rispettano tutte le misure (minimi quadrati); i tratti senza misure mantengono le
     proporzioni dello schizzo. Poi ogni parete viene spostata sulla sua linea nuova. */
  function gauss(M,b){
    const n=b.length, A=M.map((row,i)=>[...row, b[i]]);
    for(let c=0;c<n;c++){
      let p=c; for(let r=c+1;r<n;r++) if(Math.abs(A[r][c])>Math.abs(A[p][c])) p=r;
      if(Math.abs(A[p][c])<1e-12) return null;
      [A[c],A[p]]=[A[p],A[c]];
      for(let r=0;r<n;r++){
        if(r===c) continue;
        const f=A[r][c]/A[c][c]; if(!f) continue;
        for(let k=c;k<=n;k++) A[r][k]-=f*A[c][k];
      }
    }
    return A.map((row,i)=>row[n]/row[i]);
  }
  // posizioni delle linee in metri (non arrotondate); s0 = scala da usare se in
  // questa direzione non c'è nessuna misura
  function posizioni(L, vincoli, s0){
    const n=L.length-1;
    if(n<1) return L.map(()=>0);
    const orig=[]; for(let i=0;i<n;i++) orig.push(L[i+1]-L[i]);
    const rapp=vincoli.map(c=>c.val/(L[c.b]-L[c.a])).sort((a,b)=>a-b);
    const s= rapp.length ? rapp[rapp.length>>1] : (s0 || 1/PPM);   // metri per unità dello schizzo
    const lam=.001;
    const M=Array.from({length:n},()=>new Array(n).fill(0)), rhs=new Array(n).fill(0);
    for(let i=0;i<n;i++){ M[i][i]+=lam; rhs[i]+=lam*s*orig[i]; }
    for(const c of vincoli){
      for(let i=c.a;i<c.b;i++){ rhs[i]+=c.val; for(let j=c.a;j<c.b;j++) M[i][j]+=1; }
    }
    const g=gauss(M,rhs); if(!g) return null;
    const cum=[0]; for(let i=0;i<n;i++) cum.push(cum[i]+Math.max(.05, g[i]));
    return cum;
  }
  function risolvi(L, vincoli, s0){
    const cum=posizioni(L, vincoli, s0); if(!cum) return null;
    const P=cum.map(c=>Math.round(c*PPM/CELL)*CELL);
    for(let i=1;i<P.length;i++) if(P[i]<=P[i-1]) P[i]=P[i-1]+CELL;
    return P;
  }
  function mappa(L, P){
    return v=>{
      const i=L.indexOf(v); if(i>=0) return P[i];
      if(v<L[0]) return P[0]-(L[0]-v)*(P[P.length-1]-P[0])/((L[L.length-1]-L[0])||1);
      if(v>L[L.length-1]) return P[P.length-1]+(v-L[L.length-1])*(P[P.length-1]-P[0])/((L[L.length-1]-L[0])||1);
      let k=0; while(k<L.length-2 && !(v>L[k] && v<L[k+1])) k++;
      return P[k]+(v-L[k])*(P[k+1]-P[k])/(L[k+1]-L[k]);
    };
  }
  /* ── misure dei muri ── */
  // una misura vale finché il suo tratto è ancora coperto da muri
  function quotaValida(q){
    let cop=0;
    for(const w of walls.concat(virtuali)){          // anche attraverso un vano aperto
      if(q.o==='H' ? (w.y1!==w.y2 || w.y1!==q.c) : (w.x1!==w.x2 || w.x1!==q.c)) continue;
      const a= q.o==='H'?w.x1:w.y1, b= q.o==='H'?w.x2:w.y2;
      cop+=Math.max(0, Math.min(b,q.b)-Math.max(a,q.a));
    }
    return cop>=q.b-q.a-1e-6;
  }
  const quoteValide=()=>quote.filter(quotaValida);
  /* ── SPESSORE DEI MURI ──
     Le linee del disegno sono la mezzeria dei muri; le misure si prendono da
     faccia a faccia. Tra le mezzerie c'è quindi mezzo spessore in più per ogni
     capo dove arriva un altro muro (non sulle spallette, che finiscono lì).
     Così 3,00 + 2,50 con un tramezzo da 10 cm fanno 5,60. */
  function capiMuro(o, c, a, b){
    const lista=walls.concat(angoli, virtuali);
    const uno=v=>lista.some(w=>(w.y1===w.y2)!==(o==='H') && contiene(w, o==='H'?{x:v,y:c}:{x:c,y:v})) ? 1 : 0;
    return uno(a)+uno(b);
  }
  const inPiu=(o,c,a,b)=> spess ? spess/2*capiMuro(o,c,a,b) : 0;
  const inPiuQ=q=> Number.isFinite(q.n) ? spess/2*q.n : inPiu(q.o,q.c,q.a,q.b);
  const quotaDi=w=> w.y1===w.y2 ? quote.find(q=>q.o==='H' && q.c===w.y1 && q.a===w.x1 && q.b===w.x2)
                                 : quote.find(q=>q.o==='V' && q.c===w.x1 && q.a===w.y1 && q.b===w.y2);
  // stanza rettangolare con un lato misurato per intero: lunghezza/larghezza si compilano da sole
  /* ── MISURE DEDOTTE ──
     Le misure collegano le linee della pianta: due linee collegate (anche
     attraverso altre misure) hanno una distanza nota. Union-find pesato:
     off[i] = posizione della linea i rispetto alla radice del suo gruppo. */
  function distanzeNote(soloMuri){
    const lv=lineeEVincoli(null, null, soloMuri);
    const sistema=(n, vinc)=>{
      const par=[...Array(n).keys()], off=new Array(n).fill(0);
      const find=i=>{ if(par[i]!==i){ const q=par[i], r=find(q); off[i]+=off[q]; par[i]=r; } return par[i]; };
      for(const c of vinc){
        const ra=find(c.a), rb=find(c.b); if(ra===rb) continue;
        par[rb]=ra; off[rb]=c.val-off[c.b]+off[c.a];
      }
      return (a,b)=>{ if(a<0||b<0||find(a)!==find(b)) return null; return off[b]-off[a]; };
    };
    const dx=sistema(lv.X.length, lv.vx), dy=sistema(lv.Y.length, lv.vy);
    return { x:(a,b)=>dx(lv.X.indexOf(a), lv.X.indexOf(b)), y:(a,b)=>dy(lv.Y.indexOf(a), lv.Y.indexOf(b)) };
  }
  // misure dei muri che si ricavano dalle altre (mostrate in grigio)
  let dedotte=[], totali=[];
  function calcolaDedotte(){
    dedotte=[]; totali=[];
    if(!walls.length || !quote.length && !regions.some(r=>misurato(r.data))) return;
    const dn=distanzeNote(), qv=quoteValide();
    for(const w of walls){
      if(quotaDi(w)) continue;
      const hor=w.y1===w.y2, a=hor?w.x1:w.y1, b=hor?w.x2:w.y2;
      if(qv.some(q=>q.o===(hor?'H':'V') && q.c===(hor?w.y1:w.x1) && q.a<=a && q.b>=b && (q.a===a && q.b===b))) continue;
      let v= hor ? dn.x(a,b) : dn.y(a,b);
      if(v!=null) v-=inPiu(hor?'H':'V', hor?w.y1:w.x1, a, b);
      if(v!=null && v>0.005) dedotte.push({o:hor?'H':'V', c:hor?w.y1:w.x1, a, b, val:Math.round(v*100)/100});
    }
    // muri in fila spezzati in più pezzi: se la misura di tutto il tratto è nota
    // (es. dal muro opposto) ma quella dei pezzi no, si mostra il totale sotto
    const noto=(o,c,a,b)=> qv.some(q=>q.o===o && q.c===c && q.a===a && q.b===b) || dedotte.some(q=>q.o===o && q.c===c && q.a===a && q.b===b);
    const file=new Map();
    for(const w of walls){ const hor=w.y1===w.y2, k=(hor?'H':'V')+(hor?w.y1:w.x1); if(!file.has(k)) file.set(k,[]); file.get(k).push(hor?[w.x1,w.x2]:[w.y1,w.y2]); }
    for(const [k,seg] of file){
      const o=k[0], c=+k.slice(1), d=o==='H'?dn.x:dn.y;
      seg.sort((p,q)=>p[0]-q[0]);
      const catene=[]; for(const p of seg){ const u=catene[catene.length-1]; if(u && u[u.length-1]===p[0]) u.push(p[1]); else catene.push([p[0],p[1]]); }
      for(const pts of catene){
        if(pts.length<3) continue;
        const cand=[];
        for(let i=0;i<pts.length;i++) for(let j=i+2;j<pts.length;j++){
          let v=d(pts[i],pts[j]); if(v!=null) v-=inPiu(o,c,pts[i],pts[j]); if(v==null || v<=0.005 || noto(o,c,pts[i],pts[j])) continue;
          let ignoto=false; for(let t=i;t<j;t++) if(!noto(o,c,pts[t],pts[t+1])) ignoto=true;
          if(ignoto) cand.push({o, c, a:pts[i], b:pts[j], val:Math.round(v*100)/100});
        }
        cand.sort((p,q)=>(q.b-q.a)-(p.b-p.a));
        for(const t of cand) if(!totali.some(u=>u.o===o && u.c===c && t.a<u.b && t.b>u.a)) totali.push(t);
      }
    }
  }
  /* ── QUALE MURO MISURARE ──
     Una stanza con una sola direzione nota (es. l'altezza 8,00 sì, la
     larghezza no) non si può calcolare: si cercano i muri che, misurati,
     collegano i due lati che mancano (sulla stanza compare "manca 1 misura"). */
  let suggeriti=[];
  function calcolaSuggeriti(){
    suggeriti=[]; regions.forEach(r=>{ r.manca=false; });
    if(!grid || !walls.length || !quote.length) return;
    const dn=distanzeNote(), set=new Set();
    regions.forEach(r=>{
      if(!r.data || misurato(r.data)) return;
      const xa=(r.minx+grid.gx0)*CELL, xb=(r.maxx+1+grid.gx0)*CELL, ya=(r.miny+grid.gy0)*CELL, yb=(r.maxy+1+grid.gy0)*CELL;
      const kx=dn.x(xa,xb)!=null, ky=dn.y(ya,yb)!=null;
      if(kx===ky) return;          // tutte e due note (si compila da sola) o nessuna
      const hor=!kx, a=hor?xa:ya, b=hor?xb:yb, d=hor?dn.x:dn.y;
      walls.forEach((w,i)=>{
        if((w.y1===w.y2)!==hor || quotaDi(w)) return;
        const p=hor?w.x1:w.y1, q=hor?w.x2:w.y2;
        if(d(p,q)!=null) return;
        if((d(a,p)!=null && d(q,b)!=null) || (d(a,q)!=null && d(p,b)!=null)){ set.add(i); r.manca=true; }
      });
    });
    suggeriti=[...set];
  }
  // stanze senza misure ma con le linee collegate da misure: si compilano da sole
  function compilaDaQuote(){
    if(!grid || !docRef) return [];
    const dn=distanzeNote(), fatti=[];
    regions.forEach((r,i)=>{
      const l=r.data && locDi(r.data.locId); if(!l) return;
      const s=latiDi(r), meno=x=>x==null?null:x-spess, v={L:meno(dn.x(s.xa,s.xb)), W:meno(dn.y(s.ya,s.yb))}, prima=locMisurato(l);
      l.auto=l.auto||{};
      ['L','W'].forEach(d=>{
        if(l[d]>0 && !l.auto[d]) return;              // scritta a mano: resta
        const ok=v[d]!=null && v[d]>0.05;
        l[d]= ok ? Math.round(v[d]*100)/100 : 0; l.auto[d]=ok;
      });
      if(locMisurato(l) && !prima) fatti.push(nomeLocale(r,i));
      if(!(l.H>0)) l.H=docRef.H||2.7;
    });
    return fatti;
  }
  /* ── GIRO DELLE MISURE ──
     I lati di ogni stanza, in senso orario dall'alto; si chiedono solo quelli che
     non si ricavano dalle misure già scritte (in una stanza rettangolare: due). */
  function tratti(r){
    const cols=grid.cols, cr=grid.cellRegion, id=cr[r.cells[0]], righe=new Map();
    const segna=(o,c,v)=>{ const k=o+c; if(!righe.has(k)) righe.set(k,[]); righe.get(k).push(v); };
    for(const c of r.cells){
      const x=c%cols, y=(c/cols)|0;
      if(cr[c-cols]!==id) segna('H',y,x); if(cr[c+cols]!==id) segna('H',y+1,x);
      if(cr[c-1]!==id) segna('V',x,y);    if(cr[c+1]!==id) segna('V',x+1,y);
    }
    const out=[], s=latiDi(r), mx=(s.xa+s.xb)/2, my=(s.ya+s.yb)/2;
    righe.forEach((v,k)=>{
      const o=k[0], hor=o==='H', gc=hor?grid.gy0:grid.gx0, ga=hor?grid.gx0:grid.gy0, c=(+k.slice(1)+gc)*CELL;
      v=[...new Set(v)].sort((a,b)=>a-b);
      for(let i=0;i<v.length;){
        let j=i; while(j+1<v.length && v[j+1]===v[j]+1) j++;
        const a=(v[i]+ga)*CELL, b=(v[j]+1+ga)*CELL, m=(a+b)/2;
        const an=Math.atan2((hor?c:m)-my, (hor?m:c)-mx);
        if(b-a>=2*CELL) out.push({o, c, a, b, r, giro:(an+Math.PI*2.75)%(Math.PI*2)});
        i=j+1;
      }
    });
    return out.sort((p,q)=>p.giro-q.giro).filter(quotaValida);
  }
  // Lati ancora da misurare, nell'ordine in cui si chiedono. Quelli che si
  // ricaverebbero dai precedenti non ci sono: la lunghezza è il numero di misure che mancano.
  function lungoIlGiro(){
    if(!grid || !walls.length) return [];
    const lv=lineeEVincoli(null, null), out=[];
    const insiemi=(L, vv)=>{ const par=L.map((_,i)=>i), f=i=>par[i]===i?i:(par[i]=f(par[i])); vv.forEach(c=>{ par[f(c.a)]=f(c.b); });
      return (a,b)=>{ const i=L.indexOf(a), j=L.indexOf(b); if(i<0||j<0||f(i)===f(j)) return false; par[f(i)]=f(j); return true; }; };
    const X=insiemi(lv.X,lv.vx), Y=insiemi(lv.Y,lv.vy);
    const inOrdine=regions.slice().sort((p,q)=> giro ? ((q.data&&q.data.locId)===giro.loc)-((p.data&&p.data.locId)===giro.loc) : 0);
    const saltato=t=>giro && giro.saltati.has(t.o+t.c+'|'+t.a+'|'+t.b);
    inOrdine.forEach(r=>tratti(r).forEach(t=>{ if(!saltato(t) && (t.o==='H'?X:Y)(t.a,t.b)) out.push(t); }));
    return out;
  }
  /* ── COERENZA DELLE MISURE ──
     Le misure (muri e stanze) sono distanze tra le "linee" della pianta. Con
     l'ordine delle linee preso dal disegno (ogni tratto ≥ 5 cm), si calcola per
     Bellman–Ford quanto può valere una nuova misura: se esce dall'intervallo
     di oltre TOLL_MISURE, non torna con il disegno e non si salva. */
  const TOLL_MISURE=0.5, TRATTO_MIN=0.05;
  function lineeEVincoli(esclLoc, esclQuota, soloMuri){
    // anche i capi delle misure: tolto un tramezzo, 3 + 3 fanno ancora 6
    const qv=quoteValide(), capi=o=>qv.filter(q=>q.o===o).flatMap(q=>[q.a,q.b]);
    const X=[...new Set(walls.flatMap(w=>[w.x1,w.x2]).concat(capi('H')))].sort((a,b)=>a-b);
    const Y=[...new Set(walls.flatMap(w=>[w.y1,w.y2]).concat(capi('V')))].sort((a,b)=>a-b);
    const vx=[], vy=[];
    if(grid && !soloMuri) regions.forEach(r=>{
      if(!r.data || r.data.locId===esclLoc) return;
      const {L:rl, W:rw, auto, locId}=r.data;
      const xa=(r.minx+grid.gx0)*CELL, xb=(r.maxx+1+grid.gx0)*CELL, ya=(r.miny+grid.gy0)*CELL, yb=(r.maxy+1+grid.gy0)*CELL;
      const ia=X.indexOf(xa), ib=X.indexOf(xb), ja=Y.indexOf(ya), jb=Y.indexOf(yb);
      if(ia>=0 && ib>ia && rl>0 && !auto.L) vx.push({a:ia, b:ib, val:rl+spess, raw:rl, loc:locId, d:'L'});
      if(ja>=0 && jb>ja && rw>0 && !auto.W) vy.push({a:ja, b:jb, val:rw+spess, raw:rw, loc:locId, d:'W'});
    });
    quoteValide().forEach(q=>{
      if(esclQuota && q.o===esclQuota.o && q.c===esclQuota.c && q.a===esclQuota.a && q.b===esclQuota.b) return;
      const L= q.o==='H'?X:Y, ia=L.indexOf(q.a), ib=L.indexOf(q.b);
      if(ia>=0 && ib>ia) (q.o==='H'?vx:vy).push({a:ia, b:ib, val:q.val+inPiuQ(q), raw:q.val, q});
    });
    return {X, Y, vx, vy};
  }
  // [min, max] di (linea b − linea a) in metri; null se le misure già presenti si contraddicono
  function intervallo(n, vinc, a, b, eps){
    const E=[];
    for(let k=0;k<n-1;k++) E.push([k+1, k, -TRATTO_MIN]);
    for(const c of vinc){ E.push([c.a, c.b, c.val+eps]); E.push([c.b, c.a, -(c.val-eps)]); }
    const bf=src=>{
      const d=new Array(n).fill(Infinity); d[src]=0;
      for(let it=0; it<n; it++){
        let cambio=false;
        for(const [u,v,w] of E) if(d[u]+w<d[v]-1e-9){ d[v]=d[u]+w; cambio=true; }
        if(!cambio) return d;
      }
      return null;   // ciclo negativo: misure incoerenti tra loro
    };
    const da=bf(a), db=bf(b);
    if(!da || !db) return null;
    return {min:-db[a], max:da[b]};
  }
  // Intervallo ammesso per la misura, o null se va bene. Le misure dello STESSO
  // tratto (muro opposto, lato della stanza) non contano: si aggiornano insieme.
  const altriVincoli=(vinc, ia, ib)=>vinc.filter(c=>!(c.a===ia && c.b===ib));
  function fuoriPosto(n, vinc, ia, ib, val){
    const r=intervallo(n, vinc, ia, ib, 0.01) || intervallo(n, vinc, ia, ib, TOLL_MISURE);
    return !r || (val>=r.min-TOLL_MISURE && val<=r.max+TOLL_MISURE) ? null : r;
  }
  // Controlla una misura nuova tra le linee a..b (asse 'x' o 'y'); messaggio se non torna.
  function controllaTratto(asse, a, b, val, esclLoc, esclQuota, cosa, piu){
    const lv=lineeEVincoli(esclLoc, esclQuota), L= asse==='x'?lv.X:lv.Y;
    const ia=L.indexOf(a), ib=L.indexOf(b);
    if(ia<0 || ib<=ia || !(val>0)) return null;
    const r=fuoriPosto(L.length, altriVincoli(asse==='x'?lv.vx:lv.vy, ia, ib), ia, ib, val+piu);
    if(!r) return null;
    const lo=Math.max(TRATTO_MIN, r.min-piu), hi=r.max-piu;
    const campo= Number.isFinite(hi) ? `tra ${f2(lo)} e ${f2(hi)} m` : `almeno ${f2(lo)} m`;
    return `${cosa} ${f2(val)} m non torna con il disegno e le altre misure: qui ci stanno ${campo}. Se è giusta questa, correggi prima le altre.`;
  }
  // Le misure che, tolte, fanno tornare quella nuova: [{val, vincoli}]
  function conflitti(asse, a, b, val, esclQuota, piu){
    const lv=lineeEVincoli(null, esclQuota), L= asse==='x'?lv.X:lv.Y, ia=L.indexOf(a), ib=L.indexOf(b);
    const vinc=altriVincoli(asse==='x'?lv.vx:lv.vy, ia, ib), out=[], visti=new Set();
    vinc.forEach(c=>{
      const k=c.a+'|'+c.b; if(visti.has(k)) return; visti.add(k);
      const stessi=vinc.filter(x=>x.a===c.a && x.b===c.b);
      if(!fuoriPosto(L.length, vinc.filter(x=>!stessi.includes(x)), ia, ib, val+piu)) out.push({val:c.raw, vincoli:stessi});
    });
    return out;
  }
  // Proporzione col disegno: metri per unità ricavati dalle altre misure; se la nuova
  // misura è più del doppio (o meno della metà) di quel che sembra, si chiede conferma.
  function dubbioProporzione(asse, a, b, val, esclLoc, esclQuota, cosa){
    const lv=lineeEVincoli(esclLoc, esclQuota);
    let num_=0, den=0;
    [[lv.X,lv.vx],[lv.Y,lv.vy]].forEach(([L,vv])=>vv.forEach(c=>{ const u=L[c.b]-L[c.a]; if(u>0){ num_+=c.val; den+=u; } }));
    if(!(val>0)) return null;
    if(!den) return val>30 ? `${cosa} è ${f2(val)} m: tanto per una casa. È giusta?` : null;      // la prima misura decide la scala di tutto il disegno
    const stima=(b-a)*num_/den-spess;
    if(!(stima>0) || (val<=stima*2 && val>=stima/2)) return null;
    return `Nel disegno ${cosa.toLowerCase()} sembra circa ${f2(stima)} m. Confermi ${f2(val)} m?`;
  }
  // Misure di una stanza (lunghezza ↔, larghezza ↕) rispetto a disegno e altre misure.
  // {errore} blocca il salvataggio, {dubbio} chiede conferma.
  function controllaStanza(r, L, W){
    if(!r || !grid) return {errore:null, dubbio:null};
    const xa=(r.minx+grid.gx0)*CELL, xb=(r.maxx+1+grid.gx0)*CELL, ya=(r.miny+grid.gy0)*CELL, yb=(r.maxy+1+grid.gy0)*CELL;
    const id=r.data && r.data.locId;
    const errore=(L>0 && controllaTratto('x', xa, xb, L, id, null, 'La lunghezza', spess))
        || (W>0 && controllaTratto('y', ya, yb, W, id, null, 'La larghezza', spess)) || null;
    const dubbio= errore ? null : ((L>0 && dubbioProporzione('x', xa, xb, L, id, null, 'La lunghezza'))
        || (W>0 && dubbioProporzione('y', ya, yb, W, id, null, 'La larghezza')) || null);
    return {errore, dubbio};
  }
  // Cuore della messa in scala (senza schermo: lo usa anche il preventivo).
  function scalaCore(){
    const tg=tagli.map(t=>({x:t.x, y:t.y, x2:t.x+t.dx, y2:t.y+t.dy}));
    const misurati=regions.filter(r=>misurato(r.data)), qv=quoteValide();
    if(!misurati.length && !qv.length) return 'nessuna';
    const {X,Y,vx,vy}=lineeEVincoli(null, null), s0=metriPerUnita();
    const PX=risolvi(X,vx,s0), PY=risolvi(Y,vy,s0);
    if(!PX || !PY) return 'errore';
    const mx=mappa(X,PX), my=mappa(Y,PY);
    walls=sistemaPareti(walls.map(w=>norm({x:mx(w.x1), y:my(w.y1)}, {x:mx(w.x2), y:my(w.y2)}))
      .filter(w=>w.x1!==w.x2 || w.y1!==w.y2));
    roomsData.forEach(d=>{
      d.anchor={gx:Math.floor(mx((d.anchor.gx+.5)*CELL)/CELL), gy:Math.floor(my((d.anchor.gy+.5)*CELL)/CELL)};
    });
    perse.forEach(p=>{
      p.anchor={gx:Math.floor(mx((p.anchor.gx+.5)*CELL)/CELL), gy:Math.floor(my((p.anchor.gy+.5)*CELL)/CELL)};
      if(p.span) p.span={xa:mx(p.span.xa), xb:mx(p.span.xb), ya:my(p.span.ya), yb:my(p.span.yb)};
    });
    infissi.forEach(f=>{ f.x=mx(f.x); f.y=my(f.y); });
    tagli=tg.map(t=>({x:mx(t.x), y:my(t.y), dx:mx(t.x2)-mx(t.x), dy:my(t.y2)-my(t.y)}));
    quote.forEach(q=>{ if(q.o==='H'){ q.c=my(q.c); q.a=mx(q.a); q.b=mx(q.b); } else { q.c=mx(q.c); q.a=my(q.a); q.b=my(q.b); } });
    inScala=true;
    ricalcola(); impostaForma(); spans=spanStanze();
    // controllo: ogni locale misurato ha davvero le sue misure nel disegno?
    avvisi=[];
    regions.forEach((r,i)=>{
      const d=r.data; if(!misurato(d)) return;
      const Ld=(r.maxx-r.minx+1)*CELL/PPM-spess, Wd=(r.maxy-r.miny+1)*CELL/PPM-spess;
      if(Math.abs(Ld-d.L)>.06) avvisi.push(`${nomeLocale(r,i)}: lunghezza ${f2(d.L)} m, nel disegno ${f2(Ld)} m`);
      if(Math.abs(Wd-d.W)>.06) avvisi.push(`${nomeLocale(r,i)}: larghezza ${f2(d.W)} m, nel disegno ${f2(Wd)} m`);
    });
    return 'ok';
  }
  function mettiInScala(){
    chiudiMenu();
    if(!regions.some(r=>misurato(r.data)) && !quoteValide().length){ toast('Prima inserisci le misure di una stanza o di un muro'); return; }
    const prima=stato();
    const esito=scalaCore();
    if(esito!=='ok'){ toast('Non riesco a mettere in scala questo disegno'); return; }
    hist.push(prima); if(hist.length>60) hist.shift(); fut=[]; bottoniStoria();
    renderPanel(); saveSoon();
    inquadra(true); if(vista3D()) costruisci3D(true);
    if(avvisi.length) apriCassetto(true);
    toast(avvisi.length ? 'In scala, ma alcune misure non tornano' : 'Pianta in scala: le proporzioni sono quelle vere', 3200);
  }

  /* ── disegno ── */
  const CIFRE=`'Saira Semi Condensed', system-ui, sans-serif`, TESTO=`'Inter', system-ui, sans-serif`;
  function tok(){
    const cs=getComputedStyle(ov), g=k=>cs.getPropertyValue('--c-'+k).trim();
    return {carta:g('carta'), lin:g('lin'), testo:g('testo'), sub:g('sub'), g1:g('g1'), g2:g('g2'),
            rosso:g('rosso'), suRosso:g('su-rosso'), ghiaccio:g('ghiaccio'), suGhiaccio:g('su-ghiaccio'), allarme:g('allarme')};
  }
  function linee(step, color){
    if(step<8) return;
    ctx.strokeStyle=color; ctx.lineWidth=1; ctx.beginPath();
    const i0=Math.floor(-view.tx/step), j0=Math.floor(-view.ty/step);
    for(let i=i0; i*step+view.tx<=W; i++){ const x=Math.round(i*step+view.tx)+.5; ctx.moveTo(x,0); ctx.lineTo(x,H); }
    for(let j=j0; j*step+view.ty<=H; j++){ const y=Math.round(j*step+view.ty)+.5; ctx.moveTo(0,y); ctx.lineTo(W,y); }
    ctx.stroke();
  }
  // la carta quadrettata si adatta allo zoom: si vedono sempre due livelli di righe
  // (in scala: 5 cm, 25 cm, 1 m, 5 m, 25 m)
  function griglia(t){
    const lv=[1,5,20,100,500,2500];
    let i=0; while(i<lv.length-1 && CELL*lv[i]*view.s<14) i++;
    linee(CELL*lv[i]*view.s, t.g1);
    if(i+1<lv.length) linee(CELL*lv[i+1]*view.s, t.g2);
  }
  // Il tratteggio dei muri, come nei disegni tecnici: un quadratino che si ripete.
  let trattoC=null;
  function tratteggio(colore){
    const k=colore+dpr; if(trattoC && trattoC.k===k) return trattoC.p;
    const n=Math.round(6*dpr), c=document.createElement('canvas'); c.width=c.height=n;
    const g=c.getContext('2d'); g.strokeStyle=colore; g.lineWidth=1.25*dpr; g.lineCap='square'; g.globalAlpha=.75;
    g.beginPath(); for(const d of [-n,0,n]){ g.moveTo(d,n); g.lineTo(d+n,0); } g.stroke();
    trattoC={k, n, p:ctx.createPattern(c,'repeat')}; return trattoC.p;
  }
  const spessoreMuro=()=>Math.max(7, Math.min(16, CELL*2*view.s));     // muri disegnati, in pixel
  // Traccia i muri in pixel; agli angoli smussati si accorciano, così la giunta non sporge.
  function viaMuri(lista, T, obliqui){
    const punte=new Set(); lista.forEach(w=>{ if(w.obl){ punte.add(w.x1+','+w.y1); punte.add(w.x2+','+w.y2); } });
    ctx.beginPath();
    for(const w of lista){
      if(!!w.obl!==!!obliqui) continue;
      const a=toScreen({x:w.x1,y:w.y1}), b=toScreen({x:w.x2,y:w.y2}), l=Math.hypot(b.x-a.x,b.y-a.y);
      if(!obliqui && punte.size && l>T*1.5){
        const ux=(b.x-a.x)/l*T/2, uy=(b.y-a.y)/l*T/2;
        if(punte.has(w.x1+','+w.y1)){ a.x+=ux; a.y+=uy; }
        if(punte.has(w.x2+','+w.y2)){ b.x-=ux; b.y-=uy; }
      }
      ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y);
    }
  }
  function passata(lista, T, largo, stile){
    ctx.strokeStyle=stile; ctx.lineWidth=largo;
    ctx.lineCap='square'; viaMuri(lista,T,false); ctx.stroke();
    if(lista.some(w=>w.obl)){ ctx.lineCap='round'; viaMuri(lista,T,true); ctx.stroke(); }
  }
  function disegnaMuri(lista, T, t){
    if(!lista.length) return;
    passata(lista, T, T+2.6, t.lin);
    passata(lista, T, T, t.carta);
    // il tratteggio si muove insieme al foglio
    const p=tratteggio(t.lin), n=trattoC.n; ctx.save();
    ctx.setTransform(1,0,0,1,0,0); const dx=((view.tx*dpr)%n+n)%n, dy=((view.ty*dpr)%n+n)%n;
    if(p.setTransform && window.DOMMatrix){ p.setTransform(new DOMMatrix([1/dpr,0,0,1/dpr,dx/dpr,dy/dpr])); }
    ctx.setTransform(dpr,0,0,dpr,0,0); passata(lista, T, T, p); ctx.restore();
  }
  const riga=(a,b)=>{ ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke(); };
  // Porte e finestre: il varco nel muro con le spalle, l'anta con l'arco, i vetri.
  function disegnaInfisso(f, T, t, K){
    const half=Math.max(f.w/2/K, 4/view.s), hor=f.o==='H', p=(l,n)=> hor ? {x:l.x, y:l.y+n} : {x:l.x+n, y:l.y};
    const A=hor?{x:f.x-half,y:f.y}:{x:f.x,y:f.y-half}, B=hor?{x:f.x+half,y:f.y}:{x:f.x,y:f.y+half}, a=toScreen(A), b=toScreen(B);
    ctx.lineCap='butt';
    if(sposta && infissi[sposta.fi]===f){ ctx.strokeStyle=t.ghiaccio; ctx.globalAlpha=.35; ctx.lineWidth=T+18; riga(a,b); ctx.globalAlpha=1; }
    ctx.strokeStyle=t.carta; ctx.lineWidth=T+3.4; riga(a,b);
    ctx.strokeStyle=t.lin; ctx.lineWidth=1.3; riga(p(a,-T/2-1.3),p(a,T/2+1.3)); riga(p(b,-T/2-1.3),p(b,T/2+1.3));
    if(f.tipo==='porta' || f.tipo==='portafinestra'){
      const g=anta(f.o, A, B, f.verso), e=toScreen(g.e), l=toScreen(g.l), c=toScreen(g.c);
      ctx.lineWidth=1.8; riga(e,l);
      ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(c.x,c.y); ctx.arc(e.x, e.y, g.r*view.s, Math.atan2(c.y-e.y,c.x-e.x), Math.atan2(l.y-e.y,l.x-e.x), !g.orario); ctx.stroke();
    }
    if(f.tipo==='finestra' || f.tipo==='portafinestra'){ ctx.lineWidth=1.3; for(const n of [-T/2-.6,0,T/2+.6]) riga(p(a,n),p(b,n)); }
    if(f.tipo==='vano'){ ctx.strokeStyle=t.ghiaccio; ctx.lineWidth=1.5; ctx.setLineDash([5,5]); riga(a,b); ctx.setLineDash([]); }
  }

  /* ── misure sulla pianta: etichette da toccare ── */
  let pillole=[], daFare=[];             // {x,y,w,h,q} sullo schermo; muri ancora da misurare
  function pillola(t, x, y, txt, tipo){  // tipo: 'ora' la prossima da prendere · 'fare' · 'mis' scritta · 'ded' ricavata
    ctx.font= tipo==='ded' ? `500 15px ${CIFRE}` : `600 17px ${CIFRE}`; ctx.textAlign='center'; ctx.textBaseline='middle';
    const r=13, w=Math.max(txt==='?'?26:40, ctx.measureText(txt).width+15);
    ctx.beginPath(); ctx.arc(x-w/2+r,y,r,Math.PI/2,Math.PI*1.5); ctx.arc(x+w/2-r,y,r,-Math.PI/2,Math.PI/2); ctx.closePath();
    ctx.fillStyle= tipo==='ora' ? t.rosso : t.carta; ctx.fill();
    if(tipo==='fare' || tipo==='mis'){ ctx.strokeStyle=t.lin; ctx.lineWidth=1.2; ctx.stroke(); }
    ctx.fillStyle= tipo==='ora' ? t.suRosso : (tipo==='ded' ? t.sub : t.testo); ctx.fillText(txt, x, y+1);
  }
  // Sul muro, vicino al centro ma non sopra a una porta; se non c'è posto, di fianco (dalla parte dove l'anta non apre).
  function postoMisura(q, serve){
    const s=view.s, K=metriPerUnita(), hor=q.o==='H', meta=(q.a+q.b)/2, mez=serve/2/s; let liberi=[[q.a,q.b]], ultima=null;
    for(const f of infissi){
      if(f.o!==q.o || Math.abs((hor?f.y:f.x)-q.c)>.5) continue;
      const c=hor?f.x:f.y, h=f.w/2/K+3/s; if(c+h<=q.a || c-h>=q.b) continue; ultima=f;
      liberi=liberi.flatMap(([a,b])=> c+h<=a||c-h>=b ? [[a,b]] : [[a,c-h],[c+h,b]].filter(z=>z[1]>z[0]));
    }
    let best=null;
    for(const [a,b] of liberi){ if(ultima && b-a<2*mez) continue; const m=b-a<2*mez ? (a+b)/2 : Math.max(a+mez, Math.min(b-mez, meta)), d=Math.abs(m-meta); if(!best||d<best.d) best={m,d}; }
    const p=toScreen(hor?{x:best?best.m:meta,y:q.c}:{x:q.c,y:best?best.m:meta});
    if(!best){ const k=(ultima.verso||0)&2 ? -1 : 1, d=spessoreMuro()/2+17; if(hor) p.y-=k*d; else p.x+=k*(d+8); }
    return p;
  }
  function disegnaMisure(t){
    pillole=[]; const s=view.s, notte=ov.classList.contains('notte'), altro=strumento!=='muro';
    const metti=(q, txt, tipo, spostata)=>{
      const lung=(q.b-q.a)*s, hor=q.o==='H'; ctx.font=`600 17px ${CIFRE}`;
      const w=Math.max(txt==='?'?26:40, ctx.measureText(txt).width+15); if(lung<(hor?w-4:24)) return;
      const p=postoMisura(q, (hor?w:26)+6); if(spostata){ if(hor) p.y+=spostata; else p.x+=spostata*1.4; }
      if(p.x<-40||p.y<-30||p.x>W+40||p.y>H+30) return;
      if((tipo==='ded' || notte) && pillole.some(z=>Math.abs(z.x-p.x)<(z.w+w)/2+2 && Math.abs(z.y-p.y)<28)) return;
      ctx.globalAlpha= altro ? .55 : 1; pillola(t, p.x, p.y, txt, tipo); ctx.globalAlpha=1;
      pillole.push({x:p.x, y:p.y, w, q});
    };
    if(!notte && !altro && !drawing && !giro) daFare.forEach((q,i)=>{ if(i) metti(q,'?','fare'); });
    if(!notte && !altro && !drawing && !giro && daFare[0]) metti(daFare[0],'?','ora');
    const ora=q=>quotaMuro && q.o===quotaMuro.o && q.c===quotaMuro.c && q.a<quotaMuro.b && q.b>quotaMuro.a;
    quoteValide().forEach(q=>{ if(!ora(q)) metti(q, f2(q.val), 'mis'); });
    if(notte) return;      // mentre si misura bastano le misure prese
    dedotte.forEach(q=>{ if(!ora(q)) metti(q, f2(q.val), 'ded'); });
    totali.forEach(q=>{ if(!ora(q)) metti(q, '↔ '+f2(q.val), 'ded', 25); });
  }
  const pillolaVicina=p=>{ let best=null, bd=Infinity; for(const z of pillole){ const dx=Math.abs(p.x-z.x), dy=Math.abs(p.y-z.y), d=Math.hypot(dx,dy); if(dx<=Math.max(24,z.w/2+5) && dy<=22 && d<bd){ best=z; bd=d; } } return best && best.q; };

  function etichette(t){
    const s=view.s, notte=ov.classList.contains('notte'), T=spessoreMuro(), K=metriPerUnita(); ctx.textAlign='center'; ctx.textBaseline='middle';
    const presi=pillole.map(z=>[z.x-z.w/2-2, z.y-15, z.x+z.w/2+2, z.y+15]);
    infissi.forEach(f=>{
      if((f.tipo!=='porta' && f.tipo!=='portafinestra') || !muroDi(f)) return;
      const h=f.w/2/K, or=f.o==='H', g=anta(f.o, or?{x:f.x-h,y:f.y}:{x:f.x,y:f.y-h}, or?{x:f.x+h,y:f.y}:{x:f.x,y:f.y+h}, f.verso), q=[g.e,g.c,g.l].map(toScreen);
      presi.push([Math.min(...q.map(a=>a.x))-2, Math.min(...q.map(a=>a.y))-2, Math.max(...q.map(a=>a.x))+2, Math.max(...q.map(a=>a.y))+2]);
    });
    regions.forEach((r,i)=>{
      const bw=(r.maxx-r.minx+1)*CELL*s-spessoreMuro(), bh=(r.maxy-r.miny+1)*CELL*s-spessoreMuro();
      if(bw<30 || bh<16) return;
      let p=toScreen({x:(r.lc.gx+.5)*CELL, y:(r.lc.gy+.5)*CELL});
      if(p.x<-60||p.y<-30||p.x>W+60||p.y>H+30) return;
      // il nome si rimpicciolisce prima di accorciarsi; sotto, i metri quadri se ci stanno
      const nome=r.data && r.data.name, larg=(x,f)=>{ ctx.font=f; return ctx.measureText(x).width; }, max=bw-6, F=z=>`600 ${z}px ${TESTO}`;
      const base= bh<48 || bw<84 ? 14 : 16; let fs=nome?base:14, txt=nome || ['Che stanza è?','Nome?','?'].find(x=>larg(x,F(14))<=max) || '?';
      while(fs>11 && larg(txt,F(fs))>max) fs--;
      if(larg(txt,F(fs))>max && larg(txt,F(10))<=max) fs=10;            // intero e un filo più piccolo, piuttosto che senza l'ultima lettera
      if(larg(txt,F(fs))>max){ while(txt.length>1 && larg(txt+'.',F(fs))>max) txt=txt.slice(0,-1); txt= txt.length>2 ? txt.trim()+'.' : ''; }
      let due=null;
      if(misurato(r.data)) due={txt:f2(calcola(r.data, r).floor)+' m²', font:`500 ${Math.min(base,fs+1)-1}px ${CIFRE}`, col:t.sub};
      else if(r.manca && !notte) due={txt:'manca 1 misura', font:`500 13px ${TESTO}`, col:t.allarme};
      if(due && (bh<fs*2.6 || larg(due.txt,due.font)>max)) due=null;
      const lh=fs+4, qui=p, rett=rettangoli(r,i).map(q=>{ const z=toScreen({x:q[0],y:q[1]}); return [z.x, z.y, q[2]*s, q[3]*s]; });
      const posto=()=>postoLibero(qui.x, qui.y, Math.max(txt?larg(txt,F(fs)):0, due?larg(due.txt,due.font):0)+T+4, (due?lh*2:fs+3)+T, rett, presi);
      if(!txt && !due) return;
      p=posto(); if(due && txt && p.sotto>60){ due=null; p=posto(); }     // non ci stanno tutti e due: resta il nome
      const y0=p.y-(due?lh/2:0);
      if(txt){ ctx.font=F(fs); ctx.fillStyle=nome?t.testo:t.ghiaccio; ctx.fillText(txt, p.x, y0); }
      if(due){ ctx.font=due.font; ctx.fillStyle=due.col; ctx.fillText(due.txt, p.x, y0+lh); }
    });
  }
  // Foglio vuoto: un esempio del gesto, poi cosa fare.
  function invito(t){
    const a=areaLibera(), cx=(a.x0+a.x1)/2, cy=Math.max(a.y0+92, (a.y0+a.y1)/2-34), l=Math.min(92,(a.x1-a.x0)*.3), h=58;
    ctx.strokeStyle=t.sub; ctx.lineWidth=2; ctx.lineCap='round'; ctx.lineJoin='round'; ctx.setLineDash([7,8]);
    ctx.beginPath(); ctx.moveTo(cx-l,cy+h*.35); ctx.lineTo(cx-l,cy-h); ctx.lineTo(cx+l,cy-h); ctx.lineTo(cx+l,cy+h); ctx.lineTo(cx-l*.3,cy+h); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle=t.lin; ctx.globalAlpha=.25; ctx.beginPath(); ctx.arc(cx-l*.3,cy+h,17,0,7); ctx.fill(); ctx.globalAlpha=1; ctx.beginPath(); ctx.arc(cx-l*.3,cy+h,7,0,7); ctx.fill();
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillStyle=t.testo; ctx.font=`700 21px ${TESTO}`; ctx.fillText('Disegna qui i muri', cx, cy+h+50);
    ctx.fillStyle=t.sub; ctx.font=`400 16px ${TESTO}`; ctx.fillText('Col dito, come viene: li raddrizzo io.', cx, cy+h+77);
  }

  function draw(){
    needDraw=false;
    const t=tok(), now=performance.now(), s=view.s, T=spessoreMuro(), notte=ov.classList.contains('notte');
    const schermo=()=>ctx.setTransform(dpr,0,0,dpr,0,0), foglio=()=>ctx.setTransform(dpr*s,0,0,dpr*s,dpr*view.tx,dpr*view.ty);
    schermo(); ctx.globalAlpha=1; ctx.setLineDash([]);
    ctx.fillStyle=t.carta; ctx.fillRect(0,0,W,H);
    griglia(t);
    if(grid){
      foglio();
      // un unico tracciato per colore: niente sovrapposizioni, quindi niente righine
      const riempi=(quali, col, al)=>{ ctx.beginPath(); for(const run of grid.runs) if(quali(run.r)) ctx.rect(run.x, run.y, run.w, CELL); ctx.fillStyle=col; ctx.globalAlpha=al; ctx.fill(); ctx.globalAlpha=1; };
      riempi(r=>r>=0 && r!==selRegion, t.lin, notte?.05:.08);
      if(selRegion>=0) riempi(r=>r===selRegion, t.lin, notte?.24:.26);
      // stanze appena chiuse: si accendono e si spengono
      if(flash){
        const k=Math.min(1,(now-flash.t0)/900);
        riempi(r=>flash.ids.has(r), t.lin, .5*(1-k)*(k<.15?k/.15:1));
        if(k>=1) flash=null; else requestDraw();
      }
      schermo();
    }
    disegnaMuri(muriVisti(), T, t);
    const pieno=(w,col)=>{ ctx.strokeStyle=col; ctx.lineWidth=T+2.6; ctx.lineCap='square'; riga(toScreen({x:w.x1,y:w.y1}), toScreen({x:w.x2,y:w.y2})); };
    if(walls[selWall]) pieno(walls[selWall], t.lin);
    if(quotaMuro){
      const w=quotaMuro, a=toScreen({x:w.x1,y:w.y1}), b=toScreen({x:w.x2,y:w.y2});
      ctx.lineCap='round'; ctx.strokeStyle=t.rosso; ctx.globalAlpha=.25; ctx.lineWidth=T+16; riga(a,b); ctx.globalAlpha=1; pieno(w, t.rosso);
    }
    if(spostaMuro) pieno(spostaMuro.ora, t.lin);
    // vani considerati chiusi: tratteggio
    if(virtuali.length){
      ctx.strokeStyle=t.ghiaccio; ctx.lineWidth=2; ctx.lineCap='butt'; ctx.setLineDash([6,5]);
      for(const w of virtuali) riga(toScreen({x:w.x1,y:w.y1}), toScreen({x:w.x2,y:w.y2}));
      ctx.setLineDash([]);
    }
    if(infissi.length){ const K=metriPerUnita(); for(const f of infissi) if(muroDi(f)) disegnaInfisso(f, T, t, K); }
    if(ghost){
      const k=Math.min(1,(now-ghost.t0)/500);
      ctx.globalAlpha=1-k; ctx.lineCap='square'; ctx.strokeStyle=t.ghiaccio; ctx.lineWidth=T;
      for(const w of ghost.walls) riga(toScreen({x:w.x1,y:w.y1}), toScreen({x:w.x2,y:w.y2}));
      ctx.globalAlpha=1; if(k>=1) ghost=null; else requestDraw();
    }
    if(drawing && drawing.pts.length>1){
      // anteprima: i muri come verranno raddrizzati, già mentre il dito disegna
      if(drawing.pts.length>3 && pathLen(drawing.spts)>=14){
        if(!drawing.tp || now-drawing.tp>50){ drawing.prev=correggi(drawing.pts); drawing.tp=now; }
        if(drawing.prev && drawing.prev.length){
          ctx.globalAlpha=.5; ctx.strokeStyle=t.lin; ctx.lineWidth=T; ctx.lineCap='square'; ctx.beginPath();
          for(const w of drawing.prev){ const a=toScreen({x:w.x1,y:w.y1}), b=toScreen({x:w.x2,y:w.y2}); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); }
          ctx.stroke(); ctx.globalAlpha=1;
        }
      }
      ctx.strokeStyle=t.ghiaccio; ctx.lineWidth=2.5; ctx.lineCap=ctx.lineJoin='round'; ctx.beginPath();
      drawing.pts.forEach((q,i)=>{ const p=toScreen(q); i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y); });
      ctx.stroke();
    }
    disegnaMisure(t);
    etichette(t);      // dopo le misure: i nomi si mettono dove c'è posto
    disegnaDistanze(t);
    if(!walls.length && !drawing) invito(t);
    // calamita: dove si aggancerà il tratto
    if(drawing && magnete){
      const m=toScreen(magnete);
      ctx.fillStyle=t.ghiaccio; ctx.globalAlpha=.25; ctx.beginPath(); ctx.arc(m.x,m.y,15,0,7); ctx.fill();
      ctx.globalAlpha=1; ctx.beginPath(); ctx.arc(m.x,m.y,5.5,0,7); ctx.fill();
    }
    // la gomma sotto il dito
    if(erasing && cursor){
      ctx.beginPath(); ctx.arc(cursor.x,cursor.y,GOMMA,0,7); ctx.fillStyle=t.rosso; ctx.globalAlpha=.3; ctx.fill(); ctx.globalAlpha=1;
      ctx.strokeStyle=t.rosso; ctx.lineWidth=2; ctx.stroke();
    }
  }

  /* ── in basso: i metri quadri, gli attrezzi, i tre passi ── */
  const drawer=$('drawer'), handle=$('handle'), btnGiro=$('btnGiro'), btnMore=$('btnMore'), menu=$('menu');
  const fuori=()=> docRef ? docRef.locali.filter(l=>l.inPianta===false) : [];     // stanze senza disegno (scale, facciata…)
  const quante=n=>n===1?'1 stanza':n+' stanze';
  function apriCassetto(on){ drawer.hidden=!on; handle.setAttribute('aria-expanded', on?'true':'false'); if(on){ zitto(); chiudiPop(); chiudiMenu(); } }
  handle.addEventListener('click', ()=>apriCassetto(true));
  $('miStanze').addEventListener('click', ()=>apriCassetto(true));
  $('dClose').addEventListener('click', ()=>apriCassetto(false));
  drawer.addEventListener('click', e=>{ if(e.target===drawer) apriCassetto(false); });

  // L'attrezzo in mano: muro (si disegna), porta e finestra (si tocca un muro), gomma.
  function prendi(a){
    if((a==='porta'||a==='finestra'||a==='gomma') && !walls.length){ toast('Prima disegna un muro col dito'); a='muro'; }
    strumento=a; cursor=null; chiudiPop();
    $('pzAttrezzi').querySelectorAll('[data-att]').forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.att===a)));
    dritta(); requestDraw();
  }
  $('pzAttrezzi').addEventListener('click', e=>{ const b=e.target.closest('[data-att]'); if(b){ chiudiNomi(); prendi(b.dataset.att===strumento ? 'muro' : b.dataset.att); } });
  // La riga sotto al nome del cliente dice sempre cosa si può fare adesso.
  function dritta(){
    $('pzDritta').textContent= strumento==='porta' ? 'tocca un muro per la porta' : strumento==='finestra' ? 'tocca un muro per la finestra' : strumento==='gomma' ? 'striscia sui muri da togliere'
      : !walls.length ? 'disegna i muri col dito' : !regions.length ? 'chiudi il giro dei muri' : daFare.length ? 'tocca un «?» per misurare' : 'tocca una misura per cambiarla';
  }
  function testa(){
    if(!aperto) return;
    const n=alChiudere && alChiudere.nome ? alChiudere.nome() : ''; $('pzNome').textContent=n||'Chi è il cliente?'; renderPanel();
  }
  $('pzCliente').addEventListener('click', ()=>{ chiudiPop(); if(alChiudere && alChiudere.cliente) alChiudere.cliente(); });
  $('pzBarra').addEventListener('click', e=>{
    const s=e.target.closest('[data-step]'), n=s ? +s.dataset.step : (e.target.closest('[data-a="avanti"]') ? 2 : 1); if(n===1) return;
    if(!regions.length && !fuori().length){ toast(walls.length ? 'Il giro dei muri non è chiuso: finisci almeno una stanza' : 'Disegna almeno una stanza. Se il disegno non ti serve: Altro, poi Continua senza disegno', 5000); return; }
    const cb=alChiudere; chiudi(); if(cb && cb.vai) cb.vai(n);
  });

  function conto(tf, mis, n){
    const m=$('sumMain'), s=$('sumSub'), manca=daFare.length; let a='', b='';
    if(troppoGrande){ a='Disegno troppo esteso'; b='da Altro, Centra il disegno'; }
    else if(mis){ a=`${f2(tf)}<i>m²</i>`; b= mis===n ? `in ${quante(n)}` : `in ${quante(mis)} su ${n}`; }
    else if(n){ a= manca===1 ? '1 misura' : `${manca} misure`; b='da prendere'; }
    m.innerHTML=a; s.textContent=b; handle.hidden=!a; handle.classList.toggle('pieno', !!mis && !troppoGrande);
    btnGiro.hidden= !manca || !!giro; $('giroTxt').textContent= quote.length || mis ? 'Continua' : 'Misura i muri';
    dritta();
  }
  function renderPanel(){
    daFare= regions.length && !troppoGrande ? lungoIlGiro() : [];
    let tf=0, tw=0, mis=0;
    const riga=(nome, mq, sotto, att)=>`<button class="pz-row" type="button" ${att}><span class="pz-rn">${nome}</span><span class="pz-rv${mq?'':' pz-muto'}">${mq||'senza misure'}</span><span class="pz-rs">${sotto}</span></button>`;
    const righe=regions.map((r,i)=>{
      const d=r.data, nome=esc(nomeLocale(r,i)); if(!misurato(d)) return riga(nome, '', '<i>Tocca per nome e misure</i>', `data-r="${i}"`);
      const c=calcola(d,r); tf+=c.floor; tw+=c.walls; mis++;
      return riga(nome, f2(c.floor)+' m²', `<span>${f2(d.L)} × ${f2(d.W)} m</span><span><i>altezza</i> ${f2(d.H>0?d.H:2.7)}</span><span><i>pareti</i> ${f1(c.walls)} m²</span>${c.ded>0?`<span><i>porte e finestre</i> −${f1(c.ded)}</span>`:''}`, `data-r="${i}"`);
    });
    const altre=fuori().map(l=>{ const s=locSup(l); if(s){ tf+=s.pavimento; tw+=s.pareti; mis++; }
      return `<div class="pz-fuori">${riga(esc(l.nome||'Senza nome'), s?f2(s.pavimento)+' m²':'', '<i>fuori dalla pianta</i>', `data-fuori="${l.id}"`)}<button type="button" class="wz-del" data-via="${l.id}" aria-label="Elimina ${esc(l.nome||'')}">${ico('cestino')}</button></div>`; });
    const n=regions.length+altre.length, mancanti=n-mis;
    conto(tf, mis, n);
    if(troppoGrande){ rowsEl.innerHTML='<p class="pz-empty">Sul foglio ci sono linee molto lontane tra loro: da Altro scegli «Centra il disegno», poi con la gomma togli quelle finite lì per sbaglio.</p>'; totalsEl.hidden=true; return; }
    let testo='';
    if(!regions.length) testo='<p class="pz-empty">Quando il giro dei muri si chiude, la stanza compare qui con i suoi metri quadri.</p>';
    else if(inScala) testo=`<p class="pz-scalanote">Il disegno è in scala: le proporzioni sono quelle vere.</p>`+(avvisi.length?`<div class="pz-warnbox"><b>Misure che non tornano</b>${avvisi.map(a=>`<span>${esc(a)}</span>`).join('')}<span>Due stanze sulla stessa parete devono avere quella misura in comune. Se sono diverse, disegna due pareti separate o correggi le misure.</span></div>`:'');
    else if(regions.some(r=>misurato(r.data))) testo=`<button class="pz-scala" type="button" data-scala>Metti in scala il disegno</button><p class="pz-scalanote">Succede da solo quando tutte le stanze hanno le misure.</p>`;
    rowsEl.innerHTML=testo+righe.join('')+altre.join('');
    totalsEl.hidden=!mis;
    totalsEl.innerHTML=`<div><span>Pavimenti</span><b>${f2(tf)} m²</b></div><div class="pz-acc"><span>Pareti</span><b>${f2(tw)} m²</b></div>
      ${mancanti?`<div class="pz-note">${mancanti===1?'Una stanza è ancora senza misure e non è nel totale.':mancanti+' stanze sono ancora senza misure e non sono nel totale.'}</div>`:''}`;
  }
  rowsEl.addEventListener('click', e=>{
    if(e.target.closest('[data-scala]')){ apriCassetto(false); mettiInScala(); return; }
    const v=e.target.closest('[data-via]'); if(v){ snapshot(); if(alChiudere && alChiudere.elimina && alChiudere.elimina(+v.dataset.via)) renderPanel(); else { hist.pop(); bottoniStoria(); } return; }
    const f=e.target.closest('[data-fuori]'); if(f){ apriFuori(+f.dataset.fuori); return; }
    const b=e.target.closest('[data-r]'); if(b){ apriCassetto(false); apriModal(+b.dataset.r); }
  });
  function apriFuori(id){ if(!alChiudere || !alChiudere.fuori) return; snapshot(); apriCassetto(false); alChiudere.fuori(id); renderPanel(); }
  $('pzFuori').addEventListener('click', ()=>apriFuori(null));

  function aggiorna(){ const f=aggiornaModello(); renderPanel(); requestDraw(); saveSoon(); if(vista3D()) costruisci3D(false); return f; }

  /* ── avvisi ── */
  let toastT=null;
  function zitto(){ clearTimeout(toastT); toastEl.hidden=true; }      // il messaggio di prima non copre la schermata che si apre
  function toast(msg, ms){
    toastEl.textContent=msg; toastEl.hidden=false;
    clearTimeout(toastT); toastT=setTimeout(zitto, ms||Math.max(2200, msg.length*55));
  }

  /* ── finestra misure ── */
  const modal=$('modal'), form=$('form'), fName=$('fName'), fL=$('fL'), fW=$('fW'), fH=$('fH');
  const out={floor:$('rFloor'), ceil:$('rCeil'), walls:$('rWalls'), per:$('rPer')};
  $('chips').innerHTML=NOMI.map(n=>`<button type="button" class="pz-chip">${n}</button>`).join('');
  const evidenziaNome=()=>document.querySelectorAll('#chips .pz-chip').forEach(c=>c.classList.toggle('on', c.textContent===fName.value.trim()));
  $('chips').addEventListener('click', e=>{
    const lg=e.target.closest('[data-lega]');
    if(lg){ const ri=selRegion; chiudiModal(); legaLocale(ri, +lg.dataset.lega); return; }
    const c=e.target.closest('.pz-chip'); if(c){ fName.value=c.textContent; evidenziaNome(); }
  });
  fName.addEventListener('input', evidenziaNome);
  const fmtIn=v=> v>0 ? v.toFixed(2).replace('.',',') : '';
  function aggiornaRisultati(){
    const d={L:num(fL.value), W:num(fW.value), H:num(fH.value)||(docRef&&docRef.H)||2.7};
    if(!misurato(d)){ Object.values(out).forEach(o=>o.textContent='—'); return; }
    const c=calcola(d, regions[selRegion]);
    out.floor.textContent=f2(c.floor)+' m²'; out.ceil.textContent=f2(c.ceil)+' m²';
    out.walls.textContent=f2(c.walls)+' m²';
    out.per.textContent=f2(c.per)+' m';
  }
  [fL,fW,fH].forEach(el=>el.addEventListener('input', aggiornaRisultati));
  // Invio (anche dal laser) passa da lunghezza a larghezza ad altezza, poi salva
  fL.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key==='Tab'){ e.preventDefault(); fW.focus(); fW.select(); } });
  fW.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key==='Tab'){ e.preventDefault(); fH.focus(); fH.select(); } });
  function apriModal(ri){ zitto();
    const r=regions[ri]; if(!r) return;
    selRegion=ri; requestDraw();
    const d=r.data;
    fName.value= d && d.name ? d.name : '';
    fName.placeholder='Nome della stanza';
    fL.value= d ? fmtIn(d.L) : ''; fW.value= d ? fmtIn(d.W) : '';
    fH.value= d && d.H>0 ? fmtIn(d.H) : '2,70';
    const esist=daCollegare();
    $('chips').innerHTML=esist.map(l=>`<button type="button" class="pz-chip pz-chip-loc" data-lega="${l.id}">${esc(l.nome)}</button>`).join('')+
      NOMI.map(n=>`<button type="button" class="pz-chip">${n}</button>`).join('');
    aggiornaRisultati(); evidenziaNome();
    modal.hidden=false;
    if(matchMedia('(pointer:fine)').matches) setTimeout(()=>fName.focus(),30);
  }
  function chiudiModal(){ modal.hidden=true; selRegion=-1; requestDraw(); }
  form.addEventListener('submit', e=>{
    e.preventDefault();
    const r=regions[selRegion]; if(!r){ chiudiModal(); return; }
    fL.value=misConferma(fL.value); fW.value=misConferma(fW.value);
    const ck=controllaStanza(r, num(fL.value), num(fW.value));
    if(ck.errore){ toast(ck.errore, 6000); return; }
    if(ck.dubbio && !confirm(ck.dubbio)) return;
    snapshot();
    if(!r.data || !locDi(r.data.locId)) collegaLocali();
    const l=r.data && locDi(r.data.locId); if(!l){ chiudiModal(); return; }
    const nL=num(fL.value), nW=num(fW.value);
    const assi={L:nL!==l.L, W:nW!==l.W}, cambiate = assi.L || assi.W;
    l.nome=fName.value.trim(); l.L=nL; l.W=nW; l.H=num(fH.value)||(docRef&&docRef.H)||2.7;
    const anche=fissa(r, l, assi);
    if(cambiate && inScala){ inScala=false; avvisi=[]; }
    chiudiModal(); aggiorna();
    const tutte=regions.length && regions.every(x=>misurato(x.data));
    if(tutte && !inScala){ setTimeout(mettiInScala, 300); return; }   // l'ultima misura mette in scala da sola
    const restano=regions.filter(x=>!misurato(x.data)).length;
    toast(anche.length ? `Salvato, stesso lato anche in ${anche.join(', ')}` : locMisurato(l) ? (restano ? `Salvato, ${restano===1?'manca ancora una stanza':'mancano ancora '+restano+' stanze'}` : 'Misure salvate') : 'Nome salvato. Le misure quando vuoi.');
  });
  $('mClose').addEventListener('click', chiudiModal);
  $('mCancel').addEventListener('click', chiudiModal);
  modal.addEventListener('click', e=>{ if(e.target===modal) chiudiModal(); });

  /* ── guida ── */
  const helpModal=$('helpModal');
  const apriGuida=()=>{ zitto(); chiudiMenu(); helpModal.hidden=false; };
  const chiudiGuida=()=>{ helpModal.hidden=true; try{ localStorage.setItem(KEY_HELP,'1'); }catch(_){} };
  $('hClose').addEventListener('click', chiudiGuida);
  $('hOk').addEventListener('click', chiudiGuida);
  helpModal.addEventListener('click', e=>{ if(e.target===helpModal) chiudiGuida(); });

  /* ── annulla e "Altro" ── */
  $('btnUndo').addEventListener('click', undo);
  $('btnRedo').addEventListener('click', ()=>{ redo(); etichetteMenu(); });
  const stato_=(id,t)=>{ const i=$(id).querySelector('i'); if(i) i.textContent=t; };
  function etichetteMenu(){
    stato_('miLaser', modoLaser?'acceso':'spento'); stato_('miSpess', spess?Math.round(spess*100)+' cm':'senza spessore'); stato_('miAperture', chiudiAperture?'sì':'no');
    $('btnRedo').disabled=!fut.length; $('mi3d').disabled=$('miFit').disabled=$('miClear').disabled=!walls.length;
    $('miScala').hidden= inScala || !regions.some(r=>misurato(r.data));
  }
  function chiudiMenu(){ menu.hidden=true; btnMore.setAttribute('aria-expanded','false'); }
  btnMore.addEventListener('click', ()=>{ chiudiPop(); chiudiNomi(); etichetteMenu(); menu.hidden=false; btnMore.setAttribute('aria-expanded','true'); });
  $('menuX').addEventListener('click', chiudiMenu);
  menu.addEventListener('click', e=>{ if(e.target===menu) chiudiMenu(); });
  $('mi3d').addEventListener('click', ()=>apri3D());
  $('miFit').addEventListener('click', ()=>{ chiudiMenu(); inquadra(true); });
  $('miHelp').addEventListener('click', apriGuida);
  $('miScala').addEventListener('click', ()=>{ chiudiMenu(); mettiInScala(); });
  $('miTogli').addEventListener('click', ()=>{
    if(walls.length && !confirm('Tolgo il disegno. Le stanze restano, con le loro misure e i loro lavori. Continuo?')) return;
    const cb=alChiudere; chiudi(); if(cb && cb.togli) cb.togli();
  });
  $('miAperture').addEventListener('click', ()=>{
    snapshot(); chiudiAperture=!chiudiAperture; aggiorna(); etichetteMenu();
    toast(chiudiAperture ? 'Un vano aperto nel muro divide due stanze' : 'Un vano aperto unisce le due stanze in una sola');
  });
  const SPESSORI=[0,.08,.10,.12,.15,.20];
  $('miSpess').addEventListener('click', ()=>{            // ogni tocco passa allo spessore successivo
    snapshot(); spess=SPESSORI.find(x=>x>spess+.001)||0; aggiorna(); etichetteMenu();
    if(inScala){ scalaCore(); renderPanel(); requestDraw(); saveSoon(); }
  });
  $('miClear').addEventListener('click', ()=>{
    if(!confirm('Cancello tutto il disegno? Con Annulla puoi riaverlo.')) return;
    chiudiMenu(); snapshot();
    // via anche i locali nati dal disegno: restano solo quelli scritti a mano
    if(docRef) docRef.locali=docRef.locali.filter(l=>!l.daPianta);
    walls=[]; roomsData=[]; infissi=[]; quote=[]; tagli=[]; perse=[]; spans=null; inScala=false; avvisi=[]; aggiorna(); prendi('muro'); toast('Foglio vuoto. Con Annulla lo riprendi.');
  });
  document.addEventListener('keydown', e=>{
    if(!aperto || typeof _wzFoglio!=='undefined' && _wzFoglio) return;
    if(e.key==='Escape'){
      if(!pop.hidden) chiudiPop();
      else if(!infModal.hidden) chiudiInfisso();
      else if(!modal.hidden) chiudiModal();
      else if(!helpModal.hidden) chiudiGuida();
      else if(!menu.hidden) chiudiMenu();
      else if(!drawer.hidden) apriCassetto(false);
      else if(!quotaModal.hidden) finisciQuota();
      else if(vista3D()) chiudi3D();
      else if(strumento!=='muro') prendi('muro');
      else indietro();
      return;
    }
    const k=e.key.toLowerCase(), inCampo=e.target.closest && e.target.closest('input');
    if((e.ctrlKey||e.metaKey) && !inCampo && modal.hidden && infModal.hidden && quotaModal.hidden){
      if(k==='z' && !e.shiftKey){ e.preventDefault(); undo(); }
      else if(k==='y' || (k==='z' && e.shiftKey)){ e.preventDefault(); redo(); }
    }
  });

  /* ── inquadratura e zoom ── */
  function areaLibera(){
    const box=id=>$(id).getBoundingClientRect(), y0=box('pzTesta').bottom+16;
    if(!quotaModal.hidden){ const a=box('qTacche').bottom+14, d=quotaModal.querySelector('.mis-pan').getBoundingClientRect().left; return {x0:26, x1:d>W*.4 ? d-22 : W-26, y0:a, y1:Math.max(a+60, box('qNum').top-8)}; }
    const at=box('pzAttrezzi'), lato=at.width>0 && at.width<200 && at.left>W/2, giu=$('pzPiede').querySelector('.pz-conto').getBoundingClientRect().top;
    if(lato && W>H){      // telefono girato: la pianta sta tra i metri quadri e gli attrezzi
      const g=btnGiro.hidden ? null : box('btnGiro');
      return {x0:Math.max(26,box('handle').right+14), x1:Math.min(at.left, g?g.left:W)-16, y0, y1:Math.max(y0+80, box('pzBarra').top-14)};
    }
    return {x0:26, x1:lato ? at.left-20 : W-26, y0, y1:Math.max(y0+80, Math.min(giu, H)-14)};
  }
  // Come mettere il foglio perché tutta la pianta stia nello spazio libero.
  function vistaIntera(){
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const w of walls){ x0=Math.min(x0,w.x1); y0=Math.min(y0,w.y1); x1=Math.max(x1,w.x2); y1=Math.max(y1,w.y2); }
    const a=areaLibera();
    // le porte che si aprono verso fuori restano intere: usano prima il margine, poi rimpiccioliscono la pianta
    const B=[x0,y0,x1,y1], K=metriPerUnita(), s0=Math.min((a.x1-a.x0-20)/Math.max(x1-x0,CELL*4), (a.y1-a.y0-20)/Math.max(y1-y0,CELL*4)), fuori=v=>Math.max(0, v-26/s0);
    for(const f of infissi){
      if(f.tipo==='finestra' || !muroDi(f)) continue;
      const h=f.w/2/K, or=f.o==='H', l=anta(f.o, or?{x:f.x-h,y:f.y}:{x:f.x,y:f.y-h}, or?{x:f.x+h,y:f.y}:{x:f.x,y:f.y+h}, f.verso).l;
      x0=Math.min(x0, B[0]-fuori(B[0]-l.x)); y0=Math.min(y0, B[1]-fuori(B[1]-l.y)); x1=Math.max(x1, B[2]+fuori(l.x-B[2])); y1=Math.max(y1, B[3]+fuori(l.y-B[3]));
    }
    const bw=Math.max(x1-x0,CELL*4), bh=Math.max(y1-y0,CELL*4);
    const s=Math.max(.03, Math.min(4, Math.min((a.x1-a.x0-20)/bw, (a.y1-a.y0-20)/bh)));
    return {s, tx:(a.x0+a.x1)/2-(x0+x1)/2*s, ty:(a.y0+a.y1)/2-(y0+y1)/2*s, a, b:[x0,y0,x1,y1]};
  }
  // Porta il foglio alla vista v, di colpo o scivolando. Un'altra inquadratura, o un dito sul foglio, chiude il movimento in corso.
  let volo=null;                      // la vista d'arrivo, finché il foglio si muove
  const atterra=()=>{ if(volo){ view=volo; volo=null; } };
  function vai(v, anim){
    const fine={s:v.s, tx:v.tx, ty:v.ty};
    if(!anim || !ctx || matchMedia('(prefers-reduced-motion: reduce)').matches){ volo=null; view=fine; requestDraw(); saveSoon(); return; }
    const da={...view}, t0=performance.now(); volo=fine;
    (function passo(){
      if(volo!==fine) return;
      const k=Math.min(1,(performance.now()-t0)/260), e=1-Math.pow(1-k,3);
      if(k===1) atterra(); else view={s:da.s+(fine.s-da.s)*e, tx:da.tx+(fine.tx-da.tx)*e, ty:da.ty+(fine.ty-da.ty)*e};
      draw(); if(k<1) requestAnimationFrame(passo); else saveSoon();
    })();
  }
  const inquadra=anim=>vai(walls.length ? vistaIntera() : {s:1, tx:W/2, ty:H/2}, anim && walls.length>0);
  function zoomAt(p, f){
    const s=Math.max(.03, Math.min(8, view.s*f)); f=s/view.s;
    view={s, tx:p.x-(p.x-view.tx)*f, ty:p.y-(p.y-view.ty)*f};
  }

  /* ── input: un dito disegna, due dita spostano e zoomano ── */
  const sp=e=>{ const r=cv.getBoundingClientRect(); return {x:e.clientX-r.left, y:e.clientY-r.top}; };
  cv.addEventListener('contextmenu', e=>e.preventDefault());
  // niente gesti del telefono sul foglio: dopo un tratto veloce il tocco seguente non va perso, e la casella della misura resta attiva
  cv.addEventListener('touchstart', e=>{ if(e.cancelable) e.preventDefault(); }, {passive:false});
  cv.addEventListener('pointerdown', e=>{
    if(!modal.hidden || !helpModal.hidden) return;
    if(!pop.hidden){ chiudiPop(); return; }   // il primo tocco chiude solo il menu del muro
    chiudiNomi(); atterra();
    try{ cv.setPointerCapture(e.pointerId); }catch(_){}
    const p=sp(e);
    ptrs.set(e.pointerId, p);
    if(ptrs.size===2){
      // arriva il secondo dito: niente disegno, si passa a sposta/zoom
      fineTieni(); if(spostaMuro) finisciSpostaMuro();
      if(sposta){ if(sposta.nuova){ infissi.splice(sposta.fi,1); hist.pop(); bottoniStoria(); } sposta=null; aggiorna(); }
      if(erasing && erasing.fatto) aggiorna();
      drawing=null; erasing=null; lastTap=null; gestureLock=true;
      const [a,b]=[...ptrs.values()];
      gesture={d0:Math.max(1,dist(a,b)), m0:{x:(a.x+b.x)/2, y:(a.y+b.y)/2}, v0:{...view}};
      requestDraw(); return;
    }
    if(ptrs.size>2 || gestureLock) return;
    if(e.pointerType==='mouse' && (e.button===1 || e.button===2 || e.shiftKey)){
      panning={id:e.pointerId, p0:p, v0:{...view}}; return;
    }
    if(e.pointerType==='mouse' && e.button!==0) return;
    // mentre si misura il dito sposta il foglio, non disegna
    if(!quotaModal.hidden){ panning={id:e.pointerId, p0:p, v0:{...view}, tocco:true}; return; }
    if(strumento==='gomma'){ erasing={id:e.pointerId}; cursor=p; cancella(p); requestDraw(); return; }
    // porta o finestra: compare sotto al dito e lo segue finché non si lascia
    if(strumento!=='muro' && infissoVicino(toWorld(p), 18)<0){
      const wp=toWorld(p), mi=muroVicino(wp, 26);
      if(mi>=0){
        if(mettiApertura(mi, wp, strumento)){ const f=infissi[infissi.length-1]; sposta={id:e.pointerId, fi:infissi.length-1, muro:Object.assign({}, walls[mi]), c0:f.o==='H'?f.x:f.y, p0:wp, nuova:strumento}; }
        requestDraw(); return;
      }
    }
    drawing={id:e.pointerId, pts:[toWorld(p)], spts:[p]};
    magnete=null;
    // dito tenuto fermo su porta/finestra: dopo mezzo secondo si sposta
    const fi=infissoVicino(toWorld(p), 22);
    if(fi>=0) tieni={id:e.pointerId, fi, p0:p, t:setTimeout(avviaSposta, 450)};
    else { const mi=muroVicino(toWorld(p), 16); if(mi>=0) tieni={id:e.pointerId, muro:walls[mi], p0:p, t:setTimeout(avviaSposta, 600)}; }
    requestDraw();
  });
  /* ── SPOSTARE PORTE E FINESTRE ──
     Tenendo premuto mezzo secondo su un'apertura, la si trascina lungo i muri
     (anche su un altro muro); l'apertura resta sempre tutta dentro il muro. */
  let tieni=null, sposta=null;
  function fineTieni(){ if(tieni){ clearTimeout(tieni.t); tieni=null; } }
  function avviaSposta(){
    if(!tieni || !(tieni.muro || infissi[tieni.fi])) return;
    const t=tieni; tieni=null;
    if(t.muro){ avviaSpostaMuro(t); return; }
    drawing=null; magnete=null;
    snapshot();
    const f=infissi[t.fi], w=muroDi(f);
    if(!w) return;
    // resta sul suo muro, tra i due spigoli della stanza, e si muove quanto
    // il dito (anche di poco), senza saltare dove sta il dito
    sposta={id:t.id, fi:t.fi, muro:Object.assign({}, w), c0: f.o==='H'?f.x:f.y, p0:toWorld(t.p0)};
    try{ navigator.vibrate && navigator.vibrate(15); }catch(_){}
    toast('Trascina lungo il muro e lascia', 2200);
    requestDraw();
  }
  function trascina(p){
    const f=infissi[sposta.fi]; if(!f) return;
    const wp=toWorld(p), K=metriPerUnita(), half=f.w/2/K, m=sposta.muro, hor=f.o==='H';
    const da=hor?m.x1:m.y1, a=hor?m.x2:m.y2;
    if(a-da<2*half) return;
    const c=Math.min(a-half, Math.max(da+half, sposta.c0+(hor? wp.x-sposta.p0.x : wp.y-sposta.p0.y)));
    if(hor) f.x=c; else f.y=c;
    requestDraw();
  }
  /* ── SPOSTARE UN MURO ──
     Tenendo premuto su un muro lo si sposta di lato: i muri attaccati si
     allungano o si accorciano. Prima della messa in scala il disegno è solo uno
     schizzo e le misure scritte restano; dopo, spostare il muro cambia le misure. */
  let spostaMuro=null;
  function avviaSpostaMuro(t){
    drawing=null; magnete=null;
    const w=trattoDi(t.muro), hor=w.y1===w.y2, c0=hor?w.y1:w.x1, a=hor?w.x1:w.y1, b=hor?w.x2:w.y2;
    let lo=-Infinity, hi=Infinity; const MIN=2*CELL, K=metriPerUnita();
    const limita=v=>{ if(v<c0) lo=Math.max(lo,v+MIN); else hi=Math.min(hi,v-MIN); };
    walls.forEach(o=>{
      const oh=o.y1===o.y2, oc=oh?o.y1:o.x1, oa=oh?o.x1:o.y1, ob=oh?o.x2:o.y2;
      if(oh===hor){ if(oc!==c0 && oa<b && ob>a) limita(oc); }          // non si scavalca un muro parallelo
      else if(oc>=a && oc<=b){ if(oa===c0) limita(ob); else if(ob===c0) limita(oa); }
    });
    infissi.forEach(f=>{                                               // né le porte dei muri attaccati
      if((f.o==='H')===hor) return; const fc=hor?f.x:f.y, m=hor?f.y:f.x, h=f.w/2/K; if(fc<a||fc>b) return;
      if(m<c0) lo=Math.max(lo, Math.ceil((m+h)/CELL)*CELL); else hi=Math.min(hi, Math.floor((m-h)/CELL)*CELL);
    });
    if(lo>hi){ toast('Questo muro non ha spazio per spostarsi'); return; }
    const base=JSON.parse(JSON.stringify({walls, infissi, quote, tagli, roomsData}));
    snapshot();
    spostaMuro={id:t.id, hor, c0, c:c0, a, b, lo, hi, base, p0:toWorld(t.p0), ora:w, lati:spanStanze(),
      dim:new Map(docRef ? docRef.locali.map(l=>[l.id,{L:l.L, W:l.W}]) : [])};
    try{ navigator.vibrate && navigator.vibrate(15); }catch(_){}
    toast('Trascina il muro e lascia', 2200); requestDraw();
  }
  function trascinaMuro(p){
    const m=spostaMuro, wp=toWorld(p);
    const c=Math.max(m.lo, Math.min(m.hi, gs(m.c0+(m.hor ? wp.y-m.p0.y : wp.x-m.p0.x))));
    if(c!==m.c){ m.c=c; muoviMuro(m, c); requestDraw(); }
  }
  function muoviMuro(m, c){
    const {hor,c0,a,b}=m, B=JSON.parse(JSON.stringify(m.base)), dentro=v=>v>=a && v<=b, d=(c-c0)/PPM;
    const [pc,pa,pb,q1,q2]= hor ? ['y1','x1','x2','y1','y2'] : ['x1','y1','y2','x1','x2'];
    walls=B.walls; infissi=B.infissi; quote=B.quote; tagli=B.tagli; roomsData=B.roomsData;
    walls.forEach(w=>{
      if((w.y1===w.y2)===hor){ if(w[pc]===c0 && w[pa]>=a && w[pb]<=b) w[q1]=w[q2]=c; }
      else if(dentro(hor?w.x1:w.y1)){ if(w[q1]===c0) w[q1]=c; else if(w[q2]===c0) w[q2]=c; }
    });
    infissi.forEach(f=>{ if((f.o==='H')===hor && (hor?f.y:f.x)===c0 && dentro(hor?f.x:f.y)){ if(hor) f.y=c; else f.x=c; } });
    tagli.forEach(t=>{ if((hor?t.y:t.x)===c0 && dentro(hor?t.x:t.y)){ if(hor) t.y=c; else t.x=c; } });
    quote.forEach(q=>{
      if((q.o==='H')===hor){ if(q.c===c0 && q.a>=a && q.b<=b) q.c=c; return; }
      if(!dentro(q.c)) return;
      if(q.a===c0){ q.a=c; if(inScala) q.val=Math.round((q.val-d)*100)/100; }
      else if(q.b===c0){ q.b=c; if(inScala) q.val=Math.round((q.val+d)*100)/100; }
    });
    // l'aggancio stanza → locale resta dalla sua parte del muro
    const gc=c/CELL, g0=c0/CELL, k=hor?'gy':'gx', kk=hor?'gx':'gy';
    roomsData.forEach(r=>{ if(!dentro((r.anchor[kk]+.5)*CELL)) return; const v=r.anchor[k]; if(c>c0 && v>=g0 && v<gc) r.anchor[k]=gc; else if(c<c0 && v<g0 && v>=gc) r.anchor[k]=gc-1; });
    m.ora= hor ? {x1:a,y1:c,x2:b,y2:c} : {x1:c,y1:a,x2:c,y2:b};
    ricalcola();
    if(docRef && inScala) spanStanze().forEach((n,id)=>{
      const v=m.lati.get(id), l=locDi(id), o=m.dim.get(id); if(!v || !l || !o) return;
      ['L','W'].forEach(x=>{ const A=ASSI[x], diff=((n[A.b]-n[A.a])-(v[A.b]-v[A.a]))/PPM; if(o[x]>0 && !(l.auto||{})[x]) l[x]=Math.round((o[x]+diff)*100)/100; });
    });
    regions.forEach(r=>{ if(r.data) r.data=vista(r.data.ref); r._forma=null; }); if(grid) grid.met=null;
    compilaDaQuote(); regions.forEach(r=>{ if(r.data) r.data=vista(r.data.ref); }); calcolaDedotte();
  }
  function finisciSpostaMuro(){
    const m=spostaMuro; spostaMuro=null;
    if(m.c===m.c0){ hist.pop(); bottoniStoria(); requestDraw(); return; }
    spans=null; aggiorna();                          // stesse stanze, solo più grandi o più piccole
    toast(inScala ? `Muro spostato di ${Math.round(Math.abs(m.c-m.c0)/PPM*100)} cm, misure aggiornate` : (quoteValide().length ? 'Muro spostato. Le misure scritte restano.' : 'Muro spostato'), 3000);
  }
  // durante lo spostamento: distanza dell'apertura dai due capi del muro
  function disegnaDistanze(t){
    const f=sposta && infissi[sposta.fi]; if(!f) return;
    const K=metriPerUnita(), half=f.w/2/K, m=sposta.muro, hor=f.o==='H';
    const c=hor?f.x:f.y, da=hor?m.x1:m.y1, a=hor?m.x2:m.y2;
    const lati=[[da, c-half], [c+half, a]];
    ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font=`600 17px ${CIFRE}`;
    for(const [u,v] of lati){
      const mid=(u+v)/2, pt=toScreen(hor?{x:mid,y:f.y}:{x:f.x,y:mid});
      const capo= u===da ? (hor?{x:da,y:f.y}:{x:f.x,y:da}) : (hor?{x:a,y:f.y}:{x:f.x,y:a});
      const txt=f2(Math.max(0,(v-u)*K-(capiMuro(f.o, hor?f.y:f.x, hor?capo.x:capo.y, NaN)?spess/2:0))), w=ctx.measureText(txt).width+16;
      if(hor) pt.y+=spessoreMuro()/2+22; else pt.x+=spessoreMuro()/2+w/2+9;
      ctx.beginPath(); ctx.arc(pt.x-w/2+14,pt.y,14,Math.PI/2,Math.PI*1.5); ctx.arc(pt.x+w/2-14,pt.y,14,-Math.PI/2,Math.PI/2); ctx.closePath();
      ctx.fillStyle=t.ghiaccio; ctx.fill(); ctx.fillStyle=t.suGhiaccio; ctx.fillText(txt, pt.x, pt.y+1);
    }
  }
  cv.addEventListener('pointermove', e=>{
    const p=sp(e);
    if(!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, p);
    if(sposta && e.pointerId===sposta.id){ trascina(p); return; }
    if(spostaMuro && e.pointerId===spostaMuro.id){ trascinaMuro(p); return; }
    if(tieni && e.pointerId===tieni.id && dist(p, tieni.p0)>8) fineTieni();
    if(gesture && ptrs.size>=2){
      const [a,b]=[...ptrs.values()];
      const d=Math.max(1,dist(a,b)), m={x:(a.x+b.x)/2, y:(a.y+b.y)/2};
      const s=Math.max(.03, Math.min(8, gesture.v0.s*d/gesture.d0));
      const w={x:(gesture.m0.x-gesture.v0.tx)/gesture.v0.s, y:(gesture.m0.y-gesture.v0.ty)/gesture.v0.s};
      view={s, tx:m.x-w.x*s, ty:m.y-w.y*s};
      requestDraw(); return;
    }
    if(panning && e.pointerId===panning.id){
      view={s:panning.v0.s, tx:panning.v0.tx+p.x-panning.p0.x, ty:panning.v0.ty+p.y-panning.p0.y};
      requestDraw(); return;
    }
    if(drawing && e.pointerId===drawing.id){
      const evs= e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for(const ev of (evs.length?evs:[e])){
        const q=sp(ev), last=drawing.spts[drawing.spts.length-1];
        if(dist(q,last)>=2){ drawing.spts.push(q); drawing.pts.push(toWorld(q)); }
      }
      magnete= pathLen(drawing.spts)>=14 ? aggancio(toWorld(p)) : null;
      requestDraw(); return;
    }
    if(erasing && e.pointerId===erasing.id){
      const evs= e.getCoalescedEvents ? e.getCoalescedEvents() : []; (evs.length?evs:[e]).forEach(ev=>cancella(sp(ev)));
      cursor=p; requestDraw();
    }
  });
  function rilascio(e, annullato){
    if(!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if(tieni && tieni.id===e.pointerId) fineTieni();
    if(spostaMuro && e.pointerId===spostaMuro.id){ if(!ptrs.size) gestureLock=false; finisciSpostaMuro(); return; }
    if(sposta && e.pointerId===sposta.id){
      const nuova=sposta.nuova; sposta=null; aggiorna();
      if(!ptrs.size) gestureLock=false;
      toast(nuova ? `${TIPI[nuova].lbl} messa. Toccala per misure e verso.` : 'Spostata'); return;
    }
    if(gesture){ if(ptrs.size<2){ gesture=null; saveSoon(); } }
    if(!ptrs.size) gestureLock=false;
    if(panning && e.pointerId===panning.id){ const pn=panning; panning=null; if(pn.tocco && !annullato && dist(sp(e),pn.p0)<8){ view=pn.v0; tocco(pn.p0); } saveSoon(); return; }
    if(erasing && e.pointerId===erasing.id){
      const fatto=erasing.fatto; erasing=null; cursor=null; if(fatto){ aggiorna(); toast('Tolto. Con Annulla torna.'); if(!walls.length) prendi('muro'); }
      requestDraw(); return;
    }
    if(drawing && e.pointerId===drawing.id){
      const d=drawing; drawing=null; magnete=null;
      if(annullato){ requestDraw(); return; }
      if(pathLen(d.spts)<14){ tocco(d.spts[0]); requestDraw(); return; }
      const est=[d.pts[0], d.pts[d.pts.length-1]], tolT=Math.max(CELL*1.5, 24/view.s);
      if(!dritto(...est) && rdp(d.pts, 14/view.s).length===2){
        const t=taglioDa(est[0], est[1], tolT);
        if(t){ snapshot(); aggiungiTaglio(t); aggiorna(); toast('Muro obliquo. Toccalo per le misure o per toglierlo.', 3200); if(strumento!=='muro') prendi('muro'); requestDraw(); return; }
      }
      const nuove=correggi(d.pts), obl=obliqui.slice();
      if(nuove.length){
        // per capire quali stanze sono nuove: com'era il foglio prima del tratto
        const vecchie=regions.map(r=>r.cells.length), vecchiaIn=p=>regionAt(p);
        const prima=regions.map(()=>0);
        const primaGrid=grid;
        snapshot();
        walls=tagliaCode(sistemaPareti(walls.concat(nuove)), Math.max(CELL*3, 34/view.s));
        inScala=false; avvisi=[];
        ghost={pts:d.pts, walls:nuove, t0:performance.now()};
        // lc delle nuove stanze, verificati sulla griglia vecchia
        const gridNuova=(ricalcola(), grid), nuoveIds=new Set();
        regions.forEach((r,i)=>{
          const wp={x:(r.lc.gx+.5)*CELL, y:(r.lc.gy+.5)*CELL};
          grid=primaGrid; const old=vecchiaIn(wp); grid=gridNuova;
          if(old<0 || vecchie[old]!==r.cells.length) nuoveIds.add(i);
        });
        obl.forEach(([a,b])=>{ const t=taglioDa(a, b, tolT*1.6); if(t) aggiungiTaglio(t); });
        if(strumento!=='muro') prendi('muro');
        aggiorna();
        if(nuoveIds.size){
          flash={ids:nuoveIds, t0:performance.now()};
          // il nome si chiede solo per le stanze che non ce l'hanno (dividendo una
          // stanza, la parte che resta mantiene il suo)
          const senzaNome=[...nuoveIds].filter(i=>!(regions[i].data && regions[i].data.name));
          if(senzaNome.length===1) chiediNome(senzaNome[0]);
          else if(senzaNome.length>1) toast(senzaNome.length+' stanze nuove: toccale per il nome');
        }
      }
      requestDraw();
    }
  }
  cv.addEventListener('pointerup', e=>rilascio(e,false));
  cv.addEventListener('pointercancel', e=>rilascio(e,true));
  cv.addEventListener('wheel', e=>{
    e.preventDefault();
    if(!modal.hidden) return;
    const f= e.ctrlKey ? Math.exp(-e.deltaY*.01) : Math.exp(-e.deltaY*.0015);
    atterra(); zoomAt(sp(e), f); requestDraw(); saveSoon();
  }, {passive:false});

  /* ── un tocco: porta/finestra → la modifica; muro → menu del muro; stanza → misure ── */
  function distSeg(p,x1,y1,x2,y2){
    const cx=Math.max(Math.min(x1,x2), Math.min(Math.max(x1,x2), p.x)), cy=Math.max(Math.min(y1,y2), Math.min(Math.max(y1,y2), p.y));
    return Math.hypot(p.x-cx, p.y-cy);
  }
  function muroVicino(wp, px){
    let best=-1, bd=px/view.s;
    walls.forEach((w,i)=>{ const d=distSeg(wp,w.x1,w.y1,w.x2,w.y2); if(d<bd){ bd=d; best=i; } });
    return best;
  }
  function infissoVicino(wp, px){
    const K=metriPerUnita(); let best=-1, bd=px/view.s;
    infissi.forEach((f,i)=>{
      if(!muroDi(f)) return;
      const h=f.w/2/K, d= f.o==='H' ? distSeg(wp,f.x-h,f.y,f.x+h,f.y) : distSeg(wp,f.x,f.y-h,f.x,f.y+h);
      if(d<bd){ bd=d; best=i; }
    });
    return best;
  }
  // punto a cui si aggancerà il dito: prima gli spigoli, poi un punto sul muro
  function aggancio(wp){
    const r1=24/view.s, r2=16/view.s; let best=null, bd=r1;
    for(const w of walls) for(const q of [{x:w.x1,y:w.y1},{x:w.x2,y:w.y2}]){ const d=dist(q,wp); if(d<bd){ bd=d; best=q; } }
    if(best) return best;
    bd=r2;
    for(const w of walls){
      const d=distSeg(wp,w.x1,w.y1,w.x2,w.y2);
      if(d<bd){ bd=d; best= w.y1===w.y2 ? {x:Math.max(w.x1,Math.min(w.x2,wp.x)), y:w.y1} : {x:w.x1, y:Math.max(w.y1,Math.min(w.y2,wp.y))}; }
    }
    return best;
  }
  const pop=$('pop');
  let popPunto=null;
  function apriPop(i, p, wp){
    selWall=i; popPunto=wp; requestDraw();
    const w=walls[i], hor=w.y1===w.y2, lu=(hor?w.x2-w.x1:w.y2-w.y1);
    const q=quotaDi(w), dd=dedotte.find(x=>x.o===(w.y1===w.y2?'H':'V') && x.a===(w.y1===w.y2?w.x1:w.y1) && x.b===(w.y1===w.y2?w.x2:w.y2));
    const val= q ? q.val : (dd ? dd.val : (inScala ? lu/PPM-inPiu(hor?'H':'V', hor?w.y1:w.x1, hor?w.x1:w.y1, hor?w.x2:w.y2) : 0));
    $('popT').textContent= val>0 ? `Muro di ${f2(val)} m${!q&&dd?', ricavato':''}` : 'Muro';
    $('popMis').lastChild.textContent= q ? 'Cambia la misura' : 'Misura il muro';
    mostraPop(p, false);
  }
  let popTaglio=null;
  function apriPopTaglio(t, p){
    popTaglio=t;
    const {px,py}=metrica(), a=Math.abs(px(t.x+t.dx)-px(t.x)), b=Math.abs(py(t.y+t.dy)-py(t.y));
    $('popT').textContent= quoteValide().length || regions.some(r=>misurato(r.data)) ? `Muro obliquo, ${f2(a)} × ${f2(b)} m` : 'Muro obliquo';
    mostraPop(p, true);
  }
  function mostraPop(p, obl){
    if(!obl) popTaglio=null;
    pop.querySelectorAll('[data-p]').forEach(b=>{ b.hidden= b.dataset.p.startsWith('obl-')!==obl; });
    pop.hidden=false;
    const r=pop.getBoundingClientRect();
    const su=$('pzTesta').getBoundingClientRect().bottom;
    pop.style.left=Math.max(12, Math.min(W-r.width-12, p.x-r.width/2))+'px';
    pop.style.top=(p.y-r.height-22>su ? p.y-r.height-22 : Math.min(H-r.height-12, p.y+22))+'px';
  }
  /* ── appena una stanza si chiude: "Che stanza è?" con i nomi da toccare ── */
  const nameBar=$('nameBar'); let nomeRi=-1;
  // locali del preventivo non ancora sulla pianta (es. pianta aggiunta dopo l'elenco)
  const daCollegare=()=> docRef ? docRef.locali.filter(l=>l.inPianta===false && !l.daPianta && String(l.nome||'').trim()) : [];
  function chipsNomi(){
    const esist=daCollegare();
    return esist.map(l=>`<button type="button" class="pz-chip pz-chip-loc" data-lega="${l.id}">${esc(l.nome)}</button>`).join('')+
      NOMI.slice(0, esist.length?6:8).map(n=>`<button type="button" class="pz-chip" data-nome="${n}">${n}</button>`).join('')+
      '<button type="button" class="pz-chip" data-nome="">Altro…</button>';
  }
  // collega la stanza ri a un locale già esistente (con le sue misure e lavori)
  function legaLocale(ri, id){
    collegaLocali();
    const r=regions[ri], target=locDi(id); if(!r || !r.data || !target) return;
    snapshot();
    const d=r.data.ref, prima=locDi(d.locId);
    d.locId=id; target.auto=target.auto||{L:false,W:false};
    // il locale provvisorio della stanza lascia il posto (e le misure) a quello scelto
    if(prima && prima!==target && prima.daPianta){
      if(!locMisurato(target)) ['L','W'].forEach(k=>{ if(prima[k]>0){ target[k]=prima[k]; target.auto[k]=!!(prima.auto||{})[k]; } });
      docRef.locali=docRef.locali.filter(l=>l!==prima);
    }
    aggiorna();
    toast(`${target.nome} è sulla pianta`);
  }
  function chiediNome(ri){
    collegaLocali();
    nomeRi=ri; $('nameChips').innerHTML=chipsNomi(); nameBar.hidden=false; ov.classList.add('nomi');
  }
  function chiudiNomi(){ if(nameBar && !nameBar.hidden){ nameBar.hidden=true; nomeRi=-1; ov.classList.remove('nomi'); } }
  $('nameChips').addEventListener('click', e=>{
    const lg=e.target.closest('[data-lega]');
    if(lg){ const ri=nomeRi; chiudiNomi(); legaLocale(ri, +lg.dataset.lega); return; }
    const b=e.target.closest('[data-nome]'); if(!b) return;
    const ri=nomeRi; chiudiNomi();
    if(!regions[ri]) return;
    if(!b.dataset.nome){ apriModal(ri); return; }
    collegaLocali();
    const l=regions[ri].data && locDi(regions[ri].data.locId); if(!l) return;
    snapshot();
    const base=b.dataset.nome, uguali=docRef.locali.filter(x=>x!==l && (x.nome===base || x.nome.startsWith(base+' '))).length;
    l.nome= uguali ? base+' '+(uguali+1) : base;
    aggiorna();
    toast(l.nome, 1200);
  });
  function chiudiPop(){ if(pop.hidden) return; pop.hidden=true; selWall=-1; requestDraw(); }
  pop.addEventListener('click', e=>{
    const b=e.target.closest('[data-p]'); if(!b) return;
    if(popTaglio){
      const t=popTaglio; chiudiPop();
      if(b.dataset.p==='obl-del'){ snapshot(); tagli=tagli.filter(x=>x!==t); aggiorna(); toast('Angolo di nuovo dritto'); return; }
      const h=b.dataset.p==='obl-h';
      quotaPezzo=quotaTutto= h ? {x1:Math.min(t.x,t.x+t.dx), y1:t.y, x2:Math.max(t.x,t.x+t.dx), y2:t.y} : {x1:t.x, y1:Math.min(t.y,t.y+t.dy), x2:t.x, y2:Math.max(t.y,t.y+t.dy)};
      selWall=-1; $('qTratto').hidden=true; $('qAltro').hidden=true; sceltaTratto(false);
      testiQuota(h?'Muro obliquo, lato ↔':'Muro obliquo, lato ↕', ''); $('qInfo').textContent='Dall’angolo fino a dove comincia il muro obliquo.'; mostraQuota(); return;
    }
    const w=walls[selWall], wp=popPunto; if(!w){ chiudiPop(); return; }
    const azione=b.dataset.p, i=selWall;
    chiudiPop();
    if(azione==='misura'){ apriQuota(i); return; }
    if(azione==='del'){
      snapshot(); walls.splice(i,1);
      inScala=false; avvisi=[];
      ricalcola(); infissi=infissi.filter(f=>muroDi(f));
      aggiorna(); toast('Muro tolto. Con Annulla torna.'); return;
    }
    const hor=w.y1===w.y2;
    apriInfisso(-1, {o:hor?'H':'V', x: hor?Math.max(w.x1,Math.min(w.x2,wp.x)):w.x1, y: hor?w.y1:Math.max(w.y1,Math.min(w.y2,wp.y)), tipo:azione});
  });
  /* ── LA MISURA: schermo scuro, un muro alla volta ──
     Sopra resta la pianta vera, col muro da misurare in rosso; sotto i tasti
     grandi, o il laser in ascolto. */
  const quotaModal=$('quotaModal'), qVal=$('qVal');
  let quotaMuro=null, quotaPezzo=null, quotaTutto=null;
  // muri in fila (es. una parete divisa da un tramezzo): si può misurare il
  // pezzo toccato o tutta la parete
  function trattoDi(w){
    const hor=w.y1===w.y2;
    const fila=walls.filter(o=>hor ? (o.y1===o.y2 && o.y1===w.y1) : (o.x1===o.x2 && o.x1===w.x1));
    let a=hor?w.x1:w.y1, b=hor?w.x2:w.y2, cambio=true;
    while(cambio){ cambio=false; for(const o of fila){ const oa=hor?o.x1:o.y1, ob=hor?o.x2:o.y2;
      if(ob===a && oa<a){ a=oa; cambio=true; } if(oa===b && ob>b){ b=ob; cambio=true; } } }
    return hor ? {x1:a,y1:w.y1,x2:b,y2:w.y1} : {x1:w.x1,y1:a,x2:w.x1,y2:b};
  }
  const muroDa=q=> q.o==='H' ? {x1:q.a,y1:q.c,x2:q.b,y2:q.c} : {x1:q.c,y1:q.a,x2:q.c,y2:q.b};
  const stessoMuro=(p,q)=>p.x1===q.x1 && p.y1===q.y1 && p.x2===q.x2 && p.y2===q.y2;
  // Come si chiama un muro a voce: "Soggiorno, muro in alto", "Muro tra Cucina e Bagno".
  function diChi(w, r){
    const hor=w.y1===w.y2, m={x:(w.x1+w.x2)/2, y:(w.y1+w.y2)/2}, h=CELL/2, nome=i=> i>=0 && regions[i].data && regions[i].data.name;
    if(r){
      const s=latiDi(r), lato= hor ? (w.y1<(s.ya+s.yb)/2?'in alto':'in basso') : (w.x1<(s.xa+s.xb)/2?'a sinistra':'a destra');
      return `${(r.data&&r.data.name)||'Stanza'}, muro ${lato}`;
    }
    const i=regionAt(hor?{x:m.x,y:m.y+h}:{x:m.x+h,y:m.y}), j=regionAt(hor?{x:m.x,y:m.y-h}:{x:m.x-h,y:m.y});
    if(i>=0 && j>=0 && i!==j && nome(i) && nome(j)) return `Muro tra ${nome(j)} e ${nome(i)}`;
    if(nome(i)) return `${nome(i)}, muro ${hor?'in alto':'a sinistra'}`;
    if(nome(j)) return `${nome(j)}, muro ${hor?'in basso':'a destra'}`;
    return 'Misura del muro';
  }
  function sceltaTratto(tutto){
    quotaMuro=Object.assign({}, tutto ? quotaTutto : quotaPezzo);
    $('qTratto').querySelectorAll('button').forEach(b=>b.classList.toggle('on', (b.dataset.t==='tutto')===!!tutto));
    const q=quotaDi(quotaMuro), hor=quotaMuro.y1===quotaMuro.y2;
    // misura già ricavata dalle altre: suggerita in grigio nella casella
    const piu=inPiu(hor?'H':'V', hor?quotaMuro.y1:quotaMuro.x1, hor?quotaMuro.x1:quotaMuro.y1, hor?quotaMuro.x2:quotaMuro.y2);
    let dd=null; if(!q){ const dn=distanzeNote(); dd= hor ? dn.x(quotaMuro.x1,quotaMuro.x2) : dn.y(quotaMuro.y1,quotaMuro.y2); if(dd!=null) dd-=piu; }
    qVal.value= q ? fmtIn(q.val) : '';
    qVal.placeholder= dd>0.005 ? fmtIn(Math.round(dd*100)/100) : '0,00';
    $('qDel').hidden=!q; certa=null; scordaConflitto(); aggNum();
    const w=quotaMuro;
    qNota= inScala && !q ? `Nel disegno: ${f2((hor?w.x2-w.x1:w.y2-w.y1)/PPM-piu)} m.` : (dd>0.005 ? 'In grigio quella ricavata dalle altre.' : 'In metri, da muro a muro.');
    if(!giro) $('qInfo').textContent=qNota;
    $('qScena').classList.toggle('orizz', hor); $('qScena').classList.toggle('lungo', !hor);
    requestDraw();
  }
  let qNota='';
  $('qTratto').addEventListener('click', e=>{ const b=e.target.closest('button'); if(!b || !quotaPezzo) return; sceltaTratto(b.dataset.t==='tutto'); qFresco=true; ascolta(); });
  // la casella è larga quanto il numero (col laser, dove è enorme, quello lungo si stringe); senza numero il tasto OK resta spento
  const NUMERO="200 100px 'Saira', system-ui, sans-serif";
  function aggNum(){
    const v=qVal.value||qVal.placeholder||''; $('qNum').classList.toggle('lungo', v.replace(',','').length>3); $('qSalva').classList.toggle('fermo', !qVal.value);
    if(ctx && qVal.style){ ctx.save(); ctx.font=NUMERO; qVal.style.width=(ctx.measureText(v.replace(/\d/g,'0')).width/100-(v.length*.04)+.12).toFixed(2)+'em'; ctx.restore(); }   // cifre tutte larghe uguali: l'1 occupa quanto lo 0
  }

  /* ── MISURE COL LASER ──
     Laser con Bluetooth in "modalità tastiera" (HID): la misura arriva come se
     fosse digitata. Con la modalità accesa, il tocco su un muro apre subito la
     casella; la misura si salva da sola quando arriva (Invio/Tab del laser, o
     una raffica di caratteri troppo veloce per essere scritta a mano). */
  let modoLaser=false, aMano=false, vedoMisura=false; try{ modoLaser=localStorage.getItem('mv_laser')==='1'; }catch(_){}
  $('miLaser').addEventListener('click', ()=>{
    modoLaser=!modoLaser; try{ localStorage.setItem('mv_laser', modoLaser?'1':'0'); }catch(_){}
    etichetteMenu(); if(!modoLaser){ toast('Le misure si scrivono a mano'); return; }
    chiudiMenu(); toast('Laser acceso: collegalo al telefono come una tastiera, tocca un muro e premi il suo tasto', 5000);
  });
  function ascolta(){ try{ qVal.focus({preventScroll:true}); }catch(_){} inAscolto(); }
  function inAscolto(){
    const on=document.activeElement===qVal; $('qAscolta').classList.toggle('pronto', on);
    $('qAscoltaT').textContent= on ? 'Premi il tasto del laser' : 'Tocca qui, poi il laser';
  }
  qVal.addEventListener('focus', inAscolto); qVal.addEventListener('blur', inAscolto);
  $('qAscolta').addEventListener('click', ascolta);
  $('qAMano').addEventListener('click', ()=>{ aMano=true; aspettoMisura(); inquadraMuro(); ascolta(); });
  $('qColLaser').addEventListener('click', ()=>{ aMano=false; aspettoMisura(); ascolta(); });
  $('qRifai').addEventListener('click', ()=>{ clearTimeout(rafficaT); vedoMisura=false; $('qScena').classList.remove('visto'); qVal.value=''; aggNum(); scordaConflitto(); ascolta(); });
  function aspettoMisura(){
    const las=modoLaser && !aMano; quotaModal.classList.toggle('laser', las); $('qColLaser').hidden= !modoLaser || las;
    if(las) $('qMini').innerHTML=miniPianta();
  }
  // la pianta in piccolo, con la stanza e il muro accesi
  function miniPianta(){
    if(!walls.length) return '';
    const a=anteprima(), b=a.box, w=b[2]-b[0], h=b[3]-b[1], u=Math.max(w/92,h/96), m=4*u, st=a.stanze[selRegion>=0?selRegion:-1], q=quotaMuro;
    return `<svg viewBox="${b[0]-m} ${b[1]-m} ${w+2*m} ${h+2*m}" fill="none">${st?st.rect.map(r=>`<path d="M${r[0]} ${r[1]}h${r[2]}v${r[3]}h${-r[2]}z" fill="#3A434F"/>`).join(''):''}
      <path d="${a.muri.map(x=>`M${x[0]} ${x[1]}L${x[2]} ${x[3]}`).join('')}" stroke="#8995A4" stroke-width="${1.8*u}" stroke-linecap="square"/>${q?`<path d="M${q.x1} ${q.y1}L${q.x2} ${q.y2}" stroke="#FF453A" stroke-width="${5.5*u}"/>`:''}</svg>`;
  }
  let rafficaT=null, rafficaInizio=0, rafficaFine=0;
  qVal.addEventListener('input', ()=>{
    const ora=performance.now(); if(qVal.value.includes('.')) qVal.value=qVal.value.replace('.',',');
    if(!rafficaInizio || ora-rafficaFine>400) rafficaInizio=ora;
    rafficaFine=ora;
    clearTimeout(rafficaT); aggNum();
    if(!modoLaser) return;
    rafficaT=setTimeout(()=>{
      // caratteri arrivati tutti insieme (< 0,2 s): è il laser, non un dito
      if(!quotaModal.hidden && rafficaFine-rafficaInizio<200 && num(qVal.value)>0) inviaQuota();
    }, 350);
  });
  qVal.addEventListener('keydown', e=>{ if(e.key==='Tab'){ e.preventDefault(); inviaQuota(); } });
  const inviaQuota=()=>{ const f=$('quotaForm'); if(f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit',{cancelable:true})); };
  $('qAltro').addEventListener('click', ()=>{
    const i=walls.findIndex(w=>quotaPezzo && stessoMuro(w, quotaPezzo));
    giro=null; chiudiQuota(); renderPanel(); if(i<0) return;
    const w=walls[i], m={x:(w.x1+w.x2)/2, y:(w.y1+w.y2)/2};
    apriPop(i, toScreen(m), m);
  });

  function apriQuota(i){ zitto();
    const w=walls[i]; if(!w) return;
    selWall=-1; quotaPezzo=Object.assign({}, w); quotaTutto=trattoDi(w);
    const fila=!stessoMuro(quotaTutto, w);
    $('qTratto').hidden=!fila;
    // se c'è già la misura di tutta la parete (e non del pezzo) si parte da quella
    sceltaTratto(fila && !quotaDi(w) && !!quotaDi(quotaTutto));
    $('qAltro').hidden=!modoLaser;
    testiQuota(diChi(w), ''); if(giro) $('qInfo').textContent=qNota+' Poi si riprende il giro.'; mostraQuota();
  }
  // Una misura toccata sulla pianta: i «?» cominciano il giro da lì, le altre si cambiano e basta.
  function apriTratto(q){ zitto();
    if(daFare.includes(q)){ avviaGiro(q); return; }
    const w=muroDa(q), i=walls.findIndex(x=>stessoMuro(x,w));
    if(i>=0){ apriQuota(i); return; }
    quotaPezzo=quotaTutto=w; selWall=-1; $('qTratto').hidden=true; $('qAltro').hidden=true;
    sceltaTratto(false); testiQuota(diChi(w), ''); mostraQuota();
  }
  // Una direzione della vista da vicino: p0-p1 lo spazio sullo schermo, b0-b1 la pianta, w0-w1 il muro, c cosa sta in mezzo.
  // La pianta non lascia vuoto da una parte se dall'altra continua; il muro si vede sempre tutto.
  function daVicino(p0,p1,b0,b1,w0,w1,c,s){
    const tra=(lo,hi,x)=> lo>hi ? (lo+hi)/2 : Math.max(lo,Math.min(hi,x));
    return tra(p0-w0*s, p1-w1*s, tra(p1-b1*s, p0-b0*s, (p0+p1)/2-c*s));
  }
  // Tutta la pianta tra l'intestazione e il numero; se il muro resterebbe un trattino ci si avvicina, con la sua stanza in mezzo.
  function inquadraMuro(anim){
    if(quotaModal.hidden || quotaModal.classList.contains('laser') || !walls.length) return;
    atterra(); if(!vistaPrima) vistaPrima={da:{...view}};
    const v=vistaIntera(), w=quotaMuro, l=w ? Math.hypot(w.x2-w.x1,w.y2-w.y1)*v.s : 0;
    if(w && l<40){
      const a=v.a, b=v.b, s=v.s*Math.min(60/l, 2.5), r=regions[selRegion], t=r ? latiDi(r) : {xa:w.x1, xb:w.x2, ya:w.y1, yb:w.y2};
      v.s=s; v.tx=daVicino(a.x0+10, a.x1-10, b[0], b[2], w.x1, w.x2, (t.xa+t.xb)/2, s); v.ty=daVicino(a.y0+10, a.y1-10, b[1], b[3], w.y1, w.y2, (t.ya+t.yb)/2, s);
    }
    vistaPrima.a={s:v.s, tx:v.tx, ty:v.ty}; vai(v, anim===true);
  }
  if(window.visualViewport) window.visualViewport.addEventListener('resize', ()=>setTimeout(inquadraMuro, 50));
  function chiudiQuota(){
    quotaMuro=null; quotaPezzo=quotaTutto=null; selWall=-1; selRegion=-1; vedoMisura=false; clearTimeout(rafficaT);
    if(giro){ requestDraw(); return; }                // il giro continua: lo schermo resta, e il laser resta in ascolto
    quotaModal.hidden=true; ov.classList.remove('notte'); tema(); atterra();
    if(vistaPrima){ const a=vistaPrima.a; if(!a || view.tx===a.tx && view.ty===a.ty && view.s===a.s) view=vistaPrima.da; vistaPrima=null; }
    requestDraw();
  }
  let vistaPrima=null;      // com'era il foglio prima di inquadrare il muro
  // chiusa da chi misura: finisce anche il giro (se le misure bastano, si mette in scala)
  function finisciQuota(){
    const g=giro; giro=null; chiudiQuota(); renderPanel();
    if(g && !inScala && regions.length && regions.every(x=>misurato(x.data))) mettiInScala();
  }
  function avviaGiro(primo){ zitto();
    chiudiMenu(); chiudiPop(); chiudiNomi(); apriCassetto(false); prendi('muro');
    giro={saltati:new Set(), loc:null, alt:false, fatte:0}; btnGiro.hidden=true; prossimoGiro(primo && primo.o ? primo : null);
  }
  function prossimoGiro(primo){
    const resta=lungoIlGiro(); let t=resta[0];
    if(primo){ const k=resta.findIndex(x=>x.o===primo.o && x.c===primo.c && x.a===primo.a && x.b===primo.b); if(k>0) resta.unshift(resta.splice(k,1)[0]); t=resta[0]; }
    if(t){
      giro.loc=t.r.data ? t.r.data.locId : null; giro.tot=giro.fatte+resta.length;
      quotaPezzo=quotaTutto=muroDa(t); selWall=-1; selRegion=regions.indexOf(t.r);
      $('qTratto').hidden=true; $('qAltro').hidden=true;
      sceltaTratto(false); testiQuota(diChi(muroDa(t), t.r), `Muro ${giro.fatte+1} di ${giro.tot}`);
      const m=resta.length-1; $('qInfo').textContent= m ? `Poi ${diChi(muroDa(resta[1]), resta[1].r)}. ${m===1?'Ne manca una.':`Ne mancano ${m}.`}` : 'È l’ultimo muro.';
      mostraQuota(); return;
    }
    if(!giro.alt){                                  // per ultima l'altezza, una per tutti
      giro.alt=true; giro.tot=giro.fatte; quotaMuro=quotaPezzo=quotaTutto=null; selRegion=-1;
      $('qTratto').hidden=true; $('qAltro').hidden=true; $('qDel').hidden=true; scordaConflitto();
      testiQuota('Altezza delle stanze', 'Per finire');
      qVal.value=fmtIn(docRef && docRef.H>0 ? docRef.H : 2.7); qVal.placeholder='2,70'; aggNum();
      $('qInfo').textContent='Vale per tutte. Se una è diversa, poi tocchi quella stanza.'; $('qScena').classList.remove('orizz','lungo');
      mostraQuota(); return;
    }
    finisciQuota();
    const m=daFare.length; if(m) toast(m===1?'Manca ancora una misura':`Mancano ancora ${m} misure`, 3200);
  }
  function testiQuota(titolo, sotto){
    $('qTitle').textContent=titolo; $('qPasso').textContent=sotto||'';
    $('qCancel').textContent= giro ? (giro.alt ? 'Lascia così' : 'Salta') : 'Annulla';
    // una tacca per muro, più quella dell'altezza
    $('qTacche').innerHTML= giro && sotto ? Array.from({length:giro.tot+1},(_,i)=>`<i class="${i<giro.fatte?'fatta':(i===giro.fatte?'ora':'')}"></i>`).join('') : '';
  }
  function mostraQuota(){
    rafficaInizio=0; clearTimeout(rafficaT); qFresco=true; aMano=false; vedoMisura=false; $('qScena').classList.remove('visto');
    if(quotaModal.hidden){ quotaModal.hidden=false; ov.classList.add('notte'); tema(); }
    aspettoMisura(); inquadraMuro(true); ascolta(); requestDraw();
  }
  /* tastiera grande: niente tastiera del telefono, il disegno resta visibile */
  let qFresco=true;                                 // la prima cifra sostituisce il valore proposto
  $('qTasti').addEventListener('pointerdown', e=>e.preventDefault());   // la casella resta attiva
  $('qTasti').addEventListener('click', e=>{
    const b=e.target.closest('[data-k]'); if(!b) return;
    const k=b.dataset.k; let v= qFresco && k!=='del' ? '' : qVal.value;
    if(k==='del') v=qFresco ? '' : v.slice(0,-1);
    else if(k===',') v= v.includes(',') ? v : (v||'0')+',';
    else if(v.length<6) v+=k;
    qFresco=false; qVal.value=v; aggNum(); scordaConflitto();
  });
  // anche dalla tastiera vera, o dal laser, la prima cifra prende il posto di quello che c'era
  qVal.addEventListener('beforeinput', ()=>{ if(qFresco || vedoMisura){ qFresco=false; vedoMisura=false; $('qScena').classList.remove('visto'); qVal.value=''; } });
  function salvaQuota(val, togli){
    const w=quotaMuro; if(!w) return chiudiQuota();
    snapshot();
    (togli||[]).forEach(c=>{
      if(c.q) quote=quote.filter(q=>q!==c.q);
      else { const l=locDi(c.loc); if(l){ l[c.d]=0; if(l.auto) l.auto[c.d]=false; } }
    });
    const hor=w.y1===w.y2, nuova={o:hor?'H':'V', c:hor?w.y1:w.x1, a:hor?w.x1:w.y1, b:hor?w.x2:w.y2, val}; nuova.n=capiMuro(nuova.o, nuova.c, nuova.a, nuova.b);
    quote=quote.filter(q=>!(q.o===nuova.o && q.c===nuova.c && q.a===nuova.a && q.b===nuova.b));
    let opposti=0;
    if(val>0){
      // stesso tratto: il lato della stanza segue il muro; il muro opposto si
      // aggiorna se la differenza è troppa per essere un fuori squadra
      if(grid) regions.forEach(r=>{
        const l=r.data && locDi(r.data.locId), s=latiDi(r), d=hor?'L':'W', A=ASSI[d];
        if(l && s[A.a]===nuova.a && s[A.b]===nuova.b){ l.auto=l.auto||{}; l.auto[d]=true; }
      });
      quote.forEach(q=>{ if(q.o===nuova.o && q.a===nuova.a && q.b===nuova.b && Math.abs(q.val-val)>TOLL_MISURE){ q.val=val; opposti++; } });
      quote.unshift(nuova);
    }
    if(inScala){ inScala=false; avvisi=[]; }
    if(giro && val>0) giro.fatte++;
    chiudiQuota();
    const compilate=aggiorna(), mq=regions.filter(r=>r.data && compilate.includes(r.data.name)).map(r=>`${r.data.name} ${f2(calcola(r.data,r).floor)} m²`).join(', ');
    if(giro){ if(mq) toast(mq, 1800); prossimoGiro(); return; }
    const tutte=regions.length && regions.every(x=>misurato(x.data));
    if(val>0 && tutte){ setTimeout(mettiInScala, 300); return; }
    toast(val>0 ? `${f2(val)} m${mq?', '+mq:(opposti?', anche sul muro opposto':(modoLaser?'. Tocca il prossimo muro':' salvati'))}` : 'Misura tolta');
  }
  $('quotaForm').addEventListener('submit', e=>{
    e.preventDefault(); clearTimeout(rafficaT);      // l'Invio del laser e la fine della raffica sono la stessa lettura
    if(!qVal.value){ toast('Scrivi la misura in metri'); return; }
    const d=misDubbia(qVal.value);                   // il laser manda i millimetri: non serve chiedere
    if(d && !(d[0]>=1000 && quotaModal.classList.contains('laser'))){ chiediQui(`Hai scritto ${d[0]}: ${d[1]} o ${d[3]}?`, [[`${f2(d[2])} m`, d[2]], [`${f2(d[4])} m`, d[4]]]); return; }
    const v=num(qVal.value); if(!v){ toast('Scrivi la misura in metri'); return; }
    if(giro && giro.alt){
      if(v>12){ toast('Altezza troppo grande: controlla la misura'); return; }
      if(docRef && Math.abs((docRef.H||2.7)-v)>.001){ snapshot(); altezzaUnica(docRef, v); aggiorna(); }
      prossimoGiro(); return;
    }
    const w=quotaMuro; if(!w) return;
    const hor=w.y1===w.y2, esc_={o:hor?'H':'V', c:hor?w.y1:w.x1, a:hor?w.x1:w.y1, b:hor?w.x2:w.y2};
    const piu=inPiu(esc_.o, esc_.c, esc_.a, esc_.b);
    const errore=controllaTratto(hor?'x':'y', esc_.a, esc_.b, v, null, esc_, 'La misura', piu);
    if(errore){
      chiediQui(errore, conflitti(hor?'x':'y', esc_.a, esc_.b, v, esc_, piu).slice(0,3).map(c=>[`È giusta ${f2(v)}: togli ${f2(c.val)} m${c.vincoli[0].loc!=null ? ' ('+((locDi(c.vincoli[0].loc)||{}).nome||'stanza')+')' : ''}`, v, c.vincoli]));
      return; }
    const dubbio=dubbioProporzione(hor?'x':'y', esc_.a, esc_.b, v, null, esc_, 'La misura');
    if(dubbio && !(certa && Math.abs(certa.v-v)<.021 && performance.now()-certa.t>350)){ certa={v, t:performance.now()}; chiediQui(dubbio, [[`Sì, ${f2(v)} m`, v]]); return; }
    // col laser si vede il raggio e il numero arrivato, poi si passa al muro dopo
    if(quotaModal.classList.contains('laser') && !vedoMisura){
      vedoMisura=true; clearTimeout(rafficaT); qVal.value=fmtIn(v); aggNum(); $('qScena').classList.add('visto'); try{ navigator.vibrate && navigator.vibrate(20); }catch(_){}
      setTimeout(()=>{ if(vedoMisura && quotaMuro===w) salvaQuota(v); }, 900); return;
    }
    salvaQuota(v);
  });
  // Le domande restano dentro la schermata: testo rosso e tasti con le risposte [scritta, misura, vincoli da togliere].
  // certa = misura fuori proporzione già segnalata: se arriva di nuovo (altro OK, altra lettura del laser) è giusta.
  let risposte=[], certa=null;
  function chiediQui(testo, voci){
    const i=$('qInfo'); i.textContent=testo; i.classList.add('pz-err');
    risposte=voci; $('qConf').innerHTML=voci.map((r,k)=>`<button type="button" data-k="${k}">${esc(r[0])}</button>`).join('');
    $('qConf').hidden=!voci.length; vedoMisura=false; $('qScena').classList.remove('visto'); ascolta(); inquadraMuro();
  }
  const scordaConflitto=()=>{ const i=$('qInfo'), c=i.classList.contains('pz-err'); $('qConf').hidden=true; risposte=[]; if(c){ i.classList.remove('pz-err'); i.textContent=qNota; inquadraMuro(); } };
  $('qConf').addEventListener('click', e=>{
    const b=e.target.closest('[data-k]'), r=b && risposte[+b.dataset.k]; if(!r) return;
    if(r[2]){ salvaQuota(r[1], r[2]); return; }
    certa={v:r[1], t:0}; qVal.value=f2(r[1]); aggNum(); scordaConflitto(); inviaQuota();
  });
  qVal.addEventListener('input', scordaConflitto);
  $('qDel').addEventListener('click', ()=>salvaQuota(0));
  $('qClose').addEventListener('click', finisciQuota);
  $('qCancel').addEventListener('click', ()=>{
    if(!giro) return finisciQuota();
    if(quotaMuro){ const w=quotaMuro, h=w.y1===w.y2; giro.saltati.add((h?'H'+w.y1:'V'+w.x1)+'|'+(h?w.x1:w.y1)+'|'+(h?w.x2:w.y2)); }
    prossimoGiro();
  });
  btnGiro.addEventListener('click', ()=>avviaGiro());

  function tocco(p){
    const wp=toWorld(p);
    if(!quotaModal.hidden){                        // si sta misurando: un altro muro = si passa a quello
      if(giro && giro.alt) return;
      const j=muroVicino(wp, 22); if(j>=0){ selRegion=-1; apriQuota(j); }
      return;
    }
    if(strumento==='porta' || strumento==='finestra'){
      const k=infissoVicino(wp, 18); if(k>=0) apriInfisso(k); else toast(`Tocca il muro dove va la ${strumento}`);
      return;
    }
    const q=pillolaVicina(p); if(q){ apriTratto(q); return; }
    const fi=infissoVicino(wp, 16); if(fi>=0){ apriInfisso(fi); return; }
    const tg=taglioVicino(wp, 16); if(tg){ apriPopTaglio(tg, p); return; }
    const mi=muroVicino(wp, 16);    if(mi>=0){ if(modoLaser) apriQuota(mi); else apriPop(mi, p, wp); return; }
    const ri=regionAt(wp);
    if(ri>=0){ apriModal(ri); return; }
    if(walls.length) toast('Tocca un muro, una misura o una stanza');
  }
  // Porta o finestra messa col suo attrezzo: subito sul muro, dove sta il dito.
  function mettiApertura(i, wp, tipo){
    const w=walls[i], hor=w.y1===w.y2, K=metriPerUnita(), T=TIPI[tipo], half=T.w/2/K, da=hor?w.x1:w.y1, a=hor?w.x2:w.y2;
    if(a-da<2*half){ toast(`Questo muro è troppo corto per una ${tipo}`); return false; }
    const c=Math.min(a-half, Math.max(da+half, hor?wp.x:wp.y));
    snapshot(); infissi.push({o:hor?'H':'V', x:hor?c:w.x1, y:hor?w.y1:c, tipo, w:T.w, h:T.h, sill:T.s, id:nuovoIdInf()});
    return true;
  }
  // La gomma: strisciando via i muri; partendo da una porta, solo le porte.
  function cancella(p){
    const w=toWorld(p), fi=infissoVicino(w, 16), prima=()=>{ if(!erasing.fatto){ snapshot(); erasing.fatto=true; } };
    if(erasing.solo===undefined) erasing.solo= fi>=0;
    if(erasing.solo){ if(fi>=0){ prima(); infissi.splice(fi,1); aggiornaModello(); renderPanel(); } return; }
    const tg=taglioVicino(w, 14), colpite=walls.filter(x=>distSeg(w,x.x1,x.y1,x.x2,x.y2)<GOMMA/view.s);
    if(!tg && !colpite.length) return;
    prima(); inScala=false; avvisi=[];
    if(tg) tagli=tagli.filter(x=>x!==tg); else walls=walls.filter(x=>!colpite.includes(x));
    ricalcola(); infissi=infissi.filter(f=>muroDi(f));
  }

  /* ══════════ VISTA 3D ══════════
     Le pareti vengono "alzate" all'altezza dei locali (Three.js, caricato solo
     quando serve). Un tocco su una parete apre la finestra per porte e finestre. */
  let T3=null;
  const vista3D=()=>!$('v3d').hidden;
  function caricaThree(){
    const add=src=>new Promise((ok,ko)=>{ const sc=document.createElement('script'); sc.src=src; sc.onload=ok; sc.onerror=ko; document.head.appendChild(sc); });
    return (window.THREE ? Promise.resolve() : add('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'))
      .then(()=> THREE.OrbitControls ? null : add('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js'));
  }
  function apri3D(){
    chiudiMenu();
    if(!regions.length && !walls.length){ toast('Disegna prima la pianta'); return; }
    toast('Preparo il 3D…', 1500);
    caricaThree().then(()=>{
      $('v3d').hidden=false; tema();
      init3D(); costruisci3D(true); anima3D();
      toast(inScala ? 'Un dito gira la casa, due dita la avvicinano' : 'Proporzioni indicative: con le misure diventano quelle vere', 3400);
    }).catch(()=>toast('Per la vista 3D serve la connessione internet'));
  }
  function chiudi3D(){
    $('v3d').hidden=true; tema();
    if(T3 && T3.raf){ cancelAnimationFrame(T3.raf); T3.raf=0; }
    requestDraw();
  }
  function init3D(){
    if(T3){ ridimensiona3D(); return; }
    const box=$('v3dCanvas');
    const renderer=new THREE.WebGLRenderer({antialias:true});
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio||1));
    box.appendChild(renderer.domElement);
    const scene=new THREE.Scene();
    const camera=new THREE.PerspectiveCamera(45, 1, .05, 600);
    const controls=new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping=true; controls.dampingFactor=.12;
    controls.maxPolarAngle=Math.PI/2-.04; controls.minDistance=1; controls.maxDistance=150;
    controls.screenSpacePanning=true;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8796a0, .9));
    const sole=new THREE.DirectionalLight(0xffffff, .5); sole.position.set(9,16,7); scene.add(sole);
    const group=new THREE.Group(); scene.add(group);
    T3={renderer, scene, camera, controls, group, raf:0, ray:new THREE.Raycaster(), cx:0, cy:0, K:1};
    let giu=null;
    renderer.domElement.addEventListener('pointerdown', e=>{ giu={x:e.clientX, y:e.clientY, t:performance.now(), n:(giu&&giu.n)||0}; });
    renderer.domElement.addEventListener('pointerup', e=>{
      if(!giu) return;
      const fermo=Math.hypot(e.clientX-giu.x, e.clientY-giu.y)<8 && performance.now()-giu.t<450;
      giu=null; if(fermo) tocco3D(e);
    });
    window.addEventListener('resize', ()=>{ if(vista3D()) ridimensiona3D(); });
    ridimensiona3D();
  }
  function ridimensiona3D(){
    if(!T3) return;
    T3.renderer.setSize(window.innerWidth, window.innerHeight);
    T3.camera.aspect=window.innerWidth/Math.max(1,window.innerHeight); T3.camera.updateProjectionMatrix();
  }
  function anima3D(){
    if(!T3 || !vista3D()) return;
    T3.controls.update(); T3.renderer.render(T3.scene, T3.camera);
    T3.raf=requestAnimationFrame(anima3D);
  }
  function costruisci3D(primaVolta){
    if(!T3) return;
    const g=T3.group;
    while(g.children.length){ const o=g.children.pop(); if(o.geometry) o.geometry.dispose(); }
    const cs=getComputedStyle(ov), tk=k=>cs.getPropertyValue(k).trim();
    T3.scene.background=new THREE.Color(tk('--carta3d'));
    const mats={
      muro:new THREE.MeshLambertMaterial({color:tk('--wall3d')}),
      pav:new THREE.MeshLambertMaterial({color:tk('--floor3d'), side:THREE.DoubleSide}),
      spigolo:new THREE.LineBasicMaterial({color:tk('--edge3d')}),
      porta:new THREE.LineBasicMaterial({color:tk('--ink')}),
      fin:new THREE.LineBasicMaterial({color:tk('--blu')}),
      vetro:new THREE.MeshLambertMaterial({color:tk('--blu'), transparent:true, opacity:.28, depthWrite:false}),
      presa:new THREE.MeshBasicMaterial({transparent:true, opacity:0, depthWrite:false})
    };
    const K=metriPerUnita(), Hm=altezzaMuri(), SPESS=spess||.12;
    const visti=muriVisti(), tutti=visti.filter(w=>!w.obl);
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const w of visti){ x0=Math.min(x0,w.x1,w.x2); y0=Math.min(y0,w.y1,w.y2); x1=Math.max(x1,w.x1,w.x2); y1=Math.max(y1,w.y1,w.y2); }
    if(!visti.length){ x0=y0=x1=y1=0; }
    const cx=(x0+x1)/2, cy=(y0+y1)/2;
    Object.assign(T3, {K, cx, cy});
    const P=(x,y)=>({X:(x-cx)*K, Z:(y-cy)*K});
    // pavimenti dei locali
    if(grid && grid.runs.length){
      const pos=[];
      for(const run of grid.runs){
        const a=P(run.x, run.y), b=P(run.x+run.w, run.y+CELL);
        pos.push(a.X,0,a.Z, b.X,0,b.Z, b.X,0,a.Z,  a.X,0,a.Z, a.X,0,b.Z, b.X,0,b.Z);
      }
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3)); geo.computeVertexNormals();
      g.add(new THREE.Mesh(geo, mats.pav));
    }
    for(const w of visti) if(w.obl){
      const A=P(w.x1,w.y1), B=P(w.x2,w.y2), len=Math.hypot(B.X-A.X,B.Z-A.Z);
      const m=new THREE.Mesh(new THREE.BoxGeometry(len+SPESS*.6, Hm, SPESS), mats.muro);
      m.position.set((A.X+B.X)/2, Hm/2, (A.Z+B.Z)/2); m.rotation.y=-Math.atan2(B.Z-A.Z, B.X-A.X); g.add(m);
      const e=new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), mats.spigolo); e.position.copy(m.position); e.rotation.copy(m.rotation); g.add(e);
    }
    // pareti, spezzate attorno a porte e finestre
    for(const w of tutti){
      const hor=w.y1===w.y2, L=(hor?w.x2-w.x1:w.y2-w.y1)*K;
      const sul=[];
      infissi.forEach((f,fi)=>{
        if((hor ? f.o!=='H' : f.o!=='V') || !contiene(w,{x:f.x,y:f.y})) return;
        const uc=(hor ? f.x-w.x1 : f.y-w.y1)*K;
        sul.push({f, fi, u0:Math.max(0,uc-f.w/2), u1:Math.min(L,uc+f.w/2), z0:Math.min(Hm,f.sill), z1:Math.min(Hm,f.sill+f.h)});
      });
      sul.sort((a,b)=>a.u0-b.u0);
      const pezzo=(uA,uB,zA,zB,mat,dati)=>{
        if(uB-uA<1e-3 || zB-zA<1e-3) return null;
        if(uA<=0) uA=-SPESS/2; if(uB>=L) uB=L+SPESS/2;   // angoli pieni
        const len=uB-uA, hh=zB-zA, um=(uA+uB)/2/K;
        const geo= hor ? new THREE.BoxGeometry(len, hh, SPESS) : new THREE.BoxGeometry(SPESS, hh, len);
        const p= hor ? P(w.x1+um, w.y1) : P(w.x1, w.y1+um);
        const m=new THREE.Mesh(geo, mat); m.position.set(p.X, (zA+zB)/2, p.Z); m.userData=dati; g.add(m);
        return m;
      };
      const spigoli=m=>{ if(!m) return; const e=new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), mats.spigolo); e.position.copy(m.position); g.add(e); };
      let cur=0;
      for(const a of sul){
        const u0=Math.max(a.u0,cur);
        if(u0>cur) spigoli(pezzo(cur,u0,0,Hm,mats.muro,{muro:w}));
        if(a.u1>u0){
          spigoli(pezzo(u0,a.u1,0,a.z0,mats.muro,{muro:w}));
          spigoli(pezzo(u0,a.u1,a.z1,Hm,mats.muro,{muro:w}));
          // l'apertura: cornice colorata, vetro per le finestre, volume invisibile per toccarla
          const len=a.u1-u0, hh=a.z1-a.z0, um=(u0+a.u1)/2/K, p= hor ? P(w.x1+um, w.y1) : P(w.x1, w.y1+um);
          const geo= hor ? new THREE.BoxGeometry(len, hh, SPESS+.03) : new THREE.BoxGeometry(SPESS+.03, hh, len);
          const presa=new THREE.Mesh(geo, mats.presa); presa.position.set(p.X, a.z0+hh/2, p.Z); presa.userData={infisso:a.fi}; g.add(presa);
          const cornice=new THREE.LineSegments(new THREE.EdgesGeometry(geo), a.f.tipo==='porta' ? mats.porta : mats.fin);
          cornice.position.copy(presa.position); g.add(cornice);
          if(a.f.tipo==='finestra' || a.f.tipo==='portafinestra'){
            const vg= hor ? new THREE.BoxGeometry(len*.96, hh*.96, .02) : new THREE.BoxGeometry(.02, hh*.96, len*.96);
            const v=new THREE.Mesh(vg, mats.vetro); v.position.copy(presa.position); g.add(v);
          }
        }
        cur=Math.max(cur,a.u1);
      }
      spigoli(pezzo(cur,L,0,Hm,mats.muro,{muro:w}));
    }
    if(primaVolta){
      // distanza calcolata sulla forma dello schermo: la casa entra tutta anche col telefono in verticale
      const S=Math.max((x1-x0)*K, (y1-y0)*K, 3);
      const vf=T3.camera.fov*Math.PI/180, hf=2*Math.atan(Math.tan(vf/2)*T3.camera.aspect);
      const D=Math.max(S/2/Math.tan(hf/2), S/2/Math.tan(vf/2))*1.4+Hm;
      const dir=new THREE.Vector3(.42,.78,.9).normalize();
      T3.camera.position.set(dir.x*D, dir.y*D, dir.z*D);
      T3.controls.target.set(0, 0, 0);
      T3.controls.update();
    }
  }
  function tocco3D(e){
    const r=T3.renderer.domElement.getBoundingClientRect();
    const v=new THREE.Vector2(((e.clientX-r.left)/r.width)*2-1, -((e.clientY-r.top)/r.height)*2+1);
    T3.ray.setFromCamera(v, T3.camera);
    const hit=T3.ray.intersectObjects(T3.group.children, false)
      .find(h=>h.object.userData && (h.object.userData.muro || h.object.userData.infisso!==undefined));
    if(!hit) return;
    if(hit.object.userData.infisso!==undefined){ apriInfisso(hit.object.userData.infisso); return; }
    const w=hit.object.userData.muro, hor=w.y1===w.y2;
    const ux=hit.point.x/T3.K+T3.cx, uy=hit.point.z/T3.K+T3.cy;
    apriInfisso(-1, {o:hor?'H':'V', x: hor?ux:w.x1, y: hor?w.y1:uy, tipo: hit.point.y<.8 ? 'porta' : 'finestra'});
  }

  /* ── finestra "Porta o finestra" ── */
  const infModal=$('infModal'), iW=$('iW'), iH=$('iH'), iS=$('iS'), iInfo=$('iInfo'), iDel=$('iDel');
  let infEdit=null; // {fi, f}
  $('infTipi').innerHTML=Object.keys(TIPI).map(k=>`<button type="button" class="pz-chip" data-t="${k}">${TIPI[k].lbl}</button>`).join('');
  function evidenziaTipo(){ document.querySelectorAll('#infTipi .pz-chip').forEach(c=>c.classList.toggle('on', c.dataset.t===infEdit.f.tipo)); }
  const apribile=f=>f.tipo==='porta' || f.tipo==='portafinestra';
  function disegnaVerso(){
    const f=infEdit.f, b=$('iVerso'); b.hidden=!apribile(f); if(b.hidden) return;
    const hor=f.o==='H', a=hor?{x:8,y:20}:{x:20,y:8}, c=hor?{x:32,y:20}:{x:20,y:32}, g=anta(f.o, a, c, f.verso);
    const muro= hor ? 'M0 20H8M32 20H40' : 'M20 0V8M20 32V40';
    b.querySelector('svg').innerHTML=`<path d="${muro}" stroke-width="4"/><path d="M${g.e.x} ${g.e.y}L${g.l.x} ${g.l.y}M${g.c.x} ${g.c.y}A${g.r} ${g.r} 0 0 ${g.orario?1:0} ${g.l.x} ${g.l.y}" stroke-width="1.8"/>`;
  }
  $('iVerso').addEventListener('click', ()=>{ infEdit.f.verso=((infEdit.f.verso||0)+1)%4; disegnaVerso(); });
  /* distanza dagli spigoli, scritta: i due campi dicono la stessa cosa dai due lati */
  const iA=$('iA'), iB=$('iB');
  function pareteDi(f){
    const w=muroDi(f); if(!w) return null;
    const hor=f.o==='H', c=hor?w.y1:w.x1, da=hor?w.x1:w.y1, a=hor?w.x2:w.y2, dn=distanzeNote(), noto= hor?dn.x(da,a):dn.y(da,a);
    const capo=v=>capiMuro(f.o, c, v, NaN)*spess/2;
    return {hor, da, a, K: noto>0 ? noto/(a-da) : metriPerUnita(), ta:capo(da), tb:capo(a)};
  }
  function mostraDistanze(tranne){
    const f=infEdit.f, m=pareteDi(f), w=numAp(iW.value); if(!m) return;
    const c=m.hor?f.x:f.y, fm=v=>f2(Math.max(0,v));
    if(tranne!==iA) iA.value=fm((c-m.da)*m.K-m.ta-w/2);
    if(tranne!==iB) iB.value=fm((m.a-c)*m.K-m.tb-w/2);
  }
  function leggiDistanza(el){
    const f=infEdit.f, m=pareteDi(f), w=numAp(iW.value); if(!m || !el.value.trim()) return;
    const v=misNum(el.value), c= el===iA ? m.da+(v+m.ta+w/2)/m.K : m.a-(v+m.tb+w/2)/m.K;
    if(c-w/2/m.K<m.da-1e-6 || c+w/2/m.K>m.a+1e-6){ iInfo.textContent='A questa distanza l\'apertura esce dal muro.'; return; }
    if(m.hor) f.x=c; else f.y=c; mostraDistanze(el); infoInfisso();
  }
  [iA,iB].forEach(el=>el.addEventListener('input', ()=>leggiDistanza(el)));
  function infoInfisso(){
    const f=Object.assign({}, infEdit.f, {w:numAp(iW.value), h:numAp(iH.value)});
    const lati=latiInfisso(f).map(i=>nomeLocale(regions[i],i));
    const area=f.w*f.h;
    iInfo.textContent = area>0
      ? `${f2(area)} m² tolti dalle pareti di ${lati.length ? lati.join(' e ') : 'nessun locale chiuso'}.`
      : 'Inserisci larghezza e altezza.';
  }
  $('infTipi').addEventListener('click', e=>{
    const c=e.target.closest('.pz-chip'); if(!c) return;
    const t=TIPI[c.dataset.t]; infEdit.f.tipo=c.dataset.t;
    iW.value=fmtIn(t.w); iH.value=fmtIn(t.h); iS.value= t.s>0 ? fmtIn(t.s) : '0';
    evidenziaTipo(); infoInfisso(); disegnaVerso(); mostraDistanze();
  });
  [iW,iH,iS].forEach(el=>el.addEventListener('input', infoInfisso));
  iW.addEventListener('input', ()=>mostraDistanze());
  function apriInfisso(fi, nuovo){ zitto();
    const f= fi>=0 ? Object.assign({}, infissi[fi]) : Object.assign({}, nuovo, {w:TIPI[nuovo.tipo].w, h:TIPI[nuovo.tipo].h, sill:TIPI[nuovo.tipo].s});
    infEdit={fi, f};
    iW.value=fmtIn(f.w); iH.value=fmtIn(f.h); iS.value= f.sill>0 ? fmtIn(f.sill) : '0';
    iDel.hidden= fi<0;
    $('iTitle').textContent= fi<0 ? 'Porta o finestra' : TIPI[f.tipo].lbl;
    $('iAL').textContent= f.o==='H' ? 'Da sinistra m' : 'Dall\'alto m'; $('iBL').textContent= f.o==='H' ? 'Da destra m' : 'Dal basso m';
    evidenziaTipo(); infoInfisso(); disegnaVerso(); mostraDistanze();
    infModal.hidden=false;
  }
  function chiudiInfisso(){ infModal.hidden=true; infEdit=null; }
  $('infForm').addEventListener('submit', e=>{
    e.preventDefault();
    if(!infEdit) return;
    const f=infEdit.f;
    f.w=numAp(iW.value); f.h=numAp(iH.value); f.sill=numAp(iS.value);
    if(!(f.w>0 && f.h>0)){ toast('Inserisci larghezza e altezza'); return; }
    const w=muroDi(f); if(!w){ toast('Parete non trovata'); chiudiInfisso(); return; }
    // l'apertura deve stare tutta dentro la parete
    const K=metriPerUnita(), half=f.w/2/K, hor=f.o==='H';
    const da= hor?w.x1:w.y1, a= hor?w.x2:w.y2;
    if(a-da < 2*half){ toast('Parete troppo corta per questa apertura'); return; }
    const c=Math.min(a-half, Math.max(da+half, hor?f.x:f.y));
    if(hor) f.x=c; else f.y=c;
    snapshot();
    if(!f.id) f.id=nuovoIdInf();
    if(infEdit.fi>=0) infissi[infEdit.fi]=f; else infissi.push(f);
    chiudiInfisso(); aggiorna();
    toast(`${TIPI[f.tipo].lbl} salvata, ${f2(f.w*f.h)} m² tolti dalle pareti`);
  });
  iDel.addEventListener('click', ()=>{
    if(!infEdit || infEdit.fi<0) return;
    snapshot(); infissi.splice(infEdit.fi,1); chiudiInfisso(); aggiorna(); toast('Tolta. Con Annulla torna.');
  });
  $('iClose').addEventListener('click', chiudiInfisso);
  $('iCancel').addEventListener('click', chiudiInfisso);
  infModal.addEventListener('click', e=>{ if(e.target===infModal) chiudiInfisso(); });
  $('btn2d').addEventListener('click', chiudi3D);

  /* ── apertura e chiusura del foglio ── */
  function resize(){
    if(!aperto) return;
    const prima=W; dpr=window.devicePixelRatio||1;
    W=Math.max(1,ov.clientWidth||window.innerWidth); H=Math.max(1,ov.clientHeight||window.innerHeight);
    cv.width=Math.round(W*dpr); cv.height=Math.round(H*dpr);
    cv.style.width=W+'px'; cv.style.height=H+'px';
    if(prima!==W && prima && walls.length) inquadra(false);      // telefono girato
    inquadraMuro(); requestDraw();
  }
  window.addEventListener('resize', resize);
  // Apre il foglio per il preventivo d. cb = cosa fa il preventivo quando il foglio lo chiama:
  // cambio (a ogni modifica), vai(passo), indietro, cliente, nome, fuori(id), elimina(id), togli.
  function apri(d, cb, conGiro){
    carica(d); alChiudere=cb||null; aperto=true; W=0; giro=null; vistaPrima=null;
    ov.hidden=false; ov.classList.remove('nomi','notte'); document.body.style.overflow='hidden';
    $('pzBarra').innerHTML=wzBarra(1);
    chiudiMenu(); chiudiPop(); apriCassetto(false); quotaModal.hidden=true; toastEl.hidden=true;
    resize(); aggiornaModello(); prendi('muro'); testa();
    if(walls.length) inquadra(false); else { view={s:1, tx:W/2, ty:H/2}; }
    bottoniStoria(); tema(); requestDraw();
    // le scritte sul foglio, e il numero grande della misura, si rifanno appena i caratteri ci sono
    if(document.fonts && document.fonts.load) Promise.all([`600 17px ${CIFRE}`,`500 15px ${CIFRE}`,`600 16px ${TESTO}`,NUMERO].map(f=>document.fonts.load(f))).then(()=>{ requestDraw(); if(!quotaModal.hidden){ aggNum(); inquadraMuro(); } }, ()=>{});
    if(conGiro && daFare.length){ avviaGiro(); return; }
    if(daCollegare().length) toast('Disegna le stanze: quando una si chiude, scegli quale è', 4500);
  }
  function chiudi(){
    if(!aperto) return;
    chiudiNomi();
    if(!modal.hidden) chiudiModal();
    if(!infModal.hidden) chiudiInfisso();
    if(!quotaModal.hidden){ giro=null; chiudiQuota(); }
    if(vista3D()) chiudi3D();
    apriCassetto(false); helpModal.hidden=true;
    esporta();
    aperto=false; ov.hidden=true; document.body.style.overflow=''; alChiudere=null; tema();
  }
  function indietro(){ const cb=alChiudere; chiudi(); if(cb && cb.indietro) cb.indietro(); }
  $('btnFine').addEventListener('click', indietro);
  // Messa in scala senza aprire il foglio (dal passo Misure del preventivo).
  function scala(d){
    carica(d); alChiudere=null;
    ricalcola(); migraAuto();
    const esito=scalaCore();
    esporta(); docRef=null;
    return {esito, avvisi:avvisi.slice()};
  }
  // Le misure L×W del locale tornano con la pianta? (dal preventivo, senza schermo)
  function controllaLocale(d, locId, L, W){
    if(!d || !d.pianta || !(d.pianta.walls||[]).length) return null;
    carica(d); alChiudere=null; ricalcola(); migraAuto();
    const r=regions.find(x=>x.data && x.data.locId===locId);
    const ck=r ? controllaStanza(r, L, W) : {errore:null, dubbio:null};
    docRef=null;
    return ck;
  }
  // Dopo misure inserite dal preventivo: le stanze collegate da misure si compilano.
  // locId e assi {L,W}: i lati appena scritti nella scheda di quel locale.
  function compila(d, locId, assi){
    if(!d || !d.pianta || !(d.pianta.walls||[]).length) return [];
    carica(d); alChiudere=null; ricalcola(); migraAuto();
    const r=assi && regions.find(x=>x.data && x.data.locId===locId); if(r) fissa(r, locDi(locId), assi);
    const f=aggiornaModello(); esporta(); docRef=null;
    return f;
  }
  // Ricalcola i collegamenti stanze↔locali (es. dopo modifiche nel preventivo).
  function aggiornaDoc(d){ carica(d); alChiudere=null; ricalcola(); esporta(); docRef=null; }
  bottoniStoria();
  return {apri, chiudi, testa, ridisegna:()=>{ if(aperto) requestDraw(); }, scala, aggiornaDoc, controllaLocale, compila, aperto:()=>aperto,
          _tagliaCode:(ws,max)=>tagliaCode(sistemaPareti(ws), max),   // per i test
          _schermo:(x,y)=>toScreen({x,y}), _infissi:()=>infissi, _daVicino:daVicino,
          _taglio:(a,b)=>()=>{ const t=taglioDa(a,b,CELL*2); if(t) aggiungiTaglio(t); },
          _sposta:(i,c)=>()=>{ avviaSpostaMuro({muro:walls[i], p0:{x:0,y:0}}); const m=spostaMuro; muoviMuro(m, Math.max(m.lo,Math.min(m.hi,c))); spostaMuro=null; spans=null; },
          _suggeriti:()=>suggeriti.map(i=>walls[i]), _totali:()=>totali, _dedotte:()=>dedotte, _daMisurare:d=>{ carica(d); ricalcola(); return lungoIlGiro().map(t=>({o:t.o,c:t.c,a:t.a,b:t.b,loc:t.r.data&&t.r.data.locId})); }, _muri:()=>walls,
          // cambia i muri come farebbe il dito, con lo stesso giro di aggiornamento
          _modifica:(d,...passi)=>{ carica(d); alChiudere=null; aggiornaModello(); passi.forEach(ws=>{ if(typeof ws==='function') ws(); else walls=sistemaPareti(ws); aggiornaModello(); }); esporta(); docRef=null; }};
})();
