/* 비바리움 키퍼 — Snake: 관절형 사행 몸통 + 조각된 머리(종별 원형) + 자세/행동 엔진 */
(function () {
  const BV = window.BV;
  const V3 = THREE.Vector3;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const UP = new V3(0, 1, 0);

  function lerpProfile(arr, u) {
    const n = arr.length - 1, p = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(p)), f = p - i;
    return arr[i] + (arr[i + 1] - arr[i]) * f;
  }

  const HEAD_PROFILES = {
    viper: {
      W: [0.56, 0.80, 0.98, 1.0, 0.94, 0.82, 0.64, 0.46, 0.30, 0.17],
      H: [0.70, 0.82, 0.88, 0.86, 0.80, 0.70, 0.58, 0.46, 0.34, 0.22], pow: 2.9
    },
    python: {
      W: [0.62, 0.86, 1.0, 1.0, 0.96, 0.90, 0.80, 0.66, 0.50, 0.34],
      H: [0.72, 0.86, 0.92, 0.92, 0.88, 0.82, 0.72, 0.62, 0.50, 0.36], pow: 2.1
    },
    colubrid: {
      W: [0.60, 0.82, 0.95, 0.98, 0.95, 0.88, 0.76, 0.60, 0.44, 0.26],
      H: [0.66, 0.80, 0.88, 0.88, 0.84, 0.76, 0.66, 0.54, 0.42, 0.28], pow: 2.0
    },
    hognose: {
      W: [0.62, 0.85, 0.98, 1.0, 0.96, 0.88, 0.76, 0.60, 0.46, 0.30],
      H: [0.68, 0.82, 0.90, 0.90, 0.86, 0.80, 0.70, 0.60, 0.50, 0.34], pow: 2.1
    },
    boa: {
      W: [0.62, 0.86, 0.99, 1.0, 0.96, 0.90, 0.80, 0.66, 0.50, 0.30],
      H: [0.70, 0.84, 0.90, 0.90, 0.86, 0.80, 0.70, 0.58, 0.46, 0.30], pow: 2.2
    }
  };

  function addIridescence(mat, strength) {
    if (!strength || strength <= 0.01) return;
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uIri = { value: strength };
      const target = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );';
      shader.fragmentShader = 'uniform float uIri;\n' + shader.fragmentShader.replace(target, [
        '{',
        '  vec3 iriN = normalize(vNormal);',
        '  vec3 iriV = normalize(vViewPosition);',
        '  float iriF = 1.0 - clamp(dot(iriN, iriV), 0.0, 1.0);',
        '  float iriSheen = pow(iriF, 2.6);',
        '  vec3 iriC = 0.5 + 0.5 * cos(6.28318 * (iriF * 1.15 + vec3(0.0, 0.33, 0.67)));',
        '  outgoingLight += iriC * iriSheen * uIri * 0.42;',
        '}',
        target
      ].join('\n'));
    };
    mat.customProgramCacheKey = function () { return 'bvIri' + strength; };
  }

  function makeLoftGeometry(profW, profH, HL, HW, HH, nU, nV, pw, zOff) {
    const pos = [], uv = [], idx = [];
    for (let iv = 0; iv <= nV; iv++) {
      const u = iv / nV, z = zOff + u * HL;
      const w = HW * lerpProfile(profW, u), h = HH * lerpProfile(profH, u);
      for (let iu = 0; iu <= nU; iu++) {
        const phi = (iu / nU) * Math.PI * 2;
        const cx = Math.sin(phi), cy = -Math.cos(phi);
        const sx = Math.sign(cx) * Math.pow(Math.abs(cx), 2 / pw);
        const sy = Math.sign(cy) * Math.pow(Math.abs(cy), 2 / pw);
        pos.push(sx * w, sy * h, z);
        uv.push(iu / nU, u);
      }
    }
    for (let iv = 0; iv < nV; iv++) {
      for (let iu = 0; iu < nU; iu++) {
        const a = iv * (nU + 1) + iu, b = a + 1, c = a + (nU + 1), d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  class Snake {
    constructor(speciesId, morphId, opts) {
      opts = opts || {};
      this.sp = BV.SPECIES[speciesId];
      this.morphId = morphId || 'classic';
      this.pal = BV.palette(this.sp, this.morphId);
      this.fleckFade = opts.fleckFade == null ? 1 : opts.fleckFade;
      this.skin = BV.tex.makeSkin(this.sp, this.morphId, this.fleckFade);

      this.N = 64;
      this.RAD = 12;
      this.lengthCm = opts.lengthCm || this.sp.growth.hatchCm;
      this.time = 0;
      this.world = opts.world || null; // { tankW, tankD, groundY(x,z,rad), branch }

      this.bulge = { pos: 0.14, amp: 0, width: 0.05 };
      this.inBlue = 0;
      this.jawOpen = 0; this.jawTarget = 0;
      this.excite = 0;
      this.rattleT = 0;
      this.headTilt = 0; this.headTiltTarget = 0;
      this.lookTarget = null;
      this.lookWeight = 0;
      this.speedMul = 1;

      this.mode = 'rest';
      this.pose = 'coil';
      this.poseAnchor = { x: 0, z: 0, y: 0, dir: 0, lift: 0.22, phase: Math.random() * 6.28 };
      this.onArrive = null;

      this.spine = []; for (let i = 0; i < this.N; i++) this.spine.push(new V3());
      this.jsp = []; for (let i = 0; i < this.N; i++) this.jsp.push(new V3());
      this.trail = []; for (let i = 0; i < this.N; i++) this.trail.push(new V3());
      this.dispRoll = new Float32Array(this.N);
      this.tmpA = []; for (let i = 0; i < this.N; i++) this.tmpA.push(new V3());
      this._heading = 0;
      this._moveTarget = new V3();
      this._arriveR = 0.25;
      this._moveSpeed = 0.5;
      this._turnRate = 3.2;

      this._buildBody();
      this._buildHead();
      this._initSpine(opts.spawn || new V3(0, 0, 0));
      this.setPose('coil', { x: (opts.spawn && opts.spawn.x) || 0, z: (opts.spawn && opts.spawn.z) || 0 });
      this._applyPoseToSpine(1);
      for (let i = 0; i < this.N; i++) this.spine[i].copy(this.tmpA[i]);
      this._updateBodyGeometry();
      this._updateHead(0);
    }

    /* ---------- dimensions ---------- */
    _recalcDims() {
      const sp = this.sp, g = sp.growth;
      const frac = clamp((this.lengthCm - g.hatchCm) / (g.adultCm - g.hatchCm), 0, 1);
      this.growthFrac = frac;
      this.lenU = this.lengthCm / 10; // 1 unit = 10 cm
      this.maxR = this.lenU * sp.body.girth * (1.17 - 0.17 * frac);
      this.r0 = this.maxR * sp.body.neck;
      if (!this._headRefR0) this._headRefR0 = this.r0;
      this.headScale = this.r0 / this._headRefR0;
    }

    _profile(t) {
      const b = this.sp.body, n = b.neck;
      if (t < 0.07) return n + (1 - n) * smooth(t / 0.07);
      const ts = 1 - b.tailFrac;
      if (t < b.taper) return 1 + 0.03 * Math.sin((t / b.taper) * Math.PI);
      if (t < ts) return 1 - 0.36 * smooth((t - b.taper) / (ts - b.taper));
      const u = clamp((t - ts) / b.tailFrac, 0, 1);
      return Math.max(0.015, 0.64 * Math.pow(1 - u, 1.35) + 0.015);
    }

    _bulgeMul(t) {
      const b = this.bulge;
      if (b.amp <= 0.001) return 1;
      const d = (t - b.pos) / b.width;
      return 1 + b.amp * 0.85 * Math.exp(-d * d);
    }

    bodyRadius(t, i) {
      return this.maxR * this._profile(t) * this._bulgeMul(t);
    }

    /* ---------- body mesh ---------- */
    _buildBody() {
      this._recalcDims();
      const N = this.N, R = this.RAD;
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(N * R * 3), nor = new Float32Array(N * R * 3), uv = new Float32Array(N * R * 2);
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1);
        for (let j = 0; j < R; j++) {
          const k = i * R + j;
          uv[k * 2] = j / R;
          uv[k * 2 + 1] = 1 - t;
        }
      }
      const idx = [];
      for (let i = 0; i < N - 1; i++) {
        for (let j = 0; j < R; j++) {
          const a = i * R + j, b = i * R + (j + 1) % R, c = (i + 1) * R + j, d = (i + 1) * R + (j + 1) % R;
          idx.push(a, b, c, b, d, c);
        }
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.boundingSphere = new THREE.Sphere(new V3(0, 0, 0), 40);
      this.bodyGeo = geo;

      const sp = this.sp, skin = this.skin;
      const bump = skin.bump.clone(); bump.needsUpdate = true; bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(16, 56);
      const mat = new THREE.MeshPhysicalMaterial({
        map: skin.albedo, roughnessMap: skin.rough, roughness: 1.0, metalness: 0.0,
        bumpMap: bump, bumpScale: sp.body.bump * 0.75,
        clearcoat: 0.22 + sp.iridescence * 0.2, clearcoatRoughness: Math.max(0.1, sp.body.gloss + 0.08),
        envMapIntensity: 0.66
      });
      addIridescence(mat, sp.iridescence);
      this.bodyMat = mat;
      this.bodyMesh = new THREE.Mesh(geo, mat);
      this.bodyMesh.castShadow = true;
      this.bodyMesh.receiveShadow = false;
      this.bodyMesh.frustumCulled = false;
      this.bodyMesh.userData.snake = this;
    }

    _updateBodyGeometry() {
      const N = this.N, R = this.RAD, sp = this.jsp;
      const pos = this.bodyGeo.attributes.position.array;
      const nor = this.bodyGeo.attributes.normal.array;
      const T = Snake._v1, u0 = Snake._v2, xr = Snake._v3, uR = Snake._v4, xR2 = Snake._v5;
      for (let i = 0; i < N; i++) {
        const p = sp[i];
        const p0 = sp[Math.max(0, i - 1)], p2 = sp[Math.min(N - 1, i + 1)];
        T.subVectors(p2, p0);
        if (T.lengthSq() < 1e-10) T.set(0, 0, 1); else T.normalize();
        // dorsal reference
        const d = UP.dot(T);
        u0.copy(UP).addScaledVector(T, -d);
        if (u0.lengthSq() < 1e-4) u0.set(1, 0, 0).addScaledVector(T, -T.x);
        u0.normalize();
        xr.crossVectors(u0, T).normalize();
        const roll = this.dispRoll[i];
        if (roll > 0.001) {
          const c = Math.cos(roll), s = Math.sin(roll);
          uR.copy(u0).multiplyScalar(c).addScaledVector(xr, s);
          xR2.copy(xr).multiplyScalar(c).addScaledVector(u0, -s);
        } else { uR.copy(u0); xR2.copy(xr); }
        const t = i / (N - 1);
        let rad = this.bodyRadius(t, i);
        if (i === N - 1) rad *= 0.35;
        for (let j = 0; j < R; j++) {
          const phi = (j / R) * Math.PI * 2;
          const c = Math.cos(phi), s = Math.sin(phi);
          const dx = -uR.x * c + xR2.x * s, dy = -uR.y * c + xR2.y * s, dz = -uR.z * c + xR2.z * s;
          const k = (i * R + j) * 3;
          pos[k] = p.x + dx * rad; pos[k + 1] = p.y + dy * rad; pos[k + 2] = p.z + dz * rad;
          nor[k] = dx; nor[k + 1] = dy; nor[k + 2] = dz;
        }
      }
      this.bodyGeo.attributes.position.needsUpdate = true;
      this.bodyGeo.attributes.normal.needsUpdate = true;
    }

    /* ---------- head ---------- */
    _buildHead() {
      const sp = this.sp, pal = this.pal, hd = sp.head, skin = this.skin, r0 = this._headRefR0;
      const prof = HEAD_PROFILES[hd.type] || HEAD_PROFILES.colubrid;
      const HL = r0 * 3.6 * hd.len, HW = r0 * 1.28 * hd.width, HH = r0 * 1.2 * hd.height;
      this.HL = HL; this.HW = HW; this.HH = HH;

      const group = new THREE.Group();
      const bumpH = skin.bump.clone(); bumpH.needsUpdate = true; bumpH.wrapS = bumpH.wrapT = THREE.RepeatWrapping; bumpH.repeat.set(5, 6);
      const headMat = new THREE.MeshPhysicalMaterial({
        map: skin.head, roughnessMap: skin.rough, roughness: 0.95, metalness: 0.0,
        bumpMap: bumpH, bumpScale: sp.body.bump * 0.085,
        clearcoat: 0.24 + sp.iridescence * 0.2, clearcoatRoughness: Math.max(0.1, sp.body.gloss + 0.08),
        envMapIntensity: 0.68
      });
      addIridescence(headMat, sp.iridescence);
      this.headMat = headMat;
      const smoothMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(pal.dorsal2), roughness: 0.46, metalness: 0.0, clearcoat: 0.28, clearcoatRoughness: 0.26, envMapIntensity: 0.45 });
      addIridescence(smoothMat, sp.iridescence * 0.6);
      this.smoothMat = smoothMat;

      // upper head loft: z from -HL*0.12 to HL*0.88 (origin at neck attach)
      const headGeo = makeLoftGeometry(prof.W, prof.H, HL, HW, HH, 26, 22, prof.pow, 0);
      const headMesh = new THREE.Mesh(headGeo, headMat);
      headMesh.castShadow = true;
      group.add(headMesh);
      this.headMesh = headMesh;

      // rostral tip cap
      const tip = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), smoothMat);
      tip.scale.set(HW * 0.1, HH * 0.09, HW * 0.055);
      tip.position.set(0, 0, HL * 0.998);
      group.add(tip);

      // chin / jaw material
      const chinMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(pal.belly).lerp(new THREE.Color(pal.flank), 0.2), roughness: 0.55, metalness: 0.0, clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 0.5 });
      this.chinMat = chinMat;

      // lower jaw (tucked under the upper head, narrower)
      const jawGroup = new THREE.Group();
      const jHL = HL * 0.8;
      const jawGeo = makeLoftGeometry(prof.W.map(v => v * 0.6), prof.H.map(v => v * 0.26), jHL, HW, HH, 18, 12, prof.pow, 0);
      const jawMesh = new THREE.Mesh(jawGeo, chinMat);
      jawMesh.castShadow = true;
      jawGroup.add(jawMesh);
      jawGroup.position.set(0, -HH * 0.54, HL * 0.08);
      group.add(jawGroup);
      this.jawGroup = jawGroup;
      this.jawMesh = jawMesh;

      // mouth interior (pink)
      const mouthMat = new THREE.MeshStandardMaterial({ color: 0xb85362, roughness: 0.55 });
      const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mouthMat);
      mouth.scale.set(HW * 0.36, HH * 0.22, HL * 0.22);
      mouth.position.set(0, -HH * 0.44, HL * 0.4);
      group.add(mouth);
      this.mouth = mouth;

      // eyes
      this.eyes = [];
      const re = r0 * 0.44 * hd.eye;
      this.eyeR = re;
      for (const s of [1, -1]) {
        const u = 0.56;
        const w = HW * lerpProfile(prof.W, u), h = HH * lerpProfile(prof.H, u);
        const pos = new V3(s * w * 0.9, h * 0.2, HL * u);
        const dir = new V3(s * 0.72, 0.2, 0.66).normalize();
        const eg = new THREE.Group();
        eg.position.copy(pos);
        eg.lookAt(pos.clone().add(dir));
        const ball = new THREE.Mesh(new THREE.SphereGeometry(re, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0x060608, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }));
        eg.add(ball);
        const iris = new THREE.Mesh(new THREE.CircleGeometry(re * 0.66, 22), new THREE.MeshBasicMaterial({ map: skin.eye, toneMapped: false }));
        iris.position.z = re * 0.985;
        eg.add(iris);
        const cornea = new THREE.Mesh(new THREE.SphereGeometry(re * 1.06, 18, 14), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.02, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, envMapIntensity: 0.8 }));
        eg.add(cornea);
        const cloudy = new THREE.Mesh(new THREE.SphereGeometry(re * 1.025, 16, 12), new THREE.MeshBasicMaterial({ color: 0xd2e2ee, transparent: true, opacity: 0, depthWrite: false }));
        eg.add(cloudy);
        group.add(eg);
        this.eyes.push({ group: eg, iris: iris, cloudy: cloudy, side: s });
      }

      // supraocular brow ridges
      if (hd.brow) {
        for (const s of [1, -1]) {
          const u = 0.555;
          const w = HW * lerpProfile(prof.W, u), h = HH * lerpProfile(prof.H, u);
          const brow = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), smoothMat);
          brow.scale.set(w * 0.28, re * 0.22, HL * 0.17);
          brow.position.set(s * w * 0.66, h * 0.78, HL * (u + 0.01));
          brow.rotation.z = s * -0.12;
          brow.castShadow = true;
          group.add(brow);
        }
      }

      // heat-sensing pits
      const pitMat = new THREE.MeshPhysicalMaterial({ color: 0x0c0a0a, roughness: 0.25, clearcoat: 0.8 });
      if (hd.pits === 'loreal') {
        for (const s of [1, -1]) {
          for (const [u, hf, rf] of [[0.7, 0.24, 0.25], [0.81, 0.18, 0.21], [0.9, 0.1, 0.15]]) {
            const w = HW * lerpProfile(prof.W, u), h = HH * lerpProfile(prof.H, u);
            const pit = new THREE.Mesh(new THREE.SphereGeometry(re * rf, 8, 6), pitMat);
            pit.position.set(s * w * 0.88, h * hf, HL * u);
            group.add(pit);
          }
        }
      } else if (hd.pits === 'labial') {
        for (const s of [1, -1]) {
          for (let k = 0; k < 6; k++) {
            const u = 0.55 + k * 0.075;
            const w = HW * lerpProfile(prof.W, u), h = HH * lerpProfile(prof.H, u);
            const pit = new THREE.Mesh(new THREE.SphereGeometry(re * 0.13, 8, 6), pitMat);
            pit.position.set(s * w * 0.87, -h * 0.16, HL * u);
            group.add(pit);
          }
        }
      }

      // nostrils
      for (const s of [1, -1]) {
        const u = 0.965;
        const w = HW * lerpProfile(prof.W, u), h = HH * lerpProfile(prof.H, u);
        const n = new THREE.Mesh(new THREE.SphereGeometry(re * 0.14, 8, 6), pitMat);
        n.position.set(s * w * 0.45, h * 0.16, HL * u);
        group.add(n);
      }

      // fangs for viper & boa (subtle)
      if (hd.type === 'viper' || hd.type === 'boa') {
        const fangMat = new THREE.MeshStandardMaterial({ color: 0xf1e8d2, roughness: 0.3 });
        for (const s of [1, -1]) {
          const fang = new THREE.Mesh(new THREE.ConeGeometry(re * 0.16, HL * 0.13, 7), fangMat);
          fang.position.set(s * HW * 0.24, -HH * 0.46, HL * 0.8);
          fang.rotation.x = Math.PI;
          group.add(fang);
        }
      }

      // hognose upturned shovel snout
      if (hd.type === 'hognose') {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(HW * 0.22, HH * 0.62, 10), smoothMat);
        horn.position.set(0, HH * 0.14, HL * 0.95);
        horn.rotation.x = 0.95;
        horn.scale.set(1, 1, 0.75);
        horn.castShadow = true;
        group.add(horn);
      }

      // forked tongue (unit length along +Z)
      const tongue = new THREE.Group();
      const tMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(pal.tongue), roughness: 0.35, metalness: 0.1 });
      const tr = re * 0.085;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(tr, tr * 1.15, 1, 6), tMat);
      stem.rotation.x = Math.PI / 2; stem.position.z = 0.5; tongue.add(stem);
      for (const s of [1, -1]) {
        const prong = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.4, tr * 0.85, 0.36, 5), tMat);
        prong.rotation.x = Math.PI / 2; prong.rotation.z = s * 0.42; prong.rotation.y = -s * 0.0;
        prong.position.set(s * 0.075, 0, 0.82); tongue.add(prong);
      }
      tongue.position.set(0, -HH * 0.34, HL * 0.94);
      tongue.scale.setScalar(0.0001);
      tongue.visible = false;
      group.add(tongue);
      this.tongue = tongue;
      this.tongueLen = HL * 0.62;
      this.flick = { timer: 1.5 + Math.random() * 2, active: false, t: 0, dur: 0.38 };
      this.tongueLimp = false;

      this.headGroup = group;
      this.headGroup.scale.setScalar(1);
    }

    /* ---------- spine init ---------- */
    _initSpine(spawn) {
      const len = this.lenU;
      const step = len / (this.N - 1);
      for (let i = 0; i < this.N; i++) {
        this.spine[i].set(spawn.x, (spawn.y || 0) + this.r0, spawn.z - i * step * 0.5);
        this.trail[i].copy(this.spine[i]);
        this.tmpA[i].copy(this.spine[i]);
      }
      this._heading = 0;
    }

    /* ---------- public state setters ---------- */
    setWorld(world) {
      this.world = world;
      this._recalcDims();
      this.headGroup.scale.setScalar(this.headScale);
    }

    setLength(cm) {
      this.lengthCm = cm;
      this._recalcDims();
      this.headGroup.scale.setScalar(this.headScale);
    }

    setFleckFade(ff) {
      this.fleckFade = ff;
      const newSkin = BV.tex.makeSkin(this.sp, this.morphId, ff);
      if (newSkin !== this.skin) {
        this.skin = newSkin;
        this.headMat.map = newSkin.head; this.headMat.needsUpdate = true;
        this.headMat.roughnessMap = newSkin.rough; this.headMat.needsUpdate = true;
        for (const e of this.eyes) { e.iris.material.map = newSkin.eye; e.iris.material.needsUpdate = true; }
      }
    }

    setBulge(amp, pos) {
      this.bulge.amp = amp;
      if (pos != null) this.bulge.pos = pos;
    }

    setInBlue(v) { this.inBlue = clamp(v, 0, 1); }
    setJaw(v) { this.jawTarget = clamp(v, 0, 1); }
    setExcite(v) { this.excite = v; }
    lookAtWorld(p, w) { this.lookTarget = p ? p.clone() : null; this.lookWeight = p ? (w == null ? 1 : w) : 0; }

    flickTongue(hard) {
      this.flick.active = true; this.flick.t = 0; this.flick.dur = hard ? 0.3 : 0.38;
      this.flick.timer = hard ? 0.22 : 0.5;
    }

    startle(kind) {
      this.rattleT = 0;
      if (kind === 'rattle') { this.rattleT = 4.0; }
    }

    /* ---------- movement / poses ---------- */
    _reinitTrailFromSpine() {
      for (let i = 0; i < this.N; i++) this.trail[i].copy(this.spine[i]);
      const f = Snake._v1.subVectors(this.spine[0], this.spine[1]);
      this._heading = Math.atan2(f.x, f.z);
    }

    setPose(pose, anchor) {
      this.mode = 'rest';
      this.pose = pose;
      const a = Object.assign({}, this.poseAnchor, anchor || {});
      if (!anchor || anchor.lift == null) {
        const dl = { coil: 0.2, bask: 0.3, hide: 0.03, scoil: 0.42 };
        if (dl[pose] != null) a.lift = dl[pose];
      }
      a.phase = Math.random() * 6.2832;
      this.poseAnchor = a;
    }

    moveTo(x, z, opts) {
      opts = opts || {};
      if (this.mode !== 'move') this._reinitTrailFromSpine();
      this.mode = 'move';
      this._moveTarget.set(x, 0, z);
      this._moveSpeed = opts.speed || (this.lenU * 0.16 + 0.22);
      this._arriveR = opts.arriveR || Math.max(0.22, this.maxR * 2.2);
      this._turnRate = opts.turnRate || 3.4;
      this.onArrive = opts.onArrive || null;
    }

    stopMove() {
      if (this.mode === 'move') { this.mode = 'rest'; }
    }

    isMoving() { return this.mode === 'move'; }

    _worldGround(x, z, rad) {
      const w = this.world;
      if (!w) return rad;
      return w.groundY(x, z, rad);
    }

    _clampToTank(x, z, margin) {
      const w = this.world;
      if (!w) return [x, z];
      const hx = w.tankW / 2 - margin, hz = w.tankD / 2 - margin;
      return [clamp(x, -hx, hx), clamp(z, -hz, hz)];
    }

    /* ----- pose generators -> this.tmpA ----- */
    _applyPoseToSpine(dt) {
      const out = this.tmpA, N = this.N, len = this.lenU;
      const a = this.poseAnchor, w = this.world;
      const roll = this.dispRoll;
      const targetRoll = Snake._rollTmp; targetRoll.fill(0);
      const pose = this.pose;
      const span = pose === 'coil' ? 'coil' : pose;

      const base = (a.y || 0);
      const L = len;

      if (pose === 'coil' || pose === 'bask' || pose === 'hide' || pose === 'handled' || pose === 'weigh') {
        const turns = pose === 'bask' ? 2.6 : pose === 'hide' ? 2.9 : 3.1;
        const rSpan = pose === 'hide' ? 0.36 : pose === 'bask' ? 0.62 : 0.52;
        const lift = pose === 'hide' ? 0.04 : (a.lift != null ? a.lift : 0.2);
        this._genCoil(out, a.x, a.z, turns, rSpan, L, base, lift, a.phase, 1);
      } else if (pose === 'ball') {
        this._genBall(out, a.x, a.z, L, base, a.phase);
      } else if (pose === 'dead') {
        this._genDead(out, a.x, a.z, L, base, a.phase);
        targetRoll.fill(Math.PI);
      } else if (pose === 'scoil') {
        const dirA = a.dir || 0;
        this._genSCoil(out, a.x, a.z, L, base, a.phase, dirA, a.lift != null ? a.lift : 0.45);
      } else if (pose === 'branch' || pose === 'drape') {
        this._genBranch(out, L, a, pose === 'drape', targetRoll);
      } else {
        this._genCoil(out, a.x, a.z, 3.1, 0.52, L, base, 0.2, a.phase, 1);
      }

      // breath animation + rolls
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1);
        const br = Math.sin(this.time * 1.7 + t * 2.0) * 0.004 * (1 + 0.5 * Math.sin(this.time * 0.5));
        out[i].y += br * 3;
        roll[i] = targetRoll[i];
      }
    }

    _measure(pts) {
      let m = 0;
      for (let i = 0; i < this.N - 1; i++) m += pts[i].distanceTo(pts[i + 1]);
      return m;
    }

    _genCoil(out, cx, cz, turns, rSpan, len, baseY, lift, phase, dir) {
      const N = this.N, L = len;
      const raw = Snake._raw; // scratch array of 64 V3
      for (let i = 0; i < N; i++) {
        const s = i / (N - 1);
        const ang = phase + s * turns * Math.PI * 2 * dir;
        const r = 0.06 + s * rSpan * (1 - 0.12 * s);
        raw[i].set(Math.cos(ang) * r, 0.3 * s, Math.sin(ang) * r);
      }
      const meas = this._measure(raw);
      const K = L / meas;
      for (let i = 0; i < N; i++) {
        const s = i / (N - 1), t = s;
        const x = cx + raw[i].x * K, z = cz + raw[i].z * K;
        const rad = this.bodyRadius(t, i);
        let y = baseY + rad * 0.88 + (1 - s) * 0.02;
        y = Math.max(y, this._worldGround(x, z, rad) + rad * 0.0);
        if (i < 14) { const k = (1 - i / 14); y += lift * 0.34 * k * k * (0.55 + 0.45 * (L / 7)); }
        // resting head slightly forward
        out[i].set(x, y, z);
      }
    }

    _genBall(out, cx, cz, len, baseY, phase) {
      const N = this.N;
      const raw = Snake._raw;
      for (let i = 0; i < N; i++) {
        const s = i / (N - 1);
        const ang = phase + s * 4.3 * Math.PI * 2;
        const r = 0.05 + s * 0.42;
        raw[i].set(Math.cos(ang) * r, 0.18 * s, Math.sin(ang) * r);
      }
      const K = len / this._measure(raw);
      for (let i = 0; i < N; i++) {
        const s = i / (N - 1);
        const x = cx + raw[i].x * K, z = cz + raw[i].z * K;
        const rad = this.bodyRadius(s, i);
        const y = baseY + rad * 0.88 + (s * 0.45 * rad * 2.4) + (i < 3 ? rad * 0.5 : 0);
        out[i].set(x, y, z);
      }
    }

    _genDead(out, cx, cz, len, baseY, phase) {
      const N = this.N, raw = Snake._raw;
      for (let i = 0; i < N; i++) {
        const s = i / (N - 1);
        raw[i].set((0.5 - s) * 0.5, 0, Math.sin(s * 13 + phase * 0.2) * 0.055 + (s > 0.85 ? (s - 0.85) * 0.4 : 0));
      }
      const K = len / this._measure(raw);
      for (let i = 0; i < N; i++) {
        const s = i / (N - 1);
        const x = cx + raw[i].x * K, z = cz + raw[i].z * K;
        const rad = this.bodyRadius(s, i);
        let y = baseY + rad * 0.95 + (i < 4 ? 0.03 : 0);
        out[i].set(x, y, z);
      }
    }

    _genSCoil(out, cx, cz, len, baseY, phase, dirA, lift) {
      const N = this.N;
      const nf = Math.round(N * 0.36), nc = N - nf;
      const dir = Snake._v1.set(Math.sin(dirA), 0, Math.cos(dirA));
      const perp = Snake._v2.set(dir.z, 0, -dir.x);
      const frontLen = len * 0.26;
      const amp = len * 0.055;

      // front part from join (u=0) to head (u=1)
      const front = Snake._raw2; // 64 V3 scratch
      let Lf = 0;
      for (let k = 0; k < nf; k++) {
        const kk = nf - 1 - k; // k=0 → head (u=1)
        const u = 1 - kk / (nf - 1);
        const f = u * frontLen, s = Math.sin(u * Math.PI * 2.1) * amp;
        const h = Math.pow(u, 1.25) * lift * (0.6 + 0.4 * (len / 7));
        front[k].set(f, h, s); // local: x = forward, z = lateral
        if (k > 0) Lf += front[k].distanceTo(front[k - 1]);
      }
      // join point in world
      const jf = front[nf - 1];
      const jx = cx + dir.x * jf.x + perp.x * jf.z, jz = cz + dir.z * jf.x + perp.z * jf.z;
      const joinY = baseY + jf.y;
      // rear coil fits remaining length, starting at join angle around center
      const remLen = Math.max(len * 0.4, len - Lf);
      const turns = 2.35, dirC = 1;
      let aStart = Math.atan2(jz - cz, jx - cx);
      const rJoin = Math.max(0.08, Math.hypot(jx - cx, jz - cz));
      // raw coil with rEnd factor 1
      const raw = Snake._raw3;
      let rawLen = 0;
      for (let i = 0; i < nc; i++) {
        const s = i / (nc - 1);
        const ang = aStart + s * turns * Math.PI * 2 * dirC;
        const r = rJoin * (1 - 0.72 * s);
        raw[i].set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
        if (i > 0) rawLen += raw[i].distanceTo(raw[i - 1]);
      }
      const K = remLen / Math.max(0.001, rawLen);
      // rear points: out[nf + i] — trailing from join (i=0) to tail (i=nc-1)
      out[0].copy(front[0]); // placeholder to fix head y below
      for (let i = 0; i < nc; i++) {
        const s = i / (nc - 1);
        const ang = aStart + s * turns * Math.PI * 2 * dirC;
        const r = rJoin * (1 - 0.72 * s) * K;
        const x = cx + Math.cos(ang) * r, z = cz + Math.sin(ang) * r;
        const t = (nf + i) / (N - 1);
        const rad = this.bodyRadius(t, nf + i);
        let y = baseY + rad * 0.88;
        y = Math.max(y, this._worldGround(x, z, rad));
        out[nf + i].set(x, y, z);
      }
      // front points world
      for (let k = 0; k < nf; k++) {
        const u = 1 - k / (nf - 1);
        const p = front[k];
        const x = cx + dir.x * p.x + perp.x * p.z, z = cz + dir.z * p.x + perp.z * p.z;
        const t = k / (N - 1);
        const rad = this.bodyRadius(t, k);
        let y = baseY + rad * 0.88 + p.y;
        y = Math.max(y, this._worldGround(x, z, rad));
        out[k].set(x, y, z);
      }
      // blend seam: make out[nf-1] close to out[nf] smoothly (single point adjust)
      out[nf].lerpVectors(out[nf - 1], out[nf], 0.55);
      void joinY;
    }

    _genBranch(out, len, a, drape, targetRoll) {
      const w = this.world;
      const br = w && w.branch;
      if (!br) { this._genCoil(out, a.x, a.z, 3.0, 0.5, len, a.y || 0, 0.2, a.phase, 1); return; }
      const N = this.N;
      const yb = br.y, zb = br.z, rb = br.r;
      const Rtyp = rb + this.maxR;
      const wraps = clamp((len / (2 * Math.PI * Rtyp)) * (drape ? 0.55 : 0.72), 0.6, 2.75);
      const A = 1.82;
      let xSpan = len * 0.24;
      let xStart = (a.x != null ? a.x : (br.ax + br.bx) / 2) - xSpan / 2;
      const raw = Snake._raw, raw2 = Snake._raw2;
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < N; i++) {
          const s = i / (N - 1);
          const th = Math.sin(s * wraps * Math.PI * 2 + 0.6) * A;
          const rad = this.bodyRadius(s, i);
          const R = rb + rad * 0.9;
          let z = zb + Math.sin(th) * R;
          let y = yb + Math.cos(th) * R;
          let x = xStart + s * xSpan;
          // head: lifts and curls forward over branch front
          if (i < 7) {
            const k = 1 - i / 7;
            y += k * k * len * 0.035;
            z += k * k * len * 0.02;
          }
          // tail droop below branch
          if (s > 0.8) {
            const k = (s - 0.8) / 0.2;
            y -= k * k * len * 0.16;
            x += Math.sin(k * 2.4) * len * 0.02;
            z = zb + Math.sin(th) * R * (1 - 0.25 * k) + k * len * 0.01;
          }
          raw[i].set(x, y, z);
        }
        const meas = this._measure(raw);
        const ratio = len / meas;
        if (Math.abs(ratio - 1) < 0.02) break;
        xSpan *= (0.35 + 0.65 * ratio);
        xSpan = clamp(xSpan, len * 0.08, len * 0.5);
      }
      xStart = clamp(xStart, br.ax + 0.2, Math.max(br.ax + 0.2, br.bx - 0.2 - xSpan));
      const shiftX = xStart - raw[0].x;
      for (let i = 0; i < N; i++) {
        out[i].copy(raw[i]); out[i].x += shiftX;
        if (targetRoll) {
          const s = i / (N - 1);
          const th = Math.sin(s * wraps * Math.PI * 2 + 0.6) * A;
          const rf = i < 6 ? i / 6 : 1; // 머리·목은 굴림을 풀어 정면을 보게
          targetRoll[i] = -th * rf; // 배가 가지 표면을 향하도록 몸을 굴린다
        }
      }
    }

    /* ---------- per-frame update ---------- */
    update(dt) {
      this.time += dt;
      const N = this.N;

      if (this.mode === 'move') {
        this._updateMove(dt);
        for (let i = 0; i < N; i++) this.spine[i].lerp(this.trail[i], 1 - Math.exp(-16 * dt));
        for (let i = 0; i < N; i++) this.dispRoll[i] += (0 - this.dispRoll[i]) * (1 - Math.exp(-8 * dt));
      } else {
        this._applyPoseToSpine(dt);
        const k = 1 - Math.exp(-2.6 * dt);
        for (let i = 0; i < N; i++) this.spine[i].lerp(this.tmpA[i], k);
      }

      // render spine (tail rattle offsets)
      for (let i = 0; i < N; i++) this.jsp[i].copy(this.spine[i]);
      if (this.rattleT > 0) {
        this.rattleT -= dt;
        const amp = Math.min(1, this.rattleT * 1.5) * Math.max(0.02, this.maxR * 0.5);
        for (let i = N - 12; i < N; i++) {
          if (i < 0) continue;
          const f = Math.pow((i - (N - 13)) / 12, 1.6);
          const p = this.jsp[i], p1 = this.jsp[Math.max(0, i - 1)];
          const dx = p.x - p1.x, dz = p.z - p1.z, l = Math.hypot(dx, dz) || 1;
          const off = Math.sin(this.time * 95 - i * 0.9) * amp * f;
          p.x += (-dz / l) * off; p.z += (dx / l) * off; p.y += Math.abs(off) * 0.3;
        }
      }

      this._updateBodyGeometry();
      this._updateHead(dt);
      this._updateFace(dt);
    }

    _updateMove(dt) {
      const N = this.N, sp = this.sp;
      const trail = this.trail;
      const head = trail[0];
      const dx = this._moveTarget.x - head.x, dz = this._moveTarget.z - head.z;
      const dist = Math.hypot(dx, dz);
      if (dist < this._arriveR) {
        this.mode = 'rest';
        const cb = this.onArrive; this.onArrive = null;
        if (cb) cb();
        return;
      }
      let desired = Math.atan2(dx, dz);
      let diff = desired - this._heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxTurn = this._turnRate * dt;
      this._heading += clamp(diff, -maxTurn, maxTurn);
      // lateral undulation
      const wig = Math.sin(this.time * 5.2) * 0.35 * Math.min(1, dist * 0.8);
      const ang = this._heading + wig * dt * 3;
      const spd = this._moveSpeed * (1 + 0.15 * Math.sin(this.time * 5.2));
      let nhx = head.x + Math.sin(ang) * spd * dt, nhz = head.z + Math.cos(ang) * spd * dt;
      // bounds
      const w = this.world;
      if (w) {
        const m = this.maxR * 1.2 + 0.1;
        const hx = w.tankW / 2 - m, hz = w.tankD / 2 - m;
        if (nhx < -hx || nhx > hx) { nhx = clamp(nhx, -hx, hx); this._heading = Math.atan2(-nhx, dz) * 0.8 + this._heading * 0.2; }
        if (nhz < -hz || nhz > hz) { nhz = clamp(nhz, -hz, hz); this._heading = Math.atan2(dx, -nhz) * 0.8 + this._heading * 0.2; }
      }
      const newHead = Snake._v6.set(nhx, head.y, nhz);
      // shift trail
      const last = trail.pop();
      trail.unshift(last);
      trail[0].copy(newHead);
      // update y from surface, smooth
      const kY = 1 - Math.exp(-9 * dt);
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1);
        const rad = this.bodyRadius(t, i);
        const ty = this._worldGround(trail[i].x, trail[i].z, rad) + (i === 0 ? 0.02 : 0);
        trail[i].y += (ty - trail[i].y) * kY;
      }
      void sp;
    }

    _updateHead(dt) {
      const head = this.spine[0], next = this.spine[1];
      const fwd = Snake._v1.subVectors(head, next);
      if (fwd.lengthSq() < 1e-9) fwd.set(0, 0, 1); else fwd.normalize();

      if (this.lookTarget && this.lookWeight > 0) {
        const want = Snake._v2.subVectors(this.lookTarget, head).normalize();
        fwd.lerp(want, clamp(this.lookWeight, 0, 1) * 0.85).normalize();
      }
      // gentle idle sway
      const sway = Math.sin(this.time * 0.9) * 0.05 + Math.sin(this.time * 0.37) * 0.04;
      fwd.applyAxisAngle(UP, sway * (this.mode === 'rest' ? 1 : 0.35));

      const right = Snake._v3.crossVectors(UP, fwd);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      right.normalize();
      const up2 = Snake._v4.crossVectors(fwd, right).normalize();
      const m = Snake._mat.makeBasis(right, up2, fwd);
      this.headGroup.quaternion.setFromRotationMatrix(m);
      const roll = this.dispRoll[0];
      if (Math.abs(roll) > 0.001) this.headGroup.rotateZ(-roll);
      // pitch tilt for head raise
      this.headGroup.rotateX(-this.headTilt * 0.35);
      this.headGroup.position.copy(head);
      this.headGroup.scale.setScalar(this.headScale);

      // jaw
      this.jawOpen += (this.jawTarget - this.jawOpen) * (1 - Math.exp(-14 * dt));
      this.jawGroup.rotation.x = -this.jawOpen * 0.7;
    }

    _updateFace(dt) {
      const f = this.flick;
      if (this.tongueLimp) {
        // dead/tongue-out
        this.tongue.visible = true;
        this.tongue.scale.setScalar(this.tongueLen * 0.7);
        this.tongue.rotation.set(0.5, 0.2, 0);
        this.tongue.position.y = -this.HH * 0.52;
      } else {
        f.timer -= dt;
        if (!f.active && f.timer <= 0) { f.active = true; f.t = 0; f.dur = this.excite > 0.5 ? 0.26 : 0.38; }
        if (f.active) {
          f.t += dt;
          const p = f.t / f.dur;
          if (p >= 1) {
            f.active = false;
            f.timer = this.excite > 0.5 ? (0.22 + Math.random() * 0.25) : (1.6 + Math.random() * 3.2);
          } else {
            const ext = Math.sin(Math.PI * p) * (p < 0.5 ? 1 : 0.82);
            this.tongue.visible = ext > 0.03;
            this.tongue.scale.setScalar(Math.max(0.0001, this.tongueLen * ext));
            this.tongue.rotation.y = Math.sin(p * Math.PI * 5) * 0.22;
            this.tongue.rotation.x = -0.12 * Math.sin(p * Math.PI * 2);
            this.tongue.position.y = -this.HH * 0.34;
          }
        } else {
          this.tongue.visible = false;
        }
      }

      // eye cloudy (in blue)
      for (const e of this.eyes) {
        e.cloudy.material.opacity = 0.82 * this.inBlue;
        e.cloudy.visible = this.inBlue > 0.02;
      }
      // body color tint during blue phase
      const blue = this.inBlue;
      const cr = 1 - 0.32 * blue, cg = 1 - 0.24 * blue, cb = 1 - 0.12 * blue;
      this.bodyMat.color.setRGB(cr * (1 - 0.06 * blue), cg * (1 - 0.03 * blue), cb + 0.06 * blue);
      this.headMat.color.copy(this.bodyMat.color);
      // clearcoat roughness up during blue
      this.bodyMat.clearcoat = (0.26 + this.sp.iridescence * 0.22) * (1 - 0.6 * blue);
    }

    setVisible(v) {
      this.bodyMesh.visible = v;
      this.headGroup.visible = v;
    }

    dispose() {
      if (this.bodyMesh.parent) this.bodyMesh.parent.remove(this.bodyMesh);
      if (this.headGroup.parent) this.headGroup.parent.remove(this.headGroup);
      this.bodyGeo.dispose(); this.bodyMat.dispose();
      this.headGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    }
  }

  Snake._v1 = new V3(); Snake._v2 = new V3(); Snake._v3 = new V3(); Snake._v4 = new V3(); Snake._v5 = new V3(); Snake._v6 = new V3();
  Snake._mat = new THREE.Matrix4();
  Snake._rollTmp = new Float32Array(64);
  Snake._raw = []; Snake._raw2 = []; Snake._raw3 = [];
  for (let i = 0; i < 64; i++) { Snake._raw.push(new V3()); Snake._raw2.push(new V3()); Snake._raw3.push(new V3()); }

  BV.Snake = Snake;
})();
