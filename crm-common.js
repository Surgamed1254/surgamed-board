/* SurgaMed CRM — shared sign-in, menu and helpers for today / customers / inventory / invoices pages.
   Needs supabase-js loaded first. Added Dec 17, 2026 (see crm/ROLLBACK.md to undo). */
window.CRM = (function () {
  const SB_URL = "https://ecjemcrpbzeocoiwslcu.supabase.co";
  const SB_KEY = "sb_publishable_GhYb1dkRQKdH5oimsnhaYA_A8QYT3Yq";
  const sb = supabase.createClient(SB_URL, SB_KEY);
  const NAV = [["today.html", "Today"], ["pipeline.html", "Pipeline"], ["customers.html", "Customers"], ["inventory.html", "Inventory"], ["holds.html", "Holds"], ["setaside.html", "Set aside"], ["sharedcarts.html", "Customer carts"], ["invoices.html", "Invoices"], ["orders.html", "Pick list & orders"], ["import.html", "Import"], ["leads.html", "Lead Board"]];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n, cur) => n == null || n === "" ? "" : (cur && cur !== "USD" ? cur + " " : "$") + Number(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const pad = n => String(n).padStart(2, "0");
  const today = () => { const d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); const t = new Date(y, m - 1, d + n); return t.getFullYear() + "-" + pad(t.getMonth() + 1) + "-" + pad(t.getDate()); };
  // a date with no time ("2026-11-02") is a calendar day, not UTC midnight
  const dshort = t => { if (!t) return ""; const m = String(t).match(/^(\d{4})-(\d{2})-(\d{2})$/); const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(t); return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "2-digit" }); };
  const daysSince = t => t ? Math.floor((Date.now() - new Date(t)) / 864e5) : null;
  function uomFmt(raw){let s=String(raw||"").toUpperCase().replace(/\s+/g,"");if(!s||s==="-"||s==="/-")return"";
  s=s.replace(/OPENBOX|OPENBX/,"OPEN BX").replace(/BOX/g,"BX").replace(/EACH/g,"EA").replace(/CASE/g,"CS").replace(/PACK|PKG/g,"PK");
  let m=s.match(/^(\d+)\/(BX|EA|CS|PK)$/);if(m)s=m[2]+"/"+m[1];
  s=s.replace(/\/-$/,"").replace(/^(BX|CS|PK)(\d+)$/,"$1/$2").replace(/^EA(\/1){1,2}$/,"EA");return s;}
  function toast(m) { let t = document.getElementById("crm-toast"); if (!t) { t = document.createElement("div"); t.id = "crm-toast"; document.body.appendChild(t); } t.textContent = m; t.style.display = "block"; clearTimeout(toast.h); toast.h = setTimeout(() => t.style.display = "none", 3000); }
  function header(title, active) {
    const h = document.querySelector("header");
    h.innerHTML = `<h1>${esc(title)}</h1>${NAV.map(([href, label]) => `<a href="${href}" class="${href === active ? "on" : ""}">${label}</a>`).join("")}<button id="crm-install" style="display:none">Install app</button><span id="who" style="font-size:12px;opacity:.85;margin-left:auto"></span>`;
  }
  // Installable app (PWA)
  let deferred = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; const b = document.getElementById("crm-install"); if (b) { b.style.display = ""; b.onclick = async () => { deferred.prompt(); await deferred.userChoice; deferred = null; b.style.display = "none"; }; } });
  // Pinned top: measure the menu and filter bar so the filter bar and table headings sit right under them (see crm.css)
  function pinSizes() { const h = document.querySelector("header"), c = document.querySelector(".ctl"); const r = document.documentElement.style;
    r.setProperty("--hdrH", (h ? h.offsetHeight : 0) + "px"); r.setProperty("--ctlH", (c && getComputedStyle(c).position === "sticky" ? c.offsetHeight : 0) + "px"); }
  window.addEventListener("load", pinSizes); window.addEventListener("resize", pinSizes); setTimeout(pinSizes, 50); setTimeout(pinSizes, 600);
  if (window.ResizeObserver) { const ro = new ResizeObserver(pinSizes); const watch = () => { const h = document.querySelector("header"), c = document.querySelector(".ctl"); if (h) ro.observe(h); if (c) ro.observe(c); }; window.addEventListener("load", watch); setTimeout(watch, 60); }
  // Phone layout: keep the current page's tab in view in the swipeable menu
  function showActiveTab() { const h = document.querySelector("header"); const on = h && h.querySelector("a.on"); if (on && h.scrollWidth > h.clientWidth) h.scrollLeft = Math.max(0, on.offsetLeft - 90); }
  window.addEventListener("load", showActiveTab); setTimeout(showActiveTab, 300);
  // Phone layout: label each table cell with its column name so rows can show as cards (see crm.css)
  function labelTables() { document.querySelectorAll("table").forEach(t => { const hs = [...t.querySelectorAll("thead th")].map(th => th.textContent.trim()); if (!hs.length) return; t.querySelectorAll("tbody tr").forEach(tr => { let k = 0; [...tr.children].forEach(td => { if (!td.hasAttribute("data-label")) td.setAttribute("data-label", hs[k] || ""); k += +(td.getAttribute("colspan") || 1); }); }); }); }
  let lblT = 0; new MutationObserver(() => { if (lblT) return; lblT = requestAnimationFrame(() => { lblT = 0; labelTables(); }); }).observe(document.documentElement, { childList: true, subtree: true });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  function gate(main, msg) {
    main.innerHTML = `<div style="text-align:center;padding:40px"><p>${esc(msg || "Sign in with your SurgaMed Microsoft account to continue.")}</p><button class="btn pri" id="ms">Sign in with Microsoft</button></div>`;
    document.getElementById("ms").onclick = () => sb.auth.signInWithOAuth({ provider: "azure", options: { scopes: "openid profile email", redirectTo: location.origin + location.pathname } });
  }
  async function start(main) {
    const { data: { session } } = await sb.auth.getSession(); if (!session) { gate(main); return null; }
    const ME = (session.user.email || "").toLowerCase();
    if (!ME.endsWith("@surgamed.com")) { await sb.auth.signOut(); gate(main, "The account " + ME + " is not authorised for this page."); return null; }
    const { data: reps } = await sb.from("reps").select("id,name,email,role").is("deleted_at", null).order("name");
    const REPS = (reps || []).filter(r => r.email && !/^(orders|ari\.inventory)@/.test(r.email));
    const MYREP = REPS.find(r => (r.email || "").toLowerCase() === ME) || null;
    const isMgr = (MYREP && MYREP.role === "owner") || ["mweinreb@surgamed.com", "sgluck@surgamed.com"].includes(ME) || (ME === "orders@surgamed.com" && !!(window.__sgFull && window.__sgFull()));
    const w = document.getElementById("who"); if (w) w.textContent = MYREP ? MYREP.name : ME;
    if (window.CRM) Object.assign(window.CRM, { ME, MYREP, isMgr });
    return { ME, MYREP, REPS, isMgr };
  }
  return { sb, esc, uomFmt, money, today, addDays, dshort, daysSince, toast, header, start };
})();
