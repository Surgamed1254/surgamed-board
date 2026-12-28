/* SurgaMed board: dark mode (Dec 28, 2026). Load in <head> of every CRM page so the page never flashes white.
   Choice is kept per device: "light", "dark" or "auto" (follows the phone/computer setting). Toggle in the top menu. */
(function () {
  var KEY = "sm.theme";
  function pref() { try { return localStorage.getItem(KEY) || "auto"; } catch (e) { return "auto"; } }
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function isDark(p) { return p === "dark" || (p === "auto" && mq && mq.matches); }
  function apply() {
    var p = pref(), d = isDark(p);
    document.documentElement.setAttribute("data-theme", d ? "dark" : "light");
    document.documentElement.style.colorScheme = d ? "dark" : "light";
    var m = document.querySelector('meta[name="theme-color"]');
    if (!m) { m = document.createElement("meta"); m.name = "theme-color"; (document.head || document.documentElement).appendChild(m); }
    m.content = d ? "#0b1220" : "#1f4e78";
    var b = document.getElementById("themeBtn");
    if (b) { b.textContent = p === "dark" ? "🌙 Dark" : p === "light" ? "☀️ Light" : "🌓 Auto"; b.title = "Theme: " + p + " — tap to switch (Auto follows your device)"; }
  }
  apply();
  if (mq && mq.addEventListener) mq.addEventListener("change", apply);

  var css = [
    'html[data-theme="dark"]{--b:#16324f;--bg:#0b1220;--line:#243244;--mut:#94a3b8;--red:#f87171;--amb:#fbbf24;--grn:#4ade80;--acc:#f0479a;--card:#111a2b;--card2:#16223a;--ink:#e5edf7}',
    'html[data-theme="dark"] body{background:var(--bg)!important;color:var(--ink)!important}',
    'html[data-theme="dark"] header{background:#0f1b2d!important;border-bottom:1px solid var(--line)}',
    'html[data-theme="dark"] header a.on{background:#e5edf7!important;color:#0f1b2d!important}',
    // cards, bars, drawers, popups
    'html[data-theme="dark"] .ctl,html[data-theme="dark"] .box,html[data-theme="dark"] .stat,html[data-theme="dark"] .drw,html[data-theme="dark"] .card,html[data-theme="dark"] .col,html[data-theme="dark"] .panel,html[data-theme="dark"] .modal,html[data-theme="dark"] .pick,html[data-theme="dark"] .sug,html[data-theme="dark"] .menu,html[data-theme="dark"] .dropdown{background:var(--card)!important;color:var(--ink)!important;border-color:var(--line)!important}',
    'html[data-theme="dark"] [style*="background:#fff"],html[data-theme="dark"] [style*="background: #fff"],html[data-theme="dark"] [style*="background:white"],html[data-theme="dark"] [style*="background:#ffffff"],html[data-theme="dark"] [style*="background-color:#fff"],html[data-theme="dark"] [style*="background:var(--card,#fff)"]{background:var(--card)!important;color:var(--ink)}',
    'html[data-theme="dark"] [style*="background:#f8fafc"],html[data-theme="dark"] [style*="background:#f1f5f9"],html[data-theme="dark"] [style*="background:#f4f6f9"],html[data-theme="dark"] [style*="background:#f9fafb"],html[data-theme="dark"] [style*="background:#fafafa"]{background:var(--card2)!important}',
    'html[data-theme="dark"] [style*="background:#eff6ff"],html[data-theme="dark"] [style*="background:#eef4ff"]{background:#13284a!important}',
    'html[data-theme="dark"] [style*="background:#ecfdf5"],html[data-theme="dark"] [style*="background:#e7f6ee"],html[data-theme="dark"] [style*="background:#f0fdf4"]{background:#0f2e22!important}',
    'html[data-theme="dark"] [style*="background:#fde8e8"],html[data-theme="dark"] [style*="background:#fef2f2"]{background:#3a1717!important}',
    'html[data-theme="dark"] [style*="background:#fffbeb"],html[data-theme="dark"] [style*="background:#fef3c7"]{background:#3a2c0c!important}',
    'html[data-theme="dark"] [style*="color:#1a2330"],html[data-theme="dark"] [style*="color:#0f172a"],html[data-theme="dark"] [style*="color:#111"]{color:var(--ink)!important}',
    'html[data-theme="dark"] [style*="border:1px solid #e2e8f0"],html[data-theme="dark"] [style*="border:1px solid #cbd5e1"],html[data-theme="dark"] [style*="border-top:1px solid"],html[data-theme="dark"] [style*="border-bottom:1px solid"]{border-color:var(--line)!important}',
    // tables
    'html[data-theme="dark"] th{color:var(--mut)!important;border-color:var(--line)!important;background:var(--card)}',
    'html[data-theme="dark"] td{border-color:var(--line)!important}',
    'html[data-theme="dark"] tr.click:hover td,html[data-theme="dark"] tbody tr:hover td{background:#16243b!important}',
    'html[data-theme="dark"] tr.partial td{background:#0e1626!important;color:#8ea0b8}',
    // form fields and buttons
    'html[data-theme="dark"] input,html[data-theme="dark"] select,html[data-theme="dark"] textarea{background:#0e1828!important;color:var(--ink)!important;border-color:#33465f!important}',
    'html[data-theme="dark"] input::placeholder,html[data-theme="dark"] textarea::placeholder{color:#6b7c93}',
    'html[data-theme="dark"] .btn{background:#17243a;color:var(--ink);border-color:#33465f}',
    'html[data-theme="dark"] .btn:hover{background:#1d2e49}',
    'html[data-theme="dark"] .btn.pri{background:#2563eb;border-color:#2563eb;color:#fff}',
    'html[data-theme="dark"] .btn.acc{background:var(--acc);border-color:var(--acc);color:#fff}',
    'html[data-theme="dark"] .tab{background:#17243a;color:var(--ink);border-color:#33465f}',
    'html[data-theme="dark"] .tab.on{background:#e5edf7;color:#0f1b2d}',
    // pills and small labels
    'html[data-theme="dark"] .pill{background:#13284a;color:#93c5fd}',
    'html[data-theme="dark"] .pill.paid{background:#0f2e22;color:#4ade80}',
    'html[data-theme="dark"] .pill.due{background:#3a1717;color:#fca5a5}',
    'html[data-theme="dark"] .pill.gray{background:#1c2a40;color:#a5b4c8}',
    'html[data-theme="dark"] .res.warn{background:#3a2c0c!important;color:#fde68a}',
    'html[data-theme="dark"] .res.ok,html[data-theme="dark"] .res.good{background:#0f2e22!important;color:#bbf7d0}',
    'html[data-theme="dark"] .res.bad,html[data-theme="dark"] .res.err{background:#3a1717!important;color:#fecaca}',
    'html[data-theme="dark"] a{color:#7cb6ff}',
    'html[data-theme="dark"] header a{color:#fff}',
    'html[data-theme="dark"] .ov{background:rgba(0,0,0,.6)!important}',
    'html[data-theme="dark"] img{filter:none}',
    'html[data-theme="dark"] iframe{background:#fff}', // emails keep their own white background
    'html[data-theme="dark"] ::-webkit-scrollbar{background:#0b1220}html[data-theme="dark"] ::-webkit-scrollbar-thumb{background:#2a3a52;border-radius:6px}',
    'html[data-theme="dark"] thead th,html[data-theme="dark"] #main .box > table thead th{background:var(--card)!important}',
    'html[data-theme="dark"] .nophoto{background:#1c2a40!important;color:#8ea0b8!important}',
    'html[data-theme="dark"] .hold{background:#3a2c0c!important;color:#fbbf24!important}',
    'html[data-theme="dark"] .ok{color:#4ade80}',
    '#themeBtn{white-space:nowrap}'
  ].join("\n");
  var st = document.createElement("style"); st.id = "smTheme"; st.textContent = css;
  (document.head || document.documentElement).appendChild(st);

  function addButton() {
    if (document.getElementById("themeBtn")) return true;
    var h = document.querySelector("header"); if (!h) return false;
    var b = document.createElement("button"); b.id = "themeBtn"; b.type = "button";
    b.onclick = function () { var p = pref(), n = p === "auto" ? "dark" : p === "dark" ? "light" : "auto"; try { localStorage.setItem(KEY, n); } catch (e) { } apply(); };
    h.appendChild(b); apply(); return true;
  }
  // pages redraw their top menu; put the button back whenever it disappears
  function boot() { addButton(); var t = 0; new MutationObserver(function () { if (t) return; t = setTimeout(function () { t = 0; addButton(); }, 150); }).observe(document.body || document.documentElement, { childList: true, subtree: true }); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  window.SMTHEME = { set: function (p) { try { localStorage.setItem(KEY, p); } catch (e) { } apply(); }, get: pref };
})();
