/* subgate.js v7 (access levels for people on their own Microsoft login, e.g. a partner; user options are a drop-down)
   subgate.js v6 (owner can delete a board user)
   subgate.js v5 (look-up only access: lead board only AND read-only; writes are blocked in the page and by the database)
   subgate.js v4 (per-user access level: "lead board only" users are kept on leads.html)
   subgate.js v3 (Board users opens from the lead board More menu, Meir only; signed-in-user bar moved to the bottom right)
   subgate.js v2 (full-access flag per user: a full-access user sees everything a manager sees; enforced by the database)
   subgate.js v1 (12/23/26, Meir): second sign-in for shared Microsoft logins on the SurgaMed board.
   When the signed-in Microsoft account (orders@surgamed.com) has board users set up, the page stays covered until one of
   them signs in with their own user name + password. "Keep me signed in on this device" remembers it; Log out forgets it.
   Meir (mweinreb@) gets a "Board users" button to add users, reset passwords, turn users off and sign them out everywhere.
   Server side: Supabase functions board_sub_status / _login / _check / _logout / _change_password / _admin. */
(function(){
  if(window.__SG_SUBGATE) return; window.__SG_SUBGATE=1;
  var SB_URL="https://ecjemcrpbzeocoiwslcu.supabase.co";
  var SB_KEY="sb_publishable_GhYb1dkRQKdH5oimsnhaYA_A8QYT3Yq";
  var OWNER="mweinreb@surgamed.com", OWNERS=["mweinreb@surgamed.com","sgluck@surgamed.com"];
  var TK="sg_sub_token", NM="sg_sub_name", FL="sg_sub_full", SC="sg_sub_scope";
  function ownScope(){ try{ var s=sess(); return (s&&localStorage.getItem("sg_own_scope:"+s.email))||""; }catch(e){ return ""; } }
  function scopeNow(){ try{ var o=ownScope(); if(o) return o; return (subTok()&&(localStorage.getItem(SC)||sessionStorage.getItem(SC)))||""; }catch(e){ return ""; } }
  window.__sgReadOnly=function(){ try{ var s=sess(); return !!(s&&((/^orders@/.test(s.email)&&scopeNow()==="lookup")||ownScope()==="lookup")); }catch(e){ return false; } };
  /* read-only: stop anything that saves, sends or changes, whatever button it comes from */
  (function(){ var _f=window.fetch; if(!_f) return;
    window.fetch=function(input,init){ try{
      if(window.__sgReadOnly()){
        var url=String((input&&input.url)||input||""), m=String((init&&init.method)||(input&&input.method)||"GET").toUpperCase();
        var body=""; try{ body=typeof (init&&init.body)==="string"?init.body:""; }catch(e){}
        var J=function(o){ return Promise.resolve(new Response(JSON.stringify(o),{status:200,headers:{"content-type":"application/json"}})); };
        if(/\/rest\/v1\//.test(url)&&!/\/rest\/v1\/rpc\//.test(url)&&m!=="GET"&&m!=="HEAD") return J([]);
        if(/\/rest\/v1\/rpc\//.test(url)&&!/rpc\/board_sub_(status|login|check|logout|change_password)/.test(url)&&/rpc\/(combine_|crm_|merge_|refresh_|invoice_|medstock_)/.test(url)) return J(null);
        if(/\/functions\/v1\/(wa-bot|whatsapp|manager|crm-link|crm-board-actions|mail-send|bot-file-upload|relist|bulk-delete|blast|winback|github-publish)/.test(url)) return J({ok:false,error:"This login is read-only."});
        if(/\/functions\/v1\/leads/.test(url)&&m==="POST"&&/"action"\s*:\s*"send"|"categories"\s*:/.test(body)) return J({ok:false,error:"This login is read-only."});
        if(/\/functions\/v1\/holds/.test(url)&&m==="POST"&&!/"(op|action)"\s*:\s*"(list|get)"/.test(body)&&body) return J({ok:false,error:"This login is read-only."});
      } }catch(e){}
      return _f.apply(this,arguments); };
  })();
  function ownBlock(){ showCover('<h3 style="margin:0 0 6px;font-size:18px">Lead board only</h3><div style="color:#5a6b7b;font-size:13.5px;margin-bottom:16px">Your login opens the lead board. This page is not included.</div><button id="sgToLB2" style="'+BT+'">Go to the lead board</button>'); document.getElementById("sgToLB2").onclick=function(){ location.href="leads.html"; }; }
  function roDress(){ if(!window.__sgReadOnly()||document.getElementById("sgRoCss")) return;
    var st=document.createElement("style"); st.id="sgRoCss"; st.textContent=".card .row2,.card .actions button,.card .actions a.mailact,#asBtn,#asPanel,#mySig,#sendBtn,#composeWrap,#noteBtn,#noteIn,#tagsBox,#tagHdr,#tagAdd,#tagIn,#reorderBtn,#ssNoteBox,#ssNoteSave,#ssTagChips,#rzPipe,#detReply,[id$='_send'],[id$='_draft'],[id$='_nadd'],[id$='_ntext'],[id$='_body'],[id$='_subj'],.smckall,.smck,#waTabBtn,#waBtnOv{display:none !important}";
    document.head.appendChild(st);
    var b=document.createElement("div"); b.textContent="Read-only login: you can look up customers and leads, but nothing can be changed or sent."; b.style.cssText="background:#fff7e0;border-bottom:1px solid #f0d58a;color:#6b4e00;font:13px -apple-system,Segoe UI,Arial,sans-serif;padding:7px 14px;text-align:center"; document.body.insertBefore(b,document.body.firstChild); }
  function onLeadBoard(){ return /(^|\/)leads\.html$/i.test(location.pathname)||/\/surgamed-board\/(index\.html)?$/i.test(location.pathname); }
  function scopeBlock(){ showCover('<h3 style="margin:0 0 6px;font-size:18px">Lead board only</h3><div style="color:#5a6b7b;font-size:13.5px;margin-bottom:16px">Your login opens the lead board. This page is not included.</div><button id="sgToLB" style="'+BT+'">Go to the lead board</button><div style="text-align:center;margin-top:10px"><button id="sgOut2" style="'+LK+'">Log out</button></div>'); document.getElementById("sgToLB").onclick=function(){ location.href="leads.html"; }; document.getElementById("sgOut2").onclick=function(){ var t=subTok(); clearSub(); rpc("board_sub_logout",{p_token:t}).catch(function(){}).then(function(){ location.reload(); }); }; }
  window.__sgOwner=function(){ try{ var s=sess(); return !!(s&&OWNERS.indexOf(s.email)>=0); }catch(e){ return false; } };
  window.__sgBoardUsers=function(){ if(window.__sgOwner()) adminOpen(); };
  window.__sgFull=function(){ try{ var s=sess(); return !!(s&&/^orders@/.test(s.email)&&subTok()&&(localStorage.getItem(FL)||sessionStorage.getItem(FL))==="1"); }catch(e){ return false; } };
  function esc(x){return String(x==null?"":x).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
  function sess(){
    try{ for(var i=0;i<localStorage.length;i++){ var k=localStorage.key(i);
      if(/^sb-.*-auth-token$/.test(k)){ var v=JSON.parse(localStorage.getItem(k)||"null"); if(v&&v.currentSession) v=v.currentSession;
        if(v&&v.access_token&&v.user) return {key:k,token:v.access_token,email:String(v.user.email||"").toLowerCase()}; } } }catch(e){}
    return null;
  }
  function subTok(){ try{ return localStorage.getItem(TK)||sessionStorage.getItem(TK)||""; }catch(e){ return ""; } }
  function clearSub(){ try{ localStorage.removeItem(TK); localStorage.removeItem(NM); localStorage.removeItem(FL); localStorage.removeItem(SC); sessionStorage.removeItem(SC); sessionStorage.removeItem(TK); sessionStorage.removeItem(NM); sessionStorage.removeItem(FL); }catch(e){} }
  function rpc(fn,args){
    var s=sess(); if(!s) return Promise.reject(new Error("no session"));
    return fetch(SB_URL+"/rest/v1/rpc/"+fn,{method:"POST",headers:{apikey:SB_KEY,Authorization:"Bearer "+s.token,"content-type":"application/json"},body:JSON.stringify(args||{})})
      .then(function(r){ if(!r.ok){ var e=new Error("HTTP "+r.status); e.status=r.status; throw e; } return r.json(); });
  }
  var cover=null;
  function showCover(html){
    if(!cover){ cover=document.createElement("div"); cover.id="sgSubCover";
      cover.style.cssText="position:fixed;inset:0;z-index:2147483000;background:#eef2f6;display:flex;align-items:center;justify-content:center;padding:20px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif";
      (document.body||document.documentElement).appendChild(cover); }
    cover.innerHTML='<div style="background:#fff;border-radius:14px;box-shadow:0 12px 40px rgba(20,32,44,.2);padding:26px 26px 20px;max-width:360px;width:100%;color:#16324f">'+html+'</div>';
  }
  function hideCover(){ if(cover){ cover.remove(); cover=null; } }
  var IN='width:100%;box-sizing:border-box;padding:10px 11px;border:1px solid #cdd6df;border-radius:8px;font-size:15px;margin:4px 0 12px';
  var BT='width:100%;padding:11px;border:none;border-radius:8px;background:#0b66c3;color:#fff;font-size:15px;font-weight:600;cursor:pointer';
  var LK='background:none;border:none;color:#5a6b7b;font-size:12.5px;cursor:pointer;text-decoration:underline;padding:4px';
  function msSignOut(){ var s=sess(); clearSub(); try{ if(s) localStorage.removeItem(s.key); }catch(e){} location.reload(); }

  function loginForm(users,err){
    var opts=users.map(function(u){return '<option value="'+esc(u.username)+'">'+esc(u.name)+'</option>';}).join("");
    showCover('<h3 style="margin:0 0 4px;font-size:18px">Who is using the board?</h3>'+
      '<div style="color:#5a6b7b;font-size:13px;margin-bottom:14px">This is the shared orders@ login. Sign in with your own user to continue.</div>'+
      '<label style="font-size:12.5px;font-weight:600">User</label><select id="sgU" style="'+IN+'">'+opts+'</select>'+
      '<label style="font-size:12.5px;font-weight:600">Password</label><input id="sgP" type="password" autocomplete="current-password" style="'+IN+'">'+
      '<label style="display:flex;align-items:center;gap:7px;font-size:13px;margin:0 0 14px"><input id="sgR" type="checkbox" checked> Keep me signed in on this device</label>'+
      '<div id="sgE" style="color:#c0392b;font-size:13px;min-height:18px;margin-bottom:6px">'+esc(err||"")+'</div>'+
      '<button id="sgGo" style="'+BT+'">Sign in</button>'+
      '<div style="text-align:center;margin-top:10px"><button id="sgOut" style="'+LK+'">Sign out of orders@</button></div>');
    var go=function(){
      var u=document.getElementById("sgU").value, p=document.getElementById("sgP").value, r=document.getElementById("sgR").checked;
      if(!p){ document.getElementById("sgE").textContent="Enter your password."; return; }
      document.getElementById("sgGo").disabled=true;
      rpc("board_sub_login",{p_username:u,p_password:p,p_remember:r}).then(function(d){
        if(!d||!d.ok){ loginForm(users,(d&&d.error)||"Could not sign in."); try{document.getElementById("sgU").value=u;}catch(e){} return; }
        clearSub(); try{ (r?localStorage:sessionStorage).setItem(TK,d.token); (r?localStorage:sessionStorage).setItem(NM,d.name); (r?localStorage:sessionStorage).setItem(FL,d.full?"1":"0"); (r?localStorage:sessionStorage).setItem(SC,d.scope||"all"); }catch(e){}
        if((d.scope==="leadboard"||d.scope==="lookup")&&!onLeadBoard()){ location.href="leads.html"; return; }
        location.reload();
      }).catch(function(e){ loginForm(users,"Could not reach the server. Try again."); });
    };
    document.getElementById("sgGo").onclick=go;
    document.getElementById("sgP").onkeydown=function(e){ if(e.key==="Enter") go(); };
    document.getElementById("sgOut").onclick=msSignOut;
    try{ document.getElementById("sgP").focus(); }catch(e){}
  }

  function chip(html,id){
    var c=document.getElementById(id); if(!c){ c=document.createElement("div"); c.id=id;
      c.style.cssText="position:fixed;right:10px;bottom:10px;z-index:2147482000;background:#16324f;color:#fff;border-radius:20px;padding:6px 12px;font:12.5px -apple-system,Segoe UI,Roboto,Arial,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25);display:flex;gap:10px;align-items:center";
      document.body.appendChild(c); }
    c.innerHTML=html; return c;
  }
  function modal(html){
    var m=document.getElementById("sgSubModal"); if(m) m.remove();
    m=document.createElement("div"); m.id="sgSubModal";
    m.style.cssText="position:fixed;inset:0;z-index:2147482500;background:rgba(20,32,44,.45);display:flex;align-items:flex-start;justify-content:center;padding:40px 16px;overflow:auto;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif";
    m.innerHTML='<div style="background:#fff;border-radius:14px;padding:22px;max-width:560px;width:100%;color:#16324f;position:relative"><button id="sgMX" style="position:absolute;top:10px;right:12px;border:none;background:#f0f3f6;border-radius:50%;width:28px;height:28px;cursor:pointer;font-size:16px">×</button>'+html+'</div>';
    document.body.appendChild(m); document.getElementById("sgMX").onclick=function(){ m.remove(); };
    return m;
  }
  function userChip(name){
    var c=chip('<span>👤 '+esc(name)+'</span><a href="#" id="sgCP" style="color:#bcd8f5">Change password</a><a href="#" id="sgLO" style="color:#bcd8f5">Log out</a>',"sgSubChip");
    document.getElementById("sgLO").onclick=function(e){ e.preventDefault(); var t=subTok(); clearSub(); rpc("board_sub_logout",{p_token:t}).catch(function(){}).then(function(){ location.reload(); }); };
    document.getElementById("sgCP").onclick=function(e){ e.preventDefault(); changePw(false); };
  }
  function changePw(forced){
    modal('<h3 style="margin:0 0 12px;font-size:17px">Change your password</h3>'+
      '<label style="font-size:12.5px;font-weight:600">Current password</label><input id="sgO" type="password" style="'+IN+'">'+
      '<label style="font-size:12.5px;font-weight:600">New password (4 or more characters)</label><input id="sgN" type="password" style="'+IN+'">'+
      '<label style="font-size:12.5px;font-weight:600">New password again</label><input id="sgN2" type="password" style="'+IN+'">'+
      '<div id="sgCE" style="color:#c0392b;font-size:13px;min-height:18px;margin-bottom:6px"></div><button id="sgCGo" style="'+BT+'">Save new password</button>');
    document.getElementById("sgCGo").onclick=function(){
      var o=document.getElementById("sgO").value,n=document.getElementById("sgN").value,n2=document.getElementById("sgN2").value,E=document.getElementById("sgCE");
      if(n!==n2){ E.textContent="The two new passwords do not match."; return; }
      rpc("board_sub_change_password",{p_token:subTok(),p_old:o,p_new:n}).then(function(d){
        if(!d||!d.ok){ E.textContent=(d&&d.error)||"Could not change it."; return; }
        E.style.color="#0f7a4d"; E.textContent="Password changed."; setTimeout(function(){ var m=document.getElementById("sgSubModal"); if(m) m.remove(); },1200);
      }).catch(function(){ E.textContent="Could not reach the server."; });
    };
  }

  /* ---- owner screen ---- */
  function adminOpen(){
    modal('<h3 style="margin:0 0 4px;font-size:17px">Board users under orders@</h3><div style="color:#5a6b7b;font-size:12.5px;margin-bottom:12px">Anyone signed in with orders@ must pick one of these users and enter its password. With no active users, orders@ opens the board as before.</div><div id="sgAL">Loading…</div>'+
      '<h4 style="margin:18px 0 4px;font-size:14px">Other logins with limited access</h4><div style="color:#5a6b7b;font-size:12px;margin-bottom:6px">People who sign in with their own Microsoft account (for example a partner). No second password; the limit follows their email.</div><div id="sgEL" style="margin-bottom:6px">Loading…</div><div style="display:flex;gap:8px;align-items:center"><input id="sgEE" placeholder="email@company.com" style="'+IN+';margin:0;flex:1"><select id="sgES" style="padding:9px;border:1px solid #cdd6df;border-radius:8px;font-size:13px"><option value="lookup">Lead board only, read-only</option><option value="leadboard">Lead board only</option></select><button id="sgEGo" style="'+BT+';width:auto;padding:9px 14px">Set</button></div><h4 style="margin:18px 0 6px;font-size:14px">Add a user under orders@</h4><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'+
      '<input id="sgAN" placeholder="Name (e.g. Ari)" style="'+IN+';margin:0"><input id="sgAU" placeholder="User name (e.g. ari)" style="'+IN+';margin:0"></div>'+
      '<input id="sgAP" type="password" placeholder="Password (4 or more characters)" autocomplete="new-password" style="'+IN+';margin-top:8px">'+
      '<label style="font-size:12.5px;font-weight:600">Access</label><select id="sgAS" style="'+IN+'"><option value="all">All board pages (standard access)</option><option value="leadboard">Lead board only</option><option value="lookup">Lead board only, read-only (look up only)</option></select><div id="sgAE" style="color:#c0392b;font-size:13px;min-height:18px;margin-bottom:6px"></div><button id="sgAGo" style="'+BT+'">Add user</button>');
    function E(t,ok){ var e=document.getElementById("sgAE"); if(e){ e.style.color=ok?"#0f7a4d":"#c0392b"; e.textContent=t||""; } }
    function list(){
      rpc("board_sub_admin",{p_op:"list"}).then(function(d){
        var box=document.getElementById("sgAL"); if(!box) return;
        if(!d||!d.ok){ box.textContent=(d&&d.error)||"Could not load."; return; }
        if(!d.users.length){ box.innerHTML='<div style="color:#9aa7b4;font-size:13px">No users yet.</div>'; return; }
        var SEL='padding:7px 9px;border:1px solid #cdd6df;border-radius:8px;font-size:13px;background:#fff;max-width:230px';
        function lvl(u){ return u.scope==="lookup"?"Lead board only, read-only":u.scope==="leadboard"?"Lead board only":(u.full?"Full access (sees everything)":"Standard access"); }
        box.innerHTML=d.users.map(function(u){
          var o='<option value="">Options…</option><option value="reset">Reset password</option>'+
            '<optgroup label="Access level">'+(u.scope==="all"&&!u.full?'':'<option value="std">Standard access (all pages)</option>')+(u.full?'':'<option value="full_on">Full access (sees everything)</option>')+(u.scope==="leadboard"?'':'<option value="scope_leadboard">Lead board only</option>')+(u.scope==="lookup"?'':'<option value="scope_lookup">Lead board only, read-only</option>')+'</optgroup>'+
            '<option value="signout">Sign out everywhere</option><option value="'+(u.active?"disable":"enable")+'">'+(u.active?"Turn off":"Turn on")+'</option><option value="delete">Delete user</option>';
          return '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 2px;border-bottom:1px solid #eef1f5"><div style="min-width:0"><b>'+esc(u.name)+'</b> <span style="color:#9aa7b4">('+esc(u.username)+')</span><div style="color:#5a6b7b;font-size:11.5px;margin-top:2px">'+(u.active?"Active":"Turned off")+" · "+lvl(u)+(u.locked?" · locked (wrong tries)":"")+" · "+(u.last_login?("last sign-in "+new Date(u.last_login).toLocaleString()):"never signed in")+" · "+u.devices+' device(s)</div></div><select data-u="'+esc(u.username)+'" data-n="'+esc(u.name)+'" style="'+SEL+'">'+o+'</select></div>';
        }).join("");
        [].forEach.call(box.querySelectorAll("select[data-u]"),function(sel){ sel.onchange=function(){
          var a=sel.value, u=sel.getAttribute("data-u"); sel.value=""; if(!a) return;
          if(a==="reset"){ resetPw(u,list); return; }
          if(a==="delete"&&!confirm("Delete the user "+(sel.getAttribute("data-n")||u)+" ("+u+")? They will be signed out and the login is removed for good.")) return;
          var steps=a==="std"?["full_off","scope_all"]:[a];
          steps.reduce(function(p,op){ return p.then(function(){ return rpc("board_sub_admin",{p_op:op,p_username:u}); }); },Promise.resolve()).then(function(){ list(); });
        }; });
      }).catch(function(){ var box=document.getElementById("sgAL"); if(box) box.textContent="Could not reach the server."; });
    }
    function elist(){ rpc("board_sub_admin",{p_op:"email_list"}).then(function(d){ var b=document.getElementById("sgEL"); if(!b) return; var es=(d&&d.emails)||[];
        if(!es.length){ b.innerHTML='<div style="color:#9aa7b4;font-size:13px">None.</div>'; return; }
        b.innerHTML=es.map(function(x){ return '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 2px;border-bottom:1px solid #eef1f5"><div><b>'+esc(x.email)+'</b><div style="color:#5a6b7b;font-size:11.5px;margin-top:2px">'+(x.scope==="lookup"?"Lead board only, read-only":"Lead board only")+'</div></div><select data-e="'+esc(x.email)+'" style="padding:7px 9px;border:1px solid #cdd6df;border-radius:8px;font-size:13px;background:#fff"><option value="">Options…</option>'+(x.scope==="lookup"?'<option value="leadboard">Lead board only (allow changes)</option>':'<option value="lookup">Lead board only, read-only</option>')+'<option value="none">Remove the limit (normal access)</option></select></div>'; }).join("");
        [].forEach.call(b.querySelectorAll("select[data-e]"),function(sel){ sel.onchange=function(){ var v=sel.value; if(!v) return; rpc("board_sub_admin",{p_op:"email_set",p_username:sel.getAttribute("data-e"),p_scope:v}).then(function(){ elist(); }); }; });
      }).catch(function(){}); }
    document.getElementById("sgEGo").onclick=function(){ var e=document.getElementById("sgEE").value.trim().toLowerCase(); if(!e) return; rpc("board_sub_admin",{p_op:"email_set",p_username:e,p_scope:document.getElementById("sgES").value}).then(function(d){ if(d&&d.ok){ document.getElementById("sgEE").value=""; elist(); } else alert((d&&d.error)||"Could not save."); }); };
    elist();
    document.getElementById("sgAGo").onclick=function(){
      var n=document.getElementById("sgAN").value.trim(), u=document.getElementById("sgAU").value.trim()||n.toLowerCase().replace(/[^a-z0-9]+/g,""), p=document.getElementById("sgAP").value;
      if(!n||!p){ E("Name and password are needed."); return; }
      rpc("board_sub_admin",{p_op:"add",p_username:u,p_name:n,p_password:p,p_scope:(document.getElementById("sgAS")||{}).value||"all"}).then(function(d){
        if(!d||!d.ok){ E((d&&d.error)||"Could not add."); return; }
        E("Added "+n+".",true); document.getElementById("sgAN").value=""; document.getElementById("sgAU").value=""; document.getElementById("sgAP").value=""; list();
      }).catch(function(){ E("Could not reach the server."); });
    };
    list();
  }
  function resetPw(u,done){
    var row=document.createElement("div"); row.style.cssText="margin:10px 0;padding:10px;background:#f6f8fb;border-radius:8px";
    row.innerHTML='<div style="font-size:13px;margin-bottom:6px">New password for <b>'+esc(u)+'</b> (signs them out on every device):</div><input type="password" autocomplete="new-password" style="'+IN+';margin:0 0 8px"><button style="'+BT+';width:auto;padding:8px 16px">Save</button> <span style="font-size:12.5px;color:#c0392b"></span>';
    var box=document.getElementById("sgAL"); box.appendChild(row);
    row.querySelector("button").onclick=function(){
      rpc("board_sub_admin",{p_op:"reset",p_username:u,p_password:row.querySelector("input").value}).then(function(d){
        if(!d||!d.ok){ row.querySelector("span").textContent=(d&&d.error)||"Could not reset."; return; } done();
      });
    };
  }

  /* ---- main ---- */
  var decided=false, tries=0;
  function run(){
    var s=sess(); if(!s){ return; }                 // not signed in with Microsoft yet: the page's own sign-in handles that
    if(OWNERS.indexOf(s.email)>=0){ decided=true; return; }   // Meir: no second sign-in; "Board users" is in the lead board More menu
    rpc("board_sub_status",{}).then(function(st){
      tries=0;
      try{ var __k="sg_own_scope:"+s.email, __prev=localStorage.getItem(__k)||"", __now=(st&&st.own_scope)||""; if(__now) localStorage.setItem(__k,__now); else localStorage.removeItem(__k); if(__prev!==__now&&(__now==="lookup"||__prev==="lookup")){ location.reload(); return; } }catch(e){}
      if(st&&st.own_scope){ decided=true; hideCover(); roDress(); if(!onLeadBoard()) ownBlock(); return; }
      if(!st||!st.required){ decided=true; hideCover(); return; }
      var t=subTok();
      if(!t){ decided=true; if(!document.getElementById("sgU")) loginForm(st.users); return; }
      return rpc("board_sub_check",{p_token:t}).then(function(c){
        decided=true;
        if(c&&c.ok){ hideCover(); var __was=window.__sgFull(); try{ var __st=localStorage.getItem(TK)?localStorage:sessionStorage; __st.setItem(NM,c.name); __st.setItem(FL,c.full?"1":"0"); __st.setItem(SC,c.scope||"all"); }catch(e){} userChip(c.name); roDress(); if((c.scope==="leadboard"||c.scope==="lookup")&&!onLeadBoard()){ scopeBlock(); return; } if(__was!==!!c.full) location.reload(); }
        else { clearSub(); if(!document.getElementById("sgU")) loginForm(st.users,"Please sign in again."); }
      });
    }).catch(function(e){ tries++; /* expired Microsoft token is refreshed by the page; try again shortly */ });
  }
  function start(){
    // cover at once for the shared login until the server says who this is (no flash of the board)
    var s=sess(); if(s&&OWNERS.indexOf(s.email)<0&&/^orders@/.test(s.email)&&!subTok()) showCover('<div style="text-align:center;color:#5a6b7b;font-size:14px">Checking sign-in…</div>');
    run();
    setInterval(function(){ if(!decided||tries>0) run(); },1500);
    setInterval(run,5*60*1000);                      // re-check: a reset or turn-off by Meir takes effect within minutes
    window.addEventListener("storage",function(e){ if(e.key===TK||/^sb-.*-auth-token$/.test(e.key||"")){ decided=false; run(); } });
  }
  if(document.body) start(); else document.addEventListener("DOMContentLoaded",start);
})();
