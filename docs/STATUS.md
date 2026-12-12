# Stato

## Completato e verificato (test automatici)
- **M0** monorepo pnpm, CI, Rules deny-by-default, indici, skeleton Firebase/App Hosting, Dockerfile simulazione.
- **M1** vasca demo: 3 specie, picking, scheda, elenco abitanti, segui, cinematografica, audio procedurale, fallback senza WebGL, anteprima crescita (solo demo locale).
- **M2** `apps/simulation`: room WebSocket autorevoli, lease con epoch di fencing, checkpoint che rifiutano epoch/tick obsoleti, ibernazione senza osservatori, cooldown alimentazione. Test: takeover del lease, perdita lease -> `resync`, restore con crescita a 90 giorni, snapshot identici per due client. Client web con riconnessione (`NEXT_PUBLIC_SIMULATION_WS_URL`).
- **M3-M6 (logica di dominio)** `@aq/domain/market`: riserva atomica dei posti, ordini idempotenti, webhook ripetuti, pagamento tardivo (reinserimento o collezione), vasca chiusa durante il pagamento, bundle vasca+5 una sola volta, `bornAt` stabile nei retry, trasferimenti, rimozione ospiti, rinomina, policy ingresso, chiusura vasca.
- API web: `/api/aquariums`, `/api/fish/[id]`, `/api/checkout` (prezzi dal catalogo server, 503 senza Stripe), `/api/stripe/webhook` (verifica firma; assegna solo con `payment_status=paid`). Pagine `/aquariums` e `/fish/[id]`.

## Persistenza e UI (aggiunti, verificati solo con un Firestore finto)
- `apps/web/src/server/firestoreMarket.ts`: ogni operazione carica i documenti in una transazione, esegue la stessa transizione di dominio dei test e scrive solo le differenze. `market.ts` sceglie Firestore (`FIREBASE_PROJECT_ID` o `FIRESTORE_EMULATOR_HOST`), altrimenti lo store in memoria (vietato in produzione).
- `apps/simulation/src/firestoreStores.ts`: lease con CAS transazionale ed epoch, checkpoint con rifiuto degli obsoleti, roster dalla collezione `fish`. Le room rileggono il roster ogni ~5 s e inviano `rosterChanged` ai client (nuovi acquisti visibili a tutti).
- UI: pannello "Acquista" con login Google (Firebase Auth) e checkout con chiave di idempotenza.
- **Limite**: gli emulatori Firebase non si scaricano in questo ambiente (rete bloccata), quindi nulla è stato provato contro Firestore reale o emulato. I test usano un Firestore finto con semantica transazionale semplificata (niente retry per conflitti, niente vincoli di indici/query).

## Non completato
- Test contro l'emulatore Firestore e test delle Rules (`firebase-tools` è installato: `firebase emulators:exec --only firestore`).
- Prova reale di Auth, Stripe (checkout e webhook), indici composti per la query delle prenotazioni scadute (`status` + `expiresAt` già in `firestore.indexes.json`) e deploy.
- Scrittura Firestore di `publicProfiles` al primo login (il nome pubblico oggi ricade su "utente").
- Pagina di gestione vasca (policy ingresso, chiusura, rimozione ospiti, trasferimenti) e rinomina: la logica e le funzioni dell'adapter esistono, mancano endpoint e UI.
- Scheda in collezione con elenco "i miei pesci".
- Arte e audio finali con licenze, ottimizzazione asset, QA dispositivi, soak/load test, alert, backup/ripristino, runbook (M7); M8 dopo i dati beta.
- Scaling oltre un'istanza richiede routing room->worker.

## Comandi
`pnpm install` · `pnpm dev` · `pnpm dev:sim` · `pnpm typecheck` · `pnpm test` · `pnpm --filter @aq/web build`
