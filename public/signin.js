(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const message = (text, ok) => { $("message").textContent = text || ""; $("message").className = "error" + (ok ? " ok" : ""); };
  const goHome = () => { location.replace("/#studio"); };

  async function json(path, options) {
    const response = await fetch(path, Object.assign({ credentials: "same-origin", headers: { "Content-Type": "application/json" } }, options));
    const data = response.status === 204 ? null : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((data && data.error) || "Request failed.");
    return data;
  }

  // Already signed in? Go straight to the workspace.
  json("/api/session").then(goHome).catch(() => undefined);

  let googleEnabled = false;
  json("/api/public-config").then((config) => {
    googleEnabled = config.googleEnabled;
    $("googleButton").disabled = !googleEnabled;
    if (!config.googleEnabled) message("Google sign-in is not configured on this server yet. The administrator can still sign in below.");
    if (!config.signupOpen) $("signupNote").textContent = "Sign-up is by invitation. Use the Google account your invitation was sent to.";
  }).catch(() => message("Could not reach the server. Try again in a moment."));

  $("googleButton").addEventListener("click", async () => {
    message("");
    if (!window.firebaseAuth) { message("Google sign-in is still loading. Try again in a moment."); return; }
    $("googleButton").disabled = true;
    try {
      const result = await window.firebaseAuth.signInWithGoogle();
      if (result) { message(result.created ? "Account created. Welcome!" : "Signed in.", true); goHome(); return; }
    } catch (error) { message(error.message); }
    $("googleButton").disabled = !googleEnabled;
  });

  // Result of the redirect fallback (when the browser blocks the popup).
  window.addEventListener("firebase-signed-in", goHome);
  window.addEventListener("firebase-sign-in-error", (event) => message(event.detail));

  $("adminForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    message("");
    $("adminButton").disabled = true;
    try {
      await json("/api/admin/login", { method: "POST", body: JSON.stringify({ email: $("email").value, password: $("password").value }) });
      goHome();
    } catch (error) { message(error.message); }
    finally { $("adminButton").disabled = false; }
  });

  if (location.hash === "#admin") $("adminBox").open = true;
})();
