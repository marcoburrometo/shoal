import { getApp, getApps, initializeApp } from "firebase/app";
import { GoogleAuthProvider, connectAuthEmulator, getAuth, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
};

export const authConfigured = Boolean(config.apiKey && config.projectId);

let emulatorConnected = false;
function auth() {
  const app = getApps().length ? getApp() : initializeApp(config);
  const a = getAuth(app);
  if (process.env.NEXT_PUBLIC_USE_EMULATORS === "true" && !emulatorConnected) {
    connectAuthEmulator(a, "http://localhost:9099", { disableWarnings: true });
    emulatorConnected = true;
  }
  return a;
}

export function watchUser(cb: (u: User | null) => void): () => void {
  if (!authConfigured) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(auth(), cb);
}
export const signInWithGoogle = () => signInWithPopup(auth(), new GoogleAuthProvider());
export const signOutUser = () => signOut(auth());
export const idToken = async () => (await auth().currentUser?.getIdToken()) ?? null;
