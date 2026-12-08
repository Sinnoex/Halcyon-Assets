/* Forest 1 — Verdant Woods: terrain, path surfaces, bridges, water, landmarks, switches, the exit gate and forest dressing.
   Runs inside buildFloor() when FLOORS[n].layout==='forest1'. Uses the game's own helpers (mesh, M, TM, GLOW, TEX, fieldG).
   Heights: LVH.walk(x,z) is the height of the walkable surface, LVH.ground(x,z) the terrain; the world is lowered under
   the player each frame (the same trick the game's Nexus stairway uses), and monsters, drops and shots are lifted to
   the ground under them at render time. */
const F1B=(()=>{
 const J=(x,y)=>[x-50,8-y];           // JSON metres → world
 const ss=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
 const hash=(i,j)=>{let h=(i*374761393+j*668265263)|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967295;};
 const vn=(x,z)=>{const i=Math.floor(x),j=Math.floor(z),fx=x-i,fz=z-j,u=fx*fx*(3-2*fx),v=fz*fz*(3-2*fz),a=hash(i,j),b=hash(i+1,j),c=hash(i,j+1),d=hash(i+1,j+1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;};
 const fbm=(x,z)=>vn(x*.045,z*.045)*.55+vn(x*.12+7,z*.12+3)*.3+vn(x*.37+1,z*.37+9)*.15;
 // quality tier: phones and recovered-from-GPU-reset sessions get about half the foliage
 const LOWQ=()=>{try{return GL_LOW||matchMedia('(pointer:coarse)').matches;}catch(e){return false;}};
 // water: channels [JSON points, half width, depth] and pools; levels are set at build time from the paths they pass under
 const WATER={
  ravine:{pts:[[49,124],[49,112],[49,102],[50,97]],w:2.1,depth:1.1},
  ravineLow:{pts:[[50.4,94.5],[51,89],[52.5,85]],w:1.5,depth:.6},
  falls:{pts:[[67.6,83.2],[63,81.2],[58.5,80.2]],w:1.2,depth:.6},
  brook:{pts:[[67.9,66.6],[67,62],[66.6,59.2]],w:.9,depth:.55},
  channel:{pts:[[20,69],[24,62],[24.6,55.5]],w:1.1,depth:.6}};
 const POOLS={basin:{c:[53,79],r:6.6},plunge:{c:[68.8,83.6],r:2.4},spring:{c:[67.9,66.6],r:1.25},sink:{c:[66.6,59.2],r:.85},marsh:{c:[24.4,53.8],r:1.9}};
 let HF=null;
 // ------------------------------------------------------------------ heights ------------------------------------------------------------------
 function fields(F){const X0=-90,Z0=-152,NX=181,NZ=199,S=1,N=NX*NZ;
  const WH=new Float32Array(N),TH=new Float32Array(N),DE=new Float32Array(N),WAT=new Float32Array(N).fill(-99),WK=new Float32Array(N);
  const LK=F.links,RM=F.rooms;
  // bridge spans: the stretch of a link whose ground is cut away by water
  for(const L of LK)L.span=null;
  for(const b of F.def.f1.bridges){const L=b.link,c=b.t*L.len;L.span=[c-b.half,c+b.half];}
  // channel and pool levels
  const W=F.def.f1.water;
  for(let k=0;k<N;k++){const x=X0+(k%NX)*S,z=Z0+Math.floor(k/NX)*S;
   let sw=0,sh=0,de=1e9,dov=1e9;
   for(const L of LK){const dx=x-L.ax,dz=z-L.az;let t=dx*L.ux+dz*L.uz;t=t<0?0:t>L.len?L.len:t;const qx=L.ax+L.ux*t,qz=L.az+L.uz*t,d=Math.hypot(x-qx,z-qz),h=L.a.h+(L.b.h-L.a.h)*t/L.len,e=d-L.hw;
    const w=1/Math.pow(Math.max(0,e)+.6,4);sw+=w;sh+=w*h;if(e<de)de=e;if(e<dov&&!(L.span&&t>L.span[0]&&t<L.span[1]))dov=e;}
   for(const r of RM){if(r.node)continue;const d=Math.hypot(x-r.x,z-r.z),e=d-r.r,w=1/Math.pow(Math.max(0,e)+.6,4)*1.4;sw+=w;sh+=w*r.h;if(e<de)de=e;if(e<dov)dov=e;}
   WH[k]=sh/sw;DE[k]=de;WK[k]=dov;}
  // two light blur passes take the kinks out where a clearing's flat floor meets a sloping path
  for(let pass=0;pass<2;pass++){const B=WH.slice();for(let j=1;j<NZ-1;j++)for(let i=1;i<NX-1;i++){const k=j*NX+i;WH[k]=(B[k]*4+B[k-1]+B[k+1]+B[k-NX]+B[k+NX])/8;}}
  for(let k=0;k<N;k++){const x=X0+(k%NX)*S,z=Z0+Math.floor(k/NX)*S,wh=WH[k],de=DE[k],dov=WK[k];
   // forest floor: shallow banks beside the paths, rolling ground further out, rising walls beyond the playable bounds
   const n=fbm(x,z),ob=Math.max(0,-50-x,x-50,z-8,-112-z);
   let th=wh+ss(.6,8,de)*(.7+2.4*n)+Math.max(0,de-10)*.18*(.6+n)+ob*.55;
   // the sunken gorge north of the shrine, ringed by the Northwest Climb, the Upper Ridge and the Northeast Descent
   const bw=F.def.f1.basinW(x,z)*ss(2.5,10,de);if(bw>0)th=th+(2.6+n*.9-th)*bw;
   // water: channels and pools cut their beds; the bank blends back to the ground
   let wl=-99,wk=0;
   for(const c of W.ch){for(let i=1;i<c.p.length;i++){const a=c.p[i-1],b=c.p[i],dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz;let t=((x-a[0])*dx+(z-a[1])*dz)/l2;t=t<0?0:t>1?1:t;
     const d=Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);if(d>c.w+3)continue;const lv=c.l[i-1]+(c.l[i]-c.l[i-1])*t;
     const bed=d<c.w?lv-c.depth*(1-(d/c.w)*(d/c.w)*.6):lv+(d-c.w)/3*Math.max(.3,th-lv);if(bed<th)th=bed;if(d<c.w+.35&&lv>wl){wl=lv;wk=1;}}}
   for(const p of W.pools){const d=Math.hypot(x-p.x,z-p.z);if(d>p.r+3)continue;const bed=d<p.r?p.l-.9*(1-(d/p.r)**2*.5):p.l+(d-p.r)/3*Math.max(.3,th-p.l);if(bed<th)th=bed;if(d<p.r+.35&&p.l>wl){wl=p.l;wk=1;}}
   // walkable ground is the path surface itself (except under a bridge deck)
   if(dov<.5)th=wh;else if(dov<1.4){const k2=ss(.5,1.4,dov);th=wh+(th-wh)*k2;}
   TH[k]=th;WAT[k]=wl;}
  const sample=(A,x,z)=>{let fx=(x-X0)/S,fz=(z-Z0)/S;fx=fx<0?0:fx>NX-1.001?NX-1.001:fx;fz=fz<0?0:fz>NZ-1.001?NZ-1.001:fz;const i=Math.floor(fx),j=Math.floor(fz),u=fx-i,v=fz-j,k=j*NX+i;
   return A[k]*(1-u)*(1-v)+A[k+1]*u*(1-v)+A[k+NX]*(1-u)*v+A[k+NX+1]*u*v;};
  return{X0,Z0,NX,NZ,S,WH,TH,DE,WAT,walk:(x,z)=>sample(WH,x,z),ground:(x,z)=>sample(TH,x,z),edge:(x,z)=>sample(DE,x,z),water:(x,z)=>sample(WAT,x,z)};}
 // the layout data that buildFloor needs: bridges, water levels, the gorge mask (computed once per floor definition)
 function prep(F){const def=F.def,f1=def.f1,LJ=F1_LAYOUT;
  const linkOn=(pid,x,z)=>{let b=null;for(const L of F.links){if(!L.o||L.o.path!==pid)continue;const dx=x-L.ax,dz=z-L.az,t=Math.max(0,Math.min(L.len,dx*L.ux+dz*L.uz)),d=Math.hypot(x-L.ax-L.ux*t,z-L.az-L.uz*t);if(!b||d<b.d)b={L,t,d};}return b;};
  const hOn=(b)=>b.L.a.h+(b.L.b.h-b.L.a.h)*b.t/b.L.len;
  const HALF={B1:6.2,B2:2.8,B3:3.4};
  f1.bridges=LJ.bridges.map(B=>{const [x,z]=J(...B.position),b=linkOn(B.path,x,z);return{id:B.id,name:B.name,type:B.type,link:b.L,t:b.t/b.L.len,half:HALF[B.id],x:b.L.ax+b.L.ux*b.t,z:b.L.az+b.L.uz*b.t,h:hOn(b),w:B.width};});
  const bh=id=>f1.bridges.find(b=>b.id===id).h;
  const ch=[],pools=[];const add=(k,lv)=>{const c=WATER[k];ch.push({k,p:c.pts.map(p=>J(...p)),w:c.w,depth:c.depth,l:lv});};
  add('ravine',[6.1,5.4,bh('B1')-3.6,bh('B1')-3.7]);add('ravineLow',[2.75,2.62,2.5]);add('falls',[2.7,2.58,2.5]);
  {const h=bh('B2')-.95;add('brook',[h+.05,h,h-.05]);}{const h=bh('B3')-.75;add('channel',[h+.08,h,h-.06]);}
  const pool=(k,l)=>{const p=POOLS[k],[x,z]=J(...p.c);pools.push({k,x,z,r:p.r,l});};
  pool('basin',2.45);pool('plunge',2.7);pool('spring',ch[3].l[0]);pool('sink',ch[3].l[2]);pool('marsh',ch[4].l[2]);
  f1.water={ch,pools};
  // the gorge: inside the triangle Central (50,60) · Switch 1 (24,93) · Switch 2 (80,96), feathered
  const T=[J(50,61),J(25,93),J(80,95.5)];
  const sd=(x,z)=>{let m=1e9;for(let i=0;i<3;i++){const a=T[i],b=T[(i+1)%3],ex=b[0]-a[0],ez=b[1]-a[1],l=Math.hypot(ex,ez),c=((x-a[0])*ez-(z-a[1])*ex)/l;m=Math.min(m,c);}return m;};
  const sgn=sd(...J(50,80))>0?1:-1;f1.basinW=(x,z)=>ss(0,7,sgn*sd(x,z));}
 // ------------------------------------------------------------------ geometry helpers ------------------------------------------------------------------
 function merge(list){let n=0,ni=0;for(const g of list){n+=g.attributes.position.count;ni+=g.index?g.index.count:g.attributes.position.count;}
  const pos=new Float32Array(n*3),nor=new Float32Array(n*3),uv=new Float32Array(n*2),col=new Float32Array(n*3).fill(1),idx=new Uint32Array(ni);let o=0,oi=0;
  for(const g of list){const c=g.attributes.position.count;pos.set(g.attributes.position.array,o*3);if(!g.attributes.normal)g.computeVertexNormals();nor.set(g.attributes.normal.array,o*3);
   if(g.attributes.uv)uv.set(g.attributes.uv.array,o*2);if(g.attributes.color)col.set(g.attributes.color.array,o*3);
   if(g.index){for(let i=0;i<g.index.count;i++)idx[oi++]=g.index.array[i]+o;}else for(let i=0;i<c;i++)idx[oi++]=o+i;o+=c;}
  const G=new THREE.BufferGeometry();G.setAttribute('position',new THREE.BufferAttribute(pos,3));G.setAttribute('normal',new THREE.BufferAttribute(nor,3));G.setAttribute('uv',new THREE.BufferAttribute(uv,2));G.setAttribute('color',new THREE.BufferAttribute(col,3));G.setIndex(new THREE.BufferAttribute(idx,1));return G;}
 const placed=(g,x,y,z,ry,sx,sy,sz)=>{const m=new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(0,ry||0,0)),new THREE.Vector3(sx||1,sy||sx||1,sz||sx||1));return g.clone().applyMatrix4(m);};
 const placedE=(g,x,y,z,e,s)=>{const m=new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(e),s);return g.clone().applyMatrix4(m);};
 const jitterGeo=(g,amt,seed)=>{const r=mulberry32(seed),p=g.attributes.position,map=new Map();for(let i=0;i<p.count;i++){const k=p.getX(i).toFixed(3)+','+p.getY(i).toFixed(3)+','+p.getZ(i).toFixed(3);let d=map.get(k);if(!d){d=[1+(r()-.5)*amt,1+(r()-.5)*amt*.8,1+(r()-.5)*amt];map.set(k,d);}p.setXYZ(i,p.getX(i)*d[0],p.getY(i)*d[1],p.getZ(i)*d[2]);}g.computeVertexNormals();return g;};
 const canvasTex=(w,h,draw)=>{const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;return t;};
 // ------------------------------------------------------------------ build ------------------------------------------------------------------
 function build(F,T){const def=F.def,f1=def.f1;prep(F);const t0=performance.now();HF=fields(F);F.f1=f1;
  const rr=mulberry32(4242),R2=(a,b)=>a+rr()*(b-a),G=fieldG,low=LOWQ();
  F.obst=[];F.haz=f1.water.ch.map(c=>({k:'water',pts:c.p,w:c.w}));F.occW=[];F.f1anim=[];F.f1fx={};
  const keepOut=[];const free=(x,z,r)=>{if(HF.edge(x,z)<r+.25)return false;for(const q of keepOut)if(Math.hypot(x-q[0],z-q[1])<r+q[2])return false;return true;};
  const block=(x,z,r)=>keepOut.push([x,z,r]);
  // ---------------- terrain ----------------
  {const {X0,Z0,NX,NZ,S,TH,DE,WAT}=HF,step=low?2:1,nx=Math.floor((NX-1)/step)+1,nz=Math.floor((NZ-1)/step)+1;
   const pos=new Float32Array(nx*nz*3),col=new Float32Array(nx*nz*3),uv=new Float32Array(nx*nz*2),c=new THREE.Color();
   const GR=new THREE.Color(0x4e7a35),GR2=new THREE.Color(0x6e8f3c),FF=new THREE.Color(0x3a4f2a),DI=new THREE.Color(0x7a6448),RK=new THREE.Color(0x7c7f78),MS=new THREE.Color(0x3f6a2e),SD=new THREE.Color(0x6a5c44);
   for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const gi=Math.min(NX-1,i*step),gj=Math.min(NZ-1,j*step),k=gj*NX+gi,x=X0+gi*S,z=Z0+gj*S,v=j*nx+i,h=TH[k];
    pos[v*3]=x;pos[v*3+1]=h;pos[v*3+2]=z;uv[v*2]=x/4;uv[v*2+1]=z/4;
    const hx=TH[Math.min(NX-1,gi+1)+gj*NX]-TH[Math.max(0,gi-1)+gj*NX],hz=TH[gi+Math.min(NZ-1,gj+1)*NX]-TH[gi+Math.max(0,gj-1)*NX],sl=Math.hypot(hx,hz)/2,de=DE[k],n=fbm(x*2.3,z*2.3);
    c.copy(GR).lerp(GR2,n*.8).lerp(FF,ss(6,18,de)*.6);
    c.lerp(MS,ss(.55,.85,fbm(x*4+30,z*4))*.5);
    c.lerp(DI,(1-ss(-.2,2.2,de))*.85);
    if(WAT[k]>-50||h<WAT[k]+.3)c.lerp(SD,.6);
    c.lerp(RK,ss(.55,1.1,sl));
    col[v*3]=c.r;col[v*3+1]=c.g;col[v*3+2]=c.b;}
   const idx=[];for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){const a=j*nx+i,b=a+1,c2=a+nx,d=c2+1;idx.push(a,c2,b,b,c2,d);}
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('color',new THREE.BufferAttribute(col,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
   const mt=new THREE.MeshStandardMaterial({map:TEX.grass(),vertexColors:true,roughness:.95,metalness:0});
   const tm=new THREE.Mesh(g,mt);tm.receiveShadow=true;tm.userData.noOcc=true;tm.userData.noLift=true;G.add(tm);}
  // ---------------- path surfaces ----------------
  const surf=s=>/boardwalk|timber|walkway/.test(s)?'wood':/stair|steps|ridge|gate/.test(s)?'basalt':/paving/.test(s)?'clay':/stone/.test(s)?'stone':'earth';
  const PM={earth:new THREE.MeshStandardMaterial({map:TEX.fdirt(),color:0xe6d6c0,roughness:1,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}),
   stone:new THREE.MeshStandardMaterial({map:TEX.pvSand(),color:0xd8d0c4,roughness:.92,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-6}),
   basalt:new THREE.MeshStandardMaterial({map:TEX.pvBas(),color:0xd0d4d8,roughness:.9,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-12}),
   clay:new THREE.MeshStandardMaterial({map:TEX.pvClay(),color:0xd8c8c0,roughness:.92,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-8}),
   wood:new THREE.MeshStandardMaterial({map:TEX.wood(),color:0x8a6a4a,roughness:.9,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-10})};
  const PG={earth:[],stone:[],basalt:[],clay:[],wood:[]},US={earth:1/3,stone:1/1.2,basalt:1/1.2,clay:1/1.2},steps=[],posts=[],lanterns=[];
  for(const L of F.links){if(!L.o)continue;const kind=surf(L.o.surface||''),hw=L.hw,nx=-L.uz,nz=L.ux,n=Math.max(2,Math.ceil(L.len/1)),pos=[],uv=[],ix=[],rows=[];let vi=0;
   for(let i=0;i<=n;i++){const t=L.len*i/n;if(L.span&&t>L.span[0]+.6&&t<L.span[1]-.6){rows.push(null);continue;}rows.push(vi);
    for(const s of[-1,-.5,0,.5,1]){const x=L.ax+L.ux*t+nx*hw*s,z=L.az+L.uz*t+nz*hw*s;pos.push(x,HF.walk(x,z)+.035,z);if(kind==='wood')uv.push((s+1)*.5,t/1.2);else uv.push(x*US[kind],z*US[kind]);vi++;}}
   for(let i=0;i<n;i++){const a=rows[i],b=rows[i+1];if(a==null||b==null)continue;for(let s=0;s<4;s++)ix.push(a+s,a+s+1,b+s,a+s+1,b+s+1,b+s);}
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();PG[kind].push(g);
   // stone step lips on stairways where the climb is noticeable
   if(/stair|steps/.test(L.o.surface||'')){const dh=Math.abs(L.b.h-L.a.h);if(dh/L.len>.035){const k=Math.floor(dh/.2);for(let i=1;i<k;i++){const t=L.len*i/k;if(L.span&&t>L.span[0]&&t<L.span[1])continue;const x=L.ax+L.ux*t,z=L.az+L.uz*t;steps.push([x,HF.walk(x,z),z,Math.atan2(L.ux,L.uz),hw]);}}}
   // boardwalk edge posts
   if(kind==='wood')for(let t=1;t<L.len-.5;t+=3.1)for(const s of[-1,1]){const x=L.ax+L.ux*t+nx*(hw+.12)*s,z=L.az+L.uz*t+nz*(hw+.12)*s;if(!(L.span&&t>L.span[0]-1&&t<L.span[1]+1)&&!F.rooms.some(r=>!r.node&&Math.hypot(x-r.x,z-r.z)<r.r+.3))posts.push([x,HF.walk(x,z),z]);}
   // blue energy lanterns light the main routes (navigation without the minimap)
   if(L.o.type==='main'&&L.len>6){const side=(F.links.indexOf(L)%2)?1:-1;for(let t=L.len*.5;t<L.len;t+=1e9){const x=L.ax+L.ux*t+nx*(hw+.75)*side,z=L.az+L.uz*t+nz*(hw+.75)*side;if(!(L.span&&t>L.span[0]-1&&t<L.span[1]+1))lanterns.push([x,z]);}}}
  // joins and clearings: discs at the nodes, paved platforms at switches, the shrine plaza, the exit landing
  const disc=(x,z,r,kind,seg)=>{const us=US[kind];const g=new THREE.CircleGeometry(r,seg||Math.max(10,Math.round(r*6)),0,Math.PI*2);g.rotateX(-Math.PI/2);const p=g.attributes.position,uv=g.attributes.uv;
   for(let i=0;i<p.count;i++){const px=p.getX(i)+x,pz=p.getZ(i)+z;p.setXYZ(i,px,HF.walk(px,pz)+.045,pz);uv.setXY(i,px*us,pz*us);}g.computeVertexNormals();PG[kind].push(g);};
  for(const r of F.rooms){const kind0=(()=>{const L=F.links.find(L=>(L.a===r||L.b===r)&&L.o);return L?surf(L.o.surface||''):'earth';})();
   if(r.node)disc(r.x,r.z,r.r-.2,kind0==='wood'?'earth':kind0);
   else if(r.plaza){disc(r.x,r.z,r.r-.6,'basalt',48);}
   else if(r.sw){disc(r.swAt[0],r.swAt[1],3.2,'basalt',30);}
   else if(r.start||r.warp!=null){disc(r.x,r.z,Math.min(r.r-.4,3.4),'stone',28);}}
  for(const k in PG){if(!PG[k].length)continue;const m=new THREE.Mesh(merge(PG[k]),PM[k]);m.receiveShadow=true;m.userData.noOcc=m.userData.noLift=true;G.add(m);}
  const o3=new THREE.Object3D();
  const inst=(geo,mat,list,set,opt)=>{if(!list.length)return null;const m=new THREE.InstancedMesh(geo,mat,list.length);list.forEach((v,i)=>{set(v,i);o3.updateMatrix();m.setMatrixAt(i,o3.matrix);});m.instanceMatrix.needsUpdate=true;m.castShadow=!!(opt&&opt.shadow);m.receiveShadow=true;m.frustumCulled=false;m.userData.noLift=true;m.userData.noOcc=true;G.add(m);return m;};
  const stoneM=TM(0xa7a597,'stone',{roughness:.95,flatShading:true}),stoneD=TM(0x86887c,'stone',{roughness:.95,flatShading:true}),mossM=TM(0x6f8a52,'stone',{roughness:1,flatShading:true});
  const woodM=TM(0x7a5a3a,'wood',{roughness:.9}),woodD=TM(0x5a4230,'wood',{roughness:.95}),barkM=TM(0x6b5038,'bark',{roughness:1});
  const blueG=new THREE.MeshBasicMaterial({color:0x6fdcff,toneMapped:false}),blueH=GLOW(0x3fb8ff,.22);
  inst(new THREE.BoxGeometry(1,.16,.42),stoneD,steps,([x,y,z,a,hw])=>{o3.position.set(x,y+.04,z);o3.rotation.set(0,a,0);o3.scale.set(hw*2-.1,1,1);});
  inst(new THREE.CylinderGeometry(.08,.1,1,6),woodD,posts,([x,y,z])=>{o3.position.set(x,y+.25,z);o3.rotation.set(0,0,0);o3.scale.set(1,1,1);});
  {const L2=lanterns.filter(([x,z])=>free(x,z,.3));L2.forEach(([x,z])=>block(x,z,.5));
   inst(new THREE.CylinderGeometry(.13,.2,1.25,6),stoneM,L2,([x,z])=>{o3.position.set(x,HF.ground(x,z)+.6,z);o3.rotation.set(0,rr()*3,0);o3.scale.set(1,1,1);},{shadow:true});
   inst(new THREE.OctahedronGeometry(.17),blueG,L2,([x,z])=>{o3.position.set(x,HF.ground(x,z)+1.42,z);o3.rotation.set(0,0,0);o3.scale.set(1,1.5,1);});
   inst(new THREE.SphereGeometry(.42,10,8),blueH,L2,([x,z])=>{o3.position.set(x,HF.ground(x,z)+1.42,z);o3.scale.set(1,1,1);});}
  // ---------------- water and waterfalls ----------------
  {const wm=new THREE.MeshBasicMaterial({map:TEX.water(),color:0x56d8cc,transparent:true,opacity:.84,depthWrite:false,side:THREE.DoubleSide});
   const wg=[];
   for(const c of f1.water.ch){const P=c.p;const pts=[];for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],l=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.ceil(l/1);for(let s=(i>1?1:0);s<=n;s++){const t=s/n;pts.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,c.l[i-1]+(c.l[i]-c.l[i-1])*t]);}}
    const pos=[],uv=[],ix=[];let acc=0;pts.forEach((q,i)=>{const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],dl=Math.hypot(dx,dz)||1,nx=-dz/dl,nz=dx/dl,w=c.w+.35;if(i)acc+=Math.hypot(q[0]-pts[i-1][0],q[1]-pts[i-1][1]);
     pos.push(q[0]+nx*w,q[2],q[1]+nz*w,q[0]-nx*w,q[2],q[1]-nz*w);uv.push(0,acc/5,w/2.5,acc/5);if(i)ix.push(i*2-2,i*2-1,i*2,i*2-1,i*2+1,i*2);});
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();wg.push(g);}
   for(const p of f1.water.pools){const g=new THREE.CircleGeometry(p.r+.35,30);g.rotateX(-Math.PI/2);const ps=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<ps.count;i++){ps.setXYZ(i,ps.getX(i)+p.x,p.l,ps.getZ(i)+p.z);uv.setXY(i,(ps.getX(i))/5,(ps.getZ(i))/5);}wg.push(g);}
   const wmesh=new THREE.Mesh(merge(wg),wm);wmesh.userData.noOcc=wmesh.userData.noLift=true;wmesh.renderOrder=2;G.add(wmesh);
   // falls: the Twin Waterfalls pour off the ridge outcrop; the ravine spills over its lip into the gorge
   const ft=TEX.water().clone();ft.needsUpdate=true;ft.wrapS=ft.wrapT=THREE.RepeatWrapping;ft.repeat.set(1,2.5);
   const fm=new THREE.MeshBasicMaterial({map:ft,color:0xdafffa,transparent:true,opacity:.6,depthWrite:false,side:THREE.DoubleSide});
   const fall=(x,z,top,bot,w,ang,lean)=>{const h=top-bot,g=new THREE.PlaneGeometry(w,h,1,6);const p=g.attributes.position;for(let i=0;i<p.count;i++){const y=p.getY(i),t=(h/2-y)/h;p.setZ(i,(lean||.6)*t*t*h*.12);}g.computeVertexNormals();
    const m=new THREE.Mesh(g,fm);m.position.set(x,bot+h/2,z);m.rotation.y=ang;m.userData.noOcc=m.userData.noLift=true;m.renderOrder=3;G.add(m);
    const foam=new THREE.Mesh(new THREE.CircleGeometry(w*.9,18),GLOW(0xe8fffb,.32));foam.rotation.x=-Math.PI/2;foam.position.set(x,bot+.06,z);foam.userData.noLift=foam.userData.noOcc=true;G.add(foam);F.f1anim.push(t=>{foam.scale.setScalar(1+Math.sin(t*6+x)*.08);});};
   F.f1fx.fallTex=ft;
   // the Twin Waterfalls (L2) — a mossy rock outcrop west of the Northeast Descent
   {const pl0=f1.water.pools.find(p=>p.k==='plunge');let cx=pl0.x+1.4,cz=pl0.z-3.6;for(let k=0;k<40&&HF.edge(cx,cz)<5.6;k++)cx-=.4;const base=HF.ground(cx,cz);const rk=TM(0x6d736a,'rock',{roughness:1,flatShading:true});
    const og=[];for(let i=0;i<7;i++){const g=jitterGeo(new THREE.DodecahedronGeometry(1,1),.35,90+i);og.push(placedE(g,cx+R2(-1.6,1.6),base+R2(1.5,7),cz+R2(-2.2,1),new THREE.Euler(R2(0,3),R2(0,3),0),new THREE.Vector3(R2(2.2,3.4),R2(2.6,4.4),R2(2,3))));}
    const om=new THREE.Mesh(merge(og),rk);om.castShadow=om.receiveShadow=true;om.userData.noLift=true;G.add(om);block(cx,cz,4.2);
    const pl=f1.water.pools.find(p=>p.k==='plunge');fall(pl.x-1.1,pl.z-.8,base+7.4,pl.l,1.5,.5,.8);fall(pl.x+1.2,pl.z-1.3,base+6.5,pl.l,1.2,.35,.6);}
   // the ravine lip below the Upper Ravine Bridge
   {const r=f1.water.ch.find(c=>c.k==='ravine'),q=r.p[r.p.length-1],lo=f1.water.ch.find(c=>c.k==='ravineLow');fall(q[0],q[1]+.4,r.l[r.l.length-1],lo.l[0],3,0,.9);}
   // north edge spill into the ravine
   {const r=f1.water.ch.find(c=>c.k==='ravine'),q=r.p[0];fall(q[0],q[1]+2.5,r.l[0]+3.2,r.l[0],2.6,0,.5);}
   // ravine walls: rock faces along both banks
   {const rk=TM(0x737a72,'rock',{roughness:1,flatShading:true}),cg=[];const base=jitterGeo(new THREE.DodecahedronGeometry(1,1),.4,7);
    for(const k of['ravine','ravineLow','falls']){const c=f1.water.ch.find(c=>c.k===k);for(let i=1;i<c.p.length;i++){const a=c.p[i-1],b=c.p[i],l=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/l,dz=(b[1]-a[1])/l;
      for(let t=0;t<l;t+=2.2)for(const s of[-1,1]){const off=c.w+R2(1,2.2),x=a[0]+dx*t-dz*off*s,z=a[1]+dz*t+dx*off*s;if(!free(x,z,1.4))continue;const y=HF.ground(x,z);
       cg.push(placedE(base,x,y+R2(-.6,.4),z,new THREE.Euler(R2(-.2,.2),R2(0,6),R2(-.2,.2)),new THREE.Vector3(R2(1.2,2),R2(1.2,k==='ravine'?2.8:1.8),R2(1.2,2))));}}}
    if(cg.length){const m=new THREE.Mesh(merge(cg),rk);m.castShadow=m.receiveShadow=true;m.userData.noLift=true;m.userData.noOcc=true;G.add(m);}}}
  // ---------------- bridges ----------------
  for(const b of f1.bridges){const L=b.link,a=Math.atan2(L.ux,L.uz),c=b.t*L.len,len=b.half*2,g=new THREE.Group();g.userData.noLift=true;g.userData.noOcc=true;G.add(g);
   const at=t=>{const x=L.ax+L.ux*t,z=L.az+L.uz*t;return[x,HF.walk(x,z),z];},hw=L.hw;
   const n=Math.round(len/(b.id==='B1'?.42:.5));
   for(let i=0;i<n;i++){const t=c-b.half+(i+.5)*len/n,[x,y,z]=at(t);const pl=mesh(new THREE.BoxGeometry(hw*2+.3,.1,len/n*.86),i%3?woodM:woodD,x,y-.02,z,g);pl.rotation.y=a;pl.rotation.z=(rr()-.5)*.03;pl.receiveShadow=true;}
   for(const s of[-1,1]){const [x0,y0,z0]=at(c-b.half),[x1,y1,z1]=at(c+b.half),bx=-L.uz*(hw+.12)*s,bz=L.ux*(hw+.12)*s;
    const beam=mesh(new THREE.BoxGeometry(.2,.26,len),woodD,(x0+x1)/2+bx,(y0+y1)/2-.18,(z0+z1)/2+bz,g);beam.rotation.y=a;
    for(let t=c-b.half;t<=c+b.half+.01;t+=len/(b.id==='B1'?4:3)){const [x,y,z]=at(t);mesh(new THREE.CylinderGeometry(.09,.11,1.15,6),woodD,x+bx,y+.5,z+bz,g);
     if(b.id!=='B1'){const pp=mesh(new THREE.CylinderGeometry(.13,.15,4,6),woodD,x+bx,y-2,z+bz,g);pp.castShadow=true;}}
    if(b.id==='B1'){const pts=[];for(let i=0;i<=12;i++){const t=c-b.half+len*i/12,[x,y,z]=at(t);pts.push(new THREE.Vector3(x+bx,y+1.02-Math.sin(Math.PI*i/12)*.22,z+bz));}
     mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),24,.035,5),TM(0xc8b08a,'fabric',{roughness:1}),0,0,0,g,true);}
    else{const [xa,ya,za]=at(c-b.half),[xb,yb,zb]=at(c+b.half),rl=mesh(new THREE.BoxGeometry(.1,.1,len),woodM,(xa+xb)/2+bx,(ya+yb)/2+1.05,(za+zb)/2+bz,g);rl.rotation.y=a;rl.rotation.x=Math.atan2(yb-ya,len);}}
   if(b.id==='B2')for(const e of[-1,1]){const [x,y,z]=at(c+e*(b.half+.3));const ab=mesh(new THREE.BoxGeometry(hw*2+1.2,1.4,1.1),stoneM,x,y-.75,z,g);ab.rotation.y=a;ab.receiveShadow=true;}
   g.traverse(m=>{if(m.isMesh&&!m.castShadow)m.castShadow=true;});}
  // ---------------- landmarks, switches, gate, camp, spur dressing ----------------
  landmarks(F,{G,rr,R2,free,block,stoneM,stoneD,mossM,woodM,woodD,blueG,blueH,merge,jitterGeo,placedE,inst,o3});
  // ---------------- forest ----------------
  forest(F,{G,rr,R2,free,block,low,merge,jitterGeo,placedE,inst,o3,barkM});
  F.f1.buildMs=Math.round(performance.now()-t0);
  return HF;}
 // ------------------------------------------------------------------ landmarks ------------------------------------------------------------------
 function landmarks(F,K){const {G,rr,R2,free,block,stoneM,stoneD,mossM,woodM,woodD,blueG,blueH,merge,jitterGeo,placedE}=K,f1=F.def.f1;
  const at=(x,z)=>HF.ground(x,z),grp=(x,z)=>{const g=new THREE.Group();g.position.set(x,at(x,z),z);G.add(g);g.userData.noLift=true;return g;};
  const shadowAll=g=>g.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});
  // a point beside the paths: start at (x,z), walk outward until there is room for a footprint of radius r
  const clearSpot=(x,z,r)=>{if(free(x,z,r))return[x,z];for(let d=1;d<16;d+=.5)for(let k=0;k<16;k++){const a=k/16*Math.PI*2,px=x+Math.sin(a)*d,pz=z+Math.cos(a)*d;if(free(px,pz,r))return[px,pz];}return[x,z];};
  const column=(g,x,z,h,r,broken)=>{const c=mesh(new THREE.CylinderGeometry(r*.9,r,h,10),stoneM,x,h/2,z,g);c.rotation.z=broken?R2(-.05,.05):0;mesh(new THREE.BoxGeometry(r*2.4,.32,r*2.4),stoneD,x,.16,z,g);if(!broken)mesh(new THREE.BoxGeometry(r*2.3,.3,r*2.3),stoneD,x,h+.15,z,g);else{const t=mesh(new THREE.DodecahedronGeometry(r*.8),mossM,x+R2(-.3,.3),h,z+R2(-.3,.3),g);t.scale.y=.5;}};
  const rune=(g,x,y,z,ry,w,h)=>{const m=mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:0x5fd8ff,transparent:true,opacity:.85,toneMapped:false,side:THREE.DoubleSide}),x,y,z,g,true);m.rotation.y=ry;return m;};
  const ROOM=id=>F.rooms.find(r=>r.id===id);
  // ----- L1 Central Broken Shrine: a ring of broken columns and arches round the plaza (every path opening kept clear), a dais, and a crystal
  {const r=F.rooms.find(q=>q.plaza),g=grp(r.x,r.z),h0=g.position.y;
   const open=F.links.filter(L=>L.a===r||L.b===r).map(L=>{const o=L.a===r?L.b:L.a;return Math.atan2(o.x-r.x,o.z-r.z);});
   const gap=a=>Math.min(...open.map(b=>{let d=Math.abs(a-b)%(Math.PI*2);return d>Math.PI?Math.PI*2-d:d;}));
   for(let i=0;i<14;i++){const a=i/14*Math.PI*2+.1,rad=r.r+.9,x=Math.sin(a)*rad,z=Math.cos(a)*rad;if(gap(a)<.38)continue;const gx=r.x+x,gz=r.z+z;if(!free(gx,gz,.6))continue;
    const br=i%3===1,cg=grp(gx,gz);column(cg,0,0,(br?R2(1.6,3):R2(4.6,5.6)),.55,br);shadowAll(cg);F.obst.push({x:gx,z:gz,r:.6});block(gx,gz,.9);}
   const dais=mesh(new THREE.CylinderGeometry(2.6,2.8,.14,32),stoneD,0,.02,0,g);dais.receiveShadow=true;
   const ring=mesh(new THREE.TorusGeometry(2.25,.05,6,48),blueG,0,.1,0,g,true);ring.rotation.x=Math.PI/2;
   const cr=mesh(new THREE.OctahedronGeometry(.6),new THREE.MeshStandardMaterial({color:0x7fe6ff,emissive:0x2aa8ff,emissiveIntensity:1.2,roughness:.1,metalness:.2,transparent:true,opacity:.92}),0,3.4,0,g,true);cr.scale.y=1.8;
   const halo=mesh(new THREE.SphereGeometry(1.4,16,12),GLOW(0x3fb8ff,.16),0,3.4,0,g,true);
   F.f1anim.push(t=>{cr.rotation.y=t*.6;cr.position.y=3.4+Math.sin(t*1.3)*.18;halo.scale.setScalar(1+Math.sin(t*2)*.06);});
   // a tall broken spire beside the plaza: the shrine reads from most paths
   const [sx,sz]=clearSpot(r.x-11,r.z-3,2.2),sp=grp(sx,sz);const tw=mesh(new THREE.CylinderGeometry(1.2,1.9,11,8),stoneM,0,5.3,0,sp);tw.rotation.z=.06;
   mesh(new THREE.BoxGeometry(2.6,.5,2.6),stoneD,0,10.6,0,sp).rotation.set(.12,.4,.08);rune(sp,0,6,1.32,0,.5,2.2);rune(sp,1.3,6,0,Math.PI/2,.5,2.2);block(sx,sz,2.4);shadowAll(sp);
   shadowAll(g);}
  // ----- L3 Root-Covered Arch: spans the Central West Link (walk under it)
  {const [x,z]=J(31,49),L=F.links.filter(L=>L.o&&L.o.path==='P11').sort((a,b)=>{const d=q=>Math.hypot(q.ax+q.ux*q.len/2-x,q.az+q.uz*q.len/2-z);return d(a)-d(b);})[0];
   const g=grp(x,z),a=Math.atan2(L.ux,L.uz);g.rotation.y=a;const span=L.hw+.9;
   for(const s of[-1,1]){mesh(new THREE.BoxGeometry(1.1,4.2,1.2),stoneM,s*span,2.1,0,g);const gx=x+Math.cos(a)*s*span,gz=z-Math.sin(a)*s*span;F.obst.push({x:gx,z:gz,r:.6});block(gx,gz,.8);}
   const arch=new THREE.Mesh(new THREE.TorusGeometry(span,.5,8,18,Math.PI),stoneM);arch.position.y=4.1;arch.rotation.y=Math.PI/2;arch.rotation.z=0;arch.rotation.y=0;g.add(arch);
   // roots swallowing it
   const rootM=TM(0x5a4232,'bark',{roughness:1});for(let i=0;i<7;i++){const s=i%2?1:-1,pts=[];const sx=s*(span+R2(-.4,.5));for(let k=0;k<=6;k++){const t=k/6;pts.push(new THREE.Vector3(sx*(1-t*.25)+R2(-.15,.15),5.2-t*5.4+Math.sin(t*3)*.3,R2(-.6,.6)+(t>.8?s*0:0)));}
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),14,R2(.1,.22),6),rootM,0,0,0,g);}
   for(let i=0;i<4;i++){const pts=[];for(let k=0;k<=8;k++){const t=k/8;pts.push(new THREE.Vector3(-span+t*span*2,4.2+Math.sin(t*Math.PI)*(span*.95)+R2(-.1,.2),R2(-.55,.55)));}mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),16,R2(.08,.16),5),rootM,0,0,0,g);}
   mesh(new THREE.SphereGeometry(.9,8,6),new THREE.MeshStandardMaterial({color:0x4f7a36,roughness:1,flatShading:true}),0,4.6+span*.9,0,g).scale.set(2,.5,.9);
   rune(g,0,4.1+span-.35,.52,0,.8,.24);shadowAll(g);}
  // ----- L4 Collapsed Watchtower beside the Northwest Climb; the treasure spur passes its fallen wall
  {const [lx,lz]=J(27,79),[x,z]=clearSpot(lx-4.5,lz+1.5,3),g=grp(x,z);
   const t=mesh(new THREE.CylinderGeometry(2.4,2.8,7.5,10,1,true),stoneM,0,3.7,0,g);t.material=stoneM;
   const inner=mesh(new THREE.CylinderGeometry(2.1,2.5,7.4,10,1,true),stoneD,0,3.7,0,g);inner.material.side=THREE.BackSide;
   for(let i=0;i<5;i++){const a=i/5*Math.PI*2,b=mesh(new THREE.BoxGeometry(1,R2(.8,2.4),.7),stoneM,Math.sin(a)*2.5,7.5+R2(.2,1),Math.cos(a)*2.5,g);b.rotation.y=a;}
   for(let i=0;i<9;i++){const b=mesh(new THREE.BoxGeometry(R2(.6,1.2),R2(.4,.7),R2(.6,1)),i%2?stoneM:mossM,R2(-4,4),.25,R2(2.6,5),g);b.rotation.set(R2(-.3,.3),R2(0,3),R2(-.3,.3));}
   rune(g,0,4.2,2.42,0,.6,1.6);block(x,z,3.2);F.obst.push({x,z,r:2.7});shadowAll(g);}
  // ----- Overgrown Ruins round Switch 1: broken courtyard walls, collapsed wall
  {const r=ROOM('S1');for(let i=0;i<9;i++){const a=i/9*Math.PI*2,d=r.r+R2(1.2,3.2),x=r.x+Math.sin(a)*d,z=r.z+Math.cos(a)*d;if(!free(x,z,1.2))continue;const g=grp(x,z);g.rotation.y=a+Math.PI/2;
    const h=R2(1.2,3.4);mesh(new THREE.BoxGeometry(R2(2.2,3.6),h,.8),i%3?stoneM:mossM,0,h/2-.2,0,g);if(rr()<.5){const t=mesh(new THREE.BoxGeometry(.9,.5,.8),stoneD,R2(-.8,.8),h+.1,0,g);t.rotation.z=R2(-.3,.3);}block(x,z,1.6);shadowAll(g);}}
  // ----- switch platforms: paved disc (drawn with the paths), four rune obelisks set clear of every path through the clearing
  const SWN={S1:'I',S2:'II',S3:'III',S4:'IV'};F.f1sw={};
  for(const sid of['S1','S2','S3','S4']){const r=ROOM(sid),[x,z]=r.swAt,y=at(x,z),g=grp(x,z);
   const dirs=F.links.filter(L=>L.a===r||L.b===r).map(L=>{const o=L.a===r?L.b:L.a;return Math.atan2(o.x-x,o.z-z);});
   const ring=mesh(new THREE.TorusGeometry(3.25,.09,6,48),new THREE.MeshBasicMaterial({color:0x5fd8ff,transparent:true,opacity:.75,toneMapped:false}),0,.07,0,g,true);ring.rotation.x=Math.PI/2;
   const obs=[];
   for(let k=0;k<24&&obs.length<4;k++){const a=k/24*Math.PI*2+.13,ox=x+Math.sin(a)*3.9,oz=z+Math.cos(a)*3.9;
    const near=F.links.some(L=>{if(!L.o)return false;const dx=ox-L.ax,dz=oz-L.az,t=Math.max(0,Math.min(L.len,dx*L.ux+dz*L.uz));return Math.hypot(ox-L.ax-L.ux*t,oz-L.az-L.uz*t)<L.hw+.9;});
    if(near||obs.some(o=>Math.hypot(o[0]-ox,o[1]-oz)<3))continue;obs.push([ox,oz,a]);}
   const runes=[];for(const [ox,oz,a] of obs){const og=grp(ox,oz);og.rotation.y=a;const ob=mesh(new THREE.BoxGeometry(.7,2.6,.55),stoneM,0,1.3,0,og);ob.scale.x=.9;mesh(new THREE.ConeGeometry(.5,.6,4),stoneD,0,2.9,0,og).rotation.y=Math.PI/4;
    runes.push(rune(og,0,1.5,-.29,Math.PI,.36,1.4));F.obst.push({x:ox,z:oz,r:.5});block(ox,oz,.7);shadowAll(og);}
   // a standing stone with the switch's numeral, so each platform is told apart at a glance
   const [nx,nz]=clearSpot(x+(x>0?4.6:-4.6),z-2.5,1),ng=grp(nx,nz);ng.rotation.y=Math.atan2(x-nx,z-nz);mesh(new THREE.BoxGeometry(1.3,2,.5),mossM,0,1,0,ng);
   const tx=canvasTex(128,128,(c,w,h)=>{c.fillStyle='rgba(0,0,0,0)';c.clearRect(0,0,w,h);c.font='bold 72px Georgia,serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#bff4ff';c.shadowColor='#3fb8ff';c.shadowBlur=18;c.fillText(SWN[sid],w/2,h/2+4);});
   const nm=mesh(new THREE.PlaneGeometry(.95,.95),new THREE.MeshBasicMaterial({map:tx,transparent:true,toneMapped:false}),0,1.25,.26,ng,true);runes.push(nm);block(nx,nz,1);shadowAll(ng);
   F.f1sw[sid]={ring,runes};}
  // ----- L5 Abandoned Camp: barricades, torn canvas, an extinguished firepit (E9 fights here)
  {const [x,z]=J(80,37),cr=ROOM('E9');const fg=grp(cr.x,cr.z);for(let i=0;i<8;i++){const a=i/8*Math.PI*2,s=mesh(new THREE.DodecahedronGeometry(.28),stoneD,Math.sin(a)*.8,.08,Math.cos(a)*.8,fg);s.scale.y=.6;}
   for(let i=0;i<3;i++){const l=mesh(new THREE.CylinderGeometry(.1,.12,1.2,6),TM(0x2a2420,'wood'),0,.1,0,fg);l.rotation.set(Math.PI/2,i*1.05,0);}
   const tent=(tx,tz,ry)=>{const g=grp(tx,tz);g.rotation.y=ry;const cl=TM(0xb4a07a,'fabric',{roughness:1,side:THREE.DoubleSide,flatShading:true});const sh=new THREE.Shape();sh.moveTo(-1.6,0);sh.lineTo(0,2);sh.lineTo(1.6,0);sh.lineTo(-1.6,0);
    const tg=new THREE.ExtrudeGeometry(sh,{depth:3,bevelEnabled:false});tg.translate(0,0,-1.5);const tm=new THREE.Mesh(tg,cl);g.add(tm);const p=tg.attributes.position;for(let i=0;i<p.count;i++){if(p.getZ(i)>1.4&&p.getY(i)>.6)p.setY(i,p.getY(i)-R2(.2,.7));}tg.computeVertexNormals();
    mesh(new THREE.CylinderGeometry(.06,.06,2.3,5),woodD,0,1.1,1.5,g);mesh(new THREE.CylinderGeometry(.06,.06,2.3,5),woodD,0,1.1,-1.5,g);shadowAll(g);};
   const bar=(bx,bz,ry)=>{const g=grp(bx,bz);g.rotation.y=ry;for(let i=0;i<4;i++){const l=mesh(new THREE.CylinderGeometry(.13,.15,2.6,6),woodD,(i-1.5)*.55,.75,0,g);l.rotation.x=i%2?.7:-.7;}mesh(new THREE.CylinderGeometry(.12,.12,2.6,6),woodM,0,.7,0,g).rotation.z=Math.PI/2;shadowAll(g);};
   for(let i=0;i<10;i++){const a=i/10*Math.PI*2,d=cr.r+R2(1,2.5),px=cr.x+Math.sin(a)*d,pz=cr.z+Math.cos(a)*d;if(!free(px,pz,1.7))continue;(i%3===0?tent:bar)(px,pz,a+Math.PI/2);block(px,pz,1.9);}}
  // ----- treasure spurs: root tunnel (P14), cliffside alcove (P15), collapsed wall passage (P16)
  const spurLinks=id=>F.links.filter(L=>L.o&&L.o.path===id);
  {const rootM=TM(0x56402e,'bark',{roughness:1});for(const L of spurLinks('P14'))for(let t=1;t<L.len;t+=1.6){const x=L.ax+L.ux*t,z=L.az+L.uz*t,y=HF.walk(x,z),pts=[];const nx=-L.uz,nz=L.ux,s=L.hw+.6;
    for(let k=0;k<=8;k++){const q=k/8,a=Math.PI*q;pts.push(new THREE.Vector3(x+nx*Math.cos(a)*s*(k%2?1.05:1),y+Math.sin(a)*2.7,z+nz*Math.cos(a)*s));}mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),14,R2(.09,.17),5),rootM,0,0,0,G).userData.noLift=true;}}
  {const L=spurLinks('P15').slice(-1)[0];for(let i=0;i<9;i++){const a=i/9*Math.PI*1.6-.8+Math.atan2(L.ux,L.uz),d=R2(1.8,3.2),x=L.b.x+Math.sin(a)*d,z=L.b.z+Math.cos(a)*d;if(!free(x,z,.9))continue;const g=jitterGeo(new THREE.DodecahedronGeometry(1,1),.4,300+i);const m=mesh(g,TM(0x767c74,'rock',{roughness:1,flatShading:true}),x,at(x,z)+R2(.3,1.2),z,G);m.scale.set(R2(1,1.6),R2(1.4,2.6),R2(1,1.6));m.userData.noLift=true;block(x,z,1.2);}}
  {for(const L of spurLinks('P16'))for(let t=1;t<L.len-1;t+=2.4)for(const s of[-1,1]){const nx=-L.uz,nz=L.ux,x=L.ax+L.ux*t+nx*(L.hw+.7)*s,z=L.az+L.uz*t+nz*(L.hw+.7)*s;if(!free(x,z,.5))continue;const h=R2(.6,2.2),g=grp(x,z);g.rotation.y=Math.atan2(L.ux,L.uz);mesh(new THREE.BoxGeometry(.7,h,R2(1.4,2.2)),rr()<.4?mossM:stoneM,0,h/2-.15,0,g);shadowAll(g);block(x,z,.9);}}
  // ----- the northern exit gate: two stone towers, a lintel, heavy doors (locked until all four switches are active)
  {const gr=ROOM('gate'),L=F.links.find(L=>L.a===gr&&L.b.id==='exit'),a=Math.atan2(L.ux,L.uz),y=HF.walk(gr.x,gr.z),g=grp(gr.x,gr.z);g.position.y=y;g.rotation.y=a;const span=2.75;
   for(const s of[-1,1]){mesh(new THREE.BoxGeometry(1.5,6.4,1.7),stoneM,s*(span+.75),3.2,0,g);mesh(new THREE.BoxGeometry(1.9,.5,2.1),stoneD,s*(span+.75),6.6,0,g);mesh(new THREE.BoxGeometry(1.9,.4,2.1),stoneD,s*(span+.75),.2,0,g);
    for(let k=1;k<5;k++){const w=mesh(new THREE.BoxGeometry(2.4,R2(2.4,4.2),1.2),k%2?stoneM:mossM,s*(span+1.5+k*2.1),1.6,R2(-.4,.4),g);w.rotation.y=R2(-.12,.12);}
    const gx=gr.x+Math.cos(a)*s*(span+.75),gz=gr.z-Math.sin(a)*s*(span+.75);block(gx,gz,1.2);}
   mesh(new THREE.BoxGeometry(span*2+3,1,1.9),stoneM,0,6.15,0,g);const rn=rune(g,0,6.15,.96,0,span*2,.36);
   const dm=TM(0x6a4e36,'wood',{roughness:.85}),band=M(0x3a3a3e,{metalness:.7,roughness:.4}),doors=[];
   for(const s of[-1,1]){const hinge=new THREE.Group();hinge.position.set(s*span,0,0);g.add(hinge);const d=mesh(new THREE.BoxGeometry(span,5.2,.28),dm,-s*span/2,2.6,0,hinge);
    for(const yy of[1,2.6,4.2])mesh(new THREE.BoxGeometry(span*.96,.14,.34),band,-s*span/2,yy,0,hinge);const lk=mesh(new THREE.CircleGeometry(.32,20),new THREE.MeshBasicMaterial({color:0x5fd8ff,toneMapped:false}),-s*.12,2.7,.16,hinge,true);doors.push({hinge,s,lk});}
   shadowAll(g);
   // the gate is the lock on the link to the warp landing: walkable() refuses the doorway while it is closed
   const fence={link:L,room:gr,x:gr.x,z:gr.z,ux:L.ux,uz:L.uz,hw:span-.1,g,mat:new THREE.MeshBasicMaterial(),bars:[],closed:true,k:0,why:'sw',gate:true};F.fences.push(fence);
   F.f1gate={g,doors,rune:rn,fence,open:0};}
  // ----- the warp landing behind the gate gets a paved disc (drawn with the paths); the entrance gets a fallen-stone frame
  {const st=ROOM('st'),g=grp(st.x,st.z-6.5);for(const s of[-1,1]){mesh(new THREE.BoxGeometry(.9,3.2,.9),mossM,s*3.3,1.5,0,g);}const ln=mesh(new THREE.BoxGeometry(7.6,.7,1),stoneM,.4,3.2,0,g);ln.rotation.z=-.08;block(st.x-3.3,st.z-6.5,.8);block(st.x+3.3,st.z-6.5,.8);F.obst.push({x:st.x-3.3,z:st.z-6.5,r:.5},{x:st.x+3.3,z:st.z-6.5,r:.5});shadowAll(g);}
 }
 // ------------------------------------------------------------------ forest dressing ------------------------------------------------------------------
 function forest(F,K){const {G,rr,R2,free,block,low,merge,jitterGeo,placedE,o3,barkM}=K,{X0,Z0,NX,NZ}=HF;
  const Q=low?.5:1,inB=(x,z)=>x>-62&&x<62&&z>-124&&z<20;
  const slope=(x,z)=>Math.hypot(HF.ground(x+1,z)-HF.ground(x-1,z),HF.ground(x,z+1)-HF.ground(x,z-1))/2;
  const wet=(x,z)=>HF.water(x,z)>-50;
  // trees on a jittered grid, denser away from the paths, in 50 m chunks so whole chunks are skipped when off screen
  const trees=[];{const grid=new Map(),cell=3.2,key=(x,z)=>Math.floor(x/cell)+','+Math.floor(z/cell);
   const ok=(x,z,r)=>{const i=Math.floor(x/cell),j=Math.floor(z/cell);for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){const L=grid.get((i+a)+','+(j+b));if(L)for(const t of L)if(Math.hypot(t[0]-x,t[1]-z)<(r+t[2])*1.15)return false;}return true;};
   const target=Math.round(820*Q);for(let k=0;k<target*7&&trees.length<target;k++){const x=R2(-84,84),z=R2(-146,40),de=HF.edge(x,z);
    const p=inB(x,z)?ss(2.2,9,de)*.85+.08:.55;if(rr()>p)continue;const big=rr()<.7,tr=big?R2(.32,.55):R2(.2,.32);
    if(de<2.4+tr*2||wet(x,z)||slope(x,z)>.85||!free(x,z,tr*3))continue;if(!ok(x,z,tr*4))continue;
    const kind=rr()<(z<-75?.5:.32)?1:0,t=[x,z,tr,kind,big?R2(11,17):R2(7,11),rr()*6.28];trees.push(t);const kk=key(x,z);(grid.get(kk)||grid.set(kk,[]).get(kk)).push(t);}}
  const trunkG=new THREE.CylinderGeometry(.62,1,1,8,3);trunkG.translate(0,.5,0);{const p=trunkG.attributes.position;for(let i=0;i<p.count;i++){if(p.getY(i)<.05){p.setX(i,p.getX(i)*1.35);p.setZ(i,p.getZ(i)*1.35);}}trunkG.computeVertexNormals();}
  const blobG=jitterGeo(new THREE.IcosahedronGeometry(1,1),.28,11),coneG=new THREE.ConeGeometry(1,1,9,1);coneG.translate(0,.5,0);jitterGeo(coneG,.12,12);
  const leafM=new THREE.MeshStandardMaterial({map:TEX.leaves(),color:0xffffff,roughness:.95,flatShading:true}),pineM=new THREE.MeshStandardMaterial({map:TEX.leaves(),color:0xb8d0b0,roughness:.95,flatShading:true});
  const CH=50,chunks=new Map();for(const t of trees){const k=Math.floor(t[0]/CH)+','+Math.floor(t[1]/CH);(chunks.get(k)||chunks.set(k,[]).get(k)).push(t);}
  const cA=new THREE.Color(),leafCols=[0x3f7a34,0x4f8c3a,0x5d9440,0x3a6b30,0x6a9a3e,0x2f5e2c].map(c=>new THREE.Color(c)),pineCols=[0x2c5530,0x335f36,0x284c2c].map(c=>new THREE.Color(c));
  const shadowTrees=!low;
  for(const [k,list] of chunks){const [ci,cj]=k.split(',').map(Number),cx=(ci+.5)*CH,cz=(cj+.5)*CH,bs=new THREE.Sphere(new THREE.Vector3(cx,6,cz),CH*.75+12);
   const mk=(geo,mat,n,sh)=>{const g2=geo.clone();g2.boundingSphere=bs.clone();const m=new THREE.InstancedMesh(g2,mat,n);m.castShadow=sh;m.receiveShadow=true;m.userData.noLift=true;m.userData.noOcc=true;G.add(m);return m;};
   const nb=list.filter(t=>!t[3]).length,nc=list.length-nb;
   const trunk=mk(trunkG,barkM,list.length,true),blob=nb?mk(blobG,leafM,nb*4,shadowTrees):null,cone=nc?mk(coneG,pineM,nc*3,shadowTrees):null;
   const tP=[],bP=[],cP=[];let bi=0,ci2=0;
   list.forEach((t,i)=>{const [x,z,tr,kind,H,ry]=t,y=HF.ground(x,z)-.3;
    o3.rotation.set(R2(-.04,.04),ry,R2(-.04,.04));o3.position.set(x,y,z);o3.scale.set(tr,kind?H*.45:H*.58,tr);o3.updateMatrix();trunk.setMatrixAt(i,o3.matrix);tP.push([x,z,tr]);
    if(!kind){const top=y+H*.58;for(let b=0;b<4;b++){const r=H*(b?R2(.17,.24):R2(.26,.32)),a=ry+b*1.9,d=b?H*.16:0;o3.position.set(x+Math.sin(a)*d,top+(b?R2(-.2,.9):H*.04),z+Math.cos(a)*d);o3.rotation.set(R2(0,3),R2(0,3),0);o3.scale.set(r,r*R2(.7,.9),r);o3.updateMatrix();blob.setMatrixAt(bi,o3.matrix);
      cA.copy(leafCols[Math.floor(rr()*leafCols.length)]).multiplyScalar(R2(.85,1.12));blob.setColorAt(bi,cA);bP.push([x+Math.sin(a)*d,z+Math.cos(a)*d,r*.75]);bi++;}}
    else{let yy=y+H*.22;for(let b=0;b<3;b++){const r=H*[.24,.19,.13][b],h=H*[.42,.36,.3][b];o3.position.set(x,yy,z);o3.rotation.set(0,R2(0,3),0);o3.scale.set(r,h,r);o3.updateMatrix();cone.setMatrixAt(ci2,o3.matrix);cA.copy(pineCols[b%3]).multiplyScalar(R2(.88,1.1));cone.setColorAt(ci2,cA);cP.push([x,z,r*.7]);ci2++;yy+=h*.5;}}});
   for(const m of[trunk,blob,cone])if(m){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
   // the camera never sits inside a tree: instances on the line to the player are hidden (the game's dungeon-wall occlusion)
   F.occW.push({pts:tP,ms:[trunk],orig:[trunk.instanceMatrix.array.slice()],hid:new Set()});
   if(blob)F.occW.push({pts:bP,ms:[blob],orig:[blob.instanceMatrix.array.slice()],hid:new Set()});
   if(cone)F.occW.push({pts:cP,ms:[cone],orig:[cone.instanceMatrix.array.slice()],hid:new Set()});}
  // roots spreading from the trees that stand closest to the paths
  {const rootM=TM(0x5e4632,'bark',{roughness:1}),rg=[];for(const t of trees){const [x,z,tr]=t;if(HF.edge(x,z)>5||rr()>.7)continue;for(let k=0;k<3;k++){const a=rr()*6.28,pts=[];for(let s=0;s<=5;s++){const q=s/5,d=tr*1.1+q*R2(1.8,3),px=x+Math.sin(a+q*.4)*d,pz=z+Math.cos(a+q*.4)*d;
      if(s>1&&HF.edge(px,pz)<.15)break;pts.push(new THREE.Vector3(px,HF.ground(px,pz)+.12*(1-q)+.02,pz));}if(pts.length<3)continue;rg.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),8,tr*.32,5));}}
   if(rg.length){const m=new THREE.Mesh(merge(rg),rootM);m.receiveShadow=true;m.userData.noLift=m.userData.noOcc=true;G.add(m);}}
  // ferns: crossed fronds with a painted alpha texture
  {const tx=canvasTex(128,128,(c,w,h)=>{c.clearRect(0,0,w,h);const fr=(x0,y0,ang,len,col)=>{c.strokeStyle=col;c.fillStyle=col;c.lineWidth=2.4;c.beginPath();c.moveTo(x0,y0);const ex=x0+Math.sin(ang)*len,ey=y0-Math.cos(ang)*len;c.quadraticCurveTo(x0+Math.sin(ang)*len*.5+8,y0-Math.cos(ang)*len*.6,ex,ey);c.stroke();
     for(let i=1;i<14;i++){const t=i/14,px=x0+(ex-x0)*t+Math.sin(t*3)*4,py=y0+(ey-y0)*t,l=(1-t)*20+5;for(const s of[-1,1]){c.beginPath();c.ellipse(px+s*l*.5*Math.cos(ang),py+s*l*.5*Math.sin(ang)-l*.15,l*.55,2.6,ang+s*.5,0,Math.PI*2);c.fill();}}};
     fr(64,126,-.55,100,'#3f7f34');fr(64,126,.5,104,'#4d8f3a');fr(64,126,0,112,'#5a9a40');fr(64,126,-1.1,70,'#3a7030');fr(64,126,1.05,74,'#477f36');});
   const g=new THREE.PlaneGeometry(1,1);g.translate(0,.5,0);const g2=g.clone().rotateY(Math.PI/2),fg=merge([g,g2]);
   const fm=new THREE.MeshStandardMaterial({map:tx,alphaTest:.45,side:THREE.DoubleSide,roughness:1,color:0xd8f0c8});
   const list=[];const target=Math.round(1700*Q);for(let k=0;k<target*5&&list.length<target;k++){const x=R2(-70,70),zz=R2(-132,28),de=HF.edge(x,zz);if(de<.35||de>(rr()<.7?5:14)||wet(x,zz)||slope(x,zz)>.9||!free(x,zz,.3))continue;list.push([x,zz,R2(.7,1.5)]);}
   const m=new THREE.InstancedMesh(fg,fm,list.length);list.forEach(([x,z,s],i)=>{o3.position.set(x,HF.ground(x,z)-.05,z);o3.rotation.set(R2(-.15,.15),R2(0,6),R2(-.15,.15));o3.scale.set(s*1.3,s,s*1.3);o3.updateMatrix();m.setMatrixAt(i,o3.matrix);});
   m.frustumCulled=false;m.userData.noLift=m.userData.noOcc=true;m.receiveShadow=true;G.add(m);}
  // boulders on the verges, mossy on top
  {const geos=[0,1,2].map(i=>{const g=jitterGeo(new THREE.IcosahedronGeometry(1,1),.42,500+i),p=g.attributes.position,n=g.attributes.normal,c=new Float32Array(p.count*3);for(let k=0;k<p.count;k++){const m2=ss(.35,.8,n.getY(k)),r=.62+.1*m2*-1,gg=.62+.08*m2,b=.58-.2*m2;c[k*3]=r*(1-m2*.35);c[k*3+1]=gg;c[k*3+2]=b*(1-m2*.3);}g.setAttribute('color',new THREE.BufferAttribute(c,3));return g;});
   const rm=new THREE.MeshStandardMaterial({map:TEX.rock(),vertexColors:true,roughness:1,flatShading:true});
   for(let v=0;v<3;v++){const list=[];const target=Math.round(140*Q);for(let k=0;k<target*6&&list.length<target;k++){const x=R2(-70,70),z=R2(-132,30),de=HF.edge(x,z),s=R2(.4,1.4)*(de>6?1.8:1);if(de<s*1.1+.3||wet(x,z)||!free(x,z,s))continue;list.push([x,z,s]);block(x,z,s*.8);}
    const m=new THREE.InstancedMesh(geos[v],rm,list.length);list.forEach(([x,z,s],i)=>{o3.position.set(x,HF.ground(x,z)+s*.15,z);o3.rotation.set(R2(0,.4),R2(0,6),R2(0,.4));o3.scale.set(s*R2(1,1.4),s*R2(.6,.95),s*R2(1,1.3));o3.updateMatrix();m.setMatrixAt(i,o3.matrix);});
    m.castShadow=true;m.receiveShadow=true;m.frustumCulled=false;m.userData.noLift=m.userData.noOcc=true;G.add(m);}
   // rock faces where the ground falls away steeply (gorge rims, the ridge)
   const list=[];for(let k=0;k<9000&&list.length<Math.round(260*Q);k++){const x=R2(-70,70),z=R2(-132,30),sl=slope(x,z);if(sl<.7||HF.edge(x,z)<2||wet(x,z)||!free(x,z,1.2))continue;list.push([x,z,R2(1.3,2.6)*Math.min(1.6,sl)]);block(x,z,1);}
   const m=new THREE.InstancedMesh(geos[1],rm,list.length);list.forEach(([x,z,s],i)=>{const gx=HF.ground(x+1,z)-HF.ground(x-1,z),gz=HF.ground(x,z+1)-HF.ground(x,z-1);o3.position.set(x,HF.ground(x,z)-s*.2,z);o3.rotation.set(0,Math.atan2(gx,gz),0);o3.scale.set(s*1.3,s*1.5,s*.8);o3.updateMatrix();m.setMatrixAt(i,o3.matrix);});
   m.castShadow=true;m.receiveShadow=true;m.frustumCulled=false;m.userData.noLift=m.userData.noOcc=true;G.add(m);}
  // undergrowth bushes
  {const bg=jitterGeo(new THREE.IcosahedronGeometry(1,0),.35,77),bm=new THREE.MeshStandardMaterial({map:TEX.leaves(),roughness:1,flatShading:true});const list=[];const target=Math.round(320*Q);
   for(let k=0;k<target*6&&list.length<target;k++){const x=R2(-70,70),z=R2(-132,30),de=HF.edge(x,z),s=R2(.5,1.1);if(de<s+.4||de>12||wet(x,z)||!free(x,z,s*.8))continue;list.push([x,z,s]);}
   const m=new THREE.InstancedMesh(bg,bm,list.length);const c=new THREE.Color();list.forEach(([x,z,s],i)=>{o3.position.set(x,HF.ground(x,z)+s*.35,z);o3.rotation.set(0,R2(0,6),0);o3.scale.set(s*1.3,s*.8,s*1.3);o3.updateMatrix();m.setMatrixAt(i,o3.matrix);c.setHSL(R2(.24,.31),R2(.35,.5),R2(.22,.32));m.setColorAt(i,c);});
   m.castShadow=!low;m.receiveShadow=true;m.frustumCulled=false;m.userData.noLift=m.userData.noOcc=true;G.add(m);}
  // drifting light motes and blue wisps over the water
  {const n=low?90:200,pa=new Float32Array(n*3);for(let i=0;i<n;i++){const x=R2(-48,48),z=R2(-112,6);pa[i*3]=x;pa[i*3+1]=HF.ground(x,z)+R2(.6,4);pa[i*3+2]=z;}
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pa,3));const pm=new THREE.PointsMaterial({color:0xbfefff,size:.12,transparent:true,opacity:.7,depthWrite:false,blending:THREE.AdditiveBlending});
   const pts=new THREE.Points(g,pm);pts.frustumCulled=false;pts.userData.noLift=true;G.add(pts);F.f1anim.push(t=>{pm.opacity=.45+Math.sin(t*1.7)*.2;pts.position.y=Math.sin(t*.4)*.3;});}
 }
 // ------------------------------------------------------------------ runtime ------------------------------------------------------------------
 // the game's generic objects (switch pads, warp, beacon, terminal) were built at y=0: stand them on the ground
 function liftGeneric(F){for(const c of fieldG.children){if(c.userData.noLift)continue;c.position.y+=HF.walk(c.position.x,c.position.z);}}
 function tick(F,dt,t){for(const a of F.f1anim)a(t);if(F.f1fx.fallTex)F.f1fx.fallTex.offset.y=(t*.9)%1;
  for(const sid in F.f1sw){const on=RUN.sw[sid],s=F.f1sw[sid];s.ring.material.color.setHex(on?0x45f59a:0x5fd8ff);s.ring.material.opacity=on?.9:.55+Math.sin(t*3)*.2;for(const r of s.runes)r.material.color&&r.material.color.setHex(on?0x8affc0:0xbff4ff);}
  const Gt=F.f1gate;if(Gt){const all=['S1','S2','S3','S4'].every(id=>RUN.sw[id]);
   if(all&&!RUN.f1open){RUN.f1open=true;Gt.anim=true;banner('The northern gate opens','All four switches are active · the way to the Ancient Canopy Grove is clear');SFX.gate();setTimeout(()=>SFX.lvl&&SFX.lvl(),500);}
   if(RUN.f1open){Gt.open=Gt.anim?Math.min(1,Gt.open+dt*.45):1;}
   const e=Gt.open*Gt.open*(3-2*Gt.open);for(const d of Gt.doors){d.hinge.rotation.y=-d.s*e*1.75;d.lk.material.color.setHex(RUN.f1open?0x45f59a:0x5fd8ff);}
   Gt.rune.material.color.setHex(RUN.f1open?0x8affc0:0x5fd8ff);
   for(const w of F.warps)w.g.visible=!!RUN.f1open;}}
 // treasure chests (T1–T3): the game's own item chests, placed once per expedition at the end of each spur
 function enter(F){if(RUN.f1chests)return;RUN.f1chests=true;
  for(const T of F1_LAYOUT.treasure){const [x,z]=J(...T.position);let it=null;for(let k=0;k<12&&(!it||it.c!=='w');k++)it=pickDrop('boss');if(it)spawnDrop(it,x,z,true);
   spawnDrop({c:'meseta',n:Math.round(RI(60,110)*Dv().cr)},x+.9,z+.4,true);}}
 return{build,liftGeneric,tick,enter,get HF(){return HF;}};
})();
