/* Forest 1 — Verdant Woods: layout → game rooms/links, elevations, encounters, switches and the exit gate.
   Source of truth: levels/forest1_layout.json (package revision 1.0), embedded as F1_LAYOUT by forest1.js.
   World mapping: 1 JSON metre = 1 world unit (the player is ~1.8 units tall, so the game is already metric).
   x_world = x_json − 50, z_world = 8 − y_json: the entrance (50,8) sits at the origin and north is −z.
   Elevation: 1 m = 1 unit above the entrance floor. */
const F1L=(()=>{
 const W=p=>[p[0]-50,8-p[1]],SW_IDS={switch_1:'S1',switch_2:'S2',switch_3:'S3',switch_4:'S4'};
 const segProj=(px,pz,ax,az,bx,bz)=>{const dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz||1;let t=((px-ax)*dx+(pz-az)*dz)/l2;t=Math.max(0,Math.min(1,t));const qx=ax+dx*t,qz=az+dz*t;return{t,x:qx,z:qz,d:Math.hypot(px-qx,pz-qz)};};
 // ---------- path graph: every centreline vertex is a node; T-junction ends are joined to the path they touch ----------
 function graph(L){const nodes=[],edges=[],log=[];let nid=0;
  const nodeAt=(x,z)=>{for(const n of nodes)if(Math.hypot(n.x-x,n.z-z)<.6)return n;const n={id:'v'+(nid++),x,z,edges:[]};nodes.push(n);return n;};
  const addEdge=(a,b,p,hw,extra)=>{const e=Object.assign({a,b,hw,path:p.id,type:p.type,surface:p.surface},extra||{});edges.push(e);a.edges.push(e);b.edges.push(e);return e;};
  const dropEdge=e=>{edges.splice(edges.indexOf(e),1);for(const n of[e.a,e.b])n.edges.splice(n.edges.indexOf(e),1);};
  const split=(e,t)=>{const len=Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z);if(t*len<.6)return e.a;if((1-t)*len<.6)return e.b;
   const n={id:'v'+(nid++),x:e.a.x+(e.b.x-e.a.x)*t,z:e.a.z+(e.b.z-e.a.z)*t,edges:[]};nodes.push(n);const p={id:e.path,type:e.type,surface:e.surface};dropEdge(e);addEdge(e.a,n,p,e.hw);addEdge(n,e.b,p,e.hw);return n;};
  for(const p of L.paths){const pts=p.points.map(W);let prev=nodeAt(...pts[0]);for(let i=1;i<pts.length;i++){const n=nodeAt(...pts[i]);addEdge(prev,n,p,p.width/2);prev=n;}}
  for(const p of L.paths)for(const k of[0,p.points.length-1]){const [x,z]=W(p.points[k]),n=nodes.find(q=>Math.hypot(q.x-x,q.z-z)<.6);
   if(!n||n.edges.some(e=>e.path!==p.id))continue;
   let best=null;for(const e of edges){if(e.path===p.id)continue;const q=segProj(n.x,n.z,e.a.x,e.a.z,e.b.x,e.b.z);if(!best||q.d<best.d)best=Object.assign(q,{e});}
   if(!best||best.d>p.width/2+best.e.hw+1.2)continue; // a true dead end (treasure nooks, the Central West Link's end in the Switch 3 clearing)
   const m=split(best.e,best.t);
   if(best.d<.8){for(const e of n.edges.slice()){if(e.a===n)e.a=m;if(e.b===n)e.b=m;m.edges.push(e);}nodes.splice(nodes.indexOf(n),1);log.push(`${p.id} end snapped ${best.d.toFixed(2)} m onto ${best.e.path}`);}
   else{addEdge(n,m,p,p.width/2,{connector:true});log.push(`${p.id} end joined to ${best.e.path} by a ${best.d.toFixed(1)} m connector`);}}
  for(const e of edges){e.len=Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z);}
  return{nodes,edges,log};}
 // ---------- elevations: the JSON's region, switch, gate and on-path landmark heights pin their nodes; the rest is solved smoothly ----------
 function elevate(L,G){const pins=[];
  for(const r of L.regions)pins.push([r.center,r.elevation]);for(const s of L.switches)pins.push([s.position,s.elevation]);pins.push([L.exit_gate.position,L.exit_gate.elevation]);
  for(const l of L.environment_landmarks)pins.push([l.position,l.elevation]);
  for(const n of G.nodes){n.h=null;for(const [p,h] of pins){const [x,z]=W(p);if(Math.hypot(n.x-x,n.z-z)<.8){n.h=h;n.pin=true;break;}}}
  const free=G.nodes.filter(n=>!n.pin);for(const n of free)n.h=3;
  // nodes of different paths whose bands touch are tied together, so two paths that brush past each other meet at nearly one height
  const hwOf=n=>Math.max(...n.edges.map(e=>e.hw)),ties=new Map(G.nodes.map(n=>[n,[]]));
  for(const a of G.nodes)for(const b of G.nodes){if(a===b||a.edges.some(e=>e.a===b||e.b===b))continue;const d=Math.hypot(a.x-b.x,a.z-b.z);if(d<hwOf(a)+hwOf(b)+.6||(a.edges.length===1&&d<9))ties.get(a).push(b);}
  for(let it=0;it<800;it++)for(const n of free){let s=0,w=0;for(const e of n.edges){const o=e.a===n?e.b:e.a,k=1/Math.max(1,e.len);s+=o.h*k;w+=k;}for(const o of ties.get(n)){s+=o.h*.6;w+=.6;}if(w)n.h=s/w;}
  for(const e of G.edges){e.ha=e.a.h;e.hb=e.b.h;e.slope=Math.abs(e.hb-e.ha)/Math.max(.1,e.len);}}
 // ---------- encounters: role guidance → the forest's existing monsters ----------
 // basic = Skitter · melee / stronger = Gorvak · ranged = Cliff Harpy (the wilds have no ranged monster) · elite = a larger, tougher Gorvak
 function compose(txt){const out=[],add=(t,n,o)=>{if(n>0)out.push([t,n,o||null]);};let m;
  const s=txt.toLowerCase();
  if((m=s.match(/(\d+) basic(?: melee)? enem(?:y|ies)/)))add('skitter',+m[1]);
  if((m=s.match(/(\d+) melee/))&&!/basic melee/.test(s))add('gorvak',+m[1]);
  if((m=s.match(/(\d+) stronger melee/)))add('gorvak',+m[1],{keep:1});
  if((m=s.match(/(\d+) ranged/)))add('cliffharpy',+m[1]);
  if((m=s.match(/(\d+) elite/)))add('gorvak',+m[1],{keep:1,elite:1});
  if((m=s.match(/(\d+) mixed/))){const n=+m[1],r=n>=4?1:0,g=Math.max(1,Math.round((n-r)/3));add('skitter',n-r-g);add('gorvak',g);add('cliffharpy',r);}
  return out;}
 const count=w=>w.reduce((a,x)=>a+x[1],0);
 // ---------- the whole floor ----------
 function populate(f,fi){const L=F1_LAYOUT,G=graph(L);elevate(L,G);
  const rooms=[],links=[],byNode=new Map();
  const room=(o,h)=>{o.h=h;rooms.push(o);return o;};
  // node rooms (rounded joins), widened where the room is something more
  for(const n of G.nodes){const hw=Math.max(...n.edges.map(e=>e.hw)),dead=n.edges.length===1;
   const r=room({id:n.id,shape:'circle',x:n.x,z:n.z,r:dead?hw+.9:hw+.25,node:true},n.h);byNode.set(n,r);}
  const at=(p,tol)=>{const [x,z]=W(p);let b=null,bd=tol;for(const n of G.nodes){const d=Math.hypot(n.x-x,n.z-z);if(d<bd){bd=d;b=n;}}return b;};
  const nearestEdge=(x,z,pathId)=>{let b=null;for(const e of G.edges){if(pathId&&e.path!==pathId)continue;const q=segProj(x,z,e.a.x,e.a.z,e.b.x,e.b.z);if(!b||q.d<b.d)b=Object.assign(q,{e});}return b;};
  const promote=(n,o)=>{const r=byNode.get(n);r.node=false;Object.assign(r,o);return r;};
  // entrance
  {const n=at(L.regions.find(r=>r.id==='entrance').center,.8);const r=promote(n,{r:4.2,start:true});r.id='st';}
  // central clearing (landmark hub, Central Broken Shrine)
  {const n=at(L.regions.find(r=>r.id==='central').center,.8);promote(n,{r:9,plaza:true});}
  // switches
  const SWR={switch_1:5,switch_2:6.5,switch_3:8.5,switch_4:6.5}; // Switch 3's clearing takes in the end of the Central West Link (P11)
  for(const s of L.switches){const n=at(s.position,.8),[x,z]=W(s.position),id=SW_IDS[s.id];
   if(n){const r=promote(n,{r:SWR[s.id],sw:id,swAt:[x,z]});r.id=id;}
   else room({id,shape:'circle',x,z,r:SWR[s.id],sw:id,swAt:[x,z]},nearestEdge(x,z).e.ha);}
  // encounters
  const ER=n=>n>=5?7.5:n>=4?6.5:6;
  for(const E of L.enemy_encounters){const w=compose(E.composition),n=at(E.position,.8),[x,z]=W(E.position);
   let r=n?byNode.get(n):rooms.find(q=>!q.node&&Math.hypot(q.x-x,q.z-z)<.8);
   if(r){if(r.node){r.node=false;r.r=Math.max(r.r,ER(count(w)));}r.r=Math.max(r.r,ER(count(w)));if(r.id[0]==='v')r.id=E.id;}
   else{const ne=nearestEdge(x,z),h=ne.e.ha+(ne.e.hb-ne.e.ha)*ne.t;let cx=x,cz=z,rad=Math.max(ER(count(w)),ne.d+ne.e.hw+.8);if(E.id==='E11')rad=Math.min(rad,5);
    // a clearing that would spill onto a path at another height is pulled toward its own path and kept tight (E4 above the Southwest Return Loop)
    const clash=(cx,cz,rad)=>G.edges.some(e=>{if(e===ne.e)return false;const q=segProj(cx,cz,e.a.x,e.a.z,e.b.x,e.b.z);return q.d<rad+e.hw+3&&Math.abs(e.ha+(e.hb-e.ha)*q.t-h)>1.5;});
    if(clash(cx,cz,rad)){const k=Math.min(2.5,ne.d*.6);cx=x+(ne.x-x)/ne.d*k;cz=z+(ne.z-z)/ne.d*k;rad=Math.max(5.5,ne.d-k+ne.e.hw+.8);G.log.push(`${E.id} clearing centred ${k.toFixed(1)} m toward ${ne.e.path} (r ${rad.toFixed(1)}) to stay clear of a lower path`);}
    r=room({id:E.id,shape:'circle',x:cx,z:cz,r:rad},h);}
   r.waves=[w.map(([t,k,o])=>o?[t,k,o]:[t,k])];r.enc=E.id;r.role=E.role;
   if(E.region.startsWith('switch'))r.guards=SW_IDS['switch_'+E.region.split(' ')[1]];}
  // the exit gate sits on P13's last node; the warp landing is just beyond it, behind the four-switch lock
  const gn=at(L.exit_gate.position,.8),gr=byNode.get(gn);gr.id='gate';gr.r=2.4;gr.gate=true;
  const last=gn.edges[0],from=last.a===gn?last.b:last.a,dx=gn.x-from.x,dz=gn.z-from.z,dl=Math.hypot(dx,dz);
  const ex=room({id:'exit',shape:'circle',x:gn.x+dx/dl*4.8,z:gn.z+dz/dl*4.8,r:3.6,warp:fi+1},gn.h);
  // links: one per centreline segment
  for(const e of G.edges)links.push([byNode.get(e.a).id,byNode.get(e.b).id,null,{hw:e.hw,path:e.path,type:e.type,surface:e.surface,connector:!!e.connector}]);
  links.push(['gate','exit',['S1','S2','S3','S4'],{hw:2,path:'P13',type:'main',surface:'gate landing'}]);
  for(const r of rooms)if(r.shape==='circle')r.r=+r.r.toFixed(2);
  f.rooms=rooms;f.links=links;f.obst=[];
  f.f1={G,gateDir:[dx/dl,dz/dl],log:G.log};
  f.haz=[];
  const nE=L.enemy_encounters.length;
  f.info=`${f.info} Four switches, in any order, open the northern gate. ${nE} enemy groups and three hidden chests.`;}
 return{populate,graph,elevate,compose,W,segProj};
})();
