/* ══════════════════════════════════════════════════════════
   FOTO DEI LOCALI
   Nel preventivo ci sono solo i codici (l.foto=[…]); le immagini, ridotte a
   1280 px, stanno in IndexedDB su questo dispositivo: sono troppo pesanti per
   la memoria dell'app, per il cloud e per il backup.
   ══════════════════════════════════════════════════════════ */
const Foto=(function(){
  const LATO=1280, MAX=12;
  const valido=id=>/^[a-z0-9]{6,40}$/.test(String(id));
  const cache=new Map();
  let _db=null;
  function db(){
    if(!_db){
      _db=new Promise((ok,ko)=>{
        const r=indexedDB.open('mv_foto',1);
        r.onupgradeneeded=()=>{ r.result.createObjectStore('foto',{keyPath:'id'}).createIndex('doc','doc'); };
        r.onsuccess=()=>ok(r.result); r.onerror=()=>ko(r.error); r.onblocked=()=>ko(new Error('bloccato'));
      });
      _db.catch(()=>{ _db=null; });
    }
    return _db;
  }
  // una transazione; la promessa si chiude quando i dati sono davvero scritti
  const tx=(modo, fn)=>db().then(d=>new Promise((ok,ko)=>{
    const t=d.transaction('foto',modo), q=fn(t.objectStore('foto'));
    t.oncomplete=()=>ok(q && q.result); t.onerror=t.onabort=()=>ko(t.error);
  }));
  function riduci(file){
    return new Promise((ok,ko)=>{
      const url=URL.createObjectURL(file), im=new Image();
      im.onload=()=>{
        try{
          const k=Math.min(1, LATO/Math.max(im.naturalWidth, im.naturalHeight)), c=document.createElement('canvas');
          c.width=Math.max(1,Math.round(im.naturalWidth*k)); c.height=Math.max(1,Math.round(im.naturalHeight*k));
          const g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,c.width,c.height); g.drawImage(im,0,0,c.width,c.height);
          ok(c.toDataURL('image/jpeg',.72));
        }catch(e){ ko(e); } finally{ URL.revokeObjectURL(url); }
      };
      im.onerror=()=>{ URL.revokeObjectURL(url); ko(new Error('immagine non leggibile')); };
      im.src=url;
    });
  }
  async function salva(idDoc, file){
    const src=await riduci(file), id=Date.now().toString(36)+Math.random().toString(36).slice(2,8).padEnd(6,'0');
    await tx('readwrite', s=>s.put({id, doc:String(idDoc), src}));
    cache.set(id,src);
    try{ navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(()=>{}); }catch(e){}
    return id;
  }
  async function leggi(id){
    if(cache.has(id)) return cache.get(id);
    const r=await tx('readonly', s=>s.get(id)), src=r ? r.src : '';
    if(src) cache.set(id,src);
    return src;
  }
  function togli(id){ cache.delete(id); return tx('readwrite', s=>{ s.delete(id); }).catch(()=>{}); }
  // preventivo eliminato: con lui se ne vanno le sue foto
  function togliDoc(idDoc){
    if(typeof indexedDB==='undefined') return Promise.resolve();
    return tx('readwrite', s=>{
      const q=s.index('doc').openKeyCursor(IDBKeyRange.only(String(idDoc)));
      q.onsuccess=()=>{ const c=q.result; if(c){ cache.delete(c.primaryKey); s.delete(c.primaryKey); c.continue(); } };
    }).catch(()=>{});
  }
  // Mette le immagini al loro posto. Quelle che non ci sono (fatte su un altro
  // telefono) nel PDF spariscono, nella scheda restano segnate.
  async function riempi(radice, pdf){
    await Promise.all([...radice.querySelectorAll('img[data-foto]')].map(async im=>{
      const src=await leggi(im.dataset.foto).catch(()=>''), box=im.closest('[data-fotobox]');
      if(!src){ if(pdf) box.remove(); else { box.classList.add('manca'); im.remove(); } return; }
      await new Promise(ok=>{ im.onload=im.onerror=ok; im.src=src; });
      if(pdf && im.naturalWidth){      // misura esatta: html2canvas non conosce object-fit
        const k=Math.min(300/im.naturalWidth, 230/im.naturalHeight);
        im.style.width=Math.round(im.naturalWidth*k)+'px'; im.style.height='auto';
      }
    }));
    if(pdf){
      radice.querySelectorAll('[data-fotoriga]').forEach(r=>{ if(!r.querySelector('img')) r.remove(); });
      radice.querySelectorAll('[data-fotopdf]').forEach(r=>{ if(!r.querySelector('img')) r.remove(); });
    }
  }
  const quante=d=>(d.locali||[]).reduce((n,l)=>n+(l.foto||[]).length,0);
  // Allegato in fondo al PDF, due foto per riga (solo se scelto nel preventivo).
  function pdf(d){
    if(!d.fotoPdf || !quante(d)) return '';
    const tutte=(d.locali||[]).flatMap(l=>(l.foto||[]).map(id=>({id, nome:l.nome||'Locale'})));
    let righe='';
    for(let i=0;i<tutte.length;i+=2) righe+=`<div class="no-break" data-fotoriga style="display:flex;gap:16px;margin-bottom:14px">${tutte.slice(i,i+2).map(f=>
      `<div data-fotobox style="width:300px;max-width:48%"><img data-foto="${f.id}" alt="" style="display:block;max-width:100%"><div style="font-size:11px;color:#374151;margin-top:4px">${esc(f.nome)}</div></div>`).join('')}</div>`;
    return `<div data-fotopdf style="page-break-before:always;padding-top:12px"><div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#6B7280;margin:0 0 8px">Foto dei locali</div>${righe}</div>`;
  }
  // Sezione nella scheda del locale.
  function scheda(l){
    const f=l.foto||[];
    return `<div class="q-tit2" style="padding:10px 0 8px">Foto<small>restano solo su questo telefono</small></div>
    <div class="wz-foto">${f.map((id,i)=>`<button type="button" data-fotobox data-sh="vedi-foto" data-f="${id}" aria-label="Foto ${i+1}"><img data-foto="${id}" alt=""></button>`).join('')}
      ${f.length<MAX?`<label class="piu" id="fotoPiu"><input type="file" accept="image/*" multiple data-fotonuova><span>+ Foto</span></label>`:''}</div>`;
  }
  async function aggiungi(input){
    const d=doc, l=wzLoc(), files=[...input.files||[]]; if(!l || !files.length) return;
    const posto=MAX-(l.foto||[]).length, scelti=files.slice(0,posto);
    const p=document.getElementById('fotoPiu'); if(p) p.querySelector('span').textContent='Salvo…';
    let ko=0, fatte=0;
    for(const f of scelti){
      try{
        const id=await salva(d.id, f);
        const x=doc===d && d.locali.find(y=>y.id===l.id);
        if(!x){ togli(id); return; }                 // nel frattempo si è aperto altro
        x.foto=(x.foto||[]).concat(id); fatte++;
      }catch(e){ ko++; }
    }
    if(fatte) wzSalva();
    const ora=wzLoc(), sez=document.querySelector('.wz-foto');
    if(ora && ora.id===l.id && sez) aggiorna(ora);
    if(ko) wzToast(ko===1?'Una foto non si è potuta salvare':`${ko} foto non si sono potute salvare`);
    else if(files.length>posto) wzToast(`Al massimo ${MAX} foto per locale`);
  }
  function aggiorna(l){
    const box=document.getElementById('wzFoto'); if(!box) return;
    box.innerHTML=scheda(l); riempi(box);
  }
  function apri(id){
    const l=wzLoc(); if(!l) return;
    const v=document.createElement('div'); v.className='foto-vista'; v.setAttribute('role','dialog'); v.setAttribute('aria-label','Foto');
    v.innerHTML=`<img alt=""><p hidden>Questa foto è stata fatta su un altro telefono.</p><div><button type="button" data-v="via">Elimina</button><button type="button" data-v="chiudi">Chiudi</button></div>`;
    leggi(id).catch(()=>'').then(s=>{ if(s) v.querySelector('img').src=s; else { v.querySelector('img').remove(); v.querySelector('p').hidden=false; } });
    v.addEventListener('click', e=>{
      const b=e.target.closest('[data-v]');
      if(b && b.dataset.v==='via'){
        if(!confirm('Eliminare questa foto?')) return;
        l.foto=(l.foto||[]).filter(x=>x!==id); togli(id); wzSalva(); aggiorna(l);
      } else if(!b && e.target.tagName==='IMG') return;
      v.remove();
    });
    document.body.appendChild(v);
  }
  return {valido, quante, pdf, scheda, aggiungi, aggiorna, apri, riempi, togliDoc};
})();
