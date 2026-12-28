# DA FARE — stato e prossimi passi

## ✅ Fatto

- **Regole Firestore pubblicate** (la prima versione, verificato; quelle nuove
  per il link vanno ripubblicate, vedi sotto): ogni utente legge/scrive solo
  i propri dati; la **sincronizzazione cloud è attiva**. Nel menu account
  (in alto a destra) lo stato deve dire "☁️ Sincronizzato · HH:MM".
- **Login Google: rinunciato per scelta** — il bottone è stato rimosso dal
  cancello d'accesso. Email/password + recupero password coprono tutto.

## Per riattivare il login Google (solo se un giorno servirà)

1. Firebase Console → **Authentication** → **Sign-in method** → abilita
   **Google** (interruttore "Attiva" + email di assistenza + Salva).
2. **Authentication → Settings → Authorized domains** → aggiungi il dominio
   GitHub Pages del sito (es. `TUOACCOUNT.github.io`).
3. Ripristina il bottone in `index.html` (è lì, commentato, con le istruzioni).

## Firma da lontano (con un link) — l'app è pronta, va accesa

1. ⬜ **Ripubblica `firestore.rules`** (senza questo passo l'app dice "I link non
   sono ancora attivi"; tutto il resto funziona come prima):
   1. apri la [pagina delle regole](https://console.firebase.google.com/project/facile-preventivo/firestore/rules)
      ed entra con l'account Google del progetto;
   2. cancella tutto il testo che c'è e incolla quello di `firestore.rules`;
   3. tocca **Pubblica**.
   Con le stesse regole serve l'email confermata, che l'app chiede già per entrare.
2. ⬜ **Valore della firma, da vedere col professionista**: è una firma elettronica
   semplice. Se il cliente è un privato e firma a distanza può valere come
   *contratto a distanza* (Codice del Consumo): informazioni da dare prima e 14
   giorni per ripensarci, con delle eccezioni.
3. Da valutare più avanti: un avviso sul telefono quando arriva la firma ad app
   chiusa (oggi il cliente, dopo aver firmato, può avvisare con un tocco su
   WhatsApp, e l'app la trova appena si apre).

## Per la vendita

- **Pagamenti (Stripe)** — il codice è pronto e SPENTO: si attiva compilando
  `STRIPE_PREZZI` in `app.js`. Modello scelto: gratis fino a 3 preventivi
  poi abbonamento mensile o annuale. Passi:
  1. ⬜ **Firebase → piano Blaze** (pay-as-you-go; ai tuoi volumi ~0€,
     imposta un budget alert).
  2. ⬜ **Firebase Console → Extensions → "Run Payments with Stripe"**:
     installala incollando una **chiave API ristretta** di Stripe (creata in
     sandbox dal dashboard Stripe). ⚠️ Le chiavi segrete NON vanno mai
     condivise in chat: si incollano solo lì.
  3. ⬜ **Stripe (sandbox) → Prodotti**: crea "Facile Preventivo" con due
     prezzi ricorrenti — **2,99 €/mese** e **29,99 €/anno** (cifre decise:
     devono combaciare con quelle mostrate nel paywall dell'app). Copia i
     due **price ID** (`price_…`, non sono segreti) e passali a Claude:
     verranno inseriti in `STRIPE_PREZZI` e il paywall si accende.
  4. ⬜ Le regole per l'estensione sono già dentro `firestore.rules`: basta la
     pubblicazione del punto "Firma da lontano".
  5. ⬜ Test in sandbox con carta di prova `4242 4242 4242 4242`, poi
     passaggio alle chiavi live per incassare davvero.
- **Legale (GDPR)** — ✅ bozze pubblicate: `privacy.html` e `termini.html`,
  intestate a MOI DOM di Lyakhu Liya (P.IVA 13001710964, PEC), linkate dal
  cancello d'accesso e da Impostazioni → Informazioni legali.
  - Indirizzo della sede: **per scelta non esposto** (il domicilio fiscale
    coincide con l'abitazione); P.IVA + PEC identificano e rendono
    contattabile il titolare. Da riconsiderare col professionista se serve.
  - Da fare: **far revisionare i testi a un professionista** prima di
    incassare; fatturazione degli incassi: commercialista.

## Note tecniche sulla sync (per riferimento)

- Locale-first: il telefono resta la fonte primaria; il cloud è uno specchio
  per-utente (`users/{uid}/app/dati`).
- Fusione senza perdite: i documenti si uniscono per id e vince la modifica
  più recente; le eliminazioni sono ricordate (tombstone) e non "risorgono".
- Il primo login con dati locali esistenti li carica sul cloud (migrazione
  automatica).
