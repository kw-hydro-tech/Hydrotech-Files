/* ---------- Accounts, shared settings and saved jobs (hosted site) ---------- */
window.OFFICE=window.OFFICE||null;
let ME=null,OFFICES=[],PERSIST=true,SETS={markets:{}},EDIT=null,setKey=null;
async function apiFetch(url,opt={}){const o=Object.assign({},opt);if(o.method&&o.method!=="GET"&&o.body==null)o.body={};if(o.body&&typeof o.body!=="string"){o.body=JSON.stringify(o.body);o.headers=Object.assign({"Content-Type":"application/json"},o.headers||{})}
 const r=await fetch(url,o);if(r.status===401&&!/\/api\/login/.test(url)){location.href="login";throw new Error("Please sign in.")}
 const d=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(d.error||`Request failed (${r.status})`);e.status=r.status;e.data=d;throw e}return d}
async function loadAccount(){
 try{const r=await fetch("api/me");if(r.status===401){location.href="login";return}if(!r.ok)throw 0;const d=await r.json();ME=d.user;PERSIST=d.persistent;OFFICES=d.offices||[];window.OFFICE=d.office||null;if(!window.OFFICE){location.href="office";return}}
 catch(e){ME=null;renderAccount();return}
 try{SETS=await apiFetch("api/settings");window.MK_SRV=SETS.markets||{}}catch(e){}
 // the open job must belong to the chosen office
 if(job.market!==OFFICE.id){if(job.sample||!unsaved())job=blankJob();else toast(`The open job is for ${(MARKETS[job.market]||{}).label||"another office"}. Save it, then click New job to start one for ${OFFICE.name}.`);save()}
 renderAccount();renderJob();renderWiz();renderChip();}
const isAdmin=()=>!!ME&&ME.role==="admin";
function renderAccount(){const sw=$("officeSwitch"),multi=!!(ME&&OFFICES.length>1);sw.classList.toggle("static",!multi);sw.title=multi?"Switch office":"";sw.tabIndex=multi?0:-1;$("marketWrap").hidden=!!(ME&&window.OFFICE);
 $("meChip").innerHTML=ME?`<b>${esc(ME.name)}</b>${esc(ME.u)} · ${ME.role==="admin"?"Admin":"User"}`:"Settings for this browser";$("meInit").textContent=ME?ME.name.split(/\s+/).map(w=>w[0]).slice(0,2).join("").toUpperCase():"⚙";document.querySelectorAll(".needs-acct").forEach(x=>x.hidden=!ME);$("btnSave").title=ME?"Save this job so anyone in the office can reopen it":"Download the job file";renderSaved();}
function renderSaved(){const el=$("savedChip");if(!el)return;if(!ME){el.textContent="";return}
 el.textContent=job.serverUpdated?`Saved ${new Date(job.serverUpdated).toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}`:(job.sample?"":"Not saved yet");}
function jobSig(){const skip=new Set(["serverId","serverUpdated","savedTotal","_sig","mapCfg","auto","zoneTypes","activeZone"]);
 const st=v=>Array.isArray(v)?"["+v.map(st).join(",")+"]":v&&typeof v==="object"?"{"+Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>JSON.stringify(k)+":"+st(v[k])).join(",")+"}":JSON.stringify(v);
 const s=st(Object.fromEntries(Object.entries(job).filter(([k])=>!skip.has(k))));let h=0;for(let i=0;i<s.length;i+=7)h=(h*31+s.charCodeAt(i))|0;return s.length+":"+h}
const unsaved=()=>!job.sample&&jobSig()!==job._sig&&((job.items||[]).length||(job.areas||[]).length||job.customer||job.street);

/* --- activity log (admins) --- */
let AUD={kind:"signin",events:[],shown:200};
const BAD=/Failed|Locked|disabled the account|deleted|removed|overwritten/i;
async function loadAudit(){try{const d=await apiFetch("api/audit?kind="+AUD.kind);AUD.events=d.events;AUD.shown=200;
 const us=[...new Map(d.events.filter(e=>e.u).map(e=>[e.u,e.name||e.u])).entries()].sort((a,b)=>a[1].localeCompare(b[1])),cur=$("auditUser").value;
 $("auditUser").innerHTML=`<option value="">Everyone</option>`+us.map(([u,n])=>`<option value="${esc(u)}"${u===cur?" selected":""}>${esc(n)}${n!==u?" ("+esc(u)+")":""}</option>`).join("");renderAudit()}
 catch(e){$("auditNote").textContent=e.message}}
function auditRows(){const q=$("auditQ").value.trim().toLowerCase(),u=$("auditUser").value,days=+$("auditDays").value,fail=$("auditFail").checked,since=days?Date.now()-days*864e5:0;
 return AUD.events.filter(e=>(!u||e.u===u)&&(!since||Date.parse(e.t)>=since)&&(!fail||BAD.test(e.action+" "+e.detail))&&(!q||[e.u,e.name,e.action,e.detail,e.ip].join(" ").toLowerCase().includes(q)))}
function renderAudit(){document.querySelectorAll("[data-akind]").forEach(b=>b.setAttribute("aria-selected",b.dataset.akind===AUD.kind));
 $("auditFailWrap").querySelector("input").nextSibling.textContent=AUD.kind==="signin"?" Failed only":" Deletions and overwrites only";
 const R=auditRows(),S=R.slice(0,AUD.shown),si=AUD.kind==="signin";
 const fails=si?R.filter(e=>/Failed|Locked/.test(e.action)).length:0;
 $("auditNote").textContent=`${R.length} event${R.length===1?"":"s"}${si&&fails?` · ${fails} failed or locked`:""}. Times are shown in your time zone. The log keeps the most recent 20,000 events.`;
 $("auditTable").innerHTML=`<thead><tr><th>When</th><th>Who</th><th>${si?"Event":"Change"}</th><th>Details</th>${si?"<th>IP address</th>":""}</tr></thead><tbody>`+
  (S.map(e=>`<tr><td class="when" title="${esc(e.t)}">${new Date(e.t).toLocaleString([],{month:"short",day:"numeric",year:"2-digit",hour:"numeric",minute:"2-digit"})}</td><td>${esc(e.name||e.u||"—")}${e.name&&e.u?`<div class="muted" style="font-size:11px">${esc(e.u)}</div>`:""}</td>
   <td><span class="apill${BAD.test(e.action+" "+e.detail)?" bad":e.action==="Signed in"?" ok":""}">${esc(e.action)}</span></td><td>${esc(e.detail)}</td>${si?`<td class="ip">${esc(e.ip)}</td>`:""}</tr>`).join("")||`<tr><td colspan="5" class="muted" style="padding:14px">Nothing matches.</td></tr>`)+"</tbody>";
 $("auditMore").hidden=R.length<=AUD.shown;$("auditMore").textContent=`Show more (${R.length-AUD.shown} more)`;}
function auditCsv(){const R=auditRows(),q=v=>`"${String(v??"").replace(/"/g,'""')}"`;
 const csv=["Time (UTC),Username,Name,Action,Details,IP address",...R.map(e=>[e.t,e.u,e.name,e.action,e.detail,e.ip].map(q).join(","))].join("\r\n");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download=`${AUD.kind==="signin"?"Sign_in_log":"Change_log"}_${new Date().toISOString().slice(0,10)}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
document.addEventListener("click",e=>{const k=e.target.closest("[data-akind]");if(k){AUD.kind=k.dataset.akind;$("auditFail").checked=false;loadAudit();return}
 if(e.target.id==="auditRefresh")loadAudit();else if(e.target.id==="auditCsv")auditCsv();else if(e.target.id==="auditMore"){AUD.shown+=200;renderAudit()}});
document.addEventListener("input",e=>{if(["auditQ","auditUser","auditDays","auditFail"].includes(e.target.id)){AUD.shown=200;renderAudit()}});

/* --- save --- */
async function saveJob(force){
 if(!ME){if(typeof download==="function")download("job");return}
 if(job.sample){toast("This is the sample job. Click New job to start your own, then save it.");return}
 if(!job.customer&&!job.street){toast("Add a customer name or address before saving.");showTab("job");return}
 const b=$("btnSave");b.disabled=true;b.textContent="Saving…";
 try{try{job.savedTotal=Math.round(compute().total*100)/100}catch(e){}
  const body={job:Object.assign({},job,{_sig:undefined}),baseUpdated:job.serverUpdated||null,force:!!force};
  const d=job.serverId?await apiFetch(`api/jobs/${job.serverId}`,{method:"PUT",body}):await apiFetch("api/jobs",{method:"POST",body});
  job.serverId=d.meta.id;job.serverUpdated=d.meta.updated;job._sig=jobSig();save();renderSaved();toast("Job saved");}
 catch(e){if(e.status===409){const m=e.data.meta||{};b.disabled=false;b.textContent="Save";
   if(confirm(`${m.updatedByName||m.updatedBy||"Someone"} saved this job at ${new Date(m.updated).toLocaleString()} after you opened it.\n\nSave anyway and replace their version?`))return saveJob(true);return}
  toast(e.message||"Save failed")}
 b.disabled=false;b.textContent="Save";}

/* --- open --- */
let JOBS=[];
async function openJobs(){if(!ME){$("loadJob").click();return}
 $("jobsModal").hidden=false;$("jobsQ").value="";$("jobsList").innerHTML=`<div class="muted" style="padding:12px 0">Loading…</div>`;$("jobsQ").focus();
 try{JOBS=(await apiFetch("api/jobs")).jobs;renderJobs()}catch(e){$("jobsList").innerHTML=`<div class="muted" style="padding:12px 0">${esc(e.message)}</div>`}}
function renderJobs(){const q=$("jobsQ").value.trim().toLowerCase(),M=Object.fromEntries(Object.entries(MARKETS).map(([k,v])=>[k,v.label]));
 const all=$("jobsAll").checked,L=JOBS.filter(j=>(all||!window.OFFICE||j.market===OFFICE.id)&&(!q||[j.customer,j.street,j.city,j.zip,j.updatedByName].join(" ").toLowerCase().includes(q)));
 $("jobsList").innerHTML=L.length?`<table class="t"><thead><tr><th>Customer</th><th>Address</th><th>Company</th><th style="text-align:right">Total</th><th>Last saved</th><th></th></tr></thead><tbody>${L.map(j=>`<tr>
  <td><b>${esc(j.customer||"(no name)")}</b></td><td>${esc([j.street,j.city].filter(Boolean).join(", "))}</td><td>${esc(M[j.market]||"")}</td>
  <td style="text-align:right">${j.total?fmt$(j.total):""}</td><td>${esc(new Date(j.updated).toLocaleDateString())} · ${esc(j.updatedByName||j.updatedBy)}</td>
  <td style="white-space:nowrap;text-align:right"><button class="btn primary" data-open="${j.id}">Open</button>${isAdmin()||j.createdBy===ME.u?` <button class="btn" data-del="${j.id}" title="Delete">Delete</button>`:""}</td></tr>`).join("")}</tbody></table>`
  :`<div class="muted" style="padding:12px 0">${JOBS.length?(all?"No saved jobs match.":`No saved ${esc(OFFICE?OFFICE.name:"")} jobs match. Tick All offices to search every office.`):"No saved jobs yet. Use Save job to keep one here."}</div>`;}
async function openJob(id){const meta=JOBS.find(x=>x.id===id);
 if(meta&&window.OFFICE&&meta.market&&meta.market!==OFFICE.id){const o=OFFICES.find(x=>x.id===meta.market);
  if(!o){toast("That job belongs to an office you don't have access to.");return}
  if(!confirm(`This job belongs to ${o.name}. Switch to that office and open it?`))return;
  try{await apiFetch("api/office",{method:"POST",body:{id:o.id}});window.OFFICE=o;renderAccount()}catch(e){toast(e.message);return}}
 if(unsaved()&&!confirm("The current job has changes that aren't saved. Open the other job anyway?"))return;
 try{const d=await apiFetch(`api/jobs/${id}`);job=Object.assign(blankJob(),d.job);job.site=Object.assign(blankJob().site,d.job.site||{});
  job.serverId=d.meta.id;job.serverUpdated=d.meta.updated;job._sig=jobSig();history=[];sel=null;save();$("jobsModal").hidden=true;showTab("job");renderChip();renderSaved();toast("Job opened")}
 catch(e){toast(e.message)}}
async function delJob(id){const j=JOBS.find(x=>x.id===id);if(!confirm(`Delete the saved job for ${j&&j.customer||"this customer"}? This can't be undone.`))return;
 try{await apiFetch(`api/jobs/${id}`,{method:"DELETE"});JOBS=JOBS.filter(x=>x.id!==id);if(job.serverId===id){delete job.serverId;delete job.serverUpdated;save();renderSaved()}renderJobs();toast("Job deleted")}catch(e){toast(e.message)}}

/* --- settings page --- */
function localOver(){try{return JSON.parse(localStorage.getItem(MK_LS)||"{}")}catch(e){return{}}}
function renderSettings(){
 if(!EDIT)EDIT=JSON.parse(JSON.stringify(ME?(SETS.markets||{}):localOver()));
 setKey=setKey||(window.OFFICE?OFFICE.id:mk().key);const canEdit=!ME||isAdmin();
 $("setStoreWarn").hidden=!(ME&&isAdmin()&&!PERSIST);
 $("setMk").innerHTML=Object.entries(MARKETS).map(([k,v])=>`<option value="${k}"${k===setKey?" selected":""}>${esc((EDIT[k]&&EDIT[k].name)||v.label)}</option>`).join("");
 const o=Object.assign({},MARKETS[setKey],EDIT[setKey]||{});
 $("setFields").innerHTML=MK_FIELDS.map(([f,l])=>`<label class="f">${l}<input id="set_${f}" value="${esc(o[f]||"")}"${canEdit?"":" disabled"}${f!=="short"&&!String(o[f]||"").trim()?' style="border-color:var(--warn)"':""}></label>`).join("");
 $("setSave").hidden=$("setReset").hidden=!canEdit;$("setNote").textContent=ME?(isAdmin()?"Shared by everyone who signs in. Used on the schematic, pick lists, requisition, summary and ServiceTitan import.":"Only admins can change these."):"Saved in this browser.";
 const lo=localOver();$("setImport").hidden=!(ME&&isAdmin()&&Object.keys(lo).length&&!Object.keys(SETS.markets||{}).length);
 $("usersSec").hidden=!(ME&&isAdmin());$("auditSec").hidden=!(ME&&isAdmin());if(ME&&isAdmin())loadAudit();$("meSec").hidden=!ME;
 if(ME){$("meLine").innerHTML=`Signed in as <b>${esc(ME.name)}</b> (${esc(ME.u)}) · ${ME.role==="admin"?"Admin":"User"}`;if(isAdmin())loadUsers()}}
async function saveSettings(){if(!ME){localStorage.setItem(MK_LS,JSON.stringify(EDIT));toast("Company settings saved in this browser");renderJob();renderChip();return}
 try{SETS=await apiFetch("api/settings",{method:"PUT",body:{markets:EDIT}});window.MK_SRV=SETS.markets;EDIT=null;renderSettings();renderChip();toast("Company settings saved for everyone")}catch(e){toast(e.message)}}
let USERS=[];
function renderNewUserOffices(){const el=$("nu_offs");if(el&&!el.children.length)el.innerHTML=Object.entries(MARKETS).map(([k,v])=>`<label style="display:inline-flex;gap:5px;align-items:center;margin-right:12px"><input type="checkbox" value="${k}" checked>${esc(v.label)}</label>`).join("")}
async function loadUsers(){renderNewUserOffices();try{USERS=(await apiFetch("api/users")).users;renderUsers()}catch(e){$("userTable").innerHTML=`<tr><td>${esc(e.message)}</td></tr>`}}
function renderUsers(){const OF=Object.entries(MARKETS);$("userTable").innerHTML=`<thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Offices</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead><tbody>${USERS.map(u=>{const me=u.u===ME.u;return`<tr>
 <td><b>${esc(u.name)}</b>${me?' <span class="pill">You</span>':""}</td><td class="mono">${esc(u.u)}</td>
 <td>${me?(u.role==="admin"?"Admin":"User"):`<select data-role="${esc(u.u)}"><option value="user"${u.role==="user"?" selected":""}>User</option><option value="admin"${u.role==="admin"?" selected":""}>Admin</option></select>`}</td>
 <td style="font-size:12px">${OF.map(([k,v])=>`<label style="display:inline-flex;gap:4px;align-items:center;margin-right:8px;white-space:nowrap"><input type="checkbox" data-off="${esc(u.u)}" value="${k}"${!u.offices.length||u.offices.includes(k)?" checked":""}>${esc(v.short||v.label)}</label>`).join("")}</td>
 <td>${u.disabled?'<span class="pill warn">Disabled</span>':'<span class="pill ok">Active</span>'}</td><td>${u.lastLogin?esc(new Date(u.lastLogin).toLocaleDateString()):"Never"}</td>
 <td style="white-space:nowrap;text-align:right">${me?"":`<button class="btn" data-reset="${esc(u.u)}">Reset password</button> <button class="btn" data-dis="${esc(u.u)}">${u.disabled?"Enable":"Disable"}</button> <button class="btn" data-rm="${esc(u.u)}">Remove</button>`}</td></tr>`}).join("")}</tbody>`}
async function userPatch(u,patch,msg){try{await apiFetch(`api/users/${encodeURIComponent(u)}`,{method:"PATCH",body:patch});toast(msg);loadUsers()}catch(e){toast(e.message);loadUsers()}}
async function addUser(){const offs=[...document.querySelectorAll("#nu_offs input:checked")].map(i=>i.value),b={name:$("nu_name").value.trim(),u:$("nu_u").value.trim(),password:$("nu_pw").value,role:$("nu_role").value,offices:offs.length===Object.keys(MARKETS).length?[]:offs};
 if(!offs.length){toast("Give the user at least one office.");return}
 if(!b.u||!b.password){toast("Enter a username and a temporary password.");return}
 try{await apiFetch("api/users",{method:"POST",body:b});["nu_name","nu_u","nu_pw"].forEach(i=>$(i).value="");$("nu_role").value="user";toast(`Added ${b.name||b.u}. Give them their username and temporary password.`);loadUsers()}catch(e){toast(e.message)}}
async function changePw(){const c=$("pw_cur").value,n=$("pw_new").value;if(n!==$("pw_new2").value){toast("The new passwords don't match.");return}
 try{await apiFetch(`api/users/${encodeURIComponent(ME.u)}`,{method:"PATCH",body:{current:c,password:n}});["pw_cur","pw_new","pw_new2"].forEach(i=>$(i).value="");toast("Password changed")}catch(e){toast(e.message)}}
async function logout(){if(unsaved()&&!confirm("This job has changes that aren't saved. Sign out anyway?"))return;try{await apiFetch("api/logout",{method:"POST",body:{}})}catch(e){}location.href="login"}

document.addEventListener("click",e=>{const t=e.target.closest("button")||e.target,id=t.id;
 if(id==="btnSave")saveJob();else if(id==="btnOpen")openJobs();else if(id==="btnSettings")showTab("settings");else if(id==="setBack")showTab("job");else if(id==="officeSwitch"&&unsaved()&&!confirm("This job has changes that aren't saved. Switch office anyway?"))e.preventDefault();
 else if(id==="jobsClose"||id==="jobsModal")$("jobsModal").hidden=true;else if(id==="jobsFile"){$("jobsModal").hidden=true;$("loadJob").click()}
 else if(t.dataset.open)openJob(t.dataset.open);else if(t.dataset.del)delJob(t.dataset.del);
 else if(id==="setSave")saveSettings();else if(id==="setReset"){delete EDIT[setKey];renderSettings();toast("Reset to defaults. Click Save to keep it.")}
 else if(id==="setImport"){EDIT=localOver();renderSettings();toast("Loaded the settings saved in this browser. Click Save to share them.")}
 else if(id==="nuAdd")addUser();else if(id==="pwSave")changePw();else if(id==="btnLogout"||id==="btnLogout2")logout();
 else if(t.dataset.reset){const pw=prompt(`New temporary password for ${t.dataset.reset} (at least 8 characters):`);if(pw)userPatch(t.dataset.reset,{password:pw},"Password reset. Give them the new password.")}
 else if(t.dataset.dis){const u=USERS.find(x=>x.u===t.dataset.dis);userPatch(u.u,{disabled:!u.disabled},u.disabled?"User enabled":"User disabled. They are signed out.")}
 else if(t.dataset.rm){if(confirm(`Remove ${t.dataset.rm}? They will no longer be able to sign in.`))apiFetch(`api/users/${encodeURIComponent(t.dataset.rm)}`,{method:"DELETE"}).then(()=>{toast("User removed");loadUsers()},er=>toast(er.message))}});
document.addEventListener("input",e=>{const id=e.target.id||"";if(id==="jobsQ"||id==="jobsAll")renderJobs();
 if(id.startsWith("set_")){const f=id.slice(4);EDIT[setKey]=Object.assign({},EDIT[setKey]||{},{[f]:e.target.value});e.target.style.borderColor=e.target.value.trim()||f==="short"?"":"var(--warn)"}});
document.addEventListener("change",e=>{if(e.target.id==="setMk"){setKey=e.target.value;renderSettings()}if(e.target.dataset.role)userPatch(e.target.dataset.role,{role:e.target.value},"Role updated");
 if(e.target.dataset.off){const u=e.target.dataset.off,boxes=[...document.querySelectorAll(`input[data-off="${CSS.escape(u)}"]`)],on=boxes.filter(b=>b.checked).map(b=>b.value);
  if(!on.length){e.target.checked=true;toast("Each user needs at least one office.");return}userPatch(u,{offices:on.length===boxes.length?[]:on},"Offices updated")}});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("jobsModal").hidden)$("jobsModal").hidden=true;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();saveJob()}});
window.addEventListener("beforeunload",e=>{if(ME&&job.serverId&&unsaved()){e.preventDefault();e.returnValue=""}});
