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
    'html[data-theme="dark"]{--b:#16324f;--bg:#0b1220;--line:#3a4d66;--mut:#b6c3d4;--red:#fca5a5;--amb:#fcd34d;--grn:#6ee7a0;--acc:#f0479a;--card:#141f33;--card2:#1b2942;--ink:#f1f5fb}',
    'html[data-theme="dark"] body{-webkit-font-smoothing:antialiased}',
    'html[data-theme="dark"] .mut,html[data-theme="dark"] .empty{color:var(--mut)!important}',
    'html[data-theme="dark"] .late{color:#fca5a5!important}html[data-theme="dark"] .soon{color:#fcd34d!important}',
    // inline text colours written for a white page -> readable on dark
    'html[data-theme="dark"] [style*="color:#5a6b7b"],html[data-theme="dark"] [style*="color:#64748b"],html[data-theme="dark"] [style*="color:#8794a1"],html[data-theme="dark"] [style*="color:#7b8a99"],html[data-theme="dark"] [style*="color:#9aa7b4"],html[data-theme="dark"] [style*="color:#475569"],html[data-theme="dark"] [style*="color:#555"],html[data-theme="dark"] [style*="color:#666"]{color:var(--mut)!important}',
    'html[data-theme="dark"] [style*="color:#16202c"],html[data-theme="dark"] [style*="color:#16324f"],html[data-theme="dark"] [style*="color:#334155"],html[data-theme="dark"] [style*="color:#1e293b"],html[data-theme="dark"] [style*="color:#000"]{color:var(--ink)!important}',
    'html[data-theme="dark"] [style*="color:#c0392b"],html[data-theme="dark"] [style*="color:#b91c1c"],html[data-theme="dark"] [style*="color:#dc2626"],html[data-theme="dark"] [style*="color:#991b1b"]{color:#fca5a5!important}',
    'html[data-theme="dark"] [style*="color:#9a5b14"],html[data-theme="dark"] [style*="color:#b45309"],html[data-theme="dark"] [style*="color:#92400e"],html[data-theme="dark"] [style*="color:#854d0e"],html[data-theme="dark"] [style*="color:#d97706"]{color:#fcd34d!important}',
    'html[data-theme="dark"] [style*="color:#1d7a3f"],html[data-theme="dark"] [style*="color:#15803d"],html[data-theme="dark"] [style*="color:#166534"],html[data-theme="dark"] [style*="color:#16a34a"]{color:#6ee7a0!important}',
    'html[data-theme="dark"] [style*="color:#0b66c3"],html[data-theme="dark"] [style*="color:#185fa5"],html[data-theme="dark"] [style*="color:#0b4ea8"],html[data-theme="dark"] [style*="color:#1d4ed8"],html[data-theme="dark"] [style*="color:#4f46e5"],html[data-theme="dark"] [style*="color:#2563eb"],html[data-theme="dark"] [style*="color:#1f4e78"]{color:#93c5fd!important}',
    // more light panel backgrounds -> dark equivalents
    'html[data-theme="dark"] [style*="background:#f7f9fb"],html[data-theme="dark"] [style*="background:#f0f3f6"],html[data-theme="dark"] [style*="background:#eef1f5"],html[data-theme="dark"] [style*="background:#e8eef5"],html[data-theme="dark"] [style*="background:#eef2f7"],html[data-theme="dark"] [style*="background:#f7fbff"],html[data-theme="dark"] [style*="background:#fafcff"]{background:var(--card2)!important;color:var(--ink)}',
    'html[data-theme="dark"] [style*="background:#e2efff"]{background:#13284a!important;color:var(--ink)}',
    'html[data-theme="dark"] [style*="background:#dcfce7"],html[data-theme="dark"] [style*="background:#e8f5ec"],html[data-theme="dark"] [style*="background:#f2fbf9"]{background:#0f2e22!important;color:#d1fae5}',
    'html[data-theme="dark"] [style*="background:#fff4e5"],html[data-theme="dark"] [style*="background:#fef9c3"],html[data-theme="dark"] [style*="background:#fff7ed"],html[data-theme="dark"] [style*="background:#fdeede"]{background:#3a2c0c!important;color:#fde68a}',
    'html[data-theme="dark"] [style*="background:#fbeaea"]{background:#3a1717!important;color:#fecaca}',
    'html[data-theme="dark"] :focus-visible{outline:2px solid #93c5fd;outline-offset:1px}',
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
    'html[data-theme="dark"] th{color:#d3dce8!important;border-color:var(--line)!important;background:var(--card)}',
    'html[data-theme="dark"] td{border-color:var(--line)!important}',
    'html[data-theme="dark"] tr.click:hover td,html[data-theme="dark"] tbody tr:hover td{background:#16243b!important}',
    'html[data-theme="dark"] tr.partial td{background:#101a2c!important;color:#b6c3d4}',
    // form fields and buttons
    'html[data-theme="dark"] input,html[data-theme="dark"] select,html[data-theme="dark"] textarea{background:#0f1a2c!important;color:var(--ink)!important;border-color:#4f6684!important}',
    'html[data-theme="dark"] input::placeholder,html[data-theme="dark"] textarea::placeholder{color:#8fa1b8}',
    'html[data-theme="dark"] .btn{background:#1c2b45;color:var(--ink);border-color:#4f6684}',
    'html[data-theme="dark"] .btn:hover{background:#25385a}','html[data-theme="dark"] .btn:disabled{opacity:.55}',
    'html[data-theme="dark"] .btn.pri{background:#2563eb;border-color:#2563eb;color:#fff}',
    'html[data-theme="dark"] .btn.acc{background:var(--acc);border-color:var(--acc);color:#fff}',
    'html[data-theme="dark"] .tab{background:#1c2b45;color:var(--ink);border-color:#4f6684}',
    'html[data-theme="dark"] .tab.on{background:#e5edf7;color:#0f1b2d}',
    // pills and small labels
    'html[data-theme="dark"] .pill{background:#173058;color:#bfdbfe}',
    'html[data-theme="dark"] .pill.paid{background:#0f3a28;color:#86efac}',
    'html[data-theme="dark"] .pill.due{background:#3a1717;color:#fca5a5}',
    'html[data-theme="dark"] .pill.gray{background:#24344f;color:#cbd5e1}',
    'html[data-theme="dark"] .res.warn{background:#3a2c0c!important;color:#fde68a}',
    'html[data-theme="dark"] .res.ok,html[data-theme="dark"] .res.good{background:#0f2e22!important;color:#bbf7d0}',
    'html[data-theme="dark"] .res.bad,html[data-theme="dark"] .res.err{background:#3a1717!important;color:#fecaca}',
    'html[data-theme="dark"] a{color:#93c5fd}',
    'html[data-theme="dark"] header a{color:#fff}',
    'html[data-theme="dark"] .ov{background:rgba(0,0,0,.6)!important}',
    'html[data-theme="dark"] img{filter:none}',
    'html[data-theme="dark"] iframe{background:#fff}', // emails keep their own white background
    'html[data-theme="dark"] ::-webkit-scrollbar{background:#0b1220}html[data-theme="dark"] ::-webkit-scrollbar-thumb{background:#2a3a52;border-radius:6px}',
    'html[data-theme="dark"] thead th,html[data-theme="dark"] #main .box > table thead th{background:var(--card)!important}',
    'html[data-theme="dark"] .nophoto{background:#24344f!important;color:#b6c3d4!important}',
    'html[data-theme="dark"] .hold{background:#3a2c0c!important;color:#fbbf24!important}',
    'html[data-theme="dark"] .ok{color:#4ade80}',
    // page-specific light blocks (pick list, assistant, dialogs, chips, holds, tags)
    'html[data-theme="dark"] .ord,html[data-theme="dark"] .dlg,html[data-theme="dark"] .hd-bx,html[data-theme="dark"] .smcrm-dlg,html[data-theme="dark"] .pick>div,html[data-theme="dark"] .ddm,html[data-theme="dark"] .chips,html[data-theme="dark"] .am.bot{background:var(--card)!important;color:var(--ink)!important;border-color:var(--line)!important}',
    'html[data-theme="dark"] .oh,html[data-theme="dark"] .pdiv td,html[data-theme="dark"] #asLog{background:var(--card2)!important;color:var(--ink)!important;border-color:var(--line)!important}',
    'html[data-theme="dark"] .ln{border-color:var(--line)!important}html[data-theme="dark"] .ln.done,html[data-theme="dark"] .arr-it.new{background:#0f2e22!important}',
    'html[data-theme="dark"] .q small{color:#93c5fd!important}html[data-theme="dark"] .thumb{background:#24344f!important;border-color:var(--line)!important}',
    'html[data-theme="dark"] .tabs2 button,html[data-theme="dark"] .chip,html[data-theme="dark"] .hd-q button,html[data-theme="dark"] .hd-seg button,html[data-theme="dark"] .smcrm-acts button{background:#1c2b45!important;color:var(--ink)!important;border-color:#4f6684!important}',
    'html[data-theme="dark"] .tabs2 button.on,html[data-theme="dark"] .chip.on{background:#2563eb!important;border-color:#2563eb!important;color:#fff!important}',
    'html[data-theme="dark"] .k.cart,html[data-theme="dark"] .t-src,html[data-theme="dark"] .phx{background:#173058!important;color:#bfdbfe!important}',
    'html[data-theme="dark"] .t-quiet,html[data-theme="dark"] .hold,html[data-theme="dark"] .res.warn{background:#3a2c0c!important;color:#fde68a!important}',
    'html[data-theme="dark"] .k-bad_email,html[data-theme="dark"] #arrivalsBox .pill.gray,html[data-theme="dark"] .tag{background:#24344f!important;color:#cbd5e1!important}',
    'html[data-theme="dark"] .card{background:var(--card2)!important;color:var(--ink)!important}',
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
