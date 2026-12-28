// ════════════════════════════════════════════════════════════
//  LINK — il preventivo che il cliente legge e firma dal suo telefono
//  Questo file lo usano l'app (invio.js) e la pagina del cliente (firma.html).
//
//  Il link è  firma.html#segreto . Quello che sta dopo il # il browser non lo manda
//  a nessuno: il segreto resta nei due telefoni. Da lì si ricavano
//    · l'indirizzo della busta, firme/{id}: non si può indovinare e non c'è un elenco;
//    · la chiave per aprirla: online c'è solo testo cifrato (AES-GCM).
//  Online stanno due documenti: firme/{id} col preventivo, che dopo non cambia più,
//  e firme/{id}/risposta/firma con la firma. Le regole sono in firestore.rules.
// ════════════════════════════════════════════════════════════
const firebaseConfig = {
  apiKey: "AIzaSyDaPd_AB4ju0MjaK_9Ksbgj9TvFAU4_qMk",
  authDomain: "facile-preventivo.firebaseapp.com",
  projectId: "facile-preventivo",
  storageBucket: "facile-preventivo.firebasestorage.app",
  messagingSenderId: "747632433989",
  appId: "1:747632433989:web:6cd4464e0919488398bc2c"
};

const Link=(()=>{
  const DOVE=`projects/${firebaseConfig.projectId}/databases/(default)/documents`, SEGNI='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const inByte=t=>new TextEncoder().encode(t), daByte=b=>new TextDecoder().decode(b);
  const in64=b=>{ let s=''; for(let i=0;i<b.length;i+=32768) s+=String.fromCharCode.apply(null, b.subarray(i,i+32768)); return btoa(s); };
  const da64=t=>Uint8Array.from(atob(t), c=>c.charCodeAt(0));
  const sha=async t=>new Uint8Array(await crypto.subtle.digest('SHA-256', inByte(t)));
  const esa=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
  // cosa è andato storto: 'rete' (riprova), 'permesso', 'prima' (c'è già, o non c'è più), 'pieno', 'chiave' (il link è rovinato), 'altro'
  const guaio=(tipo,nota)=>Object.assign(new Error(nota||tipo), {tipo});

  /* ── il segreto ── */
  // Solo lettere e numeri, 131 bit a caso: WhatsApp e SMS non spezzano il link.
  function nuovo(){
    let s=''; while(s.length<22) for(const b of crypto.getRandomValues(new Uint8Array(32))) if(b<248 && s.length<22) s+=SEGNI[b%62];
    return s;
  }
  const buono=s=>typeof s==='string' && /^[A-Za-z0-9]{22}$/.test(s);
  const id=async s=>esa(await sha('id:'+s));
  const chiave=async s=>crypto.subtle.importKey('raw', await sha('chiave:'+s), 'AES-GCM', false, ['encrypt','decrypt']);
  const impronta=async testo=>esa(await sha(testo));
  // cosa = 'preventivo' o 'firma': una busta non si può spacciare per l'altra
  async function chiudi(s, testo, cosa){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const dati=await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:inByte(cosa)}, await chiave(s), inByte(testo));
    return {iv:{bytesValue:in64(iv)}, dati:{bytesValue:in64(new Uint8Array(dati))}};
  }
  async function apri(s, f, cosa){
    try{ return daByte(await crypto.subtle.decrypt({name:'AES-GCM', iv:da64(f.iv.bytesValue), additionalData:inByte(cosa)}, await chiave(s), da64(f.dati.bytesValue))); }
    catch(e){ throw guaio('chiave'); }
  }

  /* ── parlare con l'archivio online: stesse richieste del programma di Google, senza caricarlo ── */
  async function chiama(azione, corpo, token, resta){
    const testo=JSON.stringify(corpo), stop=new AbortController(), t=setTimeout(()=>stop.abort(), 40000); let r, j;
    try{
      r=await fetch(`https://firestore.googleapis.com/v1/${DOVE}:${azione}`, {method:'POST', cache:'no-store', signal:stop.signal, body:testo,
        keepalive:!!resta && testo.length<60000, headers:Object.assign({'Content-Type':'text/plain'}, token?{Authorization:'Bearer '+token}:{})});
      j=await r.json();
    }catch(e){ throw guaio('rete'); }
    finally{ clearTimeout(t); }
    if(r.ok) return j;
    const e=((Array.isArray(j)?j[0]:j)||{}).error||{};
    throw guaio({PERMISSION_DENIED:'permesso', UNAUTHENTICATED:'permesso', ALREADY_EXISTS:'prima', FAILED_PRECONDITION:'prima', NOT_FOUND:'prima', RESOURCE_EXHAUSTED:'pieno', ABORTED:'rete', UNAVAILABLE:'rete', DEADLINE_EXCEEDED:'rete'}[e.status]||'altro', e.status);
  }
  const busta=i=>`${DOVE}/firme/${i}`, risposta=i=>`${DOVE}/firme/${i}/risposta/firma`;
  const crea=(name,fields)=>({update:{name,fields}, updateTransforms:[{fieldPath:'il', setToServerValue:'REQUEST_TIME'}], currentDocument:{exists:false}});
  async function leggiTutti(documents, mask){
    const m=new Map(); let ora=Date.now();
    for(const x of await chiama('batchGet', Object.assign({documents}, mask?{mask:{fieldPaths:mask}}:{}))){
      if(x.readTime) ora=Date.parse(x.readTime);
      if(x.found) m.set(x.found.name, x.found.fields||{});
    }
    return {m, ora};
  }
  const quando=v=>v && v.timestampValue ? Date.parse(v.timestampValue) : 0;

  /* ── l'impresa ── */
  // Mette online il preventivo cifrato. Fallisce con 'prima' se a quell'indirizzo c'è già qualcosa.
  async function metti(s, uid, testo, scade, token){
    const f=Object.assign({uid:{stringValue:uid}, scade:{timestampValue:new Date(scade).toISOString()}}, await chiudi(s, testo, 'preventivo'));
    await chiama('commit', {writes:[crea(busta(await id(s)), f)]}, token);
  }
  // Toglie preventivo e firma. seNonFirmato: tutto o niente, e niente se il cliente ha appena firmato (errore 'prima').
  const togli=(i, token, seNonFirmato)=>chiama('commit', {writes:[Object.assign({delete:risposta(i)}, seNonFirmato?{currentDocument:{exists:false}}:{}), {delete:busta(i)}]}, token);
  const togliFirma=(i, token)=>chiama('commit', {writes:[{delete:risposta(i)}]}, token);
  const ceAncora=async i=>(await leggiTutti([busta(i)], ['uid'])).m.size>0;
  // Le firme arrivate: per ogni segreto {dati, il}, oppure null se non ha ancora firmato.
  async function risposte(segreti){
    const nomi=await Promise.all(segreti.map(async s=>risposta(await id(s)))), {m}=await leggiTutti(nomi), o=new Map();
    for(let k=0;k<segreti.length;k++){
      const f=m.get(nomi[k]); let d=null;
      if(f) try{ d={dati:JSON.parse(await apri(segreti[k], f, 'firma')), il:quando(f.il)}; }catch(e){ d={dati:null, il:0}; }
      o.set(segreti[k], d);
    }
    return o;
  }

  /* ── il cliente ── */
  async function leggi(s){
    const i=await id(s), {m,ora}=await leggiTutti([busta(i), risposta(i)]), b=m.get(busta(i)), r=m.get(risposta(i));
    if(!b) return null;
    const testo=await apri(s, b, 'preventivo');
    return {testo, imp:await impronta(testo), su:b.iv, scade:quando(b.scade), scaduto:quando(b.scade)<=ora,
      firma: r ? Object.assign(JSON.parse(await apri(s, r, 'firma')), {il:quando(r.il)}) : null};
  }
  // su = la busta che ha davanti: se nel frattempo è cambiata, la firma non passa.
  async function firma(s, su, dati){
    await chiama('commit', {writes:[crea(risposta(await id(s)), Object.assign({su}, await chiudi(s, JSON.stringify(dati), 'firma')))]}, null, true);
  }
  // Il numero per WhatsApp: solo cellulari italiani o numeri col prefisso, altrimenti niente.
  function cellulare(tel){
    let n=String(tel||'').replace(/[^+\d]/g,'').replace(/^00/,'+'); if(/^3\d{8,9}$/.test(n)) n='+39'+n;
    return /^\+\d{9,15}$/.test(n) && !/^\+390/.test(n) ? n.slice(1) : '';
  }
  return {nuovo, buono, id, impronta, metti, togli, togliFirma, ceAncora, risposte, leggi, firma, cellulare, guaio};
})();
