// Builds public/index.html from src/: the designer template, the pricebook, the sample job and the site mapper.
// Run: node build.js
"use strict";
const fs = require("fs");
const path = require("path");
const src = (f) => fs.readFileSync(path.join(__dirname, "src", f), "utf8");

let s = src("app.template.html");
function rep(a, b) {
  const n = s.split(a).length - 1;
  if (n !== 1) throw new Error(`expected 1 match, found ${n}: ${a.slice(0, 70)}`);
  s = s.replace(a, () => b);
}

// Styles for the map picker
rep("[hidden]{", `.mm{position:fixed;inset:0;z-index:50;background:var(--panel);display:flex;flex-direction:column}
.mm-top{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;border-bottom:1px solid var(--line)}
.mm-top input,.mm-top select{padding:7px 9px;border:1px solid var(--line);border-radius:6px;font:14px var(--f-body);background:var(--panel);color:var(--ink)}
#mapAddr{flex:1;min-width:240px}
.mm-body{position:relative;flex:1;min-height:0;overflow:hidden}
.mm-top select,.mm-top .btn{width:auto;flex:0 0 auto}.mm-top input{width:auto}#gmap{position:absolute;inset:0;background:#20303c}
#mapFrame{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border:2px solid #ffb300;box-shadow:0 0 0 4000px rgba(0,0,0,.28);pointer-events:none;max-width:none;z-index:1000}
#mapMsg{box-sizing:border-box;height:38px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:9px 12px;font-size:13px;color:var(--muted);border-top:1px solid var(--line)}
[hidden]{`);
rep(`[hidden]{display:none!important}`, `[hidden]{display:none!important}
.seg{display:inline-flex;padding:3px;border:1px solid var(--line);border-radius:8px;background:var(--bg)}
.seg button{border:0;background:none;padding:5px 12px;border-radius:6px;font:600 13px var(--f-body);color:var(--muted);cursor:pointer}
.seg button[aria-selected="true"]{background:var(--panel);color:var(--brand);box-shadow:0 1px 2px rgba(0,0,0,.08)}
table.alog th{position:sticky;top:0;background:var(--panel);z-index:1}
table.alog td{font-size:13px;vertical-align:top}
table.alog td.when{white-space:nowrap;color:var(--muted);font-variant-numeric:tabular-nums}
table.alog td.ip{white-space:nowrap;color:var(--muted);font:12px var(--f-mono)}
.apill{display:inline-block;padding:1px 8px;border-radius:999px;font:600 12px var(--f-body);white-space:nowrap;background:var(--bg);border:1px solid var(--line)}
.apill.bad{background:var(--warn-bg);color:var(--warn);border-color:transparent}.apill.ok{color:var(--ok);border-color:var(--ok)}`);

// Site map panel at the top of the Design tab
rep(`    <aside class="insp">\n`, `    <aside class="insp">
      <div class="sec stack" id="mapBox">
        <h3>Site map</h3>
        <div class="muted" style="font-size:12px" id="mapNote"></div>
        <div class="row"><button class="btn primary" id="mapOpen">Find property…</button><button class="btn" id="mapAuto">Auto-map site</button></div>
        <div class="row" style="font-size:13px;gap:10px"><label style="display:flex;gap:6px;align-items:center">Foundation beds <input type="number" id="mapBed" min="0" max="15" step="1" style="width:52px"> ft</label>
          <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="mapWoods"> Leave out trees</label></div>
        <div class="row" id="mapKeyRow" hidden><input id="mapKey" placeholder="Esri or Google map key (this device only)" style="flex:1"><button class="btn" id="mapKeySave">Save</button></div>
        <div id="mapStatus" class="muted" style="font-size:12px"></div>
      </div>
`);
rep(`<div class="toast" id="toast" hidden></div>`, `<div class="dlgwrap" id="jobsModal" hidden><div class="dlg" role="dialog" aria-label="Open a saved job">
  <div class="dlg-h"><b style="font:700 16px var(--f-display)">Open a saved job</b><input id="jobsQ" placeholder="Search customer, address or who saved it" style="flex:1;min-width:160px"><label style="display:inline-flex;gap:5px;align-items:center;font-size:13px"><input type="checkbox" id="jobsAll"> All offices</label><button class="btn" id="jobsFile">Open a job file…</button><button class="btn" id="jobsClose">Close</button></div>
  <div class="dlg-b" id="jobsList"></div></div></div>
<div class="mm" id="mapModal" hidden>
  <div class="mm-top"><input id="mapAddr" list="mapSug" autocomplete="off" placeholder="Property address, or lat, lng"><datalist id="mapSug"></datalist><button class="btn" id="mapFind">Find</button>
    <select id="mapSize" title="How much ground the drawing covers"><option value="20">Standard lot (about 240 ft square)</option><option value="19">Large lot (about 480 ft square)</option></select>
    <button class="btn primary" id="mapUse">Use this view</button><button class="btn" id="mapClose">Cancel</button></div>
  <div class="mm-body"><div id="gmap"></div><div id="mapFrame"></div></div>
  <div id="mapMsg"></div>
</div>
<div class="toast" id="toast" hidden></div>`);

// Property line tool and area type
rep(`{k:"bed",label:"Bed",area:1}\n];`, `{k:"bed",label:"Bed",area:1},{k:"lot",label:"Property line",area:1}\n];`);
rep(`case"lawn":case"building":case"drive":case"walk":case"bed":{`, `case"lawn":case"building":case"drive":case"walk":case"bed":case"lot":{`);
rep(`bed:{label:"Bed (no heads)",fill:"rgba(138,90,43,.22)",stroke:"#8a5a2b"}};`, `bed:{label:"Bed (no heads)",fill:"rgba(138,90,43,.22)",stroke:"#8a5a2b"},lot:{label:"Property line",fill:"none",stroke:"#e07b00"}};`);
rep(`stroke-dasharray="\${a.type==="lawn"?"6 4":""}"`, `stroke-dasharray="\${a.type==="lawn"?"6 4":a.type==="lot"?"12 4 3 4":""}"`);
// Map aerial as the drawing background (government photo in printed PDFs)
rep(`if(job.bg)h+=\`<image href="\${job.bg.src}"`, `if(job.bg&&!forExport)h+=\`<image href="\${bgHref(false)}"`);
// Saved schematics show outlines only: no aerial or uploaded background
// The layout engine ignores property lines
rep(`(job.areas||[]).forEach(a=>{const P=a.pts;`, `(job.areas||[]).filter(a=>a.type!=="lot").forEach(a=>{const P=a.pts;`);
rep(`function allEdges(){const E=[];(job.areas||[])`, `function allEdges(){const E=[];(job.areas||[]).filter(a=>a.type!=="lot")`);
// Continue mapping once the salesman finishes tracing a property line
rep(`job.areas.push(a);sel=a.id;}}`, `job.areas.push(a);sel=a.id;if(a.type==="lot")setTimeout(()=>window.onLotDrawn&&window.onLotDrawn());}}`);
rep(`function changed(){save();renderCanvas();renderInspector();renderAuto();renderChip();}`, `function changed(){save();renderCanvas();renderInspector();renderAuto();renderChip();renderMapBox();}`);
// Settings page (company settings, users, my account)
rep(`</section>\n</main>`, `</section>
<section id="tab-settings" class="stack" hidden>
  <div class="row" style="justify-content:space-between"><h2 style="margin:0">Settings</h2><button class="btn" id="setBack">← Back to the job</button></div>
  <div class="sec" id="setStoreWarn" hidden style="border-color:var(--warn);background:var(--warn-bg);color:var(--warn)"><b>Saved jobs and users aren't on permanent storage yet.</b> They will be erased the next time the site redeploys. In Railway, add a Volume to this service (mount path <span class="mono">/data</span>).</div>
  <div class="sec stack"><h3>Company settings</h3><div class="muted" style="font-size:12px" id="setNote"></div>
    <label class="f" style="max-width:360px">Company<select id="setMk"></select></label>
    <div class="grid g3" id="setFields"></div>
    <div class="row"><button class="btn primary" id="setSave">Save company settings</button><button class="btn" id="setReset">Reset this company to defaults</button><button class="btn" id="setImport" hidden>Use the settings saved in this browser</button></div></div>
  <div class="sec stack" id="usersSec" hidden><h3>Users</h3>
    <div class="tscroll"><table class="t" id="userTable"></table></div>
    <h3 style="margin-top:8px">Add a user</h3>
    <div class="grid g3"><label class="f">Name<input id="nu_name" autocomplete="off"></label><label class="f">Username<input id="nu_u" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="e.g. jsmith"></label>
      <label class="f">Temporary password<input id="nu_pw" autocomplete="off" placeholder="At least 8 characters"></label>
      <label class="f">Role<select id="nu_role"><option value="user">User (sales)</option><option value="admin">Admin (users and settings)</option></select></label></div>
    <div class="f" style="font-size:13px"><span style="font-weight:600">Offices this user can work for</span><div id="nu_offs" style="margin-top:6px"></div></div>
    <div class="row"><button class="btn primary" id="nuAdd">Add user</button><span class="muted" style="font-size:12px">They sign in with this username and password, then can change the password under Settings.</span></div></div>
  <div class="sec stack" id="costSec" hidden><h3>Material costs · <span id="costOffice"></span></h3>
    <div class="muted" style="font-size:12px">Unit costs for the materials list and job cost on the Estimate page, for the office you're signed in to. Leave a box blank to use the default. Only admins can change them.</div>
    <div class="tscroll" style="max-height:440px;overflow:auto;border:1px solid var(--line);border-radius:6px"><table class="t" id="costTable"></table></div>
    <div class="row"><button class="btn primary" id="costSave">Save material costs</button></div></div>
  <div class="sec stack" id="auditSec" hidden>
    <div class="row" style="justify-content:space-between"><h3 style="margin:0">Activity log</h3>
      <div class="row" style="gap:6px"><div class="seg" role="tablist"><button data-akind="signin" aria-selected="true">Sign-ins</button><button data-akind="change" aria-selected="false">Changes</button></div>
      <button class="btn" id="auditRefresh">Refresh</button><button class="btn" id="auditCsv">Download CSV</button></div></div>
    <div class="row" style="gap:8px"><input id="auditQ" placeholder="Search name, action, details or IP address" style="flex:1;min-width:200px">
      <select id="auditUser" style="width:auto"><option value="">Everyone</option></select>
      <select id="auditDays" style="width:auto"><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30" selected>Last 30 days</option><option value="90">Last 90 days</option><option value="0">All time</option></select>
      <label class="chk" id="auditFailWrap"><input type="checkbox" id="auditFail"> Failed only</label></div>
    <div class="muted" style="font-size:12px" id="auditNote"></div>
    <div class="tscroll" style="max-height:460px;overflow:auto;border:1px solid var(--line);border-radius:6px"><table class="t alog" id="auditTable"></table></div>
    <div class="row"><button class="btn" id="auditMore" hidden>Show more</button></div></div>
  <div class="sec stack" id="meSec" hidden><h3>My account</h3><div id="meLine"></div>
    <div class="grid g3"><label class="f">Current password<input id="pw_cur" type="password" autocomplete="current-password"></label><label class="f">New password<input id="pw_new" type="password" autocomplete="new-password"></label><label class="f">Confirm new password<input id="pw_new2" type="password" autocomplete="new-password"></label></div>
    <div class="row"><button class="btn" id="pwSave">Change password</button><button class="btn" id="btnLogout">Sign out</button></div></div>
</section>
</main>`);
rep(`function renderChip(){`, `function renderChip(){if(typeof renderSaved==="function")renderSaved();`);
rep(".mm{position:fixed", `.dlgwrap{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.4);display:flex;align-items:flex-start;justify-content:center;padding:6vh 16px}
.dlg{background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:10px;width:min(960px,100%);max-height:86vh;display:flex;flex-direction:column}
.dlg-h{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:14px 16px;border-bottom:1px solid var(--line)}
.dlg-h input{padding:7px 9px;border:1px solid var(--line);border-radius:6px;font:14px var(--f-body);background:var(--panel);color:var(--ink)}
.dlg-b{overflow:auto;padding:4px 16px 16px}
.mm{position:fixed`);
// Mapper code, then load server settings at boot
rep(`.chk input{width:auto}`, `.chk input{width:auto}
/* system report */
.syshead{display:flex;align-items:center;gap:12px}.syshead.big{gap:18px}
.scbars{display:grid;gap:5px;font-size:12px}.scbars div{display:grid;grid-template-columns:92px 1fr 26px;align-items:center;gap:8px}
.scbars i{height:7px;border-radius:4px;background:var(--line);overflow:hidden;display:block}.scbars i b{display:block;height:100%;border-radius:4px}.scbars em{font-style:normal;text-align:right;font-weight:700;font-variant-numeric:tabular-nums}
.scbars.wide{min-width:280px;flex:1;max-width:460px}
.ck{display:flex;gap:8px;align-items:flex-start;font-size:13px;line-height:1.35}.ck i{flex:none;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;font:800 11px var(--f-body);font-style:normal;color:#fff;margin-top:1px}
.ck.ok i{background:var(--ok)}.ck.warn i{background:#c27c0e}.ck.fail i{background:#c2410c}.ck .cat{flex:none;width:96px;color:var(--muted);font-size:12px;margin-top:1px}
.cklist{display:grid;gap:8px;margin-top:14px}
.repcheck{display:flex;gap:28px;align-items:center;flex-wrap:wrap}
.repsec{margin-top:14px;display:flex;flex-direction:column;gap:12px}
.rephead{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.rephead h2{font-size:18px;margin-right:auto}
#repTabs{flex-wrap:wrap}
.kpis{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:10px}.kpis div{border:1px solid var(--line);border-radius:8px;padding:8px 12px;min-width:120px}.kpis span{display:block;font:600 11px var(--f-body);color:var(--muted);text-transform:uppercase;letter-spacing:.05em}.kpis b{font:800 17px var(--f-display)}
.repsplit{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;margin-top:14px}.repsplit h4,.repsec h4{margin:0 0 8px;font:700 14px var(--f-display)}
.wf{display:grid;grid-template-columns:1fr auto;gap:5px 14px;margin:0;font-size:13px}.wf dt{color:var(--muted)}.wf dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
.pchart{width:100%;height:auto;background:var(--bg);border-radius:6px}
table.rt tr.on td{background:var(--brand-soft)}table.rt.compact td{padding:4px 6px}table.rt tr.grp td{font:700 11px var(--f-body);text-transform:uppercase;letter-spacing:.05em;color:var(--muted);background:var(--bg)}
.covkey{display:inline-flex;gap:6px;align-items:center;font-size:12px;color:var(--muted)}.covkey i{width:12px;height:12px;border-radius:3px;display:inline-block;margin-left:6px}
.cvhud .ovb[aria-pressed="true"]{background:var(--brand);color:var(--brand-ink);border-color:var(--brand)}
`);
rep(`<button class="btn" id="undo">Undo</button>`, `<button class="btn" id="undo">Undo</button><button class="btn ovb" id="ovPress" aria-pressed="false" title="Show the pressure at each head and the pipe sizes">Pressures</button><button class="btn ovb" id="ovCov" aria-pressed="false" title="Show where the lawn gets too little or too much water">Coverage</button>`);
rep(`\n    </div>\n    <aside class="insp">`, `\n      <div class="sec repsec" id="repSec">
        <div class="rephead"><h2>System report</h2><div class="seg" id="repTabs" role="tablist"><button data-rep="check">Design check</button><button data-rep="zones">Zones &amp; pressure</button><button data-rep="pipes">Pipes</button><button data-rep="cov">Coverage</button><button data-rep="wire">Wiring</button><button data-rep="water">Water budget</button><button data-rep="bom">Materials</button></div><button class="btn" id="repPrint">Print report</button></div>
        <div id="repBody"></div>
      </div>\n    </div>\n    <aside class="insp">`);
rep(`<div class="sec stack" id="autoBox"></div>`, `<div class="sec stack" id="sysBox"></div>\n      <div class="sec stack" id="autoBox"></div>\n      <div class="sec stack" id="hydBox"></div>`);
rep(`localStorage.getItem("iu-fold")||'["Drawing"]'`, `localStorage.getItem("iu-fold")||'["Drawing","Design parameters"]'`);
rep(`job.items.forEach(i=>{const col=i.zone?zcol(i.zone):"#13232f";`, `if(!forExport&&typeof sysOverlay==="function")h+=sysOverlay();\n job.items.forEach(i=>{const col=i.zone?zcol(i.zone):"#13232f";`);
rep(`{k:"conduit",label:"Conduit",line:1},`, `{k:"conduit",label:"Conduit",line:1},{k:"wire",label:"Wire route",line:1},`);
rep(`conduit:{c:"#222",w:2.5,d:"2 4"},`, `conduit:{c:"#222",w:2.5,d:"2 4"},wire:{c:"#7c3aed",w:1.6,d:"7 3 1.5 3"},`);
rep(`conduit:"Conduit",`, `conduit:"Conduit",wire:"Wire route",`);
rep(`case"mainline":case"drip":case"conduit":`, `case"mainline":case"drip":case"conduit":case"wire":`);
rep(`if(ctl){const p=astar(G,[[ctl.x,ctl.y]],man,{outOk:1});if(p)res.wireFt=Math.round(p.cells.length*2)}`, `if(ctl){const p=astar(G,[[ctl.x,ctl.y]],man,{outOk:1});if(p){res.wireFt=Math.round(p.cells.length*2);res.wire=[[ctl.x,ctl.y],...p.pts.slice(1)]}}`);
rep(`job.lines=job.lines.filter(l=>l.type!=="mainline"&&l.type!=="supply");`, `job.lines=job.lines.filter(l=>l.type!=="mainline"&&l.type!=="supply"&&!(l.type==="wire"&&l.auto));if(R.wire)job.lines.push({id:"l"+(job.seq++),type:"wire",pts:R.wire,auto:1});`);
rep(`    </div>\n    <div class="stack estside">`, `      <div class="sec stack"><div class="sech"><h2>Materials &amp; job cost</h2><span class="muted">From the drawing and the pipe sizing</span></div><div id="estBom"></div></div>\n    </div>\n    <div class="stack estside">`);
rep(`job=load()||sampleJob();`, src("mapper.js") + "\n" + src("account.js") + "\n" + src("system.js") + `\njob=load()||sampleJob();`);
rep(`renderJob();renderWiz();renderChip();\n`, `renderJob();renderWiz();renderChip();loadCfg();loadAccount();\n`);

s = s.replace("__PB__", () => src("pb.json")).replace("__SAMPLE__", () => src("sample.json"));
const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>
${s}
</body></html>
`;
fs.mkdirSync(path.join(__dirname, "public"), { recursive: true });
fs.writeFileSync(path.join(__dirname, "public", "index.html"), page);
console.log("built public/index.html", page.length, "bytes");
