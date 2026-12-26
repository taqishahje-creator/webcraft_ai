import { initializeApp } from "https://www.gstatic.com/firebasejs/12.9.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
} from "https://www.gstatic.com/firebasejs/12.9.0/firebase-auth.js";

const app = initializeApp(window.firebaseConfig);
const auth = getAuth(app);

const FRIENDLY = {
  "auth/unauthorized-domain": "This website's address is not authorised in Firebase. Add it under Authentication > Settings > Authorized domains.",
  "auth/operation-not-allowed": "Google sign-in is not switched on in Firebase (Authentication > Sign-in method > Google).",
  "auth/network-request-failed": "Network error while contacting Google. Check your connection and try again.",
  "auth/internal-error": "Google sign-in failed inside Firebase. Check the Firebase web config in public/firebase-config.js.",
  "auth/invalid-api-key": "The Firebase web config is invalid. Check public/firebase-config.js.",
};

/** Send the Google ID token to our server, which verifies it and starts our own session. */
async function exchange(user) {
  const idToken = await user.getIdToken();
  const response = await fetch("/api/firebase/session", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Sign-in could not be completed.");
  // Our own cookie session is what the app uses; no need to keep Firebase's client session.
  signOut(auth).catch(() => undefined);
  return data;
}

window.firebaseAuth = {
  /** Resolves with the server's user (and `created`), or null if the user closed the window. */
  async signInWithGoogle() {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      const result = await signInWithPopup(auth, provider);
      return await exchange(result.user);
    } catch (error) {
      const code = error && error.code;
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return null;
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
        await signInWithRedirect(auth, provider); // the page reloads and completes below
        return null;
      }
      throw new Error(FRIENDLY[code] || (error && error.message) || "Google sign-in failed.");
    }
  },
  signOut: () => signOut(auth),
};

// Completes the redirect fallback after the browser comes back from Google.
(async function completeRedirectSignIn() {
  try {
    const result = await getRedirectResult(auth);
    if (!result) return;
    const data = await exchange(result.user);
    window.dispatchEvent(new CustomEvent("firebase-signed-in", { detail: data }));
  } catch (error) {
    window.dispatchEvent(new CustomEvent("firebase-sign-in-error", {
      detail: FRIENDLY[error && error.code] || (error instanceof Error ? error.message : "Google sign-in failed."),
    }));
  }
})();
window.dispatchEvent(new Event("firebase-auth-ready"));
