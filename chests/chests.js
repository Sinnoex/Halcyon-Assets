/* HalcyonChestFactory: builds the nine rarity chests from three baked chest models (wood, metal, legendary).
   Uses the global THREE (r128). Exposes window.HalcyonChestFactory and window.CHEST_TIERS.
   Each base model carries a small mask texture in its emissive slot: R = trim (straps, corner caps, ornament),
   G = gem (front clasp). Everything else is the chest body. The tier recolours those three groups. */
(function(){
// The game scene has no reflections, so full metalness renders almost black. Surfaces use this share of each tier's metalness.
const METAL_SCALE = 0.35;
const FLOAT_HEIGHT = 0.13; // low hover just above the ground ring
// Mask tuning. The trim and gem masks are soft (blurred) 0..1 values baked into each model. These remap them linearly:
// raise a LO value to cut bleed onto the body, lower a HI value to make the trim/gem fully solid sooner. Nudge by about 0.05.
// Defaults (0 and 1) leave the baked masks unchanged.
const TRIM_MASK_LO = 0.0, TRIM_MASK_HI = 1.0;
const GEM_MASK_LO  = 0.0, GEM_MASK_HI  = 1.0;
// Brightness of the recoloured trim relative to the original texture (higher = brighter straps and ornament).
const TRIM_LUM_GAIN = 1.35;
const F1 = (v) => Number(v).toFixed(4);
const CHEST_TIERS = {
  0: { name: 'Common',       base: 'wood',      bodyTint: 0xffffff, trimColor: 0x3b3f46, gemColor: 0x2c3036, ringColor: 0xcbd5e1, beamHeight: 0.0,  beamOpacity: 0.0,  emissiveIntensity: 0.0, roughness: 0.78, metalness: 0.1 },
  1: { name: 'Uncommon',     base: 'wood',      bodyTint: 0xf0ead6, trimColor: 0x22c55e, gemColor: 0x4ade80, ringColor: 0x4ade80, beamHeight: 0.65, beamOpacity: 0.24, emissiveIntensity: 1.35, roughness: 0.65, metalness: 0.35 },
  2: { name: 'Rare',         base: 'metal',     bodyTint: 0x2a3342, trimColor: 0x3b82f6, gemColor: 0x60a5fa, ringColor: 0x60a5fa, beamHeight: 0.95, beamOpacity: 0.32, emissiveIntensity: 1.45, roughness: 0.42, metalness: 0.65 },
  3: { name: 'Super Rare',   base: 'metal',     bodyTint: 0x2a2238, trimColor: 0x9333ea, gemColor: 0xc084fc, ringColor: 0xc084fc, beamHeight: 1.15, beamOpacity: 0.38, emissiveIntensity: 1.55, roughness: 0.38, metalness: 0.72, lidSeam: true },
  4: { name: 'Legendary T1', base: 'legendary', bodyTint: 0x2c213b, trimColor: 0xeab308, gemColor: 0xfde047, ringColor: 0xfde047, beamHeight: 1.35, beamOpacity: 0.42, emissiveIntensity: 1.60, roughness: 0.32, metalness: 0.8,  topHalo: true },
  5: { name: 'Legendary T2', base: 'legendary', bodyTint: 0x33212b, trimColor: 0xf97316, gemColor: 0xfb923c, ringColor: 0xfb923c, beamHeight: 1.45, beamOpacity: 0.45, emissiveIntensity: 1.65, roughness: 0.3,  metalness: 0.82, topHalo: true, ridgeSpikes: true },
  6: { name: 'Legendary T3', base: 'legendary', bodyTint: 0x361f24, trimColor: 0xea580c, gemColor: 0xfb923c, ringColor: 0xfb923c, beamHeight: 1.55, beamOpacity: 0.48, emissiveIntensity: 1.70, roughness: 0.28, metalness: 0.85, topHalo: true, ridgeSpikes: true, runeBand: true },
  7: { name: 'Legendary T4', base: 'legendary', bodyTint: 0x381920, trimColor: 0xdc2626, gemColor: 0xf87171, ringColor: 0xf87171, beamHeight: 1.7,  beamOpacity: 0.52, emissiveIntensity: 1.80, roughness: 0.25, metalness: 0.88, topHalo: true, ridgeSpikes: true, runeBand: true, aura: true },
  8: { name: 'Ethereal',     base: 'legendary', bodyTint: 0x090a0f, trimColor: 0xffffff, gemColor: 0xffffff, ringColor: 0xffffff, beamHeight: 1.9,  beamOpacity: 0.55, emissiveIntensity: 1.85, roughness: 0.14, metalness: 0.94, topHalo: true, ridgeSpikes: true, runeBand: true, aura: true, etherealShards: true, rainbow: true }
};

class HalcyonChestFactory {
  /** @param {{ wood: THREE.Object3D, metal: THREE.Object3D, legendary: THREE.Object3D }} gltfScenes */
  constructor(gltfScenes) {
    this.bases = gltfScenes;
    this.timeUniform = { value: 0 };
    this.runeTexture = this._createRuneTexture();
    this.glowSpriteTexture = this._createGlowSpriteTexture();
    this.beamAlphaTexture = this._createBeamGradientTexture();
    // the mask lives in the emissive slot; it must be read as raw data, not colour
    for (const k in this.bases) this.bases[k].traverse((o) => { if (o.isMesh && o.material && o.material.emissiveMap) o.material.emissiveMap.encoding = THREE.LinearEncoding; });
  }

  /**
   * Ground-anchored Group (Y = 0) with the chest at Y = FLOAT_HEIGHT over the glowing ground ring, 6 tick marks and light beam.
   * @param {number} tier 0 to 8
   * @param {'standard'|'weapon'|'shield'} variant
   */
  createChest(tier = 0, variant = 'standard') {
    const cfg = CHEST_TIERS[tier] || CHEST_TIERS[0];
    const source = this.bases[cfg.base];
    if (!source) throw new Error('Missing base GLTF for "' + cfg.base + '"');

    const root = new THREE.Group();
    const chestAnchor = new THREE.Group();
    chestAnchor.position.y = FLOAT_HEIGHT;
    root.add(chestAnchor);

    const model = source.clone(true);

    // 1. Normalize base dimensions to 0.47w x 0.35h x 0.37d
    const rawSize = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    let sx = 0.58 / rawSize.x, sy = 0.43 / rawSize.y, sz = 0.45 / rawSize.z;
    let widthMult = 1.0, heightMult = 1.0;
    if (variant === 'weapon') { widthMult = 1.35; heightMult = 0.80; sx *= widthMult; sy *= heightMult; }
    else if (variant === 'shield') { widthMult = 0.90; sx *= widthMult; }
    model.scale.set(sx, sy, sz);

    // Center on X/Z and place the bottom at local Y = 0
    const scaledBox = new THREE.Box3().setFromObject(model);
    const center = scaledBox.getCenter(new THREE.Vector3());
    model.position.set(-center.x, -scaledBox.min.y, -center.z);

    // 2. Materials
    const trimMat = this._createTrimMaterial(cfg);
    const emissiveMat = this._createEmissiveMaterial(cfg);
    const ringMat = this._createRingMaterial(cfg);
    model.traverse((child) => {
      if (child.isMesh && child.material) {
        child.material = this._createRecoloredBaseMaterial(child.material, cfg);
        child.castShadow = true; child.receiveShadow = true;
      }
    });
    chestAnchor.add(model);

    // final chest bounds for procedural add-ons
    const finalBox = new THREE.Box3().setFromObject(model);
    const width = finalBox.max.x - finalBox.min.x;
    const height = finalBox.max.y - finalBox.min.y;
    const depth = finalBox.max.z - finalBox.min.z;
    // the lid line and the top of the straight walls sit lower than the horns / claws on the legendary model
    const bodyTop = cfg.base === 'legendary' ? height * 0.80 : height;

    const animRefs = { chestAnchor, baseFloatY: FLOAT_HEIGHT, topGem: null, runeGroup: null, auraMesh: null, beamMesh: null, groundRingGroup: null, ringMat, shards: [] };

    // 3. Ground ring with 6 tick marks and the vertical light beam
    const groundRingGroup = this._createGroundRing(widthMult, ringMat);
    root.add(groundRingGroup);
    animRefs.groundRingGroup = groundRingGroup;
    if (cfg.beamHeight > 0 && cfg.beamOpacity > 0) {
      const beamMesh = this._createLightBeam(widthMult, cfg);
      root.add(beamMesh);
      animRefs.beamMesh = beamMesh;
    }

    // 4. Procedural add-ons (attached to the floating chest)
    if (cfg.lidSeam) {
      // a thin glowing line around the chest where the lid meets the body
      // the model's bounds include the side ring handles and the front clasp, so the walls sit a little inside them
      const seamY = height * 0.55, t = 0.007, ex = 0.006, sw = width * 0.74, sd = depth * 0.82;
      const seam = new THREE.Group();
      const bars = [[sw + ex, t, t, 0, 0, sd / 2], [sw + ex, t, t, 0, 0, -sd / 2], [t, t, sd + ex, sw / 2, 0, 0], [t, t, sd + ex, -sw / 2, 0, 0]];
      for (const b of bars) { const m = new THREE.Mesh(new THREE.BoxGeometry(b[0], b[1], b[2]), emissiveMat); m.position.set(b[3], b[4], b[5]); seam.add(m); }
      seam.position.set(0, seamY, 0);
      chestAnchor.add(seam);
    }

    // Front and back gem glow halos (tiers 1-8)
    if (cfg.emissiveIntensity > 0) {
      const spriteMat = new THREE.SpriteMaterial({
        map: this.glowSpriteTexture, color: cfg.rainbow ? 0xffffff : cfg.gemColor, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const frontGlow = new THREE.Sprite(spriteMat);
      frontGlow.position.set(0, height * 0.54, depth * 0.52);
      frontGlow.scale.set(0.24, 0.24, 1);
      chestAnchor.add(frontGlow);
      animRefs.frontGemGlow = frontGlow;
      if (tier >= 2) {
        const backGlow = new THREE.Sprite(spriteMat);
        backGlow.position.set(0, height * 0.54, -depth * 0.52);
        backGlow.scale.set(0.24, 0.24, 1);
        chestAnchor.add(backGlow);
      }
    }

    if (cfg.topHalo) {
      const haloGroup = new THREE.Group();
      haloGroup.position.set(0, bodyTop + 0.075, 0);
      const ringGeo = new THREE.TorusGeometry(0.068, 0.009, 10, 28);
      ringGeo.rotateX(Math.PI * 0.42);
      haloGroup.add(new THREE.Mesh(ringGeo, emissiveMat));
      const gemGeo = new THREE.OctahedronGeometry(0.036, 0);
      gemGeo.scale(0.85, 1.35, 0.65);
      const gemMesh = new THREE.Mesh(gemGeo, emissiveMat);
      haloGroup.add(gemMesh);
      const topSpriteMat = new THREE.SpriteMaterial({
        map: this.glowSpriteTexture, color: cfg.rainbow ? 0xffffff : cfg.gemColor, transparent: true, opacity: 0.82,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const topGemGlow = new THREE.Sprite(topSpriteMat);
      topGemGlow.scale.set(0.22, 0.22, 1);
      gemMesh.add(topGemGlow);
      animRefs.topGemGlow = topGemGlow;
      chestAnchor.add(haloGroup);
      animRefs.topGem = gemMesh;
    }

    if (cfg.ridgeSpikes) {
      const spikeGeo = new THREE.ConeGeometry(0.018, 0.065, 4);
      const count = 5;
      for (let i = 0; i < count; i++) {
        const t = (i / (count - 1)) - 0.5;
        const xPos = t * (width * 0.72);
        [-1, 1].forEach((side) => {
          const spike = new THREE.Mesh(spikeGeo, trimMat);
          spike.position.set(xPos, bodyTop * 0.97, side * (depth * 0.30));
          spike.rotation.x = side * 0.52;
          spike.rotation.y = Math.PI * 0.25;
          chestAnchor.add(spike);
        });
      }
    }

    if (cfg.runeBand) {
      const runeGroup = new THREE.Group();
      runeGroup.position.set(0, height * 0.48, 0);
      runeGroup.rotation.z = 0.08;
      const runeRadius = Math.max(width, depth) * 0.78;
      const runeCount = 12;
      const cardGeo = new THREE.PlaneGeometry(0.056, 0.080);
      const runeMat = new THREE.MeshBasicMaterial({
        map: this.runeTexture, color: cfg.rainbow ? 0xffffff : cfg.gemColor, transparent: true, opacity: 0.95,
        side: THREE.DoubleSide, blending: THREE.NormalBlending, depthWrite: false
      });
      if (cfg.rainbow) this._applyRainbowShader(runeMat, false);
      for (let i = 0; i < runeCount; i++) {
        const angle = (i / runeCount) * Math.PI * 2;
        const card = new THREE.Mesh(cardGeo, runeMat);
        card.position.set(Math.cos(angle) * runeRadius, 0, Math.sin(angle) * runeRadius);
        card.lookAt(0, 0, 0);
        card.rotateY(Math.PI);
        runeGroup.add(card);
      }
      chestAnchor.add(runeGroup);
      animRefs.runeGroup = runeGroup;
    }

    if (cfg.aura) {
      const auraGeo = new THREE.SphereGeometry(Math.max(width, depth) * 0.85, 24, 18);
      const auraMat = new THREE.MeshBasicMaterial({
        color: cfg.rainbow ? 0xffffff : cfg.gemColor, transparent: true, opacity: cfg.rainbow ? 0.11 : 0.16,
        side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false
      });
      const auraMesh = new THREE.Mesh(auraGeo, auraMat);
      auraMesh.position.set(0, height * 0.5, 0);
      chestAnchor.add(auraMesh);
      animRefs.auraMesh = auraMesh;
    }

    if (cfg.etherealShards) {
      const shardGeo = new THREE.OctahedronGeometry(0.022, 0);
      shardGeo.scale(0.7, 1.5, 0.7);
      const shardCount = 10;
      for (let i = 0; i < shardCount; i++) {
        const angle = (i / shardCount) * Math.PI * 2;
        const radius = Math.max(width, depth) * (0.72 + (i % 3) * 0.12);
        const baseY = height * (0.25 + (i % 4) * 0.22);
        const shard = new THREE.Mesh(shardGeo, emissiveMat);
        shard.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
        shard.userData = { angle, radius, baseY, phase: i * 0.85 };
        chestAnchor.add(shard);
        animRefs.shards.push(shard);
      }
    }

    root.userData = { tier, variant, animRefs, cfg };
    return root;
  }

  /** Dual-layer beam: saturated inner pillar (normal blending, reads on bright floors) plus a wider additive halo. */
  _createLightBeam(widthMult, cfg) {
    const beamGroup = new THREE.Group();
    beamGroup.position.set(0, 0.01, -0.05);
    beamGroup.scale.x = widthMult;
    const innerGeo = new THREE.CylinderGeometry(0.08, 0.14, cfg.beamHeight, 32, 1, true);
    innerGeo.translate(0, cfg.beamHeight * 0.5, 0);
    const innerOpacity = Math.min(0.62, cfg.beamOpacity * 1.15);
    const innerMat = new THREE.MeshBasicMaterial({
      color: cfg.trimColor, alphaMap: this.beamAlphaTexture, transparent: true, opacity: innerOpacity,
      side: THREE.FrontSide, blending: THREE.NormalBlending, depthWrite: false
    });
    const outerGeo = new THREE.CylinderGeometry(0.15, 0.22, cfg.beamHeight * 0.85, 32, 1, true);
    outerGeo.translate(0, cfg.beamHeight * 0.425, 0);
    const outerOpacity = Math.min(0.45, cfg.beamOpacity * 0.85);
    const outerMat = new THREE.MeshBasicMaterial({
      color: cfg.ringColor, alphaMap: this.beamAlphaTexture, transparent: true, opacity: outerOpacity,
      side: THREE.FrontSide, blending: THREE.AdditiveBlending, depthWrite: false
    });
    if (cfg.rainbow) { this._applyRainbowShader(innerMat, false, true); this._applyRainbowShader(outerMat, false, true); }
    beamGroup.add(new THREE.Mesh(innerGeo, innerMat), new THREE.Mesh(outerGeo, outerMat));
    beamGroup.userData = { innerMat, outerMat, baseInnerOpacity: innerOpacity, baseOuterOpacity: outerOpacity };
    return beamGroup;
  }

  /** Vertical alpha gradient: bright near the ground ring, fading to 0 at the top.
      three reads an alphaMap from its green channel, so the gradient is drawn as grey on black. */
  _createBeamGradientTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 16; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 128, 0, 0);
    grad.addColorStop(0.0, '#333333');
    grad.addColorStop(0.18, '#ffffff');
    grad.addColorStop(0.50, '#777777');
    grad.addColorStop(0.82, '#1a1a1a');
    grad.addColorStop(1.0, '#000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  /** Glowing ground ring with 6 radial tick marks */
  _createGroundRing(widthMult, ringMat) {
    const group = new THREE.Group();
    group.position.y = 0.005;
    group.scale.x = widthMult;
    const innerR = 0.24, outerR = 0.275;
    const ringGeo = new THREE.RingGeometry(innerR, outerR, 48);
    ringGeo.rotateX(-Math.PI / 2);
    group.add(new THREE.Mesh(ringGeo, ringMat));
    const tickGeo = new THREE.PlaneGeometry(0.042, 0.055);
    tickGeo.rotateX(-Math.PI / 2);
    const tickRadius = outerR + 0.036;
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const tick = new THREE.Mesh(tickGeo, ringMat);
      tick.position.set(Math.sin(angle) * tickRadius, 0.001, Math.cos(angle) * tickRadius);
      tick.rotation.y = angle;
      group.add(tick);
    }
    const discGeo = new THREE.CircleGeometry(innerR * 0.92, 36);
    discGeo.rotateX(-Math.PI / 2);
    const discMat = ringMat.clone();
    discMat.opacity = 0.12;
    const discMesh = new THREE.Mesh(discGeo, discMat);
    discMesh.position.y = -0.001;
    group.add(discMesh);
    return group;
  }

  _createRingMaterial(cfg) {
    const mat = new THREE.MeshBasicMaterial({
      color: cfg.rainbow ? 0xffffff : cfg.trimColor, transparent: true, opacity: 0.92, side: THREE.DoubleSide,
      blending: THREE.NormalBlending, depthWrite: false
    });
    if (cfg.rainbow) this._applyRainbowShader(mat, false);
    return mat;
  }

  /** The chest model itself: body keeps its detail but takes bodyTint, trim and gem are recoloured by the mask. */
  _createRecoloredBaseMaterial(origMat, cfg) {
    const mat = origMat.clone();
    mat.roughness = cfg.roughness;
    mat.metalness = cfg.metalness * METAL_SCALE;
    mat.emissive = new THREE.Color(0x000000);
    mat.toneMapped = false;
    const bodyCol = new THREE.Color(cfg.bodyTint);
    const trimCol = new THREE.Color(cfg.trimColor);
    const gemCol = new THREE.Color(cfg.gemColor);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.timeUniform;
      shader.uniforms.uBodyTint = { value: bodyCol };
      shader.uniforms.uTrimTint = { value: trimCol };
      shader.uniforms.uGemTint = { value: gemCol };
      shader.uniforms.uEmissiveBoost = { value: cfg.emissiveIntensity };
      shader.uniforms.uRainbow = { value: cfg.rainbow ? 1.0 : 0.0 };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLocalPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalPos = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', [
          '#include <common>',
          'uniform float uTime;',
          'uniform vec3 uBodyTint;',
          'uniform vec3 uTrimTint;',
          'uniform vec3 uGemTint;',
          'uniform float uEmissiveBoost;',
          'uniform float uRainbow;',
          'varying vec3 vLocalPos;',
          'vec3 hsl2rgb(vec3 c) {',
          '  vec3 rgb = clamp(abs(mod(c.x*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0, 0.0, 1.0);',
          '  return c.z + c.y * (rgb - 0.5) * (1.0 - abs(2.0 * c.z - 1.0));',
          '}'
        ].join('\n'))
        .replace('#include <map_fragment>', [
          '#ifdef USE_MAP',
          '  vec4 raw = texture2D(map, vUv);',
          '  vec4 texel = mapTexelToLinear(raw);',
          '  float lum = dot(raw.rgb, vec3(0.299, 0.587, 0.114));',
          '  #ifdef USE_EMISSIVEMAP',
          '    vec4 mk = texture2D(emissiveMap, vUv);',
          '  #else',
          '    vec4 mk = vec4(0.0);',
          '  #endif',
          '  float isGem = clamp((mk.g - ' + F1(GEM_MASK_LO) + ') / ' + F1(GEM_MASK_HI - GEM_MASK_LO) + ', 0.0, 1.0);',
          '  float isTrim = clamp((mk.r - ' + F1(TRIM_MASK_LO) + ') / ' + F1(TRIM_MASK_HI - TRIM_MASK_LO) + ', 0.0, 1.0) * (1.0 - isGem);',
          '  float angle = atan(vLocalPos.z, vLocalPos.x) / 6.2831853 + 0.5;',
          '  vec3 rainbowCol = hsl2rgb(vec3(fract(angle - uTime * 0.3), 0.95, 0.58));',
          '  vec3 activeTrim = mix(uTrimTint, rainbowCol, uRainbow);',
          '  vec3 activeGem = mix(uGemTint, rainbowCol, uRainbow);',
          '  vec3 tintedBody = texel.rgb * uBodyTint;',
          '  vec3 tintedTrim = vec3(lum * ' + F1(TRIM_LUM_GAIN) + ') * activeTrim;',
          '  vec3 tintedGem = activeGem;',
          '  diffuseColor.rgb = mix(tintedBody, tintedTrim, isTrim);',
          '  diffuseColor.rgb = mix(diffuseColor.rgb, tintedGem, isGem);',
          '#endif'
        ].join('\n'))
        .replace('#include <emissivemap_fragment>', [
          '#ifdef USE_EMISSIVEMAP',
          '  float gemMask = clamp((texture2D(emissiveMap, vUv).g - ' + F1(GEM_MASK_LO) + ') / ' + F1(GEM_MASK_HI - GEM_MASK_LO) + ', 0.0, 1.0);',
          '  float eAngle = atan(vLocalPos.z, vLocalPos.x) / 6.2831853 + 0.5;',
          '  vec3 eRainbow = hsl2rgb(vec3(fract(eAngle - uTime * 0.3), 0.95, 0.6));',
          '  vec3 glowTarget = mix(uGemTint, eRainbow, uRainbow);',
          '  float eLum = dot(texture2D(map, vUv).rgb, vec3(0.299, 0.587, 0.114));',
          '  vec3 coreHighlight = mix(glowTarget, vec3(1.0), smoothstep(0.82, 0.96, eLum) * 0.35);',
          '  totalEmissiveRadiance += coreHighlight * gemMask * uEmissiveBoost;',
          '#endif'
        ].join('\n'));
    };
    return mat;
  }

  _createTrimMaterial(cfg) {
    const mat = new THREE.MeshStandardMaterial({ color: cfg.trimColor, roughness: cfg.roughness, metalness: cfg.metalness * METAL_SCALE });
    if (cfg.rainbow) this._applyRainbowShader(mat, false);
    return mat;
  }

  _createEmissiveMaterial(cfg) {
    const mat = new THREE.MeshStandardMaterial({ color: cfg.gemColor, emissive: cfg.gemColor, emissiveIntensity: cfg.emissiveIntensity, roughness: 0.18,
      toneMapped: false }); // keeps tone mapping from washing out saturated rarity colours
    if (cfg.rainbow) this._applyRainbowShader(mat, true);
    return mat;
  }

  _applyRainbowShader(mat, isEmissive, vertical) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.timeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vWorldPos; vec3 hsl2rgb(vec3 c) { vec3 rgb = clamp(abs(mod(c.x*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0, 0.0, 1.0); return c.z + c.y * (rgb - 0.5) * (1.0 - abs(2.0 * c.z - 1.0)); }')
        .replace(
          isEmissive ? '#include <emissivemap_fragment>' : '#include <color_fragment>',
          isEmissive
            ? 'float h = fract(atan(vWorldPos.z, vWorldPos.x) / 6.2831853 + 0.5 - uTime * 0.3); totalEmissiveRadiance = hsl2rgb(vec3(h, 0.95, 0.58)) * 2.5;'
            : (vertical
              ? 'float h = fract(vWorldPos.y * 0.9 - uTime * 0.3); diffuseColor.rgb = hsl2rgb(vec3(h, 1.0, 0.55));'
              : 'float h = fract(atan(vWorldPos.z, vWorldPos.x) / 6.2831853 + 0.5 - uTime * 0.3); diffuseColor.rgb = hsl2rgb(vec3(h, 0.9, 0.55));')
        );
    };
  }

  /** Soft radial glow texture for gem halos (white centre fading to transparent). */
  _createGlowSpriteTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.28, 'rgba(255, 255, 255, 0.72)');
    grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.22)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  /** High-contrast rune card: dark translucent backing plus a bright frame and glyph. */
  _createRuneTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(10, 12, 18, 0.58)';
    ctx.fillRect(4, 4, 56, 88);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.strokeRect(5, 5, 54, 86);
    ctx.beginPath();
    ctx.moveTo(32, 18); ctx.lineTo(32, 78);
    ctx.moveTo(18, 30); ctx.lineTo(32, 44); ctx.lineTo(46, 30);
    ctx.moveTo(18, 66); ctx.lineTo(32, 52); ctx.lineTo(46, 66);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  /** Animate one chest for an absolute time t (seconds). The game drives bobbing and spin of chestAnchor itself. */
  tick(chest, t, i = 0) {
    this.timeUniform.value = t;
    const refs = chest.userData && chest.userData.animRefs;
    if (!refs) return;
    if (refs.groundRingGroup) refs.groundRingGroup.rotation.y = -t * 0.6;
    if (refs.ringMat && !chest.userData.cfg.rainbow) refs.ringMat.opacity = 0.65 + 0.2 * Math.sin(t * 4 + i);
    if (refs.beamMesh) {
      const bu = refs.beamMesh.userData, sh = 0.9 + Math.sin(t * 2.8 + i) * 0.1;
      bu.innerMat.opacity = bu.baseInnerOpacity * sh;
      bu.outerMat.opacity = bu.baseOuterOpacity * sh;
    }
    if (refs.topGem) { refs.topGem.rotation.y = t * 2.4; refs.topGem.position.y = Math.sin(t * 3.0) * 0.018; }
    if (refs.runeGroup) refs.runeGroup.rotation.y = t * 0.85;
    if (refs.frontGemGlow) {
      const gp = 0.24 + Math.sin(t * 3.4 + i) * 0.03;
      refs.frontGemGlow.scale.set(gp, gp, 1);
      if (chest.userData.tier === 8) refs.frontGemGlow.material.color.setHSL((t * 0.3) % 1, 0.95, 0.62);
    }
    if (refs.topGemGlow && chest.userData.tier === 8) refs.topGemGlow.material.color.setHSL(((t * 0.3) + 0.33) % 1, 0.95, 0.62);
    if (refs.auraMesh) refs.auraMesh.scale.setScalar(1.0 + Math.sin(t * 2.6) * 0.05);
    for (const shard of refs.shards) {
      const d = shard.userData, a = d.angle + t * 0.9;
      shard.position.x = Math.cos(a) * d.radius;
      shard.position.z = Math.sin(a) * d.radius;
      shard.position.y = d.baseY + Math.sin(t * 2.5 + d.phase) * 0.025;
      shard.rotation.y = t * 1.8;
    }
  }

  /** Standalone use: advance the clock by dt and animate the given chests, including the hover bob. */
  update(dt, chests = []) {
    this.timeUniform.value += dt;
    const t = this.timeUniform.value;
    for (let i = 0; i < chests.length; i++) {
      const refs = chests[i].userData && chests[i].userData.animRefs;
      if (!refs) continue;
      if (refs.chestAnchor) refs.chestAnchor.position.y = refs.baseFloatY + Math.sin(t * 2.2 + i) * 0.015;
      this.tick(chests[i], t, i);
    }
  }
}

window.CHEST_TIERS = CHEST_TIERS;
window.HalcyonChestFactory = HalcyonChestFactory;
})();
