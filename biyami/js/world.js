/* 비바리움 키퍼 — World: 유리 사육장, 키퍼의 방, 조명/열 보기, 꾸미기 소품, 분무·집게·알·탈피 껍질 */
(function () {
  const BV = window.BV;
  const V3 = THREE.Vector3;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

  function box(w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  function cyl(rt, rb, h, seg, mat, open) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!open), mat);
    m.castShadow = true; return m;
  }

  class World {
    constructor(canvas) {
      this.canvas = canvas;
      this.events = {};
      this.tank = null; this.tankSize = null;
      this.hour = 12;
      this.halTarget = 1; this.uvbTarget = 1; this.halPower = 1; this.uvbPower = 1;
      this.doorTarget = 0; this.doorK = 0;
      this.temps = { warm: 30, basking: 34, cool: 25, humid: 28 };
      this.heatOn = false;
      this.nightK = 0;
      this.time = 0;
      this.tankGroup = null;
      this.decor = {};
      this.branch = null;
      this.snakeRoot = new THREE.Group();
      this.propsRoot = new THREE.Group();
      this.tapObjects = [];
      this._init();
    }

    _init() {
      const renderer = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const scene = this.scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0c0a0a);
      scene.environment = BV.tex.makeEnvEquirect();

      this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 140);
      this.orbit = { yaw: 0, pitch: 0.27, zoom: 1, ty: 1.9 };

      // lights
      this.hemi = new THREE.HemisphereLight(0xfff0dc, 0x2a1c12, 0.7);
      scene.add(this.hemi);

      this.winLight = new THREE.DirectionalLight(0xfff2dc, 0.55);
      this.winLight.position.set(7, 9, -5);
      scene.add(this.winLight);

      this.frontFill = new THREE.PointLight(0xffd9b0, 0.42, 40, 1.4);
      this.frontFill.position.set(0, 5.5, 9);
      scene.add(this.frontFill);

      // halogen spot (re-targeted in setTankSize)
      this.halSpot = new THREE.SpotLight(0xffb264, 2.3, 26, 0.66, 0.6, 1.1);
      this.halSpot.castShadow = true;
      this.halSpot.shadow.mapSize.set(1024, 1024);
      this.halSpot.shadow.camera.near = 0.4; this.halSpot.shadow.camera.far = 20;
      this.halSpot.shadow.bias = -0.0008;
      this.halTargetObj = new THREE.Object3D();
      scene.add(this.halSpot); scene.add(this.halTargetObj);
      this.halSpot.target = this.halTargetObj;

      this.uvbLight = new THREE.PointLight(0xbfe0ff, 0.32, 12, 1.4);
      scene.add(this.uvbLight);

      this.scene.add(this.snakeRoot);
      this.scene.add(this.propsRoot);

      this._buildRoom();
      this._buildDecorItems();
      this._buildEgg();
      this._buildTongs();
      this._buildProps();
      this._buildHeatOverlay();
      this._buildMist();
      this._buildDust();

      this.resize();
    }

    /* ---------------- room ---------------- */
    _buildRoom() {
      const E = BV.tex.env();
      const roomGroup = new THREE.Group();
      this.roomGroup = roomGroup;
      this.roomDay = new THREE.Mesh(new THREE.PlaneGeometry(36, 22), new THREE.MeshBasicMaterial({ map: E.roomDay, toneMapped: false }));
      this.roomDay.position.set(0, 6.6, -8.4);
      roomGroup.add(this.roomDay);
      this.roomNight = new THREE.Mesh(new THREE.PlaneGeometry(36, 22), new THREE.MeshBasicMaterial({ map: E.roomNight, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      this.roomNight.position.set(0, 6.6, -8.35);
      roomGroup.add(this.roomNight);

      // room floor
      const floorTex = E.wood.clone(); floorTex.needsUpdate = true; floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(6, 6);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 26), new THREE.MeshStandardMaterial({ map: floorTex, color: 0x8a6a4a, roughness: 0.85 }));
      floor.rotation.x = -Math.PI / 2; floor.position.set(0, -4.15, 3.5); floor.receiveShadow = true;
      roomGroup.add(floor);
      // soft rug
      const rug = new THREE.Mesh(new THREE.CircleGeometry(5.2, 40), new THREE.MeshStandardMaterial({ color: 0x6a3f34, roughness: 1 }));
      rug.rotation.x = -Math.PI / 2; rug.position.set(0, -4.13, 4.2); rug.scale.set(1.5, 1, 1); rug.receiveShadow = true;
      roomGroup.add(rug);
      this.scene.add(roomGroup);
    }

    /* ---------------- tank ---------------- */
    setTankSize(sizeId) {
      if (this.tankSize === sizeId) return;
      this.tankSize = sizeId;
      const T = BV.TANK[sizeId];
      const W = T.W, D = T.D, H = T.H;
      this.tank = { W: W, D: D, H: H, size: sizeId };
      if (this.tankGroup) { this.scene.remove(this.tankGroup); this._disposeGroup(this.tankGroup); }
      const g = new THREE.Group();
      this.tankGroup = g;
      const E = BV.tex.env();

      // substrate floor
      const fTex = E.coco.clone(); fTex.needsUpdate = true; fTex.wrapS = fTex.wrapT = THREE.RepeatWrapping; fTex.repeat.set(W * 0.42, D * 0.42);
      this.floorMat = new THREE.MeshStandardMaterial({ map: fTex, roughness: 0.96, metalness: 0, bumpMap: fTex, bumpScale: 0.02 });
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), this.floorMat);
      floor.rotation.x = -Math.PI / 2; floor.position.y = 0; floor.receiveShadow = true;
      g.add(floor);

      // back wall (rock foam)
      const rTex = E.rock.clone(); rTex.needsUpdate = true; rTex.wrapS = rTex.wrapT = THREE.RepeatWrapping; rTex.repeat.set(W / 3.0, H / 2.6);
      this.rockMat = new THREE.MeshStandardMaterial({ map: rTex, roughness: 0.95, bumpMap: rTex, bumpScale: 0.05 });
      const back = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, H + 0.2, 0.16), this.rockMat);
      back.position.set(0, H / 2, -D / 2 - 0.08); back.receiveShadow = true;
      g.add(back);

      // glass
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0xcfeaf2, transparent: true, opacity: 0.085, roughness: 0.04, metalness: 0,
        clearcoat: 1, clearcoatRoughness: 0.02, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.3
      });
      this.glassMat = glassMat;
      const front = new THREE.Mesh(new THREE.PlaneGeometry(W, H), glassMat); front.position.set(0, H / 2, D / 2); g.add(front);
      const left = new THREE.Mesh(new THREE.PlaneGeometry(D, H), glassMat); left.rotation.y = Math.PI / 2; left.position.set(-W / 2, H / 2, 0); g.add(left);
      const right = new THREE.Mesh(new THREE.PlaneGeometry(D, H), glassMat); right.rotation.y = -Math.PI / 2; right.position.set(W / 2, H / 2, 0); g.add(right);

      // top mesh lid
      const mTex = E.mesh.clone(); mTex.needsUpdate = true; mTex.wrapS = mTex.wrapT = THREE.RepeatWrapping; mTex.repeat.set(W * 1.3, D * 1.3);
      const lid = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ map: mTex, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
      lid.rotation.x = -Math.PI / 2; lid.position.set(0, H, 0);
      g.add(lid);

      // frame
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x191b1e, roughness: 0.42, metalness: 0.7 });
      this.frameMat = frameMat;
      const t = 0.075;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(t, H + 0.02, t, frameMat, sx * W / 2, H / 2, sz * D / 2));
      for (const sy of [0, H]) {
        for (const sz of [-1, 1]) g.add(box(W + t, t, t, frameMat, 0, sy, sz * D / 2));
        for (const sx of [-1, 1]) g.add(box(t, t, D + t, frameMat, sx * W / 2, sy, 0));
      }
      // corner braces
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.16, 0.02, 0.16, frameMat, sx * (W / 2 - 0.05), H + 0.035, sz * (D / 2 - 0.05)));

      // sliding front door (left half)
      const door = new THREE.Group();
      const dW = W / 2 - 0.02;
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(dW - 0.05, H - 0.12), glassMat);
      pane.position.set(0, 0, 0); door.add(pane);
      const doorFrame = new THREE.MeshStandardMaterial({ color: 0x202327, roughness: 0.45, metalness: 0.6 });
      door.add(box(dW, 0.05, 0.05, doorFrame, 0, (H - 0.12) / 2, 0));
      door.add(box(dW, 0.05, 0.05, doorFrame, 0, -(H - 0.12) / 2, 0));
      door.add(box(0.05, H - 0.12, 0.05, doorFrame, -dW / 2 + 0.025, 0, 0));
      door.add(box(0.05, H - 0.12, 0.05, doorFrame, dW / 2 - 0.025, 0, 0));
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 12), new THREE.MeshStandardMaterial({ color: 0xd8c48a, roughness: 0.3, metalness: 0.9 }));
      knob.rotation.x = Math.PI / 2; knob.position.set(dW / 2 - 0.14, -H * 0.08, 0.05); door.add(knob);
      this.doorBaseX = -W / 4; this.doorSlide = dW * 1.02;
      door.position.set(this.doorBaseX, H / 2 + 0.02, D / 2 + 0.045);
      g.add(door);
      this.doorGroup = door;

      // wooden cabinet below
      const wTex = E.wood.clone(); wTex.needsUpdate = true; wTex.wrapS = wTex.wrapT = THREE.RepeatWrapping; wTex.repeat.set(W * 0.3, 1.4);
      const cabMat = new THREE.MeshStandardMaterial({ map: wTex, color: 0xb08a62, roughness: 0.62, metalness: 0.05 });
      const cabH = 3.6;
      const cab = box(W + 1.1, cabH, D + 0.9, cabMat, 0, -0.08 - cabH / 2, 0);
      g.add(cab);
      const topBoard = box(W + 1.3, 0.14, D + 1.05, frameMat, 0, -0.075, 0);
      g.add(topBoard);
      const drawerMat = new THREE.MeshStandardMaterial({ map: wTex.clone(), color: 0x9a744e, roughness: 0.6 });
      drawerMat.map.needsUpdate = true;
      for (const sx of [-1, 1]) {
        const dr = box((W + 0.9) / 2 - 0.14, 1.25, 0.06, drawerMat, sx * (W + 0.9) / 4, -1.35, (D + 0.9) / 2 + 0.035);
        g.add(dr);
        const handle = cyl(0.035, 0.035, 0.5, 10, new THREE.MeshStandardMaterial({ color: 0x2c2e32, metalness: 0.8, roughness: 0.35 }));
        handle.rotation.z = Math.PI / 2; handle.position.set(sx * (W + 0.9) / 4, -1.35, (D + 0.9) / 2 + 0.1);
        g.add(handle);
      }

      // halogen lamp (top-left) + UVB tube
      this._buildLamps(W, D, H, g);

      // dust & heat overlay follow tank size
      this.setHour(this.hour);
      this.scene.add(g);

      // reposition decor for new bounds
      this.layoutDecor();
      this._onTankResized();
    }

    _buildLamps(W, D, H, g) {
      const lx = -W * 0.26, lz = 0.1;
      const hal = new THREE.Group();
      const shadeMat = new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.4, metalness: 0.75, side: THREE.DoubleSide });
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.4, 0.3, 20, 1, true), shadeMat);
      shade.position.y = 0.02; hal.add(shade);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), shadeMat); cap.position.y = 0.14; hal.add(cap);
      const arm = cyl(0.035, 0.035, 0.5, 8, shadeMat); arm.position.set(-0.05, 0.32, 0); arm.rotation.z = -0.25; hal.add(arm);
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffa54a, emissiveIntensity: 2.2, roughness: 0.2 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), bulbMat);
      bulb.position.y = -0.06; bulb.scale.y = 1.25; hal.add(bulb);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: BV.tex.env().glow, color: 0xffb060, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.scale.set(1.5, 1.5, 1); glow.position.y = -0.12; hal.add(glow);
      hal.position.set(lx, H + 0.42, lz);
      hal.userData.tap = 'halogen';
      hal.userData.root = hal;
      g.add(hal);
      this.halGroup = hal; this.halBulbMat = bulbMat; this.halGlow = glow;
      this.halPos = new V3(lx, H + 0.42, lz);

      // UVB tube
      const uvb = new THREE.Group();
      const tubeLen = W * 0.62;
      const tubeMat = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: 0xa8d8ff, emissiveIntensity: 1.6, roughness: 0.3 });
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, tubeLen, 12), tubeMat);
      tube.rotation.z = Math.PI / 2; uvb.add(tube);
      const endMat = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.4, metalness: 0.6 });
      for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.09, 10), endMat); c.rotation.z = Math.PI / 2; c.position.x = s * tubeLen / 2; uvb.add(c); }
      uvb.position.set(W * 0.14, H + 0.16, -D * 0.24);
      uvb.userData.tap = 'uvb';
      g.add(uvb);
      this.uvbGroup = uvb; this.uvbTubeMat = tubeMat;
      this.uvbPos = new V3(W * 0.14, H + 0.1, -D * 0.24);

      this.tapObjects = [hal, uvb];
      // spot target / light positions
      this.halSpot.position.set(lx, H + 0.3, lz);
      this.uvbLight.position.copy(this.uvbPos);
    }

    _onTankResized() {
      const T = this.tank;
      this.orbit.ty = T.H * 0.46;
      this._syncBranch();
      // heat overlay fit
      if (this.heatMat) {
        this.heatMat.uniforms.uWarm.value = T.W; this.heatMat.uniforms.uD.value = T.D;
        this.heatMesh.scale.set(T.W, T.D, 1);
      }
      if (this.dustGeo) this._layoutDust();
      if (this.mistGeo) this._layoutMist();
      this._aimLamp();
      this.updateCamera();
    }

    _aimLamp() {
      const rock = this.decor.rock;
      const T = this.tank;
      if (rock) this.halTargetObj.position.set(rock.x, 0.25, rock.z);
      else this.halTargetObj.position.set(-T.W * 0.25, 0.2, 0);
    }

    /* ---------------- decor items ---------------- */
    _buildDecorItems() {
      const E = BV.tex.env();
      const mkItem = (id, group, halfX, halfZ, kind) => {
        group.userData.decorId = id;
        group.traverse(o => { if (o.isMesh) o.userData.decorId = id; });
        this.scene.add(group);
        const item = { id: id, group: group, hx: halfX, hz: halfZ, kind: kind, x: 0, z: 0, y: 0 };
        this.decor[id] = item;
        return item;
      };

      // --- rock (basking)
      {
        const g = new THREE.Group();
        const rockTex = E.rock.clone(); rockTex.needsUpdate = true; rockTex.wrapS = rockTex.wrapT = THREE.RepeatWrapping; rockTex.repeat.set(1, 1);
        const rockMat = new THREE.MeshStandardMaterial({ map: rockTex, color: 0xa9a196, roughness: 0.86, metalness: 0.02 });
        const geo = new THREE.DodecahedronGeometry(0.56, 2);
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const nx = p.getX(i), ny = p.getY(i), nz = p.getZ(i);
          const k = 1 + Math.sin(nx * 9 + ny * 7) * 0.06 + Math.cos(nz * 8) * 0.05;
          p.setXYZ(i, nx * k, ny * k, nz * k);
        }
        geo.computeVertexNormals();
        const main = new THREE.Mesh(geo, rockMat);
        main.scale.set(1.15, 0.34, 0.95); main.position.y = 0.1; main.castShadow = true; main.receiveShadow = true;
        g.add(main);
        const sub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), rockMat);
        sub.scale.set(1.1, 0.6, 1.0); sub.position.set(0.62, 0.09, 0.3); sub.castShadow = true; g.add(sub);
        this.decor.rockTopY = 0.27;
        mkItem('rock', g, 0.72, 0.56, 'floor');
      }
      // --- warm bark hide
      {
        const g = new THREE.Group();
        const bTex = E.bark.clone(); bTex.needsUpdate = true; bTex.wrapS = bTex.wrapT = THREE.RepeatWrapping; bTex.repeat.set(1.6, 1);
        const bMat = new THREE.MeshStandardMaterial({ map: bTex, color: 0xb38b62, roughness: 0.88, side: THREE.DoubleSide, bumpMap: bTex, bumpScale: 0.04 });
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.25, 22, 1, true, Math.PI / 2, Math.PI), bMat);
        shell.rotation.x = Math.PI / 2; shell.position.y = 0.02; shell.castShadow = true; shell.receiveShadow = true;
        g.add(shell);
        // inner shade plate
        const dark = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x120c08, side: THREE.DoubleSide }));
        dark.rotation.z = Math.PI; dark.position.set(0, 0.03, -0.56); g.add(dark);
        mkItem('warmHide', g, 0.66, 0.66, 'floor');
      }
      // --- humid moss hide
      {
        const g = new THREE.Group();
        const mTex = E.moss.clone(); mTex.needsUpdate = true; mTex.wrapS = mTex.wrapT = THREE.RepeatWrapping; mTex.repeat.set(2, 1.5);
        const mMat = new THREE.MeshStandardMaterial({ map: mTex, color: 0x9ab37a, roughness: 0.95, side: THREE.DoubleSide });
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 1.1, 22, 1, true, Math.PI / 2, Math.PI), mMat);
        shell.rotation.x = Math.PI / 2; shell.position.y = 0.02; shell.castShadow = true; shell.receiveShadow = true;
        g.add(shell);
        const dark = new THREE.Mesh(new THREE.CircleGeometry(0.39, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x0e1408, side: THREE.DoubleSide }));
        dark.rotation.z = Math.PI; dark.position.set(0, 0.03, -0.5); g.add(dark);
        // moss clumps on top
        for (let i = 0; i < 5; i++) {
          const blob = new THREE.Mesh(new THREE.SphereGeometry(0.16 + i * 0.012, 10, 8), mMat);
          blob.position.set(-0.32 + i * 0.16, 0.47, -0.15 + (i % 2) * 0.25); blob.scale.y = 0.45; g.add(blob);
        }
        mkItem('humidHide', g, 0.62, 0.62, 'floor');
      }
      // --- water dish
      {
        const g = new THREE.Group();
        const pts = [];
        pts.push(new THREE.Vector2(0.0, 0.0)); pts.push(new THREE.Vector2(0.44, 0.0)); pts.push(new THREE.Vector2(0.5, 0.1));
        pts.push(new THREE.Vector2(0.47, 0.16)); pts.push(new THREE.Vector2(0.4, 0.13)); pts.push(new THREE.Vector2(0.36, 0.05)); pts.push(new THREE.Vector2(0.0, 0.045));
        const bowl = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide }));
        bowl.castShadow = true; bowl.receiveShadow = true; g.add(bowl);
        const wTex = E.water.clone(); wTex.needsUpdate = true; wTex.wrapS = wTex.wrapT = THREE.RepeatWrapping;
        this.waterMat = new THREE.MeshPhysicalMaterial({ map: wTex, color: 0x9fd8e6, transparent: true, opacity: 0.86, roughness: 0.06, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4 });
        this.waterTex = wTex;
        const wMesh = new THREE.Mesh(new THREE.CircleGeometry(0.365, 28), this.waterMat);
        wMesh.rotation.x = -Math.PI / 2; wMesh.position.y = 0.125;
        g.add(wMesh); this.waterMesh = wMesh;
        mkItem('water', g, 0.55, 0.55, 'floor');
      }
      // --- branch (geometry built per tank width on demand)
      {
        const g = new THREE.Group();
        mkItem('branch', g, 2.0, 0.3, 'branch');
      }
      // --- pothos
      {
        const g = new THREE.Group();
        const potMat = new THREE.MeshStandardMaterial({ color: 0x4c4f55, roughness: 0.7 });
        const pot = cyl(0.22, 0.17, 0.3, 14, potMat); pot.position.y = 0.0; g.add(pot);
        const leafMat = new THREE.MeshStandardMaterial({ map: E.leaf, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, color: 0xffffff });
        this.leafMatPothos = leafMat;
        const leaves = [];
        const rnd = BV.tex.rng(303);
        const leafGeo = new THREE.PlaneGeometry(0.44, 0.44);
        for (let v = 0; v < 5; v++) {
          const vx = (v - 2) * 0.2, vz = (rnd() - 0.5) * 0.12, droop = 0.5 + rnd() * 0.45, len = 0.9 + rnd() * 0.9;
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(vx * 0.4, 0.1, 0), new THREE.Vector3(vx, -len * 0.35, 0.12 + vz),
            new THREE.Vector3(vx + (rnd() - 0.5) * 0.2, -len * 0.72, 0.18 + vz), new THREE.Vector3(vx + (rnd() - 0.5) * 0.3, -len, 0.16 + vz)
          ]);
          const vine = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.016, 5), new THREE.MeshStandardMaterial({ color: 0x3c6b2e, roughness: 0.7 }));
          g.add(vine);
          for (let k = 1; k <= 5; k++) {
            const p = curve.getPoint(k / 5.5);
            const leaf = new THREE.Mesh(leafGeo, leafMat);
            leaf.position.set(p.x + (rnd() - 0.5) * 0.12, p.y, p.z + 0.06 + rnd() * 0.06);
            leaf.rotation.set(-0.35 + rnd() * 0.5, (rnd() - 0.5) * 1.4, (rnd() - 0.5) * 0.9);
            leaf.scale.setScalar(0.7 + rnd() * 0.5);
            leaf.castShadow = true;
            g.add(leaf);
            leaves.push({ mesh: leaf, rx: leaf.rotation.x, rz: leaf.rotation.z, sc: leaf.scale.x });
          }
        }
        const item = mkItem('pothos', g, 0.72, 0.25, 'back');
        item.leaves = leaves; item.health = 1;
      }
      // --- fern
      {
        const g = new THREE.Group();
        this.fernMat = new THREE.MeshStandardMaterial({ map: E.fern, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.7 });
        const leaves = [];
        const geo = new THREE.PlaneGeometry(0.46, 0.95);
        geo.translate(0, 0.475, 0);
        for (let i = 0; i < 11; i++) {
          const a = (i / 11) * Math.PI * 2 + 0.3;
          const m = new THREE.Mesh(geo, this.fernMat);
          m.position.set(Math.cos(a) * 0.06, 0.0, Math.sin(a) * 0.06);
          m.rotation.set(0.95 + (i % 3) * 0.1, a, 0);
          m.scale.setScalar(0.8 + (i % 4) * 0.09);
          m.castShadow = true;
          g.add(m);
          leaves.push({ mesh: m, rx: m.rotation.x, rz: m.rotation.z, sc: m.scale.x });
        }
        const item = mkItem('fern', g, 0.5, 0.5, 'floor');
        item.leaves = leaves;
      }
      // --- bromeliad
      {
        const g = new THREE.Group();
        this.bromMat = new THREE.MeshStandardMaterial({ map: E.bromeliad, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.65 });
        const leaves = [];
        const geo = new THREE.PlaneGeometry(0.22, 0.58);
        geo.translate(0, 0.29, 0);
        for (let i = 0; i < 13; i++) {
          const a = (i / 13) * Math.PI * 2;
          const m = new THREE.Mesh(geo, this.bromMat);
          m.position.set(Math.cos(a) * 0.04, 0.0, Math.sin(a) * 0.04);
          m.rotation.set(0.5 + (i % 2) * 0.22, a, 0);
          m.scale.setScalar(0.85 + (i % 3) * 0.12);
          m.castShadow = true;
          g.add(m);
          leaves.push({ mesh: m, rx: m.rotation.x, rz: m.rotation.z, sc: m.scale.x });
        }
        const item = mkItem('bromeliad', g, 0.34, 0.34, 'floor');
        item.leaves = leaves;
      }
    }

    _buildBranchGeometry() {
      const item = this.decor.branch, W = this.tank.W, H = this.tank.H;
      const g = item.group;
      while (g.children.length) { const c = g.children.pop(); if (c.geometry) c.geometry.dispose(); }
      const span = clamp(W * 0.56, 3.2, 6.4);
      const E = BV.tex.env();
      const bTex = E.bark.clone(); bTex.needsUpdate = true; bTex.wrapS = bTex.wrapT = THREE.RepeatWrapping; bTex.repeat.set(3, 1);
      const bMat = new THREE.MeshStandardMaterial({ map: bTex, color: 0x9a7a58, roughness: 0.9, bumpMap: bTex, bumpScale: 0.04 });
      const pts = [
        new THREE.Vector3(-span / 2, -0.12, 0.0), new THREE.Vector3(-span * 0.28, 0.03, 0.05),
        new THREE.Vector3(-span * 0.05, -0.03, -0.04), new THREE.Vector3(span * 0.2, 0.04, 0.06), new THREE.Vector3(span * 0.44, -0.02, 0.0)
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.2, 10), bMat);
      tube.castShadow = true; tube.receiveShadow = true; g.add(tube);
      // fork
      const forkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(span * 0.12, 0.0, 0.02), new THREE.Vector3(span * 0.17, 0.34, 0.14), new THREE.Vector3(span * 0.15, 0.62, 0.24)
      ]);
      const fork = new THREE.Mesh(new THREE.TubeGeometry(forkCurve, 14, 0.085, 8), bMat);
      fork.castShadow = true; g.add(fork);
      // support post down to floor
      const postCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(span * 0.3, -0.03, 0.02), new THREE.Vector3(span * 0.32, -H * 0.25, 0.1), new THREE.Vector3(span * 0.3, -H * 0.5, 0.08)
      ]);
      const post = new THREE.Mesh(new THREE.TubeGeometry(postCurve, 12, 0.13, 8), bMat);
      post.castShadow = true; g.add(post);
      g.traverse(o => { if (o.isMesh) o.userData.decorId = 'branch'; });
      item.span = span;
      item.hx = span / 2 + 0.1;
    }

    layoutDecor(saved) {
      const T = this.tank; if (!T) return;
      const W = T.W, D = T.D, H = T.H;
      this._buildBranchGeometry();
      const def = {
        rock: { x: -W * 0.25, z: D * 0.1, y: 0 },
        warmHide: { x: -W * 0.34, z: -D * 0.24, y: 0 },
        humidHide: { x: W * 0.33, z: -D * 0.22, y: 0 },
        water: { x: W * 0.3, z: D * 0.24, y: 0 },
        branch: { x: W * 0.02, z: -D * 0.02, y: H * 0.5 },
        pothos: { x: -W * 0.12, z: -D / 2 + 0.16, y: H * 0.8 },
        fern: { x: W * 0.12, z: -D * 0.32, y: 0 },
        bromeliad: { x: -W * 0.06, z: -D * 0.32, y: 0 }
      };
      for (const id in def) {
        const d = def[id];
        const p = saved && saved[id] ? saved[id] : null;
        this.setDecorPos(id, p ? p.x : d.x, p ? p.z : d.z, d.y);
      }
      if (saved && saved.branchY != null) { /* reserved */ }
      this._aimLamp();
    }

    setDecorPos(id, x, z, y) {
      const it = this.decor[id], T = this.tank; if (!it || !T) return;
      const W = T.W, D = T.D, H = T.H;
      if (it.kind === 'back') {
        x = clamp(x, -W / 2 + it.hx, W / 2 - it.hx);
        z = -D / 2 + 0.16;
        it.y = H * 0.8;
      } else if (it.kind === 'branch') {
        x = clamp(x, -W / 2 + it.hx + 0.2, W / 2 - it.hx - 0.2);
        z = clamp(z, -D / 2 + 0.5, D / 2 - 0.5);
        it.y = H * 0.5;
      } else {
        x = clamp(x, -W / 2 + it.hx, W / 2 - it.hx);
        z = clamp(z, -D / 2 + it.hz, D / 2 - it.hz);
        if (y != null) it.y = y;
      }
      it.x = x; it.z = z;
      it.group.position.set(x, it.y, z);
      if (id === 'branch') this._syncBranch();
      if (id === 'rock') this._aimLamp();
    }

    _syncBranch() {
      const it = this.decor.branch, T = this.tank;
      if (!it || !T) { this.branch = null; return; }
      const span = it.span || 4;
      this.branch = { ax: it.x - span * 0.42, bx: it.x + span * 0.42, z: it.z, y: it.y, r: 0.2 };
    }

    decorSnapshot() {
      const out = {};
      for (const id in this.decor) { const it = this.decor[id]; if (it.group) out[id] = { x: +it.x.toFixed(2), z: +it.z.toFixed(2) }; }
      return out;
    }

    resetDecor() {
      const saved = {};
      this.layoutDecor(saved);
    }

    setPlantHealth(k) {
      k = clamp(k, 0, 1);
      for (const id of ['pothos', 'fern', 'bromeliad']) {
        const it = this.decor[id]; if (!it || !it.leaves) continue;
        for (const l of it.leaves) {
          l.mesh.rotation.x = l.rx + (1 - k) * 0.45;
          l.mesh.scale.setScalar(l.sc * (0.82 + 0.18 * k));
        }
      }
      const tint = 0.72 + 0.28 * k;
      if (this.fernMat) this.fernMat.color.setRGB(tint * 0.95, tint, tint * 0.82);
      if (this.bromMat) this.bromMat.color.setRGB(tint * 0.95, tint, tint * 0.85);
      if (this.leafMatPothos) this.leafMatPothos.color.setRGB(tint, tint, tint * 0.85);
    }

    /* ---------------- egg ---------------- */
    _buildEgg() {
      const E = BV.tex.env();
      const g = new THREE.Group();
      const mat = new THREE.MeshPhysicalMaterial({ map: E.egg, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.25, envMapIntensity: 1.0 });
      const R = 0.28;
      const top = new THREE.Mesh(new THREE.SphereGeometry(R, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat);
      const bot = new THREE.Mesh(new THREE.SphereGeometry(R, 26, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat);
      top.castShadow = true; bot.castShadow = true;
      const crack = new THREE.Mesh(new THREE.SphereGeometry(R * 1.015, 26, 16), new THREE.MeshBasicMaterial({ map: E.eggCrack, transparent: true, opacity: 0, depthWrite: false }));
      g.add(top); g.add(bot); g.add(crack);
      // moss nest
      const mTex = E.moss.clone(); mTex.needsUpdate = true; mTex.wrapS = mTex.wrapT = THREE.RepeatWrapping; mTex.repeat.set(2, 2);
      const mMat = new THREE.MeshStandardMaterial({ map: mTex, color: 0x8fa86a, roughness: 0.95 });
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), mMat);
        m.position.set(Math.cos(a) * 0.36, 0.05, Math.sin(a) * 0.36); m.scale.y = 0.5; g.add(m);
      }
      g.position.set(0, 0.3, 0.4);
      g.userData.tap = 'egg';
      g.visible = false;
      this.propsRoot.add(g);
      this.egg = { group: g, top: top, bot: bot, crack: crack, baseY: 0.3, R: R };
    }
    setEgg(opts) {
      const e = this.egg; if (!e) return;
      opts = opts || {};
      if (opts.visible != null) e.group.visible = opts.visible;
      if (!e.group.visible) return;
      if (opts.x != null) e.group.position.x = opts.x;
      if (opts.z != null) e.group.position.z = opts.z;
      const c = opts.crack == null ? 0 : opts.crack;
      e.crack.material.opacity = c * 0.95;
      const open = opts.open || 0;
      e.top.position.set(open * 0.26, open * 0.5, open * -0.15);
      e.top.rotation.set(open * 0.5, 0, open * 0.8);
      const wob = opts.wobble || 0;
      e.group.rotation.z = Math.sin(this.time * 28) * 0.08 * wob;
      e.group.scale.set(0.92, 1.28, 0.92);
    }
    eggPos() {
      const e = this.egg;
      return new V3(e.group.position.x, e.baseY + 0.3, e.group.position.z);
    }

    /* ---------------- tongs + prey ---------------- */
    _buildTongs() {
      const g = new THREE.Group();
      const steel = new THREE.MeshStandardMaterial({ color: 0xbfc6cd, metalness: 0.92, roughness: 0.22 });
      for (const s of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 2.1), steel);
        arm.position.set(s * 0.12, 0, -1.12); arm.rotation.y = s * -0.052; arm.castShadow = true; g.add(arm);
        // grip pad at tip
        const pad = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), steel);
        pad.position.set(s * 0.045, 0, -0.07); pad.scale.set(0.7, 0.5, 1.5); g.add(pad);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.05), steel);
      cross.position.set(0, 0, -2.14); g.add(cross);
      // handle rings
      for (const s of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 6, 14), steel);
        ring.position.set(s * 0.12, 0, -2.28); ring.rotation.y = Math.PI / 2; g.add(ring);
      }
      g.visible = false;
      this.scene.add(g);
      this.tongs = g;

      // prey models
      this.prey = { group: new THREE.Group(), models: {}, type: null };
      this.scene.add(this.prey.group);
      this.prey.group.visible = false;
      this._buildPreyModels();
    }

    _buildPreyModels() {
      const mk = (type, bodyCol, bellyCol, len, rad, fur) => {
        const g = new THREE.Group();
        const mat = new THREE.MeshStandardMaterial({ color: bodyCol, roughness: fur ? 0.95 : 0.5, metalness: 0.0 });
        const bMat = new THREE.MeshStandardMaterial({ color: bellyCol, roughness: fur ? 0.95 : 0.45 });
        const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mat);
        body.scale.set(rad, rad * 0.9, len * 0.42); g.add(body);
        const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), bMat);
        belly.scale.set(rad * 0.86, rad * 0.6, len * 0.36); belly.position.y = -rad * 0.35; g.add(belly);
        const head = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat);
        head.scale.set(rad * 0.8, rad * 0.72, len * 0.26); head.position.set(0, 0.02 * rad, len * 0.42); g.add(head);
        const snout = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), mat);
        snout.scale.set(rad * 0.45, rad * 0.42, len * 0.14); snout.position.set(0, -0.02 * rad, len * 0.62); g.add(snout);
        for (const s of [-1, 1]) {
          const ear = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.36, 10, 8), bMat);
          ear.scale.set(0.35, 1, 1); ear.position.set(s * rad * 0.55, rad * 0.72, len * 0.33); ear.rotation.y = s * 0.4; g.add(ear);
          const eye = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.1, 6, 6), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.2 }));
          eye.position.set(s * rad * 0.42, rad * 0.26, len * 0.56); g.add(eye);
          for (let k = 0; k < 2; k++) {
            const leg = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), bMat);
            leg.scale.set(rad * 0.2, rad * 0.34, rad * 0.26);
            leg.position.set(s * rad * 0.75, -rad * 0.55, (k === 0 ? len * 0.26 : -len * 0.2)); g.add(leg);
          }
        }
        const tailCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, -len * 0.4), new THREE.Vector3(rad * 0.4, -rad * 0.3, -len * 0.62),
          new THREE.Vector3(-rad * 0.3, -rad * 0.55, -len * 0.84), new THREE.Vector3(rad * 0.2, -rad * 0.6, -len * 1.0)
        ]);
        const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, rad * 0.13, 6), bMat);
        g.add(tail);
        g.traverse(o => { if (o.isMesh) o.castShadow = true; });
        this.prey.models[type] = g;
        this.prey.group.add(g);
        g.visible = false;
      };
      mk('pinky', 0xf0b3a8, 0xf6c6bd, 0.2, 0.045, false);
      mk('fuzzy', 0xc9b6a4, 0xe2d4c4, 0.3, 0.062, true);
      mk('mouse', 0x8a7462, 0xd9cbb8, 0.42, 0.085, true);
      mk('rat', 0x7c736b, 0xd8d0c4, 0.64, 0.125, true);
    }

    setPrey(type, visible, pos, scale) {
      if (this.prey.type !== type) {
        for (const k in this.prey.models) this.prey.models[k].visible = false;
        this.prey.type = type;
      }
      this.prey.group.visible = !!visible;
      if (type && this.prey.models[type]) this.prey.models[type].visible = true;
      if (pos) this.prey.group.position.copy(pos);
      if (scale != null) this.prey.group.scale.setScalar(scale);
    }

    setTongs(visible, pos) {
      this.tongs.visible = !!visible;
      if (pos) this.tongs.position.copy(pos);
    }

    /* ---------------- props: shed skin, droppings ---------------- */
    _buildProps() {
      // shed skin (regenerated when needed)
      this.shedMesh = null;
      this.shedRoot = new THREE.Group(); this.propsRoot.add(this.shedRoot);
      // droppings
      this.dirtRoot = new THREE.Group(); this.propsRoot.add(this.dirtRoot);
      const dm = new THREE.MeshStandardMaterial({ color: 0x2c2118, roughness: 0.85 });
      const um = new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.6 });
      for (let i = 0; i < 3; i++) {
        const g = new THREE.Group();
        for (let k = 0; k < 2; k++) {
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), dm);
          m.scale.set(1.2, 0.8, 1.7); m.position.set(k * 0.12 - 0.05, 0.055, (k % 2) * 0.08 - 0.03); m.castShadow = true; g.add(m);
        }
        const u = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), um);
        u.scale.set(0.9, 0.8, 1.3); u.position.set(0.16, 0.045, -0.06); g.add(u);
        g.visible = false; g.userData.tap = 'dirt'; g.userData.idx = i;
        this.dirtRoot.add(g);
      }
    }

    setShedProp(show, lengthCm, pos) {
      if (!show) { if (this.shedMesh) this.shedMesh.visible = false; return; }
      if (!this.shedMesh) {
        const mat = new THREE.MeshStandardMaterial({ color: 0xe9e2d0, transparent: true, opacity: 0.68, roughness: 0.78, side: THREE.DoubleSide, depthWrite: false });
        const group = new THREE.Group();
        const rnd = BV.tex.rng(909);
        const pts = [];
        for (let i = 0; i < 9; i++) pts.push(new THREE.Vector3((rnd() - 0.5) * 0.5 + (i - 4) * 0.12, 0.03 + Math.sin(i * 1.7) * 0.03, (rnd() - 0.5) * 0.7));
        const curve = new THREE.CatmullRomCurve3(pts);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.07, 8), mat);
        tube.scale.set(1, 0.5, 1); group.add(tube);
        this.shedMesh = group; this.shedMesh.userData.tap = 'shed';
        group.traverse(o => { o.userData.tap = 'shed'; });
        this.propsRoot.add(group);
      }
      const sz = clamp((lengthCm || 30) / 50, 0.55, 1.9);
      this.shedMesh.visible = true;
      this.shedMesh.scale.setScalar(sz);
      if (pos) this.shedMesh.position.copy(pos);
    }

    setDroppings(list) {
      const groups = this.dirtRoot.children;
      for (let i = 0; i < groups.length; i++) {
        const d = list && list[i];
        groups[i].visible = !!d;
        if (d) groups[i].position.set(d.x, 0.0, d.z);
      }
    }

    /* ---------------- heat view ---------------- */
    _buildHeatOverlay() {
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: {
          uTime: { value: 0 }, uPower: { value: 1 }, uWarm: { value: 6 }, uD: { value: 4.2 },
          uRock: { value: new THREE.Vector2(-1.5, 0.4) }, uHeat: { value: 0.5 }
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: [
          'uniform float uTime, uPower, uWarm, uD, uHeat; uniform vec2 uRock; varying vec2 vUv;',
          'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
          'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);',
          '  return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y); }',
          'void main(){',
          '  vec2 p = (vUv - 0.5) * vec2(uWarm, uD);',
          '  float g = p.x / uWarm + 0.5;',
          '  float t = 1.0 - g;', // left warm
          '  float d = length(p - uRock);',
          '  float hot = exp(-d*d*1.6) * (0.3 + 0.7*uPower);',
          '  float hv = clamp(t*0.72 + hot*1.0 - 0.14, 0.0, 1.0);',
          '  float n = noise(p*2.6 + vec2(uTime*0.06, 0.0))*0.13 + noise(p*6.5 - uTime*0.04)*0.05;',
          '  hv = clamp(hv + (n - 0.09) * (0.4 + 0.6*uPower), 0.0, 1.0);',
          '  vec3 c0 = vec3(0.03,0.10,0.52), c1 = vec3(0.04,0.52,0.78), c2 = vec3(0.96,0.80,0.18), c3 = vec3(1.0,0.28,0.04);',
          '  vec3 col = mix(c0, c1, smoothstep(0.0, 0.42, hv));',
          '  col = mix(col, c2, smoothstep(0.42, 0.72, hv));',
          '  col = mix(col, c3, smoothstep(0.72, 1.0, hv));',
          '  float iso = smoothstep(0.035, 0.0, abs(fract(hv*9.0) - 0.5) - 0.455);',
          '  col += vec3(1.0) * iso * 0.22;',
          '  float edge = smoothstep(0.5, 0.42, abs(vUv.x-0.5)) * smoothstep(0.5, 0.4, abs(vUv.y-0.5));',
          '  gl_FragColor = vec4(col, 0.82 * edge);',
          '}'
        ].join('\n')
      });
      this.heatMat = mat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.035;
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.heatMesh = mesh;
      this.scene.add(mesh);
    }

    setHeat(on) {
      this.heatOn = !!on;
      if (this.heatMesh) this.heatMesh.visible = this.heatOn;
    }

    setTemps(t) { Object.assign(this.temps, t); }

    heatPoints() {
      const T = this.tank; if (!T) return [];
      const rock = this.decor.rock;
      return [
        { id: 'bask', v: new V3(rock ? rock.x : -T.W * 0.25, 0.3, rock ? rock.z : 0.4), label: '바스킹 스팟', temp: this.temps.basking, key: 'basking' },
        { id: 'warm', v: new V3(-T.W * 0.34, 0.2, T.D * 0.28), label: '온수측', temp: this.temps.warm, key: 'warm' },
        { id: 'cool', v: new V3(T.W * 0.34, 0.2, T.D * 0.3), label: '냉수측', temp: this.temps.cool, key: 'cool' },
        { id: 'humid', v: new V3(this.decor.humidHide.x, 0.5, this.decor.humidHide.z), label: '습식 은신처', temp: this.temps.humid, key: 'humid' }
      ];
    }

    /* ---------------- mist & dust ---------------- */
    _buildMist() {
      const N = 160;
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(N * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({ size: 0.16, map: BV.tex.env().glow, transparent: true, opacity: 0.0, depthWrite: false, color: 0xe6f6ff, blending: THREE.NormalBlending, sizeAttenuation: true });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.scene.add(pts);
      this.mist = { pts: pts, geo: geo, mat: mat, N: N, parts: [], active: 0, t: 0 };
      for (let i = 0; i < N; i++) this.mist.parts.push({ x: 0, y: 0, z: 0, vy: 0, life: 0, delay: 0 });
      this._layoutMist();
    }
    _layoutMist() {
      const T = this.tank; if (!T || !this.mist) return;
      const W = T.W, D = T.D, H = T.H;
      const rnd = BV.tex.rng(717);
      for (const p of this.mist.parts) {
        p.x = (rnd() - 0.5) * W * 0.86; p.z = (rnd() - 0.5) * D * 0.8; p.y = H * (0.45 + rnd() * 0.5);
        p.vy = 0.25 + rnd() * 0.5; p.delay = rnd() * 0.9; p.life = 0;
      }
    }
    triggerMist() {
      const m = this.mist;
      m.active = 1; m.t = 0; m.mat.opacity = 0.72;
      for (const p of m.parts) { p.life = 0; }
    }
    setCondensation(k) {
      if (!this.condMat) {
        const c = BV.tex.canvas(256, 256), x = c.getContext('2d'), rnd = BV.tex.rng(818);
        for (let i = 0; i < 240; i++) {
          const px = rnd() * 256, py = rnd() * 256, r = 0.8 + rnd() * 3.2;
          x.fillStyle = 'rgba(210,238,250,' + (0.25 + rnd() * 0.45) + ')';
          x.beginPath(); x.arc(px, py, r, 0, 6.2832); x.fill();
          x.fillStyle = 'rgba(255,255,255,0.6)';
          x.beginPath(); x.arc(px - r * 0.3, py - r * 0.3, r * 0.3, 0, 6.2832); x.fill();
        }
        const t = BV.tex.mkTex(c, true, 2, 1);
        this.condMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false });
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.condMat);
        plane.name = 'condPlane';
        this.condPlane = plane;
      }
      const T = this.tank; if (!T) return;
      if (this.tankGroup && this.condPlane.parent !== this.tankGroup) {
        if (this.condPlane.parent) this.condPlane.parent.remove(this.condPlane);
        this.tankGroup.add(this.condPlane);
      }
      if (this.condPlane) { this.condPlane.scale.set(T.W, T.H, 1); this.condPlane.position.set(0, T.H / 2, T.D / 2 + 0.06); this.condMat.opacity = clamp(k, 0, 1) * 0.55; }
    }

    _buildDust() {
      const N = 46;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      const mat = new THREE.PointsMaterial({ size: 0.05, map: BV.tex.env().glow, transparent: true, opacity: 0.42, depthWrite: false, color: 0xffe2b0, blending: THREE.AdditiveBlending });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.scene.add(pts);
      this.dust = { pts: pts, geo: geo, N: N, seed: [] };
      for (let i = 0; i < N; i++) this.dust.seed.push({ x: Math.random(), y: Math.random(), z: Math.random(), s: 0.2 + Math.random(), p: Math.random() * 6.28 });
      this._layoutDust();
    }
    _layoutDust() { /* positions computed dynamically each frame */ }

    /* ---------------- environment / lamps / hour ---------------- */
    setLamps(hal, uvb) { this.halTarget = hal ? 1 : 0; this.uvbTarget = uvb ? 1 : 0; }
    setDoor(open) { this.doorTarget = open ? 1 : 0; }

    setHour(h) {
      this.hour = ((h % 24) + 24) % 24;
      const dl = clamp((Math.sin(((this.hour - 6) / 12) * Math.PI) + 0.12) / 1.12, 0, 1);
      this.daylight = dl;
      this.nightK = 1 - dl;
    }

    _applyEnvironment(dt) {
      const dl = this.daylight == null ? 1 : this.daylight;
      const k = 1 - Math.exp(-3 * dt);
      const ns0 = this.nightShown == null ? 0 : this.nightShown;
      this.nightShown = ns0 + (Math.pow(1 - dl, 1.3) - ns0) * k;
      if (this.roomNight) this.roomNight.material.opacity = clamp(this.nightShown * 0.97, 0, 1);
      this.hemi.intensity = 0.3 + 0.5 * dl;
      this.hemi.color.setRGB(0.62 + 0.38 * dl, 0.7 + 0.23 * dl, 0.92 - 0.06 * dl);
      this.winLight.intensity = 0.85 * dl;
      this.frontFill.intensity = 0.22 + 0.24 * dl;

      // lamps
      this.halPower += (this.halTarget - this.halPower) * (1 - Math.exp(-8 * dt));
      this.uvbPower += (this.uvbTarget - this.uvbPower) * (1 - Math.exp(-8 * dt));
      const flick = 0.97 + 0.03 * Math.sin(this.time * 13.7) * Math.sin(this.time * 3.1);
      this.halSpot.intensity = 2.45 * this.halPower * flick;
      this.uvbLight.intensity = 0.34 * this.uvbPower;
      if (this.halBulbMat) this.halBulbMat.emissiveIntensity = 0.15 + 2.3 * this.halPower;
      if (this.uvbTubeMat) this.uvbTubeMat.emissiveIntensity = 0.12 + 1.6 * this.uvbPower;
      if (this.halGlow) this.halGlow.material.opacity = 0.05 + 0.72 * this.halPower;

      // heat shader uniforms
      if (this.heatMat) {
        const u = this.heatMat.uniforms;
        u.uTime.value = this.time; u.uPower.value = this.halPower;
        const rock = this.decor.rock, T = this.tank;
        if (rock && T) u.uRock.value.set(rock.x, rock.z);
        u.uWarm.value = T ? T.W : 6; u.uD.value = T ? T.D : 4.2;
      }
      // door slide
      this.doorK += (this.doorTarget - this.doorK) * (1 - Math.exp(-6 * dt));
      if (this.doorGroup) this.doorGroup.position.x = this.doorBaseX - this.doorK * this.doorSlide;
      // water shimmer
      if (this.waterTex) { this.waterTex.offset.x = Math.sin(this.time * 0.4) * 0.06; this.waterTex.offset.y = this.time * 0.015; }
    }

    /* ---------------- per frame ---------------- */
    update(dt) {
      this.time += dt;
      this._applyEnvironment(dt);

      // mist particles
      const m = this.mist;
      if (m && m.mat.opacity > 0.001) {
        m.t += dt;
        const arr = m.geo.attributes.position.array;
        const f = clamp(m.t / 2.6, 0, 1);
        for (let i = 0; i < m.N; i++) {
          const p = m.parts[i];
          const tt = clamp(m.t - p.delay, 0, 3);
          arr[i * 3] = p.x + Math.sin(tt * 1.3 + i) * 0.06;
          arr[i * 3 + 1] = p.y - tt * p.vy * 0.85;
          arr[i * 3 + 2] = p.z + Math.cos(tt * 1.1 + i * 0.7) * 0.05;
        }
        m.geo.attributes.position.needsUpdate = true;
        m.mat.opacity = (1 - f) * 0.7 * (m.active ? 1 : 0);
        m.mat.size = 0.14 + 0.14 * f;
        if (f >= 1) { m.active = 0; m.mat.opacity = 0; }
      }

      // dust motes drifting in lamp light
      const d = this.dust;
      if (d && this.tank) {
        const T = this.tank, arr = d.geo.attributes.position.array;
        for (let i = 0; i < d.N; i++) {
          const s = d.seed[i];
          arr[i * 3] = (s.x - 0.5) * T.W * 0.9 + Math.sin(this.time * 0.14 * s.s + s.p) * 0.35;
          arr[i * 3 + 1] = 0.4 + ((s.y + this.time * 0.012 * s.s) % 1) * (T.H - 0.8);
          arr[i * 3 + 2] = (s.z - 0.5) * T.D * 0.8 + Math.cos(this.time * 0.11 * s.s + s.p) * 0.3;
        }
        d.geo.attributes.position.needsUpdate = true;
        d.pts.material.opacity = 0.12 + 0.36 * this.halPower;
      }

      // condensation fade handled by app
      if (this.condMat && this.condOwnerFade != null) this.condMat.opacity = clamp(this.condOwnerFade, 0, 1) * 0.5;

      // egg wobble baked in setEgg
    }

    /* ---------------- camera ---------------- */
    baseRadius() {
      const T = this.tank; if (!T) return 14;
      const aspect = this.camera.aspect;
      const vFov = this.camera.fov * Math.PI / 180;
      const hHalf = Math.atan(Math.tan(vFov / 2) * aspect);
      const rW = (T.W * 0.5 * 1.06) / Math.tan(hHalf);
      const rH = (T.H * 0.5 * 1.55) / Math.tan(vFov / 2);
      return Math.max(rW, rH);
    }
    updateCamera() {
      const T = this.tank; if (!T) return;
      const r = this.baseRadius() * this.orbit.zoom;
      const yaw = this.orbit.yaw, pitch = this.orbit.pitch;
      const ty = this.orbit.ty;
      const c = this.camera;
      c.position.set(Math.sin(yaw) * r * Math.cos(pitch), ty + Math.sin(pitch) * r, Math.cos(yaw) * r * Math.cos(pitch));
      c.lookAt(0, ty, 0);
      c.updateMatrixWorld();
    }
    orbitDrag(dx, dy) {
      this.orbit.yaw = clamp(this.orbit.yaw - dx * 0.006, -1.45, 1.45);
      this.orbit.pitch = clamp(this.orbit.pitch + dy * 0.004, 0.02, 1.05);
      this.updateCamera();
    }
    zoomBy(f) {
      this.orbit.zoom = clamp(this.orbit.zoom * f, 0.42, 1.5);
      this.updateCamera();
    }
    resetView() { this.orbit.yaw = 0; this.orbit.pitch = 0.27; this.orbit.zoom = 1; this.updateCamera(); }
    setView(yaw, pitch, zoom) { if (yaw != null) this.orbit.yaw = yaw; if (pitch != null) this.orbit.pitch = pitch; if (zoom != null) this.orbit.zoom = zoom; this.updateCamera(); }

    resize() {
      const w = window.innerWidth, h = window.innerHeight;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.fov = h / w > 1.25 ? 46 : 40;
      this.camera.updateProjectionMatrix();
      this.updateCamera();
    }

    project(v) {
      const p = v.clone().project(this.camera);
      const w = window.innerWidth, h = window.innerHeight;
      return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, z: p.z };
    }

    /* ---------------- picking ---------------- */
    setRay(cx, cy) {
      const rect = this.canvas.getBoundingClientRect();
      const nx = ((cx - rect.left) / rect.width) * 2 - 1;
      const ny = -((cy - rect.top) / rect.height) * 2 + 1;
      this.raycaster = this.raycaster || new THREE.Raycaster();
      this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
      return this.raycaster;
    }
    raycast(cx, cy, objects, recursive) {
      const rc = this.setRay(cx, cy);
      return rc.intersectObjects(objects, recursive !== false);
    }
    planePoint(cx, cy, plane) {
      const rc = this.setRay(cx, cy);
      const pt = new V3();
      if (!rc.ray.intersectPlane(plane, pt)) return null;
      return pt;
    }
    groundPoint(cx, cy, y) {
      const pl = new THREE.Plane(new V3(0, 1, 0), -(y || 0));
      const p = this.planePoint(cx, cy, pl);
      if (p) { p.x = clamp(p.x, -this.tank.W / 2, this.tank.W / 2); p.z = clamp(p.z, -this.tank.D / 2, this.tank.D / 2); }
      return p;
    }
    frontPoint(cx, cy, z) {
      const pl = new THREE.Plane(new V3(0, 0, 1), -(z == null ? 0.4 : z));
      return this.planePoint(cx, cy, pl);
    }

    groundY(x, z, rad) {
      let cy = rad;
      const b = this.branch;
      if (b) {
        const cx = clamp(x, b.ax, b.bx);
        const d = Math.hypot(x - cx, z - b.z);
        const R = b.r + rad;
        if (d < R) {
          const k = smooth((R - d) / (R * 0.42));
          const top = b.y + Math.sqrt(Math.max(0, R * R - d * d));
          cy = cy + (top - cy) * k;
        }
      }
      return cy;
    }

    render() { this.renderer.render(this.scene, this.camera); }

    _disposeGroup(g) {
      g.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) { if (m.map && m.map.isCanvasTexture && m.userData._ownTex) m.map.dispose(); }
        }
      });
    }
  }

  BV.World = World;
})();
