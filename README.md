# Facile Preventivo

PWA per imprese edili e artigiani per fare **preventivi** dal telefono.
La prima pagina è l'elenco dei preventivi, con due riquadri per farne uno nuovo:
**Disegna la pianta** o **Senza disegno**. In cima ci sono quelli **da richiamare**
(inviati da almeno 7 giorni); dai tre puntini PDF, stato, copia, telefono, elimina.
In basso **Preventivi**, **I miei prezzi** (il listino) e **Impresa**.

Un preventivo aperto occupa tutto lo schermo e ha tre viste sempre a portata:
**Misure → Lavori → Costi**, poi **Fai firmare**. La pianta resta in alto e si
tocca: in Lavori una stanza mostra i suoi lavori, in Costi le stanze si colorano
in base a quanto pesano (`svgQuadro`). I prezzi si cambiano trascinando un
**righello** (`SCALE`, `righ…`) o scrivendo il numero. Il sole in alto a destra
passa ai colori chiari per l'esterno (`mv_sole`).

**Firma del cliente** (`firma.js`): "È qui con te" apre una pagina con rate e
totale dove il cliente firma col dito sul telefono dell'impresa; la firma si salva
come punti (`doc.firma`: tratti, nome, data, totale accettato), entra nel PDF e il
preventivo passa ad accettato. Un preventivo firmato si apre in sola lettura: per
cambiarlo si conferma, la firma si toglie e torna una bozza. "Vuole il PDF" apre il
PDF da inviare o stampare, da firmare a penna.

**Firma da lontano** (`invio.js`, `link.js`, `firma.html`): "È lontano" mette
online il preventivo cifrato e dà un link da mandare con WhatsApp. Il cliente lo
apre nel suo browser, legge tutto (pianta, lavori, conti, rate) e firma col dito,
senza app e senza registrarsi. La firma arriva da sola nell'elenco ("Ha appena
firmato"). Finché il link è fuori il preventivo si guarda e basta: per cambiarlo
il link si ferma, e quando lo si rimanda l'indirizzo resta lo stesso. Il link scade
con la validità del preventivo.

Le misure si scrivono al primo passo (in riga, o toccando la stanza sulla
pianta) e sono facoltative. Al passo Lavori, in cima, i lavori **"in tutti i
locali"** (una spunta vale per ogni stanza); le stanze mostrano solo extra ed
eccezioni, e **le quantità arrivano da sole dalle misure** (m² di pareti,
soffitto o pavimento; senza misure il lavoro si prezza **a corpo**). In fondo
le **voci per tutto il cantiere** (smaltimento macerie, pulizia, ponteggio,
pratiche…). Nella scheda del locale:

- **lavori più usati** (demolizioni, massetto, pavimenti, intonaco,
  tinteggiature, controsoffitto) con prezzo al m²; i prezzi stanno nel
  *listino* dell'impresa (chiesto una volta, modificabile da I miei prezzi). Un prezzo
  cambiato in una stanza vale solo lì (`l.prezzi`), cambiato in "Tutta la casa"
  vale per il preventivo; il listino si aggiorna solo su richiesta;
- **impianti** elettrico e idraulico come voce a corpo, con dettagli facoltativi;
- **infissi** col disegno tecnico in prospetto (funzione pura `disegnoInfisso`:
  "V" tratteggiata col vertice sul lato cerniere, vasistas, anta-ribalta,
  scorrevole, fissa, quote in mm); la loro superficie è tolta dalle pareti;
- **lavori scritti a mano** quando nell'elenco non ci sono ("Scrivi un lavoro"):
  a misura (l'app conta i metri quadri di pavimento, pareti, soffitto o il
  battiscopa), a pezzi o a corpo; si possono tenere tra **I miei prezzi** per i
  preventivi dopo (`prezzi.miei`, `listino.mano`). In più le **note** del locale.

Battiscopa e rivestimento si calcolano dal perimetro, porte escluse; dove si
posa il rivestimento non si conta la tinteggiatura. Lavorazioni a mano, clienti,
IVA e pagamento si ripropongono dai preventivi già fatti (nessun archivio a
parte). Prima del PDF si elencano le voci a zero o senza misure (`docControlli`);
dopo l'invio si chiede se segnare il preventivo come inviato.

Si può partire **disegnando la pianta col dito** (`pianta.js`, foglio a tutto
schermo): le linee storte vengono raddrizzate e agganciate, ogni stanza chiusa
diventa un locale del preventivo; si tocca una stanza per nome e misure, un
muro per la sua misura (che aiuta la messa in scala e compila da sola le
misure delle stanze rettangolari; se a una stanza manca una sola misura per
calcolarsi, i muri da misurare si tratteggiano in arancio; una parete divisa
in pezzi, anche da un vano aperto tratteggiato, si misura a pezzi o tutta
intera, e il totale noto dal muro opposto compare sotto), per porte e finestre (si spostano tenendole premute mezzo secondo e
trascinandole lungo il loro muro, con la distanza dagli spigoli; tolte dalle pareti di entrambi i lati; entrano nei
lavori solo se gli si dà un prezzo). Quando tutte le stanze hanno le misure la
pianta **si mette in scala da sola** (minimi quadrati sulle linee della
pianta). Con un misuratore laser Bluetooth in "modalità tastiera" (HID), da ⋯ Altro →
"Misure col laser": si tocca un muro e la misura del laser si scrive e si
salva da sola (Invio/Tab del laser, o raffica di caratteri < 0,2 s). C'è anche la vista 3D (Three.js da CDN, caricato solo se serve). La
pianta 2D compare nei passi Misure e Lavori e in testa al PDF.

Le misure **scritte** e quelle **ricavate** dai muri sono distinte (`l.auto`):
le ricavate si ricalcolano sempre, così correggendo un muro la stanza lo segue.
Dividendo una stanza la misura scritta resta sul muro intero; togliendo un muro
i lavori delle due stanze si uniscono; le stanze tolte escono dal preventivo ma
tornano se si richiudono nello stesso punto (`pianta.perse`). Nelle misure un
intero da 100 in su è in centimetri (340 → 3,40 m) e da 1000 in su in millimetri
(3500 → 3,50 m); nei casi dubbi l'app chiede (`misDubbia`). Negli importi il punto
è delle migliaia (1.500).

**Giro delle misure** ("Misura i muri", o toccando un «?» sulla pianta): su uno
schermo scuro l'app passa da un muro all'altro con una tastiera propria (o il laser) e chiede solo i lati che non si ricavano dagli altri
(`lungoIlGiro`), poi un'altezza unica per tutti (`doc.H`). Le misure sono da
faccia a faccia: tra le mezzerie dei muri c'è lo spessore dei tramezzi
(`pianta.spess`, 10 cm nei disegni nuovi, da ⋯ Altro).

Gli attrezzi in basso sono **Muro, Porta, Finestra, Gomma**: con Porta e Finestra
basta toccare un muro, con la Gomma si striscia sui muri da togliere.

Tenendo premuto un **muro** lo si sposta di lato (nello schizzo le misure scritte
restano, in scala si aggiornano). Una riga che taglia un angolo diventa un **muro
obliquo** (`pianta.tagli`: angolo + quanto taglia sui due muri; la griglia resta
ortogonale). Porte: verso di apertura (`anta`) e distanza scritta dagli spigoli.

**Foto dei locali** (`foto.js`): nella scheda del locale; ridotte a 1280 px e tenute
in IndexedDB (`mv_foto`) solo sul dispositivo, fuori da cloud e backup. Nel
preventivo restano i codici (`l.foto`); nel PDF vanno in fondo solo se scelto
(`doc.fotoPdf`).

La pianta si può aggiungere dopo (le stanze si collegano ai locali già
scritti) o togliere (i locali restano). "Usa come modello" riparte da un
preventivo esistente con un cliente nuovo. I preventivi della versione
precedente (a mestieri) non si aprono più: in fondo all'elenco si eliminano in blocco.

## Com'è fatta

Vanilla HTML/CSS/JS, **nessun build step**: si pubblica così com'è (es. GitHub
Pages).

| File | Ruolo |
|---|---|
| `index.html` | Struttura delle pagine (elenco, prezzi, impresa, preventivo) e icone |
| `app.js` | Auth, store, sync cloud, archivio, backup, abbonamento, guida, stampa PDF |
| `preventivo.js` | Il preventivo: modello dati, calcoli, Lavori e Costi sulla pianta, righello, PDF |
| `pianta.js` | Il foglio di disegno: riconoscimento stanze, misure, porte/finestre, messa in scala, 3D |
| `firma.js` | La firma del cliente col dito e la pagina "Firmato" |
| `invio.js` | Il link per firmare da lontano, lato impresa: manda, ferma, riceve la firma |
| `link.js` | Cifratura e archivio online del link (lo usano l'app e la pagina del cliente) |
| `firma.html`, `cliente.js` | La pagina che apre il cliente: legge e firma |
| `firestore.rules` | Chi può leggere e scrivere online: vanno pubblicate a mano (vedi `DA-FARE.md`) |
| `foto.js` | Foto dei locali, tenute sul dispositivo |
| `style.css` | Stili e colori (il modo sole è `body.sole`) |
| `font/` | Caratteri dentro l'app, con le licenze (OFL): funzionano offline |
| `sw.js` | Service worker (offline + aggiornamenti) |
| `manifest.json`, `icon-*.png` | Installazione PWA |
| `test-app.js` | Test automatici (vedi sotto) |

Punti chiave:

- **`Store`** è l'unico punto di accesso ai dati (oggi `localStorage`); per il
  futuro passaggio al cloud basta cambiare lì dentro.
- **Calcoli puri** in `preventivo.js` (`locSup`, `locRighe`, `docTotali`,
  `buildPdfPrev`): usati da editor, PDF e test.
- **`esc()` / `escJs()`**: escape HTML per ogni dato utente interpolato nei
  template; `escJs` per i valori dentro gli handler `onclick`/`onchange`.

## Dati e privacy

L'app è **locale-first**: i dati vivono nel `localStorage` del dispositivo e
tutto funziona anche offline. Con il login, i dati si **sincronizzano sul
cloud** (Firestore, `users/{uid}/app/dati`) come specchio per-utente: fusione
per id senza perdite, eliminazioni ricordate con tombstone, migrazione
automatica dei dati locali al primo login. La sync richiede le regole di
`firestore.rules` pubblicate (vedi `DA-FARE.md`); finché non lo sono, l'app
resta locale e lo stato è visibile nel menu account. I dati locali sono
**isolati per account** (`mv_uid`): se sullo stesso dispositivo accede un
account diverso, i dati del precedente vengono messi da parte
(`mv_saved_<uid>`) e ripristinati al suo ritorno. Backup manuale:
esporta/ripristina JSON dalla pagina Impostazioni.

**Il link per firmare**: `firma.html#segreto`. Il segreto (22 lettere e numeri a
caso) sta dopo il `#`, che il browser non manda a nessun server; da lì si ricavano
l'indirizzo della busta (`firme/{sha256}`) e la chiave AES-GCM. Online ci sono due
documenti cifrati: il preventivo, che si crea e si toglie ma non si cambia, e la
firma, che si scrive una volta sola e soltanto se il cliente ha letto quella
versione e non è scaduta (`firestore.rules`). L'app accetta una firma solo se
l'impronta del contenuto è quella che aveva mandato, e scrive il **suo** totale.
Foto, telefono ed email del cliente non partono. La copia online si toglie quando
si modifica, si elimina o si rifiuta il preventivo (senza internet resta in coda,
`mv_linkvia`) e trenta giorni dopo la scadenza.

## Test

```bash
node test-app.js
```

Regola: **non si rilascia se non è tutto verde**. Il workflow GitHub Actions
(`.github/workflows/test.yml`) esegue la suite su ogni push e pull request.

- I test caricano i file dell'app (`FILES`, in cima al file) in una sandbox (`node:vm`) con
  stub del DOM: avvio con memoria vuota/corrotta/vecchio formato, calcoli
  (superfici, infissi, totali), contenuti e determinismo del PDF, escape HTML,
  salvataggio e listino, backup, sync, guida, abbonamento, isolamento account,
  pianta senza schermo (stanze→locali, porte, messa in scala, PDF), i 9 errori
  dell'audit su importi e misure, firma e rate, elenco dei file per l'offline, il
  link (niente di leggibile online, stessi conti del PDF, firma valida solo sul
  preventivo mandato, regole di `firma.html`).

## Rilascio

1. Test tutti verdi (`node test-app.js`).
2. Bumpa `CACHE` in `sw.js` e il `?v=` di script e CSS in `index.html` e `firma.html` (es. `facile-preventivo-v14` → `v15`): è il
   cache-busting che fa arrivare la nuova versione agli utenti.
3. Pubblica i file statici.
