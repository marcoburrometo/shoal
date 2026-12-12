# Runbook (bozza, non provata in produzione)

## Servizi
- **web** (Next.js, App Hosting): API, pagine, webhook Stripe `/api/stripe/webhook`.
- **simulation** (Node, 1 istanza): WebSocket `/ws`, health `/healthz`. Una sola istanza finché non esiste il routing room->worker.
- **Firestore**: fonte di verità per pesci, vasche, ordini, lease e checkpoint.

## Variabili obbligatorie in produzione
`FIREBASE_PROJECT_ID`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_SIMULATION_WS_URL`. `ALLOW_DEV_AUTH` deve essere `false`. Senza store Firestore il web si rifiuta di partire in produzione. Le chiavi Stripe live richiedono `ALLOW_LIVE_PAYMENTS=true`.

## Incidenti
- **Simulazione ferma**: controllare `/healthz`; riavviare. Il lease scade in 5 s e il nuovo processo riprende dall'ultimo checkpoint (max ~60 s persi). I vecchi processi sono respinti dal fencing epoch.
- **Pagamento ricevuto ma pesce assente**: cercare l'ordine in `orders`; rigiocare l'evento dalla dashboard Stripe (il webhook è idempotente). Pagamenti tardivi su prenotazione scaduta senza posto vanno rimborsati manualmente.
- **Vasca da chiudere d'urgenza**: `POST /api/aquariums/{id}/close` come proprietario; i pesci tornano ai proprietari.
- **Prenotazioni bloccate**: scadono dopo 30 minuti; la query richiede l'indice `status` + `expiresAt`.

## Backup/ripristino (da configurare)
Abilitare export Firestore pianificato (PITR) e verificare un ripristino su un progetto di prova prima della beta.

## Da fare prima della beta
Alert (errori 5xx, webhook falliti, health), soak/load test, test Rules con emulatore, prova Stripe in test mode end-to-end.
