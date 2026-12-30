/* 비바리움 키퍼 — App: 저장/성장/급여/핸들링/탈피/꾸미기/열 보기/UI */
(function () {
  const BV = window.BV;
  const V3 = THREE.Vector3;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const $ = (id) => document.getElementById(id);

  const SAVE_KEY = 'bv_keeper_save_v2';
  const GAME_MIN_PER_SEC = 3;      // 게임 1초 = 3분 (하루 = 8분)
  const PHASE_LEN = 150;           // 탈피 전 '블루' 지속(게임 분) ≈ 50초
  const DIGEST_LEN = 240;          // 식후 소화 쿨다운(게임 분) ≈ 80초
  const GROWTH_NEED = 2;           // 탈피를 부르는 급여 횟수

  let save = null;
  let world = null, sound = null, snake3d = null;
  let mode = 'idle';               // idle | feed | handle | decorate | hatch
  let heatOn = false;
  let petting = false;
  let brain = { timer: 4, recoverT: 0 };
  let feed = { active: false, stage: null, t: 0, lastStage: null, type: 'pinky', label: '핑키', weight: 3, pos: new V3(), ptr: null, dur: 2.8 };
  let hatch = { active: false, taps: 0, done: false, stage: 'egg', t: 0, eggX: 0, eggZ: 0 };
  let temps = { warm: 30, cool: 25, basking: 34, humid: 28 };
  let condFade = 0;
  let modalKind = null;
  let lastTS = 0, frameToggle = false, lastActive = 0, lastSave = 0, lastHudPaint = 0, lastPlantSent = -1;
  let drag = null, pointers = new Map(), pinch = null, lastTap = { t: 0, x: 0, y: 0 };
  let modalAnim = null;
  let hintTimer = 0;
  let audioUnlocked = false;

  const adapter = {
    get tankW() { return world && world.tank ? world.tank.W : 6; },
    get tankD() { return world && world.tank ? world.tank.D : 4.2; },
    get branch() { return world ? world.branch : null; },
    groundY(x, z, rad) { return world.groundY(x, z, rad); }
  };

  /* ================= helpers ================= */
  function cur() {
    if (!save || !save.activeId) return null;
    return save.snakes.find(s => s.id === save.activeId) || null;
  }
  function fmtRemain(gameMin) {
    const m = Math.max(0, Math.round(gameMin));
    const h = Math.floor(m / 60), mm = m % 60;
    return h > 0 ? `${h}시간 ${mm}분` : `${mm}분`;
  }
  function hourNow() { return ((save.gameMin % 1440) + 1440) % 1440 / 60; }
  function parseHour(str) { const p = String(str || '0:0').split(':'); return (+p[0]) + (+p[1] || 0) / 60; }
  function inRange(h, a, b) { return a <= b ? (h >= a && h < b) : (h >= a || h < b); }
  function lampEffective() {
    const st = save.settings, h = hourNow();
    const hal = st.halMode === 'on' ? true : st.halMode === 'off' ? false : inRange(h, parseHour(st.halStart), parseHour(st.halEnd));
    const uvb = st.uvbMode === 'on' ? true : st.uvbMode === 'off' ? false : inRange(h, parseHour(st.uvbStart), parseHour(st.uvbEnd));
    return { hal, uvb };
  }
  function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function dist2(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function withJosa(word, a, b) {
    const w = String(word || '');
    if (!w) return w;
    const code = w.charCodeAt(w.length - 1);
    const hangul = code >= 0xAC00 && code <= 0xD7A3;
    const hasFinal = hangul && ((code - 0xAC00) % 28) !== 0;
    return w + (hasFinal ? a : b);
  }

  let toastT = null;
  function toast(msg, ms) {
    const el = $('toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('show'), ms || 2300);
  }

  /* ================= save ================= */
  function defaultSettings() {
    return { halMode: 'on', uvbMode: 'on', halStart: '07:00', halEnd: '19:00', uvbStart: '08:00', uvbEnd: '18:00', sound: true };
  }
  function loadSave() {
    let s = null;
    try { const raw = localStorage.getItem(SAVE_KEY); if (raw) s = JSON.parse(raw); } catch (e) { s = null; }
    if (!s || !s.snakes) {
      const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
      s = { v: 2, snakes: [], activeId: null, gameMin: nowMin, savedAtReal: Date.now(), settings: defaultSettings() };
    }
    s.settings = Object.assign(defaultSettings(), s.settings || {});
    if (!s.snakes) s.snakes = [];
    // offline time (cap 10 min real)
    const dtReal = clamp((Date.now() - (s.savedAtReal || Date.now())) / 1000, 0, 600);
    s.gameMin = (s.gameMin || 0) + dtReal * GAME_MIN_PER_SEC;
    for (const sn of s.snakes) {
      sn.env = Object.assign({ mist: 0.5, plant: 0.85, water: 0.9, shedPos: null, dirt: [], dirtDone: true }, sn.env || {});
      sn.feeds = sn.feeds || []; sn.sheds = sn.sheds || [];
      sn.growthLog = sn.growthLog || [{ g: sn.birthG || s.gameMin, cm: sn.lengthCm }];
      sn.decor = sn.decor || {};
      sn.tank = BV.tankForLength(sn.lengthCm);
      if (sn.shedPhase == null) sn.shedPhase = 'normal';
      if (sn.bulgeAmp == null) sn.bulgeAmp = 0;
      if (sn.fleckFade == null) sn.fleckFade = 1;
    }
    save = s;
  }
  function saveState() {
    if (!save) return;
    save.savedAtReal = Date.now();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
    lastSave = performance.now();
  }

  /* ================= snake loading ================= */
  function hideAnchor(which) {
    const it = world.decor[which];
    return { x: it.x, z: it.z - 0.04, y: 0, lift: 0.03 };
  }
  function rockAnchor() {
    const rk = world.decor.rock;
    return { x: rk.x + 0.05, z: rk.z, y: 0.28, lift: 0.3 };
  }
  function branchAnchor(x) {
    const b = world.branch; if (!b) return null;
    const minX = b.ax + (b.bx - b.ax) * 0.32, maxX = b.ax + (b.bx - b.ax) * 0.68;
    return { x: x != null ? clamp(x, minX, maxX) : rnd(minX, maxX) };
  }
  function randomFloorSpot() {
    const T = world.tank, rk = world.decor.rock, h1 = world.decor.warmHide, h2 = world.decor.humidHide, wtr = world.decor.water;
    for (let k = 0; k < 12; k++) {
      const x = rnd(-T.W / 2 + 0.8, T.W / 2 - 0.8), z = rnd(-T.D / 2 + 0.6, T.D / 2 - 0.5);
      let ok = true;
      for (const o of [rk, h1, h2, wtr]) { if (Math.hypot(x - o.x, z - o.z) < 0.95) { ok = false; break; } }
      if (ok) return { x: x, z: z };
    }
    return { x: 0, z: 0.3 };
  }

  function snapTemps() {
    const s = cur(); if (!s) return;
    const T = BV.SPECIES[s.sp].temp, lamps = lampEffective();
    const target = lamps.hal
      ? { warm: T.warm, basking: T.warm + 4.2, cool: T.cool, humid: T.cool + 3.5 }
      : { warm: T.cool - 0.8, basking: T.cool + 0.4, cool: T.cool - 1.5, humid: T.cool + 1.0 };
    temps = Object.assign({}, target);
    world.setTemps(temps);
  }

  function installSnake(s) {
    if (snake3d) { snake3d.dispose(); snake3d = null; }
    const sp = BV.SPECIES[s.sp];
    const tankId = BV.tankForLength(s.lengthCm);
    const prevId = s.tank, prevT = prevId ? BV.TANK[prevId] : null;
    s.tank = tankId;
    world.setTankSize(tankId);
    if (prevT && prevId !== tankId) {
      const rw = world.tank.W / prevT.W, rd = world.tank.D / prevT.D;
      for (const id in s.decor) { s.decor[id].x = +(s.decor[id].x * rw).toFixed(2); s.decor[id].z = +(s.decor[id].z * rd).toFixed(2); }
    }
    world.layoutDecor(s.decor);
    s.decor = world.decorSnapshot();

    const sn = new BV.Snake(s.sp, s.morph, { lengthCm: s.lengthCm, fleckFade: s.fleckFade, world: adapter, spawn: new V3(0, 0, 0.6) });
    world.snakeRoot.add(sn.bodyMesh);
    world.snakeRoot.add(sn.headGroup);
    snake3d = sn;
    if (s.shedPhase === 'blue') {
      const k = clamp((save.gameMin - s.shedStartG) / 18, 0.05, 1);
      sn.setInBlue(k);
    } else sn.setInBlue(0);
    sn.setBulge(s.bulgeAmp || 0, s.bulgePos || 0.12);

    // props
    if (s.env.shedPos) world.setShedProp(true, s.lengthCm, new V3(s.env.shedPos.x, 0.02, s.env.shedPos.z));
    else world.setShedProp(false);
    world.setDroppings(s.env.dirt || []);
    world.setPlantHealth(s.env.plant);
    lastPlantSent = s.env.plant;
    updateWaterVisual();

    // initial pose
    const lamps = lampEffective();
    if (s.shedPhase === 'blue') sn.setPose('hide', hideAnchor('humidHide'));
    else if (save.gameMin < s.digestUntil && s.bulgeAmp > 0.05) sn.setPose('hide', hideAnchor('warmHide'));
    else if (sp.arboreal && world.branch) sn.setPose('branch', branchAnchor());
    else if (lamps.hal) sn.setPose('bask', rockAnchor());
    else sn.setPose('coil', randomFloorSpot());

    brain = { timer: 3 + Math.random() * 2, recoverT: 0 };
    feed.active = false; feed.stage = null; petting = false; mode = 'idle';
    world.setDoor(false);
    world.setTongs(false); world.setPrey(null, false);
    world.setEgg({ visible: false });
    snapTemps();
  }

  function updateWaterVisual() {
    const s = cur(); if (!s || !world.waterMesh) return;
    const w = clamp(s.env.water, 0, 1);
    world.waterMesh.position.y = 0.055 + 0.075 * w;
    const k = 0.5 + 0.5 * w;
    world.waterMesh.scale.set(k, k, 1);
  }

  function setActive(id, skipHatch) {
    save.activeId = id;
    const s = cur(); if (!s) return;
    installSnake(s);
    if (!skipHatch && s.pendingHatch) { s.pendingHatch = false; startHatch(s); }
    saveState();
    updateHud(true);
  }

  /* ================= adopt ================= */
  function adoptSnake(spId, morph, name) {
    const sp = BV.SPECIES[spId];
    const s = {
      id: 's' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36),
      sp: spId, morph: morph || 'classic', name: (name || '').trim() || sp.nickname,
      birthG: Math.round(save.gameMin), lengthCm: sp.growth.hatchCm, weightG: sp.growth.startG,
      trust: 55, growthPts: 0, feeds: [], sheds: [], fleckFade: 1,
      lastFedG: Math.round(save.gameMin) - 120, digestUntil: 0,
      shedPhase: 'normal', shedStartG: 0, blueAtG: 0,
      bulgeAmp: 0, bulgeInitAmp: 0, bulgePos: 0.12,
      growthLog: [{ g: Math.round(save.gameMin), cm: sp.growth.hatchCm }],
      env: { mist: sp.temp.humid > 65 ? 0.8 : 0.5, plant: 0.85, water: 0.92, shedPos: null, dirt: [], dirtDone: true },
      decor: {}, tank: 'S', pendingHatch: true
    };
    save.snakes.push(s);
    save.activeId = s.id;
    installSnake(s);
    startHatch(s);
    saveState();
    updateHud(true);
    return s;
  }

  /* ================= egg hatch ================= */
  function startHatch(s) {
    mode = 'hatch';
    const T = world.tank;
    hatch = { active: true, taps: 0, done: false, stage: 'egg', t: 0, eggX: 0, eggZ: T.D * 0.06 };
    world.setEgg({ visible: true, x: hatch.eggX, z: hatch.eggZ, crack: 0, open: 0, wobble: 0 });
    if (snake3d) { snake3d.setVisible(false); }
    pushSubbar(); updateDock();
  }
  function tapEgg() {
    if (mode !== 'hatch' || !hatch.active || hatch.done) return;
    hatch.taps++;
    world.setEgg({ visible: true, x: hatch.eggX, z: hatch.eggZ, crack: Math.min(1, hatch.taps / 3), open: 0, wobble: 1 });
    sound.tap(); vibrate(10);
    if (hatch.taps >= 3) hatchDone();
    else { toast(`톡톡! 알에 금이 가고 있어요 (${hatch.taps}/3)`, 1400); pushSubbar(); }
  }
  function hatchDone() {
    if (hatch.done) return;
    hatch.done = true; hatch.stage = 'emerge'; hatch.t = 0;
    sound.chime(); vibrate(20);
    world.setEgg({ visible: true, x: hatch.eggX, z: hatch.eggZ, crack: 1, open: 0.001, wobble: 0 });
    if (snake3d) {
      snake3d.setVisible(true);
      snake3d.setPose('coil', { x: hatch.eggX, z: hatch.eggZ, lift: 0.3 });
      snake3d.setJaw(0.15);
    }
    pushSubbar();
  }
  function finishHatch() {
    const s = cur();
    world.setEgg({ visible: false });
    hatch.active = false; mode = 'idle';
    if (snake3d) { snake3d.setJaw(0); snake3d.setPose('coil', { x: hatch.eggX, z: hatch.eggZ, lift: 0.26 }); }
    brain.timer = 3.5;
    sound.chime();
    if (s) toast(`${withJosa(s.name, '이', '가')} 알에서 깨어났어요! 잘 부탁해요 🐣`, 3200);
    pushSubbar(); updateDock(); saveState();
  }
  function skipHatch() {
    if (mode !== 'hatch' || !hatch.active) return;
    if (!hatch.done) hatchDone();
    hatch.t = 10;
  }
  function updateHatch(dt) {
    if (mode !== 'hatch' || !hatch.active) return;
    if (hatch.stage === 'egg') {
      // peek: head poking out of the egg
      if (snake3d) {
        const ep = world.eggPos();
        snake3d.bodyMesh.visible = false;
        snake3d.headGroup.visible = true;
        snake3d.headGroup.position.set(ep.x, ep.y + 0.14 + Math.sin(world.time * 2.4) * 0.008, ep.z);
        snake3d.headGroup.rotation.set(-0.95, 0.55 + Math.sin(world.time * 0.9) * 0.06, 0.15);
        snake3d.headGroup.scale.setScalar(snake3d.headScale * 0.82);
      }
    } else if (hatch.stage === 'emerge') {
      hatch.t += dt;
      const open = clamp(hatch.t / 0.7, 0, 1);
      world.setEgg({ visible: true, x: hatch.eggX, z: hatch.eggZ, crack: 1, open: open, wobble: 0 });
      if (hatch.t > 1.3) finishHatch();
    }
  }

  /* ================= feeding ================= */
  function startFeed() {
    if (mode !== 'idle' || !cur() || !snake3d) return;
    const s = cur(), sp = BV.SPECIES[s.sp];
    if (save.gameMin < s.digestUntil) { toast(`아직 소화 중이에요 — ${fmtRemain(s.digestUntil - save.gameMin)} 후에 급여할 수 있어요.`); return; }
    if (s.shedPhase === 'blue') { toast('탈피 전 블루 시기에는 먹이를 거부해요. 탈피가 끝난 뒤에 주세요.'); return; }
    if (snake3d.isMoving()) snake3d.stopMove();
    const prey = BV.preyForLength(sp, s.lengthCm);
    mode = 'feed'; petting = false;
    feed.active = true; feed.stage = 'aim'; feed.lastStage = null; feed.t = 0;
    feed.type = prey[0]; feed.label = prey[1]; feed.weight = prey[2];
    const T = world.tank;
    feed.pos.set(T.W * 0.26, T.H * 0.42, 0.42); feed.ptr = null;
    snake3d.lookAtWorld(null); snake3d.setExcite(0.3);
    world.setTongs(true, feed.pos.clone().add(new V3(0, 0.02, 0.06)));
    world.setPrey(feed.type, true, feed.pos, 1);
    sound.flick();
    pushSubbar(); updateDock();
  }
  function onFeedPointer(cx, cy) {
    if (mode !== 'feed' || !feed.active || feed.stage !== 'aim') return;
    const T = world.tank;
    const p = world.frontPoint(cx, cy, 0.42);
    if (!p) return;
    p.x = clamp(p.x, -T.W / 2 + 0.35, T.W / 2 - 0.35);
    p.y = clamp(p.y, 0.3, T.H - 0.7);
    p.z = 0.42;
    feed.ptr = p;
  }
  function onBite() {
    const sn = snake3d; if (!sn) return;
    feed.stage = 'bite'; feed.t = 0;
    const h = sn.spine[0];
    feed.pos.set(h.x, 0.14, h.z + 0.12);
    feed.pos.x = clamp(feed.pos.x, -world.tank.W / 2 + 0.3, world.tank.W / 2 - 0.3);
    feed.pos.z = clamp(feed.pos.z, -world.tank.D / 2 + 0.3, world.tank.D / 2 - 0.3);
    world.setTongs(false);
    world.setPrey(feed.type, true, feed.pos, 1);
    sn.setJaw(0.12); sn.setExcite(1);
    sound.eat(); vibrate(18);
  }
  function finishFeed() {
    const s = cur(), sn = snake3d; if (!s || !sn) return;
    world.setPrey(feed.type, false); world.setTongs(false);
    sn.setJaw(0); sn.setExcite(0); sn.lookAtWorld(null);
    const ampMap = { pinky: 0.55, fuzzy: 0.78, mouse: 1.0, rat: 1.25 };
    const amp = ampMap[feed.type] || 0.8;
    s.bulgeAmp = amp; s.bulgeInitAmp = amp; s.bulgePos = 0.12;
    sn.setBulge(amp, s.bulgePos);
    s.lastFedG = Math.round(save.gameMin);
    s.digestUntil = Math.round(save.gameMin) + DIGEST_LEN;
    s.feeds.push({ g: Math.round(save.gameMin), prey: feed.label });
    s.weightG = +(s.weightG + feed.weight * 0.78).toFixed(1);
    s.trust = clamp(s.trust + 4, 0, 100);
    s.growthPts = (s.growthPts || 0) + 1;
    s.env.dirtDone = false;
    feed.active = false; feed.stage = null; mode = 'idle';
    pushSubbar(); updateDock(); sound.chime();
    toast(`${withJosa(s.name, '이', '가')} ${withJosa(feed.label, '을', '를')} 맛있게 먹었어요! 이제 따뜻한 은신처에서 소화해요.`, 3000);
    const h = hideAnchor('warmHide');
    sn.moveTo(h.x, h.z, { speed: Math.max(0.55, sn.lenU * 0.2), arriveR: 0.42, turnRate: 4.5, onArrive: () => { if (snake3d !== sn) return; sn.setPose('hide', hideAnchor('warmHide')); } });
    brain.timer = 8;
    if (s.shedPhase === 'normal' && s.growthPts >= GROWTH_NEED) s.blueAtG = Math.round(save.gameMin) + 150;
    saveState();
  }
  function cancelFeed() {
    if (mode !== 'feed') return;
    world.setPrey(feed.type, false); world.setTongs(false);
    if (snake3d) {
      const wasMoving = snake3d.isMoving();
      snake3d.setJaw(0); snake3d.setExcite(0); snake3d.lookAtWorld(null);
      if (wasMoving) { snake3d.stopMove(); const h = snake3d.spine[0]; snake3d.setPose('coil', { x: h.x, z: h.z }); }
    }
    feed.active = false; feed.stage = null; mode = 'idle';
    pushSubbar(); updateDock();
  }
  function skipSwallow() {
    if (mode === 'feed' && feed.stage === 'swallow') finishFeed();
  }
  function updateFeed(dt) {
    if (mode !== 'feed' || !feed.active || !snake3d) return;
    const sn = snake3d;
    feed.t += dt;
    if (feed.stage !== feed.lastStage) { feed.lastStage = feed.stage; pushSubbar(); }
    if (feed.stage === 'aim') {
      if (feed.ptr) feed.pos.lerp(feed.ptr, 1 - Math.exp(-14 * dt));
      const p = feed.pos.clone(); p.y += Math.sin(world.time * 4.2) * 0.03;
      world.setPrey(feed.type, true, p, 1);
      world.setTongs(true, p.clone().add(new V3(0, 0.02, 0.06)));
      sn.lookAtWorld(p, 0.3);
      const dist = sn.spine[0].distanceTo(p);
      const range = Math.max(1.0, sn.lenU * 0.2);
      if (dist < range && feed.t > 0.45) {
        feed.stage = 'notice'; feed.t = 0; sn.setExcite(1); sn.lookAtWorld(p, 1); sn.flickTongue(true); sound.flick();
      }
    } else if (feed.stage === 'notice') {
      const p = feed.pos.clone(); p.y += Math.sin(world.time * 4.2) * 0.03;
      world.setPrey(feed.type, true, p, 1);
      world.setTongs(true, p.clone().add(new V3(0, 0.02, 0.06)));
      sn.lookAtWorld(p, 1);
      if (Math.random() < dt * 5) sn.flickTongue(true);
      if (feed.t > 0.8) {
        feed.stage = 'strike'; feed.t = 0; feed.lastStage = 'notice';
        sn.lookAtWorld(null); sn.setJaw(0.9);
        sn.moveTo(feed.pos.x, feed.pos.z, { speed: Math.max(4.8, sn.lenU * 1.0), arriveR: Math.max(0.32, sn.maxR * 2.1), turnRate: 12, onArrive: onBite });
      }
    } else if (feed.stage === 'strike') {
      if (feed.t > 2.6 && sn.isMoving()) { sn.stopMove(); onBite(); }
    } else if (feed.stage === 'bite') {
      if (feed.t > 0.55) {
        feed.stage = 'coil'; feed.t = 0;
        const h = sn.spine[0];
        sn.setPose('coil', { x: h.x, z: h.z, lift: 0.06 });
        sn.setJaw(0.05);
      }
    } else if (feed.stage === 'coil') {
      if (feed.t > 1.3) { feed.stage = 'swallow'; feed.t = 0; feed.dur = 2.7; sn.setPose('coil', { x: feed.pos.x, z: feed.pos.z, lift: 0.08 }); }
    } else if (feed.stage === 'swallow') {
      const k = clamp(feed.t / feed.dur, 0, 1);
      const h = sn.spine[0];
      const p = feed.pos.clone().lerp(h, k);
      p.y = 0.14 + 0.2 * k;
      world.setPrey(feed.type, k < 0.97, p, Math.max(0.05, 1 - 0.94 * k));
      sn.setJaw(0.3 + 0.35 * Math.abs(Math.sin(feed.t * 9)));
      if (Math.random() < dt * 2.2) sound.swallow();
      if (k >= 1) finishFeed();
    }
  }

  /* ================= handling ================= */
  function startHandle() {
    if (mode !== 'idle' || !cur() || !snake3d) return;
    const s = cur();
    if (save.gameMin < s.digestUntil && (s.bulgeAmp || 0) > 0.05) { toast(`소화 중이에요 — 식사 후 ${fmtRemain(s.digestUntil - save.gameMin)} 동안은 다루지 않아요.`); return; }
    if (s.shedPhase === 'blue') { toast(`탈피 전 '블루' 시기예요 — ${fmtRemain(s.shedStartG + PHASE_LEN - save.gameMin)} 후 탈피가 끝나면 다뤄 주세요.`); return; }
    if (snake3d.isMoving()) snake3d.stopMove();
    mode = 'handle'; petting = true; brain.timer = 8;
    world.setDoor(true); sound.tap();
    toast('유리문이 열렸어요. 뱀을 살살 쓰다듬어 보세요 🤲', 2200);
    pushSubbar(); updateDock();
  }
  function exitHandle() {
    if (mode !== 'handle') return;
    mode = 'idle'; petting = false; world.setDoor(false);
    pushSubbar(); updateDock(); saveState();
  }
  function petStroke(cx, cy, dx, dy) {
    const s = cur(); if (!s || !snake3d) return;
    const hits = world.raycast(cx, cy, [snake3d.bodyMesh, snake3d.headGroup], true);
    if (!hits.length) return;
    const step = Math.hypot(dx, dy);
    drag.petAcc = (drag.petAcc || 0) + step;
    if (drag.petAcc > 26) {
      drag.petAcc = 0;
      s.trust = clamp(s.trust + 0.9, 0, 100);
      sound.heart(); vibrate(6);
      spawnHeart(cx, cy);
      // calm down defensive postures
      if (snake3d.pose === 'ball' || snake3d.pose === 'dead' || snake3d.pose === 'scoil') {
        const h = snake3d.spine[0];
        snake3d.tongueLimp = false; snake3d.setJaw(0);
        snake3d.setPose('coil', { x: h.x, z: h.z });
      }
    }
  }
  function spawnHeart(x, y) {
    const el = document.createElement('div');
    el.className = 'fx-heart'; el.textContent = ['💛', '💚', '💙', '✨'][(Math.random() * 4) | 0];
    el.style.left = x + 'px'; el.style.top = y + 'px';
    $('floatFx').appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }
  function weightCompare(g) {
    if (g < 6) return '깃털처럼 가벼워요';
    if (g < 15) return '동전 2~3개 정도';
    if (g < 40) return '계란 1개보다 가벼워요';
    if (g < 70) return '계란 1개 정도';
    if (g < 200) return '사과 반 개 정도';
    if (g < 500) return '사과 한 개 정도';
    if (g < 1000) return '바나나 한 송이 정도';
    if (g < 2000) return '생수 500ml 두 병 정도';
    return '아령 2kg 정도';
  }
  function showWeigh() {
    const s = cur(); if (!s) return;
    const target = s.weightG;
    openModal(`
      <div class="sheet-head"><div class="sheet-title">⚖️ 무게 재기</div><button class="sheet-close" data-close>✕</button></div>
      <div class="scale-lcd"><small>DIGITAL SCALE · 0.1g</small><span class="num" id="weighNum">0.0</span><span class="unit">g</span></div>
      <div class="mood-box"><small>체중 비교</small><span id="weighCmp">측정 중…</span></div>
      <button class="btn-main" data-close>확인</button>`, 'weigh');
    const num = $('weighNum'), cmp = $('weighCmp');
    const t0 = performance.now(), dur = 1100;
    modalAnim = () => {
      const k = clamp((performance.now() - t0) / dur, 0, 1);
      const v = target * (1 - Math.pow(1 - k, 3));
      num.textContent = v.toFixed(1);
      if (k >= 1) { cmp.textContent = `${weightCompare(target)} (${target.toFixed(1)}g)`; modalAnim = null; sound.chime(); }
    };
    s.trust = clamp(s.trust + 1, 0, 100);
    saveState();
  }

  /* ================= startle ================= */
  function startleSpecies() {
    if (mode !== 'idle' || !snake3d || !cur()) return;
    const s = cur(), sp = BV.SPECIES[s.sp], sn = snake3d;
    if (sn.isMoving()) sn.stopMove();
    const h = sn.spine[0]; const A = { x: h.x, z: h.z };
    let msg = '';
    switch (sp.startle) {
      case 'rattle': sn.setPose('coil', A); sn.startle('rattle'); msg = '콘스네이크가 꼬리를 짤랑짤랑 흔들며 경계해요!'; break;
      case 'ball': sn.setPose('ball', A); msg = '볼파이톤이 공처럼 꼭 말려 들어갔어요!'; break;
      case 'playdead': sn.setPose('dead', A); sn.setJaw(0.35); sn.tongueLimp = true; msg = '호그노즈가 배를 보이고 죽은 척 연기를 시작했어요!'; break;
      case 'scoil': sn.setPose('scoil', { x: h.x, z: h.z, dir: 0, lift: 0.5 }); msg = 'S자 경고 자세를 취했어요. 천천히 물러나 주세요.'; break;
      case 'musk': sn.setPose('scoil', { x: h.x, z: h.z, dir: 0, lift: 0.36 }); msg = '블랙 킹스네이크가 몸을 세우고 경고해요!'; break;
      case 'hiss': sn.setPose('scoil', { x: h.x, z: h.z, dir: 0, lift: 0.42 }); sn.setJaw(0.25); msg = 'IMG 보아가 숨을 내쉬며 낮게 경고해요!'; break;
    }
    s.trust = clamp(s.trust - 2, 0, 100);
    brain.recoverT = 4.2; brain.timer = 2;
    sound.tap(); vibrate(25);
    toast(msg, 2600);
  }

  /* ================= shed / growth ================= */
  function beginBlue(s) {
    s.shedPhase = 'blue'; s.shedStartG = Math.round(save.gameMin);
    sound.shed();
    toast(`탈피 전 '블루' 시기예요 — 눈이 뿌옇게 흐려지고 몸빛이 탁해져요 🩶`, 2800);
    brain.timer = 0.5;
    if (snake3d) snake3d.setExcite(0);
  }
  function finishShed(s) {
    const sp = BV.SPECIES[s.sp];
    s.shedPhase = 'normal'; s.growthPts = 0; s.blueAtG = 0;
    s.lengthCm = Math.min(sp.growth.adultCm, +(s.lengthCm * sp.growth.growthPerShed + 0.3).toFixed(1));
    s.weightG = +(s.weightG * 1.06 + 0.4).toFixed(1);
    if (sp.chinFleck) s.fleckFade = Math.max(0.15, +(s.fleckFade - 0.28).toFixed(2));
    if (snake3d) {
      snake3d.setInBlue(0); snake3d.setLength(s.lengthCm);
      if (sp.chinFleck) snake3d.setFleckFade(s.fleckFade);
    }
    sound.shed(); sound.chime();
    const spot = randomFloorSpot();
    s.env.shedPos = { x: +spot.x.toFixed(2), z: +spot.z.toFixed(2) };
    world.setShedProp(true, s.lengthCm, new V3(spot.x, 0.02, spot.z));
    toast('탈피 완료! 바닥에 남은 탈피 껍질을 탭해서 길이를 측정해 보세요 ✨', 3200);
    const needTank = BV.tankForLength(s.lengthCm);
    if (needTank !== s.tank) {
      toast(`사육장이 ${needTank} 사이즈로 업그레이드되었어요! 🎉`, 3400);
      installSnake(s);
      world.setShedProp(true, s.lengthCm, new V3(spot.x, 0.02, spot.z));
    }
    saveState();
  }
  function collectShed() {
    const s = cur(); if (!s || !s.env.shedPos) return;
    s.env.shedPos = null; world.setShedProp(false);
    s.sheds.push({ g: Math.round(save.gameMin), cm: s.lengthCm });
    s.growthLog.push({ g: Math.round(save.gameMin), cm: s.lengthCm });
    s.trust = clamp(s.trust + 3, 0, 100);
    sound.shed(); sound.chime(); vibrate(10);
    const sp = BV.SPECIES[s.sp];
    toast(`탈피 껍질 측정 완료! ${sp.name}의 몸길이 ${s.lengthCm.toFixed(1)}cm — 쑥 자랐어요!`, 3200);
    saveState(); updateHud(true);
  }

  /* ================= brain ================= */
  function think(dt) {
    if (!snake3d || !cur()) return;
    if (brain.paused) return;
    const s = cur(), sn = snake3d, sp = BV.SPECIES[s.sp];
    if (brain.recoverT > 0) {
      brain.recoverT -= dt;
      if (brain.recoverT <= 0) {
        sn.tongueLimp = false; sn.setJaw(0);
        const h = sn.spine[0]; sn.setPose('coil', { x: h.x, z: h.z });
        brain.timer = 3;
      }
      return;
    }
    if (mode !== 'idle') return;
    if (sn.mode === 'move') return;
    brain.timer -= dt;
    if (brain.timer > 0) return;
    if (save.gameMin < s.digestUntil) { sn.setPose('hide', hideAnchor('warmHide')); brain.timer = 8 + Math.random() * 4; return; }
    if (s.shedPhase === 'blue') { sn.setPose('hide', hideAnchor('humidHide')); brain.timer = 10 + Math.random() * 4; return; }
    const lamps = lampEffective();
    const hungry = (save.gameMin - s.lastFedG) > sp.growth.feedEvery * 1.1;
    const opts = [];
    if (sp.arboreal && world.branch) opts.push(['branch', 46]);
    if (lamps.hal) opts.push(['bask', 22]);
    opts.push(['hide', 14]);
    opts.push(['coil', 10]);
    opts.push(['roam', hungry ? 44 : 22]);
    let sum = 0; for (const o of opts) sum += o[1];
    let r = Math.random() * sum, pick = 'coil';
    for (const o of opts) { r -= o[1]; if (r <= 0) { pick = o[0]; break; } }
    if (pick === 'branch') { sn.setPose('branch', branchAnchor()); brain.timer = 11 + Math.random() * 8; }
    else if (pick === 'bask') { sn.setPose('bask', rockAnchor()); brain.timer = 10 + Math.random() * 8; }
    else if (pick === 'hide') { sn.setPose('hide', hideAnchor(s.env.mist > 0.55 ? 'humidHide' : 'warmHide')); brain.timer = 10 + Math.random() * 8; }
    else if (pick === 'coil') { sn.setPose('coil', randomFloorSpot()); brain.timer = 8 + Math.random() * 7; }
    else {
      const T = world.tank;
      const spot = (hungry && Math.random() < 0.6) ? { x: rnd(-T.W * 0.25, T.W * 0.25), z: T.D * 0.26 } : randomFloorSpot();
      brain.timer = 7;
      sn.moveTo(spot.x, spot.z, {
        speed: 0.45 + sn.lenU * 0.05,
        onArrive: () => {
          if (mode !== 'idle' || snake3d !== sn) return;
          sn.setPose('coil', { x: sn.spine[0].x, z: sn.spine[0].z });
          brain.timer = 6 + Math.random() * 5;
        }
      });
    }
  }

  /* ================= environment ================= */
  function updateEnvironment(dt) {
    const s = cur(); if (!s) return;
    const sp = BV.SPECIES[s.sp];
    s.env.mist = Math.max(0, s.env.mist - dt * 0.0045);
    s.env.plant = Math.max(0, s.env.plant - dt * 0.0022);
    s.env.water = Math.max(0, s.env.water - dt * 0.0016);

    // condensation fade
    if (condFade > 0) { condFade = Math.max(0, condFade - dt * 0.07); }
    world.setCondensation(condFade);

    if (Math.abs(s.env.plant - lastPlantSent) > 0.01) { world.setPlantHealth(s.env.plant); lastPlantSent = s.env.plant; }
    updateWaterVisual();

    const lamps = lampEffective();
    world.setLamps(lamps.hal, lamps.uvb);
    world.setHour(hourNow());

    // temperature model
    const T = sp.temp;
    const target = lamps.hal
      ? { warm: T.warm, basking: T.warm + 4.2, cool: T.cool, humid: T.cool + 3.5 }
      : { warm: T.cool - 0.8, basking: T.cool + 0.4, cool: T.cool - 1.5, humid: T.cool + 1.0 };
    const kt = 1 - Math.exp(-dt * 0.45);
    temps.warm += (target.warm - temps.warm) * kt;
    temps.basking += (target.basking - temps.basking) * kt;
    temps.cool += (target.cool - temps.cool) * kt;
    temps.humid += (target.humid - temps.humid) * kt;
    world.setTemps(temps);

    // bulge digestion
    if (s.bulgeAmp > 0) {
      const rate = (s.bulgeInitAmp || 0.6) / ((DIGEST_LEN / GAME_MIN_PER_SEC) * 1.6);
      s.bulgeAmp = Math.max(0, s.bulgeAmp - dt * rate);
      if (s.bulgeAmp <= 0.001) {
        s.bulgeAmp = 0;
        if (!s.env.dirtDone) {
          s.env.dirtDone = true;
          if (s.env.dirt.length < 3) { const p = randomFloorSpot(); s.env.dirt.push({ x: +p.x.toFixed(2), z: +p.z.toFixed(2) }); world.setDroppings(s.env.dirt); }
        }
      }
      if (snake3d) snake3d.setBulge(s.bulgeAmp, s.bulgePos);
    }

    // shed phases
    if (s.shedPhase === 'blue') {
      const el = save.gameMin - s.shedStartG;
      if (snake3d) snake3d.setInBlue(clamp(el / 18, 0, 1));
      if (el >= PHASE_LEN) finishShed(s);
    } else if (s.shedPhase === 'normal' && s.blueAtG && save.gameMin >= s.blueAtG) {
      beginBlue(s);
    }
  }
  function humidityNow() {
    const s = cur(); if (!s) return 50;
    const sp = BV.SPECIES[s.sp];
    return clamp(Math.round((sp.temp.humid - 22) + 45 * s.env.mist), 22, 95);
  }
  function mistNow() {
    const s = cur(); if (!s) return;
    s.env.mist = clamp(s.env.mist + 0.42, 0, 1);
    s.env.plant = clamp(s.env.plant + 0.25, 0, 1);
    condFade = 1; world.triggerMist(); sound.mist(); vibrate(12);
    toast('분무 완료! 습도가 올라가고 유리문에 물방울이 맺혔어요 💦', 1900);
    saveState();
  }
  function refillWater() {
    const s = cur(); if (!s) return;
    s.env.water = 1; updateWaterVisual(); sound.water();
    toast('물그릇을 맑은 물로 가득 채웠어요 🥣', 1800); saveState();
  }
  function cleanDirt(idx) {
    const s = cur(); if (!s) return;
    s.env.dirt.splice(idx, 1); world.setDroppings(s.env.dirt);
    s.trust = clamp(s.trust + 1, 0, 100);
    sound.tap(); toast('배설물을 깔끔하게 치웠어요 ✨', 1500); saveState();
  }

  /* ================= decorating ================= */
  function startDecorate() {
    if (mode !== 'idle' || !cur()) return;
    if (snake3d && snake3d.isMoving()) snake3d.stopMove();
    mode = 'decorate'; petting = false;
    toast('소품을 끌어서 원하는 자리에 놓아 보세요 🪴', 2200);
    pushSubbar(); updateDock();
  }
  function endDecorate() {
    if (mode !== 'decorate') return;
    const s = cur(); if (s) s.decor = world.decorSnapshot();
    mode = 'idle'; saveState();
    toast('배치를 저장했어요', 1500);
    pushSubbar(); updateDock();
  }
  function resetDecor() {
    world.resetDecor();
    const s = cur(); if (s) { s.decor = world.decorSnapshot(); saveState(); }
    toast('소품을 기본 배치로 되돌렸어요', 1600);
  }

  /* ================= heat ================= */
  function toggleHeat() {
    heatOn = !heatOn;
    world.setHeat(heatOn);
    $('heatLabels').classList.toggle('hidden', !heatOn);
    pushSubbar(); updateDock();
    if (heatOn) toast('열 보기 ON — 왼쪽이 따뜻하고 오른쪽이 시원해요 🌡️', 1900);
  }
  function buildHeatLabels() {
    const box = $('heatLabels');
    box.innerHTML = '';
    const pts = world.heatPoints();
    for (const p of pts) {
      const el = document.createElement('div');
      el.className = 'heat-label'; el.dataset.id = p.id;
      box.appendChild(el);
    }
  }
  function updateHeatLabels() {
    if (!heatOn) return;
    const pts = world.heatPoints();
    const box = $('heatLabels').children;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], el = box[i]; if (!el) continue;
      const pr = world.project(p.v);
      el.style.left = pr.x + 'px'; el.style.top = pr.y + 'px';
      const key = p.key;
      const val = temps[key] != null ? temps[key] : p.temp;
      let extra = '';
      if (key === 'humid') extra = '<i>습도 ' + humidityNow() + '%</i>';
      el.innerHTML = p.label + '<b>' + val.toFixed(1) + '°C</b>' + extra;
      el.style.opacity = (pr.z < 1 ? 1 : 0);
    }
  }

  /* ================= modal ================= */
  function openModal(html, kind) {
    modalKind = kind || null;
    $('modalSheet').innerHTML = '<div class="sheet-grab"></div>' + html;
    $('modalRoot').classList.remove('hidden');
    $('modalSheet').scrollTop = 0;
  }
  function closeModal() {
    $('modalRoot').classList.add('hidden');
    $('modalSheet').innerHTML = '';
    modalKind = null; modalAnim = null;
  }
  function bodyLanguage(s) {
    const sn = snake3d; if (!sn) return '조용히 쉬고 있어요.';
    if (mode === 'feed') return '먹이 냄새를 맡고 집게를 노려보고 있어요!';
    if (mode === 'handle' && petting) return '손길을 타고 편안해 보여요.';
    if (save.gameMin < s.digestUntil) return '따뜻한 은신처에서 소화 중이에요. 건드리지 말고 쉬게 해 주세요.';
    if (s.shedPhase === 'blue') return '눈이 뿌옇게 흐린 탈피 전 블루 시기예요. 몸이 예민하니 쉬게 해 주세요.';
    if (sn.pose === 'bask') return '바스킹 중 — 따뜻한 돌 위에서 몸을 펴고 일광욕을 즐기고 있어요.';
    if (sn.pose === 'branch') return '나뭇가지 위에 안장처럼 몸을 얹고 여유롭게 쉬고 있어요.';
    if (sn.pose === 'hide') return '은신처 안에서 포근하게 몸을 감고 쉬고 있어요.';
    if (sn.pose === 'coil') return '바닥에 둥글게 몸을 말고 편안히 쉬고 있어요.';
    if (sn.pose === 'scoil') return 'S자 경고 자세 — 조금 예민해져 있어요. 잠시 기다려 주세요.';
    if (sn.pose === 'ball') return '공처럼 꼭 말려 들어갔어요. 겁이 난 것 같아요.';
    if (sn.pose === 'dead') return '배를 보이고 죽은 척 연기 중이에요. 조금 뒤에 멀쩡히 돌아와요.';
    if (sn.mode === 'move') return '사육장 안을 유유히 사행하며 탐험하고 있어요.';
    return '편안하게 쉬고 있어요.';
  }
  function growthSvg(s) {
    const pts = (s.growthLog && s.growthLog.length) ? s.growthLog.slice(-12) : [{ g: s.birthG, cm: s.lengthCm }];
    const W = 280, H = 96, padL = 30, padR = 12, padT = 12, padB = 18;
    let minC = Infinity, maxC = -Infinity;
    for (const p of pts) { minC = Math.min(minC, p.cm); maxC = Math.max(maxC, p.cm); }
    if (maxC - minC < 2) { maxC = minC + 2; }
    const n = pts.length;
    const X = (i) => padL + (n > 1 ? i / (n - 1) : 0.5) * (W - padL - padR);
    const Y = (cm) => H - padB - ((cm - minC) / (maxC - minC)) * (H - padT - padB);
    let poly = [], dots = '';
    for (let i = 0; i < n; i++) { poly.push(X(i).toFixed(1) + ',' + Y(pts[i].cm).toFixed(1)); }
    for (let i = 0; i < n; i++) dots += `<circle cx="${X(i).toFixed(1)}" cy="${Y(pts[i].cm).toFixed(1)}" r="${i === n - 1 ? 4 : 2.6}" fill="${i === n - 1 ? '#ffb45e' : '#3fd6e0'}"/>`;
    const gridY = [minC, (minC + maxC) / 2, maxC];
    let grid = '';
    for (const gy of gridY) grid += `<line x1="${padL}" y1="${Y(gy).toFixed(1)}" x2="${W - padR}" y2="${Y(gy).toFixed(1)}" stroke="rgba(255,255,255,0.09)" stroke-width="1"/><text x="4" y="${(Y(gy) + 3).toFixed(1)}" fill="rgba(247,239,228,0.55)" font-size="8.5">${gy.toFixed(0)}cm</text>`;
    const line = n > 1 ? `<polyline points="${poly.join(' ')}" fill="none" stroke="#3fd6e0" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` : '';
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grid}${line}${dots}</svg>`;
  }
  function swatchGradient(sp, morph) {
    const pal = BV.palette(sp, morph);
    return `background:linear-gradient(135deg, ${pal.dorsal} 0%, ${pal.flank} 55%, ${pal.belly} 100%);`;
  }
  function openCard() {
    const s = cur(); if (!s) return;
    const sp = BV.SPECIES[s.sp];
    const morphN = sp.morphs ? BV.morphName(sp, s.morph) : null;
    const days = Math.floor((save.gameMin - s.birthG) / 1440) + 1;
    const hum = humidityNow();
    const feeds = s.feeds.slice(-4).reverse();
    const sheds = s.sheds.slice(-4).reverse();
    const feedHtml = feeds.length ? feeds.map(f => `<div class="log-item"><span>🍖 ${f.prey}</span><span>${feedTimeText(f.g)}</span></div>`).join('') : '<div class="log-item"><span>아직 급여 기록이 없어요</span><span>—</span></div>';
    const shedHtml = sheds.length ? sheds.map(x => `<div class="log-item"><span>🐍 탈피 껍질 측정</span><span>${x.cm.toFixed(1)}cm</span></div>`).join('') : '<div class="log-item"><span>아직 탈피 기록이 없어요</span><span>—</span></div>';
    const trust = Math.round(s.trust);
    const html = `
      <div class="sheet-head"><div class="sheet-title">📋 사육 카드</div><button class="sheet-close" data-close>✕</button></div>
      <div class="card-hero">
        <div class="card-swatch" style="${swatchGradient(sp, s.morph)}"></div>
        <div style="flex:1;min-width:0">
          <input id="cardName" class="card-name-in" value="${escapeHtml(s.name)}" maxlength="14" aria-label="이름">
          <div class="sp-sub" style="margin-top:4px">${sp.name}${morphN ? ' · ' + morphN : ''} <span class="badge" style="vertical-align:1px">${s.tank} 사이즈</span></div>
        </div>
      </div>
      <div class="stat-grid">
        <div class="stat"><small>나이</small><b>${days}일</b> <em>· ${Math.floor((save.gameMin - s.birthG) / 60 % 24)}시간째</em></div>
        <div class="stat"><small>몸길이</small><b>${s.lengthCm.toFixed(1)} cm</b> <em>· 성체 ${sp.growth.adultCm}cm</em></div>
        <div class="stat"><small>몸무게</small><b>${s.weightG.toFixed(1)} g</b> <em>· ${weightCompare(s.weightG)}</em></div>
        <div class="stat"><small>신뢰도</small><b>${trust}%</b><div class="bar"><i style="width:${trust}%"></i></div></div>
        <div class="stat"><small>서식 환경</small><b>${temps.warm.toFixed(1)}° / ${temps.cool.toFixed(1)}°</b> <em>· 습도 ${hum}%</em></div>
        <div class="stat"><small>식사·탈피</small><b>${s.feeds.length}회 · ${s.sheds.length}회</b> <em>· ${s.growthPts}/${GROWTH_NEED} 성장</em></div>
      </div>
      <div class="mood-box"><small>지금의 몸짓 언어</small>${bodyLanguage(s)}</div>
      <div class="sec-title">성장 그래프 (탈피할 때마다 +)</div>
      <div class="chart-box">${growthSvg(s)}</div>
      <div class="sec-title">최근 급여 기록</div>
      <div class="log-list">${feedHtml}</div>
      <div class="sec-title">최근 탈피 기록</div>
      <div class="log-list">${shedHtml}</div>
      <div class="sec-title">사육 팁</div>
      <div class="tip-box">${sp.tip}</div>
      <button class="btn-main" data-close style="margin-top:12px">확인</button>`;
    openModal(html, 'card');
    const inp = $('cardName');
    if (inp) {
      inp.addEventListener('change', () => {
        const v = inp.value.trim().slice(0, 14);
        if (v) { s.name = v; saveState(); updateHud(true); toast('이름을 저장했어요', 1300); }
      });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    }
  }
  function feedTimeText(g) {
    const d = Math.max(0, Math.round(save.gameMin - g));
    if (d < 1) return '방금';
    if (d < 60) return d + '분 전';
    const h = Math.floor(d / 60);
    if (h < 24) return h + '시간 전';
    return Math.floor(h / 24) + '일 전';
  }
  function escapeHtml(t) { return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  let adoptSel = { sp: 'blue_insularis', morph: 'classic' };
  function showAdopt() {
    const sp = BV.SPECIES[adoptSel.sp];
    const cards = BV.SPECIES_LIST.map(x => {
      const sel = x.id === adoptSel.sp;
      return `<button class="sp-card ${sel ? 'sel' : ''}" data-sp="${x.id}">
        <span class="sp-swatch" style="${swatchGradient(x, x.morphs ? 'classic' : null)}"></span>
        <span style="flex:1;min-width:0">
          <div class="sp-name">${x.name}</div>
          <div class="sp-tag">${x.tag}</div>
          <div class="sp-desc">${x.desc}</div>
        </span>
      </button>`;
    }).join('');
    let morphHtml = '';
    if (sp.morphs) {
      morphHtml = '<div class="sec-title">모프 선택</div><div class="chips-row">' +
        Object.keys(sp.morphs).map(k => `<button class="chip-btn ${adoptSel.morph === k ? 'sel' : ''}" data-morph="${k}">${sp.morphs[k].name}</button>`).join('') + '</div>';
    }
    const html = `
      <div class="sheet-head"><div class="sheet-title">🥚 새 뱀 입양하기</div>${save.snakes.length ? '<button class="sheet-close" data-close>✕</button>' : ''}</div>
      <div class="sp-sub" style="margin-bottom:10px">알에서 깨어나 사육장에 들어올 뱀을 골라 주세요. 종마다 사육장이 따로 저장돼요.</div>
      ${cards}
      ${morphHtml}
      <div class="sec-title">이름</div>
      <input id="adoptName" class="card-name-in" value="${escapeHtml(sp.nickname)}" maxlength="14" style="max-width:220px;margin-bottom:12px" aria-label="뱀 이름">
      <button class="btn-main" data-adopt-go>🥚 알 받기 — ${sp.name}${sp.morphs ? ' (' + sp.morphs[adoptSel.morph].name + ')' : ''}</button>
      <button class="sub-btn" style="width:100%;margin-top:8px" data-close>닫기</button>`;
    openModal(html, 'adopt');
  }
  function confirmAdopt() {
    const inp = $('adoptName');
    const name = inp ? inp.value : '';
    const spId = adoptSel.sp, morph = adoptSel.morph;
    closeModal();
    unlockAudio();
    const s = adoptSnake(spId, morph, name);
    sound.chime();
    toast(`알이 사육장에 도착했어요! 알을 톡톡 두드려 깨워 주세요 🥚`, 2800);
    void s;
  }

  function showSnakes() {
    const items = save.snakes.map(s => {
      const sp = BV.SPECIES[s.sp];
      const act = s.id === save.activeId;
      return `<button class="sp-card ${act ? 'sel' : ''}" data-snake="${s.id}">
        <span class="sp-swatch" style="${swatchGradient(sp, s.morph)}"></span>
        <span style="flex:1;min-width:0">
          <div class="sp-name">${escapeHtml(s.name)} ${act ? '<span class="badge" style="vertical-align:2px">사육 중</span>' : ''}</div>
          <div class="sp-tag">${sp.name}${sp.morphs ? ' · ' + BV.morphName(sp, s.morph) : ''}</div>
          <div class="sp-desc">${s.lengthCm.toFixed(1)}cm · ${s.weightG.toFixed(0)}g · ${s.tank} 사육장</div>
        </span>
      </button>`;
    }).join('');
    openModal(`
      <div class="sheet-head"><div class="sheet-title">🐍 나의 뱀들</div><button class="sheet-close" data-close>✕</button></div>
      <div class="sp-sub" style="margin-bottom:10px">각 뱀은 자기 사육장·꾸미기·성장 기록을 따로 간직해요. 탭해서 사육장을 옮겨 다니세요.</div>
      ${items || '<div class="log-item"><span>아직 입양한 뱀이 없어요</span></div>'}
      <button class="btn-main" data-adopt-new style="margin-top:8px">＋ 새 뱀 입양하기</button>`, 'snakes');
  }

  function renderMenuHtml() {
    const st = save.settings;
    const seg = (attr, cur, opts) => `<div class="seg">` + opts.map(o => `<button class="${cur === o[0] ? 'on' : ''}" data-${attr}="${o[0]}">${o[1]}</button>`).join('') + `</div>`;
    const auto = st.halMode === 'auto' || st.uvbMode === 'auto';
    return `
      <div class="sheet-head"><div class="sheet-title">⚙️ 사육장 설정</div><button class="sheet-close" data-close>✕</button></div>
      <div class="menu-row"><div class="lab">할로겐 바스킹 램프<small>뱀에게 따뜻한 스폿을 만들어 줘요</small></div>${seg('hal', st.halMode, [['auto', '자동'], ['on', '켜짐'], ['off', '꺼짐']])}</div>
      <div class="menu-row"><div class="lab">UVB 형광등<small>교목성 뱀의 햇빛 리듬</small></div>${seg('uvb', st.uvbMode, [['auto', '자동'], ['on', '켜짐'], ['off', '꺼짐']])}</div>
      <div class="menu-row time"><div class="lab">자동 스케줄<small>켜면 아래 시간에 맞춰 램프가 자동으로 켜지고 꺼져요</small></div>
        <div class="time-wrap"><span>할로겐</span><input class="time-in" type="time" data-time="halStart" value="${st.halStart}"><span>~</span><input class="time-in" type="time" data-time="halEnd" value="${st.halEnd}"></div>
        <div class="time-wrap"><span>UVB</span><input class="time-in" type="time" data-time="uvbStart" value="${st.uvbStart}"><span>~</span><input class="time-in" type="time" data-time="uvbEnd" value="${st.uvbEnd}"></div>
      </div>
      <div class="menu-row"><div class="lab">사운드<small>분무·물소리·유리 두드림 효과음</small></div>${seg('sound', st.sound ? 'on' : 'off', [['on', '켜짐'], ['off', '꺼짐']])}</div>
      <div class="menu-row"><div class="lab">물그릇<small>현재 ${Math.round((cur() ? cur().env.water : 0) * 100)}%</small></div><button class="sub-btn" style="flex:0 0 100px" data-refill>물 보충</button></div>
      <div class="menu-row"><div class="lab">유리 톡톡<small>뱀의 경계 반응을 살펴봐요</small></div><button class="sub-btn" style="flex:0 0 100px" data-startle>톡톡</button></div>
      <div class="menu-row"><div class="lab">소품 배치</div><button class="sub-btn" style="flex:0 0 100px" data-reset-decor>초기 배치</button></div>
      <div class="tip-box" style="margin-top:10px">조작법 · 드래그로 회전 · 두 손가락으로 확대/축소 · 더블탭으로 정면 보기 · 램프를 직접 탭해서 켜고 끌 수 있어요.</div>
      <button class="btn-main" data-close style="margin-top:12px">확인</button>`;
  }
  function showMenu() { openModal(renderMenuHtml(), 'menu'); }

  /* ================= HUD ================= */
  function pushSubbar() {
    const el = $('subbar');
    let html = '';
    if (!cur()) { el.classList.add('hidden'); return; }
    if (mode === 'feed' && feed.active) {
      const hints = {
        aim: '집게를 움직여 뱀 머리 앞까지 가져가 보세요<small>먹이: ' + feed.label + ' · 뱀 입 근처에서 흔들어 주세요</small>',
        notice: '냄새를 맡고 있어요!<small>혀를 날름날름 — 곧 덮칠 거예요</small>',
        strike: '덮치기!!<small>집게에서 먹이를 낚아챘어요</small>',
        bite: '물었어요!<small>단단히 고정했습니다</small>',
        coil: '감고 있어요…<small>몸으로 먹이를 휘감는 중</small>',
        swallow: '삼키는 중…<small>머리로 천천히 넘기고 있어요</small>'
      };
      html = `<div class="sub-hint">🥩 ${hints[feed.stage] || ''}</div><div class="sub-row">` +
        (feed.stage === 'swallow' ? '<button class="sub-btn primary" data-sb="skip-swallow">삼키기 건너뛰기</button>' : '') +
        '<button class="sub-btn" data-sb="cancel-feed">그만두기</button></div>';
    } else if (mode === 'handle') {
      html = `<div class="sub-hint">🤲 유리문이 열렸어요<small>뱀을 살살 쓰다듬으면 신뢰도가 올라가요. 소화 중·탈피 전에는 다루지 않아요.</small></div>
        <div class="sub-row">
          <button class="sub-btn ${petting ? 'on' : ''}" data-sb="pet-toggle">쓰다듬기 ${petting ? 'ON' : 'OFF'}</button>
          <button class="sub-btn" data-sb="weigh">무게 재기</button>
          <button class="sub-btn" data-sb="close-door">문 닫기</button>
        </div>`;
    } else if (mode === 'decorate') {
      html = `<div class="sub-hint">🪴 꾸미기 모드<small>은신처·물그릇·돌·가지·식물을 끌어서 옮겨 보세요. 가지·식물은 벽 쪽에 놓여요.</small></div>
        <div class="sub-row"><button class="sub-btn" data-sb="reset-decor">초기 배치</button><button class="sub-btn primary" data-sb="end-decor">배치 완료</button></div>`;
    } else if (mode === 'hatch') {
      const dots = [0, 1, 2].map(i => `<i class="${hatch.taps > i || hatch.done ? 'on' : ''}"></i>`).join('');
      html = `<div class="sub-hint">🥚 ${hatch.done ? '알이 깨졌어요! 새끼 뱀이 나와요…' : '알을 톡톡 두드려 깨워 주세요'}<div class="egg-progress">${dots}</div></div>
        <div class="sub-row"><button class="sub-btn" data-sb="skip-hatch">건너뛰고 시작하기</button></div>`;
    } else if (heatOn) {
      html = `<div class="sub-hint">🌡️ 열화상 보기<small>왼쪽(램프 아래)은 따뜻하고 오른쪽은 시원해요. 색이 빨라질수록 뜨거워요.</small></div>
        <div class="legend"><span>시원 22°</span><div class="legend-bar"></div><span>뜨거움 36°</span></div>`;
    }
    if (html) { el.innerHTML = html; el.classList.remove('hidden'); }
    else { el.classList.add('hidden'); el.innerHTML = ''; }
    document.body.classList.toggle('sub-open', !!html);
  }
  function updateDock() {
    document.querySelectorAll('.dock-btn').forEach(b => {
      const a = b.dataset.act;
      let on = false;
      if (a === 'feed') on = mode === 'feed';
      if (a === 'handle') on = mode === 'handle';
      if (a === 'decor') on = mode === 'decorate';
      if (a === 'heat') on = heatOn;
      b.classList.toggle('on', on);
    });
  }

  function updateHud(force) {
    const s = cur();
    if (!s) {
      $('plaqueName').textContent = '비바리움 키퍼';
      $('plaqueSpecies').textContent = '새 뱀을 입양해 보세요';
      $('plaqueDot').style.background = '#8a8a8a';
      $('mWarm').textContent = '—'; $('mCool').textContent = '—'; $('mHum').textContent = '—';
      $('mTank').textContent = '—'; $('mClock').textContent = fmtClock(); $('mPhase').textContent = phaseText();
      $('chips').innerHTML = '';
      return;
    }
    const sp = BV.SPECIES[s.sp];
    const morphN = sp.morphs ? ' · ' + BV.morphName(sp, s.morph) : '';
    $('plaqueName').textContent = s.name;
    $('plaqueSpecies').textContent = sp.name + morphN;
    const dot = $('plaqueDot');
    let dotC = '#3fd6e0';
    if (mode === 'feed') dotC = '#ffb45e';
    else if (save.gameMin < s.digestUntil) dotC = '#9fb4c4';
    else if (s.shedPhase === 'blue') dotC = '#b8c8d8';
    else if (snake3d && snake3d.pose === 'scoil') dotC = '#ff8a80';
    else if (snake3d && (snake3d.pose === 'bask')) dotC = '#ffc27a';
    dot.style.background = dotC; dot.style.boxShadow = '0 0 10px ' + dotC;

    $('mWarm').textContent = temps.warm.toFixed(1) + '°';
    $('mCool').textContent = temps.cool.toFixed(1) + '°';
    $('mHum').textContent = humidityNow() + '%';
    $('mTank').textContent = s.tank;
    $('mClock').textContent = fmtClock();
    $('mPhase').textContent = phaseText();

    const chips = [];
    if (mode === 'hatch') chips.push('<div class="chip">🥚 알이 금이 가고 있어요</div>');
    if (s.shedPhase === 'blue') chips.push(`<div class="chip cool">🩶 탈피 전 블루 · ${fmtRemain(s.shedStartG + PHASE_LEN - save.gameMin)} 남음</div>`);
    if (save.gameMin < s.digestUntil && (s.bulgeAmp || 0) > 0.03) chips.push(`<div class="chip">🍖 소화 중 · ${fmtRemain(s.digestUntil - save.gameMin)}</div>`);
    else if ((save.gameMin - s.lastFedG) > sp.growth.feedEvery * 1.3 && s.shedPhase !== 'blue') chips.push('<div class="chip">🍽 배고파요 — 급여해 주세요</div>');
    if (humidityNow() < sp.temp.humid - 12) chips.push('<div class="chip bad">💧 습도가 낮아요 — 분무해 주세요</div>');
    if (s.env.water < 0.25) chips.push('<div class="chip bad">🥣 물그릇이 비었어요</div>');
    if (s.env.shedPos) chips.push('<div class="chip cool">🐍 탈피 껍질이 있어요 — 탭해서 측정</div>');
    if ((s.env.dirt || []).length) chips.push('<div class="chip">💩 배설물을 치워 주세요</div>');
    $('chips').innerHTML = chips.slice(0, 4).join('');
  }
  function fmtClock() {
    const h = hourNow();
    const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  }
  function phaseText() {
    const h = hourNow();
    if (h < 5) return '깊은 밤';
    if (h < 8) return '새벽';
    if (h < 12) return '오전';
    if (h < 17) return '낮';
    if (h < 20) return '노을';
    return '밤';
  }

  /* ================= pointer input ================= */
  function markActive() { lastActive = performance.now(); }

  function findTapInfo(obj) {
    let o = obj;
    while (o) {
      if (o.userData && o.userData.tap) return { tap: o.userData.tap, obj: o };
      if (o.userData && o.userData.decorId) return { decorId: o.userData.decorId, obj: o };
      o = o.parent;
    }
    return null;
  }

  function onPointerDown(e) {
    if (!save) return;
    markActive(); unlockAudio();
    try { e.target.setPointerCapture(e.pointerId); } catch (err) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      const now = performance.now();
      drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, moved: 0, t: now, type: 'none', petAcc: 0 };
      if (mode === 'hatch') drag.type = 'none';
      else if (mode === 'decorate') {
        const roots = [];
        for (const id in world.decor) { const it = world.decor[id]; if (it.group) roots.push(it.group); }
        const hits = world.raycast(e.clientX, e.clientY, roots, true);
        let found = null;
        for (const h of hits) { const info = findTapInfo(h.object); if (info && info.decorId) { found = info.decorId; break; } }
        if (found) {
          const it = world.decor[found];
          const gp = world.groundPoint(e.clientX, e.clientY, it.y);
          drag.type = 'decor'; drag.decorId = found;
          drag.offX = gp ? it.x - gp.x : 0; drag.offZ = gp ? it.z - gp.z : 0;
        } else drag.type = 'orbit';
      } else if (mode === 'feed') drag.type = 'none';
      else if (mode === 'handle' && petting) {
        const hits = world.raycast(e.clientX, e.clientY, [snake3d.bodyMesh, snake3d.headGroup], true);
        drag.type = hits.length ? 'pet' : 'orbit';
      } else drag.type = 'orbit';
    } else if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      pinch = { d: dist2(pts[0], pts[1]), zoom: world.orbit.zoom, yaw: world.orbit.yaw };
      drag = null;
    }
  }
  function onPointerMove(e) {
    markActive();
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === 'feed') onFeedPointer(e.clientX, e.clientY);
    if (pointers.size >= 2 && pinch) {
      const pts = Array.from(pointers.values());
      const d = dist2(pts[0], pts[1]);
      if (d > 10) { world.orbit.zoom = pinch.zoom * (pinch.d / d); world.zoomBy(1); }
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.type === 'orbit') {
      if (mode !== 'feed' && mode !== 'hatch') world.orbitDrag(dx, dy);
    } else if (drag.type === 'decor') {
      const it = world.decor[drag.decorId]; if (!it) return;
      const gp = world.groundPoint(e.clientX, e.clientY, it.y);
      if (gp) world.setDecorPos(drag.decorId, gp.x + drag.offX, gp.z + drag.offZ);
    } else if (drag.type === 'pet') {
      petStroke(e.clientX, e.clientY, dx, dy);
    }
  }
  function onPointerUp(e) {
    markActive();
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag; drag = null;
    const isTap = d.moved < 9 && (performance.now() - d.t) < 420;
    if (d.type === 'decor') {
      const s = cur(); if (s) { s.decor = world.decorSnapshot(); saveState(); }
      return;
    }
    if (!isTap) return;
    // ---- tap / double tap ----
    const now = performance.now();
    const isDouble = (now - lastTap.t) < 340 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40;
    if (isDouble) {
      lastTap.t = 0;
      const atFront = Math.abs(world.orbit.yaw) < 0.02 && Math.abs(world.orbit.zoom - 1) < 0.02;
      if (mode === 'idle' && atFront) { startleSpecies(); }
      else { world.resetView(); toast('정면 보기로 돌아왔어요', 1200); }
      return;
    }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
    handleTap(e.clientX, e.clientY);
  }
  function handleTap(cx, cy) {
    if (!cur()) return;
    if (mode === 'hatch') {
      const hits = world.raycast(cx, cy, [world.egg.group], true);
      if (hits.length) tapEgg();
      return;
    }
    if (mode === 'handle' && petting) {
      // handled by drag; single tap no-op
      return;
    }
    const targets = world.tapObjects.slice();
    if (world.egg.group.visible) targets.push(world.egg.group);
    if (world.shedMesh && world.shedMesh.visible) targets.push(world.shedMesh);
    targets.push(world.dirtRoot);
    const hits = world.raycast(cx, cy, targets, true);
    if (hits.length) {
      const info = findTapInfo(hits[0].object);
      if (info) {
        if (info.tap === 'halogen' || info.tap === 'uvb') {
          toggleLampByTap(info.tap);
          return;
        }
        if (info.tap === 'shed') { collectShed(); return; }
        if (info.tap === 'dirt') {
          const g = hits[0].object; let o = g; while (o && o.userData.idx == null) o = o.parent;
          if (o) cleanDirt(o.userData.idx);
          return;
        }
      }
    }
    // snake tap -> keeper card
    if (snake3d && mode === 'idle') {
      const sh = world.raycast(cx, cy, [snake3d.bodyMesh, snake3d.headGroup], true);
      if (sh.length) { openCard(); return; }
    }
    // glass tap
    if (mode === 'idle') {
      const st = world.halPower;
      sound.tap();
      const info2 = null; void info2; void st;
    }
  }
  function toggleLampByTap(which) {
    const st = save.settings;
    const eff = lampEffective();
    if (which === 'halogen') {
      st.halMode = eff.hal ? 'off' : 'on';
      toast(eff.hal ? '할로겐 램프를 껐어요' : '할로겐 램프를 켰어요 🔥', 1400);
    } else {
      st.uvbMode = eff.uvb ? 'off' : 'on';
      toast(eff.uvb ? 'UVB 램프를 껐어요' : 'UVB 램프를 켰어요 💡', 1400);
    }
    sound.tap(); vibrate(8); saveState();
    if (modalKind === 'menu') $('modalSheet').innerHTML = '<div class="sheet-grab"></div>' + renderMenuHtml();
  }

  /* ================= UI bindings ================= */
  function unlockAudio() {
    if (!audioUnlocked) { audioUnlocked = true; if (sound && save.settings.sound) sound.unlock(); }
  }
  function bindUI() {
    $('plaque').addEventListener('click', () => { if (cur()) openCard(); else showAdopt(); });
    $('btnCard').addEventListener('click', () => { unlockAudio(); if (cur()) openCard(); else showAdopt(); });
    $('btnSnakes').addEventListener('click', () => { unlockAudio(); showSnakes(); });
    $('btnMenu').addEventListener('click', () => { unlockAudio(); if (cur()) showMenu(); else showAdopt(); });
    $('modalBack').addEventListener('click', closeModal);

    $('dock').addEventListener('click', (e) => {
      const btn = e.target.closest('.dock-btn'); if (!btn) return;
      unlockAudio();
      if (!cur()) { showAdopt(); return; }
      const act = btn.dataset.act;
      if (act === 'feed') { if (mode === 'feed') cancelFeed(); else if (mode === 'idle') startFeed(); else toast('먼저 다른 모드를 끝내 주세요'); }
      else if (act === 'handle') { if (mode === 'handle') exitHandle(); else if (mode === 'idle') startHandle(); else toast('먼저 다른 모드를 끝내 주세요'); }
      else if (act === 'mist') { if (mode === 'idle' || mode === 'handle') mistNow(); else toast('지금은 분무할 수 없어요'); }
      else if (act === 'decor') { if (mode === 'decorate') endDecorate(); else if (mode === 'idle') startDecorate(); else toast('먼저 다른 모드를 끝내 주세요'); }
      else if (act === 'heat') { toggleHeat(); }
    });

    $('subbar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sb]'); if (!btn) return;
      const a = btn.dataset.sb;
      if (a === 'cancel-feed') cancelFeed();
      else if (a === 'skip-swallow') skipSwallow();
      else if (a === 'pet-toggle') { petting = !petting; pushSubbar(); }
      else if (a === 'weigh') showWeigh();
      else if (a === 'close-door') exitHandle();
      else if (a === 'reset-decor') resetDecor();
      else if (a === 'end-decor') endDecorate();
      else if (a === 'skip-hatch') skipHatch();
    });

    $('modalSheet').addEventListener('click', (e) => {
      const t = e.target;
      if (t.closest('[data-close]')) { closeModal(); return; }
      const spBtn = t.closest('[data-sp]');
      if (spBtn) { adoptSel.sp = spBtn.dataset.sp; adoptSel.morph = 'classic'; showAdopt(); return; }
      const mo = t.closest('[data-morph]');
      if (mo) { adoptSel.morph = mo.dataset.morph; showAdopt(); return; }
      if (t.closest('[data-adopt-go]')) { confirmAdopt(); return; }
      if (t.closest('[data-adopt-new]')) { adoptSel = { sp: 'blue_insularis', morph: 'classic' }; showAdopt(); return; }
      const sn = t.closest('[data-snake]');
      if (sn) {
        const id = sn.dataset.snake; closeModal();
        if (id !== save.activeId) { setActive(id); toast('사육장을 옮겼어요', 1400); }
        return;
      }
      const hal = t.closest('[data-hal]');
      if (hal) { save.settings.halMode = hal.dataset.hal; saveState(); $('modalSheet').innerHTML = '<div class="sheet-grab"></div>' + renderMenuHtml(); return; }
      const uvb = t.closest('[data-uvb]');
      if (uvb) { save.settings.uvbMode = uvb.dataset.uvb; saveState(); $('modalSheet').innerHTML = '<div class="sheet-grab"></div>' + renderMenuHtml(); return; }
      const snd = t.closest('[data-sound]');
      if (snd) { save.settings.sound = snd.dataset.sound === 'on'; sound.setEnabled(save.settings.sound); if (save.settings.sound) sound.unlock(); saveState(); $('modalSheet').innerHTML = '<div class="sheet-grab"></div>' + renderMenuHtml(); return; }
      if (t.closest('[data-refill]')) { refillWater(); $('modalSheet').innerHTML = '<div class="sheet-grab"></div>' + renderMenuHtml(); return; }
      if (t.closest('[data-startle]')) { closeModal(); startleSpecies(); return; }
      if (t.closest('[data-reset-decor]')) { resetDecor(); return; }
    });
    $('modalSheet').addEventListener('change', (e) => {
      const ti = e.target.closest('[data-time]');
      if (ti) { save.settings[ti.dataset.time] = ti.value || save.settings[ti.dataset.time]; saveState(); return; }
    });
  }
  function bindCanvas() {
    const cv = $('scene');
    cv.addEventListener('pointerdown', onPointerDown);
    cv.addEventListener('pointermove', onPointerMove);
    cv.addEventListener('pointerup', onPointerUp);
    cv.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); drag = null; pinch = null; });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); markActive(); world.zoomBy(e.deltaY > 0 ? 1.08 : 0.93); }, { passive: false });
    window.addEventListener('resize', () => { world.resize(); buildHeatLabels(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveState(); });
    window.addEventListener('beforeunload', saveState);
  }

  /* ================= game loop ================= */
  function loop(ts) {
    requestAnimationFrame(loop);
    if (!lastTS) lastTS = ts;
    let dt = (ts - lastTS) / 1000;
    lastTS = ts;
    if (dt > 0.1) dt = 0.1;
    if (dt <= 0) dt = 0.001;

    // idle FPS throttle
    const idle = performance.now() - lastActive > 9000 && mode === 'idle' && !heatOn;
    if (idle) { frameToggle = !frameToggle; if (frameToggle) return; dt *= 2; }

    save.gameMin += dt * GAME_MIN_PER_SEC;
    const s = cur();
    if (s) {
      updateEnvironment(dt);
      think(dt);
      if (mode === 'feed') updateFeed(dt);
      else if (mode === 'hatch') updateHatch(dt);
      if (snake3d && !(mode === 'hatch' && !hatch.done)) snake3d.update(dt);
    } else {
      world.setHour(hourNow());
    }
    world.update(dt);
    if (modalAnim) modalAnim();
    world.render();

    const now = performance.now();
    if (now - lastHudPaint > 180) {
      lastHudPaint = now;
      updateHud();
      updateHeatLabels();
    }
    if (now - lastSave > 6000) saveState();
  }

  /* ================= init ================= */
  function init() {
    loadSave();
    const bootSub = $('bootSub'), bootBar = $('bootBar');
    bootSub.textContent = '사육장과 방을 짓고 있어요…'; bootBar.style.width = '35%';
    sound = new BV.Sound();
    sound.on = save.settings.sound;
    world = new BV.World($('scene'));
    world.setTankSize('S');
    world.layoutDecor();
    world.setHour(hourNow());
    temps = { warm: 23, cool: 24, basking: 24, humid: 26 };
    buildHeatLabels();
    bindUI(); bindCanvas();
    bootSub.textContent = '뱀의 비늘을 빚고 있어요…'; bootBar.style.width = '70%';

    if (save.snakes.length && cur()) {
      setActive(save.activeId, true);
      if (cur().shedPhase === 'blue' || save.gameMin < cur().digestUntil) { /* handled in installSnake */ }
    } else {
      save.activeId = null;
      setTimeout(() => { if (!save.snakes.length) showAdopt(); }, 450);
    }
    bootBar.style.width = '100%';
    setTimeout(() => $('boot').classList.add('hide'), 550);
    lastTS = 0;
    requestAnimationFrame(loop);
  }

  /* ================= debug/test API ================= */
  BV.app = {
    get save() { return save; },
    get world() { return world; },
    get snake() { return snake3d; },
    get mode() { return mode; },
    get temps() { return temps; },
    adopt: (sp, morph, name) => adoptSnake(sp, morph, name),
    finishHatchInstantly: () => { skipHatch(); finishHatch(); },
    quickAdopt: (sp, morph, name) => {
      const s = save.snakes.find(x => x.id === save.activeId);
      if (mode === 'hatch') { skipHatch(); }
      const sn = cur();
      if (sn) { sn.pendingHatch = false; if (!sn.feeds.length && sn.lengthCm === BV.SPECIES[sn.sp].growth.hatchCm) { /* keep hatchling */ } }
      closeModal();
      return s;
    },
    openCard, showAdopt, showMenu, showSnakes, closeModal,
    startFeed, cancelFeed, skipSwallow, startHandle, exitHandle, startDecorate, endDecorate,
    toggleHeat, mist: mistNow, refillWater, startle: startleSpecies,
    setView: (y, p, z, tx, tz) => world.setView(y, p, z, tx, tz),
    resetView: () => world.resetView(),
    setOrbit: (tx, tz, ty) => { world.orbit.tx = tx; world.orbit.tz = tz; if (ty != null) world.orbit.ty = ty; world.updateCamera(); },
    headWorld: () => snake3d ? snake3d.spine[0].toArray() : null,
    feedPointerAt: (wx, wy) => { if (feed.active) feed.ptr = new V3(clamp(wx, -world.tank.W / 2 + 0.35, world.tank.W / 2 - 0.35), clamp(wy, 0.3, world.tank.H - 0.7), 0.42); },
    feedState: () => ({ active: feed.active, stage: feed.stage, t: +feed.t.toFixed(2) }),
    tapEgg: () => tapEgg(),
    pauseBrain: (v) => { brain.paused = !!v; },
    debugGrow: (cm) => { const s = cur(); if (!s) return; s.lengthCm = cm; installSnake(s); return s.tank; },
    poseNow: (poseName, anchor) => { if (snake3d) snake3d.setPose(poseName, anchor); },
    collectShed: () => { // force spawn + collect for tests
      const s = cur(); if (!s) return;
      if (!s.env.shedPos) { const p = randomFloorSpot(); s.env.shedPos = { x: p.x, z: p.z }; world.setShedProp(true, s.lengthCm, new V3(p.x, 0.02, p.z)); }
      collectShed();
    },
    forceShed: () => { const s = cur(); if (!s) return; s.shedPhase = 'blue'; s.shedStartG = save.gameMin - PHASE_LEN - 1; finishShed(s); },
    feedInstantly: () => { const s = cur(); if (!s) return; s.bulgeAmp = 1.0; s.bulgeInitAmp = 1.0; s.bulgePos = 0.14; s.lastFedG = Math.round(save.gameMin); s.digestUntil = Math.round(save.gameMin) + DIGEST_LEN; s.growthPts = 1; if (snake3d) { snake3d.setBulge(1.0, 0.14); } },
    setHour: (h) => { const rem = ((save.gameMin % 1440) + 1440) % 1440; save.gameMin += (h * 60 - rem); world.setHour(h); },
    advance: (sec) => { save.gameMin += sec * GAME_MIN_PER_SEC; },
    ackAudio: () => unlockAudio()
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
