# Stato

## M0 — Bootstrap e contratti
- Monorepo pnpm (`apps/web`, `apps/simulation`, `packages/{domain,simulation-core,protocol,scene}`), TypeScript strict.
- `firebase/`: Firestore/Storage Rules deny-by-default, indici iniziali; `firebase.json` con emulatori (non ancora avviati dal codice).
- CI: typecheck, test, build web. Servizio simulazione: skeleton con `/healthz` e Dockerfile.
- Non fatto: progetti Firebase dev/prod, Auth, test Rules con emulatori (richiedono un progetto/Java), `.env` reale.

## M1 — Vertical slice (provvisoria)
- `/aquariums/demo`: una vasca, tre specie, 12 pesci a fasi diverse, picking, scheda, elenco abitanti, segui, cinematografica, audio procedurale, fallback senza WebGL.
- Crescita: `computeGrowth` in `@aq/domain` (funzione pura da `bornAt` + tempo server). Nella demo il "tempo server" è l'orologio locale; lo slider "Anteprima crescita" è solo per demo.
- **Provvisorio**: simulazione locale nel browser (ogni visitatore vede la sua copia, NON multiplayer); modelli a primitive (`placeholderAsset: true`); audio generato, non asset finali. M2 li sostituisce.
- Dipendenze artistiche aperte: modelli GLB animati, texture, audio ambientale e relative licenze.

## Comandi
`pnpm install` · `pnpm dev` · `pnpm dev:sim` · `pnpm typecheck` · `pnpm test` · `pnpm --filter @aq/web build`
