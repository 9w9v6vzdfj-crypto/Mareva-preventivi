// ════════════════════════════════════════════════════════════
//  INVIO — il link con cui il cliente legge e firma dal suo telefono (parte dell'app)
//  p.link = {s, il, scade, imp, tot, agg, fermo}
//    s     = il segreto del link: se il preventivo si cambia e si rimanda resta lo stesso
//    il    = quando è andato online · scade = fino a quando si può firmare
//    imp   = impronta di quello che è stato mandato, tot = il suo totale:
//            una firma vale solo se è su quel preventivo
//    agg   = è la versione nuova di uno già mandato · fermo = tolto per cambiarlo
//  Finché c'è p.link.il il preventivo si guarda e basta: per cambiarlo prima si ferma il link.
//  La parte online è in link.js, la pagina del cliente in cliente.js.
// ════════════════════════════════════════════════════════════
const Invio=(()=>{
  const GIORNO=864e5, TIENI=30*GIORNO, CODA='mv_linkvia';     // dopo la scadenza la copia online resta altri 30 giorni
  let aperto=null, lavora=false, corre=null, ultimo=0, giri=0, pulito=false;      // aperto = preventivo sulla pagina "Aspetta la firma"
  const ov=()=>document.getElementById('firmaOv'), trova=id=>preventivi.find(p=>String(p.id)===String(id));
  const fuori=p=>!!(p && p.v===2 && p.link && p.link.il>0 && !p.firma), scaduto=p=>fuori(p) && p.link.scade<Date.now();
  const giorno=t=>new Date(t).toLocaleDateString('it-IT',{day:'numeric',month:'long',year:'numeric'});
  const url=(p,coda)=>location.href.replace(/[?#].*$/,'').replace(/[^/]*$/,'')+'firma.html#'+p.link.s+(coda||'');
  const salva=()=>{ Store.savePreventivi(preventivi); aggStats(); };

  // Quello che si tiene di p.link quando si legge un preventivo (anche da un file).
  function pulisci(k){
    if(!k || !Link.buono(k.s)) return null; const o={s:k.s};
    if(k.il>0 && k.scade>0 && k.imp) Object.assign(o, {il:Number(k.il), scade:Number(k.scade), imp:String(k.imp), tot:Number(k.tot)>0?Number(k.tot):0}, k.agg?{agg:true}:{});
    else if(k.fermo) o.fermo=true;
    return o;
  }

  /* ── parlare con internet ── */
  const DICE={
    accesso:'Per il link serve il tuo account. Controlla internet, poi chiudi e riapri l’app.',
    rete:'Non c’è connessione. Il preventivo è salvato: riprova quando hai campo.',
    permesso:'I link non sono ancora attivi in questa app. Intanto puoi farlo firmare qui o mandare il PDF.',
    grande:'Il preventivo è troppo grande per il link. Manda il PDF.',
    pieno:'Il servizio online per oggi è pieno. Riprova domani, oppure manda il PDF.',
    altro:'Non sono riuscito a mettere online il preventivo. Riprova tra poco.'};
  const dice=e=>DICE[e && e.tipo]||DICE.altro;
  // Col lasciapassare dell'account. Se è vecchio (email appena confermata) se ne prende uno nuovo, una volta sola.
  async function col(fa){
    const pass=async nuovo=>{ if(!currentUser || !currentUser.getIdToken) throw Link.guaio('accesso'); try{ return await currentUser.getIdToken(nuovo); }catch(e){ throw Link.guaio('rete'); } };
    try{ return await fa(await pass(false)); }catch(e){ if(e.tipo!=='permesso') throw e; return fa(await pass(true)); }
  }

  /* ── preparare il link: parte dal preventivo aperto ── */
  const fine=d=>{ const t=new Date(d.dataISO||Date.now()); t.setDate(t.getDate()+d.validita); t.setHours(23,59,59,0); return t.getTime(); };
  function chiediImpresa(){
    wzFoglio(`<div class="wz-sh-head"><h3>Chi manda il preventivo?</h3><button type="button" class="q-x" data-sh="close" aria-label="Chiudi">${ico('x')}</button></div>
      <p class="wz-lead">Il cliente lo legge in cima alla pagina. Lo scrivi una volta sola.</p>
      <label class="wz-lbl" for="ivNome">Nome della tua impresa</label><input class="wz-input" id="ivNome" autocomplete="organization" enterkeyhint="next">
      <label class="wz-lbl" for="ivTel" style="margin-top:14px">Il tuo telefono, così può chiamarti</label><input class="wz-input" id="ivTel" type="tel" inputmode="tel" autocomplete="tel" enterkeyhint="done" value="${esc((impresa||{}).tel||'')}">
      <p class="wz-err" id="ivErr" role="alert"></p><button type="button" class="btn btn-primary btn-full" data-sh="impresa-ok">Avanti</button>`, 'scelte');
    document.getElementById('ivNome').focus();
  }
  function impresaOk(){
    const n=document.getElementById('ivNome').value.trim(), t=document.getElementById('ivTel').value.trim();
    if(!n){ document.getElementById('ivErr').textContent='Scrivi il nome della tua impresa.'; document.getElementById('ivNome').focus(); return; }
    impresa=Object.assign({}, impresa, {nome:n, tel:t}); Store.saveImpresa(impresa); caricaImpresa(); wzChiudiScheda(true); prepara();
  }
  async function prepara(){
    if(lavora || !doc) return;
    if(!String((impresa||{}).nome||'').trim()){ chiediImpresa(); return; }
    if(!confermaControlli(doc)) return;
    if(fine(doc)<Date.now()+GIORNO){
      if(!confirm(`Il preventivo ha la data del ${doc.data} e vale ${doc.validita} giorni: ${fine(doc)<Date.now()?'è già scaduto':'scade tra poche ore'}.\n\nMetto la data di oggi?`)) return;
      const o=new Date(); doc.data=o.toLocaleDateString('it-IT'); doc.dataISO=o.toISOString();
    }
    if(!Link.buono((doc.link||{}).s)) doc.link={s:Link.nuovo()};      // si salva prima di mandarlo: se la rete cade a metà lo si ritrova
    if(!wzSalvaOra()) return;
    const id=doc.id, {s,fermo}=doc.link, scade=fine(doc), tot=Math.round(docTotali(doc).tot*100)/100;
    lavora=true; attesa('Preparo il link…','Metto il preventivo online, cifrato: lo può aprire solo chi ha il link.');
    try{
      if(corre) await corre;
      const testo=JSON.stringify(bustaPrev(doc)); if(new TextEncoder().encode(testo).length>690000) throw Link.guaio('grande');
      const imp=await Link.impronta(testo), metti=()=>col(t=>Link.metti(s, currentUser.uid, testo, scade, t));
      try{ await metti(); }
      catch(e){ if(e.tipo!=='prima') throw e; const i=await Link.id(s); await col(t=>Link.togli(i,t,true)); await metti(); }      // c'era già: la risposta si era persa per strada
      const p=trova(id); if(!p){ scorda({link:{s}}); throw Link.guaio('altro'); }      // eliminato da un altro telefono proprio adesso
      p.link=Object.assign({s, il:Date.now(), scade, imp, tot}, fermo?{agg:true}:{}); p.stato='inviato'; p.inviatoIl=p.mod=Date.now();
      wzNuovo(); salva(); goPage('lista'); lavora=false; mostra(id, true);
    }catch(e){
      lavora=false;
      pagina(`<h1>Non è partito.</h1><p>${dice(e)}</p>`, '<button type="button" class="p" data-i="riprova">Riprova</button><button type="button" class="s" data-i="chiudi">Torna al preventivo</button>');
    }
  }

  /* ── la pagina "Aspetta la firma" ── */
  function pagina(testa, tasti, scheda){
    Firma.mostra(`<div class="ff quadro">${testa}${scheda||''}<div class="ff-g"></div><div class="ff-b">${tasti}</div></div>`, '#12469B');
    const e=ov(); if(!e._i){ e._i=true; e.addEventListener('click', clic); }
  }
  const attesa=(t,x)=>pagina(`<h1>${t}</h1><p role="status">${x}</p>`, '', '<div class="fl-giro"></div>');
  function chiudi(){ aperto=null; Firma.chiudi(); }
  function messaggio(p){
    const c=p.cliente||{}, per=c.indirizzo?` per ${c.indirizzo}`:'';
    return `Buongiorno, ${p.link.agg?`ho aggiornato il preventivo${per}`:`ecco il preventivo${per}`}. Si legge dal telefono e, se va bene, si firma col dito, senza installare niente:\n${url(p)}\nVale fino al ${giorno(p.link.scade)}.${(impresa||{}).nome?'\n'+impresa.nome:''}`;
  }
  // spento = online non c'è più (tolto da un altro telefono, o ripreso da una copia vecchia)
  function mostra(id, nuovo, spento){
    const p=trova(id); if(!p) return; if(!fuori(p)){ if(p.firma) Firma.fatto(p); return; }
    const c=p.cliente||{}, nome=esc(c.nome||'Il cliente'), via=spento||scaduto(p), cell=Link.cellulare(c.tel);
    const primo= via ? `<button type="button" class="p" data-i="rinnova">Prepara un link nuovo</button>`
      : `<a class="p" href="https://wa.me/${cell}?text=${esc(encodeURIComponent(messaggio(p)))}" target="_blank" rel="noopener">${ico('invia')}Mandalo con WhatsApp</a>
         <div class="fl-due"><button type="button" class="s" data-i="copia">Copia il link</button>${navigator.share?'<button type="button" class="s" data-i="altro">Altro modo</button>':''}</div>`;
    pagina(`<button type="button" class="q-ib fl-via" data-i="chiudi" aria-label="Torna ai preventivi">${ico('back')}</button>
      <h1>${spento?'Link spento.':via?'Link scaduto.':(nuovo?'Link pronto.':'Aspetta la firma.')}</h1>
      <p>${spento?`Non è più su internet: ${nome} non lo può aprire. Preparane uno nuovo, l’indirizzo resta lo stesso.`
        : via?`${nome} non ha firmato entro il ${giorno(p.link.scade)}. Il preventivo si può rimandare con la data di oggi.`
        : nuovo?`Mandalo ${/^a/i.test(c.nome||'')?'ad':'a'} ${nome}: legge il preventivo e firma dal suo telefono, senza installare niente. Quando firma lo vedi qui.`
        : `${nome} può leggere e firmare dal suo telefono. Quando firma lo vedi qui.`}</p>`,
      `${primo}<div class="fl-righe">${via?'':`<button type="button" class="t" data-i="guarda">Guarda cosa vede</button>`}<button type="button" class="t" data-i="qui">Fai firmare qui</button><button type="button" class="t" data-i="modifica">Modifica</button></div>`,
      `<div class="ff-c"><h2>${nome}</h2><span>${c.indirizzo?esc(c.indirizzo)+', ':''}<i class="nb">preventivo ${esc(numDoc(p.numero))}</i></span>
        <div class="ff-t"><span>${p.iva?'Totale con IVA':'Totale'}</span><b>${soldi(p.link.tot||p.totale)}</b></div>
        <div class="fl-st${via?' via':''}"><i></i><span>${spento?'Il link non si apre più':via?'Il link non si può più firmare':'Non ha ancora firmato'}<small>${via&&!spento?'Scaduto il':'Vale fino al'} ${giorno(p.link.scade)}</small></span></div></div>`);
    aperto=p.id; giri=0; if(nuovo||spento) return;
    controlla([p.id]).then(async r=>{ if(r.get(String(p.id))==='niente' && !await Link.ceAncora(await Link.id(p.link.s)) && aperto===p.id) mostra(id, false, true); }).catch(()=>{});
  }
  // Com'è la pagina del cliente: la stessa, ma lì non si può firmare.
  function guarda(p){
    const v=document.createElement('div'); v.className='fl-vista';
    v.innerHTML=`<div><button type="button" class="q-ib" data-i="via-vista" aria-label="Chiudi">${ico('x')}</button><b>Così lo vede il cliente</b></div><iframe title="La pagina del cliente" src="${esc(url(p,'-guarda'))}"></iframe>`;
    ov().appendChild(v);
  }
  function copia(t){
    const ok=()=>wzToast('Link copiato: incollalo nel messaggio'), no=()=>window.prompt('Tieni premuto e copia il link', t);
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, no); else no();
  }
  async function clic(e){
    const b=e.target.closest('[data-i]'); if(!b || lavora) return;
    const f=b.dataset.i, p=trova(aperto);
    if(f==='chiudi'){ const errore=aperto==null; chiudi(); if(errore && doc && wzStep) goPage('nuovo'); }
    else if(f==='riprova'){ chiudi(); prepara(); }
    else if(f==='via-vista') b.closest('.fl-vista').remove();
    else if(!p) chiudi();
    else if(f==='copia') copia(url(p));
    else if(f==='altro') navigator.share({title:'Preventivo '+numDoc(p.numero), text:messaggio(p)}).catch(()=>{});
    else if(f==='guarda') guarda(p);
    else if(f==='qui'){ chiudi(); if(wzApri(p.id)) Firma.apri(doc); }
    else if(f==='rinnova'){ if(await fermaE(p.id)) prepara(); }
    else if(f==='modifica'){
      if(!confirm('Per cambiarlo devo fermare il link: il cliente non lo apre più finché non glielo rimandi.\n\nContinuo?')) return;
      if(await fermaE(p.id)){ goPage('nuovo'); if(wzStep<3) wzToast('Link fermo. Quando hai finito rimandalo: per il cliente resta lo stesso.'); }      // nei Costi c'è già scritto
    }
  }

  /* ── fermare e togliere ── */
  // Toglie il preventivo da internet. Se il cliente ha appena firmato non toglie niente: la firma arriva, e risponde no.
  async function ferma(id){
    let p=trova(id); if(!p || !fuori(p)) return !!p && !p.firma;
    const i=await Link.id(p.link.s);
    try{ await col(t=>Link.togli(i,t,true)); }
    catch(e){
      if(e.tipo==='prima'){ if((await controlla([id])).get(String(id))!=='guasta') return false; await col(t=>Link.togli(i,t)); }
      else if(e.tipo!=='permesso' || await Link.ceAncora(i)) throw e;       // 'permesso' e non c'è più: era già tolto, va bene così
    }
    p=trova(id); if(!p) return false;
    p.link={s:p.link.s, fermo:true}; p.stato='bozza'; p.mod=Date.now(); salva(); return true;
  }
  async function fermaE(id){
    lavora=true; attesa('Un momento…','Fermo il link, così il cliente non firma una versione vecchia.'); let ok=false;
    try{ ok=await ferma(id); lavora=false; }
    catch(e){ lavora=false; mostra(id); wzToast(e.tipo==='rete' ? 'Serve internet per fermare il link: senza, il cliente potrebbe firmare la versione vecchia.' : dice(e)); return false; }
    if(!ok){ const p=trova(id); if(p && p.firma) Firma.fatto(p); else chiudi(); return false; }
    chiudi(); return wzApri(id);
  }
  const coda=()=>{ const c=Store._read(CODA, []); return Array.isArray(c)?c.filter(Link.buono):[]; };
  // Il link non serve più (eliminato, rifiutato, firma tolta, firmato qui): si dimentica subito, online si toglie appena c'è rete.
  function scorda(p){
    if(!p || !p.link) return; const s=p.link.s, fermo=p.link.fermo; delete p.link; if(fermo) return;      // fermo = online non c'è già più
    Store._write(CODA, coda().filter(x=>x!==s).concat(s).slice(-200)); setTimeout(()=>giro(0), 0);
  }
  const mancanti=(prima,dopo)=>{ const c=new Set(dopo.map(p=>p && p.link && p.link.s)); prima.forEach(p=>{ if(p && p.link && !c.has(p.link.s)) scorda(p); }); };
  async function svuota(){
    for(const s of coda()){
      const i=await Link.id(s);
      try{ await col(t=>Link.togli(i,t)); }catch(e){ if(e.tipo!=='permesso') throw e; }       // 'permesso': non c'è più, o non è di questo account
      Store._write(CODA, coda().filter(x=>x!==s));
    }
  }
  // Trenta giorni dopo la scadenza la copia online si toglie: il preventivo, firmato o no, resta qui.
  async function pulizia(){
    const v=preventivi.filter(p=>p.link && p.link.il>0 && p.link.scade+TIENI<Date.now()).slice(0,5);
    for(const p of v){ if(p.firma){ scorda(p); salva(); } else{ const com=p.stato; if(await ferma(p.id)){ const q=trova(p.id); delete q.link; q.stato=com; salva(); } } }
  }

  /* ── le firme che arrivano ── */
  // Per ogni preventivo dice 'firmato', 'niente' o 'guasta' (una risposta che non si legge: si toglie, il cliente può rifirmare).
  async function controlla(ids){
    const chi=new Map(); ids.forEach(id=>{ const p=trova(id); if(fuori(p)) chi.set(p.link.s, String(id)); });
    const esito=new Map(), arrivate=[]; if(!chi.size) return esito;
    for(const [s,r] of await Link.risposte([...chi.keys()])){
      const id=chi.get(s), p=trova(id); if(!r){ esito.set(id,'niente'); continue; } if(!fuori(p) || p.link.s!==s) continue;
      const f=r.dati && r.dati.imp===p.link.imp ? Firma.valida(Object.assign({}, r.dati, {il:r.il, tot:p.link.tot||p.totale, via:'link', vista:false})) : null;
      if(!f){ esito.set(id,'guasta'); const i=await Link.id(s); await col(t=>Link.togliFirma(i,t)).catch(()=>{}); continue; }
      p.firma=f; p.stato='accettato'; p.mod=Date.now(); esito.set(id,'firmato'); arrivate.push(p);
      if(doc && String(doc.id)===id) Object.assign(doc, {firma:f, stato:'accettato', link:p.link});
    }
    if(arrivate.length){
      salva(); const p=arrivate[0], nome=p.firma.nome||(p.cliente||{}).nome||'Il cliente';
      try{ if(navigator.vibrate) navigator.vibrate([30,60,30]); }catch(e){}
      if(aperto!=null && arrivate.some(x=>String(x.id)===String(aperto)) && !ov().hidden){ const x=trova(aperto); aperto=null; Firma.fatto(x); }
      else wzToast(arrivate.length>1 ? `${arrivate.length} clienti hanno firmato` : `${nome} ha firmato: ${soldi(p.firma.tot)}`);
    }
    return esito;
  }
  // Il giro completo, non più spesso di "ogni" millisecondi.
  function giro(ogni){
    if(corre) return corre;
    if(lavora || typeof fetch==='undefined' || navigator.onLine===false || Date.now()-ultimo<ogni) return Promise.resolve();
    const attesi=preventivi.filter(fuori).sort((a,b)=>b.link.il-a.link.il).slice(0,40).map(p=>p.id);
    ultimo=Date.now();
    corre=(async()=>{
      if(attesi.length) await controlla(attesi).catch(()=>{});
      if(coda().length) await svuota().catch(()=>{});
      if(!pulito && currentUser){ pulito=true; await pulizia().catch(()=>{}); }
    })().finally(()=>{ corre=null; });
    return corre;
  }
  function avvia(){
    document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) giro(20000); });
    window.addEventListener('online', ()=>giro(5000));
    // con la pagina "Aspetta la firma" davanti si guarda ogni 15 secondi (poi ogni minuto), altrimenti ogni due minuti
    setInterval(()=>{
      if(document.hidden || lavora) return;
      if(aperto!=null && !ov().hidden){ if(++giri<40 || giri%4===0) controlla([aperto]).catch(()=>{}); }
      else giro(115000);
    }, 15000);
    setTimeout(()=>giro(0), 1500);
  }
  return {fuori, scaduto, pulisci, prepara, impresaOk, mostra, ferma, scorda, mancanti, giro, controlla, avvia, chiudi, _messaggio:messaggio, _fine:fine};
})();
if(typeof document!=='undefined' && typeof setInterval!=='undefined' && document.getElementById('firmaOv')) Invio.avvia();
