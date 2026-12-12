import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { createFirestoreMarket, type Db, type Market } from "./firestoreMarket";
import { memoryMarket } from "./memoryMarket";

let cached: Market | null = null;

/** Firestore when a project/emulator is configured; otherwise the dev-only in-memory market. */
export function market(): Market {
  if (cached) return cached;
  const project = process.env.FIREBASE_PROJECT_ID;
  if (project || process.env.FIRESTORE_EMULATOR_HOST) {
    if (!getApps().length) initializeApp(process.env.FIRESTORE_EMULATOR_HOST ? { projectId: project ?? "demo-aq" } : { credential: applicationDefault(), projectId: project });
    const db = getFirestore();
    db.settings({ ignoreUndefinedProperties: true });
    cached = createFirestoreMarket(db as unknown as Db);
  } else {
    if (process.env.NODE_ENV === "production") throw new Error("Persistent store not configured: set FIREBASE_PROJECT_ID");
    cached = memoryMarket;
  }
  return cached;
}
