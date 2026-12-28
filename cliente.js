// ════════════════════════════════════════════════════════════
//  LA PAGINA DEL CLIENTE (firma.html)
//  Apre la busta col segreto che sta nel link, mostra il preventivo e manda la firma.
//  Il contenuto arriva da fuori: si scrive sempre con esc(), i disegni sono immagini.
//  Mai mettere nella pagina codice arrivato dalla busta: qui accanto vive l'app.
// ════════════════════════════════════════════════════════════
const ico=(n,c)=>`<svg class="ico${c?' '+c:''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');

(()=>{
  const $=id=>document.getElementById(id), foglio=$('foglio');
  const S=location.hash.replace(/[^A-Za-z0-9]/g,'').slice(0,22);      // chi inoltra il link a volte ci attacca un punto
  const GUARDA=/-guarda$/.test(location.hash);                        // l'impresa che controlla cosa vede il cliente: lì non si firma
  let P=null, B=null, daMandare=null;                                 // busta letta, suo contenuto, firma che aspetta la rete
  const lista=v=>Array.isArray(v)?v:[], cifre=t=>String(t||'').replace(/[^+\d]/g,'');
  const data=t=>new Date(t).toLocaleDateString('it-IT',{day:'numeric',month:'long',year:'numeric'});
  const img=(svg,cl,alt)=>svg ? `<img${cl?` class="${cl}"`:''} src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}" alt="${esc(alt)}">` : '';

  /* ── quando non c'è niente da leggere ── */
  const GUAI={
    rotto:['Il link non è intero','Lo apra di nuovo dal messaggio dell’impresa, toccandolo. Se non va, si faccia mandare un link nuovo.'],
    spento:['Questo link non è più attivo','L’impresa lo ha tolto o sta cambiando il preventivo. Le chieda di mandarlo di nuovo.'],
    rete:['Non c’è connessione','Appena torna internet il preventivo si apre da solo.','Riprova'],
    pieno:['Un attimo di pazienza','In questo momento non riesco ad aprire il preventivo. Riprovi tra poco.','Riprova'],
    vecchio:['Questo browser è troppo vecchio','Apra il link da un altro telefono o dal computer.']
  };
  function guaio(k){
    const g=GUAI[k]||GUAI.pieno;
    foglio.innerHTML=`<div class="solo" role="alert"><h1>${g[0]}</h1><p>${g[1]}</p>${g[2]?`<button type="button" class="tasto" data-c="riprova">${g[2]}</button>`:''}</div>`;
    foglio.dataset.guaio=k;
  }
  async function carica(avviso){
    if(!Link.buono(S)) return guaio('rotto');
    if(!window.crypto || !crypto.subtle) return guaio('vecchio');
    delete foglio.dataset.guaio;
    try{ P=await Link.leggi(S); if(!P) return guaio('spento'); B=JSON.parse(P.testo); if(!B || B.v!==1) throw 0; }
    catch(e){ return guaio({rete:'rete', chiave:'rotto'}[e && e.tipo]||'pieno'); }
    mostra(avviso);
  }

  /* ── il preventivo ── */
  const riga=r=>`<li class="r">${img(r.d,'','')}<div><span>${esc(r.n)}${r.o?`<small>${esc(r.o)}</small>`:''}</span><small>${esc(r.q)}${r.p?` × ${esc(r.p)}`:''}</small></div><b>${esc(r.t)}</b></li>`;
  const stanza=(l,i)=>`<section class="st">${i?'':'<h2>I lavori, stanza per stanza</h2>'}<h3><span>${esc(l.n)}</span><b>${esc(l.t)}</b></h3>${l.s?`<p>${esc(l.s)}</p>`:''}
      ${lista(l.r).length?`<ul>${lista(l.r).map(riga).join('')}</ul>`:''}${l.o?`<p class="nota">Note: ${esc(l.o)}</p>`:''}</section>`;
  function testata(){
    const i=B.imp||{}, sito=String(i.sito||''), con=[i.tel?`<a href="tel:${cifre(i.tel)}">${esc(i.tel)}</a>`:'', i.mail?`<a href="mailto:${encodeURIComponent(i.mail).replace('%40','@')}">${esc(i.mail)}</a>`:'', esc(sito)].filter(Boolean).join(', ');
    return `<header class="ca-testa"><div><b>${esc(i.nome||'Preventivo lavori')}</b>${i.piva?`<span>P.IVA ${esc(i.piva)}</span>`:''}${i.ind?`<span>${esc(i.ind)}</span>`:''}${con?`<span>${con}</span>`:''}</div>
      <div class="ca-num"><b>${esc(B.num)}</b><span>${esc(B.data)}</span></div></header>`;
  }
  function firmata(f){
    const t=Firma.valida(f), mail=(B.imp||{}).mail, dice=`Ho firmato il preventivo ${B.num}. ${f.nome||''}`.trim(), wa=Link.cellulare((B.imp||{}).tel);
    const avvisa= wa ? `<a class="tasto" href="https://wa.me/${wa}?text=${esc(encodeURIComponent(dice))}" target="_blank" rel="noopener">${ico('invia')}Avvisa l’impresa</a>`
      : mail ? `<a class="tasto" href="mailto:${encodeURIComponent(mail).replace('%40','@')}?subject=${encodeURIComponent('Preventivo '+B.num+' firmato')}&amp;body=${encodeURIComponent(dice)}">${ico('invia')}Avvisa l’impresa</a>` : '';
    return `<section class="firma fatta" id="firma"><h2>Firma per accettazione</h2>${t?`<svg viewBox="0 0 ${Firma.L} ${Firma.A-20}" role="img" aria-label="Firma">${Firma.rigo(248)}${Firma.penna(t.t,5.4)}</svg>`:''}
      <small>${esc(f.nome||'')}, ${esc(Firma.quando({il:f.il}))}</small>
      <div class="tasti">${avvisa}<button type="button" class="tasto due" data-c="stampa">${ico('foglio')}Salva o stampa una copia</button></div></section>`;
  }
  function daFirmare(){
    if(GUARDA) return `<section class="firma vuota" id="firma"><h2>Se va bene, <br>firmi qui.</h2><div class="fi-box finto">${ico('mano')}Qui il cliente scrive il suo nome e firma col dito</div></section>`;
    const tel=(B.imp||{}).tel, oggi=new Date().toLocaleDateString('it-IT',{day:'numeric',month:'short',year:'numeric'});
    return `<section class="firma vuota" id="firma"><h2>Se va bene, <br>firmi qui.</h2>
      <label class="campo">Nome e cognome di chi firma<input id="ciNome" value="${esc((B.cli||{}).nome||'')}" maxlength="100" autocomplete="name" autocapitalize="words" enterkeyhint="done"></label>
      ${Firma.riquadro(oggi)}
      <p class="dice">Con la firma accetta il preventivo <i class="nb">${esc(B.num)}</i> del ${esc(B.data)}, <i class="nb">${esc(lista(B.totale)[1]||'')}</i>, come è scritto in questa pagina.</p>
      <div class="fi-avviso" id="fiAvviso" role="status"></div>
      <button type="button" class="tasto fi-ok" id="fiOk" data-c="accetta">Accetto il preventivo</button>
      ${tel?`<p class="domande">Ha una domanda? <a href="tel:${cifre(tel)}">Chiami l’impresa</a></p>`:''}</section>`;
  }
  function mostra(avviso){
    const c=B.cli||{}, f=P.firma, nomi=lista(B.stanze).map(l=>l.n).join(', ');
    // sulla carta il totale e la firma non restano soli: vanno a pagina nuova insieme all'ultima stanza (se non è lunghissima)
    const stanze=lista(B.stanze).map(stanza), ultima=stanze.pop()||'', unita=ultima.split('<li').length<=16;
    document.title=`Preventivo ${B.num}${(B.imp||{}).nome?' di '+B.imp.nome:''}`;
    foglio.innerHTML=testata()+
      (f ? `<div class="avviso si"><i>${ico('check')}</i><div><b>Firmato.</b>${esc(f.nome||'')}, ${esc(Firma.quando({il:f.il}))}.<span class="video"> L’impresa lo vede nella sua app.</span></div></div>`
        : P.scaduto ? `<div class="avviso"><div><b>Il preventivo è scaduto</b>Valeva fino al ${data(P.scade)}. Si può ancora leggere: per firmarlo si faccia mandare un link nuovo.</div></div>`
        : avviso ? `<div class="avviso" role="alert"><div>${avviso}</div></div>` : '')+
      `<h1>Preventivo per ${esc(c.nome||'lavori')}</h1>${c.ind?`<p class="ca-dove">${esc(c.ind)}</p>`:''}
      <div class="ca-tot"><span>${esc(lista(B.totale)[0]||'Totale')}</span><b>${esc(lista(B.totale)[1]||'')}</b></div>
      ${f||P.scaduto?'':`<p class="ca-vale">Vale fino al ${data(P.scade)}.</p>`}
      ${B.pianta?`<figure class="ca-pianta">${img(B.pianta,'',`Pianta dei locali: ${nomi}`)}<figcaption>Pianta dei locali${B.scala?'':', schizzo non in scala'}</figcaption></figure>`:''}
      ${stanze.join('')}<div class="${unita?'coda unita':'coda'}">${ultima}
      <section class="conto">${lista(B.conto).map(x=>`<div class="r"><div>${esc(x[0])}</div><b>${esc(x[1])}</b></div>`).join('')}
        <div class="ca-tot"><span>${esc(lista(B.totale)[0]||'Totale')}</span><b>${esc(lista(B.totale)[1]||'')}</b></div></section>
      ${lista(B.rate).length?`<section class="st"><h2>Come si paga</h2><ul>${B.rate.map(x=>`<li class="r"><div>${esc(String(x[0]).charAt(0).toUpperCase()+String(x[0]).slice(1))}</div><i>${esc(x[1])}</i><b>${esc(x[2])}</b></li>`).join('')}</ul></section>`
        : B.pag?`<section class="st"><h2>Come si paga</h2><p class="pag">${esc(B.pag)}</p></section>`:''}`+
      (f ? firmata(f) : P.scaduto ? '' : daFirmare())+
      `</div><footer class="piede">Questo preventivo lo apre solo chi ha il link: lo dia soltanto a persone di fiducia. <a href="privacy.html#cliente">Come trattiamo i dati</a></footer>`+
      (f||P.scaduto||GUARDA?'':`<div class="barra" id="barra"><span>${esc(lista(B.totale)[0]||'Totale')}<b>${esc(lista(B.totale)[1]||'')}</b></span><a class="tasto" href="#firma" data-c="vai">Vai alla firma</a></div>`);
    guarda();
  }
  // la barra in basso sparisce quando si vede il riquadro della firma
  let occhio=null;
  function guarda(){
    if(occhio) occhio.disconnect();
    const b=$('barra'), a=$('fiArea'); if(!b || !a || !window.IntersectionObserver) return;
    occhio=new IntersectionObserver(v=>{ b.hidden=v[v.length-1].isIntersecting; }, {rootMargin:'0px 0px -40px 0px'}); occhio.observe(a);
  }

  /* ── la firma ── */
  const inCima=()=>window.scrollTo({top:0, behavior:'instant'});
  const dillo=(t,ok)=>{ const a=$('fiAvviso'); if(a){ a.textContent=t; a.style.color= ok ? 'var(--sub)' : ''; } };
  function tasto(testo, fermo){ const b=$('fiOk'); if(b){ b.textContent=testo; b.disabled=!!fermo; } }
  async function accetta(){
    const t=Firma.presa(), n=$('ciNome'), nome=n ? n.value.trim().replace(/\s+/g,' ') : '';
    if(nome.length<2){ dillo('Scriva il nome di chi firma.'); n.focus(); return; }
    if(!t){ dillo('Prima serve la firma nel riquadro.'); return; }
    daMandare={t, nome, imp:P.imp, tot:Number(B.tot)||0};
    await manda();
  }
  async function manda(){
    const f=daMandare; if(!f || f.va) return; f.va=true;
    tasto('Un momento…', true); dillo('Mando la firma all’impresa…', true);
    const {va,...dati}=f; let errore=null, ora=null;
    try{ await Link.firma(S, P.su, dati); }catch(e){ errore=e.tipo||'altro'; }
    // si rilegge sempre: fa fede quello che c'è online (la risposta può essersi persa per strada)
    try{ ora=await Link.leggi(S); }catch(e){ if(errore) errore='rete'; else ora=undefined; }
    f.va=false;
    if(ora && ora.firma){ daMandare=null; P=ora; B=JSON.parse(P.testo); mostra(); inCima(); return; }
    if(ora===undefined){ daMandare=null; P.firma=Object.assign({il:Date.now()}, dati); mostra(); inCima(); return; }
    if(errore==='rete'){ tasto('Riprova'); dillo('Non c’è connessione: la firma non è ancora partita. Appena torna internet riprovo da solo.'); return; }
    daMandare=null;
    if(ora===null){ guaio('spento'); return; }
    if(ora.su.bytesValue!==P.su.bytesValue || ora.scaduto){ P=ora; B=JSON.parse(P.testo); mostra('<b>L’impresa ha cambiato il preventivo</b>Lo rilegga, poi firmi di nuovo.'); inCima(); return; }
    tasto('Riprova'); dillo('La firma non è partita. Riprovi tra poco.');
  }

  document.addEventListener('click', e=>{
    const b=e.target.closest('[data-c],[data-f="rifai"]'); if(!b) return;
    if(b.dataset.f){ daMandare=null; Firma.rifai(); tasto('Accetto il preventivo'); return; }
    const c=b.dataset.c;
    if(c==='riprova') carica();
    else if(c==='accetta') accetta();
    else if(c==='stampa') window.print();
    else if(c==='vai'){ e.preventDefault(); const f=$('firma'); if(f) f.scrollIntoView({block:'start'}); }      // non si tocca il # del link: è la chiave
  });
  document.addEventListener('keydown', e=>{ if(e.key==='Enter' && e.target.id==='ciNome'){ e.preventDefault(); e.target.blur(); } });
  Firma.ascolta(document);
  window.addEventListener('online', ()=>{ if(daMandare) manda(); else if(foglio.dataset.guaio==='rete') carica(); });
  window.addEventListener('hashchange', ()=>location.reload());
  carica();
})();
