/*
 * WebCraft AI loader. Paste on a verified website:
 *   <script async src="https://YOUR-APP/loader.js" data-site="wc_xxxxxxxx"></script>
 *
 * It asks WebCraft which designs belong on the current page, then inserts each one
 * as a sandboxed iframe at the spot the owner described. It never reads or changes
 * anything else on the page, and it does nothing on domains that are not verified.
 */
(function () {
  "use strict";
  var script = document.currentScript;
  if (!script) return;
  var siteKey = script.getAttribute("data-site");
  if (!siteKey) return;
  var base;
  try { base = new URL(script.src).origin; } catch (e) { return; }

  function log(message) { if (window.console && console.warn) console.warn("[WebCraft] " + message); }

  function findTarget(selectors) {
    for (var i = 0; i < selectors.length; i++) {
      try { var element = document.querySelector(selectors[i]); if (element) return element; } catch (e) { /* invalid selector, try next */ }
    }
    return null;
  }

  function insert(wrapper, target, position) {
    if (position === "before") target.parentNode.insertBefore(wrapper, target);
    else if (position === "prepend") target.insertBefore(wrapper, target.firstChild);
    else if (position === "append") target.appendChild(wrapper);
    else target.parentNode.insertBefore(wrapper, target.nextSibling);
  }

  function mount(deployment) {
    if (document.querySelector('[data-webcraft-id="' + deployment.id + '"]')) return true;
    var target = findTarget(deployment.selectors || []);
    if (!target || (!target.parentNode && deployment.position !== "prepend" && deployment.position !== "append")) return false;

    var wrapper = document.createElement("div");
    wrapper.setAttribute("data-webcraft-id", deployment.id);
    wrapper.style.cssText = "display:block;width:100%;margin:0;padding:0;border:0;";
    var frame = document.createElement("iframe");
    frame.src = base + "/embed/d/" + encodeURIComponent(deployment.id);
    frame.title = deployment.name || "WebCraft design";
    frame.loading = "lazy";
    frame.setAttribute("sandbox", "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.style.cssText = "display:block;width:100%;border:0;height:420px;";
    wrapper.appendChild(frame);
    insert(wrapper, target, deployment.position);

    window.addEventListener("message", function (event) {
      var data = event.data;
      if (event.source !== frame.contentWindow || !data || data.type !== "webcraft:height" || data.id !== deployment.id) return;
      var height = Number(data.height);
      if (height > 0) frame.style.height = Math.min(Math.max(height, 40), 8000) + "px";
    });
    return true;
  }

  function run(deployments) {
    var pending = deployments.slice();
    var attempts = 0;
    (function tick() {
      pending = pending.filter(function (d) { return !mount(d); });
      // Frameworks may render the target late; retry briefly before giving up.
      if (pending.length && ++attempts < 12) setTimeout(tick, 500);
      else if (pending.length) log("Could not find a place for: " + pending.map(function (d) { return d.name; }).join(", "));
    })();
  }

  function start() {
    var url = base + "/api/sites/public/" + encodeURIComponent(siteKey) + "/config?path=" + encodeURIComponent(location.pathname);
    fetch(url, { credentials: "omit", mode: "cors" })
      .then(function (response) { return response.ok ? response.json() : null; })
      .then(function (config) { if (config && config.deployments && config.deployments.length) run(config.deployments); })
      .catch(function () { /* never break the host page */ });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
