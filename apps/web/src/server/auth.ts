import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

/** Returns the authenticated uid or null. Never trusts client-supplied ids except in explicit dev mode. */
export async function authenticate(req: Request): Promise<string | null> {
  if (process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_AUTH === "true") {
    const dev = req.headers.get("x-dev-user");
    if (dev && /^[a-z0-9_-]{1,32}$/i.test(dev)) return `u-${dev}`;
  }
  const h = req.headers.get("authorization");
  if (!h?.startsWith("Bearer ") || !process.env.FIREBASE_PROJECT_ID) return null;
  try {
    if (!getApps().length) initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID });
    return (await getAuth().verifyIdToken(h.slice(7))).uid;
  } catch {
    return null;
  }
}
