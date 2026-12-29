/* ---------- System engineering: hydraulics, coverage, wiring, water budget, materials, design check ---------- */
// US units throughout: psi, GPM, feet, inches. Formulas are standard (Hazen-Williams friction, Joukowsky surge,
// Christiansen CU, low-quarter DU). Equipment numbers are typical published values; adjust in Design parameters.
const HYD_DEF={static:60,measured:false,meter:"0.625",supply:"",main:"1",elev:0,lat:"auto",soil:"loam",turf:"cool",price:8,maxV:5,close:1};
function hydCfg(){job.hyd=Object.assign({},HYD_DEF,job.hyd||{});return job.hyd}
const PVC200={"0.75":{n:'3/4"',id:0.930},"1":{n:'1"',id:1.189},"1.25":{n:'1-1/4"',id:1.502},"1.5":{n:'1-1/2"',id:1.720},"2":{n:'2"',id:2.149}};
const CUM={"0.75":{n:'3/4"',id:0.811},"1":{n:'1"',id:1.055}};
const LAT_SIZES=["0.75","1","1.25","1.5","2"];
const hwPsiFt=(q,d,C=150)=>q<=0?0:4.52*Math.pow(q,1.852)/(Math.pow(C,1.852)*Math.pow(d,4.8704));
const vel=(q,d)=>0.4085*q/(d*d);
function curve(T,q){if(q<=0)return 0;if(q<=T[0][0])return T[0][1]*q/T[0][0];
 for(let i=1;i<T.length;i++)if(q<=T[i][0]){const a=T[i-1],b=T[i];return a[1]+(b[1]-a[1])*(q-a[0])/(b[0]-a[0])}
 const a=T[T.length-2],b=T[T.length-1];return b[1]+(b[1]-a[1])*(q-b[0])/(b[0]-a[0])}
const METER={"0.625":{n:'5/8"',safe:15,T:[[5,1],[10,3.5],[15,7.5],[20,13]]},"0.75":{n:'3/4"',safe:22,T:[[10,2],[15,4],[20,6.5],[30,13]]},"1":{n:'1"',safe:37,T:[[10,1],[20,2.5],[30,5],[40,8.5],[50,13]]}};
const BFLOSS={PVB34:{n:'3/4" PVB',T:[[5,4],[10,6],[15,8],[20,11]]},PVB1:{n:'1" PVB',T:[[10,4],[20,6],[30,9]]},RPZ34:{n:'3/4" RPZ',T:[[5,10],[10,11.5],[15,13],[20,15]]}};
const VALVE_LOSS=[[5,1],[10,1.5],[20,2.9],[30,4.6],[40,7]]; // Hunter PGV 1"
const HEADS={rotor:{name:"PGP Ultra rotor",min:40,max:70,reg:false,prof:"tri"},spray:{name:"PRS40 spray + MP Rotator",min:40,max:70,reg:true,prof:"flat"},shrub:{name:"Shrub spray",min:30,max:70,reg:false,prof:"flat"}};
const SOL={inrush:0.35,hold:0.20,vctl:24,vmin:20}; // PGV solenoid, controller output, minimum at the solenoid
const AWG={"18":6.385,"16":4.016,"14":2.525,"12":1.588}; // ohms per 1000 ft
const SOIL={clay:{n:"Clay",cyc:0.15,inf:0.15},loam:{n:"Loam",cyc:0.3,inf:0.35},sand:{n:"Sand",cyc:0.5,inf:0.75}};
const KC={cool:0.8,warm:0.6};
// Typical monthly reference ET and rainfall (inches), April to October, for each office's region.
const MONTHS=["Apr","May","Jun","Jul","Aug","Sep","Oct"],MDAYS=[30,31,30,31,31,30,31];
const CLIMATE={VA:{eto:[3.3,4.4,5.1,5.5,4.8,3.4,2.2],rain:[3.4,4.2,3.9,3.8,3.4,4.0,3.6]},NE:{eto:[3.9,5.0,6.3,7.0,5.9,4.3,2.9],rain:[3.0,4.6,4.4,3.9,3.6,3.0,2.1]},
 MO:{eto:[3.6,4.6,5.6,6.2,5.4,3.9,2.6],rain:[4.3,4.8,4.3,4.1,3.0,3.2,3.4]},NJ:{eto:[3.1,4.2,5.0,5.4,4.6,3.2,2.0],rain:[3.9,3.8,4.0,4.6,4.2,3.9,3.9]}};

const headR=h=>h.r||(h.type==="rotor"?autoCfg().rotS:h.type==="spray"?autoCfg().sprS:12);
const headArc=h=>h.arc||(job.pxPerFt&&(job.areas||[]).some(a=>a.type==="lawn")?arcOf([h.x,h.y],job.pxPerFt):360);
const headGpm=h=>h.gpm||Math.round(gpmOf(h.type,headArc(h))*100)/100;
const sysHeads=()=>job.items.filter(i=>HEADS[i.type]);
const sizeName=s=>(PVC200[s]||{}).n||s;

/* --- mainline path length from the backflow to a point (ft) --- */
function alongPoly(P,p){let best={d:Infinity,at:0},acc=0;for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);
 const t=L?Math.max(0,Math.min(1,((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/(L*L))):0,q=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])],d=Math.hypot(p[0]-q[0],p[1]-q[1]);
 if(d<best.d)best={d,at:acc+t*L};acc+=L}return best}
function mainPathFt(p){const F=job.pxPerFt||1,M=job.lines.filter(l=>l.type==="mainline"),bf=job.items.find(i=>i.type==="backflow");
 if(!M.length)return bf?Math.hypot(p[0]-bf.x,p[1]-bf.y)/F*1.2:0;
 let first=M[0];if(bf)first=M.reduce((m,l)=>Math.hypot(l.pts[0][0]-bf.x,l.pts[0][1]-bf.y)<Math.hypot(m.pts[0][0]-bf.x,m.pts[0][1]-bf.y)?l:m,M[0]);
 let best=null;M.forEach(l=>{const r=alongPoly(l.pts,p);if(!best||r.d<best.d)best={...r,l}});
 return (best.at+(best.l!==first?alongPoly(first.pts,best.l.pts[0]).at:0)+best.d)/F}
function supplyFt(){const s=job.lines.filter(l=>l.type==="supply").reduce((a,l)=>a+polyLen(l.pts),0);return s&&job.pxPerFt?s/job.pxPerFt:(job.autoInfo&&job.autoInfo.supFt)||20}
const bfKey=()=>(job.conn||"OUT-PVB34").split("-")[1];
const supplySize=()=>hydCfg().supply||(bfKey()==="PVB1"?"1":"0.75");

/* --- zone pipe tree: from the drawn laterals, or straight-line estimate --- */
function zoneTree(n){const F=job.pxPerFt||1,valve=job.items.find(i=>i.type==="valve"&&i.zone===n),heads=sysHeads().filter(i=>i.zone===n);
 if(!valve||!heads.length)return null;
 const key=(x,y)=>Math.round(x)+","+Math.round(y),N=new Map(),node=(x,y,item)=>{const k=key(x,y);let o=N.get(k);if(!o){o={k,x,y,item:null,adj:[]};N.set(k,o)}if(item)o.item=item;return o};
 const root=node(valve.x,valve.y,valve);heads.forEach(h=>node(h.x,h.y,h));
 const E=[];(job.laterals||[]).filter(l=>l.zone===n).forEach(l=>{const a=node(...l.pts[0]),b=node(...l.pts[l.pts.length-1]);const e={a,b,pts:l.pts,len:polyLen(l.pts)/F,bends:Math.max(0,l.pts.length-2)};E.push(e);a.adj.push(e);b.adj.push(e)});
 const seen=new Set([root.k]),order=[root],par=new Map();for(let i=0;i<order.length;i++){const u=order[i];u.adj.forEach(e=>{const v=e.a===u?e.b:e.a;if(!seen.has(v.k)){seen.add(v.k);par.set(v.k,{e,u});order.push(v)}})}
 let est=false;
 if(!heads.every(h=>seen.has(key(h.x,h.y)))){est=true;N.clear();E.length=0;par.clear();const r=node(valve.x,valve.y,valve),H=heads.map(h=>node(h.x,h.y,h)),inT=[r],rest=new Set(H);order.length=0;order.push(r);
  while(rest.size){let bu=null,bv=null,bd=Infinity;inT.forEach(u=>rest.forEach(v=>{const d=Math.hypot(u.x-v.x,u.y-v.y);if(d<bd){bd=d;bu=u;bv=v}}));
   const e={a:bu,b:bv,pts:[[bu.x,bu.y],[bv.x,bv.y]],len:bd/F*1.1,bends:0};E.push(e);par.set(bv.k,{e,u:bu});inT.push(bv);rest.delete(bv);order.push(bv)}}
 const ch=new Map();order.forEach(v=>ch.set(v.k,[]));order.slice(1).forEach(v=>{const p=par.get(v.k);if(p)ch.get(p.u.k).push(v)});
 const q=new Map();for(let i=order.length-1;i>=0;i--){const v=order[i];q.set(v.k,(v.item&&HEADS[v.item.type]?headGpm(v.item):0)+ch.get(v.k).reduce((a,c)=>a+q.get(c.k),0))}
 const segs=order.slice(1).map(v=>{const p=par.get(v.k);return{from:p.u,to:v,len:p.e.len,bends:p.e.bends,pts:p.e.pts,q:q.get(v.k)}});
 return{n,valve,heads,root,order,ch,segs,q:q.get(root.k),est}}

/* --- hydraulics --- */
function zoneHydro(T){const C=hydCfg(),F=job.pxPerFt||1,Q=T.q;
 const sup=supplySize(),supD=CUM[sup].id,supFt=supplyFt(),mainD=(PVC200[C.main]||PVC200["1"]).id,mainFt=mainPathFt([T.valve.x,T.valve.y]);
 const loss={meter:curve(METER[C.meter].T,Q),supply:hwPsiFt(Q,supD,130)*supFt*1.15,backflow:curve((BFLOSS[bfKey()]||BFLOSS.PVB34).T,Q),main:hwPsiFt(Q,mainD)*mainFt*1.1,valve:curve(VALVE_LOSS,Q),elev:0.433*(+C.elev||0)};
 const pin=+C.static-loss.meter-loss.supply-loss.backflow-loss.main,p0=pin-loss.valve-loss.elev;
 const fix=C.lat!=="auto"?C.lat:null;
 T.segs.forEach(s=>{s.size=fix||LAT_SIZES.find(z=>vel(s.q,PVC200[z].id)<=C.maxV)||"2"});
 const req=Math.max(...T.heads.map(h=>HEADS[h.type].min)),needVar=T.heads.some(h=>!HEADS[h.type].reg);
 const run=()=>{const P=new Map([[T.root.k,p0]]);T.segs.forEach(s=>{s.hf=hwPsiFt(s.q,PVC200[s.size].id)*s.len*1.1;s.v=vel(s.q,PVC200[s.size].id);P.set(s.to.k,P.get(s.from.k)-s.hf)});
  const hp=T.heads.map(h=>({h,p:P.get(Math.round(h.x)+","+Math.round(h.y))}));const mn=hp.reduce((m,x)=>x.p<m.p?x:m,hp[0]),mx=Math.max(...hp.map(x=>x.p));
  return{P,hp,min:mn.p,worst:mn.h,max:mx,vr:mx>0?(mx-mn.p)/mx*100:0}};
 let R=run();
 if(!fix&&p0>req)for(let it=0;it<40&&(R.min<req||(needVar&&R.vr>20));it++){const path=[];let k=Math.round(R.worst.x)+","+Math.round(R.worst.y);
  while(k!==T.root.k){const s=T.segs.find(s=>s.to.k===k);if(!s)break;path.push(s);k=s.from.k}
  const c=path.filter(s=>s.size!=="2").sort((a,b)=>b.hf-a.hf)[0];if(!c)break;c.size=LAT_SIZES[LAT_SIZES.indexOf(c.size)+1];R=run()}
 const pipes={};T.segs.forEach(s=>pipes[s.size]=(pipes[s.size]||0)+s.len);
 const vmax=Math.max(0,...T.segs.map(s=>s.v)),vmain=vel(Q,mainD),vsup=vel(Q,supD);
 // critical path profile (valve -> worst head)
 const prof=[];{let k=Math.round(R.worst.x)+","+Math.round(R.worst.y);const chain=[];while(k!==T.root.k){const s=T.segs.find(s=>s.to.k===k);if(!s)break;chain.unshift(s);k=s.from.k}
  let d=0;prof.push([0,p0]);chain.forEach(s=>{d+=s.len;prof.push([d,R.P.get(s.to.k)])})}
 const issues=[];if(R.min<req)issues.push(`lowest head ${R.min.toFixed(0)} psi, needs ${req}`);if(needVar&&R.vr>20)issues.push(`pressure varies ${R.vr.toFixed(0)}% across rotors`);
 if(vmax>C.maxV+0.05)issues.push(`lateral velocity ${vmax.toFixed(1)} ft/s`);if(R.max>70&&needVar)issues.push(`heads over 70 psi; add pressure regulation`);
 return{n:T.n,q:Q,loss,pin,p0,min:R.min,max:R.max,vr:R.vr,req,worst:R.worst,P:R.P,hp:R.hp,segs:T.segs,pipes,vmax,vmain,vsup,mainFt,supFt,prof,est:T.est,issues,ok:!issues.length}}

/* --- coverage --- */
function headDir(h,arc,r){if(arc>=360)return 0;const N=72,ok=[];for(let k=0;k<N;k++){const t=k*2*Math.PI/N;ok.push(inReg([h.x+Math.cos(t)*r*.5,h.y+Math.sin(t)*r*.5])?1:0)}
 const w=Math.max(1,Math.round(arc/5));let best=0,bs=0;for(let s=0;s<N;s++){let c=0;for(let j=0;j<w;j++)c+=ok[(s+j)%N];if(c>best){best=c;bs=s}}return (bs+(w-1)/2)*2*Math.PI/N}
function coverage(){const F=job.pxPerFt;if(!F||!(job.areas||[]).some(a=>a.type==="lawn"))return null;
 const hs=sysHeads().filter(h=>h.zone);if(!hs.length)return null;
 const H=hs.map(h=>{const arc=headArc(h),rf=headR(h),r=rf*F,th=arc*Math.PI/180,prof=HEADS[h.type].prof,norm=prof==="tri"?th*rf*rf/6:th*rf*rf*0.4;
  return{h,x:h.x,y:h.y,r,arc,zone:h.zone,dir:headDir(h,arc,r),k:96.25*headGpm(h)/norm,prof}});
 const w=world(),cs=2*F,nx=Math.ceil(w.w/cs),ny=Math.ceil(w.h/cs),A=4,land={lawn:0,bed:0,building:0,drive:0,walk:0,out:0},cells=[];let tot=0;
 for(let yy=0;yy<ny;yy++)for(let xx=0;xx<nx;xx++){const px=(xx+.5)*cs,py=(yy+.5)*cs;let z=null,any=false,nd=Infinity,nz=null;
  for(const o of H){const dx=px-o.x,dy=py-o.y,d=Math.hypot(dx,dy);if(d>=o.r)continue;
   if(o.arc<360){let a=Math.atan2(dy,dx)-o.dir;a=Math.atan2(Math.sin(a),Math.cos(a));if(Math.abs(a)>o.arc*Math.PI/360)continue}
   const x=d/o.r,v=o.k*(o.prof==="tri"?1-x:1-0.6*x*x);if(!any){z={};any=true}z[o.zone]=(z[o.zone]||0)+v;if(d/o.r<nd){nd=d/o.r;nz=o.zone}}
  const c=cls([px,py]);if(any){const s=Object.values(z).reduce((a,b)=>a+b,0);land[c]+=s*A;tot+=s*A}
  if(c==="lawn")cells.push({x:px,y:py,z:z||{},zone:nz})}
 if(!cells.length)return null;
 const Z={};cells.forEach(c=>{if(c.zone!=null){(Z[c.zone]=Z[c.zone]||{n:c.zone,cells:[],own:0}).cells.push(c);Z[c.zone].own+=c.z[c.zone]||0}});
 Object.values(Z).forEach(o=>o.pr=o.own/o.cells.length);
 cells.forEach(c=>{c.d=Object.entries(c.z).reduce((a,[n,v])=>a+(Z[n]&&Z[n].pr?v/Z[n].pr:0),0)});
 const stats=arr=>{const n=arr.length;if(!n)return{du:0,cu:0};const m=arr.reduce((a,b)=>a+b,0)/n;if(!m)return{du:0,cu:0};const s=[...arr].sort((a,b)=>a-b),lq=s.slice(0,Math.max(1,Math.floor(n/4)));
  return{du:lq.reduce((a,b)=>a+b,0)/lq.length/m,cu:1-arr.reduce((a,b)=>a+Math.abs(b-m),0)/(n*m),mean:m}};
 const sys=stats(cells.map(c=>c.d)),dry=cells.filter(c=>c.d<0.5*sys.mean).length/cells.length;
 const zones=Object.values(Z).sort((a,b)=>a.n-b.n).map(o=>({n:o.n,pr:o.pr,area:o.cells.length*A,...stats(o.cells.map(c=>c.d)),heads:H.filter(h=>h.zone===o.n).length}));
 const over=tot?(land.building+land.drive+land.walk+land.out)/tot:0;
 return{cells,cs,zones,du:sys.du,cu:sys.cu,mean:sys.mean,dry,lawnSqft:cells.length*A,land,tot,over,bedPct:tot?land.bed/tot:0}}

/* --- wiring --- */
function wiring(){const ctl=job.items.find(i=>i.type==="controller"),V=job.items.filter(i=>i.type==="valve"&&i.zone);if(!ctl||!V.length)return null;
 const F=job.pxPerFt||1,wl=job.lines.filter(l=>l.type==="wire");
 const near=V.reduce((m,v)=>Math.hypot(v.x-ctl.x,v.y-ctl.y)<Math.hypot(m.x-ctl.x,m.y-ctl.y)?v:m,V[0]);
 const base=wl.length?wl.reduce((a,l)=>a+polyLen(l.pts),0)/F:(job.autoInfo&&job.autoInfo.wireFt)||Math.hypot(near.x-ctl.x,near.y-ctl.y)/F*1.25;
 const mp=V.map(v=>mainPathFt([v.x,v.y])),m0=Math.min(...mp),master=count("master")>0;
 const rows=V.map((v,i)=>{const L=Math.round(base+Math.max(0,mp[i]-m0-10)+10);
  const volt=g=>{const r=AWG[g]/1000;return SOL.vctl-(SOL.inrush*r*L+(SOL.inrush+(master?SOL.hold:0))*r*L)};
  const g=["18","16","14","12"].find(g=>volt(g)>=SOL.vmin)||"12";return{zone:v.zone,L,v18:volt("18"),gauge:g,vg:volt(g),ok:volt("18")>=SOL.vmin}}).sort((a,b)=>a.zone-b.zone);
 const cond=V.length+1+(master?1:0)+1,cable=cond<=8?"8":cond<=13?"13":"2 × 8";
 const sites=[];V.forEach(v=>{if(!sites.some(s=>Math.hypot(s.x-v.x,s.y-v.y)<10*F))sites.push(v)});
 const cableFt=Math.round(base+sites.reduce((a,s)=>a+Math.max(0,mainPathFt([s.x,s.y])-m0),0)+10*sites.length);
 return{rows,cond,cable,cableFt,connectors:(V.length+(master?1:0))*2+2,master,base:Math.round(base),allOk:rows.every(r=>r.ok),sites:sites.length}}

/* --- water budget --- */
function waterBudget(cov,H){const C=hydCfg(),st=(job.state||mk().state||"VA").toUpperCase(),cl=CLIMATE[st]||CLIMATE.VA,kc=KC[C.turf]||0.8;
 const area=cov?cov.lawnSqft:(job.areas||[]).filter(a=>a.type==="lawn").reduce((a,x)=>a+Math.abs(x.pts.reduce((s,p,i)=>{const q=x.pts[(i+1)%x.pts.length];return s+p[0]*q[1]-q[0]*p[1]},0)/2),0)/((job.pxPerFt||1)**2);
 const ie=Math.max(0.5,Math.min(0.85,cov?cov.du:0.7));
 const months=MONTHS.map((m,i)=>{const net=Math.max(0,cl.eto[i]*kc-0.5*cl.rain[i]),gross=net/ie,gal=gross*area*0.623;return{m,eto:cl.eto[i],rain:cl.rain[i],net,gross,gal,cost:gal/1000*(+C.price||0),days:MDAYS[i]}});
 const peak=months.reduce((a,b)=>b.gross/b.days>a.gross/a.days?b:a,months[0]),wk=peak.gross/peak.days*7;
 const soil=SOIL[C.soil]||SOIL.loam,days=3;
 const zr=(cov?cov.zones:[]).map(z=>{const minWk=z.pr?wk/z.pr*60:0,perDay=minWk/days,maxCyc=z.pr?soil.cyc/z.pr*60:perDay,cycles=Math.max(1,Math.ceil(perDay/Math.max(1,maxCyc)));
  return{n:z.n,pr:z.pr,minWk,perDay,cycles,perCycle:perDay/cycles}});
 const dayMin=zr.reduce((a,z)=>a+z.perDay,0);
 return{state:CLIMATE[st]?st:"VA",area,ie,kc,months,peak,wk,days,zr,dayMin,totGal:months.reduce((a,m)=>a+m.gal,0),totCost:months.reduce((a,m)=>a+m.cost,0),soil}}

/* --- materials and job cost --- */
const COST_DEF={
 PGP04:["Heads / Nozzles","Hunter PGP Ultra rotor","ea",9.5],"PROS06PRS40CV":["Heads / Nozzles","Hunter Pro-Spray PRS40 6\" w/ check valve","ea",7.25],MP200090:["Heads / Nozzles","Hunter MP Rotator nozzle","ea",6.5],PROS12SI:["Heads / Nozzles","Hunter Pro-Spray 12\" shrub","ea",8.5],
 PGV100G:["Valves","Hunter PGV 1\" valve","ea",18],
 P2C400:["Controller","Hunter Pro-C 4-station controller","ea",165],HPC400:["Controller","Hunter HPC Hydrawise 4-station controller","ea",260],PCM300:["Controller","Hunter 3-station module","ea",45],WRCLIK:["Sensor","Hunter Wireless Rain-Clik","ea",95],
 "PVC200-075":["Pipe / Fittings","PVC CL200 3/4\" pipe","ft",0.32],"1PVC200BE":["Pipe / Fittings","PVC CL200 1\" pipe","ft",0.45],"PVC200-125":["Pipe / Fittings","PVC CL200 1-1/4\" pipe","ft",0.7],"PVC200-15":["Pipe / Fittings","PVC CL200 1-1/2\" pipe","ft",0.9],"PVC200-2":["Pipe / Fittings","PVC CL200 2\" pipe","ft",1.35],
 "EHF1295-010-D":["Pipe / Fittings","1/2\" swing pipe","ft",0.25],SBE050:["Pipe / Fittings","1/2\" swing pipe elbow","ea",0.45],
 TEE:["Pipe / Fittings","PVC tee (threaded outlet)","ea",1.1],ELL:["Pipe / Fittings","PVC 90° elbow","ea",0.75],RED:["Pipe / Fittings","PVC reducer bushing","ea",0.6],MANI:["Pipe / Fittings","Manifold fittings per valve (tee, adapters)","set",4.5],
 "188HD500":["Wire","18 AWG 8-conductor irrigation wire","ft",0.32],"1813":["Wire","18 AWG 13-conductor irrigation wire","ft",0.55],"14UF":["Wire","14 AWG direct-burial wire","ft",0.2],"PT-WC3-BKGY-20":["Wire","Waterproof wire connector","ea",1.1],
 VBSTD:["Valve Boxes","12\" standard valve box with lid","ea",19],VB10:["Valve Boxes","10\" round valve box with lid","ea",9],
 "34-720AU":["Backflow / Plumbing","Wilkins 720A 3/4\" PVB","ea",95],"1-720A":["Backflow / Plumbing","Wilkins 720A 1\" PVB","ea",120],"34-375":["Backflow / Plumbing","Wilkins 375 3/4\" RPZ","ea",210],
 "75CUMP":["Backflow / Plumbing","Copper 3/4\" Type M","ft",3.2],"1CUMP":["Backflow / Plumbing","Copper 1\" Type M","ft",4.5],
 HDL:["Drip","Hunter HDL 0.6 GPH 12\" dripline","ft",0.28],STAPLE:["Drip","Dripline staple","ea",0.12],FLAG:["Flags","Marking flag","ea",0.05],
 LABOR:["Labor","Labor cost per man-hour","hr",35]};
function costOf(code){const o=window.OFFICE&&window.OFFICE.id,s=(typeof SETS!=="undefined"&&SETS&&SETS.costs&&o&&SETS.costs[o])||{};return s[code]!=null&&s[code]!==""?+s[code]:COST_DEF[code][3]}
function bom(R){const rows=[],add=(code,qty,note)=>{qty=Math.ceil(qty-1e-9);if(qty>0){const d=COST_DEF[code];rows.push({code,group:d[0],name:d[1],unit:d[2],qty,price:costOf(code),total:qty*costOf(code),note:note||""})}};
 const rot=count("rotor"),spr=count("spray"),shr=count("shrub"),heads=rot+spr+shr,zs=realZones(),nz=zs.length;
 add("PGP04",rot);add("PROS06PRS40CV",spr);add("MP200090",spr);add("PROS12SI",shr);
 add("EHF1295-010-D",heads*3,"3 ft per head");add("SBE050",heads*2,"2 per head");
 const pipe={},fit={TEE:0,ELL:0,RED:0};let est=false;
 (R.zones||[]).forEach(z=>{if(z.est)est=true;z.segs.forEach(s=>{pipe[s.size]=(pipe[s.size]||0)+s.len;fit.ELL+=s.bends});
  const T=R.trees[z.n];T.order.forEach(v=>{const c=T.ch.get(v.k).length;if(v===T.root)return;if(c>=1&&v.item)fit.TEE+=c;else if(c>=2)fit.TEE+=c-1;else if(c===0)fit.ELL++});
  z.segs.forEach(s=>{const kids=T.ch.get(s.to.k);kids.forEach(k=>{const cs=z.segs.find(x=>x.to===k);if(cs&&cs.size!==s.size)fit.RED++})})});
 const pc={"0.75":"PVC200-075","1":"1PVC200BE","1.25":"PVC200-125","1.5":"PVC200-15","2":"PVC200-2"};
 const mainFt=lineFt("mainline");pipe[hydCfg().main]=(pipe[hydCfg().main]||0)+mainFt;
 Object.entries(pipe).forEach(([s,ft])=>add(pc[s],ft*1.05,"incl. 5% waste"+(est?"; some runs estimated":"")));
 add("TEE",fit.TEE,"estimated from the pipe layout");add("ELL",fit.ELL,"estimated");add("RED",fit.RED,"at size changes");add("MANI",nz+(count("master")?1:0));
 add("PGV100G",nz+(count("master")?1:0));
 const W=R.wiring;if(W){add(W.cond<=8?"188HD500":"1813",W.cableFt*(W.cable==="2 × 8"?2:1)*1.1,"incl. 10% slack");add("PT-WC3-BKGY-20",W.connectors);
  const heavy=W.rows.filter(r=>r.gauge!=="18");if(heavy.length)add("14UF",heavy.reduce((a,r)=>a+r.L*2,0),"long runs: zones "+heavy.map(r=>r.zone).join(", "))}
 if(W)add("VBSTD",W.sites+(count("master")?1:0));
 const ctl=job.tier==="G"?"P2C400":"HPC400";add(ctl,1);add("PCM300",Math.ceil(Math.max(0,nz-4)/3));add("WRCLIK",1);
 const bk=bfKey();add(bk==="RPZ34"?"34-375":bk==="PVB1"?"1-720A":"34-720AU",1);add(supplySize()==="1"?"1CUMP":"75CUMP",supplyFt()*1.1);
 const dft=lineFt("drip");add("HDL",dft*1.05);add("STAPLE",dft/3);add("FLAG",heads+nz*2);
 rows.sort((a,b)=>GROUP_ORDER.indexOf(a.group)-GROUP_ORDER.indexOf(b.group));
 const mat=rows.reduce((a,r)=>a+r.total,0),E=compute(),labor=E.hours*costOf("LABOR");
 return{rows,mat,labor,cost:mat+labor,price:E.total,margin:E.total?(E.total-mat-labor)/E.total:0,hours:E.hours}}

/* --- run everything --- */
let SYS=null,SYS_SIG="";
function sysSig(){const C=hydCfg();return JSON.stringify([job.items,job.laterals,job.areas&&job.areas.length,job.lines.length,job.lines.map(l=>l.pts.length),job.pxPerFt,C,job.conn,job.tier,job.state,autoCfg().rotS,autoCfg().sprS,job.zoneTypes]).length+":"+JSON.stringify(job.items).length+":"+JSON.stringify(C)+JSON.stringify(job.areas||[]).length}
function sysRun(force){const sig=sysSig();if(!force&&SYS&&sig===SYS_SIG)return SYS;SYS_SIG=sig;
 const zs=realZones().filter(z=>z.type!=="drip"),trees={},zones=[];zs.forEach(z=>{const T=zoneTree(z.n);if(T){trees[z.n]=T;zones.push(zoneHydro(T))}});
 let cov=null;try{cov=coverage()}catch(e){console.error(e)}
 const wir=wiring(),wb=waterBudget(cov,zones),C=hydCfg();
 // water hammer on the mainline: Joukowsky with a typical PVC wave speed, reduced for valve closing time
 const a=1200,qmax=Math.max(0,...zones.map(z=>z.q)),vmain=vel(qmax,(PVC200[C.main]||PVC200["1"]).id),Lm=Math.max(0,...zones.map(z=>z.mainFt),lineFt("mainline")),tc=2*Lm/a;
 const surgeInst=a*vmain/(2.31*32.2),surge=+C.close>tc?surgeInst*tc/+C.close:surgeInst;
 const hammer={vmain,surgeInst,surge,peak:+C.static+surge,rating:200,tc,L:Lm};
 const dripFt=lineFt("drip"),ends=job.lines.filter(l=>l.type==="drip").length,flush={dripFt,ends,need:ends*1.0+dripFt*0.01,avail:autoCfg().gpm};
 SYS={zones,trees,cov,wiring:wir,wb,hammer,flush,qmax};SYS.bom=bom(SYS);SYS.check=designCheck(SYS);return SYS}

/* --- design check and scorecard --- */
function designCheck(S){const C=hydCfg(),out=[],add=(cat,lvl,msg)=>out.push({cat,lvl,msg});
 const A=autoCfg(),zs=realZones();
 [["poc","Point of connection"],["backflow","Backflow preventer"],["controller","Controller"],["rain","Rain sensor"]].forEach(([t,n])=>count(t)?add("Completeness","ok",`${n} marked`):add("Completeness","fail",`${n} not marked on the drawing`));
 job.pxPerFt?add("Completeness","ok","Drawing scale set"):add("Completeness","fail","Drawing scale not set; lengths and pressures can't be worked out");
 const unz=sysHeads().filter(h=>!h.zone).length;unz?add("Completeness","fail",`${unz} head${unz>1?"s":""} not assigned to a zone`):0;
 zs.forEach(z=>{if(!z.valves&&z.type!=="drip")add("Completeness","fail",`Zone ${z.n} has no valve`)});
 C.measured?add("Hydraulics","ok",`Static pressure measured at ${C.static} psi`):add("Hydraulics","warn",`Static pressure assumed at ${C.static} psi. Measure it at the hose bib and enter it under Design parameters`);
 S.zones.forEach(z=>{z.q>A.gpm+0.05?add("Hydraulics","fail",`Zone ${z.n} needs ${z.q.toFixed(1)} GPM; available flow is ${A.gpm} GPM`):0;
  z.min<z.req?add("Hydraulics","fail",`Zone ${z.n}: lowest head gets ${z.min.toFixed(0)} psi; ${z.req} psi needed`):add("Hydraulics","ok",`Zone ${z.n}: heads get ${z.min.toFixed(0)}–${z.max.toFixed(0)} psi`);
  z.vr>20&&z.segs&&sysHeads().some(h=>h.zone===z.n&&!HEADS[h.type].reg)?add("Hydraulics","warn",`Zone ${z.n}: pressure varies ${z.vr.toFixed(0)}% across the rotors (aim for 20% or less)`):0;
  z.vmax>C.maxV+0.05?add("Hydraulics","warn",`Zone ${z.n}: water speed ${z.vmax.toFixed(1)} ft/s in a lateral (limit ${C.maxV})`):0;
  z.est?add("Hydraulics","warn",`Zone ${z.n}: pipe runs estimated as straight lines. Use Re-route pipes to draw them`):0});
 const m=METER[C.meter];S.qmax>m.safe?add("Hydraulics","fail",`Largest zone (${S.qmax.toFixed(1)} GPM) is over the safe flow for a ${m.n} meter (${m.safe} GPM)`):S.zones.length&&add("Hydraulics","ok",`${m.n} meter handles the largest zone (${S.qmax.toFixed(1)} GPM)`);
 S.hammer.vmain>5?add("Hydraulics","warn",`Mainline water speed ${S.hammer.vmain.toFixed(1)} ft/s; size up the mainline to limit water hammer`):S.zones.length&&add("Hydraulics","ok",`Mainline speed ${S.hammer.vmain.toFixed(1)} ft/s; surge about ${S.hammer.surge.toFixed(0)} psi`);
 const cv=S.cov;if(cv){cv.du>=0.7?add("Coverage","ok",`Coverage uniformity (DU) ${cv.du.toFixed(2)}`):cv.du>=0.55?add("Coverage","warn",`Coverage uniformity (DU) ${cv.du.toFixed(2)}; 0.70 or better is the target`):add("Coverage","fail",`Coverage uniformity (DU) ${cv.du.toFixed(2)} is poor; check head spacing`);
  cv.dry>0.03?add("Coverage","warn",`${(cv.dry*100).toFixed(0)}% of the lawn gets less than half the average water (dry spots)`):add("Coverage","ok",`Dry spots ${(cv.dry*100).toFixed(1)}% of the lawn`);
  cv.over>0.1?add("Coverage","warn",`${(cv.over*100).toFixed(0)}% of the water lands on hardscape, the house or off the property`):add("Coverage","ok",`Overspray ${(cv.over*100).toFixed(0)}% of the water`)}
 else if(sysHeads().length)add("Coverage","warn","Coverage can't be checked until the scale and lawn outline are set");
 zs.forEach(z=>{if(z.rotor&&(z.spray+z.shrub))add("Coverage","fail",`Zone ${z.n} mixes rotors and sprays; they put down water at different rates`)});
 const W=S.wiring;if(W){W.allOk?add("Wiring","ok",`All valves get at least ${SOL.vmin} V on 18 AWG wire`):add("Wiring","warn",`Zones ${W.rows.filter(r=>!r.ok).map(r=>r.zone).join(", ")} need heavier wire (see Wiring)`);
  W.cond>13?add("Wiring","warn",`${W.cond} conductors needed; run two cables`):add("Wiring","ok",`${W.cable}-conductor cable covers ${W.rows.length} valves, common${W.master?", master":""} and a spare`)}
 const wb=S.wb;if(wb&&wb.zr.length){wb.dayMin>480?add("Water use","warn",`Peak watering day runs ${Math.round(wb.dayMin/60*10)/10} hours, longer than an 8-hour night window`):add("Water use","ok",`Peak watering day runs ${Math.round(wb.dayMin)} minutes`);
  add("Water use","ok",`About ${Math.round(wb.totGal/1000)}k gallons a season (${fmt$(wb.totCost)} at $${C.price}/1,000 gal)`)}
 const cats=["Completeness","Hydraulics","Coverage","Wiring","Water use"],score={};
 cats.forEach(c=>{const L=out.filter(o=>o.cat===c);score[c]=L.length?Math.max(0,100-L.filter(o=>o.lvl==="fail").length*30-L.filter(o=>o.lvl==="warn").length*10):null});
 const w={Completeness:.2,Hydraulics:.3,Coverage:.25,Wiring:.15,"Water use":.1},used=cats.filter(c=>score[c]!=null),tw=used.reduce((a,c)=>a+w[c],0);
 const total=tw?Math.round(used.reduce((a,c)=>a+score[c]*w[c],0)/tw):0;
 const grade=total>=90?"A":total>=80?"B":total>=70?"C":total>=60?"D":"F";
 out.sort((a,b)=>({fail:0,warn:1,ok:2})[a.lvl]-({fail:0,warn:1,ok:2})[b.lvl]);
 return{items:out,score,total,grade,fails:out.filter(o=>o.lvl==="fail").length,warns:out.filter(o=>o.lvl==="warn").length}}

/* --- drawing overlays --- */
let SYSV={press:false,cov:false};
function sysOverlay(){if(!(SYSV.press||SYSV.cov)||!job.pxPerFt)return"";const S=sysRun();let h="";
 if(SYSV.cov&&S.cov){const cs=S.cov.cs;h+=`<g pointer-events="none" opacity=".55">`;S.cov.cells.forEach(c=>{const r=c.d/S.cov.mean,col=r<0.5?"#d7301f":r<0.75?"#fc8d59":r<1.25?"#9ecae1":r<1.6?"#4292c6":"#08519c";h+=`<rect x="${c.x-cs/2}" y="${c.y-cs/2}" width="${cs+.4}" height="${cs+.4}" fill="${col}"/>`});h+="</g>"}
 if(SYSV.press)S.zones.forEach(z=>{z.segs.forEach(s=>{const m=s.pts[Math.floor((s.pts.length-1)/2)],n=s.pts[Math.floor((s.pts.length-1)/2)+1]||m;
   if(s.len>8)h+=`<text x="${(m[0]+n[0])/2}" y="${(m[1]+n[1])/2-3}" font-size="9" font-family="Arial" text-anchor="middle" fill="#1d4e89" stroke="#fff" stroke-width="2.5" paint-order="stroke" pointer-events="none">${sizeName(s.size)}</text>`});
  z.hp.forEach(({h:hd,p})=>{const bad=p<HEADS[hd.type].min;h+=`<text x="${hd.x}" y="${hd.y+R+11}" font-size="9" font-weight="700" font-family="Arial" text-anchor="middle" fill="${bad?"#c2410c":"#13232f"}" stroke="#fff" stroke-width="2.5" paint-order="stroke" pointer-events="none">${p.toFixed(0)}</text>`})});
 return h}

/* --- UI: side panels, report, estimate card, settings, quote --- */
const lvlIcon={ok:"✓",warn:"!",fail:"✕"};
function ring(score,grade,size=64){const r=size/2-5,c=2*Math.PI*r,col=score>=80?"var(--ok)":score>=60?"#c27c0e":"var(--bad, #c2410c)";
 return`<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-label="Score ${score} of 100"><circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="var(--line)" stroke-width="6"/><circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="${col}" stroke-width="6" stroke-dasharray="${c*score/100} ${c}" transform="rotate(-90 ${size/2} ${size/2})" stroke-linecap="round"/><text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" font-family="var(--f-display)" font-weight="800" font-size="${size*.3}" fill="${col}">${grade}</text></svg>`}
function renderSysBox(){const el=$("sysBox");if(!el)return;const S=sysRun(),K=S.check;
 el.innerHTML=`<h3>System check</h3><div class="syshead">${ring(K.total,K.grade)}<div><b style="font-size:22px">${K.total}</b><span class="muted"> / 100</span><div class="muted" style="font-size:12px">${K.fails?`<b style="color:var(--bad,#c2410c)">${K.fails} problem${K.fails>1?"s":""}</b> · `:""}${K.warns} warning${K.warns===1?"":"s"}</div></div></div>
 <div class="scbars">${Object.entries(K.score).filter(([,v])=>v!=null).map(([k,v])=>`<div><span>${k}</span><i><b style="width:${v}%;background:${v>=80?"var(--ok)":v>=60?"#c27c0e":"#c2410c"}"></b></i><em>${v}</em></div>`).join("")}</div>
 ${K.items.filter(i=>i.lvl!=="ok").slice(0,3).map(i=>`<div class="ck ${i.lvl}"><i>${lvlIcon[i.lvl]}</i>${esc(i.msg)}</div>`).join("")}
 <button class="btn" id="sysOpen">Open the full report ↓</button>`}
function renderHydBox(){const el=$("hydBox");if(!el)return;const C=hydCfg(),o=(v,cur)=>Object.entries(v).map(([k,n])=>`<option value="${k}"${String(cur)===k?" selected":""}>${n}</option>`).join("");
 el.innerHTML=`<h3>Design parameters</h3>
 <div class="grid" style="grid-template-columns:1fr 1fr;gap:10px">
  <label class="f">Static pressure (psi)<input type="number" id="h_static" min="20" max="150" value="${C.static}"></label>
  <label class="chk" style="align-self:end"><input type="checkbox" id="h_measured"${C.measured?" checked":""}> Measured on site</label>
  <label class="f">Water meter<select id="h_meter">${o({"0.625":'5/8"',"0.75":'3/4"',"1":'1"'},C.meter)}</select></label>
  <label class="f">Copper to backflow<select id="h_supply">${o({"":"Match connection","0.75":'3/4"',"1":'1"'},C.supply)}</select></label>
  <label class="f">Mainline size<select id="h_main">${o({"1":'1"',"1.25":'1-1/4"',"1.5":'1-1/2"'},C.main)}</select></label>
  <label class="f">Lateral pipe<select id="h_lat">${o({auto:"Size automatically","0.75":'All 3/4"',"1":'All 1"'},C.lat)}</select></label>
  <label class="f">Rise to highest head (ft)<input type="number" id="h_elev" step="1" value="${C.elev}"></label>
  <label class="f">Max water speed (ft/s)<input type="number" id="h_maxV" min="3" max="8" step="0.5" value="${C.maxV}"></label>
  <label class="f">Soil<select id="h_soil">${o({clay:"Clay",loam:"Loam",sand:"Sand"},C.soil)}</select></label>
  <label class="f">Turf<select id="h_turf">${o({cool:"Cool-season (fescue, blue)",warm:"Warm-season (zoysia, Bermuda)"},C.turf)}</select></label>
  <label class="f">Water price ($/1,000 gal)<input type="number" id="h_price" min="0" step="0.5" value="${C.price}"></label>
 </div><div class="muted" style="font-size:12px">Available flow and head spacing are under Auto layout.</div>`}
document.addEventListener("change",e=>{const id=e.target.id||"";if(!id.startsWith("h_"))return;const C=hydCfg(),k=id.slice(2);
 C[k]=e.target.type==="checkbox"?e.target.checked:["static","elev","price","maxV"].includes(k)?+e.target.value:e.target.value;save();sysRefresh()});

let REPTAB="check",REPZONE=null;
function profileChart(z){const P=z.prof;if(P.length<2)return"";const W=560,H=170,pad=34,mx=Math.max(...P.map(p=>p[0]),1),top=Math.max(80,Math.ceil(Math.max(...P.map(p=>p[1]),z.req)/10)*10+10),bot=Math.max(0,Math.floor(Math.min(...P.map(p=>p[1]),z.req)/10)*10-10);
 const X=d=>pad+d/mx*(W-pad-10),Y=p=>H-22-(p-bot)/(top-bot)*(H-34);let s=`<svg viewBox="0 0 ${W} ${H}" class="pchart" role="img" aria-label="Pressure along the pipe to the farthest head">`;
 s+=`<rect x="${pad}" y="${Y(70)}" width="${W-pad-10}" height="${Math.max(0,Y(z.req)-Y(70))}" fill="rgba(47,138,76,.12)"/>`;
 for(let v=bot;v<=top;v+=10)s+=`<line x1="${pad}" x2="${W-10}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pad-5}" y="${Y(v)+3}" font-size="9" text-anchor="end" fill="var(--muted)">${v}</text>`;
 s+=`<polyline points="${P.map(p=>X(p[0])+","+Y(p[1])).join(" ")}" fill="none" stroke="#1d4e89" stroke-width="2"/>`+P.map(p=>`<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="2.5" fill="#1d4e89"/>`).join("");
 s+=`<text x="${pad}" y="${H-6}" font-size="9" fill="var(--muted)">valve</text><text x="${W-10}" y="${H-6}" font-size="9" text-anchor="end" fill="var(--muted)">farthest head · ${Math.round(mx)} ft</text><text x="${pad+4}" y="${Y(70)+11}" font-size="9" fill="var(--ok)">good range ${z.req}–70 psi</text></svg>`;return s}
function repTable(head,rows,cls=""){return`<div class="tscroll"><table class="t rt ${cls}"><thead><tr>${head.map(h=>`<th${/^[#$]|psi|GPM|ft|V$|%|in|min|Qty|Cost|Total|DU|CU/.test(h)?' class="n"':""}>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`}
const n1=v=>(Math.round(v*10)/10).toFixed(1),st=ok=>ok?`<span class="apill ok">OK</span>`:`<span class="apill bad">Check</span>`;
function renderReport(){const el=$("repBody");if(!el)return;const S=sysRun(),C=hydCfg();document.querySelectorAll("[data-rep]").forEach(b=>b.setAttribute("aria-selected",b.dataset.rep===REPTAB));let h="";
 const need=msg=>`<div class="muted" style="padding:18px 4px">${msg}</div>`;
 if(REPTAB==="check"){const K=S.check;h=`<div class="repcheck"><div class="syshead big">${ring(K.total,K.grade,96)}<div><div style="font:800 34px var(--f-display)">${K.total}<span class="muted" style="font-size:16px"> / 100</span></div><div class="muted">${K.fails} problem${K.fails===1?"":"s"} · ${K.warns} warning${K.warns===1?"":"s"} · ${K.items.length-K.fails-K.warns} passed</div></div></div>
  <div class="scbars wide">${Object.entries(K.score).filter(([,v])=>v!=null).map(([k,v])=>`<div><span>${k}</span><i><b style="width:${v}%;background:${v>=80?"var(--ok)":v>=60?"#c27c0e":"#c2410c"}"></b></i><em>${v}</em></div>`).join("")}</div></div>
  <div class="cklist">${K.items.map(i=>`<div class="ck ${i.lvl}"><i>${lvlIcon[i.lvl]}</i><span class="cat">${i.cat}</span>${esc(i.msg)}</div>`).join("")}</div>`}
 else if(REPTAB==="zones"){if(!S.zones.length)h=need("Add zones with heads and a valve to see pressures.");else{const z=S.zones.find(x=>x.n===REPZONE)||S.zones[0];REPZONE=z.n;
  h=repTable(["Zone","Heads","GPM","Valve inlet psi","Head psi","Needs psi","Variation %","Max ft/s","Status"],S.zones.map(x=>`<tr class="${x.n===z.n?"on":""}" data-repzone="${x.n}" style="cursor:pointer"><td><b style="color:${zcol(x.n)}">Z${x.n}</b>${x.est?' <span class="muted" style="font-size:11px">est.</span>':""}</td><td class="n">${x.hp.length}</td><td class="n">${n1(x.q)}</td><td class="n">${x.pin.toFixed(0)}</td><td class="n">${x.min.toFixed(0)}–${x.max.toFixed(0)}</td><td class="n">${x.req}</td><td class="n">${x.vr.toFixed(0)}</td><td class="n">${n1(x.vmax)}</td><td>${st(x.ok&&x.q<=autoCfg().gpm+.05)}${x.issues.length?`<div class="muted" style="font-size:11px">${esc(x.issues.join("; "))}</div>`:""}</td></tr>`))+
  `<div class="repsplit"><div><h4>Zone ${z.n}: pressure to the farthest head</h4>${profileChart(z)}</div><div><h4>Where the pressure goes (zone ${z.n}, ${n1(z.q)} GPM)</h4><dl class="wf">
   <dt>Static pressure${C.measured?"":" (assumed)"}</dt><dd>${(+C.static).toFixed(1)}</dd><dt>Water meter (${METER[C.meter].n})</dt><dd>−${n1(z.loss.meter)}</dd><dt>Copper to backflow (${CUM[supplySize()].n}, ${Math.round(z.supFt)} ft)</dt><dd>−${n1(z.loss.supply)}</dd>
   <dt>Backflow (${(BFLOSS[bfKey()]||BFLOSS.PVB34).n})</dt><dd>−${n1(z.loss.backflow)}</dd><dt>Mainline (${sizeName(C.main)}, ${Math.round(z.mainFt)} ft)</dt><dd>−${n1(z.loss.main)}</dd><dt><b>At the valve</b></dt><dd><b>${n1(z.pin)}</b></dd>
   <dt>Valve (PGV 1")</dt><dd>−${n1(z.loss.valve)}</dd>${z.loss.elev?`<dt>Elevation (${C.elev} ft)</dt><dd>−${n1(z.loss.elev)}</dd>`:""}<dt>Laterals to the farthest head</dt><dd>−${n1(z.p0-z.min)}</dd><dt><b>Lowest head</b></dt><dd><b style="color:${z.min<z.req?"#c2410c":"var(--ok)"}">${n1(z.min)}</b></dd></dl></div></div>`}}
 else if(REPTAB==="pipes"){if(!S.zones.length)h=need("No zone pipes yet.");else{const tot={};S.zones.forEach(z=>Object.entries(z.pipes).forEach(([s,f])=>tot[s]=(tot[s]||0)+f));
  h=`<div class="kpis">${Object.entries(tot).sort((a,b)=>+a[0]-+b[0]).map(([s,f])=>`<div><span>${sizeName(s)} laterals</span><b>${Math.round(f)} ft</b></div>`).join("")}<div><span>${sizeName(C.main)} mainline</span><b>${lineFt("mainline")} ft</b></div><div><span>Copper ${CUM[supplySize()].n}</span><b>${Math.round(supplyFt())} ft</b></div></div>`+
  repTable(["Zone","Pipe","Size","Length ft","GPM","Speed ft/s","Loss psi","Pressure at end psi"],S.zones.flatMap(z=>z.segs.map((s,i)=>`<tr><td><b style="color:${zcol(z.n)}">Z${z.n}</b></td><td class="muted">${s.to.item?`to ${HEADS[s.to.item.type]?HEADS[s.to.item.type].name.split(" ")[0]+" head":"node"}`:"junction"} ${i+1}</td><td>${sizeName(s.size)}</td><td class="n">${Math.round(s.len)}</td><td class="n">${n1(s.q)}</td><td class="n" style="${s.v>C.maxV?"color:#c2410c;font-weight:700":""}">${n1(s.v)}</td><td class="n">${s.hf.toFixed(2)}</td><td class="n">${n1(z.P.get(s.to.k))}</td></tr>`)),"compact")+
  `<div class="repsplit"><div><h4>Water hammer (mainline)</h4><dl class="wf"><dt>Mainline speed at the largest zone</dt><dd>${n1(S.hammer.vmain)} ft/s</dd><dt>Surge if a valve slams shut</dt><dd>${S.hammer.surgeInst.toFixed(0)} psi</dd><dt>Surge with a ${C.close}-second valve close</dt><dd>${S.hammer.surge.toFixed(0)} psi</dd><dt>Static + surge vs. pipe rating</dt><dd>${S.hammer.peak.toFixed(0)} / ${S.hammer.rating} psi ${st(S.hammer.peak<S.hammer.rating&&S.hammer.vmain<=5)}</dd></dl><p class="muted" style="font-size:12px">Keep mainline speed at 5 ft/s or less. Wave speed 1,200 ft/s for PVC.</p></div>
  <div><h4>Flushing</h4>${S.flush.ends?`<dl class="wf"><dt>Drip lines to flush</dt><dd>${S.flush.ends} (${S.flush.dripFt} ft)</dd><dt>Flow to reach 1 ft/s at the ends</dt><dd>${n1(S.flush.need)} GPM</dd><dt>Available flow</dt><dd>${S.flush.avail} GPM ${st(S.flush.need<=S.flush.avail)}</dd></dl>`:`<p class="muted" style="font-size:13px">No drip lines on this design. Flush laterals with the heads off before installing nozzles.</p>`}</div></div>`}}
 else if(REPTAB==="cov"){const cv=S.cov;if(!cv)h=need("Set the scale and outline the lawn to check coverage.");else h=`<div class="kpis"><div><span>Uniformity (DU)</span><b>${cv.du.toFixed(2)}</b></div><div><span>Christiansen CU</span><b>${(cv.cu*100).toFixed(0)}%</b></div><div><span>Dry spots</span><b>${(cv.dry*100).toFixed(1)}%</b></div><div><span>Overspray</span><b>${(cv.over*100).toFixed(0)}%</b></div><div><span>Into beds</span><b>${(cv.bedPct*100).toFixed(0)}%</b></div><div><span>Lawn watered</span><b>${Math.round(cv.lawnSqft).toLocaleString()} sq ft</b></div></div>
  <div class="row" style="margin:6px 0 10px"><button class="btn${SYSV.cov?" primary":""}" id="repCovMap">${SYSV.cov?"Hide":"Show"} coverage map on the drawing</button><span class="covkey"><i style="background:#d7301f"></i>dry <i style="background:#fc8d59"></i>light <i style="background:#9ecae1"></i>on target <i style="background:#4292c6"></i>heavy <i style="background:#08519c"></i>very heavy</span></div>`+
  repTable(["Zone","Heads","Area sq ft","Precip in/hr","DU","CU %","Status"],cv.zones.map(z=>`<tr><td><b style="color:${zcol(z.n)}">Z${z.n}</b></td><td class="n">${z.heads}</td><td class="n">${Math.round(z.area).toLocaleString()}</td><td class="n">${z.pr.toFixed(2)}</td><td class="n">${z.du.toFixed(2)}</td><td class="n">${(z.cu*100).toFixed(0)}</td><td>${st(z.du>=0.65)}</td></tr>`))+
  `<p class="muted" style="font-size:12px">Each zone is run long enough to put down the same depth. DU is the low-quarter average divided by the overall average on a 2 ft grid. Head throw: rotors ${autoCfg().rotS} ft, sprays ${autoCfg().sprS} ft.</p>`}
 else if(REPTAB==="wire"){const W=S.wiring;if(!W)h=need("Mark the controller and the zone valves to plan the wiring.");else h=`<div class="kpis"><div><span>Cable</span><b>${W.cable}-conductor 18 AWG</b></div><div><span>Cable length</span><b>${W.cableFt} ft</b></div><div><span>Conductors used</span><b>${W.cond}</b></div><div><span>Valve sites</span><b>${W.sites}</b></div><div><span>Connectors</span><b>${W.connectors}</b></div></div>`+
  repTable(["Zone","Wire run ft","Volts at solenoid (18 AWG) V","Wire needed","Volts with it V","Status"],W.rows.map(r=>`<tr><td><b style="color:${zcol(r.zone)}">Z${r.zone}</b></td><td class="n">${r.L}</td><td class="n">${n1(r.v18)}</td><td>${r.gauge} AWG</td><td class="n">${n1(r.vg)}</td><td>${st(r.ok)}</td></tr>`))+
  `<p class="muted" style="font-size:12px">Controller ${SOL.vctl} V. Hunter PGV solenoid ${SOL.inrush} A inrush, ${SOL.hold} A holding; ${SOL.vmin} V minimum at the solenoid. Station wire and common the same gauge${W.master?", common also carrying the master valve":""}. ${job.lines.some(l=>l.type==="wire")?"Run lengths follow the drawn wire route.":"No wire route drawn; lengths follow the controller-to-valve path. Draw one with the Wire route tool to refine."}</p>`}
 else if(REPTAB==="water"){const wb=S.wb;h=`<div class="kpis"><div><span>Lawn</span><b>${Math.round(wb.area).toLocaleString()} sq ft</b></div><div><span>Season water</span><b>${Math.round(wb.totGal).toLocaleString()} gal</b></div><div><span>Season cost</span><b>${fmt$(wb.totCost)}</b></div><div><span>Peak week</span><b>${wb.wk.toFixed(2)} in</b></div><div><span>Efficiency used</span><b>${Math.round(wb.ie*100)}%</b></div></div>`+
  repTable(["Month","ET in","Rain in","Lawn needs in","Apply in","Gallons","Cost $"],wb.months.map(m=>`<tr><td>${m.m}</td><td class="n">${m.eto.toFixed(1)}</td><td class="n">${m.rain.toFixed(1)}</td><td class="n">${m.net.toFixed(2)}</td><td class="n">${m.gross.toFixed(2)}</td><td class="n">${Math.round(m.gal).toLocaleString()}</td><td class="n">${fmt$(m.cost)}</td></tr>`))+
  (wb.zr.length?`<h4 style="margin-top:14px">Peak-season schedule (${wb.peak.m}, ${wb.days} days a week, ${wb.soil.n.toLowerCase()} soil)</h4>`+repTable(["Zone","Precip in/hr","Minutes per week min","Minutes per day min","Cycles","Minutes per cycle min"],wb.zr.map(z=>`<tr><td><b style="color:${zcol(z.n)}">Z${z.n}</b></td><td class="n">${z.pr.toFixed(2)}</td><td class="n">${Math.round(z.minWk)}</td><td class="n">${Math.round(z.perDay)}</td><td class="n">${z.cycles}</td><td class="n">${Math.round(z.perCycle)}</td></tr>`))+`<p class="muted" style="font-size:12px">Total run time on a watering day: ${Math.round(wb.dayMin)} minutes. Cycles split the run so water soaks in instead of running off.</p>`:"")+
  `<p class="muted" style="font-size:12px">Typical ${wb.state} reference ET and rainfall; turf factor ${wb.kc}; half of rainfall counted as useful. Efficiency comes from the coverage uniformity.</p>`}
 else if(REPTAB==="bom")h=bomHtml(S.bom);
 el.innerHTML=h}
function bomHtml(B){if(!B.rows.length)return`<div class="muted" style="padding:18px 4px">Nothing on the drawing yet.</div>`;let g="";
 return repTable(["Item","Qty","Unit","Unit cost $","Total $"],B.rows.map(r=>{const hd=r.group!==g?(g=r.group,`<tr class="grp"><td colspan="5">${esc(r.group)}</td></tr>`):"";return hd+`<tr><td>${esc(r.name)}${r.note?`<div class="muted" style="font-size:11px">${esc(r.note)}</div>`:""}</td><td class="n">${r.qty.toLocaleString()}</td><td>${r.unit}</td><td class="n">${fmt$(r.price)}</td><td class="n">${fmt$(r.total)}</td></tr>`}),"bomt")+
 `<div class="totals" style="margin-top:10px"><span>Materials</span><span>${fmt$(B.mat)}</span><span>Labor (${B.hours} man-hrs × ${fmt$(costOf("LABOR"))})</span><span>${fmt$(B.labor)}</span><span class="big">Job cost</span><span class="big">${fmt$(B.cost)}</span><span>Price</span><span>${fmt$(B.price)}</span><span><b>Gross margin</b></span><span><b style="color:${B.margin<0.3?"#c2410c":"var(--ok)"}">${(B.margin*100).toFixed(0)}%</b></span></div>
 <p class="muted" style="font-size:12px">Quantities come from the drawing and the hydraulic sizing; fittings are estimated. ${typeof SETS!=="undefined"&&SETS.costs&&window.OFFICE&&SETS.costs[OFFICE.id]?"Unit costs set for this office in Settings.":"Default unit costs. An admin can set this office's costs in Settings → Material costs."}</p>`}
function renderEstBom(){const el=$("estBom");if(!el)return;el.innerHTML=bomHtml(sysRun().bom)}
function renderCosts(){const el=$("costTable");if(!el)return;$("costSec").hidden=!(typeof ME!=="undefined"&&ME);const o=window.OFFICE?OFFICE.id:"htic",cur=(typeof SETS!=="undefined"&&SETS.costs&&SETS.costs[o])||{},ad=typeof isAdmin==="function"&&isAdmin();
 $("costOffice").textContent=window.OFFICE?OFFICE.name:"this office";let g="";
 el.innerHTML=`<thead><tr><th>Item</th><th>Unit</th><th class="n">Default</th><th class="n">This office</th></tr></thead><tbody>`+Object.entries(COST_DEF).map(([k,d])=>{const hd=d[0]!==g?(g=d[0],`<tr class="grp"><td colspan="4">${esc(d[0])}</td></tr>`):"";
  return hd+`<tr><td>${esc(d[1])}</td><td>${d[2]}</td><td class="n muted">${fmt$(d[3])}</td><td class="n"><input type="number" step="0.01" min="0" data-cost="${k}" value="${cur[k]??""}" placeholder="${d[3]}" style="width:90px;text-align:right"${ad?"":" disabled"}></td></tr>`}).join("")+"</tbody>";
 $("costSave").hidden=!ad}
async function saveCosts(){const o=window.OFFICE?OFFICE.id:"htic",c={};document.querySelectorAll("[data-cost]").forEach(i=>{if(i.value!=="")c[i.dataset.cost]=+i.value});
 try{const all=Object.assign({},SETS.costs||{},{[o]:c});SETS=await apiFetch("api/settings",{method:"PUT",body:{markets:SETS.markets||{},costs:all}});SYS_SIG="";toast("Material costs saved for "+(window.OFFICE?OFFICE.name:"this office"))}catch(e){toast(e.message)}}

let sysT=null;
function sysRefresh(){clearTimeout(sysT);sysT=setTimeout(()=>{if(!$("tab-design").hidden){renderSysBox();renderHydBox();renderReport();if(SYSV.press||SYSV.cov)renderCanvas()}if(!$("tab-est").hidden)renderEstBom()},200)}
changed=(f=>function(){f();sysRefresh()})(changed);
showTab=(f=>function(t){f(t);if(t==="design"||t==="est")sysRefresh();if(t==="settings")renderCosts()})(showTab);
renderEst=(f=>function(a){f(a);sysRefresh()})(renderEst);
document.addEventListener("click",e=>{const t=e.target.closest("button,[data-repzone]");if(!t)return;
 if(t.dataset.rep){REPTAB=t.dataset.rep;renderReport()}else if(t.dataset.repzone){REPZONE=+t.dataset.repzone;renderReport()}
 else if(t.id==="sysOpen"){REPTAB="check";renderReport();$("repSec").scrollIntoView({behavior:"smooth",block:"start"})}
 else if(t.id==="ovPress"){SYSV.press=!SYSV.press;t.setAttribute("aria-pressed",SYSV.press);renderCanvas()}
 else if(t.id==="ovCov"||t.id==="repCovMap"){SYSV.cov=!SYSV.cov;$("ovCov").setAttribute("aria-pressed",SYSV.cov);renderCanvas();renderReport();if(SYSV.cov&&!sysRun().cov)toast("Set the scale and outline the lawn to see coverage.")}
 else if(t.id==="costSave")saveCosts();else if(t.id==="repPrint")sysPrint()});
function sysPrint(){const w=window.open("","_blank");if(!w){toast("Allow pop-ups to print the report.");return}const S=sysRun(),keep=REPTAB;let body="";
 ["check","zones","pipes","cov","wire","water","bom"].forEach(k=>{REPTAB=k;renderReport();body+=`<h2>${$("repTabs").querySelector(`[data-rep="${k}"]`).textContent}</h2>`+$("repBody").innerHTML});REPTAB=keep;renderReport();
 w.document.write(`<!doctype html><title>System report · ${esc(job.customer||"")}</title><style>body{font:12px Arial;margin:28px;color:#13232f}h1{font-size:18px}h2{font-size:15px;border-bottom:2px solid #1d4e89;padding-bottom:3px;margin-top:22px}table{border-collapse:collapse;width:100%;margin:6px 0}th,td{border-bottom:1px solid #ddd;padding:3px 5px;text-align:left}td.n,th.n{text-align:right}.kpis{display:flex;gap:16px;flex-wrap:wrap}.kpis span{display:block;color:#666;font-size:10px}.muted{color:#666}button{display:none}.ck i{display:inline-block;width:14px;font-style:normal;font-weight:700}.ck.fail i{color:#c2410c}.ck.warn i{color:#a16207}.ck.ok i{color:#2f8a4c}.cat{color:#666;margin-right:6px}.wf{display:grid;grid-template-columns:1fr auto;gap:2px 12px;max-width:420px}.scbars div{display:flex;gap:8px}.scbars i{display:none}svg{max-width:100%}.repsplit{display:grid;grid-template-columns:1fr 1fr;gap:16px}</style><h1>System report · ${esc(job.customer||"")} · ${esc([job.street,job.city].filter(Boolean).join(", "))}</h1>${body}<script>setTimeout(()=>print(),300)<\/script>`);w.document.close()}

/* --- customer quote PDF --- */
pdfs.quote=async function(){const d=jsPDFc({unit:"pt",format:"letter"}),S=sysRun(),E=compute(),M=mk(),W=612;let y=48;
 d.setFont("helvetica","bold");d.setFontSize(18);d.setTextColor(29,78,137);d.text(M.name||"",40,y);d.setTextColor(0);d.setFont("helvetica","normal");d.setFontSize(9);
 d.text([M.addr,M.phone,M.web].filter(Boolean).join("  ·  "),40,y+14);d.setFontSize(20);d.setFont("helvetica","bold");d.text("Irrigation System Proposal",W-40,y,{align:"right"});
 d.setFontSize(9);d.setFont("helvetica","normal");d.text(`Date: ${mdY(job.date)||""}`,W-40,y+14,{align:"right"});y+=40;d.setDrawColor(29,78,137);d.setLineWidth(1.5);d.line(40,y,W-40,y);y+=22;
 d.setFont("helvetica","bold");d.setFontSize(11);d.text("Prepared for",40,y);d.text("Property",320,y);d.setFont("helvetica","normal");d.setFontSize(10);
 d.text([job.customer||"",job.phone||"",job.email||""].filter(Boolean),40,y+15);d.text([job.street||"",[job.city,job.state,job.zip].filter(Boolean).join(" ")],320,y+15);y+=62;
 const zs=realZones(),pkg={G:"Gold",P:"Platinum",D:"Diamond"}[job.tier];
 d.autoTable({startY:y,theme:"plain",styles:{fontSize:10,cellPadding:4},headStyles:{fillColor:[29,78,137],textColor:255},head:[["Your system",""]],
  body:[["Package",`${pkg}: ${selText("j_tier").split(": ")[1]||""}`],["Zones",`${zs.length} (${E.rot} rotors, ${E.spr} spray heads${E.shr?`, ${E.shr} shrub heads`:""}${E.dripFt?`, ${E.dripFt} ft of drip`:""})`],
   ["Controller",job.tier==="G"?"Hunter Pro-C":"Hunter Hydrawise Wi-Fi"],["Rain sensor","Hunter Wireless Rain-Clik"],["Backflow preventer",(BFLOSS[bfKey()]||BFLOSS.PVB34).n],["Mainline",`${lineFt("mainline")} ft of ${sizeName(hydCfg().main)} PVC`],["Permit",(jurisInfo()||{}).name||"—"]],
  columnStyles:{0:{fontStyle:"bold",cellWidth:150}},margin:{left:40,right:40}});y=d.lastAutoTable.finalY+14;
 const cv=S.cov,wb=S.wb,perf=[];if(cv&&cv.du>=0.65)perf.push(["Coverage uniformity",`${cv.du.toFixed(2)} DU (${cv.du>=0.75?"excellent":"very good"}; 0.65 is the industry benchmark)`]);
 perf.push(["Heads",[E.rot&&"Hunter PGP Ultra rotors",E.spr&&"Hunter Pro-Spray PRS40 pressure-regulated with MP Rotator nozzles"].filter(Boolean).join("; ")]);
 if(wb&&wb.area)perf.push(["Estimated water use",`${Math.round(wb.totGal).toLocaleString()} gallons a season (about ${fmt$(wb.totCost)})`]);if(wb&&wb.zr.length)perf.push(["Peak-season watering",`${wb.days} days a week, about ${Math.round(wb.dayMin)} minutes a night`]);
 d.autoTable({startY:y,theme:"plain",styles:{fontSize:10,cellPadding:4},headStyles:{fillColor:[29,78,137],textColor:255},head:[["Designed performance",""]],body:perf,columnStyles:{0:{fontStyle:"bold",cellWidth:150}},margin:{left:40,right:40}});y=d.lastAutoTable.finalY+14;
 d.autoTable({startY:y,theme:"plain",styles:{fontSize:11,cellPadding:5},headStyles:{fillColor:[29,78,137],textColor:255},head:[["Investment",""]],body:[["Total price",fmt$(E.total)],["Deposit due at acceptance (50%)",fmt$(E.deposit)],["Balance due at completion",fmt$(E.total-E.deposit)]],
  columnStyles:{0:{fontStyle:"bold",cellWidth:250},1:{halign:"right"}},margin:{left:40,right:40},didParseCell:c=>{if(c.section==="body"&&c.row.index===0){c.cell.styles.fontSize=13}}});y=d.lastAutoTable.finalY+14;
 if(job.notes){d.setFont("helvetica","bold");d.setFontSize(10);d.text("Notes",40,y);d.setFont("helvetica","normal");const L=d.splitTextToSize(job.notes,W-80);d.text(L,40,y+13);y+=13+L.length*12+6}
 d.setFontSize(8.5);d.setTextColor(90);const terms=d.splitTextToSize(`Price includes permit, backflow test and the items above. Warranty starts ${mdY(job.warrantyStart)||"at completion"}. Proposal valid for 30 days. Water use and run times are estimates based on typical weather and will vary.`,W-80);d.text(terms,40,y+4);d.setTextColor(0);y+=terms.length*10+30;
 if(y>700){d.addPage();y=80}d.setFontSize(10);d.line(40,y,280,y);d.line(330,y,W-40,y);d.text("Customer signature / date",40,y+12);d.text(`${M.name||""} representative / date`,330,y+12);
 try{const img=await svgPng(2);d.addPage();d.setFont("helvetica","bold");d.setFontSize(13);d.text("System layout",40,46);const mw=W-80,mh=680,sc=Math.min(mw/img.w,mh/img.h);d.addImage(img.data,"JPEG",40,60,img.w*sc,img.h*sc)}catch(e){}
 return d.output("arraybuffer")};
OUTS.splice(1,0,{k:"quote",fmt:"PDF · Customer",name:"Customer quote",desc:"Proposal with the system, designed performance, water use, price and signature lines, plus the layout.",ext:"pdf"});
fname=(f=>function(k){return k==="quote"?`${lastName()}_Proposal.pdf`:f(k)})(fname);
