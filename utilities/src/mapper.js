/* ---------- Site mapper: address -> aerial -> automatic outlines ---------- */
const MAP_KEY_LS="htu-maps-key";
let CFG={mapsKey:"",parcels:false,server:false};
const EARTH=6378137;
function merc(lat,lng){return[EARTH*lng*Math.PI/180,EARTH*Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))]}
function unmerc(x,y){return[(2*Math.atan(Math.exp(y/EARTH))-Math.PI/2)*180/Math.PI,x/EARTH*180/Math.PI]}
function geoFrame(g){const[cx,cy]=merc(g.lat,g.lng),W=g.size*2*Math.PI*EARTH/(256*2**g.z);return{cx,cy,W,xmin:cx-W/2,xmax:cx+W/2,ymin:cy-W/2,ymax:cy+W/2}}
function ll2px(lat,lng){const F=geoFrame(job.bg.geo),[x,y]=merc(lat,lng);return[(x-F.xmin)/F.W*job.bg.w,(F.ymax-y)/F.W*job.bg.h]}
function px2ll(px,py){const F=geoFrame(job.bg.geo);return unmerc(F.xmin+px/job.bg.w*F.W,F.ymax-py/job.bg.h*F.W)}
function geoPxPerFt(g,w){const F=geoFrame(g);return w/(F.W*Math.cos(g.lat*Math.PI/180)*3.28084)}
function mapsKey(){return CFG.mapsKey||localStorage.getItem(MAP_KEY_LS)||""}
function staticUrl(g){const k=mapsKey();return k?`https://maps.googleapis.com/maps/api/staticmap?center=${g.lat},${g.lng}&zoom=${g.z}&size=${g.size}x${g.size}&scale=2&maptype=satellite&key=${encodeURIComponent(k)}`:""}
function bgHref(forExport){const b=job.bg;if(!b)return"";if(!b.geo)return b.src;return forExport?(b.print||""):(staticUrl(b.geo)||b.print||"")}

async function loadCfg(){try{const r=await fetch("api/config");if(r.ok){CFG=Object.assign(await r.json(),{server:true})}}catch(e){}renderMapBox()}
function renderMapBox(){const B=$("mapBox");if(!B)return;const g=job.bg&&job.bg.geo;
 if(!CFG.server){$("mapNote").textContent="Address search and auto-mapping run on the hosted Hydro-Tech Utilities site.";}
 else $("mapNote").textContent=g?`Aerial set at ${g.lat.toFixed(5)}, ${g.lng.toFixed(5)}. Auto-map outlines the house, driveway, walks, beds and lawn for you to check.`:"Search the address, frame the lot, and the drawing, scale and outlines are set for you.";
 $("mapAuto").disabled=!g||!CFG.server;$("mapOpen").disabled=!CFG.server;
 const C=mapCfg();$("mapBed").value=C.bed;$("mapWoods").checked=C.woods;$("mapKeyRow").hidden=!!CFG.mapsKey||!CFG.server;}
function mapCfg(){job.mapCfg=Object.assign({bed:4,woods:true},job.mapCfg||{});return job.mapCfg}
function mstat(m,bad){const s=$("mapStatus");s.innerHTML=m;s.style.color=bad?"var(--bad)":""}

/* --- Google map picker --- */
let GM=null,gmap=null,gmark=null,picked=null;
function loadGmaps(key){if(window.google&&google.maps&&google.maps.importLibrary)return Promise.resolve();
 return new Promise((ok,bad)=>{window.__gmInit=ok;const s=document.createElement("script");s.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=__gmInit`;s.onerror=()=>bad(new Error("Google Maps did not load"));document.head.appendChild(s)})}
function frameSize(){const z=+$("mapSize").value;return gmap?640*2**(gmap.getZoom()-z):320}
function drawFrame(){const f=$("mapFrame"),s=frameSize();f.style.width=f.style.height=s+"px"}
async function openMap(){$("mapModal").hidden=false;$("mapMsg").textContent="";const key=mapsKey();
 if(!key){$("mapMsg").textContent="No Google Maps key yet. Type coordinates (lat, lng) and press Find; the drawing will use government aerial photos.";$("mapAddr").hidden=false;return}
 try{await loadGmaps(key);GM=await google.maps.importLibrary("maps");await google.maps.importLibrary("geocoding");}catch(e){$("mapMsg").textContent="Google Maps did not load. Check the key and its allowed sites.";return}
 const g=job.bg&&job.bg.geo,start=g?{lat:g.lat,lng:g.lng}:{lat:39.0067,lng:-77.4291};
 if(!gmap){gmap=new GM.Map($("gmap"),{center:start,zoom:g?g.z:16,mapTypeId:"satellite",tilt:0,isFractionalZoomEnabled:false,streetViewControl:false,rotateControl:false,fullscreenControl:false,mapTypeControl:false,gestureHandling:"greedy"});
  gmap.addListener("zoom_changed",drawFrame);
  try{const P=await google.maps.importLibrary("places");const ac=new P.PlaceAutocompleteElement({includedRegionCodes:["us"]});ac.id="mapAcEl";$("mapAc").appendChild(ac);$("mapAddr").hidden=true;
   ac.addEventListener("gmp-select",async ev=>{try{const pl=ev.placePrediction.toPlace();await pl.fetchFields({fields:["location","formattedAddress","addressComponents"]});
    goTo(pl.location.lat(),pl.location.lng(),(pl.addressComponents||[]).map(c=>({l:c.longText,s:c.shortText,t:c.types})),pl.formattedAddress)}catch(e){$("mapMsg").textContent="Could not open that address."}});
  }catch(e){$("mapAddr").hidden=false}}
 else gmap.setCenter(start);
 drawFrame();}
function goTo(lat,lng,comps,label){picked={lat,lng,comps:comps||[],label:label||""};
 if(gmap){gmap.setCenter({lat,lng});gmap.setZoom(+$("mapSize").value);if(!gmark)gmark=new google.maps.Marker({map:gmap});gmark.setPosition({lat,lng});}
 $("mapMsg").textContent=label?`Found: ${label}. Center the lot in the square, then Use this view.`:"Center the lot in the square, then Use this view.";
 if(!gmap)useView();}
async function findAddr(){const q=$("mapAddr").value.trim();if(!q)return;
 const m=q.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);if(m)return goTo(+m[1],+m[2],[],"");
 if(!gmap){$("mapMsg").textContent="Without a Google key, enter coordinates like 39.0488, -78.1858";return}
 try{const r=await new google.maps.Geocoder().geocode({address:q,region:"us"});const x=r.results[0];
  goTo(x.geometry.location.lat(),x.geometry.location.lng(),x.address_components.map(c=>({l:c.long_name,s:c.short_name,t:c.types})),x.formatted_address)}catch(e){$("mapMsg").textContent="Address not found."}}
function fillAddress(comps){if(!comps.length)return;const get=(t,s)=>{const c=comps.find(c=>c.t.includes(t));return c?(s?c.s:c.l):""};
 const street=[get("street_number"),get("route")].filter(Boolean).join(" ");if(!street)return;
 if(job.street&&job.street!==street&&!confirm(`Replace the job address with ${street}?`))return;
 job.street=street;job.city=get("locality")||get("sublocality")||get("postal_town")||get("administrative_area_level_3");job.state=get("administrative_area_level_1",1);job.zip=get("postal_code");
 const Z=lookupZip(job.zip);if(Z){job.juris=Z.key;job.purveyor=Z.purv||JURIS[Z.key].purveyor}}
async function useView(){
 const c=gmap?gmap.getCenter():null,lat=c?c.lat():picked&&picked.lat,lng=c?c.lng():picked&&picked.lng;if(lat==null){$("mapMsg").textContent="Search an address first.";return}
 const busy=(job.items||[]).length||(job.lines||[]).length||(job.areas||[]).length;
 if(busy&&!job.sample&&!confirm("This replaces the current drawing (heads, pipe and outlines). Continue?"))return;
 if(job.sample)job=blankJob();
 pushHist();const geo={lat,lng,z:+$("mapSize").value,size:640,pt:picked?[picked.lat,picked.lng]:[lat,lng]};
 job.bg={geo,w:1280,h:1280,src:null,print:null};job.bgOp=0.85;job.pxPerFt=geoPxPerFt(geo,1280);
 job.items=[];job.lines=[];job.areas=[];job.laterals=[];job.autoInfo=null;
 if(picked)fillAddress(picked.comps);
 $("mapModal").hidden=true;changed();fit();renderMapBox();
 loadPrint().then(()=>{renderCanvas()}).catch(()=>{});
 autoMap();}
async function loadPrint(){const F=geoFrame(job.bg.geo);const im=await naipImg(F,640,"rgb");const c=document.createElement("canvas");c.width=c.height=1280;
 const x=c.getContext("2d");x.imageSmoothingQuality="high";x.drawImage(im,0,0,1280,1280);job.bg.print=c.toDataURL("image/jpeg",0.78);save();}
function naipImg(F,size,bands){return new Promise((ok,bad)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=()=>bad(new Error("aerial imagery unavailable"));
 im.src=`api/naip?xmin=${F.xmin.toFixed(2)}&ymin=${F.ymin.toFixed(2)}&xmax=${F.xmax.toFixed(2)}&ymax=${F.ymax.toFixed(2)}&size=${size}&bands=${bands}`})}
function pixels(im,n){const c=document.createElement("canvas");c.width=c.height=n;const x=c.getContext("2d",{willReadFrequently:true});x.drawImage(im,0,0,n,n);return x.getImageData(0,0,n,n).data}

/* --- raster helpers (grid of 1-ft cells) --- */
function morph(m,nx,ny,dil,times){let a=m;for(let t=0;t<times;t++){const b=new Uint8Array(a.length);
 for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){let v=dil?0:1;for(let dy=-1;dy<=1&&(dil?!v:v);dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;const q=X<0||Y<0||X>=nx||Y>=ny?0:a[Y*nx+X];if(dil&&q){v=1;break}if(!dil&&!q){v=0;break}}b[y*nx+x]=v}a=b}return a}
function comps(m,nx,ny){const lab=new Int32Array(m.length),out=[];let n=0;
 for(let i=0;i<m.length;i++){if(!m[i]||lab[i])continue;n++;const st=[i],cells=[];lab[i]=n;
  while(st.length){const k=st.pop();cells.push(k);const x=k%nx,y=(k/nx)|0;
   for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=nx||Y>=ny)continue;const j=Y*nx+X;if(m[j]&&!lab[j]){lab[j]=n;st.push(j)}}}
  out.push(cells)}return out}
function maskOf(cells,size){const m=new Uint8Array(size);cells.forEach(k=>m[k]=1);return m}
// Outer boundary of a blob, as a polygon in cell-corner coordinates
function trace(m,nx,ny){const at=(x,y)=>x>=0&&y>=0&&x<nx&&y<ny&&m[y*nx+x];const E=new Map(),key=(x,y)=>x+","+y;const add=(a,b)=>{const k=key(a[0],a[1]);(E.get(k)||E.set(k,[]).get(k)).push(b)};
 for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){if(!at(x,y))continue;
  if(!at(x,y-1))add([x,y],[x+1,y]);if(!at(x+1,y))add([x+1,y],[x+1,y+1]);if(!at(x,y+1))add([x+1,y+1],[x,y+1]);if(!at(x-1,y))add([x,y+1],[x,y])}
 let best=null;
 for(const[k0,list]of E){while(list.length){const start=k0.split(",").map(Number);let cur=list.pop(),ring=[start];let guard=0;
   while(key(cur[0],cur[1])!==k0&&guard++<1e6){ring.push(cur);const nx2=E.get(key(cur[0],cur[1]));if(!nx2||!nx2.length)break;cur=nx2.pop()}
   if(!best||ring.length>best.length)best=ring}}
 return best||[]}
function area(P){let a=0;for(let i=0,j=P.length-1;i<P.length;j=i++)a+=(P[j][0]+P[i][0])*(P[j][1]-P[i][1]);return Math.abs(a/2)}
function dp(P,tol){if(P.length<3)return P;let d=0,k=0;const A=P[0],B=P[P.length-1];for(let i=1;i<P.length-1;i++){const s=segD(P[i],A,B);if(s>d){d=s;k=i}}
 return d>tol?dp(P.slice(0,k+1),tol).slice(0,-1).concat(dp(P.slice(k),tol)):[A,B]}
function simplifyRing(R,tol){if(R.length<4)return R;let far=0,fd=0;R.forEach((p,i)=>{const d=Math.hypot(p[0]-R[0][0],p[1]-R[0][1]);if(d>fd){fd=d;far=i}});
 const a=dp(R.slice(0,far+1),tol),b=dp(R.slice(far).concat([R[0]]),tol);return a.slice(0,-1).concat(b.slice(0,-1))}
function otsu(v){const H=new Array(100).fill(0);v.forEach(x=>H[Math.max(0,Math.min(99,Math.floor((x+1)*50)))]++);const N=v.length;let sum=0;H.forEach((h,i)=>sum+=i*h);
 let sB=0,wB=0,best=0,t=50;for(let i=0;i<100;i++){wB+=H[i];if(!wB)continue;const wF=N-wB;if(!wF)break;sB+=i*H[i];const mB=sB/wB,mF=(sum-sB)/wF,b=wB*wF*(mB-mF)**2;if(b>best){best=b;t=i}}return(t+.5)/50-1}

/* --- the automatic mapper --- */
async function autoMap(){
 if(!job.bg||!job.bg.geo){toast("Find the property on the map first.");return}
 const C=mapCfg(),geo=job.bg.geo,F=geoFrame(geo),W=job.bg.w,PF=job.pxPerFt,notes=[],warn=[];
 mstat("Mapping the site…");$("mapAuto").disabled=true;
 try{
  let lot=(job.areas||[]).find(a=>a.type==="lot");
  if(!lot&&CFG.parcels){try{const p=geo.pt||[geo.lat,geo.lng];const r=await fetch(`api/parcel?lat=${p[0]}&lng=${p[1]}`);if(r.ok){const d=await r.json();
   lot={id:"a"+(job.seq++),type:"lot",src:"parcel",pts:d.ring.map(([lng,lat])=>ll2px(lat,lng).map(v=>Math.round(v*10)/10))};
   if(Math.hypot(...lot.pts[0].map((v,i)=>v-lot.pts[lot.pts.length-1][i]))<1)lot.pts.pop();job.areas.push(lot);notes.push("property line from county parcel data")}}catch(e){}}
  if(!lot){tool="lot";renderTools();renderCanvas();mstat("Trace the property line with the Property line tool (click each corner, then Finish shape). Mapping continues automatically.");return}
  const[s0,w0]=unmerc(F.xmin,F.ymin),[n0,e0]=unmerc(F.xmax,F.ymax);
  const[bRes,cir,rgb]=await Promise.all([
   fetch(`api/buildings?s=${s0}&w=${w0}&n=${n0}&e=${e0}`).then(r=>r.ok?r.json():{buildings:[]}).catch(()=>({buildings:[]})),
   naipImg(F,512,"cir").catch(()=>null),naipImg(F,512,"rgb").catch(()=>null)]);
  // grid
  const cell=PF,nx=Math.ceil(W/cell),ny=Math.ceil(job.bg.h/cell),N=nx*ny,cc=k=>[((k%nx)+.5)*cell,(((k/nx)|0)+.5)*cell];
  const L=new Uint8Array(N);for(let k=0;k<N;k++)if(pip(cc(k),lot.pts))L[k]=1;
  // buildings that sit on the lot
  const blds=(bRes.buildings||[]).map(r=>r.map(([lng,lat])=>ll2px(lat,lng))).filter(P=>{let n=0,on=0;for(let k=0;k<N;k+=1){const p=cc(k);if(pip(p,P)){n++;if(L[k])on++}}return n&&on/n>.4});
  const B=new Uint8Array(N);blds.forEach(P=>{for(let k=0;k<N;k++)if(!B[k]&&pip(cc(k),P))B[k]=1});
  if(blds.length)notes.push(`${blds.length} building outline${blds.length>1?"s":""} from OpenStreetMap`);else warn.push("No house outline was found. Draw the building.");
  const newAreas=[];const keep=(job.areas||[]).filter(a=>!a.auto);
  blds.forEach(P=>newAreas.push({type:"building",pts:simplifyRing(P,.5)}));
  let pave=new Uint8Array(N),woods=new Uint8Array(N);
  if(cir&&rgb){const n=512,Pc=pixels(cir,n),Pr=pixels(rgb,n),samp=(D,k,ch)=>{const p=cc(k),X=Math.min(n-1,Math.floor(p[0]/W*n)),Y=Math.min(n-1,Math.floor(p[1]/job.bg.h*n));return D[(Y*n+X)*4+ch]};
   const nd=new Float32Array(N),Lm=new Float32Array(N),ch=new Float32Array(N),vals=[];
   for(let k=0;k<N;k++){if(!L[k]||B[k])continue;const nir=samp(Pc,k,0),red=samp(Pc,k,1);nd[k]=(nir-red)/(nir+red+1);
    const r=samp(Pr,k,0),g=samp(Pr,k,1),b=samp(Pr,k,2);Lm[k]=(r+g+b)/765;ch[k]=(Math.max(r,g,b)-Math.min(r,g,b))/255;vals.push(nd[k])}
   const t=Math.max(.02,Math.min(.35,otsu(vals)));
   for(let k=0;k<N;k++)if(L[k]&&!B[k]&&nd[k]<t&&ch[k]<.12&&(Lm[k]>.55||Lm[k]<.3))pave[k]=1;
   pave=morph(morph(pave,nx,ny,0,1),nx,ny,1,1);
   if(C.woods){const vl=[];for(let k=0;k<N;k++)if(L[k]&&!B[k]&&nd[k]>=t)vl.push(Lm[k]);vl.sort((a,b)=>a-b);const med=vl[vl.length>>1]||0;
    for(let k=0;k<N;k++)if(L[k]&&!B[k]&&nd[k]>=t&&Lm[k]<med*.8)woods[k]=1;woods=morph(morph(woods,nx,ny,0,2),nx,ny,1,2)}
   notes.push("aerial photo analysis (USDA NAIP)")}
  else warn.push("Aerial photos were not available, so driveways and walks were not detected.");
  // driveways and walks
  // wide paving (survives a 9-ft opening) is driveway; narrow strips, including walks joined to a driveway, are walks
  let nd2=0,nw=0;const poly=(m,tol)=>{const R=trace(m,nx,ny).map(p=>[p[0]*cell,p[1]*cell]);return R.length>=4?simplifyRing(R,tol*cell):null};
  comps(pave,nx,ny).forEach(cs=>{if(cs.length<20)return;const m=maskOf(cs,N);const wide=morph(morph(m,nx,ny,0,4),nx,ny,1,4);for(let k=0;k<N;k++)wide[k]&=m[k];
   let narrow=m;if(cs.length>=250&&wide.some(v=>v)){comps(wide,nx,ny).forEach(dc=>{if(dc.length<100)return;const P=poly(maskOf(dc,N),1.2);if(P){newAreas.push({type:"drive",pts:P});nd2++}});
    narrow=new Uint8Array(N);for(let k=0;k<N;k++)narrow[k]=m[k]&&!wide[k]?1:0;narrow=morph(morph(narrow,nx,ny,0,1),nx,ny,1,1)}
   comps(narrow,nx,ny).forEach(wc=>{if(wc.length<20)return;const P=poly(maskOf(wc,N),1);if(P){newAreas.push({type:"walk",pts:P});nw++}})});
  if(nd2||nw)notes.push(`${nd2} driveway${nd2===1?"":"s"}, ${nw} walk${nw===1?"":"s"}/patio${nw===1?"":"s"}`);
  // foundation beds
  if(C.bed>0&&blds.length){const D=morph(B,nx,ny,1,Math.round(C.bed)),band=new Uint8Array(N);for(let k=0;k<N;k++)if(D[k]&&!B[k]&&L[k]&&!pave[k])band[k]=1;
   comps(band,nx,ny).forEach(cs=>{if(cs.length<15)return;const m=maskOf(cs,N);for(let k=0;k<N;k++)if(B[k])m[k]=1;
    const R=trace(m,nx,ny).map(p=>[p[0]*cell,p[1]*cell]);if(R.length>=4)newAreas.push({type:"bed",pts:simplifyRing(R,1*cell)})});
   notes.push(`${C.bed} ft foundation beds`)}
  // lawn: the lot minus wooded areas
  const woodCells=woods.reduce((a,b)=>a+b,0);
  if(woodCells>600){const lawn=new Uint8Array(N);for(let k=0;k<N;k++)if(L[k]&&!woods[k])lawn[k]=1;
   comps(morph(morph(lawn,nx,ny,0,1),nx,ny,1,1),nx,ny).forEach(cs=>{if(cs.length<150)return;const R=trace(maskOf(cs,N),nx,ny).map(p=>[p[0]*cell,p[1]*cell]);if(R.length>=4)newAreas.push({type:"lawn",pts:simplifyRing(R,1.2*cell)})});
   notes.push(`about ${Math.round(woodCells)} sq ft of trees left out`)}
  else newAreas.push({type:"lawn",pts:lot.pts.map(p=>p.slice())});
  pushHist();
  job.areas=keep.concat(newAreas.map(a=>Object.assign(a,{id:"a"+(job.seq++),auto:true,pts:a.pts.map(p=>[Math.round(p[0]*10)/10,Math.round(p[1]*10)/10])})));
  changed();
  mstat(`<b>Mapped:</b> ${notes.join(", ")}.${warn.length?`<br><span style="color:var(--warn)">${warn.join(" ")}</span>`:""}<br>Check the outlines against the aerial, fix anything that's off, then mark the POC, backflow, controller and rain sensor and run Auto layout. Aerial photos can be 1–3 years old, so new construction may not show.`);
 }catch(e){mstat("Mapping failed: "+e.message,1)}
 finally{renderMapBox()}}
window.onLotDrawn=()=>{if(job.bg&&job.bg.geo&&CFG.server&&!(job.areas||[]).some(a=>a.auto))autoMap()};

document.addEventListener("click",e=>{const id=e.target.id;
 if(id==="mapOpen")openMap();else if(id==="mapClose")$("mapModal").hidden=true;else if(id==="mapUse")useView();else if(id==="mapFind")findAddr();else if(id==="mapAuto")autoMap();
 else if(id==="mapKeySave"){const v=$("mapKey").value.trim();if(v)localStorage.setItem(MAP_KEY_LS,v);else localStorage.removeItem(MAP_KEY_LS);toast(v?"Map key saved on this device":"Map key removed");renderCanvas();}});
document.addEventListener("keydown",e=>{if(e.target.id==="mapAddr"&&e.key==="Enter")findAddr()});
document.addEventListener("change",e=>{if(e.target.id==="mapSize")drawFrame();if(e.target.id==="mapBed"){mapCfg().bed=Math.max(0,+e.target.value||0);save()}if(e.target.id==="mapWoods"){mapCfg().woods=e.target.checked;save()}});
