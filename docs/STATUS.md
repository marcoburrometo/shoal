# Stato

## Completato e verificato (test automatici)
- **M0** monorepo pnpm, CI, Rules deny-by-default, indici, skeleton Firebase/App Hosting, Dockerfile simulazione.
- **M1** vasca demo: 3 specie, picking, scheda, elenco abitanti, segui, cinematografica, audio procedurale, fallback senza WebGL, anteprima crescita (solo demo locale).
- **M2** `apps/simulation`: room WebSocket autorevoli, lease con epoch di fencing, checkpoint che rifiutano epoch/tick obsoleti, ibernazione senza osservatori, cooldown alimentazione. Test: takeover del lease, perdita lease -> `resync`, restore con crescita a 90 giorni, snapshot identici per due client. Client web con riconnessione (`NEXT_PUBLIC_SIMULATION_WS_URL`).
- **M3-M6 (logica di dominio)** `@aq/domain/market`: riserva atomica dei posti, ordini idempotenti, webhook ripetuti, pagamento tardivo (reinserimento o collezione), vasca chiusa durante il pagamento, bundle vasca+5 una sola volta, `bornAt` stabile nei retry, trasferimenti, rimozione ospiti, rinomina, policy ingresso, chiusura vasca.
- API web: `/api/aquariums`, `/api/fish/[id]`, `/api/checkout` (prezzi dal catalogo server, 503 senza Stripe), `/api/stripe/webhook` (verifica firma; assegna solo con `payment_status=paid`). Pagine `/aquariums` e `/fish/[id]`.

## Non completato (richiede risorse esterne o lavoro successivo)
- **Persistenza**: lo store, i lease e i checkpoint sono **in memoria** (solo sviluppo). Servono gli adapter Firestore con le stesse transizioni dentro transazioni, e test con emulatori. Nessun progetto Firebase.
- **Auth**: verifica token Firebase Admin scritta ma mai provata contro un progetto reale; esiste un bypass `x-dev-user` solo con `ALLOW_DEV_AUTH=true` fuori da produzione. Nessuna UI di login/profilo.
- **Pagamenti**: nessun test contro Stripe (solo firma webhook simulata localmente). Nessuna UI di acquisto. Policy commerciale/rimborsi da definire.
- **Pagine**: `/aquariums/[id]` mostra ancora il roster demo (non la vasca richiesta); manca gestione vasca (policy, layout) in UI.
- **Arte e audio** finali, licenze, ottimizzazione asset (M1 definitiva), QA su dispositivi, soak/load test, alert, backup/ripristino, runbook (M7); M8 dopo i dati beta.
- Scaling oltre un'istanza richiede routing room->worker (vedi piano).

## Comandi
`pnpm install` · `pnpm dev` · `pnpm dev:sim` · `pnpm typecheck` · `pnpm test` · `pnpm --filter @aq/web build`
