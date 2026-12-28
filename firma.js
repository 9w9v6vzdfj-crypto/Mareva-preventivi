// ════════════════════════════════════════════════════════════
//  FIRMA — il cliente firma col dito sul telefono dell'impresa
//  (il riquadro è lo stesso della pagina che il cliente apre dal link: cliente.js)
//  doc.firma = {t:[[x,y,x,y…]…], nome, il, tot, via, vista}
//    t    = i tratti, numeri interi in un riquadro 684×300 (il disegno si ricava
//           da qui: nel preventivo non si salva mai codice da mostrare)
//    nome = chi ha firmato · il = quando · tot = il totale che ha accettato
//    via = 'link' se ha firmato dal suo telefono · vista = l'impresa l'ha già guardata
//  Un preventivo firmato si apre su questa pagina: per cambiarlo si toglie la firma.
// ════════════════════════════════════════════════════════════
const Firma=(()=>{
  const L=684, A=300, TRATTI=80, NUMERI=4000, LUNGA=140;     // riquadro, limiti, lunghezza minima di una firma vera
  const el=()=>document.getElementById('firmaOv');
  let d=null, tratti=[], vivo=null;                          // preventivo, tratti fatti, tratto sotto il dito

  /* ── i tratti ── */
  function valida(f){
    if(!f || typeof f!=='object' || !Array.isArray(f.t)) return null;
    let n=0; const t=[], sta=(v,m)=>Math.max(0,Math.min(m,Math.round(v)));
    for(const s of f.t.slice(0,TRATTI)){
      if(!Array.isArray(s)) continue;
      const q=[]; for(let i=0;i+1<s.length && n<NUMERI;i+=2){ if(Number.isFinite(s[i])&&Number.isFinite(s[i+1])){ q.push(sta(s[i],L),sta(s[i+1],A)); n+=2; } }
      if(q.length) t.push(q);
    }
    if(!t.length) return null;
    const o={t, nome:String(f.nome||'').slice(0,120), il:Number(f.il)>0?Number(f.il):0, tot:Number(f.tot)>0?Number(f.tot):0};
    if(f.via==='link'){ o.via='link'; if(f.vista) o.vista=true; }
    return o;
  }
  const lunga=t=>t.reduce((a,s)=>{ for(let i=2;i<s.length;i+=2) a+=Math.hypot(s[i]-s[i-2],s[i+1]-s[i-1]); return a; },0);
  // Curva morbida che passa per tutti i punti.
  function via(s){
    const n=s.length/2, P=i=>[s[2*i],s[2*i+1]], c=v=>+v.toFixed(1);
    if(n<2) return `M${c(s[0])} ${c(s[1])}h.1`;
    const tan=i=>{ const a=P(Math.max(0,i-1)), b=P(Math.min(n-1,i+1)), l=Math.hypot(b[0]-a[0],b[1]-a[1])||1; return [(b[0]-a[0])/l,(b[1]-a[1])/l]; };
    let o=`M${c(s[0])} ${c(s[1])}`, t0=tan(0);
    for(let i=1;i<n;i++){
      const a=P(i-1), b=P(i), t1=tan(i), k=Math.hypot(b[0]-a[0],b[1]-a[1])/3;
      o+=`C${c(a[0]+t0[0]*k)} ${c(a[1]+t0[1]*k)} ${c(b[0]-t1[0]*k)} ${c(b[1]-t1[1]*k)} ${c(b[0])} ${c(b[1])}`; t0=t1;
    }
    return o;
  }
  // Si tolgono i punti che non cambiano la forma: la firma pesa poco e viaggia con i preventivi.
  function snellisci(s, tol){
    const n=s.length/2; if(n<3) return s.map(Math.round);
    const tieni=new Uint8Array(n); tieni[0]=tieni[n-1]=1; const pila=[[0,n-1]];
    while(pila.length){
      const [a,b]=pila.pop(), ax=s[2*a], ay=s[2*a+1], dx=s[2*b]-ax, dy=s[2*b+1]-ay, q=dx*dx+dy*dy; let m=0, k=-1;
      for(let i=a+1;i<b;i++){ const u=q?Math.max(0,Math.min(1,((s[2*i]-ax)*dx+(s[2*i+1]-ay)*dy)/q)):0, e=Math.hypot(s[2*i]-ax-u*dx, s[2*i+1]-ay-u*dy); if(e>m){ m=e; k=i; } }
      if(m>tol){ tieni[k]=1; pila.push([a,k],[k,b]); }
    }
    const o=[]; for(let i=0;i<n;i++) if(tieni[i]) o.push(Math.round(s[2*i]),Math.round(s[2*i+1]));
    return o;
  }
  const penna=(t,w,c)=>`<path d="${t.map(via).join('')}" fill="none" stroke="${c||'#14264F'}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const rigo=(y)=>`<path d="M44 ${y}H640" stroke="#9DB0D3" stroke-width="2.4" fill="none"/>`;
  // Nel PDF: solo la firma, ritagliata, appoggiata sulla riga.
  function svgPdf(f){
    f=valida(f); if(!f) return '';
    let x0=L,y0=A,x1=0,y1=0; f.t.forEach(s=>{ for(let i=0;i<s.length;i+=2){ x0=Math.min(x0,s[i]); x1=Math.max(x1,s[i]); y0=Math.min(y0,s[i+1]); y1=Math.max(y1,s[i+1]); } });
    const b=[x0-8,y0-8,Math.max(x1-x0,40)+16,Math.max(y1-y0,24)+16], k=Math.min(210/b[2],58/b[3]);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.join(' ')}" width="${Math.round(b[2]*k)}" height="${Math.round(b[3]*k)}" role="img" aria-label="Firma del cliente" style="display:block;margin:0 auto 2px;max-width:100%">${penna(f.t,(1.7/k).toFixed(1))}</svg>`;
  }
  const quando=f=>{ const t=new Date(f.il||Date.now()); return `${t.toLocaleDateString('it-IT',{day:'numeric',month:'long',year:'numeric'})}, ore ${t.toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'})}`; };
  const maiusc=t=>t.charAt(0).toUpperCase()+t.slice(1), iva=x=>x.iva?'Totale con IVA':'Totale';

  /* ── la pagina ── */
  function mostra(html, colore){
    const e=el(), t=document.getElementById('wzToast'); if(t) t.style.display='none';      // l'avviso di prima non copre i tasti
    e.innerHTML=html; e.dataset.tema=e.style.backgroundColor=colore; e.hidden=false; e.scrollTop=0;
    document.body.style.overflow='hidden'; tema();
    if(!e._f){ e._f=true; e.addEventListener('click', clic); ascolta(e); }
  }
  function chiudi(){ const e=el(); if(e.hidden) return; e.hidden=true; e.innerHTML=''; vivo=null; tratti=[]; document.body.style.overflow=''; tema(); }

  function apri(x){
    d=x; tratti=[]; vivo=null;
    const rate=ratePagamento(d), pag=String(d.pagamento||'').trim(), T=docTotali(d), oggi=new Date().toLocaleDateString('it-IT',{day:'numeric',month:'short',year:'numeric'});
    mostra(`<div class="fi">
      <div class="fi-testa"><button type="button" class="q-ib" data-f="esci" aria-label="Torna al preventivo">${ico('back')}</button><span class="fi-pill">Passa il telefono al cliente</span></div>
      <h1>Se va bene, <br>firmi qui.</h1>
      ${rate?rate.map(r=>`<div class="fi-r"><span>${esc(maiusc(r.cosa))}</span><span>${r.pc}%</span><span>${soldi(r.imp)}</span></div>`).join(''):(pag?`<p class="fi-frase">${esc(maiusc(pag))}.</p>`:'')}
      <div class="fi-tot"><span>${iva(d)}</span><b>${soldi(T.tot)}</b></div>
      <div class="fi-dx">${riquadro(`${esc(d.cliente.nome)}, ${oggi}`)}
      <p class="fi-nota"><i class="nb">Preventivo ${esc(numDoc(d.numero))}</i> del ${esc(d.data||oggi)}. <button type="button" class="wz-link-in" data-f="rileggi">Rileggi tutto</button></p></div>
      <div class="fi-giu"></div>
      <div class="fi-avviso" id="fiAvviso" role="status"></div>
      <button type="button" class="fi-ok" id="fiOk" data-f="accetta">Accetto il preventivo</button></div>`, '#FFFFFF');
  }
  // La pagina dopo la firma: si apre anche dall'elenco.
  function fatto(p){
    const f=valida(p.firma); if(!f) return; d=p;
    if(f.via && !f.vista){ p.firma.vista=true; const q=preventivi.find(x=>String(x.id)===String(p.id)); if(q && q.firma) q.firma.vista=true; Store.savePreventivi(preventivi); aggStats(); }
    const c=p.cliente||{};
    mostra(`<div class="ff quadro"><h1>Firmato.</h1><p>${esc(f.nome||c.nome)} ha firmato ${f.via?'dal suo':'sul tuo'} telefono.</p>
      <div class="ff-c"><i class="ff-si">${ico('check')}</i><h2>${esc(c.nome)}</h2><span>${c.indirizzo?esc(c.indirizzo)+', ':''}<i class="nb">preventivo ${esc(numDoc(p.numero))}</i></span>
        <div class="ff-t"><span>${iva(p)}</span><b>${soldi(f.tot||docTotali(p).tot)}</b></div>
        <svg class="ff-f" viewBox="0 0 ${L} ${A-20}" role="img" aria-label="Firma del cliente">${rigo(248)}${penna(f.t,5.4)}</svg><small>${quando(f)}</small></div>
      <div class="ff-g"></div>
      <div class="ff-b"><button type="button" class="p" data-f="copia">${ico('invia')}Manda la copia firmata</button><button type="button" class="s" data-f="elenco">Torna ai preventivi</button><button type="button" class="t" data-f="modifica">Modifica il preventivo</button></div></div>`, '#12469B');
  }

  /* ── il riquadro e il dito (anche nella pagina del cliente) ── */
  const riquadro=testa=>`<div class="fi-box"><div><span>${testa}</span><button type="button" data-f="rifai">Rifai</button></div>
        <div class="fi-area" id="fiArea"><svg viewBox="0 0 ${L} ${A}" aria-hidden="true">${rigo(232)}<g id="fiPenna"></g></svg><div class="fi-qui" id="fiQui">${ico('mano')}Firmi qui col dito</div></div></div>`;
  function ascolta(e){
    e.addEventListener('pointerdown', giu); e.addEventListener('pointermove', muovi);
    e.addEventListener('pointerup', su); e.addEventListener('pointercancel', su);
    e.addEventListener('touchstart', x=>{ if(x.cancelable && x.target.closest('.fi-area')) x.preventDefault(); }, {passive:false});   // il tocco dopo la firma non va perso
  }
  function rifai(){
    tratti=[]; vivo=null; document.getElementById('fiPenna').innerHTML=''; document.getElementById('fiQui').hidden=false;
    document.getElementById('fiAvviso').textContent=''; document.getElementById('fiOk').classList.remove('pronto');
  }
  const presa=()=>lunga(tratti)>LUNGA ? tratti : null;      // i tratti, se è una firma e non un tocco per sbaglio
  function punto(e){
    const r=vivo.a.getBoundingClientRect(); return [Math.max(0,Math.min(L,(e.clientX-r.left)*L/r.width)), Math.max(0,Math.min(A,(e.clientY-r.top)*A/r.height))];
  }
  function aggiungi(e){
    const [x,y]=punto(e), s=vivo.s, n=s.length;
    if(n && Math.hypot(x-s[n-2],y-s[n-1])<2.4) return;
    s.push(x,y);
  }
  function giu(e){
    const a=e.target.closest && e.target.closest('.fi-area'); if(!a || vivo) return;
    e.preventDefault();
    vivo={id:e.pointerId, a, s:[], p:document.createElementNS('http://www.w3.org/2000/svg','path')};
    [['fill','none'],['stroke','#14264F'],['stroke-width','5.6'],['stroke-linecap','round'],['stroke-linejoin','round']].forEach(k=>vivo.p.setAttribute(k[0],k[1]));
    document.getElementById('fiPenna').appendChild(vivo.p); document.getElementById('fiQui').hidden=true; document.getElementById('fiAvviso').textContent='';
    try{ a.setPointerCapture(e.pointerId); }catch(x){}
    aggiungi(e); vivo.p.setAttribute('d', via(vivo.s));
  }
  function muovi(e){
    if(!vivo || e.pointerId!==vivo.id) return;
    const tutti=e.getCoalescedEvents ? e.getCoalescedEvents() : []; (tutti.length?tutti:[e]).forEach(aggiungi);
    vivo.p.setAttribute('d', via(vivo.s));
  }
  function su(e){
    if(!vivo || e.pointerId!==vivo.id) return;
    const s=snellisci(vivo.s, .9); vivo.p.setAttribute('d', via(s)); tratti.push(s); vivo=null;
    document.getElementById('fiOk').classList.toggle('pronto', !!presa());
  }

  function accetta(){
    if(!presa()){ document.getElementById('fiAvviso').textContent='Prima serve la firma nel riquadro.'; return; }
    d.firma=valida({t:tratti, nome:String(d.cliente.nome||'').trim(), il:Date.now(), tot:Math.round(docTotali(d).tot*100)/100});
    d.stato='accettato'; Invio.scorda(d); wzSalvaOra(); fatto(d);
  }
  // Chi cambia un preventivo firmato ricomincia da una bozza: la firma valeva per quello di prima.
  function modifica(){
    if(!confirm('Se lo modifichi la firma del cliente si toglie e il preventivo torna una bozza. Continuo?')) return;
    const p=preventivi.find(x=>String(x.id)===String(d.id)); if(!p) return;
    Invio.scorda(p); delete p.firma; p.stato='bozza'; p.mod=Date.now(); Store.savePreventivi(preventivi);
    chiudi(); if(wzApri(p.id)) goPage('nuovo');
  }
  const copia=()=>apriPdfModal(buildPdfPrev(normalizzaDoc(JSON.parse(JSON.stringify(d)))), numDoc(d.numero), d.id);
  function clic(e){
    const b=e.target.closest('[data-f]'); if(!b) return;
    const f=b.dataset.f;
    if(f==='esci'){ chiudi(); if(Invio.fuori(d)){ const id=d.id; wzNuovo(); Invio.mostra(id); } }      // il cliente ha ancora il link: non si resta a modificare
    else if(f==='rifai') rifai();
    else if(f==='rileggi'||f==='copia') copia();
    else if(f==='accetta') accetta();
    else if(f==='elenco'){ chiudi(); goPage('lista'); }
    else if(f==='modifica') modifica();
  }
  return {valida, svgPdf, quando, apri, fatto, chiudi, mostra, L, A, rigo, penna, riquadro, ascolta, rifai, presa, _snellisci:snellisci, _via:via, _lunga:lunga};
})();
