import { initializeApp } from "https://www.gstatic.com/firebasejs/12.9.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/12.9.0/firebase-auth.js";

const $ = (id) => document.getElementById(id);
const token = decodeURIComponent(location.pathname.split("/invite/")[1] || "");

async function api(path, method = "GET", body) {
  const response = await fetch(path, { method, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

let invitedEmail = "";
try {
  const preview = await api(`/api/invitations/preview?token=${encodeURIComponent(token)}`);
  invitedEmail = preview.email;
  $("title").textContent = "You're invited";
  $("lead").innerHTML = "Sign in with the Google account for <span class=\"email\"></span> to join.";
  $("lead").querySelector(".email").textContent = invitedEmail;
  $("form").hidden = false;
} catch (error) {
  $("title").textContent = "This invitation can't be used";
  $("lead").textContent = error.message;
}

$("join").addEventListener("click", async () => {
  $("error").textContent = "";
  $("join").disabled = true;
  try {
    const auth = getAuth(initializeApp(window.firebaseConfig));
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ login_hint: invitedEmail, prompt: "select_account" });
    const result = await signInWithPopup(auth, provider);
    const idToken = await result.user.getIdToken();
    await api("/api/invitations/accept", "POST", { token, idToken, name: $("name").value.trim() || undefined });
    await signOut(auth); // the app keeps its own session; the Firebase session is no longer needed
    location.replace("/#studio");
  } catch (error) {
    $("error").textContent = error.code === "auth/popup-closed-by-user" ? "Sign-in was cancelled." : error.message;
    $("join").disabled = false;
  }
});
