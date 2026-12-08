/* =====================================================================================
   Halcyon cape system  (window.CAPES)
   -------------------------------------------------------------------------------------
   Ten capes built from the supplied GLB models (models/capes/*.glb):
     Elemental: Flame, Frost, Seas, Storm, Earth, Wind     Special: Hero, Shadow, Royal, Angel, Demon
   Sections in this file (kept as separate classes so each part can grow on its own):
     CapeConfig      – names, descriptions, cloth feel and effect settings for every cape
     CapeLoader      – loads each GLB once with GLTFLoader and caches it
     CapeAnimator    – cloth movement in the vertex shader (top pinned, hem free)
     ParticleSystem  – pooled, fixed-size particle buffer (no allocations while running)
     CapeEffects     – the ten effect sets built from particles, arcs, ribbons, rocks, rays
     CapeAttachment  – mounts a cape on a character's back with a per-model offset
     CapeManager     – equip / unequip / switch / update / dispose
   Model notes (checked on the files): every cape is static, unrigged geometry. Z is up
   (hem near Z=0, collar at Z≈2.15), X is the width (±0.92 at the hem), the decorated face
   points +Y, and node translations are zero, so every mesh shares one local space.
   ===================================================================================== */
(function(){
'use strict';
const T=window.THREE;

/* ------------------------------------------------------------------ CapeConfig */
// Effect quality: particle counts and spawn rates scale with this.
const QUALITY={low:{n:.35,rate:.35,arcs:1},medium:{n:.7,rate:.7,arcs:2},high:{n:1,rate:1,arcs:3}};
// cloth: sway (side to side), flutter (hem ripple), lift (how far the hem trails back when running), heroic = extra motion
const CAPES={
 flame :{name:'Flame Cape', group:'elemental',file:'flame_cape.gltf.json', rim:0xff6a1a,glowNodes:['sigil'],
   desc:'Woven from ember-thread. It smoulders constantly and burns brighter the faster you run.',
   fx:['Rising fire particles','Flickering embers','Heat shimmer','Glowing edges','Fiercer flames while running'],cloth:{sway:1,flutter:1.1,lift:1}},
 frost :{name:'Cape of Frost', group:'elemental',file:'frost_cape.gltf.json', rim:0x9fe4ff,glowNodes:['sigil','frost','snow'],
   desc:'A blizzard is sewn into it. Snow howls across the cloth and falls all around you.',
   fx:['Blizzard on the fabric','Snow falling around you','Gusts of driven snow','Icy mist','Occasional frost bursts'],cloth:{sway:.9,flutter:1,lift:1}},
 seas  :{name:'Cape of the Seas', group:'elemental',file:'frost_cape.gltf.json', rim:0x2ad8d0,glowNodes:['sigil','frost','snow'],tint:0x0f4f70,
   desc:'Woven from the tide. Waves roll across it and sea spray follows in your wake.',
   fx:['Rolling waves on the fabric','Water droplets','Rising bubbles','Sea mist','Splashes at your feet'],cloth:{sway:1.1,flutter:1,lift:1}},
 storm :{name:'Storm Cape', group:'elemental',file:'storm_cape.gltf.json', rim:0xb070ff,glowNodes:['sigil','bolt','storm'],
   desc:'Charged with captured lightning. Purple arcs crawl over the cloth, wilder when you move.',
   fx:['Purple lightning arcs','Electric sparks','Intermittent flashes','Purple energy aura','More arcs while moving'],cloth:{sway:1,flutter:1.2,lift:1}},
 earth :{name:'Earth Cape', group:'elemental',file:'earth_cape.gltf.json', rim:0xd8a64a,glowNodes:['sigil','earth','rock'],
   desc:'Heavy as bedrock. Small stones orbit it and dust rises from every step.',
   fx:['Orbiting rocks','Drifting dust','Earthen energy pulses','Brown and gold glow'],cloth:{sway:.6,flutter:.6,lift:.7}},
 wind  :{name:'Wind Cape', group:'elemental',file:'wind_cape.gltf.json', rim:0x8cf2ff,glowNodes:['sigil','wind','swirl'],
   desc:'Never still. Ribbons of wind spiral around it, carrying leaves with them.',
   fx:['Spiralling wind ribbons','Floating leaves','Transparent wind trails','Constant swirl','Faster winds while running'],cloth:{sway:1.4,flutter:1.4,lift:1.2}},
 hero  :{name:'Hero Cape', group:'special',file:'hero_cape.gltf.json', rim:0xffc84a,glowNodes:['crest','wing'],
   desc:'A champion’s mantle. No tricks, just a golden crest and a cape that moves like it means it.',
   fx:['Golden crest glow','Bolder cloth movement','Classic heroic look'],cloth:{sway:1.25,flutter:1.25,lift:1.25}},
 knight:{name:'Unknown Knight Cape', group:'set',file:'unknown_knight_cape.gltf.json', rim:0x4060b0,glowNodes:[],plain:true,
   desc:'A tattered blue cape of a knight no one remembers.',fx:['Plain cloth that sways and trails as you move'],cloth:{sway:1,flutter:1,lift:1}},
 shadow:{name:'Shadow Cape', group:'special',file:'shadow_cape.gltf.json', rim:0x8a4cff,glowNodes:['sigil','shadow','eye'],
   desc:'Cut from the dark between stars. It leaks shadow and trails dark wisps.',
   fx:['Dark purple mist','Shadow motes','Faint purple aura','Occasional dark wisps'],cloth:{sway:.9,flutter:.9,lift:1}},
 royal :{name:'Royal Cape', group:'special',file:'royal_cape.gltf.json', rim:0xffd86a,glowNodes:['crown','crest','sigil'],
   desc:'Fit for a sovereign. Gold thread shimmers across it and sparkles drift in its wake.',
   fx:['Golden sparkles','Shimmering fabric','Glinting highlights','Soft gold aura'],cloth:{sway:.8,flutter:.8,lift:.9}},
 angel :{name:'Angel Cape', group:'special',file:'angel_cape.gltf.json', rim:0xfff2c0,glowNodes:['wing','halo','feather','sigil'],
   desc:'Soft and bright. Feathers drift from it and gentle rays of light fall around you.',
   fx:['Golden-white glow','Floating feathers','Gentle light rays','Occasional feather bursts'],cloth:{sway:1,flutter:.9,lift:1}},
 demon :{name:'Demon Cape', group:'special',file:'demon_cape.gltf.json', rim:0xff2a2a,glowNodes:['sigil','horn','demon','eye'],
   desc:'It hungers. A red-black aura clings to it and its emblem pulses with menace.',
   fx:['Red and black aura','Dark red wisps','Glowing red emblem','Sinister energy pulses'],cloth:{sway:1,flutter:1,lift:1.05}}};
const ORDER=['flame','frost','seas','storm','earth','wind','hero','shadow','royal','angel','demon'];
const H_MODEL=2.15; // collar height in model units


/* ------------------------------------------------------------------ fabric effect data */
// For the cloth sheet: aEdge = distance from each vertex to the outline, aPer = where along the outline (0..1) it is.
// The outline loop starts at the top centre (hidden by the collar), so the 1->0 wrap is never seen.
function clothEdges(geo){if(geo.attributes.aEdge)return;const P=geo.attributes.position,n=P.count,idx=geo.index?geo.index.array:null;
 const key=i=>Math.round(P.getX(i)*1e4)+','+Math.round(P.getY(i)*1e4)+','+Math.round(P.getZ(i)*1e4),wm=new Map(),weld=new Int32Array(n),rep=[];
 for(let i=0;i<n;i++){const k=key(i);if(!wm.has(k)){wm.set(k,rep.length);rep.push(i);}weld[i]=wm.get(k);}
 const E=new Map(),tri=idx?idx.length:n,ix=i=>idx?idx[i]:i;
 for(let t=0;t<tri;t+=3)for(let e=0;e<3;e++){const a=weld[ix(t+e)],b=weld[ix(t+(e+1)%3)],k=a<b?a+'_'+b:b+'_'+a;E.set(k,(E.get(k)||0)+1);}
 const adj=new Map();for(const [k,c] of E){if(c!==1)continue;const [a,b]=k.split('_').map(Number);(adj.get(a)||adj.set(a,[]).get(a)).push(b);(adj.get(b)||adj.set(b,[]).get(b)).push(a);}
 const aE=new Float32Array(n),aP=new Float32Array(n);
 if(adj.size<3){geo.setAttribute('aEdge',new T.BufferAttribute(aE.fill(1),1));geo.setAttribute('aPer',new T.BufferAttribute(aP,1));return;}
 const pt=w=>[P.getX(rep[w]),P.getZ(rep[w])];let start=null,best=-1e9;
 for(const w of adj.keys()){const [x,z]=pt(w),sc=z-Math.abs(x)*3;if(sc>best){best=sc;start=w;}}
 const loop=[start];let prev=-1,cur=start;for(let g=0;g<adj.size;g++){const nx=(adj.get(cur)||[]).find(v=>v!==prev&&(v!==start||loop.length>2));if(nx==null||nx===start)break;loop.push(nx);prev=cur;cur=nx;}
 const L=loop.map(pt),cum=[0];for(let i=1;i<=L.length;i++){const a=L[i-1],b=L[i%L.length];cum.push(cum[i-1]+Math.hypot(b[0]-a[0],b[1]-a[1]));}const tot=cum[L.length]||1;
 for(let i=0;i<n;i++){const x=P.getX(i),z=P.getZ(i);let bd=1e9,bp=0;
  for(let j=0;j<L.length;j++){const a=L[j],b=L[(j+1)%L.length],dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz||1e-9;let u=((x-a[0])*dx+(z-a[1])*dz)/l2;u=u<0?0:u>1?1:u;
   const px=a[0]+dx*u-x,pz=a[1]+dz*u-z,d=Math.hypot(px,pz);if(d<bd){bd=d;bp=(cum[j]+u*(cum[j+1]-cum[j]))/tot;}}
  aE[i]=bd;aP[i]=bp;}
 geo.setAttribute('aEdge',new T.BufferAttribute(aE,1));geo.setAttribute('aPer',new T.BufferAttribute(aP,1));}
// per cape: kind (pattern), A = main colour, B = highlight colour
const FABRIC={flame:[0,0xff4a10,0xffd060],frost:[1,0xbfeaff,0xffffff],seas:[10,0x2ae0d0,0xe0fffa],storm:[2,0xb070ff,0xe8d8ff],earth:[3,0xffa838,0xe8c070],wind:[4,0x8cf2ff,0xe0ffff],
 hero:[5,0xffd060,0xffeab0],shadow:[6,0x7a3cff,0xc58bff],royal:[7,0xffd86a,0xfff4c0],angel:[8,0xffc860,0xfff6d8],demon:[9,0xff1a1a,0xff7050]};
// Animated fabric: a light running round the outline (like the Ethereal border), twinkles, and a pattern of the cape's own
const FABRIC_GLSL=`
float caH(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float caN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(caH(i),caH(i+vec2(1.,0.)),f.x),mix(caH(i+vec2(0.,1.)),caH(i+vec2(1.,1.)),f.x),f.y);}
float caF(vec2 p){return .55*caN(p)+.3*caN(p*2.03+7.1)+.15*caN(p*4.1+3.7);}
float caV(vec2 p){vec2 i=floor(p),f=fract(p);float d1=8.,d2=8.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(float(x),float(y));vec2 r=g+vec2(caH(i+g),caH(i+g+17.3))-f;float d=dot(r,r);if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}return sqrt(d2)-sqrt(d1);}
float caS(vec2 p,float sc,float t){vec2 q=p*sc,i=floor(q),f=fract(q)-.5;float h=caH(i);vec2 o=vec2(caH(i+3.1),caH(i+9.7))-.5;float d=length(f-o*.6);return smoothstep(.13,0.,d)*pow(.5+.5*sin(t*(1.5+h*2.5)+h*40.),8.)*step(.45,h);}
`;
const FABRIC_FRAG=`
 {vec2 P=vCaP;float t=uT,zN=clamp(P.y/2.15,0.,1.);
  float band=1.-smoothstep(0.,.085,vCaE);
  float runr=pow(.5+.5*cos(6.2832*(vCaPer*2.-t*.3)),10.);
  vec3 fx=(uFxA*(.3+.15*sin(t*2.))+mix(uFxB,vec3(1.),.5)*runr*1.7)*band;
  fx+=mix(uFxB,vec3(1.),.6)*caS(P,14.,t)*1.1;
  float k=uKind;vec3 e=vec3(0.);
  if(k<.5){float n=caF(vec2(P.x*3.,P.y*2.6-t*1.3));e=mix(uFxA,uFxB,smoothstep(.6,.9,n))*smoothstep(.5,.85,n+(1.-zN)*.25-.1)*(.9+.25*sin(t*11.));}
  else if(k<1.5){vec2 Q=vec2(P.x+P.y*.55,P.y-P.x*.55);float sn=smoothstep(.7,.95,caN(vec2(Q.x*2.4+t*2.6,Q.y*15.)))+smoothstep(.75,.97,caN(vec2(Q.x*4.+t*3.8,Q.y*26.+5.)))*.8;
   float gust=pow(.5+.5*sin(P.x*2.2+P.y*1.3-t*3.),6.);float c=1.-smoothstep(0.,.05,caV(P*5.));e=uFxB*sn*(.7+.6*gust)+uFxA*gust*.3+uFxA*c*.2;}
  else if(k<2.5){float v=1.-abs(caF(vec2(P.x*3.5+t*.4,P.y*3.5-t*.7))*2.-1.);e=mix(uFxA,vec3(1.),.4)*pow(v,22.)*(1.2+uFlash*3.);}
  else if(k<3.5){float c=1.-smoothstep(0.,.05,caV(P*3.5));e=uFxA*c*(.25+1.1*pow(.5+.5*sin(P.y*3.5-t*2.),4.));}
  else if(k<4.5){e=uFxA*smoothstep(.62,.9,caN(vec2(P.x*1.6-t*1.8+sin(P.y*3.+t)*.3,P.y*11.)))*.9;}
  else if(k<5.5){e=uFxA*pow(.5+.5*cos((P.x*.9+P.y*.6)*3.2-t*2.4),40.)*1.1;}
  else if(k<6.5){e=uFxA*smoothstep(.45,.85,caF(vec2(P.x*2.4+sin(t*.3),P.y*2.-t*.45)))*.8;}
  else if(k<7.5){e=uFxA*pow(.5+.5*cos((P.x-P.y*.5)*4.-t*1.7),24.)*.7+uFxB*caS(P+3.3,22.,t*1.3)*1.4;}
  else if(k<8.5){e=uFxA*pow(.5+.5*sin(P.y*6.-t*1.8),6.)*(.4+.6*zN)*1.1+uFxB*caS(P+7.7,18.,t)*1.2;}
  else if(k>9.5){float y2=P.y+sin(P.x*3.+t*1.2)*.12+sin(P.x*7.-t*.8)*.03;float ph=y2*7.-t*2.2;float crest=pow(.5+.5*sin(ph),14.);
   float cs=1.-smoothstep(0.,.08,caV(P*4.+vec2(t*.15,t*.25)));e=uFxA*(.5+.5*sin(ph))*.14+mix(uFxA,uFxB,.7)*crest*.9+uFxA*cs*.2;}
  else{float c=1.-smoothstep(0.,.07,caV(P*3.));float hb=pow(max(0.,sin(t*3.1)),3.)+pow(max(0.,sin(t*3.1-.5)),6.)*.6;e=uFxA*c*(.3+1.2*hb)+uFxB*smoothstep(.55,.9,caF(vec2(P.x*2.,P.y*2.-t*.6)))*.5;}
  totalEmissiveRadiance+=(fx+e)*uFx;}`;

/* ------------------------------------------------------------------ CapeLoader */
class CapeLoader{
 constructor(base){this.base=base||'models/capes/';this.cache=new Map();this.ready=new Map();this.loader=T.GLTFLoader?new T.GLTFLoader():null;}
 // resolves to the cached template scene (never added to a scene itself; equipped capes are clones)
 load(key){if(this.cache.has(key))return this.cache.get(key);const C=CAPES[key];
  const p=new Promise((res,rej)=>{if(!this.loader||!C)return rej(new Error('no loader'));this.loader.load(this.base+C.file,g=>{const s=g.scene;
   // the files carry no normals; compute smooth ones so the cloth takes light (without them it renders black)
   s.traverse(o=>{if(o.isMesh){if(!o.geometry.attributes.normal)o.geometry.computeVertexNormals();o.geometry.userData.shared=true;if(/cloth/i.test(o.name+' '+(o.parent?o.parent.name:'')))clothEdges(o.geometry);}});s.updateMatrixWorld(true);this.ready.set(key,s);res(s);},undefined,rej);});
  this.cache.set(key,p);p.catch(()=>this.cache.delete(key));return p;}
 // a plain upright copy for inventory icons (null until the model has loaded)
 icon(key){const tpl=this.ready.get(key);if(!tpl)return null;const m=tpl.clone(true);m.traverse(o=>{if(o.isMesh){const c=o.material.clone();c.side=T.DoubleSide;const cl=/cloth/i.test(o.name+' '+(o.parent?o.parent.name:''));c.metalness=cl?.05:.55;c.roughness=cl?.78:.32;if(cl&&CAPES[key].tint)c.color.setHex(CAPES[key].tint);o.material=c;}});
  const g=new T.Group(),pv=new T.Group();g.add(pv);pv.rotation.x=-Math.PI/2;pv.rotation.z=Math.PI;pv.add(m);m.position.z=-H_MODEL/2;pv.scale.setScalar(.42);return g;}
 preload(keys){return Promise.all((keys||ORDER).map(k=>this.load(k).catch(()=>null)));}
 loaded(key){const p=this.cache.get(key);return p&&p.done;}
}

/* ------------------------------------------------------------------ CapeAnimator */
// Cloth deformation in the vertex shader. Every cape mesh (cloth, hem trim, sigils, clasp) shares one model space,
// so they all bend together. Weight w = 0 at the collar (pinned to the back) and 1 at the hem.
// The hem always hangs a little away from the body so legs never poke through, trails back when running,
// lifts in jumps, sways at rest, and the bottom edge ripples.
const CLOTH_VERT=`
 float cw=clamp(1.-transformed.z/uH,0.,1.);float cw2=cw*cw;float cw3=cw2*cw;
 float tt=uT;
 // away from the body (+Y in the model): resting offset + running trail + jump lift
 float away=cw2*(.16+uRun*.62*uLift+uJump*.55)+cw3*sin(tt*1.7+transformed.x*1.3)*.05*uSway;
 // side sway and hem flutter
 transformed.x+=sin(tt*1.15+transformed.z*1.4)*.07*cw2*uSway*(1.+uRun*.6);
 away+=sin(tt*(6.5+uRun*5.)+transformed.x*5.5)*.045*cw3*uFlut*(.45+uRun*1.1+uJump);
 transformed.y+=away;
 // the hem rises a little as it swings back, so the cape keeps its length instead of stretching
 transformed.z+=away*away*.55*cw;
 vCapeW=cw;`;
class CapeAnimator{
 // gives every mesh of one cape instance its own material copy wired to this instance's uniforms
 static install(root,cfg,uniforms){root.traverse(o=>{if(!o.isMesh)return;const src=o.material;const m=src.clone();m.side=T.DoubleSide;
  // the GLBs leave metalness at the glTF default (fully metal), which renders black without an environment map: cloth is fabric, trims are polished
  const cloth=/cloth/i.test(o.name+' '+(o.parent?o.parent.name:''));m.metalness=cloth?.05:.55;m.roughness=cloth?.78:.32;if(cloth&&cfg.tint)m.color.setHex(cfg.tint);
  const nm=(o.name||'')+' '+(o.parent&&o.parent.name||'');m.userData.glow=(cfg.glowNodes||[]).some(k=>nm.toLowerCase().includes(k))||/clasp/i.test(nm);
  const glowCol=new T.Color(cfg.rim),fab=cloth&&o.geometry.attributes.aEdge&&!cfg.plain; // plain capes: cloth motion only, no animated fabric pattern
  m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,uniforms);sh.uniforms.uGlowMesh={value:m.userData.glow?1:0};sh.uniforms.uRimCol={value:glowCol};
   if(fab){sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute float aEdge,aPer;\nvarying float vCaE,vCaPer;\nvarying vec2 vCaP;').replace('#include <begin_vertex>','#include <begin_vertex>\nvCaE=aEdge;vCaPer=aPer;vCaP=vec2(position.x,position.z);');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform float uKind,uFx,uFlash;\nuniform vec3 uFxA,uFxB;\nvarying float vCaE,vCaPer;\nvarying vec2 vCaP;\n'+FABRIC_GLSL).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+FABRIC_FRAG);}
   sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nuniform float uT,uRun,uJump,uSway,uFlut,uLift,uH;\nvarying float vCapeW;\nvarying vec3 vCapeN;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\n'+CLOTH_VERT).replace('#include <defaultnormal_vertex>','#include <defaultnormal_vertex>\nvCapeN=normalize(transformedNormal);');
   sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform float uT,uRim,uPulse,uGlowMesh,uShimmer;\nuniform vec3 uRimCol;\nvarying float vCapeW;\nvarying vec3 vCapeN;')
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
     float rim=pow(1.-abs(dot(normalize(vCapeN),normalize(vViewPosition))),2.5);
     float edge=smoothstep(.82,1.,vCapeW);                                    // hem glow
     totalEmissiveRadiance+=uRimCol*(rim*.55+edge*.6)*uRim;
     totalEmissiveRadiance+=uRimCol*uGlowMesh*(.55+.45*uPulse)*1.4;              // emblem / sigil / clasp glow
     totalEmissiveRadiance+=uRimCol*uShimmer*pow(max(0.,sin(vViewPosition.x*31.+uT*2.3)*sin(vViewPosition.y*27.-uT*1.7)),14.)*.7; // fine gold-thread glints`);};
  m.customProgramCacheKey=()=>fab?'haCapeFab':'haCape';o.material=m;o.castShadow=false;o.frustumCulled=false;});}
 static uniforms(cfg){const c=cfg.cloth||{},F=FABRIC[ORDER.find(k=>CAPES[k]===cfg)]||FABRIC.hero;return{uT:{value:0},uRun:{value:0},uJump:{value:0},uSway:{value:c.sway||1},uFlut:{value:c.flutter||1},uLift:{value:c.lift||1},uH:{value:H_MODEL},
  uRim:{value:cfg.plain?0:.35},uPulse:{value:0},uShimmer:{value:0},
  uKind:{value:F[0]},uFx:{value:1},uFlash:{value:0},uFxA:{value:new T.Color(F[1])},uFxB:{value:new T.Color(F[2])}};}
}

/* ------------------------------------------------------------------ ParticleSystem */
// One fixed-size pool in world space. Shapes are drawn in the fragment shader:
// 0 soft glow · 1 four-point spark · 2 feather/leaf (long oval) · 3 snowflake · 4 ring pulse · 5 smoke puff
const P_VERT=`attribute float size;attribute float alpha;attribute float shape;attribute float rot;attribute vec3 pcol;
 varying float vA;varying float vS;varying float vR;varying vec3 vC;uniform float uScale;
 void main(){vA=alpha;vS=shape;vR=rot;vC=pcol;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=size*uScale/max(.1,-mv.z);gl_Position=projectionMatrix*mv;}`;
const P_FRAG=`varying float vA;varying float vS;varying float vR;varying vec3 vC;
 void main(){vec2 p=gl_PointCoord*2.-1.;float c=cos(vR),s=sin(vR);p=vec2(c*p.x-s*p.y,s*p.x+c*p.y);float r=length(p),a=0.;
  if(vS<.5)a=pow(max(0.,1.-r),1.8);
  else if(vS<1.5)a=max(pow(max(0.,1.-abs(p.x)*7.),2.)*max(0.,1.-abs(p.y)),pow(max(0.,1.-abs(p.y)*7.),2.)*max(0.,1.-abs(p.x)))+pow(max(0.,1.-r),4.);
  else if(vS<2.5){vec2 q=vec2(p.x*2.6,p.y);a=smoothstep(1.,.75,length(q))*(.7+.3*step(abs(p.x),.06));}
  else if(vS<3.5){float an=atan(p.y,p.x);a=smoothstep(.12,0.,abs(sin(an*3.))*r)*step(r,.95)+smoothstep(.25,0.,r);}
  else if(vS<4.5)a=smoothstep(.12,0.,abs(r-.82))*.9;
  else a=pow(max(0.,1.-r),1.2)*.8;
  a*=vA;if(a<.01)discard;gl_FragColor=vec4(vC,a);}`;
class ParticleSystem{
 constructor(max,blending){this.max=max;this.next=0;const g=new T.BufferGeometry();
  this.pos=new Float32Array(max*3);this.col=new Float32Array(max*3);this.size=new Float32Array(max);this.alpha=new Float32Array(max);this.shape=new Float32Array(max);this.rot=new Float32Array(max);
  this.vel=new Float32Array(max*3);this.life=new Float32Array(max);this.age=new Float32Array(max);this.s0=new Float32Array(max);this.grav=new Float32Array(max);this.drag=new Float32Array(max);this.spin=new Float32Array(max);this.a0=new Float32Array(max);
  this.swirl=new Float32Array(max);this.cx=new Float32Array(max);this.cz=new Float32Array(max);this.grow=new Float32Array(max);
  g.setAttribute('position',new T.BufferAttribute(this.pos,3).setUsage(T.DynamicDrawUsage));g.setAttribute('pcol',new T.BufferAttribute(this.col,3).setUsage(T.DynamicDrawUsage));
  for(const [k,a] of [['size',this.size],['alpha',this.alpha],['shape',this.shape],['rot',this.rot]])g.setAttribute(k,new T.BufferAttribute(a,1).setUsage(T.DynamicDrawUsage));
  this.mat=new T.ShaderMaterial({vertexShader:P_VERT,fragmentShader:P_FRAG,uniforms:{uScale:{value:300}},transparent:true,depthWrite:false,blending:blending==='normal'?T.NormalBlending:T.AdditiveBlending});
  this.points=new T.Points(g,this.mat);this.points.frustumCulled=false;this.points.renderOrder=5;this.geo=g;}
 // o: {p:Vector3, v:[x,y,z], life, size, col:Color, alpha, shape, grav, drag, spin, swirl:{r,c:[x,z]}, grow}
 spawn(o){const i=this.next;this.next=(i+1)%this.max;const j=i*3;
  this.pos[j]=o.p.x;this.pos[j+1]=o.p.y;this.pos[j+2]=o.p.z;const v=o.v||[0,0,0];this.vel[j]=v[0];this.vel[j+1]=v[1];this.vel[j+2]=v[2];
  this.col[j]=o.col.r;this.col[j+1]=o.col.g;this.col[j+2]=o.col.b;this.life[i]=o.life||1;this.age[i]=0;this.s0[i]=o.size||.1;this.a0[i]=o.alpha==null?1:o.alpha;
  this.shape[i]=o.shape||0;this.rot[i]=Math.random()*6.28;this.grav[i]=o.grav||0;this.drag[i]=o.drag||0;this.spin[i]=o.spin||0;this.grow[i]=o.grow||0;
  this.swirl[i]=o.swirl?o.swirl.r:0;this.cx[i]=o.swirl?o.swirl.c[0]:0;this.cz[i]=o.swirl?o.swirl.c[1]:0;}
 update(dt){const n=this.max;for(let i=0;i<n;i++){if(this.age[i]>=this.life[i]){this.alpha[i]=0;continue;}const j=i*3;this.age[i]+=dt;const k=this.age[i]/this.life[i];
   if(this.swirl[i]){const dx=this.pos[j]-this.cx[i],dz=this.pos[j+2]-this.cz[i],w=this.swirl[i]*dt;const c=Math.cos(w),s=Math.sin(w);this.pos[j]=this.cx[i]+dx*c-dz*s;this.pos[j+2]=this.cz[i]+dx*s+dz*c;}
   const d=Math.max(0,1-this.drag[i]*dt);this.vel[j]*=d;this.vel[j+1]=this.vel[j+1]*d-this.grav[i]*dt;this.vel[j+2]*=d;
   this.pos[j]+=this.vel[j]*dt;this.pos[j+1]+=this.vel[j+1]*dt;this.pos[j+2]+=this.vel[j+2]*dt;this.rot[i]+=this.spin[i]*dt;
   this.alpha[i]=this.a0[i]*Math.min(1,k*6)*(1-k);this.size[i]=this.s0[i]*(1+this.grow[i]*k);}
  const a=this.geo.attributes;a.position.needsUpdate=a.pcol.needsUpdate=a.size.needsUpdate=a.alpha.needsUpdate=a.rot.needsUpdate=a.shape.needsUpdate=true;}
 clear(){this.age.fill(1e9);this.alpha.fill(0);}
 dispose(){this.geo.dispose();this.mat.dispose();}
}

/* ------------------------------------------------------------------ CapeEffects */
const C=x=>new T.Color(x),rnd=(a,b)=>a+Math.random()*(b-a),pick=a=>a[(Math.random()*a.length)|0];
// Pooled line segments for lightning arcs and wind ribbons (positions rewritten in place, never re-created)
class LinePool{constructor(segs,col,op){this.segs=segs;this.arr=new Float32Array(segs*6);const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(this.arr,3).setUsage(T.DynamicDrawUsage));
  this.mat=new T.LineBasicMaterial({color:col,transparent:true,opacity:op==null?1:op,blending:T.AdditiveBlending,depthWrite:false});this.lines=new T.LineSegments(g,this.mat);this.lines.frustumCulled=false;this.lines.renderOrder=6;this.geo=g;this.n=0;}
 begin(){this.n=0;}seg(a,b){if(this.n>=this.segs)return;const j=this.n*6;this.arr[j]=a.x;this.arr[j+1]=a.y;this.arr[j+2]=a.z;this.arr[j+3]=b.x;this.arr[j+4]=b.y;this.arr[j+5]=b.z;this.n++;}
 end(){this.arr.fill(0,this.n*6);this.geo.attributes.position.needsUpdate=true;this.geo.setDrawRange(0,this.n*2);}
 dispose(){this.geo.dispose();this.mat.dispose();}}

class CapeEffects{
 // world: the group effects live in (the game scene); cape: the cape instance (its matrixWorld places emitters)
 constructor(key,cape,world,q){this.key=key;this.cape=cape;this.world=world;this.q=q||QUALITY.high;this.t=0;this.acc={};this.parts=[];this.objs=[];
  const N=v=>Math.max(8,Math.round(v*this.q.n));
  this.add=(ps)=>{this.parts.push(ps);world.add(ps.points);return ps;};this.addObj=o=>{this.objs.push(o);world.add(o.lines||o);return o;};
  // emission points: a spread of the cloth's own vertices, in model space (re-placed by the cape's world matrix each spawn)
  this.pts=[];this.hem=[];cape.model.traverse(o=>{if(!o.isMesh||!/cloth/i.test(o.name+(o.parent?o.parent.name:'')))return;const P=o.geometry.attributes.position;for(let i=0;i<P.count;i+=3){const v=new T.Vector3().fromBufferAttribute(P,i);this.pts.push(v);if(v.z<.45)this.hem.push(v);}});
  if(!this.pts.length)this.pts.push(new T.Vector3(0,.2,1));if(!this.hem.length)this.hem=this.pts;
  this.glow=this.add(new ParticleSystem(N(160),'add'));
  if(key==='shadow'||key==='demon'||key==='frost'||key==='seas'||key==='earth')this.mist=this.add(new ParticleSystem(N(70),'normal'));
  if(key==='storm')this.arcs=this.addObj(new LinePool(3*10,0xc890ff));
  if(key==='wind')this.ribbons=this.addObj(new LinePool(3*24,0x9ff4ff,.55));
  if(key==='earth'){const g=new T.IcosahedronGeometry(1,0),m=new T.MeshStandardMaterial({color:0x7a6248,roughness:.9,flatShading:true});this.rocks=new T.InstancedMesh(g,m,6);this.rocks.frustumCulled=false;this.addObj(this.rocks);this.rockD=[...Array(6)].map((_,i)=>({a:i/6*6.28,r:rnd(.55,.75),h:rnd(.25,1.15),s:rnd(.035,.07),sp:rnd(.6,1.1)}));this._m=new T.Matrix4();this._q=new T.Quaternion();}
  if(key==='angel'){this.rays=[];const g=new T.ConeGeometry(.07,1.1,10,1,true);g.translate(0,-.55,0);for(let i=0;i<4;i++){const m=new T.Mesh(g,new T.MeshBasicMaterial({color:0xfff3c8,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));m.frustumCulled=false;m.userData.ph=i*1.7;this.rays.push(m);this.addObj(m);}this.rayGeo=g;}
  this._v=new T.Vector3();this._w=new T.Vector3();}
 // a world-space point on the cape (model space -> world), optionally only from the hem
 at(hem){const v=pick(hem?this.hem:this.pts);return this._v.copy(v).applyMatrix4(this.cape.model.matrixWorld).clone();}
 centre(){return new T.Vector3(0,.25,1.05).applyMatrix4(this.cape.model.matrixWorld);}
 // fires `fn` about `rate` times per second (scaled by quality), smoothly at any frame rate
 every(id,rate,fn){this.acc[id]=(this.acc[id]||0)+rate*this.q.rate*this.dt;while(this.acc[id]>=1){this.acc[id]-=1;fn();}}
 update(dt,st){this.dt=dt;this.t+=dt;const run=st.run||0,U=this.cape.uniforms,k=this.key,g=this.glow,t=this.t,up=[0,1,0];
  U.uPulse.value=.5+.5*Math.sin(t*2.2);
  switch(k){
   case'flame':{U.uRim.value=.45+run*.35+Math.sin(t*13)*.05+Math.sin(t*7.3)*.05;
    this.every('fire',26+run*40,()=>g.spawn({p:this.at(Math.random()<.6),v:[rnd(-.15,.15),rnd(.6,1.3)+run*.5,rnd(-.15,.15)],life:rnd(.45,.9),size:rnd(.12,.22)*(1+run*.4),col:C(pick([0xff3a10,0xff7a1a,0xffb03a])),alpha:.85,shape:0,drag:.6,grow:-.6}));
    this.every('ember',8+run*14,()=>g.spawn({p:this.at(),v:[rnd(-.4,.4),rnd(.8,1.6),rnd(-.4,.4)],life:rnd(.9,1.6),size:rnd(.03,.06),col:C(0xffd070),alpha:1,shape:1,drag:.3,spin:rnd(-4,4)}));
    this.every('heat',4,()=>g.spawn({p:this.at(true),v:[0,rnd(.4,.7),0],life:1.2,size:.5,col:C(0x4a1800),alpha:.35,shape:5,grow:1.2})); // heat shimmer haze
    break;}
   case'frost':{U.uRim.value=.4+.08*Math.sin(t*1.5);const ce=this.centre(),wx=.35+.25*Math.sin(t*.4);
    // snow falling all around the player, drifting with the wind
    this.every('fall',34,()=>{const a=Math.random()*6.28,r=Math.sqrt(Math.random())*2.4;g.spawn({p:ce.clone().add(new T.Vector3(Math.cos(a)*r-wx,rnd(1.3,2.1),Math.sin(a)*r)),v:[wx+rnd(-.1,.1),rnd(-.75,-.5),rnd(-.12,.12)],life:rnd(2.8,3.6),size:rnd(.07,.12),col:C(pick([0xffffff,0xeaf8ff,0xdff2ff])),alpha:.95,shape:3,spin:rnd(-1.5,1.5)});});
    // blizzard gusts whipping past the cape
    this.every('gust',14+run*14,()=>{const p=this.at();g.spawn({p:p.add(new T.Vector3(rnd(-.3,-.1),rnd(-.1,.2),rnd(-.15,.15))),v:[rnd(1.4,2.4),rnd(-.25,.05),rnd(-.3,.3)],life:rnd(.35,.6),size:rnd(.08,.13),col:C(0xf2fbff),alpha:.7,shape:2,drag:.4});});
    this.every('snow',8+run*8,()=>g.spawn({p:this.at().add(new T.Vector3(rnd(-.2,.2),rnd(0,.3),rnd(-.2,.2))),v:[rnd(-.15,.15)+wx*.5,rnd(-.35,-.15),rnd(-.15,.15)],life:rnd(1.4,2.2),size:rnd(.06,.1),col:C(0xeaf8ff),alpha:.95,shape:3,spin:rnd(-1,1),drag:.2}));
    this.every('mist',6,()=>this.mist.spawn({p:this.at(true),v:[rnd(.05,.25),rnd(-.05,.05),rnd(-.1,.1)],life:rnd(1.6,2.4),size:rnd(.6,.9),col:C(0xc8eaff),alpha:.18,shape:5,grow:.9}));
    if(Math.random()<dt*.18*this.q.rate){const c=this.at(true);for(let i=0;i<Math.round(14*this.q.n);i++){const a=Math.random()*6.28;g.spawn({p:c.clone(),v:[Math.cos(a)*rnd(.8,1.6),rnd(.2,1),Math.sin(a)*rnd(.8,1.6)],life:rnd(.35,.6),size:rnd(.05,.09),col:C(0xdff6ff),alpha:1,shape:1,drag:2.5});}g.spawn({p:c,life:.5,size:.6,col:C(0x9ae6ff),alpha:.7,shape:4,grow:1.5});} // frost burst
    break;}
   case'seas':{U.uRim.value=.35+.1*Math.sin(t*1.3);const ce=this.centre();
    // droplets shaken from the cloth, falling
    this.every('drop',10+run*16,()=>g.spawn({p:this.at(Math.random()<.5),v:[rnd(-.3,.3),rnd(0,.5),rnd(-.3,.3)],life:rnd(.6,1),size:rnd(.04,.07),col:C(pick([0x9ff6ff,0x5ad8ff,0xe0ffff])),alpha:.9,shape:0,grav:3.2}));
    // bubbles drifting up
    this.every('bubble',6,()=>g.spawn({p:this.at().add(new T.Vector3(rnd(-.15,.15),0,rnd(-.15,.15))),v:[rnd(-.05,.05),rnd(.25,.5),rnd(-.05,.05)],life:rnd(1.2,2),size:rnd(.07,.12),col:C(0xbff8ff),alpha:.8,shape:4,spin:rnd(-1,1)}));
    // foam glints and sea mist
    this.every('foam',8,()=>g.spawn({p:this.at(true),v:[0,rnd(0,.08),0],life:rnd(.3,.6),size:rnd(.04,.07),col:C(0xffffff),alpha:1,shape:1}));
    this.every('mist',5,()=>this.mist.spawn({p:this.at(true),v:[rnd(-.1,.1),rnd(0,.06),rnd(-.1,.1)],life:rnd(1.6,2.4),size:rnd(.55,.85),col:C(0x7ad8e0),alpha:.15,shape:5,grow:.9}));
    // a splash ring at your feet now and then (more often while running)
    if(Math.random()<dt*(.35+run*.9)*this.q.rate){const c=ce.clone();c.y-=.95;g.spawn({p:c,life:.8,size:1,col:C(0x5ae0e8),alpha:.6,shape:4,grow:1.6});
     for(let i=0;i<Math.round(10*this.q.n);i++){const a=Math.random()*6.28;g.spawn({p:c.clone(),v:[Math.cos(a)*rnd(.4,.9),rnd(.8,1.5),Math.sin(a)*rnd(.4,.9)],life:rnd(.5,.8),size:rnd(.04,.07),col:C(0xbff8ff),alpha:.95,shape:0,grav:4});}}
    break;}
   case'storm':{const act=.5+run;const flash=Math.random()<dt*(1.2+run*2.5)*this.q.rate;this.flash=Math.max((this.flash||0)-dt*6,flash?1:0);U.uRim.value=.35+this.flash*1.4;U.uFlash.value=this.flash;
    this.every('zap',12+run*18,()=>g.spawn({p:this.at(),v:[rnd(-.6,.6),rnd(-.3,.6),rnd(-.6,.6)],life:rnd(.15,.35),size:rnd(.04,.08),col:C(pick([0xe0c0ff,0xb070ff,0xffffff])),alpha:1,shape:1,drag:3}));
    this.every('aura',6,()=>g.spawn({p:this.at(),v:[0,.05,0],life:1.2,size:rnd(.35,.5),col:C(0x5a2a9a),alpha:.22,shape:0,grow:.4}));
    this.arcT=(this.arcT||0)-dt;if(this.arcT<=0){this.arcT=rnd(.05,.12);const L=this.arcs;L.begin();const n=Math.min(this.q.arcs,Math.round(rnd(0,this.q.arcs*act+.4)));
     for(let a=0;a<n;a++){let p0=this.at(),p1=this.at();if(p0.distanceTo(p1)>.9)p1.lerp(p0,.5);const segs=8;let prev=p0;for(let s=1;s<=segs;s++){const q=p0.clone().lerp(p1,s/segs);if(s<segs)q.add(new T.Vector3(rnd(-.08,.08),rnd(-.08,.08),rnd(-.08,.08)));L.seg(prev,q);prev=q;}}L.end();L.mat.opacity=.95;}
    else this.arcs.mat.opacity=Math.max(0,this.arcs.mat.opacity-dt*8);break;}
   case'earth':{U.uRim.value=.25+.1*Math.sin(t*1.1);const ce=this.centre(),R=this.rocks;
    this.rockD.forEach((d,i)=>{d.a+=dt*d.sp*(1+run*.6);this._w.set(Math.cos(d.a)*d.r,d.h+Math.sin(t*1.3+i)*.05,Math.sin(d.a)*d.r*.6).add(ce);this._w.y=ce.y+(d.h-.7)*.75;
     this._q.setFromEuler(new T.Euler(t*d.sp,t*d.sp*.7,0));this._m.compose(this._w,this._q,new T.Vector3(d.s,d.s*.8,d.s));R.setMatrixAt(i,this._m);});R.instanceMatrix.needsUpdate=true;
    this.every('dust',8+run*20,()=>this.mist.spawn({p:this.at(true).setY(this.at(true).y-.05),v:[rnd(-.2,.2),rnd(.05,.25),rnd(-.2,.2)],life:rnd(1,1.8),size:rnd(.2,.35),col:C(0x8a7258),alpha:.35,shape:5,grow:1,drag:.8}));
    this.every('mote',6,()=>g.spawn({p:this.at(),v:[0,rnd(.1,.3),0],life:1.4,size:rnd(.04,.07),col:C(0xffd27a),alpha:.8,shape:0}));
    if(Math.random()<dt*.35*this.q.rate){const c=ce.clone();c.y-=.95;g.spawn({p:c,life:.9,size:1.1,col:C(0xc89a4a),alpha:.6,shape:4,grow:1.6});} // ground pulse
    break;}
   case'wind':{U.uRim.value=.25;const ce=this.centre(),sp=1+run*1.4,L=this.ribbons;L.begin();
    for(let r=0;r<3;r++){let prev=null;for(let s=0;s<=24;s++){const a=t*2.4*sp+r*2.09+s*.26,h=-.75+s/24*1.4,rad=.3+.07*Math.sin(t+s*.3+r);const q=new T.Vector3(Math.cos(a)*rad,h,Math.sin(a)*rad*.7).add(ce);if(prev)L.seg(prev,q);prev=q;}}L.end();
    this.every('leaf',5+run*8,()=>{const a=Math.random()*6.28;g.spawn({p:ce.clone().add(new T.Vector3(Math.cos(a)*.34,rnd(-.7,.5),Math.sin(a)*.28)),v:[0,rnd(.05,.3),0],life:rnd(1.4,2.2),size:rnd(.09,.13),col:C(pick([0x7ad860,0xa8e070,0x5cc4a0])),alpha:.95,shape:2,spin:rnd(-3,3),swirl:{r:2.2*sp,c:[ce.x,ce.z]}});});
    this.every('trail',10+run*16,()=>g.spawn({p:this.at(),v:[rnd(-.3,.3),rnd(-.1,.2),rnd(-.3,.3)],life:rnd(.5,.9),size:rnd(.12,.2),col:C(0x9ff4ff),alpha:.3,shape:0,swirl:{r:2.6*sp,c:[ce.x,ce.z]}}));
    break;}
   case'hero':{U.uRim.value=.12;U.uPulse.value=.6+.4*Math.sin(t*1.6);this.every('glint',1.2,()=>g.spawn({p:this.at(),life:.6,size:.08,col:C(0xffe6a0),alpha:.9,shape:1}));break;}
   case'shadow':{U.uRim.value=.3+.08*Math.sin(t*.9);
    this.every('mist',8+run*6,()=>this.mist.spawn({p:this.at(Math.random()<.6),v:[rnd(-.1,.1),rnd(-.08,.05),rnd(-.1,.1)],life:rnd(1.4,2.2),size:rnd(.4,.65),col:C(0x14081e),alpha:.45,shape:5,grow:.9}));
    this.every('mote',9,()=>g.spawn({p:this.at(),v:[0,rnd(.05,.2),0],life:rnd(.8,1.3),size:rnd(.05,.08),col:C(0x8a4cff),alpha:.8,shape:0}));
    this.every('wisp',1.4,()=>{const p=this.at(true);for(let i=0;i<6;i++)this.mist.spawn({p:p.clone().add(new T.Vector3(0,i*.06,0)),v:[rnd(-.25,.25),.45,rnd(-.25,.25)],life:.9+i*.08,size:.22-i*.02,col:C(0x2a0f40),alpha:.6,shape:5,drag:.5});});break;}
   case'royal':{U.uRim.value=.2;U.uShimmer.value=1;
    this.every('sparkle',14+run*8,()=>g.spawn({p:this.at(),v:[rnd(-.05,.05),rnd(.05,.2),rnd(-.05,.05)],life:rnd(.4,.8),size:rnd(.05,.09),col:C(pick([0xffe08a,0xfff2c8,0xffc840])),alpha:1,shape:1,spin:rnd(-2,2)}));
    this.every('aura',5,()=>g.spawn({p:this.at(),life:1.4,size:rnd(.35,.5),col:C(0x6a5010),alpha:.25,shape:0}));break;}
   case'angel':{U.uRim.value=.45+.1*Math.sin(t*1.2);
    this.every('feather',4+run*4,()=>g.spawn({p:this.at().add(new T.Vector3(rnd(-.1,.1),0,rnd(-.1,.1))),v:[rnd(-.2,.2),rnd(-.25,-.08),rnd(-.2,.2)],life:rnd(1.8,2.8),size:rnd(.12,.17),col:C(0xfffaf0),alpha:.95,shape:2,spin:rnd(-1.5,1.5),drag:.4}));
    this.every('glow',8,()=>g.spawn({p:this.at(),life:1.2,size:rnd(.25,.4),col:C(0x6a5a30),alpha:.35,shape:0}));
    if(Math.random()<dt*.12*this.q.rate){const c=this.at();for(let i=0;i<Math.round(10*this.q.n);i++){const a=Math.random()*6.28;g.spawn({p:c.clone(),v:[Math.cos(a)*rnd(.4,.9),rnd(.1,.6),Math.sin(a)*rnd(.4,.9)],life:rnd(1.2,1.8),size:.15,col:C(0xffffff),alpha:1,shape:2,spin:rnd(-3,3),drag:1.2,grav:.25});}} // feather burst
    const ce=this.centre();this.rays.forEach((r,i)=>{r.position.copy(ce).add(new T.Vector3(Math.cos(t*.3+i*1.57)*.35,.95,Math.sin(t*.3+i*1.57)*.25));r.rotation.z=Math.cos(t*.3+i)*.2;r.material.opacity=.03+.06*Math.max(0,Math.sin(t*.8+r.userData.ph));});break;}
   case'demon':{U.uRim.value=.4+.2*Math.max(0,Math.sin(t*3.1));U.uPulse.value=.5+.5*Math.sin(t*3.1);
    this.every('aura',8+run*6,()=>this.mist.spawn({p:this.at(),v:[0,rnd(.05,.2),0],life:rnd(1,1.6),size:rnd(.35,.5),col:C(0x120406),alpha:.4,shape:5,grow:.6}));
    this.every('wisp',10+run*8,()=>g.spawn({p:this.at(),v:[rnd(-.15,.15),rnd(.3,.7),rnd(-.15,.15)],life:rnd(.6,1.1),size:rnd(.08,.14),col:C(pick([0xff2020,0xb00810,0xff5030])),alpha:.85,shape:0,drag:.6,grow:-.4}));
    if(Math.random()<dt*.3*this.q.rate){const c=this.centre();g.spawn({p:c,life:.7,size:1.3,col:C(0xff1a1a),alpha:.55,shape:4,grow:1.2});U.uRim.value=1.2;}break;}}
  for(const p of this.parts)p.update(dt);}
 setQuality(q){this.q=q;}
 dispose(){for(const p of this.parts){this.world.remove(p.points);p.dispose();}for(const o of this.objs){const ob=o.lines||o;this.world.remove(ob);if(o.dispose)o.dispose();else{if(ob.geometry)ob.geometry.dispose();if(ob.material)ob.material.dispose();}}
  if(this.rays)for(const r of this.rays){this.world.remove(r);r.material.dispose();}if(this.rayGeo)this.rayGeo.dispose();this.parts=[];this.objs=[];}
}

/* ------------------------------------------------------------------ CapeAttachment */
// Per character model: where the cape's collar sits relative to the back mount, and how big the cape is.
// x: width scale, y: length scale (model Z), z: depth scale; pos: collar position in mount space; tilt: lean back (radians)
const ATTACH={vanguard:{pos:[0,.53,-.16],scale:[.4,.565,.42],tilt:.06},default:{pos:[0,.42,-.16],scale:[.27,.48,.36],tilt:.06}};
class CapeAttachment{
 static mount(mount,model,charKey,sizeMul){const A=ATTACH[charKey]||ATTACH.default,s=sizeMul||1,holder=new T.Group();holder.name='capeHolder';
  holder.position.set(A.pos[0]*s,A.pos[1]*s,A.pos[2]*s);holder.rotation.x=A.tilt; // tilt the hem slightly away from the legs
  const pivot=new T.Group();holder.add(pivot);pivot.rotation.x=-Math.PI/2; // model Z-up -> Y-up; the decorated face (+Y) ends up facing away from the back
  pivot.scale.set(A.scale[0]*s,A.scale[2]*s,A.scale[1]*s);pivot.add(model);model.position.set(0,0,-H_MODEL); // collar at the holder origin
  mount.add(holder);return holder;}
}

/* ------------------------------------------------------------------ CapeManager */
class CapeManager{
 constructor(opts){opts=opts||{};this.loader=new CapeLoader(opts.base);this.quality=QUALITY[opts.quality||'medium'];this.inst=new Set();}
 setQuality(name){this.quality=QUALITY[name]||QUALITY.medium;for(const c of this.inst)if(c.fx)c.fx.setQuality(this.quality);}
 // Equip: returns a handle at once; the model appears when its GLB has loaded (cached after the first time).
 // mount: Object3D on the character's back · world: scene that holds the particle effects · charKey: ATTACH entry
 equip(key,mount,world,charKey,o){o=o||{};const cfg=CAPES[key];if(!cfg)return null;const h={key,cfg,mount,world,uniforms:CapeAnimator.uniforms(cfg),run:0,jump:0,alive:true,fxOn:o.effects!==false};
  this.inst.add(h);this.loader.load(key).then(tpl=>{if(!h.alive)return;const model=tpl.clone(true);h.model=model;CapeAnimator.install(model,cfg,h.uniforms);
   h.holder=CapeAttachment.mount(mount,model,charKey,o.size);if(h.fxOn&&world)h.fx=new CapeEffects(key,h,world,this.quality);if(o.onReady)o.onReady(h);}).catch(e=>{console.warn('cape load failed',key,e);});return h;}
 unequip(h){if(!h||!h.alive)return;h.alive=false;this.inst.delete(h);if(h.fx)h.fx.dispose();if(h.holder&&h.holder.parent)h.holder.parent.remove(h.holder);
  if(h.model)h.model.traverse(o=>{if(o.isMesh&&o.material)o.material.dispose();});} // geometry stays: it is shared with the cached template
 switchTo(h,key,o){const m=h&&h.mount,w=h&&h.world,ck=h&&h.charKey;this.unequip(h);return m?this.equip(key,m,w,ck,o):null;}
 // st: {moving, speed 0..1, airborne}
 update(h,dt,st){if(!h||!h.alive||!h.model)return;st=st||{};const U=h.uniforms,k=1-Math.exp(-4*dt);
  h.run+=((st.moving?Math.min(1,st.speed==null?1:st.speed):0)-h.run)*k;h.jump+=((st.airborne?1:0)-h.jump)*(1-Math.exp(-6*dt));
  U.uT.value+=dt;U.uRun.value=h.run;U.uJump.value=h.jump;h.model.updateMatrixWorld(true);if(h.fx)h.fx.update(dt,{run:h.run,jump:h.jump});}
 preload(){return this.loader.preload();}
}
window.CAPES={CAPES,ORDER,QUALITY,CapeLoader,CapeAnimator,ParticleSystem,CapeEffects,CapeAttachment,CapeManager,ATTACH,LinePool};
})();
