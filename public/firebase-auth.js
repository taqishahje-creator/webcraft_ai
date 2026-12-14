import { initializeApp } from "https://www.gstatic.com/firebasejs/12.9.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/12.9.0/firebase-auth.js";

const app = initializeApp(window.firebaseConfig);
const auth = getAuth(app);

window.firebaseAuth = {
  signInWithGoogle: async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await signInWithRedirect(auth, provider);
  },
  signOut: () => signOut(auth),
  onAuthStateChanged: (callback) => onAuthStateChanged(auth, callback),
};

async function completeRedirectSignIn() {
  try {
    const result = await getRedirectResult(auth);
    if (!result) return;
    const idToken = await result.user.getIdToken();
    const response = await fetch("/api/firebase/session", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Firebase sign-in could not be completed.");
    window.dispatchEvent(new CustomEvent("firebase-signed-in", { detail: data }));
  } catch (error) {
    window.dispatchEvent(new CustomEvent("firebase-sign-in-error", {
      detail: error instanceof Error ? error.message : "Firebase sign-in failed.",
    }));
  }
}

void completeRedirectSignIn();
