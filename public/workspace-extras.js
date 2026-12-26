/*
 * Studio extras: History, Publishing, My websites (link + deploy), My account,
 * and the administrator's Users / Invitations pages.
 * Loaded after the main script in index.html, so it can use its helpers:
 *   $, api, esc, toast, navigate, showPreview.
 */
(function () {
  "use strict";

  const style = document.createElement("style");
  style.textContent = `
    .sidebar nav a[hidden]{display:none}
    #publishingPanel,#usersPanel,#accountPanel,#websitesPanel,#invitationsPanel{padding:0 clamp(20px,4vw,52px) 40px;max-width:1240px}
    .xcard{background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px;margin-bottom:16px;box-shadow:0 10px 30px #1720330c}
    .xcard h2{margin:0 0 4px;font-size:16px;letter-spacing:-.02em}.xcard h3{margin:18px 0 8px;font-size:13px}
    .xrow{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.xrow>*{min-width:0}
    .xcard input,.xcard select,.xcard textarea,.xtoolbar input,.xtoolbar select{border:1px solid var(--line);border-radius:9px;padding:9px 11px;background:#fff;color:var(--ink);font:inherit}
    .xcard textarea{width:100%;min-height:64px;resize:vertical}.xgrow{flex:1 1 240px}
    .xbtn{border:1px solid var(--line);background:#fff;border-radius:9px;padding:8px 14px;font-weight:700;color:var(--ink);cursor:pointer;text-decoration:none;font-size:13px}
    .xbtn.primary{background:var(--violet);border-color:var(--violet);color:#fff}.xbtn.danger{color:#b42318}.xbtn:disabled{opacity:.6;cursor:default}
    .xbadge{display:inline-block;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:800;background:#fff4e5;color:#9a5b00}
    .xbadge.ok{background:#e8f8ee;color:#16794a}.xbadge.bad{background:#fdecea;color:#b42318}.xbadge.info{background:#eef0ff;color:#4a3fd6}.xmuted{color:var(--muted);font-size:12px}
    .xcode{display:block;margin:6px 0;padding:10px 12px;border-radius:10px;background:#111827;color:#e5e9f5;font:12px/1.5 ui-monospace,Consolas,monospace;overflow:auto;white-space:pre-wrap;word-break:break-all}
    .xdep{display:grid;gap:8px;padding:12px;border:1px solid var(--line);border-radius:12px;margin-top:10px}
    .xhist{display:grid;gap:8px;padding:16px;border:1px solid var(--line);border-radius:14px;background:#fff}
    .xhist p{margin:0;overflow-wrap:anywhere}
    .xstats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px}
    .xstat{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px}.xstat b{display:block;font-size:24px;letter-spacing:-.03em}.xstat span{font-size:12px;color:var(--muted)}
    .xtoolbar{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px}.xtoolbar input{flex:1 1 220px}
    .xtable{width:100%;border-collapse:collapse;font-size:13px}.xtable th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);padding:8px 10px;border-bottom:1px solid var(--line)}
    .xtable td{padding:11px 10px;border-bottom:1px solid #f0f2f6;vertical-align:middle}.xtable tr:last-child td{border-bottom:0}
    .xtable .xuser b{display:block}.xtable .xuser span{color:var(--muted);font-size:12px}.xscroll{overflow-x:auto}
    .xpub{display:grid;gap:10px;padding:16px;border:1px solid var(--line);border-radius:14px;background:#fff;margin-bottom:12px}
    .xpub-links{display:grid;gap:8px;padding:12px;border-radius:10px;background:#f7f8fc}
    .xpub-links input{width:100%;font:12px ui-monospace,Consolas,monospace}
    .xsteps{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 4px}
    .xstep{display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700;color:var(--muted)}
    .xstep i{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#eceff5;font-style:normal;font-size:11px}
    .xstep.done{color:#16794a}.xstep.done i{background:#d6f3e2}.xstep.now{color:var(--ink)}.xstep.now i{background:var(--violet);color:#fff}
    .xstep+.xstep:before{content:"";width:22px;height:1px;background:var(--line);margin-right:1px}
    .xwarn{background:#fff8e6;border:1px solid #f4dca0;border-radius:12px;padding:12px 14px;font-size:13px;margin-bottom:16px;color:#6b4a00}
    .xaccount{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
    .xavatar{display:grid;place-items:center;width:56px;height:56px;border-radius:50%;background:linear-gradient(135deg,#8274ff,#b59dff);color:#fff;font-weight:800;font-size:20px}
    .xdialog{border:0;border-radius:16px;padding:0;width:min(960px,94vw);height:min(720px,88vh);box-shadow:0 30px 90px #11182755}
    .xdialog::backdrop{background:#11182770}.xdialog header{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid var(--line)}
    .xdialog iframe{width:100%;height:calc(100% - 55px);border:0}
  `;
  document.head.appendChild(style);

  const fmt = (value) => { try { return new Date(value).toLocaleString(); } catch (e) { return ""; } };
  const fmtDate = (value) => { try { return new Date(value).toLocaleDateString(); } catch (e) { return ""; } };
  const empty = (text) => `<div class="xcard xmuted">${esc(text)}</div>`;
  const copy = async (text, label) => {
    try { await navigator.clipboard.writeText(text); toast(`${label} copied`); }
    catch (e) { toast("Clipboard access is unavailable"); }
  };
  const busy = async (button, work) => {
    if (button) button.disabled = true;
    try { await work(); } catch (error) { toast(error.message); } finally { if (button) button.disabled = false; }
  };
  const isLocalHost = /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(location.hostname);

  // ------------------------------------------------------------ session / navigation state
  let me = null;
  let config = { signupOpen: true };
  let pendingDeployTemplate = null;
  const installState = {};

  async function ensureMe() {
    if (me) return me;
    try {
      const [session, publicConfig] = await Promise.all([api("/api/session"), fetch("/api/public-config").then((r) => r.json()).catch(() => ({}))]);
      me = session;
      config = Object.assign(config, publicConfig);
      const admin = me.role === "PLATFORM_ADMIN";
      $("navAdminGroup").hidden = !admin;
      $("navUsers").hidden = !admin;
      $("navInvitations").hidden = !(admin && config.signupOpen === false);
    } catch (e) { /* not signed in */ }
    return me;
  }
  const isAdmin = () => Boolean(me && me.role === "PLATFORM_ADMIN");

  // ------------------------------------------------------------ History
  async function loadHistory() {
    const list = $("historyList");
    list.innerHTML = empty("Loading…");
    const items = await api("/api/history?limit=60");
    if (!items.length) { list.innerHTML = empty("Nothing generated yet. Create something in the AI Studio and it will appear here."); return; }
    list.innerHTML = items.map((item) => `
      <article class="xhist" data-id="${esc(item.id)}">
        <div class="xrow"><span class="xbadge ok">${esc(item.componentType)}</span>${item.templateId ? '<span class="xbadge">Saved</span>' : ""}<span class="xmuted">${esc(fmt(item.createdAt))}</span></div>
        <p>${esc(item.prompt)}</p>
        <div class="xrow"><button class="xbtn primary" data-open>Open in studio</button><button class="xbtn danger" data-delete>Delete</button></div>
      </article>`).join("");
    list.querySelectorAll("[data-open]").forEach((button) => button.addEventListener("click", () => busy(button, async () => {
      const id = button.closest("[data-id]").dataset.id;
      const entry = await api(`/api/history/${id}`);
      showPreview({ spec: entry.specification, preview: entry.preview, generationId: entry.id });
      location.hash = "#studio";
      toast("Opened from history");
    })));
    list.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", () => busy(button, async () => {
      await api(`/api/history/${button.closest("[data-id]").dataset.id}`, "DELETE");
      await loadHistory();
    })));
  }

  // ------------------------------------------------------------ Publishing (my designs)
  let previewDialog = null;
  async function previewDesign(id, title) {
    const result = await api(`/api/templates/${id}/preview`);
    if (!previewDialog) {
      previewDialog = document.createElement("dialog");
      previewDialog.className = "xdialog";
      previewDialog.innerHTML = '<header><b id="xpreviewTitle"></b><button class="xbtn" type="button" id="xpreviewClose">Close</button></header><iframe title="Design preview" sandbox="allow-scripts"></iframe>';
      document.body.appendChild(previewDialog);
      previewDialog.querySelector("#xpreviewClose").addEventListener("click", () => previewDialog.close());
      previewDialog.addEventListener("click", (event) => { if (event.target === previewDialog) previewDialog.close(); });
    }
    previewDialog.querySelector("#xpreviewTitle").textContent = title;
    previewDialog.querySelector("iframe").srcdoc = result.html;
    previewDialog.showModal();
  }

  let publishingFilter = "ALL";
  async function loadPublishing() {
    const panel = $("publishingPanel");
    const all = await api("/api/templates");
    const published = all.filter((t) => t.status === "PUBLISHED");
    const shown = all.filter((t) => publishingFilter === "ALL" || (publishingFilter === "PUBLISHED" ? t.status === "PUBLISHED" : t.status !== "PUBLISHED"));
    shown.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    panel.innerHTML = `
      <div class="xstats">
        <div class="xstat"><b>${all.length}</b><span>Saved designs</span></div>
        <div class="xstat"><b>${published.length}</b><span>Published (public)</span></div>
        <div class="xstat"><b>${all.length - published.length}</b><span>Private drafts</span></div>
      </div>
      <div class="xtoolbar">
        <select id="pubFilter" aria-label="Filter"><option value="ALL">All designs</option><option value="PUBLISHED">Published</option><option value="DRAFT">Drafts</option></select>
        <a class="xbtn primary" href="#studio">+ Create a design</a>
      </div>
      ${shown.length ? shown.map((t) => {
        const live = t.status === "PUBLISHED";
        const link = `${location.origin}/embed/${t.id}`;
        const iframe = `<iframe src="${link}" title="${esc(t.title)}" style="width:100%;border:0;min-height:480px" loading="lazy"></iframe>`;
        return `
        <article class="xpub" data-id="${esc(t.id)}" data-title="${esc(t.title)}">
          <div class="xrow"><b style="font-size:15px">${esc(t.title)}</b><span class="xbadge info">${esc(t.componentType)}</span>
            ${live ? '<span class="xbadge ok">Published</span>' : '<span class="xbadge">Draft · private</span>'}
            <span class="xmuted">created ${esc(fmtDate(t.createdAt))}</span></div>
          <div class="xrow">
            <button class="xbtn" data-preview>Preview</button>
            ${live ? '<button class="xbtn" data-unpublish>Unpublish</button>' : '<button class="xbtn primary" data-publish>Publish</button>'}
            <button class="xbtn" data-deploy>Deploy to my website</button>
            <button class="xbtn danger" data-delete>Delete</button>
          </div>
          ${live ? `<div class="xpub-links">
            <div class="xmuted"><b>Share link</b> (anyone with it can view the design)</div>
            <div class="xrow"><input class="xgrow" readonly value="${esc(link)}" aria-label="Share link"><button class="xbtn" data-copy-link>Copy link</button></div>
            <div class="xmuted"><b>Embed code</b> for any page</div>
            <div class="xrow"><input class="xgrow" readonly value="${esc(iframe)}" aria-label="Embed code"><button class="xbtn" data-copy-embed>Copy embed</button></div>
          </div>` : '<div class="xmuted">Only you can see this design. Publish it to get a share link and list it in the public gallery.</div>'}
        </article>`;
      }).join("") : empty(all.length ? "No designs match this filter." : "You have not saved any designs yet. Generate one in the AI Studio and press Save.")}`;

    $("pubFilter").value = publishingFilter;
    $("pubFilter").addEventListener("change", (event) => { publishingFilter = event.target.value; loadPublishing().catch((e) => toast(e.message)); });
    panel.querySelectorAll("[data-id]").forEach((card) => {
      const id = card.dataset.id;
      const on = (selector, handler) => card.querySelectorAll(selector).forEach((el) => el.addEventListener("click", () => busy(el, () => handler(el))));
      on("[data-preview]", () => previewDesign(id, card.dataset.title));
      on("[data-publish]", async () => { await api(`/api/templates/${id}/publish`, "POST"); toast("Published"); await loadPublishing(); });
      on("[data-unpublish]", async () => { await api(`/api/templates/${id}/unpublish`, "POST"); toast("Unpublished"); await loadPublishing(); });
      on("[data-delete]", async () => {
        if (!confirm(`Delete "${card.dataset.title}"? Websites using it will stop showing it.`)) return;
        await api(`/api/templates/${id}`, "DELETE"); toast("Deleted"); await loadPublishing();
      });
      on("[data-deploy]", async () => { pendingDeployTemplate = id; location.hash = "#websites"; });
      on("[data-copy-link]", () => copy(card.querySelectorAll(".xpub-links input")[0].value, "Share link"));
      on("[data-copy-embed]", () => copy(card.querySelectorAll(".xpub-links input")[1].value, "Embed code"));
    });
  }

  // ------------------------------------------------------------ Websites
  const verifyHelp = (site) => `
    <h3>Prove you own ${esc(site.domain)} (either way works)</h3>
    <div class="xmuted"><b>Option A - DNS record.</b> Add a TXT record at your domain provider:</div>
    <code class="xcode">Host:  ${esc(site.verification.dnsHost)}\nValue: ${esc(site.verification.dnsValue)}</code>
    <div class="xmuted"><b>Option B - meta tag.</b> Put this inside &lt;head&gt; of your home page and publish it:</div>
    <code class="xcode">${esc(site.verification.metaTag)}</code>
    <div class="xrow"><button class="xbtn primary" data-verify>Verify now</button><span class="xmuted">DNS changes can take a few minutes.</span></div>`;

  const stepper = (site) => {
    const installed = installState[site.id];
    const steps = [
      [site.local ? "Link local site" : "Verify ownership", site.verified ? "done" : "now"],
      ["Install the snippet", !site.verified ? "" : installed ? "done" : "now"],
      ["Place your designs", !site.verified ? "" : site.deployments.length ? "done" : installed ? "now" : ""],
    ];
    return `<div class="xsteps">${steps.map(([label, state], i) => `<div class="xstep ${state}"><i>${state === "done" ? "✓" : i + 1}</i>${label}</div>`).join("")}</div>`;
  };

  const deploymentRow = (dep) => `
    <div class="xdep" data-dep="${esc(dep.id)}">
      <div class="xrow"><b>${esc(dep.name)}</b>${dep.enabled ? '<span class="xbadge ok">Live</span>' : '<span class="xbadge">Paused</span>'}
        <span class="xmuted">${esc(dep.placement.pathPattern === "*" ? "all pages" : dep.placement.pathPattern)}</span></div>
      ${dep.placement.description ? `<div class="xmuted">“${esc(dep.placement.description)}”</div>` : ""}
      <div class="xrow">
        <input class="xgrow" data-selectors value="${esc(dep.placement.selectors.join(", "))}" aria-label="CSS selectors">
        <select data-position aria-label="Position">${["before", "after", "prepend", "append"].map((p) => `<option value="${p}"${p === dep.placement.position ? " selected" : ""}>${p}</option>`).join("")}</select>
        <input data-path value="${esc(dep.placement.pathPattern)}" size="10" aria-label="Page path">
      </div>
      <div class="xrow"><button class="xbtn" data-save-dep>Save placement</button><button class="xbtn" data-toggle>${dep.enabled ? "Pause" : "Resume"}</button><button class="xbtn danger" data-remove-dep>Remove</button></div>
    </div>`;

  const siteCard = (site, templates, preselect) => `
    <article class="xcard" data-site="${esc(site.id)}">
      <div class="xrow"><h2>${esc(site.domain)}</h2>${site.local ? '<span class="xbadge info">Local development</span>' : site.verified ? `<span class="xbadge ok">Verified${site.verifiedVia ? ` via ${esc(site.verifiedVia)}` : ""}</span>` : '<span class="xbadge">Not verified</span>'}
        <span style="flex:1"></span><button class="xbtn danger" data-remove-site>Unlink</button></div>
      ${stepper(site)}
      ${site.verified ? `
        <h3>Install the snippet (once, just before &lt;/body&gt; on your site)</h3>
        <code class="xcode">${esc(site.snippet)}</code>
        ${site.local ? `<p class="xmuted" style="margin:4px 0 8px">This is a site running on your own computer, so it is linked without verification and the server cannot check the install for you. Paste the snippet into a page served at <b>${esc(site.domain)}</b>, reload it, and the design appears where you placed it. Keep WebCraft running while you test. The snippet must point to an address your browser can open (here: <b>${esc(location.origin)}</b>).</p>` : ""}
        <div class="xrow"><button class="xbtn" data-copy-snippet>Copy snippet</button>${site.local ? "" : `<button class="xbtn" data-check-install>Check installation</button>
          ${installState[site.id] === true ? '<span class="xbadge ok">Found on your site</span>' : installState[site.id] === false ? '<span class="xbadge">Not found yet</span>' : ""}`}</div>
        <h3>Choose a design and describe where it goes</h3>
        ${templates.length ? `
          <div class="xrow"><select data-template aria-label="Saved design">${templates.map((t) => `<option value="${esc(t.id)}"${t.id === preselect ? " selected" : ""}>${esc(t.title)} (${esc(t.componentType)})</option>`).join("")}</select>
          <input data-path-new class="xgrow" placeholder="Which pages? Default: all  ·  e.g. /  or  /blog/*" aria-label="Pages"></div>
          <textarea data-describe placeholder="Where should it appear? e.g. “Right below the header”, “above the footer”, “at the top of the pricing section”, or a selector like #contact"></textarea>
          <div class="xrow"><button class="xbtn primary" data-deploy>Deploy to this site</button></div>` : '<div class="xmuted">Save a design in the <a href="#studio">AI Studio</a> first, then come back to deploy it.</div>'}
        <h3>Deployments on this site</h3>
        ${site.deployments.length ? site.deployments.map(deploymentRow).join("") : '<div class="xmuted">Nothing deployed yet.</div>'}` : verifyHelp(site)}
    </article>`;

  async function loadWebsites() {
    const panel = $("websitesPanel");
    const [sites, templates] = await Promise.all([api("/api/sites"), api("/api/templates")]);
    const preselect = pendingDeployTemplate; pendingDeployTemplate = null;
    panel.innerHTML = `
      ${isLocalHost ? `<div class="xwarn"><b>Testing on your computer:</b> sites running here (for example <code>localhost:5173</code> or <code>127.0.0.1:8080</code>) can be linked right away and will show your designs while WebCraft is running.
        A website that is live on the internet cannot reach <code>${esc(location.host)}</code>, so for that you first need a public address for WebCraft (host it online or use a tunnel, then set <code>APP_BASE_URL</code>) and a domain you own, verified below.</div>` : ""}
      <div class="xcard">
        <h2>How it works</h2>
        <p class="xmuted" style="margin:0">1. Link your website and prove you own it (a site on your own computer links instantly). 2. Paste one line of code on your site. 3. Pick a saved design and describe where it should appear. Your site then shows the design, and later edits to the design appear automatically.</p>
      </div>
      <div class="xcard">
        <h2>Link a website</h2><p class="xmuted" style="margin:0 0 12px">Enter the domain of the site you want to add designs to, for example <b>mycompany.com</b>${config.localSites ? ", or a site running on this computer such as <b>localhost:5173</b>" : ""}.</p>
        <form class="xrow" id="addSiteForm"><input class="xgrow" id="siteDomain" placeholder="${config.localSites ? "yourcompany.com   or   localhost:5173" : "yourcompany.com"}" required aria-label="Website domain"><button class="xbtn primary" type="submit">Link website</button></form>
      </div>${sites.length ? sites.map((site) => siteCard(site, templates, preselect)).join("") : empty("No websites linked yet.")}`;

    $("addSiteForm").addEventListener("submit", (event) => {
      event.preventDefault();
      busy(event.submitter, async () => { await api("/api/sites", "POST", { domain: $("siteDomain").value }); await loadWebsites(); });
    });
    panel.querySelectorAll("[data-site]").forEach((card) => {
      const id = card.dataset.site;
      const site = sites.find((candidate) => candidate.id === id);
      const on = (selector, handler) => card.querySelectorAll(selector).forEach((el) => el.addEventListener("click", () => busy(el, () => handler(el))));
      on("[data-remove-site]", async () => { if (!confirm(`Unlink ${site.domain}? Its deployments will stop appearing.`)) return; await api(`/api/sites/${id}`, "DELETE"); await loadWebsites(); });
      on("[data-verify]", async () => {
        const result = await api(`/api/sites/${id}/verify`, "POST");
        toast(result.message);
        await loadWebsites();
      });
      on("[data-copy-snippet]", () => copy(site.snippet, "Snippet"));
      on("[data-check-install]", async () => {
        const result = await api(`/api/sites/${id}/check-install`, "POST");
        installState[id] = result.installed;
        toast(result.message);
        await loadWebsites();
      });
      on("[data-deploy]", async () => {
        const body = {
          templateId: card.querySelector("[data-template]").value,
          description: card.querySelector("[data-describe]").value,
          pathPattern: card.querySelector("[data-path-new]").value.trim() || "*",
        };
        const dep = await api(`/api/sites/${id}/deployments`, "POST", body);
        toast(`Placed ${dep.placement.position} “${dep.placement.selectors[0]}”`);
        await loadWebsites();
      });
      card.querySelectorAll("[data-dep]").forEach((row) => {
        const depId = row.dataset.dep;
        const onRow = (selector, handler) => row.querySelectorAll(selector).forEach((el) => el.addEventListener("click", () => busy(el, () => handler(el))));
        const current = site.deployments.find((d) => d.id === depId);
        onRow("[data-save-dep]", async () => {
          await api(`/api/deployments/${depId}`, "PUT", {
            selectors: row.querySelector("[data-selectors]").value.split(",").map((value) => value.trim()).filter(Boolean),
            position: row.querySelector("[data-position]").value,
            pathPattern: row.querySelector("[data-path]").value.trim() || "*",
          });
          toast("Placement saved");
          await loadWebsites();
        });
        onRow("[data-toggle]", async () => { await api(`/api/deployments/${depId}`, "PUT", { enabled: !current.enabled }); await loadWebsites(); });
        onRow("[data-remove-dep]", async () => { await api(`/api/deployments/${depId}`, "DELETE"); await loadWebsites(); });
      });
    });
  }

  // ------------------------------------------------------------ Users (administrator)
  let userSearch = "";
  let userFilter = "ALL";
  async function loadUsers() {
    const panel = $("usersPanel");
    const users = await api("/api/admin/users");
    const regular = users.filter((u) => u.role !== "PLATFORM_ADMIN");
    const weekAgo = Date.now() - 7 * 864e5;
    const shown = users.filter((u) => {
      const matches = !userSearch || `${u.name} ${u.email}`.toLowerCase().includes(userSearch.toLowerCase());
      const status = userFilter === "ALL" || (userFilter === "SUSPENDED" ? u.status === "SUSPENDED" : u.status === "ACTIVE");
      return matches && status;
    });
    panel.innerHTML = `
      <div class="xstats">
        <div class="xstat"><b>${regular.length}</b><span>Users</span></div>
        <div class="xstat"><b>${regular.filter((u) => u.status === "ACTIVE").length}</b><span>Active</span></div>
        <div class="xstat"><b>${regular.filter((u) => u.status === "SUSPENDED").length}</b><span>Suspended</span></div>
        <div class="xstat"><b>${regular.filter((u) => new Date(u.createdAt).getTime() > weekAgo).length}</b><span>New this week</span></div>
        <div class="xstat"><b>${regular.reduce((sum, u) => sum + u.published, 0)}</b><span>Published designs</span></div>
      </div>
      <div class="xtoolbar">
        <input id="userSearch" type="search" placeholder="Search by name or email" value="${esc(userSearch)}" aria-label="Search users">
        <select id="userFilter" aria-label="Status"><option value="ALL">All statuses</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option></select>
      </div>
      <div class="xcard xscroll" style="padding:8px 10px">
        ${shown.length ? `<table class="xtable"><thead><tr><th>User</th><th>Status</th><th>Joined</th><th>Last sign-in</th><th>Designs</th><th>Published</th><th>Sites</th><th>Credits</th><th></th></tr></thead><tbody>
          ${shown.map((u) => `<tr data-user="${esc(u.id)}" data-email="${esc(u.email)}">
            <td class="xuser"><b>${esc(u.name)}</b><span>${esc(u.email)}</span></td>
            <td>${u.role === "PLATFORM_ADMIN" ? '<span class="xbadge info">Administrator</span>' : u.status === "ACTIVE" ? '<span class="xbadge ok">Active</span>' : '<span class="xbadge bad">Suspended</span>'}</td>
            <td>${esc(fmtDate(u.createdAt))}</td><td>${u.lastSignInAt ? esc(fmt(u.lastSignInAt)) : '<span class="xmuted">-</span>'}</td>
            <td>${u.designs}</td><td>${u.published}</td><td>${u.sites}</td><td>${u.creditsUsed}</td>
            <td>${u.role === "PLATFORM_ADMIN" ? "" : `<div class="xrow" style="flex-wrap:nowrap">${u.status === "ACTIVE" ? '<button class="xbtn" data-suspend>Suspend</button>' : '<button class="xbtn" data-reactivate>Reactivate</button>'}<button class="xbtn danger" data-remove>Delete</button></div>`}</td>
          </tr>`).join("")}</tbody></table>` : '<div class="xmuted" style="padding:14px">No users match.</div>'}
      </div>
      <p class="xmuted">${config.signupOpen === false ? "Sign-up is by invitation only." : "Anyone with a verified Google account can sign up."} Last sign-in is approximate: it shows the newest login session still on record.</p>`;

    $("userFilter").value = userFilter;
    $("userFilter").addEventListener("change", (event) => { userFilter = event.target.value; loadUsers().catch((e) => toast(e.message)); });
    let timer = null;
    $("userSearch").addEventListener("input", (event) => {
      userSearch = event.target.value;
      clearTimeout(timer);
      timer = setTimeout(() => loadUsers().then(() => { const box = $("userSearch"); box.focus(); box.setSelectionRange(box.value.length, box.value.length); }).catch((e) => toast(e.message)), 300);
    });
    panel.querySelectorAll("[data-user]").forEach((row) => {
      const id = row.dataset.user;
      const email = row.dataset.email;
      const on = (selector, handler) => row.querySelectorAll(selector).forEach((el) => el.addEventListener("click", () => busy(el, () => handler(el))));
      on("[data-suspend]", async () => {
        if (!confirm(`Suspend ${email}? They will be signed out everywhere and cannot sign in until you reactivate them.`)) return;
        await api(`/api/admin/users/${id}/suspend`, "POST"); toast("User suspended"); await loadUsers();
      });
      on("[data-reactivate]", async () => { await api(`/api/admin/users/${id}/reactivate`, "POST"); toast("User reactivated"); await loadUsers(); });
      on("[data-remove]", async () => {
        if (prompt(`This permanently deletes ${email} and ALL their designs, history and websites.\nType DELETE to confirm.`) !== "DELETE") return;
        await api(`/api/admin/users/${id}`, "DELETE"); toast("User deleted"); await loadUsers();
      });
    });
  }

  // ------------------------------------------------------------ Account
  async function loadAccount() {
    const panel = $("accountPanel");
    const [profile, usage] = await Promise.all([api("/api/session"), api("/api/usage")]);
    const initials = (profile.name || profile.email).split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
    const admin = profile.role === "PLATFORM_ADMIN";
    panel.innerHTML = `
      <div class="xaccount">
        <div class="xcard">
          <div class="xrow"><div class="xavatar">${esc(initials)}</div>
            <div><h2 style="margin:0">${esc(profile.name)}</h2><div class="xmuted">${esc(profile.email)}</div>
            <div style="margin-top:6px">${admin ? '<span class="xbadge info">Administrator</span>' : '<span class="xbadge ok">Standard user</span>'}</div></div></div>
          ${profile.createdAt ? `<p class="xmuted" style="margin-top:14px">Member since ${esc(fmtDate(profile.createdAt))}</p>` : ""}
        </div>
        <div class="xcard">
          <h2>Usage</h2>
          <div class="xstats" style="margin:12px 0 0">
            <div class="xstat"><b>${usage.creditsUsed}${usage.creditLimit ? ` / ${usage.creditLimit}` : ""}</b><span>Credits used</span></div>
            <div class="xstat"><b>${usage.generations}</b><span>Generations</span></div>
          </div>
          <p class="xmuted" style="margin-top:12px">${usage.creditLimit ? `${usage.creditsRemaining} credits remaining.` : "No credit limit on this account."} Each AI generation or design edit uses 1 credit.</p>
        </div>
        <div class="xcard">
          <h2>Security</h2>
          <p class="xmuted">Signed in with ${admin ? "the administrator password" : "Google"}. If you used a shared computer, end every active session.</p>
          <div class="xrow"><button class="xbtn" id="signOutEverywhere">Sign out on all devices</button></div>
        </div>
        <div class="xcard">
          <h2>Your data</h2>
          ${admin ? '<p class="xmuted">The administrator account cannot be deleted from the app.</p>' : `
          <p class="xmuted">Download everything we store about you (designs, history, websites, usage) and permanently delete your account. This cannot be undone.</p>
          <div class="xrow"><button class="xbtn danger" id="deleteAccount">Download my data and delete my account</button></div>`}
        </div>
      </div>`;
    $("signOutEverywhere").addEventListener("click", (event) => busy(event.currentTarget, async () => {
      await api("/api/logout-all", "POST");
      toast("Signed out everywhere");
      $("logout").click();
    }));
    const del = $("deleteAccount");
    if (del) del.addEventListener("click", () => busy(del, async () => {
      if (prompt("This permanently deletes your account and all its data.\nType DELETE to confirm.") !== "DELETE") return;
      const result = await api("/api/account/export-delete", "POST");
      const blob = new Blob([JSON.stringify(result.exported, null, 2)], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "webcraft-my-data.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      toast("Account deleted");
      $("logout").click();
    }));
  }

  // ------------------------------------------------------------ Invitations (admin, invite-only mode)
  async function loadInvitations() {
    const panel = $("invitationsPanel");
    const items = await api("/api/invitations");
    panel.innerHTML = `
      <div class="xcard">
        <h2>Invite someone</h2>
        <form class="xrow" id="inviteForm"><input class="xgrow" id="inviteEmail" type="email" placeholder="their Google account email" required aria-label="Email to invite"><button class="xbtn primary" type="submit">Create invitation</button></form>
        <div id="inviteResult"></div>
      </div>
      <div class="xcard"><h2>All invitations</h2>${items.length ? items.map((item) => `
        <div class="xrow" style="padding:8px 0;border-top:1px solid var(--line)" data-invite="${esc(item.id)}">
          <b class="xgrow">${esc(item.email)}</b><span class="xbadge${item.status === "ACCEPTED" ? " ok" : ""}">${esc(item.status)}</span>
          <span class="xmuted">expires ${esc(fmt(item.expiresAt))}</span>
          ${item.status === "PENDING" ? '<button class="xbtn danger" data-revoke>Revoke</button>' : ""}
        </div>`).join("") : '<div class="xmuted">No invitations yet.</div>'}</div>`;
    $("inviteForm").addEventListener("submit", (event) => {
      event.preventDefault();
      busy(event.submitter, async () => {
        const created = await api("/api/invitations", "POST", { email: $("inviteEmail").value });
        await loadInvitations();
        $("inviteResult").innerHTML = `<p class="xmuted">${created.emailSent ? "Email sent. " : "Email delivery is not configured, so share this link yourself. "}Single use, valid 7 days:</p><code class="xcode">${esc(created.link)}</code><button class="xbtn" id="copyInvite">Copy link</button>`;
        $("copyInvite").addEventListener("click", () => copy(created.link, "Invitation link"));
      });
    });
    panel.querySelectorAll("[data-revoke]").forEach((button) => button.addEventListener("click", () => busy(button, async () => {
      await api(`/api/invitations/${button.closest("[data-invite]").dataset.invite}/revoke`, "POST");
      await loadInvitations();
    })));
  }

  window.WebCraftExtras = {
    async onNavigate(view) {
      await ensureMe();
      try {
        if (view === "history") await loadHistory();
        if (view === "publishing") await loadPublishing();
        if (view === "websites") await loadWebsites();
        if (view === "account") await loadAccount();
        if (view === "users") {
          if (!isAdmin()) { $("usersPanel").innerHTML = empty("Only the platform administrator can manage users."); return; }
          await loadUsers();
        }
        if (view === "invitations") {
          if (!isAdmin()) { $("invitationsPanel").innerHTML = empty("Only the platform administrator can manage invitations."); return; }
          await loadInvitations();
        }
      } catch (error) { toast(error.message); }
    },
    reset() {
      me = null;
      for (const id of ["navAdminGroup", "navUsers", "navInvitations"]) { const el = $(id); if (el) el.hidden = true; }
    },
  };
})();
