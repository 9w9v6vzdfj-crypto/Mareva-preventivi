// ══════════════════════════════════════════════════════════
//  AUTENTICAZIONE — Firebase (login email/password + Google)
//  NB: per ora i dati restano in locale; questo è solo il "cancello"
//  di accesso. Il collegamento dei dati al cloud è il passo successivo.
//  Se Firebase non è disponibile (offline / CDN irraggiungibile), l'app
//  funziona comunque in locale, esattamente come prima.
// ══════════════════════════════════════════════════════════
// (firebaseConfig sta in link.js: lo usa anche la pagina del cliente)
let currentUser = null;
let _justCreated = false;

function _authEl(id){ return document.getElementById(id); }
function _authBusy(on){
  const b=_authEl('authBusy'); if(b) b.style.display = on ? 'block' : 'none';
  ['btnAccedi','btnCrea','btnGoogle','btnVerOk','btnVerResend'].forEach(i=>{ const el=_authEl(i); if(el) el.disabled = on; });
}
function _authMsg(t, ok){
  const e=_authEl('authError'); if(!e) return;
  e.textContent = t || '';
  e.style.color = ok ? 'var(--green)' : '';
}
function mostraGate(){ const g=_authEl('authGate'); if(g) g.style.display='flex'; }
function mostraApp(){ const g=_authEl('authGate'); if(g) g.style.display='none'; }
// Cancello in modalità "conferma email": account creato ma link non cliccato.
function mostraVerifica(email){
  mostraGate();
  const f=_authEl('authForm');     if(f) f.style.display='none';
  const v=_authEl('authVerifica'); if(v) v.style.display='block';
  const t=_authEl('verificaEmail');if(t) t.textContent=email||'';
  _authBusy(false);
}
function mostraFormAccesso(){
  const f=_authEl('authForm');     if(f) f.style.display='';
  const v=_authEl('authVerifica'); if(v) v.style.display='none';
}
// L'utente ha cliccato il link? Ricontrolla lo stato sul server.
function verificaControlla(){
  if(typeof firebase==='undefined' || !firebase.auth) return;
  const u=firebase.auth().currentUser; if(!u) return;
  _authMsg(''); _authBusy(true);
  u.reload().then(function(){
    _authBusy(false);
    const u2=firebase.auth().currentUser;
    if(u2 && u2.emailVerified){ location.reload(); }
    else _authMsg('Email non ancora confermata: apri il link che ti abbiamo inviato (guarda anche nello spam).');
  }).catch(function(){ _authBusy(false); _authMsg('Controllo non riuscito: verifica la connessione e riprova.'); });
}
function verificaReinvia(){
  if(typeof firebase==='undefined' || !firebase.auth) return;
  const u=firebase.auth().currentUser; if(!u) return;
  _authMsg(''); _authBusy(true);
  u.sendEmailVerification().then(function(){
    _authBusy(false);
    _authMsg('📧 Email inviata di nuovo a '+(u.email||'')+'.', true);
  }).catch(function(e){
    _authBusy(false);
    _authMsg(e && e.code==='auth/too-many-requests' ? 'Hai richiesto troppe email: aspetta qualche minuto e riprova.' : 'Invio non riuscito, riprova tra poco.');
  });
}

function _authErrore(err){
  _authBusy(false);
  const code = (err && err.code) ? err.code : '';
  const map = {
    'auth/email-already-in-use':'Questa email ha già un account. Prova ad accedere.',
    'auth/invalid-email':'Email non valida.',
    'auth/missing-password':'Inserisci la password.',
    'auth/weak-password':'Password troppo debole (minimo 6 caratteri).',
    'auth/wrong-password':'Email o password errati.',
    'auth/invalid-credential':'Email o password errati.',
    'auth/user-not-found':'Nessun account con questa email. Creane uno.',
    'auth/too-many-requests':'Troppi tentativi. Riprova tra poco.',
    'auth/popup-closed-by-user':'Accesso annullato.',
    'auth/popup-blocked':'Il browser ha bloccato la finestra di Google. Riprova.',
    'auth/network-request-failed':'Nessuna connessione. Controlla la rete.',
    'auth/operation-not-allowed':'Metodo di accesso non abilitato nel progetto Firebase.',
    'auth/unauthorized-domain':'Dominio del sito non autorizzato. In Firebase Console: Authentication → Settings → Authorized domains → aggiungi il dominio di questa pagina.',
    'auth/missing-email':'Inserisci la tua email.',
    'auth/user-disabled':'Questo account è stato disabilitato.'
  };
  _authMsg(map[code] || ('Errore: ' + ((err && err.message) ? err.message : code)));
}

function creaAccount(){
  if(typeof firebase==='undefined' || !firebase.auth) return;
  const email=(_authEl('authEmail').value||'').trim();
  const pw=_authEl('authPw').value||'';
  if(!email){ _authMsg('Inserisci la tua email.'); return; }
  if(pw.length<6){ _authMsg('La password deve avere almeno 6 caratteri.'); return; }
  _authMsg(''); _authBusy(true);
  firebase.auth().createUserWithEmailAndPassword(email, pw)
    .then(function(cred){
      _justCreated = true;
      // Verifica email obbligatoria: senza il link confermato l'app non si apre
      // (evita email inventate e account usa-e-getta per aggirare il piano gratuito)
      try{ if(cred && cred.user) cred.user.sendEmailVerification(); }catch(e){}
    })
    .catch(_authErrore);
}
function accedi(){
  if(typeof firebase==='undefined' || !firebase.auth) return;
  const email=(_authEl('authEmail').value||'').trim();
  const pw=_authEl('authPw').value||'';
  if(!email || !pw){ _authMsg('Inserisci email e password.'); return; }
  _authMsg(''); _authBusy(true);
  firebase.auth().signInWithEmailAndPassword(email, pw).catch(_authErrore);
}
function recuperaPassword(){
  if(typeof firebase==='undefined' || !firebase.auth) return;
  const email=(_authEl('authEmail').value||'').trim();
  if(!email){ _authMsg('Scrivi la tua email nel campo qui sopra, poi tocca di nuovo "Password dimenticata?".'); return; }
  _authMsg(''); _authBusy(true);
  firebase.auth().sendPasswordResetEmail(email)
    .then(function(){ _authBusy(false); _authMsg('📧 Email inviata a '+email+': apri il link per reimpostare la password.', true); })
    .catch(_authErrore);
}
function accediGoogle(){
  if(typeof firebase==='undefined' || !firebase.auth) return;
  _authMsg(''); _authBusy(true);
  const prov=new firebase.auth.GoogleAuthProvider();
  firebase.auth().signInWithPopup(prov).catch(_authErrore);
}
function esci(){
  if(typeof firebase==='undefined' || !firebase.auth || !firebase.auth().currentUser){ wzToast('Non sei collegato a nessun account'); return; }
  // I dati per ora sono solo locali: usciamo dall'account ma i documenti
  // restano sul dispositivo. Meglio dirlo chiaramente che farlo in silenzio.
  if(!confirm('Uscire dall\'account?\nI documenti restano salvati su questo dispositivo e saranno visibili a chiunque lo usi.')) return;
  firebase.auth().signOut();
}
// ══════════════════════════════════════════════════════════
//  ISOLAMENTO DATI PER ACCOUNT (stesso dispositivo)
//  I dati locali appartengono a UN account (mv_uid). Se accede un account
//  diverso, i dati del precedente vengono messi da parte sul dispositivo
//  (mv_saved_<uid>, NIENTE viene perso) e ripristinati al suo ritorno;
//  il nuovo account parte pulito e carica il SUO cloud. Senza questo, un
//  nuovo account "ereditava" i preventivi locali dell'account precedente
//  e la sync li copiava pure sul suo cloud.
// ══════════════════════════════════════════════════════════
function preparaDatiPerUtente(uid){
  if(typeof localStorage==='undefined' || !uid) return;
  const attuale = localStorage.getItem('mv_uid') || '';
  if(attuale === uid) return;
  const KEYS_DATI = ['mv_prev','mv_impresa','mv_listino','mv_del','mv_mod','mv_stat','mv_abbo','mv_linkvia'];
  if(attuale){
    // metti da parte i dati dell'account precedente (restano sul dispositivo)
    const stash={};
    KEYS_DATI.forEach(k=>{ const v=localStorage.getItem(k); if(v!=null) stash[k]=v; });
    try{ localStorage.setItem('mv_saved_'+attuale, JSON.stringify(stash)); }catch(e){}
    KEYS_DATI.forEach(k=>{ try{ localStorage.removeItem(k); }catch(e){} });
  }
  // (se attuale era vuoto: primo login su questo dispositivo → i dati locali
  //  creati senza account vengono adottati da questo account, come sempre)

  // ripristina eventuali dati messi da parte per QUESTO account
  const salvatiRaw = localStorage.getItem('mv_saved_'+uid);
  if(salvatiRaw){
    try{
      const salvati=JSON.parse(salvatiRaw);
      Object.keys(salvati).forEach(k=>{ try{ localStorage.setItem(k, salvati[k]); }catch(e){} });
    }catch(e){}
    try{ localStorage.removeItem('mv_saved_'+uid); }catch(e){}
  }
  try{ localStorage.setItem('mv_uid', uid); }catch(e){}

  // ricarica lo stato in memoria dai dati (eventualmente nuovi) e azzera i
  // form: potevano contenere bozze dell'altro account
  preventivi   = Store.loadPreventivi();
  impresa      = Store.loadImpresa();
  wzNuovo();
  aggStats();
  caricaImpresa();
  Abbo.aggiornaCard();
  const pl=document.getElementById('page-lista');
  if(pl && pl.classList.contains('active')) renderLista();
}

(function initAuth(){
  if(typeof firebase==='undefined' || !firebase.auth){
    mostraApp(); // Firebase non disponibile → app in modalità locale (come prima)
    avviaGuidaPrimoUso();
    return;
  }
  try{ firebase.initializeApp(firebaseConfig); }catch(e){}
  firebase.auth().onAuthStateChanged(function(user){
    currentUser = user;
    _authBusy(false);
    // Account email/password non ancora verificato → schermata di conferma,
    // niente app e niente sincronizzazione finché il link non è cliccato.
    if(user && !user.emailVerified &&
       (user.providerData||[]).some(function(p){ return p && p.providerId==='password'; })){
      mostraVerifica(user.email);
      return;
    }
    if(user){
      const ae=_authEl('accountEmail');
      if(ae) ae.textContent = user.email || ((user.providerData[0]||{}).email) || 'account Google';
      mostraApp();
      if(_justCreated){
        _justCreated = false;
        setTimeout(function(){ alert('✅ Account creato con successo!\nBenvenuto in Facile Preventivo.'); }, 300);
      }
      // Isolamento per account: se e' entrato un account diverso, i dati
      // locali del precedente vengono messi da parte PRIMA di sincronizzare.
      preparaDatiPerUtente(user.uid);
      // Fase 3: dati dell'account sul cloud (se le regole Firestore sono pubblicate)
      Sync.avvia();
      avviaGuidaPrimoUso();
    }else{
      Sync.spegni();
      mostraFormAccesso();
      mostraGate();
    }
  });
})();

/* ── Icone: i disegni stanno una volta sola in cima a index.html ── */
const ico=(n,c)=>`<svg class="ico${c?' '+c:''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const soldi=n=>(Number(n)||0).toLocaleString('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:'always'})+' €';

// ══════════════════════════════════════════════════════════
//  NAVIGAZIONE
//  Tre pagine con la barra in basso; il preventivo aperto occupa tutto lo schermo.
// ══════════════════════════════════════════════════════════
const PAGE_TITLES={lista:'Preventivi', prezzi:'I miei prezzi', impostazioni:'La tua impresa'};
function goPage(name) {
  if(name==='nuovo' && !(typeof wzStep!=='undefined' && wzStep)) name='lista';     // nessun preventivo aperto
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.getElementById('page-'+name).classList.add('active');
  document.querySelectorAll('.tab-item').forEach(b=>b.classList.remove('active'));
  document.getElementById('tab-'+name)?.classList.add('active');
  document.body.classList.toggle('in-q', name==='nuovo');
  if(PAGE_TITLES[name]) document.getElementById('pageTitle').textContent=PAGE_TITLES[name];
  document.getElementById('btnCerca').hidden= name!=='lista';
  if(name!=='nuovo'){ wzChiudiScheda(true); const t=document.getElementById('wzToast'); if(t) t.style.display='none'; }
  if(name==='lista') renderLista();
  if(name==='nuovo') wzMostra();
  if(name==='prezzi') renderPrezzi();
  if(name==='impostazioni') caricaImpresa();
  tema();
  window.scrollTo(0,0);
}
// I due riquadri della prima pagina: con la pianta, o con l'elenco delle stanze.
function nuovoPreventivo(via){
  if(!Abbo.puoCreare()){ Abbo.paywall(); return; }
  wzSalvaOra(); wzNuovo(); wzInizia(via);
}
function apriPrev(id){
  const p=preventivi.find(x=>String(x.id)===String(id));
  if(p && p.v===2 && p.firma && typeof Firma!=='undefined'){ Firma.fatto(p); return; }   // firmato: si guarda, non si cambia per sbaglio
  if(p && Invio.fuori(p)){ Invio.mostra(p.id); return; }                                   // il cliente ce l'ha in mano: prima si ferma il link
  if(wzApri(id)) goPage('nuovo');
}
/* La fascia in alto del telefono prende il colore della schermata aperta. */
let temaOra='';
function tema(){
  const m=document.getElementById('metaTema'); if(!m || !m.setAttribute) return;
  const vis=id=>{ const e=document.getElementById(id); return !!e && e.hidden===false; };
  const blu=document.body.classList.contains('sole') ? '#FFFFFF' : '#12469B';
  const c= vis('firmaOv') ? (document.getElementById('firmaOv').dataset.tema||'#FFFFFF')
    : vis('piantaOv') ? (vis('quotaModal') ? '#15181D' : (vis('v3d') ? '#EAF0F8' : blu))
    : document.body.classList.contains('in-q') ? blu : '#F2F3F7';
  if(c===temaOra) return;
  temaOra=c; m.setAttribute('content', c); rileggiFascia(c);
}
/* L'iPhone dall'aggiornamento 26 non guarda più theme-color: copia lo sfondo dell'elemento fisso che sta in cima alla
   pagina, e lo rilegge solo quando ne compare o ne sparisce uno. Se a cambiare colore è quello che c'è già (il foglio
   che diventa scuro per misurare) la fascia resterebbe com'era: una striscia messa e subito tolta gliela fa rileggere. */
function rileggiFascia(c){
  if(typeof CSS==='undefined' || !CSS.supports || !CSS.supports('-webkit-touch-callout','none')) return;      // solo iPhone e iPad
  const s=document.createElement('div'); s.setAttribute('aria-hidden','true');
  s.style.cssText=`position:fixed;left:0;right:0;top:0;height:16px;z-index:2000;background:${c}`;
  document.body.appendChild(s); requestAnimationFrame(()=>requestAnimationFrame(()=>s.remove()));
}
/* Modo sole: fondo bianco e linee blu, per leggere bene all'aperto. Resta scelto su questo telefono. */
function modoSole(on, muto){
  document.body.classList.toggle('sole', !!on);
  document.querySelectorAll('[data-sole]').forEach(b=>b.setAttribute('aria-pressed', String(!!on)));
  if(muto) return;
  try{ localStorage.setItem('mv_sole', on?'1':''); }catch(e){}
  tema();
  if(typeof Pianta!=='undefined' && Pianta.ridisegna) Pianta.ridisegna();
}
document.addEventListener('click', e=>{
  const b=e.target && e.target.closest ? e.target.closest('[data-sole]') : null;
  if(b) modoSole(!document.body.classList.contains('sole'));
});
function pdfById(id){
  const p=preventivi.find(x=>String(x.id)===String(id)); if(!p) return;
  if(p.v!==2){ alert('Questo preventivo è della vecchia versione dell\'app: non si può più stampare.'); return; }
  if(!confermaControlli(p)) return;
  apriPdfModal(buildPdfPrev(p), numDoc(p.numero), p.id);
}

// ── Utility ──
// ══════════════════════════════════════════════════════════
//  STORE — unico punto di accesso ai dati (il "cassetto dei dati")
//  Oggi i dati stanno nella memoria del telefono (localStorage).
//  Domani, per account + database online, basterà cambiare QUI dentro:
//  il resto dell'app non sa né dove né come i dati sono salvati.
// ══════════════════════════════════════════════════════════
const Store = {
  KEYS: { prev:'mv_prev', impresa:'mv_impresa', listino:'mv_listino', del:'mv_del', mod:'mv_mod', guida:'mv_guida' },

  // -- uso interno: leggi un valore JSON in modo sicuro (se corrotto, usa il fallback) --
  _read(key, fallback){
    if(typeof localStorage==='undefined') return fallback;
    const raw=localStorage.getItem(key);
    if(raw==null) return fallback;
    try{ const v=JSON.parse(raw); return v==null ? fallback : v; }
    catch(e){ console.warn('Dato non valido in memoria per', key); return fallback; }
  },
  // -- uso interno: leggi una stringa semplice non-JSON --
  _readRaw(key, fallback){
    if(typeof localStorage==='undefined') return fallback;
    const v=localStorage.getItem(key);
    return v==null ? fallback : v;
  },
  // -- uso interno: scrivi un valore (avvisa se la memoria è piena) --
  // Ogni scrittura aggiorna il "timestamp di modifica locale" (per il
  // confronto col cloud) e mette in coda una sincronizzazione.
  _write(key, value){
    try{ localStorage.setItem(key, typeof value==='string' ? value : JSON.stringify(value)); }
    catch(e){
      alert('⚠️ Memoria piena: impossibile salvare.\nElimina qualche vecchio documento dall\'Archivio, poi riprova.');
      return false;
    }
    if(key!==this.KEYS.mod){
      try{ localStorage.setItem(this.KEYS.mod, String(Date.now())); }catch(e){}
      Sync.schedule();
    }
    return true;
  },

  // -- metodi per ciascun tipo di dato: questi li usa il resto dell'app --
  loadPreventivi(){ return this._read(this.KEYS.prev, []); },
  savePreventivi(arr){ return this._write(this.KEYS.prev, arr); },

  loadImpresa(){ return this._read(this.KEYS.impresa, {}); },
  saveImpresa(obj){ return this._write(this.KEYS.impresa, obj); },

  // Listino: gli ultimi prezzi usati per i lavori più comuni (proposti nei nuovi preventivi)
  loadListino(){ const l=this._read(this.KEYS.listino, {}); return (l && typeof l==='object' && !Array.isArray(l)) ? l : {}; },
  saveListino(obj){ return this._write(this.KEYS.listino, obj); },

  // Tombstone delle eliminazioni: senza, la sincronizzazione "risusciterebbe"
  // dal cloud i documenti cancellati su questo dispositivo.
  loadDel(){ const d=this._read(this.KEYS.del, {}); return {prev:(d&&d.prev)||[]}; },
  saveDel(d){ return this._write(this.KEYS.del, d); },
  segnaEliminato(tipo, id){
    const d=this.loadDel();
    d[tipo]=[...(d[tipo]||[]), {id:String(id), ts:Date.now()}].slice(-300);
    this.saveDel(d);
  },

  getMod(){ return parseInt(this._readRaw(this.KEYS.mod,'0'),10)||0; },

  // Guide (tour benvenuto + mini-tour per pagina): viste una volta sola
  // per dispositivo, ciascuna col proprio flag.
  getGuidaVista(chiave){ return this._readRaw(chiave||this.KEYS.guida,'')==='1'; },
  setGuidaVista(chiave){ return this._write(chiave||this.KEYS.guida,'1'); }
};

// ══════════════════════════════════════════════════════════
//  SYNC — dati dell'account sul cloud (Firestore)
//  Locale-first: l'app lavora SEMPRE sul localStorage; il cloud è uno
//  specchio per-utente (users/{uid}/app/dati). Se Firestore non è
//  raggiungibile o le regole non sono ancora pubblicate, tutto continua
//  a funzionare in locale e lo stato è visibile nel menu account.
//  Le regole da pubblicare sono nel file firestore.rules (vedi DA-FARE.md).
// ══════════════════════════════════════════════════════════

// Unione di due elenchi di documenti per id: vince chi ha `mod` più alto
// (a parità vince il locale: è il dispositivo in mano all'utente).
function mergeById(locale, remoto){
  const m=new Map();
  (remoto||[]).forEach(x=>{ if(x && x.id!=null) m.set(String(x.id), x); });
  (locale||[]).forEach(x=>{
    if(!x || x.id==null) return;
    const y=m.get(String(x.id));
    if(!y || (x.mod||0)>=(y.mod||0)) m.set(String(x.id), x);
  });
  return [...m.values()];
}
// Applica i tombstone: un documento eliminato resta eliminato, a meno che
// sia stato modificato DOPO l'eliminazione (mod più recente del tombstone).
function applicaTombstone(arr, dels){
  const m=new Map((dels||[]).map(t=>[String(t.id), t.ts||0]));
  return (arr||[]).filter(x=>{
    const ts=m.get(String(x.id));
    return !(ts!==undefined && ts>=(x.mod||0));
  });
}
// Unione dei tombstone (per id, ts più alto).
function mergeDel(a, b){
  const m=new Map();
  [...(a||[]),...(b||[])].forEach(t=>{
    if(!t || t.id==null) return;
    const y=m.get(String(t.id));
    if(!y || (t.ts||0)>(y.ts||0)) m.set(String(t.id), t);
  });
  return [...m.values()].slice(-300);
}

const Sync = {
  attivo:false, _timer:null, ultimo:null,

  _db(){
    try{ return (typeof firebase!=='undefined' && firebase.firestore) ? firebase.firestore() : null; }
    catch(e){ return null; }
  },
  _ref(){
    const db=this._db();
    if(!db || !currentUser) return null;
    return db.collection('users').doc(currentUser.uid).collection('app').doc('dati');
  },

  _setStato(s){
    const el=document.getElementById('syncStato');
    if(!el) return;
    const testi={
      ok: 'Sincronizzato'+(this.ultimo?(' alle '+this.ultimo.toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'})):''),
      lavoro: 'Sincronizzo…',
      regole: 'Cloud non attivo: pubblica le regole Firestore (vedi DA-FARE.md)',
      errore: 'Non sono riuscito a sincronizzare: riprovo al prossimo salvataggio',
      pieno: 'Dati troppo grandi per il cloud: salva una copia in un file',
      off: 'Solo su questo dispositivo'
    };
    el.textContent = testi[s] || testi.off;
  },

  // Avvio dopo il login: scarica il cloud, unisce, risale l'unione.
  avvia(){
    const ref=this._ref();
    if(!ref){ this.attivo=false; this._setStato('off'); return; }
    this._setStato('lavoro');
    const self=this;
    ref.get().then(function(snap){
      if(snap.exists){
        const dati=snap.data()||{};
        let remoto={};
        try{ remoto=JSON.parse(dati.json||'{}'); }catch(e){ remoto={}; }
        self._unisci(remoto, dati.aggiornato||0);
      }
      self.attivo=true;
      Abbo.refresh(); // stato abbonamento (se il gating è attivo)
      return self._push();
    }).catch(function(e){
      self.attivo=false;
      self._setStato(e && e.code==='permission-denied' ? 'regole' : 'errore');
    });
  },
  spegni(){
    this.attivo=false;
    clearTimeout(this._timer);
    this._setStato('off');
  },

  // Fusione cloud+locale: documenti uniti per id (nessuna perdita),
  // impostazioni con "vince il più recente" tra dispositivo e cloud.
  _unisci(remoto, aggiornatoCloud){
    const del={ prev: mergeDel(Store.loadDel().prev, (remoto.del||{}).prev) };
    preventivi = applicaTombstone(mergeById(preventivi, remoto.prev), del.prev);
    const cloudPiuRecente = (aggiornatoCloud||0) > Store.getMod();
    if(cloudPiuRecente){
      if(remoto.impresa && typeof remoto.impresa==='object') impresa=remoto.impresa;
      if(remoto.listino && typeof remoto.listino==='object') Store.saveListino(remoto.listino);
    }
    // contatore preventivi creati (per il piano gratuito): vale il massimo,
    // così cancellare documenti o cambiare dispositivo non azzera il conteggio
    if(remoto.stat && typeof remoto.stat==='object'){
      const st=Store._read('mv_stat',{prevCreati:0});
      st.prevCreati=Math.max(st.prevCreati||0, remoto.stat.prevCreati||0);
      Store._write('mv_stat', st);
    }
    Store.savePreventivi(preventivi);
    Store.saveImpresa(impresa);
    Store.saveDel(del);
    // aggiorna la UI con i dati fusi
    caricaImpresa();
    aggStats();
    const pl=document.getElementById('page-lista');
    if(pl && pl.classList.contains('active')) renderLista();
  },

  _push(){
    const ref=this._ref();
    if(!ref || !this.attivo) return Promise.resolve();
    const json=JSON.stringify({
      prev:preventivi, impresa, listino:Store.loadListino(),
      del:Store.loadDel(), stat:Store._read('mv_stat',{prevCreati:0})
    });
    if(json.length>900000){ this._setStato('pieno'); return Promise.resolve(); }
    const self=this;
    return ref.set({v:1, aggiornato:Date.now(), json}).then(function(){
      self.ultimo=new Date();
      self._setStato('ok');
    });
  },

  // Chiamata a ogni scrittura dello Store: spinge sul cloud con calma (3s),
  // così una raffica di modifiche diventa un solo salvataggio.
  schedule(){
    if(!this.attivo) return;
    clearTimeout(this._timer);
    const self=this;
    this._timer=setTimeout(function(){
      self._push().catch(function(e){
        self._setStato(e && e.code==='permission-denied' ? 'regole' : 'errore');
      });
    }, 3000);
  },

  // Bottone "Sincronizza ora" nella pagina Impresa: se la sync non è mai
  // partita (es. regole appena pubblicate) riprova da capo.
  ora(){
    if(!this._db() || !currentUser){ wzToast('Per sincronizzare devi essere collegato al tuo account'); return; }
    if(!this.attivo){ this.avvia(); return; }
    const self=this;
    Abbo.refresh();
    this._setStato('lavoro');
    this._push().catch(function(e){
      self._setStato(e && e.code==='permission-denied' ? 'regole' : 'errore');
    });
  }
};
// Escape HTML per evitare XSS quando si interpolano dati utente nei template.
function esc(s){
  return String(s==null?'':s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
// Escape per valori utente dentro una stringa JS a apici singoli in un
// attributo onclick/onchange: prima escape JS (\ e '), poi escape HTML
// dell'attributo. L'HTML dell'attributo viene decodificato prima di eseguire
// il JS, quindi l'ordine e' importante.
function escJs(s){
  return esc(String(s==null?'':s).replace(/\\/g,'\\\\').replace(/'/g,"\\'"));
}

// ══════════════════════════════════════════════════════════
//  STATO
// ══════════════════════════════════════════════════════════
let preventivi = Store.loadPreventivi();
let impresa = Store.loadImpresa();

function salvaImpresa(){
  impresa={
    nome: document.getElementById('impNome').value,
    piva: document.getElementById('impPiva').value,
    tel: document.getElementById('impTel').value,
    email: document.getElementById('impEmail').value,
    indirizzo: document.getElementById('impIndirizzo').value,
    sito: document.getElementById('impSito').value,
  };
  Store.saveImpresa(impresa);
  aggiornaPreviewImpresa();
  const msg=document.getElementById('impSavedMsg');
  msg.textContent='Salvato';
  setTimeout(()=>msg.textContent='',2000);
}

function caricaImpresa(){
  document.getElementById('impNome').value=impresa.nome||'';
  document.getElementById('impPiva').value=impresa.piva||'';
  document.getElementById('impTel').value=impresa.tel||'';
  document.getElementById('impEmail').value=impresa.email||'';
  document.getElementById('impIndirizzo').value=impresa.indirizzo||'';
  document.getElementById('impSito').value=impresa.sito||'';
  aggiornaPreviewImpresa();
}

function aggiornaPreviewImpresa(){
  const el=document.getElementById('impPreview');
  if(!el) return;
  const i=impresa, righe=[i.piva?'P.IVA '+i.piva:'', i.indirizzo, [i.tel,i.email,i.sito].filter(Boolean).join(', ')].filter(Boolean);
  el.innerHTML= i.nome ? `<b>${esc(i.nome)}</b>${righe.map(r=>`<span>${esc(r)}</span>`).join('')}`
    : '<b>Preventivo lavori</b><span>Scrivi qui sotto il nome dell’impresa: esce in cima a ogni PDF.</span>';
}

function intestazionePDF(){
  if(impresa.nome){
    return `
      <div>
        <div style="font-size:20px;font-weight:800;color:#111827">${esc(impresa.nome)}</div>
        ${impresa.piva?`<div style="font-size:11px;color:#6B7280">P.IVA ${esc(impresa.piva)}</div>`:''}
        ${impresa.indirizzo?`<div style="font-size:11px;color:#6B7280">${esc(impresa.indirizzo)}</div>`:''}
        <div style="font-size:11px;color:#6B7280">${[impresa.tel,impresa.email,impresa.sito].filter(Boolean).map(esc).join(' · ')}</div>
      </div>`;
  }
  return `
    <div>
      <div style="font-size:20px;font-weight:800;color:#111827">Preventivo lavori</div>
    </div>`;
}
// Numero progressivo basato sul MASSIMO numero esistente dell'anno corrente,
// non sul conteggio: così cancellare un documento non crea duplicati e la
// numerazione riparte da 001 ogni anno.
function maxNumAnno(arr, lettera, anno){
  let max=0;
  const re=new RegExp(lettera+'\\s*[–-]\\s*'+anno+'\\/(\\d+)');
  (arr||[]).forEach(r=>{
    const m=String(r.numero||'').match(re);
    if(m){ const n=parseInt(m[1],10); if(n>max) max=n; }
  });
  return max;
}
function nextNum(){ const y=new Date().getFullYear(); return `📄 P–${y}/${String(maxNumAnno(preventivi,'P',y)+1).padStart(3,'0')}`; }
function fmt(n){return'€ '+n.toLocaleString('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2})}
// Numero documento "pulito" per il PDF (senza emoji iniziale): es. "P–2026/001"
function numDoc(n){ return String(n||'').replace(/^[^\p{L}\p{N}]+/u,'').trim(); }

// ══════════════════════════════════════════════════════════
//  MODAL PDF — sistema unificato senza window.open()
// ══════════════════════════════════════════════════════════
let _pdfOpen = false;
let _pdfFoto=Promise.resolve();   // le foto dell'allegato, lette da IndexedDB
let _pdfDocId=null;     // preventivo mostrato (per nome del file e stato "inviato")
function apriPdfModal(htmlContenuto, titolo, idDoc){
  _pdfDocId= idDoc==null ? null : idDoc;
  _pdfPronto=null;
  const bi=document.getElementById('btnInvia'); if(bi){ bi.disabled=false; bi.textContent='Invia'; }
  document.getElementById('pdfModalContent').innerHTML = htmlContenuto;
  _pdfFoto= htmlContenuto.includes('data-fotopdf') ? Foto.riempi(document.getElementById('pdfModalContent'), true).catch(()=>{}) : Promise.resolve();
  document.getElementById('pdfModalTitolo').textContent = titolo;
  const m = document.getElementById('pdfModal');
  m.style.display = 'block';
  m.scrollTop = 0;
  document.body.style.overflow = 'hidden';
  if(!_pdfOpen){
    _pdfOpen = true;
    // Aggiunge una voce nella cronologia: così il tasto "Indietro" del telefono
    // (o lo swipe) CHIUDE il documento e torna all'app invece di uscire dalla PWA.
    try{ history.pushState({pdfModal:true}, ''); }catch(e){}
  }
}
function chiudiPdfModal(){
  const m = document.getElementById('pdfModal');
  m.style.display = 'none';
  document.body.style.overflow = '';
  if(_pdfOpen){
    _pdfOpen = false;
    if(history.state && history.state.pdfModal){ try{ history.back(); }catch(e){} }
  }
}
// Tasto Indietro / swipe del telefono → chiude il documento restando nell'app
window.addEventListener('popstate', function(){
  if(_pdfOpen){
    _pdfOpen = false;
    const m = document.getElementById('pdfModal');
    if(m) m.style.display = 'none';
    document.body.style.overflow = '';
  }
});
// Tasto ESC (utile da desktop)
document.addEventListener('keydown', function(e){
  if(e.key === 'Escape'){
    if(_pdfOpen) chiudiPdfModal();
  }
});
// ── INVIA: un PDF vero (html2pdf, caricato solo quando serve) condiviso con
// WhatsApp / email dal menu del telefono. In due tempi: prima si prepara il
// file, poi si condivide (su iPhone la condivisione deve partire da un tocco).
let _pdfPronto=null;
function caricaScript(src){
  return new Promise((ok,ko)=>{
    if([...document.scripts].some(s=>s.src===src)) return ok();
    const s=document.createElement('script'); s.src=src; s.onload=ok; s.onerror=ko; document.head.appendChild(s);
  });
}
function _nomeFilePdf(){
  const t=(document.getElementById('pdfModalTitolo').textContent||'Preventivo').trim();
  const p=preventivi.find(x=>String(x.id)===String(_pdfDocId)), cli=(p && p.cliente && p.cliente.nome) ? ' '+p.cliente.nome : '';
  return (t+cli).replace(/[\\/:*?"<>|–]+/g,'-').replace(/\s+/g,' ').trim()+'.pdf';
}
function _condividiPdf(){
  const f=_pdfPronto; if(!f) return Promise.resolve();
  if(navigator.canShare && navigator.canShare({files:[f]})){
    return navigator.share({files:[f], title:f.name}).then(()=>chiediInviato(), e=>{ if(e && e.name==='NotAllowedError') throw e; });
  }
  const url=URL.createObjectURL(f), a=document.createElement('a');
  a.href=url; a.download=f.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
  setTimeout(chiediInviato, 600);
  return Promise.resolve();
}
// Dopo la condivisione: la bozza diventa "inviato" solo se lo si conferma.
function chiediInviato(){
  const p=preventivi.find(x=>String(x.id)===String(_pdfDocId));
  if(!p || (p.stato||'bozza')!=='bozza') return;
  if(!confirm('Segno il preventivo come inviato al cliente?')) return;
  cambiaStato(p.id, 'inviato');
  if(doc && String(doc.id)===String(p.id)) wzRender();
  aggStats();
}
function inviaPDF(){
  const btn=document.getElementById('btnInvia');
  const nome=_nomeFilePdf();
  if(_pdfPronto && _pdfPronto.name===nome){
    _condividiPdf().catch(()=>{});
    return;
  }
  if(btn){ btn.disabled=true; btn.textContent='Preparo…'; }
  const fine=t=>{ if(btn){ btn.disabled=false; btn.textContent=t; } };
  caricaScript('https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js').then(()=>_pdfFoto).then(()=>{
    // contenitore fuori schermo; alla libreria si passa il foglio INTERNO, senza
    // posizionamento (altrimenti "fotografa" la zona fuori schermo: pagina bianca)
    const box=document.createElement('div');
    box.style.cssText='position:fixed;left:-10000px;top:0;width:720px;overflow:hidden';
    const foglio=document.createElement('div');
    foglio.style.cssText='-webkit-text-size-adjust:100%;text-size-adjust:100%;padding:0 6px;background:#fff;color:#111827;font-family:-apple-system,Arial,sans-serif;font-size:12px;line-height:1.45';
    foglio.innerHTML=document.getElementById('pdfModalContent').innerHTML;
    box.appendChild(foglio); document.body.appendChild(box);
    const yPrima=window.scrollY||0; try{ window.scrollTo(0,0); }catch(e){}
    const rimetti=()=>{ try{ window.scrollTo(0,yPrima); }catch(e){} };
    return svgInImmagini(foglio).then(()=>html2pdf().set({
      margin:[12,12,14,12], filename:nome,
      image:{type:'jpeg', quality:0.95},
      // scrollX/scrollY a 0: con la pagina scorsa, la "foto" partiva più in basso
      // (fascia bianca in cima e fondo del preventivo tagliato)
      html2canvas:{scale:2, backgroundColor:'#ffffff', scrollX:0, scrollY:0},
      jsPDF:{unit:'mm', format:'a4', orientation:'portrait'},
      pagebreak:{mode:['css','legacy'], avoid:['tr','.no-break','.firme']}
    }).from(foglio).outputPdf('blob')).then(blob=>{
      box.remove(); rimetti();
      _pdfPronto=new File([blob], nome, {type:'application/pdf'});
      fine('Condividi');
      return _condividiPdf().catch(()=>{ /* serve un altro tocco: il bottone ora dice "Condividi" */ });
    }, e=>{ box.remove(); rimetti(); throw e; });
  }).catch(()=>{
    fine('Invia');
    alert('Per creare il PDF da inviare serve internet.\nIn alternativa: Stampa → Salva come PDF.');
  });
}

// I disegni (pianta, infissi) diventano immagini della misura esatta prima della
// "foto" del foglio: su iPhone html2canvas disegnava gli SVG piccoli e fuori posto.
function svgInImmagini(radice){
  const svgs=[...radice.querySelectorAll('svg')];
  return Promise.all(svgs.map(svg=>new Promise(ok=>{
    const r=svg.getBoundingClientRect(), w=Math.max(1,Math.round(r.width)), h=Math.max(1,Math.round(r.height));
    const clone=svg.cloneNode(true);
    clone.setAttribute('width', w); clone.setAttribute('height', h);
    clone.setAttribute('xmlns','http://www.w3.org/2000/svg'); clone.removeAttribute('style');
    const img=new Image();
    img.onload=()=>{
      try{
        const c=document.createElement('canvas'), k=3;
        c.width=w*k; c.height=h*k;
        const g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,c.width,c.height); g.drawImage(img,0,0,c.width,c.height);
        const out=new Image(); out.src=c.toDataURL('image/png');
        out.style.cssText=`display:block;width:${w}px;height:${h}px;margin:${svg.style.margin||'0'}`;
        out.onload=()=>{ svg.replaceWith(out); ok(); };
        out.onerror=()=>ok();
      }catch(e){ ok(); }
    };
    img.onerror=()=>ok();
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(clone));
  })));
}

// Stampa / salva PDF tramite iframe isolato: il documento dell'app NON viene
// mai sostituito, quindi al termine si torna sempre all'app (niente blocchi su iOS).
async function stampaPDF(){
  await _pdfFoto;
  try{
    const content = document.getElementById('pdfModalContent').innerHTML;
    const titolo  = (document.getElementById('pdfModalTitolo').textContent || 'Documento').replace(/[<>]/g,'');
    const css = '@page{size:A4;margin:14mm}'
      + '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
      + 'html,body{margin:0;background:#fff}'
      + 'body{font-family:-apple-system,Arial,sans-serif;font-size:12px;line-height:1.45;color:#111827}'
      + 'table{width:100%;border-collapse:collapse}'
      + 'thead{display:table-header-group}'
      + 'tr,.no-break,.firme{page-break-inside:avoid}'
      + 'img{max-width:100%;page-break-inside:avoid}';
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden','true');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write('<!doctype html><html lang="it"><head><meta charset="utf-8"><title>'+titolo+'</title><style>'+css+'</style></head><body>'+content+'</body></html>');
    doc.close();
    const cleanup = ()=>{ try{ iframe.remove(); }catch(e){} };
    await Promise.all([...doc.images].map(im=>im.decode ? im.decode().catch(()=>{}) : 0));
    setTimeout(function(){
      try{
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      }catch(e){
        window.print(); // fallback: usa le regole @media print della pagina
      }
      setTimeout(cleanup, 2000);
    }, 350);
  }catch(e){
    window.print();
  }
}
// ══════════════════════════════════════════════════════════
//  DASHBOARD / ARCHIVIO
// ══════════════════════════════════════════════════════════
// Prima pagina: chi è da richiamare, poi gli ultimi preventivi. I vecchi non contano.
let filtroStato='tutti', cercaTesto='';
const STATI={bozza:'Bozza', inviato:'Inviato', accettato:'Accettato', rifiutato:'Rifiutato'};
const conLink=p=>typeof Invio!=='undefined' && Invio.fuori(p);       // il cliente ha il link e non ha ancora firmato
const statoTesto=p=> p.stato==='accettato' && p.firma ? 'Firmato' : conLink(p) && p.stato==='inviato' ? (Invio.scaduto(p)?'Link scaduto':'Da firmare') : (STATI[p.stato]||'Bozza');
const giorniDa=ts=>Math.floor((Date.now()-ts)/864e5);
const daRichiamare=p=>p.stato==='inviato' && p.inviatoIl>0 && giorniDa(p.inviatoIl)>=7;
function aggStats(){
  const pl=document.getElementById('page-lista');
  if(pl && pl.classList.contains('active')) renderLista();
}
function setFiltro(f){ filtroStato=f; renderLista(); }
function cercaLista(apri){
  const box=document.getElementById('cercaBox'), b=document.getElementById('btnCerca'), i=document.getElementById('cercaTesto');
  const on= apri===undefined ? box.hidden : apri;
  box.hidden=!on; document.getElementById('riquadri').hidden=on;
  b.innerHTML=ico(on?'x':'cerca'); b.setAttribute('aria-expanded', String(on)); b.setAttribute('aria-label', on?'Chiudi la ricerca':'Cerca un preventivo');
  cercaTesto=''; i.value=''; filtroStato='tutti';
  renderLista();
  if(on) i.focus();
}
function cercaScritto(v){ cercaTesto=v; renderLista(); }
// "via roma 014" trova anche "P–2026/014": si cercano tutte le parole, in qualunque ordine
function trovaPrev(p, parole){
  const c=p.cliente||{}, t=[c.nome, c.indirizzo, c.tel, numDoc(p.numero), statoTesto(p)].join(' ').toLowerCase().replace(/–/g,'-');
  return parole.every(x=>t.includes(x));
}
function renderLista(){
  const c=document.getElementById('listaContent'); if(!c) return;
  const validi=preventivi.filter(p=>p.v===2).sort((x,y)=>(y.mod||y.id)-(x.mod||x.id)), nVecchi=preventivi.length-validi.length;
  const conta=s=>validi.filter(p=>(p.stato||'bozza')===s).length;
  const FILTRI=[['tutti','Tutti',validi.length],['bozza','Bozze',conta('bozza')],['inviato','Inviati',conta('inviato')],['accettato','Accettati',conta('accettato')],['rifiutato','Rifiutati',conta('rifiutato')]].filter(f=>f[0]==='tutti'||f[2]);
  if(!FILTRI.some(f=>f[0]===filtroStato)) filtroStato='tutti';
  const blocco=a=>`<div class="blocco">${a.map(p=>prevItemHTML(p,false)).join('')}</div>`;
  const parole=cercaTesto.toLowerCase().replace(/–/g,'-').split(/\s+/).filter(Boolean);
  const piede= nVecchi ? `<button type="button" class="btn btn-via btn-full" style="margin-top:14px" onclick="eliminaVecchi()">Elimina ${nVecchi===1?'il preventivo':'i '+nVecchi+' preventivi'} della vecchia versione</button>` : '';
  if(parole.length){
    const t=validi.filter(p=>trovaPrev(p, parole));
    c.innerHTML=`<h2 class="gruppo">${t.length?(t.length===1?'1 trovato':t.length+' trovati'):'Nessun preventivo con queste parole'}</h2>${t.length?blocco(t):''}`;
    return;
  }
  if(!validi.length){
    c.innerHTML=`<div class="empty"><b>Qui trovi i tuoi preventivi</b>Tocca un riquadro qui sopra per fare il primo.</div>${piede}`;
    return;
  }
  const scelti=validi.filter(p=>filtroStato==='tutti' || (p.stato||'bozza')===filtroStato);
  const firmati= filtroStato==='tutti' ? scelti.filter(p=>p.firma && p.firma.via && !p.firma.vista) : [];       // firme arrivate dal link, non ancora guardate
  const richiamo= filtroStato==='tutti' ? scelti.filter(p=>daRichiamare(p) && !firmati.includes(p)) : [], altri=scelti.filter(p=>!richiamo.includes(p) && !firmati.includes(p));
  const valAcc=validi.filter(p=>p.stato==='accettato').reduce((s,p)=>s+(p.totale||0),0);
  c.innerHTML=
    (firmati.length?`<h2 class="gruppo nuovi">${ico('check')}${firmati.length===1?'Ha appena firmato':'Hanno appena firmato'}</h2>${blocco(firmati)}`:'')+
    (richiamo.length?`<h2 class="gruppo">Da richiamare</h2>${blocco(richiamo)}`:'')+
    `<h2 class="gruppo">${filtroStato==='tutti'?'Ultimi':FILTRI.find(f=>f[0]===filtroStato)[1]}</h2>`+
    (validi.length>3 && FILTRI.length>2 ? `<div class="filtri" role="group" aria-label="Mostra">${FILTRI.map(f=>`<button type="button" class="filtro${filtroStato===f[0]?' on':''}" aria-pressed="${filtroStato===f[0]}" onclick="setFiltro('${f[0]}')">${f[1]} <b>${f[2]}</b></button>`).join('')}</div>` : '')+
    (filtroStato==='accettato'&&valAcc?`<p class="filtri-nota">In tutto ${soldi(valAcc)}, IVA compresa</p>`:'')+
    (altri.length ? blocco(altri) : '<p class="filtri-nota">Nessun altro preventivo.</p>')+piede;
}

const nomeCliente=p=>[p.cliente?.nome, p.cliente?.cognome].filter(Boolean).join(' ').trim();
function prevItemHTML(p,compact){
  const id=escJs(p.id), nome=nomeCliente(p), n=(p.locali||[]).length;
  if(p.v!==2) return `<div class="prev-item prev-vecchio"><div class="prev-item-old">
      <span class="prev-item-name">${esc(nome)||'Senza nome'}</span><span class="prev-item-num">Vecchia versione dell'app: non si apre più</span></div>
      ${compact?'':`<button type="button" class="btn btn-via" onclick="elimina('${id}')">Elimina</button>`}</div>`;
  const dove=[p.cliente?.indirizzo||numDoc(p.numero), n?`${n}\u00a0${n===1?'stanza':'stanze'}`:''].filter(Boolean).join(', ');
  const tel=String(p.cliente?.tel||'').replace(/[^+\d]/g,''), stato=STATI[p.stato]?p.stato:'bozza';
  return `<div class="prev-item">
    <button type="button" class="prev-item-apri" onclick="apriPrev('${id}')">
      <span class="prev-item-s"><span class="prev-item-name">${esc(nome)||'Senza nome'}</span><span class="prev-item-num">${esc(dove)}</span>${stato==='inviato'&&p.inviatoIl?`<span class="prev-item-num">${daQuanto(p.inviatoIl)}</span>`:''}</span>
      <span class="prev-item-d"><span class="prev-item-tot">${p.totale>0?soldi(p.totale):'—'}</span><span class="chip-st ${stato}">${statoTesto(p)}</span></span></button>
    ${compact?'':`${daRichiamare(p)&&tel.length>5?`<a class="prev-item-tel" href="tel:${tel}" aria-label="Chiama ${esc(nome||'il cliente')}">${ico('tel')}</a>`:''}<button type="button" class="prev-item-altro" aria-label="Altre azioni: ${esc(nome||'senza nome')}" onclick="azioniPrev('${id}')">${ico('altro')}</button>`}
  </div>`;
}
// I tre puntini di un preventivo: stato, PDF, copia, telefono, elimina.
function azioniPrev(id){
  const p=preventivi.find(x=>String(x.id)===String(id)); if(!p) return;
  const i=escJs(p.id), tel=String(p.cliente?.tel||'').replace(/[^+\d]/g,'');
  const az=(ic,t,cosa,cl)=>`<button type="button" class="az${cl?' '+cl:''}" onclick="azPrev('${cosa}','${i}')">${ico(ic)}<span>${t}</span></button>`;
  wzFoglio(`<div class="wz-sh-head"><h3>${esc(nomeCliente(p))||'Senza nome'}</h3><button type="button" class="q-x" data-sh="close" aria-label="Chiudi">${ico('x')}</button></div>
    <p class="wz-lead">${esc(numDoc(p.numero))}, ${esc(p.data||'')}</p>
    <div class="azioni"><div class="seg-st" role="group" aria-label="Stato">${Object.keys(STATI).map(k=>`<button type="button" class="${(p.stato||'bozza')===k?'on':''}" aria-pressed="${(p.stato||'bozza')===k}" onclick="azPrev('${k}','${i}')">${k==='accettato'&&p.firma?'Firmato':STATI[k]}</button>`).join('')}</div>
    ${Invio.fuori(p)?az('invia',Invio.scaduto(p)?'Prepara un link nuovo':'Manda di nuovo il link','link'):''}${az('foglio','Vedi il PDF','pdf')}${az('copia','Usa come modello','modello')}${tel.length>5?`<a class="az" href="tel:${tel}" style="color:inherit;text-decoration:none">${ico('tel')}<span>Chiama ${esc(p.cliente.tel)}</span></a>`:''}${az('cestino','Elimina','elimina','via')}</div>`);
}
function azPrev(cosa,id){
  if(STATI[cosa]){ cambiaStato(id,cosa); azioniPrev(id); return; }
  wzChiudiScheda(true);
  if(cosa==='pdf') pdfById(id);
  else if(cosa==='link') Invio.mostra(id);
  else if(cosa==='modello') duplicaPrev(id);
  else if(cosa==='elimina') elimina(id);
}

function daQuanto(ts){ const g=giorniDa(ts); return g<1 ? 'Inviato oggi' : (g===1 ? 'Inviato ieri' : `Inviato da ${g} giorni`); }
function cambiaStato(id,stato){
  const p=preventivi.find(p=>String(p.id)===String(id));
  if(!p || (p.stato||'bozza')===stato) return;
  if(p.firma && stato!=='accettato'){
    if(!confirm('Questo preventivo è firmato dal cliente.\nCambiando lo stato la firma si toglie. Continuo?')) return;
    Invio.scorda(p); delete p.firma;
  }
  if(Invio.fuori(p) && (stato==='bozza'||stato==='rifiutato')){
    if(!confirm('Il cliente ha il link per firmare: cambiando lo stato il link si spegne. Continuo?')) return;
    Invio.scorda(p);
  }
  p.stato=stato; p.mod=Date.now(); if(stato==='inviato') p.inviatoIl=Date.now();
  if(doc && String(doc.id)===String(id)){ doc.stato=stato; if(p.inviatoIl) doc.inviatoIl=p.inviatoIl; if(!p.firma) delete doc.firma; if(p.link) doc.link=p.link; else delete doc.link; }
  Store.savePreventivi(preventivi); aggStats();
}

// "Usa come modello": stessi locali, lavori e prezzi, cliente da riscrivere.
// Il nuovo preventivo si salva (e conta per il piano gratuito) quando si scrive il nome.
function duplicaPrev(id){
  if(!Abbo.puoCreare()){ Abbo.paywall(); return; }
  if(wzModello(id)) goPage('nuovo');
}

// Preventivi della versione a mestieri: non si aprono più, si eliminano in blocco.
function eliminaVecchi(){
  const vecchi=preventivi.filter(p=>p.v!==2);
  if(!vecchi.length) return;
  if(!confirm(`Eliminare ${vecchi.length} ${vecchi.length===1?'preventivo':'preventivi'} della vecchia versione?\nNon si possono recuperare.`)) return;
  vecchi.forEach(p=>Store.segnaEliminato('prev', p.id));
  preventivi=preventivi.filter(p=>p.v===2);
  Store.savePreventivi(preventivi);
  renderLista(); aggStats();
}
function elimina(id){
  const p=preventivi.find(p=>String(p.id)===String(id));
  if(!confirm(Invio.fuori(p)?'Eliminare questo preventivo?\nIl cliente ha il link per firmarlo: smette di funzionare.':'Eliminare questo preventivo?'))return;
  Invio.scorda(p);
  preventivi=preventivi.filter(p=>String(p.id)!==String(id));
  Store.savePreventivi(preventivi);
  Store.segnaEliminato('prev', id); // per la sync: eliminato anche sul cloud
  Foto.togliDoc(id);
  // Se era il preventivo aperto, si riparte da uno nuovo: altrimenti
  // l'auto-salvataggio lo farebbe "risorgere" al prossimo tocco.
  if(doc && String(id)===String(doc.id)) wzNuovo();
  renderLista(); aggStats();
}

// ══════════════════════════════════════════════════════════
//  BACKUP DATI (export / import JSON)
// ══════════════════════════════════════════════════════════
function esportaBackup(){
  const backup={
    versione: 3, // v3: preventivi a passi (locali con lavori, impianti, infissi)
    esportato: new Date().toISOString(),
    impresa: impresa,
    listino: Store.loadListino(),
    preventivi: preventivi
  };
  const msg=document.getElementById('backupMsg');
  try{
    const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download=`facile-preventivo-backup-${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    if(msg){ msg.textContent='Copia salvata'; msg.style.color='var(--green)'; setTimeout(()=>{msg.textContent='';},3000); }
  }catch(e){
    if(msg){ msg.textContent='Non ci sono riuscito: '+e.message; msg.style.color='var(--red)'; }
  }
}

function importaBackup(file){
  if(!file) return;
  if(!confirm('I preventivi del file prendono il posto di quelli che hai adesso. Continuo?')) return;
  const reader=new FileReader();
  reader.onload=()=>{
    const msg=document.getElementById('backupMsg');
    try{
      const data=JSON.parse(reader.result);
      if(!data || typeof data!=='object') throw new Error('Formato non valido');
      if(Array.isArray(data.preventivi)){ Invio.mancanti(preventivi, data.preventivi); preventivi=data.preventivi; }
      if(data.impresa && typeof data.impresa==='object') impresa=data.impresa;
      if(data.listino && typeof data.listino==='object') Store.saveListino(data.listino);
      Store.savePreventivi(preventivi);
      Store.saveImpresa(impresa);
      if(msg){ msg.textContent='Preventivi ripresi dal file'; msg.style.color='var(--green)'; setTimeout(()=>{msg.textContent='';},3000); }
      caricaImpresa();
      aggStats();
      if(document.getElementById('page-lista').classList.contains('active')) renderLista();
    }catch(e){
      if(msg){ msg.textContent='Questo file non va bene: '+e.message; msg.style.color='var(--red)'; }
    }
  };
  reader.readAsText(file);
}

// ══════════════════════════════════════════════════════════
//  ABBONAMENTO — Stripe via estensione Firebase "Run Payments with Stripe"
//  Modello: gratis fino a LIMITE_PREV_GRATIS preventivi, poi abbonamento
//  mensile o annuale.
//  Il blocco è SPENTO finché i price ID qui sotto restano vuoti: l'app
//  resta gratuita e identica. Quando l'estensione è installata e i prezzi
//  creati su Stripe, basta compilare STRIPE_PREZZI per attivare tutto.
// ══════════════════════════════════════════════════════════
const STRIPE_PREZZI = {
  mensile: '',  // price_...  (da Stripe → Prodotti → Facile Preventivo)
  annuale: ''   // price_...
};
const LIMITE_PREV_GRATIS = 3;

const Abbo = {
  _softMostrato:false,

  gatingAttivo(){ return !!(STRIPE_PREZZI.mensile || STRIPE_PREZZI.annuale); },
  // Conteggio doppio: per ACCOUNT (mv_stat, sincronizzato col cloud) e per
  // DISPOSITIVO (mv_stat_dev, che sopravvive al cambio account): creare un
  // secondo account sullo stesso telefono non azzera i preventivi gratuiti.
  usati(){
    const acc=(Store._read('mv_stat',{prevCreati:0}).prevCreati)||0;
    const dev=(Store._read('mv_stat_dev',{prevCreati:0}).prevCreati)||0;
    return Math.max(acc, dev);
  },
  rimasti(){ return Math.max(0, LIMITE_PREV_GRATIS - this.usati()); },
  attivo(){
    const s=Store._read('mv_abbo',{attivo:false,fine:0});
    return !!s.attivo && (!s.fine || s.fine > Date.now());
  },
  // Può creare un NUOVO preventivo? (quelli esistenti restano sempre
  // apribili, modificabili ed esportabili: i dati sono dell'utente)
  puoCreare(){
    return !this.gatingAttivo() || this.attivo() || this.usati() < LIMITE_PREV_GRATIS;
  },
  registraCreazione(){
    const st=Store._read('mv_stat',{prevCreati:0});
    st.prevCreati=(st.prevCreati||0)+1;
    Store._write('mv_stat', st);
    const sd=Store._read('mv_stat_dev',{prevCreati:0});
    sd.prevCreati=(sd.prevCreati||0)+1;
    Store._write('mv_stat_dev', sd);
    this.aggiornaCard();
  },

  // Stato abbonamento dal cloud (scritto dall'estensione Stripe).
  refresh(){
    const db=Sync._db();
    if(!db || !currentUser || !this.gatingAttivo()) return;
    const self=this;
    db.collection('customers').doc(currentUser.uid).collection('subscriptions')
      .where('status','in',['trialing','active']).get()
      .then(function(qs){
        let attivo=false, fine=0;
        qs.forEach(function(d){
          attivo=true;
          const p=(d.data()||{}).current_period_end;
          const t=(p && p.seconds) ? p.seconds*1000 : 0;
          if(t>fine) fine=t;
        });
        Store._write('mv_abbo',{attivo,fine});
        self.aggiornaCard();
      })
      .catch(function(){ /* estensione non ancora installata: ignora */ });
  },

  // Checkout Stripe: si crea un doc in checkout_sessions e l'estensione
  // risponde con l'URL della pagina di pagamento.
  checkout(tipo){
    const price=STRIPE_PREZZI[tipo];
    if(!price) return;
    const db=Sync._db();
    if(!db || !currentUser){ alert('Per abbonarti devi prima accedere con la tua email.'); return; }
    const btns=document.getElementById('abboBtns');
    if(btns) btns.style.opacity='.5';
    const ref=db.collection('customers').doc(currentUser.uid).collection('checkout_sessions').doc();
    ref.set({ price, mode:'subscription', allow_promotion_codes:true,
              success_url: location.href, cancel_url: location.href })
      .then(function(){
        ref.onSnapshot(function(snap){
          const d=snap.data()||{};
          if(d.error){ if(btns) btns.style.opacity=''; alert('Errore pagamento: '+d.error.message); }
          if(d.url) location.assign(d.url);
        });
      })
      .catch(function(e){
        if(btns) btns.style.opacity='';
        alert('Impossibile avviare il pagamento: '+(e && e.message ? e.message : e));
      });
  },

  paywall(){
    const m=document.getElementById('abboModal');
    if(!m) return;
    const u=document.getElementById('abboModalUsati');
    if(u) u.textContent=`Hai usato ${Math.min(this.usati(),LIMITE_PREV_GRATIS)} preventivi gratuiti su ${LIMITE_PREV_GRATIS}.`;
    m.style.display='block';
  },
  chiudiPaywall(){
    const m=document.getElementById('abboModal');
    if(m) m.style.display='none';
  },
  // Versione "gentile" per l'auto-salvataggio: mostra il paywall una sola
  // volta per sessione invece di riproporlo a ogni battitura.
  paywallSoft(){
    if(this._softMostrato) return;
    this._softMostrato=true;
    this.paywall();
  },

  // Card "Abbonamento" in Impostazioni: visibile solo a gating attivo.
  aggiornaCard(){
    const card=document.getElementById('abboCard');
    if(!card) return;
    card.style.display=this.gatingAttivo()?'':'none';
    const st=document.getElementById('abboStato');
    if(!st) return;
    if(this.attivo()){
      const s=Store._read('mv_abbo',{fine:0});
      st.textContent='Abbonamento attivo'+(s.fine?(', si rinnova il '+new Date(s.fine).toLocaleDateString('it-IT')):'');
      const b=document.getElementById('abboBtns'); if(b) b.style.display='none';
    } else {
      st.textContent=`Piano gratuito: ${Math.min(this.usati(),LIMITE_PREV_GRATIS)}/${LIMITE_PREV_GRATIS} preventivi usati`+(this.rimasti()?`, ne restano ${this.rimasti()}`:', finiti');
      const b=document.getElementById('abboBtns'); if(b) b.style.display='';
    }
  }
};

// ══════════════════════════════════════════════════════════
//  GUIDA AL PRIMO UTILIZZO
//  Tour a passi: tooltip "a riflettore" sugli elementi veri della UI
//  (spot con box-shadow gigante) + card con mockup illustrati.
//  Parte una volta sola per dispositivo (mv_guida); si rivede da
//  Impresa → Rivedi la guida.
// ══════════════════════════════════════════════════════════
const GUIDA_PASSI=[
  { titolo:'Benvenuto in Facile Preventivo',
    testo:'Disegni la casa, prendi le misure, scegli i lavori e fai firmare. Ti mostro dove si trova tutto.',
    mock:'flusso' },
  { el:'tileDisegna', page:'lista', titolo:'Parti dalla pianta',
    testo:'Tracci i muri col dito e scrivi le misure. I metri quadri li calcola l\'app.' },
  { el:'tileElenco', page:'lista', titolo:'Oppure dalle stanze',
    testo:'Per un lavoro veloce scrivi solo l\'elenco. Il disegno si può aggiungere anche dopo.',
    mock:'preventivo' },
  { el:'tab-lista', page:'lista', titolo:'Tutti i preventivi',
    testo:'Bozze, inviati e firmati restano in questa pagina. Dai tre puntini trovi PDF, stato e copia.',
    mock:'pdf' },
  { el:'tab-prezzi', page:'lista', titolo:'I tuoi prezzi',
    testo:'Li scrivi una volta e li ritrovi in ogni preventivo nuovo.' },
  { el:'tab-impostazioni', page:'lista', titolo:'La tua impresa',
    testo:'Nome, partita IVA e contatti escono in cima ai PDF: compilali prima del primo invio.' }
];

// Disegni illustrativi (SVG inline, colori dell'app).
function mockGuida(tipo){
  const W=250,H=110, B='#12469B', apri=`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">`;
  const f='font-family="Inter,-apple-system,sans-serif"';
  if(tipo==='flusso') return apri+['pianta','laser','lista','firma'].map((n,i)=>`
    <rect x="${9+i*60}" y="22" width="52" height="52" rx="14" fill="${i===3?B:'#fff'}"/>
    <svg x="${21+i*60}" y="34" width="28" height="28" fill="none" stroke="${i===3?'#fff':B}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-${n}"/></svg>
    <text x="${35+i*60}" y="93" text-anchor="middle" font-size="12" font-weight="500" fill="#3D4A61" ${f}>${['Disegna','Misura','Lavori','Firma'][i]}</text>`).join('')+'</svg>';
  if(tipo==='preventivo') return apri+`
    <rect x="25" y="8" width="200" height="94" rx="12" fill="#fff"/>
    ${[['Posa pavimento','53,30 m²'],['Tinteggiatura','142,8 m²'],['Massetto','53,30 m²']].map((r,i)=>`
      <rect x="38" y="${20+i*27}" width="16" height="16" rx="5" fill="${i<2?B:'#fff'}" stroke="${i<2?B:'#8390A6'}" stroke-width="1.4"/>
      ${i<2?`<path d="M42 ${28.5+i*27}l3 3 5.5-6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`:''}
      <text x="63" y="${33+i*27}" font-size="12" font-weight="600" fill="${i<2?'#0C1222':'#4E5B70'}" ${f}>${r[0]}</text>
      <text x="213" y="${33+i*27}" font-size="11.5" text-anchor="end" fill="#56637A" ${f}>${r[1]}</text>`).join('')}</svg>`;
  // 'pdf'
  return apri+`
    <rect x="80" y="5" width="90" height="100" rx="5" fill="#fff"/>
    <rect x="90" y="14" width="44" height="7" rx="2" fill="${B}"/>
    ${[0,1,2,3].map(i=>`<rect x="90" y="${29+i*10}" width="${[70,58,64,46][i]}" height="4" rx="2" fill="#D5DCE8"/>`).join('')}
    <rect x="116" y="70" width="44" height="6" rx="2" fill="#0C1222"/>
    <path d="M91 92c5-1 6-11 9-11s-2 10 1 10 3-4 5-4 1 3 3 3 2-1 4-1.5" fill="none" stroke="#14264F" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="170" cy="92" r="13" fill="#1E9E5A"/><path d="M164 92l4 4 8-8.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

// Un passo è mostrabile se non ha target oppure se il target esiste e non è nascosto.
function _passoVisibile(p){
  if(!p.el) return true;
  const el=document.getElementById(p.el);
  return !!el && (!el.style || el.style.display!=='none');
}

const Guida={
  i:0, passi:GUIDA_PASSI, flag:'mv_guida',
  avvia(passi, flag){
    const lista = passi || GUIDA_PASSI;
    this.passi = lista.filter(_passoVisibile);
    if(!this.passi.length) this.passi = lista;
    this.flag = flag || 'mv_guida';
    this.i=0;
    if(lista===GUIDA_PASSI){ cercaLista(false); goPage('lista'); }
    this._render();
  },
  chiudi(){
    const ov=document.getElementById('guidaOverlay');
    if(ov) ov.remove();
    Store.setGuidaVista(this.flag);
  },
  avanti(){
    this.i++;
    if(this.i>=this.passi.length) this.chiudi();
    else this._render();
  },
  _render(){
    const p=this.passi[this.i];
    if(p.page) goPage(p.page);
    let ov=document.getElementById('guidaOverlay');
    if(!ov){
      ov=document.createElement('div');
      ov.id='guidaOverlay';
      ov.innerHTML='<div id="guidaSpot"></div><div id="guidaCard"></div>';
      document.body.appendChild(ov);
    }
    const spot=document.getElementById('guidaSpot');
    const card=document.getElementById('guidaCard');
    const el=p.el?document.getElementById(p.el):null;
    // behavior:'instant' scavalca lo scroll-behavior:smooth del CSS: le
    // misure di spot e card vanno prese a scroll GIÀ fermo, non a metà corsa.
    if(el && el.scrollIntoView){ try{ el.scrollIntoView({block:'center', behavior:'instant'}); }catch(e){ try{ el.scrollIntoView(); }catch(e2){} } }
    const self=this;
    setTimeout(function(){
      if(!card) return;
      const ultimo=self.i===self.passi.length-1;
      card.innerHTML=`
        ${p.mock?`<div class="guida-mock">${mockGuida(p.mock)}</div>`:''}
        <div class="guida-titolo">${p.titolo}</div>
        <div class="guida-testo">${p.testo}</div>
        <div class="guida-footer">
          <div class="guida-dots">${self.passi.map((_,j)=>`<span class="guida-dot${j===self.i?' on':''}"></span>`).join('')}</div>
          <div class="guida-btns">
            <button class="btn btn-secondary btn-sm" onclick="Guida.chiudi()">Salta</button>
            <button class="btn btn-primary btn-sm" onclick="Guida.avanti()">${ultimo?'Ho capito':(self.i===0?'Vediamo':'Avanti')}</button>
          </div>
        </div>`;
      // posizione: sotto il target se c'è spazio, sopra altrimenti, centrata se
      // nessun target. In ogni caso CLAMP dentro il viewport: la card coi
      // bottoni non deve mai finire fuori schermo.
      card.style.visibility='hidden';
      setTimeout(function(){
        const ch=card.offsetHeight||230;
        const vh=(typeof window!=='undefined' && window.innerHeight)?window.innerHeight:640;
        // rect misurato ORA, a scroll assestato: vale sia per il riflettore
        // sia per la card (prima lo spot usava una misura piu' vecchia e
        // poteva restare fuori posto).
        const r2=(el && el.getBoundingClientRect)?el.getBoundingClientRect():null;
        if(spot){
          if(r2){
            spot.style.left=(r2.left-6)+'px'; spot.style.top=(r2.top-6)+'px';
            spot.style.width=(r2.width+12)+'px'; spot.style.height=(r2.height+12)+'px';
          } else {
            spot.style.left='50%'; spot.style.top='45%';
            spot.style.width='0px'; spot.style.height='0px';
          }
        }
        let top;
        if(!r2) top=(vh-ch)/2;
        else if(r2.bottom+12+ch < vh-12) top=r2.bottom+12;
        else top=r2.top-12-ch;
        top=Math.max(12, Math.min(top, vh-ch-12));
        card.style.top=top+'px';
        card.style.visibility='visible';
      },60);
    },120);
  }
};
// Primo avvio: mostra la guida una volta sola (dopo il login o, senza
// Firebase, appena l'app è visibile).
function avviaGuidaPrimoUso(){
  // Tutto dentro il timeout: initAuth gira in cima al file, prima che
  // Store (piu' sotto) sia inizializzato — qui fuori non si tocca nulla.
  setTimeout(function(){
    if(Store.getGuidaVista() || document.getElementById('guidaOverlay')) return;
    Guida.avvia();
  }, 600);
}

// ══════════════════════════════════════════════════════════
//  INIT
// ══════════════════════════════════════════════════════════
/* Tastiera del telefono: le finestre in basso seguono la parte visibile dello
   schermo (visualViewport), così la casella dove si scrive resta sopra la tastiera. */
(function(){
  const vv=typeof window!=='undefined' && window.visualViewport; if(!vv) return;
  let piena=0, larga=0;
  const agg=()=>{
    const st=document.documentElement.style; st.setProperty('--vv-top', vv.offsetTop+'px'); st.setProperty('--vv-h', vv.height+'px');
    // tastiera aperta: si scrive in un campo e lo schermo visibile si è accorciato di molto
    if(larga!==vv.width){ larga=vv.width; piena=0; }
    piena=Math.max(piena, vv.height);
    const a=document.activeElement, scrivo=!!a && /^(INPUT|TEXTAREA)$/.test(a.tagName);
    document.body.classList.toggle('tastiera', scrivo && vv.height<piena*.75);
  };
  vv.addEventListener('resize', agg); vv.addEventListener('scroll', agg); agg();
  document.addEventListener('focusout', ()=>setTimeout(agg,60));
})();

document.addEventListener('DOMContentLoaded',()=>{
  try{ modoSole(localStorage.getItem('mv_sole')==='1', true); }catch(e){}
  wzInit();
  wzNuovo();
  aggStats();
  caricaImpresa();
  Abbo.aggiornaCard();
  // PWA — registra service worker e gestisce gli aggiornamenti
  if('serviceWorker' in navigator){
    let _reloading=false;
    navigator.serviceWorker.register('sw.js').then(reg=>{
      // se c'è già una nuova versione in attesa, attivala
      if(reg.waiting) reg.waiting.postMessage('skipWaiting');
      reg.addEventListener('updatefound',()=>{
        const nw=reg.installing;
        if(!nw) return;
        nw.addEventListener('statechange',()=>{
          if(nw.state==='installed' && navigator.serviceWorker.controller){
            nw.postMessage('skipWaiting');
          }
        });
      });
    }).catch(()=>{});
    // quando il nuovo SW prende il controllo, ricarica una sola volta
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(_reloading) return; _reloading=true; location.reload();
    });
  }
});
