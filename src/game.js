/*
 * Moth & Lantern: a cozy night-garden arcade game.
 * Plain JavaScript, one canvas, one requestAnimationFrame loop.
 * SVG_ASSETS (name -> SVG source) is defined by tools/build.mjs before this script.
 */
'use strict';

(() => {
  // ---------------------------------------------------------------------------
  // Constants
  // ---------------------------------------------------------------------------
  const PAL = {
    ink: '#14112b',
    deep: '#1b1f4a',
    mid: '#2b3270',
    light: '#3e4a8f',
    folDark: '#1f4a4f',
    folMid: '#2f6e6a',
    folLight: '#5a9e8f',
    core: '#fff6d6',
    warm: '#ffd76a',
    amber: '#f5a442',
    orange: '#d9692b',
    cream: '#e8d8b8',
    mauve: '#b89ac9',
    shade: '#7d6aa8',
    red: '#e5484d',
    stone: '#4a4560',
  };
  const FONT =
    'ui-rounded, "SF Pro Rounded", "Nunito", "Quicksand", "Varela Round", ' +
    '"Arial Rounded MT Bold", "Trebuchet MS", system-ui, sans-serif';

  const BASE = 540; // the short side of the world, in logical pixels
  const GROUND_H = 64; // height of the grass strip
  const MOTH_SPEED = 330;
  const MOTH_RADIUS = 13;
  const TOUCH_OFFSET = 44; // steer a little above the finger so it doesn't hide the moth
  const POWER_TIME = 6;
  const HIT_INVULN = 1.8;
  const MAX_LIVES = 3;
  const HUD_ICON = 44;
  const TAU = Math.PI * 2;
  const KEYS_BEST = 'moth-and-lantern.best';
  const KEYS_MUTED = 'moth-and-lantern.muted';

  // ---------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const easeOut = (t) => 1 - (1 - t) * (1 - t);

  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  function seededRandom(seed) {
    // mulberry32: keeps the garden layout stable across resizes
    return () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : v;
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, String(value));
      } catch {
        /* storage unavailable (private mode): ignore */
      }
    },
  };

  // ---------------------------------------------------------------------------
  // Canvas and view
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const view = { W: 960, H: 540, px: 1, floor: 540 - GROUND_H - 6 };

  const images = {}; // name -> HTMLImageElement (vector source)
  const sprites = {}; // name -> { canvas, w, h } rasterized for the current resolution
  let bgCanvas = null;
  let groundCanvas = null;
  let glowCanvas = null;
  let ready = false;

  // ---------------------------------------------------------------------------
  // Game state
  // ---------------------------------------------------------------------------
  const game = {
    state: 'loading', // loading | title | playing | paused | over
    time: 0, // wall time for ambient animation
    playTime: 0,
    score: 0,
    best: Number(store.get(KEYS_BEST, 0)) || 0,
    newBest: false,
    lives: MAX_LIVES,
    invuln: 0,
    power: 0,
    shake: 0,
    hitFlash: 0,
    overDelay: 0,
    streak: 0,
    streakTimer: 0,
    spawn: { mote: 0, spider: 0, bat: 0, lantern: 0 },
  };

  const moth = { x: 480, y: 270, vx: 0, vy: 0, face: 1, flapT: 0, moving: false };
  let motes = [];
  let spiders = [];
  let bats = [];
  let lantern = null;
  let particles = [];
  let popups = [];
  let stars = [];
  let fireflies = [];
  let decorBack = [];
  let decorFront = [];
  const buttons = { pause: null, mute: null };

  // ---------------------------------------------------------------------------
  // Asset loading and rasterizing
  // ---------------------------------------------------------------------------
  function loadImages() {
    return Promise.all(
      Object.entries(SVG_ASSETS).map(
        ([name, svg]) =>
          new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve([name, img]);
            img.onerror = () => reject(new Error(`Could not load SVG asset "${name}"`));
            img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.trim());
          }),
      ),
    ).then((entries) => {
      for (const [name, img] of entries) images[name] = img;
    });
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  // Each SVG is drawn once into an offscreen canvas at the current device
  // resolution, so frames are cheap and the art stays crisp on any screen.
  function rasterizeSprites() {
    const scale = Math.min(view.px * 2, 6);
    for (const [name, img] of Object.entries(images)) {
      if (name === 'night-sky') continue;
      const w = img.naturalWidth || img.width || 64;
      const h = img.naturalHeight || img.height || 64;
      const c = makeCanvas(w * scale, h * scale);
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, c.width, c.height);
      sprites[name] = { canvas: c, w, h };
    }
  }

  function buildBackground() {
    const { W, H, px } = view;
    const img = images['night-sky'];
    bgCanvas = makeCanvas(W * px, H * px);
    const g = bgCanvas.getContext('2d');
    g.fillStyle = PAL.ink;
    g.fillRect(0, 0, bgCanvas.width, bgCanvas.height);
    g.setTransform(px, 0, 0, px, 0, 0);
    // "cover" the width and keep the hills at the bottom. On tall portrait
    // screens the sky is scaled less and the top is filled with its ink color
    // (the top stop of the sky gradient), so the moon and hills don't get huge.
    const s = Math.max(W / 960, Math.min(H / 540, 1.35));
    const dw = 960 * s;
    const dh = 540 * s;
    // keep the moon top-right on landscape; on tall portrait screens it would sit
    // behind the title text, so show the moonless left side of the art instead
    const tall = H / W > 1.25;
    const ox = tall ? 0 : clamp(790 * s - 0.74 * W, 0, dw - W);
    const oy = dh - H;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, -ox, -oy, dw, dh);
  }

  function buildGround() {
    const { W, px } = view;
    const tilePx = Math.max(8, Math.round(GROUND_H * px));
    const tile = makeCanvas(tilePx, tilePx);
    tile.getContext('2d').drawImage(images['grass-ground'], 0, 0, tilePx, tilePx);
    const tilesNeeded = Math.ceil((W + 2 * GROUND_H) / GROUND_H) + 1;
    groundCanvas = makeCanvas(tilesNeeded * tilePx, tilePx);
    const g = groundCanvas.getContext('2d');
    for (let i = 0; i < tilesNeeded; i++) g.drawImage(tile, i * tilePx, 0);
    groundCanvas.logicalWidth = tilesNeeded * GROUND_H;
  }

  function buildGlow() {
    glowCanvas = makeCanvas(128, 128);
    const g = glowCanvas.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, rgba(PAL.core, 0.9));
    grad.addColorStop(0.3, rgba(PAL.warm, 0.45));
    grad.addColorStop(0.65, rgba(PAL.amber, 0.14));
    grad.addColorStop(1, rgba(PAL.amber, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }

  // ---------------------------------------------------------------------------
  // Layout: world size follows the screen shape (letterboxed beyond 2.1:1 or 1:2.2)
  // ---------------------------------------------------------------------------
  function resize() {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const aspect = clamp(vw / vh, 0.45, 2.1);
    let W;
    let H;
    if (aspect >= 1) {
      H = BASE;
      W = Math.round(BASE * aspect);
    } else {
      W = BASE;
      H = Math.round(BASE / aspect);
    }
    const s = Math.min(vw / W, vh / H);
    const cssW = Math.floor(W * s);
    const cssH = Math.floor(H * s);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));

    const changed = W !== view.W || H !== view.H;
    view.W = W;
    view.H = H;
    view.px = canvas.width / W;
    view.floor = H - GROUND_H - 6;

    buttons.pause = { x: W - 14 - HUD_ICON, y: 14, w: HUD_ICON, h: HUD_ICON };
    buttons.mute = { x: W - 14 - HUD_ICON * 2 - 12, y: 14, w: HUD_ICON, h: HUD_ICON };

    if (!ready) return;
    rasterizeSprites();
    buildBackground();
    buildGround();
    if (changed || !stars.length) layoutScene();
    keepInWorld();
  }

  function layoutScene() {
    const { W, H } = view;
    const rng = seededRandom(7);
    stars = [];
    const starCount = Math.round((W * H) / 9000);
    for (let i = 0; i < starCount; i++) {
      stars.push({
        x: rng() * W,
        y: rng() * H * 0.62,
        r: 0.6 + rng() * 1.1,
        phase: rng() * TAU,
        speed: 0.6 + rng() * 2.2,
        warm: rng() < 0.25,
      });
    }

    fireflies = [];
    for (let i = 0; i < Math.round(W / 80); i++) {
      fireflies.push({
        bx: rng() * W,
        by: lerp(H * 0.45, H - GROUND_H - 20, rng()),
        phase: rng() * TAU,
        ax: 20 + rng() * 40,
        ay: 10 + rng() * 22,
        sx: 0.2 + rng() * 0.4,
        sy: 0.3 + rng() * 0.5,
        drift: (rng() - 0.5) * 10,
      });
    }

    decorBack = [];
    for (let x = rng() * 40 - 20; x < W + 40; x += 60 + rng() * 70) {
      decorBack.push({
        x,
        kind: rng() < 0.45 ? 'mushroom' : 'flower-stem',
        size: 64 * (0.5 + rng() * 0.25),
        flip: rng() < 0.5,
      });
    }
    decorFront = [];
    for (let x = 30 + rng() * 80; x < W - 10; x += 150 + rng() * 170) {
      decorFront.push({
        x,
        kind: rng() < 0.5 ? 'mushroom' : 'flower-stem',
        size: 64 * (0.82 + rng() * 0.22),
        flip: rng() < 0.5,
      });
    }
  }

  function keepInWorld() {
    moth.x = clamp(moth.x, 24, view.W - 24);
    moth.y = clamp(moth.y, 36, view.floor);
    for (const m of motes) {
      m.x = clamp(m.x, 30, view.W - 30);
      m.y = clamp(m.y, 60, view.floor - 20);
    }
    if (lantern) {
      lantern.x = clamp(lantern.x, 60, view.W - 60);
      lantern.y = clamp(lantern.y, 90, view.floor - 50);
    }
  }

  // ---------------------------------------------------------------------------
  // Audio: tiny synthesized effects, started after the first user gesture
  // ---------------------------------------------------------------------------
  const audio = { ctx: null, master: null, muted: store.get(KEYS_MUTED, '0') === '1' };

  function unlockAudio() {
    if (!audio.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio.ctx = new AC();
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = audio.muted ? 0 : 0.55;
      audio.master.connect(audio.ctx.destination);
    }
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
  }

  function toggleMute() {
    audio.muted = !audio.muted;
    store.set(KEYS_MUTED, audio.muted ? '1' : '0');
    if (audio.master) {
      audio.master.gain.setTargetAtTime(audio.muted ? 0 : 0.55, audio.ctx.currentTime, 0.02);
    }
    if (!audio.muted) sfx.click();
  }

  function canPlay() {
    return audio.ctx && audio.ctx.state === 'running' && !audio.muted;
  }

  function tone({ freq, type = 'sine', start = 0, dur = 0.2, vol = 0.2, slideTo = 0, attack = 0.006 }) {
    const c = audio.ctx;
    const t0 = c.currentTime + start;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(audio.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise({ start = 0, dur = 0.2, vol = 0.2, cutoff = 1200 }) {
    const c = audio.ctx;
    const t0 = c.currentTime + start;
    const len = Math.ceil(c.sampleRate * dur);
    const buffer = c.createBuffer(1, len, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t0);
    filter.frequency.exponentialRampToValueAtTime(cutoff * 0.25, t0 + dur);
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(audio.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  const sfx = {
    mote(step) {
      if (!canPlay()) return;
      const f = 659.25 * Math.pow(2, PENTATONIC[Math.min(step, PENTATONIC.length - 1)] / 12);
      tone({ freq: f, type: 'sine', dur: 0.28, vol: 0.2 });
      tone({ freq: f * 2, type: 'sine', start: 0.03, dur: 0.16, vol: 0.06 });
    },
    hit() {
      if (!canPlay()) return;
      noise({ dur: 0.22, vol: 0.28, cutoff: 1400 });
      tone({ freq: 240, type: 'square', dur: 0.32, vol: 0.08, slideTo: 70 });
    },
    power() {
      if (!canPlay()) return;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        tone({ freq: f, type: 'triangle', start: i * 0.07, dur: 0.3, vol: 0.16 }),
      );
      tone({ freq: 1567.98, type: 'sine', start: 0.3, dur: 0.6, vol: 0.07 });
    },
    powerDown() {
      if (!canPlay()) return;
      tone({ freq: 784, type: 'triangle', dur: 0.25, vol: 0.1, slideTo: 392 });
    },
    over() {
      if (!canPlay()) return;
      [523.25, 440, 349.23, 261.63].forEach((f, i) =>
        tone({ freq: f, type: 'triangle', start: i * 0.18, dur: 0.4, vol: 0.16 }),
      );
    },
    start() {
      if (!canPlay()) return;
      tone({ freq: 523.25, type: 'triangle', dur: 0.18, vol: 0.12 });
      tone({ freq: 783.99, type: 'triangle', start: 0.09, dur: 0.26, vol: 0.12 });
    },
    click() {
      if (!canPlay()) return;
      tone({ freq: 880, type: 'sine', dur: 0.08, vol: 0.08 });
    },
  };

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------
  const held = new Set();
  const pointer = { active: false, x: 0, y: 0, type: 'mouse', id: null };
  const MOVE_KEYS = {
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
  };

  window.addEventListener('keydown', (e) => {
    unlockAudio();
    const dir = MOVE_KEYS[e.code];
    if (dir) {
      held.add(dir);
      if (pointer.type === 'mouse') pointer.active = false;
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    switch (e.code) {
      case 'KeyP':
      case 'Escape':
        if (game.state === 'playing') pause();
        else if (game.state === 'paused') resume();
        break;
      case 'KeyM':
        toggleMute();
        break;
      case 'Enter':
      case 'Space':
        e.preventDefault();
        if (game.state === 'title') startGame();
        else if (game.state === 'paused') resume();
        else if (game.state === 'over' && game.overDelay <= 0) startGame();
        break;
    }
  });

  window.addEventListener('keyup', (e) => {
    const dir = MOVE_KEYS[e.code];
    if (dir) held.delete(dir);
  });

  window.addEventListener('blur', () => held.clear());

  function toWorld(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * view.W,
      y: ((e.clientY - r.top) / r.height) * view.H,
    };
  }

  function hitButton(btn, p, pad = 10) {
    return (
      btn && p.x >= btn.x - pad && p.x <= btn.x + btn.w + pad && p.y >= btn.y - pad && p.y <= btn.y + btn.h + pad
    );
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    unlockAudio();
    canvas.focus({ preventScroll: true });
    const p = toWorld(e);
    if (hitButton(buttons.mute, p)) {
      toggleMute();
      return;
    }
    switch (game.state) {
      case 'title':
        startGame();
        return;
      case 'paused':
        resume();
        return;
      case 'over':
        if (game.overDelay <= 0) startGame();
        return;
      case 'playing':
        if (hitButton(buttons.pause, p)) {
          pause();
          return;
        }
        pointer.active = true;
        pointer.type = e.pointerType || 'mouse';
        pointer.id = e.pointerId;
        pointer.x = p.x;
        pointer.y = p.y;
        if (pointer.type !== 'mouse') {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {
            /* pointer already gone: steering still works without capture */
          }
        }
        return;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = toWorld(e);
    if (e.pointerType === 'mouse') {
      // the mouse steers by hovering; ignore hovering over the HUD buttons
      if (hitButton(buttons.pause, p) || hitButton(buttons.mute, p)) return;
      pointer.type = 'mouse';
      pointer.active = true;
      pointer.x = p.x;
      pointer.y = p.y;
    } else if (pointer.active && e.pointerId === pointer.id) {
      pointer.x = p.x;
      pointer.y = p.y;
    }
  });

  function endPointer(e) {
    if (e.pointerType !== 'mouse' && e.pointerId === pointer.id) {
      pointer.active = false;
      pointer.id = null;
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') pointer.active = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // belt and braces against page scroll / pinch zoom on mobile browsers
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (game.state === 'playing') pause();
      held.clear();
    }
  });

  let resizeQueued = false;
  function queueResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      resize();
    });
  }
  window.addEventListener('resize', queueResize);
  window.addEventListener('orientationchange', queueResize);
  window.visualViewport?.addEventListener('resize', queueResize);

  // ---------------------------------------------------------------------------
  // Game flow
  // ---------------------------------------------------------------------------
  function startGame() {
    game.state = 'playing';
    game.playTime = 0;
    game.score = 0;
    game.lives = MAX_LIVES;
    game.invuln = 1.2; // a short grace period at the start
    game.power = 0;
    game.shake = 0;
    game.hitFlash = 0;
    game.newBest = false;
    game.streak = 0;
    game.streakTimer = 0;
    game.spawn = { mote: 0.4, spider: 3.2, bat: 10, lantern: rand(14, 20) };
    motes = [];
    spiders = [];
    bats = [];
    lantern = null;
    particles = [];
    popups = [];
    moth.x = view.W / 2;
    moth.y = view.H * 0.5;
    moth.vx = 0;
    moth.vy = 0;
    moth.face = 1;
    pointer.active = false;
    for (let i = 0; i < 3; i++) spawnMote();
    sfx.start();
  }

  function pause() {
    if (game.state !== 'playing') return;
    game.state = 'paused';
    held.clear();
    pointer.active = false;
  }

  function resume() {
    if (game.state !== 'paused') return;
    game.state = 'playing';
    sfx.click();
  }

  function gameOver() {
    game.state = 'over';
    game.overDelay = 1;
    game.power = 0;
    if (game.score > game.best) {
      game.best = game.score;
      game.newBest = game.score > 0;
      store.set(KEYS_BEST, game.best);
    }
    burst(moth.x, moth.y, 26, [PAL.mauve, PAL.cream, PAL.warm], 220);
    sfx.over();
  }

  function difficulty() {
    return clamp(game.score / 120 + game.playTime / 600, 0, 1);
  }

  // ---------------------------------------------------------------------------
  // Spawning
  // ---------------------------------------------------------------------------
  function spawnMote() {
    const { W, floor } = view;
    let x = 0;
    let y = 0;
    for (let i = 0; i < 12; i++) {
      x = rand(50, W - 50);
      y = rand(80, floor - 30);
      if (Math.hypot(x - moth.x, y - moth.y) > 140) break;
    }
    motes.push({ x, y, vx: rand(-18, 18), vy: rand(-10, 10), phase: rand(0, TAU), age: 0, life: rand(11, 15), bob: 0 });
  }

  function spawnSpider(d) {
    const { W, floor } = view;
    let x = rand(50, W - 50);
    for (let i = 0; i < 8 && spiders.some((s) => Math.abs(s.x - x) < 80); i++) x = rand(50, W - 50);
    spiders.push({
      x,
      y: -40,
      drawX: x,
      state: 'warn',
      t: 0,
      warn: 0.75,
      targetY: rand(0.22, 0.66) * floor,
      dropSpeed: lerp(170, 290, d) * rand(0.9, 1.1),
      hang: lerp(2.2, 1.0, d) * rand(0.85, 1.25),
      climbSpeed: lerp(110, 180, d),
      phase: rand(0, TAU),
    });
  }

  function spawnBat(d) {
    const { W, floor } = view;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const y0 = rand(0.1, 0.45) * floor;
    const depth = Math.min(rand(0.2, 0.42) * floor, floor - 30 - y0);
    bats.push({
      dir,
      u: -0.14, // starts off screen; the edge marker warns the player
      y0,
      depth,
      cross: lerp(5, 2.7, d) * rand(0.9, 1.12),
      x: dir > 0 ? -60 : W + 60,
      y: y0,
      prevY: y0,
      t: rand(0, 1),
    });
  }

  function spawnLantern() {
    const { W, floor } = view;
    let x = 0;
    let y = 0;
    for (let i = 0; i < 12; i++) {
      x = rand(80, W - 80);
      y = rand(110, floor - 60);
      if (Math.hypot(x - moth.x, y - moth.y) > 180) break;
    }
    lantern = { x, y, age: 0, life: 8, phase: rand(0, TAU) };
  }

  function burst(x, y, count, colors, speed = 160) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const v = rand(0.3, 1) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        age: 0,
        life: rand(0.4, 0.9),
        size: rand(1.5, 3.5),
        color: pick(colors),
      });
    }
  }

  function popup(x, y, text, color = PAL.core, size = 22) {
    popups.push({ x, y, text, color, size, age: 0, life: 0.9 });
  }

  // ---------------------------------------------------------------------------
  // Update
  // ---------------------------------------------------------------------------
  function update(dt) {
    game.time += dt;
    if (game.state === 'playing') updatePlay(dt);
    else if (game.state === 'over') game.overDelay -= dt;
    else if (game.state === 'title') updateTitleMoth(dt);

    if (game.state !== 'paused') {
      for (const p of particles) {
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 1 - 2.5 * dt;
        p.vy = p.vy * (1 - 2.5 * dt) + 30 * dt;
      }
      particles = particles.filter((p) => p.age < p.life);
      for (const p of popups) {
        p.age += dt;
        p.y -= 40 * dt;
      }
      popups = popups.filter((p) => p.age < p.life);
      game.shake = Math.max(0, game.shake - dt);
      game.hitFlash = Math.max(0, game.hitFlash - dt * 2.5);
    }
  }

  function updateTitleMoth(dt) {
    const t = game.time;
    const prevX = moth.x;
    moth.x = view.W / 2 + Math.sin(t * 0.8) * 70;
    moth.y = view.H / 2 - 175 * uiScale() + Math.sin(t * 1.6) * 10;
    moth.face = moth.x >= prevX ? 1 : -1;
    moth.vx = dt > 0 ? (moth.x - prevX) / dt : 0;
    moth.vy = 0;
    moth.moving = true;
    moth.flapT += dt * 9;
  }

  function updatePlay(dt) {
    game.playTime += dt;
    const d = difficulty();
    updateMoth(dt);

    game.invuln = Math.max(0, game.invuln - dt);
    if (game.power > 0) {
      game.power -= dt;
      if (game.power <= 0) {
        game.power = 0;
        sfx.powerDown();
      }
    }
    game.streakTimer -= dt;
    if (game.streakTimer <= 0) game.streak = 0;

    // spawning
    const s = game.spawn;
    s.mote -= dt;
    if (s.mote <= 0) {
      if (motes.length < 5 + Math.floor(d * 3)) spawnMote();
      s.mote = rand(0.6, 1.3);
    }
    s.spider -= dt;
    if (s.spider <= 0) {
      if (spiders.length < 2 + Math.floor(d * 3)) spawnSpider(d);
      s.spider = lerp(4.2, 1.5, d) * rand(0.8, 1.2);
    }
    s.bat -= dt;
    if (s.bat <= 0) {
      if (bats.length < 1 + Math.floor(d * 2.5)) spawnBat(d);
      s.bat = lerp(7, 2.4, d) * rand(0.8, 1.25);
    }
    if (!lantern && game.power <= 0) {
      s.lantern -= dt;
      if (s.lantern <= 0) spawnLantern();
    }

    updateMotes(dt);
    updateSpiders(dt);
    updateBats(dt);
    updateLantern(dt);
    checkHits();
  }

  function updateMoth(dt) {
    let ix = 0;
    let iy = 0;
    if (held.has('left')) ix -= 1;
    if (held.has('right')) ix += 1;
    if (held.has('up')) iy -= 1;
    if (held.has('down')) iy += 1;

    let tvx = 0;
    let tvy = 0;
    let rate;
    if (ix || iy) {
      const len = Math.hypot(ix, iy);
      tvx = (ix / len) * MOTH_SPEED;
      tvy = (iy / len) * MOTH_SPEED;
      rate = 4.5;
    } else if (pointer.active) {
      const tx = pointer.x;
      const ty = pointer.y - (pointer.type === 'mouse' ? 0 : TOUCH_OFFSET);
      const dx = tx - moth.x;
      const dy = ty - moth.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 5) {
        const sp = Math.min(MOTH_SPEED * 1.1, dist * 4.2);
        tvx = (dx / dist) * sp;
        tvy = (dy / dist) * sp;
      }
      rate = 5;
    } else {
      // no input: glide to a stop with a lazy drift
      tvx = Math.sin(game.time * 0.7) * 10;
      tvy = Math.cos(game.time * 0.9) * 8;
      rate = 3;
    }
    const k = 1 - Math.exp(-rate * dt);
    moth.vx += (tvx - moth.vx) * k;
    moth.vy += (tvy - moth.vy) * k;
    moth.x += moth.vx * dt;
    moth.y += moth.vy * dt;

    const { W, floor } = view;
    if (moth.x < 24 || moth.x > W - 24) {
      moth.x = clamp(moth.x, 24, W - 24);
      moth.vx *= -0.2;
    }
    if (moth.y < 36 || moth.y > floor) {
      moth.y = clamp(moth.y, 36, floor);
      moth.vy *= -0.2;
    }

    const speed = Math.hypot(moth.vx, moth.vy);
    moth.moving = speed > 45;
    if (moth.vx > 25) moth.face = 1;
    else if (moth.vx < -25) moth.face = -1;
    moth.flapT = moth.moving ? moth.flapT + dt * (8 + speed / 50) : 0;
  }

  function mothBody() {
    return { x: moth.x + 2 * moth.face, y: moth.y + 4 };
  }

  function updateMotes(dt) {
    const { W, floor } = view;
    const body = mothBody();
    const magnet = game.power > 0;
    for (const m of motes) {
      m.age += dt;
      const dx = body.x - m.x;
      const dy = body.y - m.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (magnet && dist < 320) {
        const pull = 140 + 520 * (1 - dist / 320);
        m.x += (dx / dist) * pull * dt;
        m.y += (dy / dist) * pull * dt;
      } else {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.x < 30 || m.x > W - 30) m.vx *= -1;
        if (m.y < 60 || m.y > floor - 20) m.vy *= -1;
        m.x = clamp(m.x, 30, W - 30);
        m.y = clamp(m.y, 60, floor - 20);
      }
      m.bob = Math.sin(m.age * 2.2 + m.phase) * 6;

      if (Math.hypot(body.x - m.x, body.y - (m.y + m.bob)) < MOTH_RADIUS + 15) {
        m.collected = true;
        game.score += 1;
        game.streak = game.streakTimer > 0 ? game.streak + 1 : 0;
        game.streakTimer = 1.4;
        sfx.mote(game.streak);
        burst(m.x, m.y + m.bob, 8, [PAL.core, PAL.warm, PAL.amber], 110);
        popup(m.x, m.y + m.bob - 16, '+1');
      }
    }
    motes = motes.filter((m) => !m.collected && m.age < m.life);
  }

  function updateSpiders(dt) {
    for (const s of spiders) {
      s.t += dt;
      if (s.state === 'warn') {
        if (s.t >= s.warn) {
          s.state = 'drop';
          s.t = 0;
        }
      } else if (s.state === 'drop') {
        const remaining = s.targetY - s.y;
        s.y += s.dropSpeed * clamp(remaining / 90 + 0.2, 0.2, 1) * dt;
        if (s.y >= s.targetY - 1) {
          s.y = s.targetY;
          s.state = 'hang';
          s.t = 0;
        }
      } else if (s.state === 'hang') {
        if (s.t >= s.hang) {
          s.state = 'climb';
          s.t = 0;
        }
      } else {
        s.y -= s.climbSpeed * Math.min(1, 0.3 + s.t) * dt;
        if (s.y < -60) s.gone = true;
      }
      const swayAmp = s.state === 'hang' ? 5 : 2;
      s.drawX = s.x + Math.sin(game.time * 2.4 + s.phase) * swayAmp;
    }
    spiders = spiders.filter((s) => !s.gone);
  }

  function updateBats(dt) {
    const { W } = view;
    for (const b of bats) {
      b.t += dt;
      b.u += dt / b.cross;
      const u = b.u;
      b.x = b.dir > 0 ? lerp(-50, W + 50, u) : lerp(W + 50, -50, u);
      b.prevY = b.y;
      b.y = b.y0 + b.depth * Math.sin(Math.PI * clamp(u, 0, 1)) + Math.sin(b.t * 5) * 4;
      if (u > 1.02) b.gone = true;
    }
    bats = bats.filter((b) => !b.gone);
  }

  function updateLantern(dt) {
    if (!lantern) return;
    lantern.age += dt;
    const bobY = lantern.y + Math.sin(lantern.age * 2 + lantern.phase) * 7;
    const body = mothBody();
    if (Math.hypot(body.x - lantern.x, body.y - bobY) < MOTH_RADIUS + 24) {
      game.power = POWER_TIME;
      sfx.power();
      burst(lantern.x, bobY, 28, [PAL.core, PAL.warm, PAL.amber, PAL.orange], 240);
      popup(lantern.x, bobY - 34, 'Lantern glow!', PAL.warm, 24);
      lantern = null;
      game.spawn.lantern = rand(16, 24);
      return;
    }
    if (lantern.age > lantern.life) {
      lantern = null;
      game.spawn.lantern = rand(12, 20);
    }
  }

  function checkHits() {
    if (game.invuln > 0 || game.power > 0) return;
    const body = mothBody();
    let hitBy = null;
    for (const s of spiders) {
      if (s.state === 'warn') continue;
      if (Math.hypot(body.x - s.drawX, body.y - (s.y + 7)) < MOTH_RADIUS + 13) hitBy = { x: s.drawX, y: s.y + 7 };
    }
    for (const b of bats) {
      if (Math.hypot(body.x - b.x, body.y - (b.y + 8)) < MOTH_RADIUS + 14) hitBy = { x: b.x, y: b.y + 8 };
    }
    if (!hitBy) return;

    game.lives -= 1;
    game.invuln = HIT_INVULN;
    game.shake = 0.3;
    game.hitFlash = 1;
    sfx.hit();
    burst(body.x, body.y, 14, [PAL.mauve, PAL.cream, PAL.shade], 180);
    // knock the moth away from whatever hit it
    const dx = body.x - hitBy.x;
    const dy = body.y - hitBy.y;
    const len = Math.hypot(dx, dy) || 1;
    moth.vx = (dx / len) * 420;
    moth.vy = (dy / len) * 420;
    if (game.lives <= 0) gameOver();
  }

  // ---------------------------------------------------------------------------
  // Drawing helpers
  // ---------------------------------------------------------------------------
  function drawSprite(name, x, y, size, opts = {}) {
    const s = sprites[name];
    if (!s) return;
    const w = size ?? s.w;
    const h = (w * s.h) / s.w;
    ctx.save();
    ctx.translate(x, y);
    if (opts.rot) ctx.rotate(opts.rot);
    if (opts.flip) ctx.scale(-1, 1);
    if (opts.alpha !== undefined) ctx.globalAlpha *= opts.alpha;
    ctx.drawImage(s.canvas, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  function drawGlow(x, y, size, alpha) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.drawImage(glowCanvas, x - size / 2, y - size / 2, size, size);
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function font(size, weight = 700) {
    return `${weight} ${Math.round(size)}px ${FONT}`;
  }

  // Outlined text in the palette, shrunk to fit maxWidth when given.
  function text(str, x, y, size, color, opts = {}) {
    const { align = 'center', weight = 700, outline = PAL.ink, outlineWidth = size / 6, maxWidth = 0 } = opts;
    ctx.font = font(size, weight);
    if (maxWidth) {
      const w = ctx.measureText(str).width;
      if (w > maxWidth) {
        size = (size * maxWidth) / w;
        ctx.font = font(size, weight);
      }
    }
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    if (outline) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, outlineWidth);
      ctx.strokeStyle = outline;
      ctx.strokeText(str, x, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function panel(x, y, w, h) {
    ctx.save();
    roundRect(x, y, w, h, 22);
    ctx.fillStyle = rgba(PAL.deep, 0.9);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = PAL.ink;
    ctx.stroke();
    roundRect(x + 6, y + 6, w - 12, h - 12, 17);
    ctx.lineWidth = 2;
    ctx.strokeStyle = PAL.light;
    ctx.stroke();
    ctx.restore();
  }

  function pillButton(cx, cy, w, h, label, enabled = true) {
    const pulse = enabled ? 1 + Math.sin(game.time * 4) * 0.03 : 1;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);
    ctx.globalAlpha = enabled ? 1 : 0.45;
    if (enabled) drawGlow(0, 0, w * 1.5, 0.35);
    roundRect(-w / 2, -h / 2, w, h, h / 2);
    const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    grad.addColorStop(0, PAL.core);
    grad.addColorStop(0.45, PAL.warm);
    grad.addColorStop(1, PAL.amber);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = PAL.ink;
    ctx.stroke();
    text(label, 0, 2, h * 0.46, PAL.ink, { outline: null, weight: 800 });
    ctx.restore();
  }

  function uiScale() {
    return clamp(Math.min(view.W / 560, view.H / 500), 0.85, 1.25);
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  function render() {
    const { W, H, px } = view;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!ready) {
      ctx.setTransform(px, 0, 0, px, 0, 0);
      text('Loading the garden…', W / 2, H / 2, 26, PAL.cream);
      return;
    }

    let sx = 0;
    let sy = 0;
    if (game.shake > 0) {
      const m = game.shake * 18;
      sx = rand(-m, m);
      sy = rand(-m, m);
    }
    ctx.setTransform(px, 0, 0, px, sx * px, sy * px);
    ctx.imageSmoothingQuality = 'high';

    drawScene();
    if (game.state !== 'title') drawWorld();
    drawParticles();
    if (game.hitFlash > 0) {
      ctx.fillStyle = rgba(PAL.red, game.hitFlash * 0.18);
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }

    ctx.setTransform(px, 0, 0, px, 0, 0);
    if (game.state === 'title') drawTitle();
    else drawHud();
    if (game.state === 'paused') drawPaused();
    if (game.state === 'over') drawGameOver();
    drawMuteButton();
  }

  function parallax(k) {
    return (0.5 - moth.x / view.W) * k;
  }

  function drawScene() {
    const { W, H } = view;
    const t = game.time;
    ctx.drawImage(bgCanvas, 0, 0, W, H);

    for (const s of stars) {
      const tw = 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
      ctx.globalAlpha = 0.2 + 0.8 * tw * tw;
      ctx.fillStyle = s.warm ? PAL.warm : PAL.core;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const groundTop = H - GROUND_H;
    const backShift = parallax(16);
    for (const dcr of decorBack) {
      drawSprite(dcr.kind, dcr.x + backShift, groundTop + 24 - dcr.size / 2, dcr.size, { flip: dcr.flip, alpha: 0.6 });
    }
    const frontShift = parallax(7);
    ctx.drawImage(groundCanvas, -GROUND_H + frontShift, groundTop, groundCanvas.logicalWidth, GROUND_H);
    for (const dcr of decorFront) {
      drawSprite(dcr.kind, dcr.x + frontShift, groundTop + 36 - dcr.size / 2, dcr.size, { flip: dcr.flip });
    }

    for (const f of fireflies) {
      const x = (((f.bx + f.drift * t + Math.sin(t * f.sx + f.phase) * f.ax) % W) + W) % W;
      const y = f.by + Math.cos(t * f.sy + f.phase) * f.ay;
      const a = 0.35 + 0.35 * Math.sin(t * 2 + f.phase * 3);
      drawGlow(x, y, 26, a);
      ctx.fillStyle = PAL.warm;
      ctx.globalAlpha = 0.5 + a;
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawWorld() {
    const t = game.time;

    if (lantern) {
      const y = lantern.y + Math.sin(lantern.age * 2 + lantern.phase) * 7;
      const left = lantern.life - lantern.age;
      const visible = left > 2 || Math.floor(left * 8) % 2 === 0;
      const appear = easeOut(clamp(lantern.age / 0.4, 0, 1));
      drawGlow(lantern.x, y, 150 + Math.sin(t * 3) * 12, 0.55 * appear);
      if (visible) drawSprite('golden-lantern', lantern.x, y, 58 * appear, { rot: Math.sin(lantern.age * 1.6) * 0.08 });
    }

    for (const m of motes) {
      const left = m.life - m.age;
      const fadeIn = clamp(m.age / 0.35, 0, 1);
      const fadeOut = left < 1.5 ? (Math.floor(left * 10) % 2 ? 0.35 : 0.9) : 1;
      const y = m.y + m.bob;
      drawGlow(m.x, y, 46, 0.35 * fadeIn * fadeOut);
      drawSprite('light-mote', m.x, y, 32 * easeOut(fadeIn), { alpha: fadeOut });
    }

    // spiders: the silk thread runs to the top of the screen
    for (const s of spiders) {
      if (s.state === 'warn') {
        const len = 6 + (s.t / s.warn) * 26;
        ctx.strokeStyle = rgba(PAL.cream, 0.7);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(s.x, 0);
        ctx.lineTo(s.x + Math.sin(t * 9) * 1.5, len);
        ctx.stroke();
        drawGlow(s.x, len, 14, 0.5 + 0.3 * Math.sin(t * 12));
        continue;
      }
      ctx.strokeStyle = rgba(PAL.cream, 0.65);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s.x, 0);
      ctx.lineTo(s.drawX, s.y - 30);
      ctx.stroke();
      drawSprite('spider', s.drawX, s.y, 64);
    }

    for (const b of bats) {
      if (b.x < -30 || b.x > view.W + 30) {
        drawEdgeWarning(b);
        continue;
      }
      const frame = Math.floor(b.t / 0.12) % 2 ? 'bat-2' : 'bat-1';
      const tilt = clamp((b.y - b.prevY) * 0.04, -0.3, 0.3) * b.dir;
      drawSprite(frame, b.x, b.y, 64, { rot: tilt });
    }

    drawMoth();

    for (const p of popups) {
      const a = 1 - p.age / p.life;
      ctx.globalAlpha = a;
      text(p.text, p.x, p.y, p.size, p.color, { weight: 800 });
      ctx.globalAlpha = 1;
    }
  }

  function drawEdgeWarning(b) {
    const x = b.dir > 0 ? 16 : view.W - 16;
    const y = clamp(b.y + 8, 30, view.floor);
    const a = 0.5 + 0.5 * Math.sin(game.time * 14);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(b.dir > 0 ? -1 : 1, 1);
    ctx.globalAlpha = 0.4 + 0.6 * a;
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(6, -10);
    ctx.lineTo(6, 10);
    ctx.closePath();
    ctx.fillStyle = PAL.red;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PAL.ink;
    ctx.stroke();
    ctx.restore();
  }

  function drawMoth() {
    const t = game.time;
    const bob = Math.sin(t * 3.1) * (moth.moving ? 2 : 3.5);
    const x = moth.x;
    const y = moth.y + bob;

    if (game.power > 0) {
      const pulse = 1 + Math.sin(t * 6) * 0.06;
      drawGlow(x, y, 230 * pulse, 0.6);
      drawGlow(x, y, 120 * pulse, 0.5);
      // timer ring around the moth
      const frac = game.power / POWER_TIME;
      const blink = game.power < 1.5 && Math.floor(game.power * 8) % 2 === 0;
      if (!blink) {
        ctx.lineCap = 'round';
        ctx.lineWidth = 6;
        ctx.strokeStyle = rgba(PAL.ink, 0.7);
        ctx.beginPath();
        ctx.arc(x, y + 2, 42, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.strokeStyle = PAL.warm;
        ctx.stroke();
      }
    } else {
      drawGlow(x, y + 4, 90, 0.22);
    }

    let alpha = 1;
    if (game.state === 'playing' && game.invuln > 0 && game.power <= 0 && game.lives < MAX_LIVES) {
      alpha = Math.floor(game.invuln * 12) % 2 ? 0.25 : 1;
    }
    if (game.state === 'over') alpha = Math.max(0, 1 - (1 - game.overDelay) * 2);
    if (alpha <= 0) return;

    const sprite = moth.moving ? (Math.floor(moth.flapT) % 2 ? 'moth-flap-2' : 'moth-flap-1') : 'moth-idle';
    const tilt = clamp(moth.vx / MOTH_SPEED, -1, 1) * 0.14;
    drawSprite(sprite, x, y, 64, { flip: moth.face < 0, rot: tilt, alpha });
  }

  function drawParticles() {
    if (!particles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of particles) {
      ctx.globalAlpha = 1 - p.age / p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHud() {
    const y = 14 + 18;
    for (let i = 0; i < MAX_LIVES; i++) {
      const alive = i < game.lives;
      drawSprite('heart', 14 + 18 + i * 40, y, 36, { alpha: alive ? 1 : 0.22 });
    }
    const scoreX = 14 + MAX_LIVES * 40 + 18;
    drawSprite('mote-counter', scoreX + 18, y, 38);
    text(String(game.score), scoreX + 42, y + 2, 30, PAL.core, { align: 'left', weight: 800 });

    if (game.power > 0) {
      const by = y + 38;
      drawSprite('golden-lantern', 14 + 16, by, 34);
      const bw = 108;
      roundRect(14 + 38, by - 6, bw, 12, 6);
      ctx.fillStyle = rgba(PAL.ink, 0.8);
      ctx.fill();
      roundRect(14 + 38, by - 6, Math.max(12, bw * (game.power / POWER_TIME)), 12, 6);
      ctx.fillStyle = PAL.warm;
      ctx.fill();
      roundRect(14 + 38, by - 6, bw, 12, 6);
      ctx.lineWidth = 2;
      ctx.strokeStyle = PAL.ink;
      ctx.stroke();
    }

    const pb = buttons.pause;
    if (game.state === 'paused') drawRoundButton(pb, 'play');
    else if (game.state === 'playing') drawSprite('pause-button', pb.x + pb.w / 2, pb.y + pb.h / 2, pb.w);
  }

  function drawRoundButton(btn, icon) {
    const cx = btn.x + btn.w / 2;
    const cy = btn.y + btn.h / 2;
    const r = btn.w * (14 / 32);
    const k = btn.w / 32;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fillStyle = PAL.mid;
    ctx.fill();
    ctx.lineWidth = 2 * k;
    ctx.strokeStyle = PAL.ink;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * (11 / 14), 0, TAU);
    ctx.strokeStyle = PAL.light;
    ctx.lineWidth = 2 * k;
    ctx.stroke();

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = PAL.cream;
    ctx.strokeStyle = PAL.ink;
    ctx.lineWidth = 2 * k;
    if (icon === 'play') {
      ctx.beginPath();
      ctx.moveTo(cx - 4 * k, cy - 7 * k);
      ctx.lineTo(cx + 7 * k, cy);
      ctx.lineTo(cx - 4 * k, cy + 7 * k);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // speaker
      ctx.beginPath();
      ctx.moveTo(cx - 9 * k, cy - 3.5 * k);
      ctx.lineTo(cx - 5 * k, cy - 3.5 * k);
      ctx.lineTo(cx + 1 * k, cy - 8 * k);
      ctx.lineTo(cx + 1 * k, cy + 8 * k);
      ctx.lineTo(cx - 5 * k, cy + 3.5 * k);
      ctx.lineTo(cx - 9 * k, cy + 3.5 * k);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (icon === 'muted') {
        ctx.strokeStyle = PAL.red;
        ctx.lineWidth = 2.5 * k;
        ctx.beginPath();
        ctx.moveTo(cx + 4 * k, cy - 4 * k);
        ctx.lineTo(cx + 10 * k, cy + 4 * k);
        ctx.moveTo(cx + 10 * k, cy - 4 * k);
        ctx.lineTo(cx + 4 * k, cy + 4 * k);
        ctx.stroke();
      } else {
        ctx.strokeStyle = PAL.cream;
        ctx.lineWidth = 2 * k;
        ctx.beginPath();
        ctx.arc(cx + 2 * k, cy, 4.5 * k, -0.9, 0.9);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + 2 * k, cy, 8 * k, -0.9, 0.9);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawMuteButton() {
    drawRoundButton(buttons.mute, audio.muted ? 'muted' : 'sound');
  }

  function dim(a = 0.55) {
    ctx.fillStyle = rgba(PAL.ink, a);
    ctx.fillRect(0, 0, view.W, view.H);
  }

  function drawTitle() {
    const { W, H } = view;
    const s = uiScale();
    const cx = W / 2;
    const cy = H / 2;
    const maxW = W - 40;

    // demo moth fluttering above the title
    drawGlow(moth.x, moth.y, 150, 0.45);
    const frame = Math.floor(moth.flapT) % 2 ? 'moth-flap-2' : 'moth-flap-1';
    drawSprite(frame, moth.x, moth.y, 96 * s, { flip: moth.face < 0, rot: Math.sin(game.time * 1.6) * 0.08 });

    ctx.save();
    ctx.shadowColor = rgba(PAL.warm, 0.7);
    ctx.shadowBlur = 24 * view.px;
    text('Moth & Lantern', cx, cy - 85 * s, 66 * s, PAL.warm, { weight: 800, maxWidth: maxW, outlineWidth: 10 * s });
    ctx.restore();
    text('a cozy night-garden arcade', cx, cy - 38 * s, 21 * s, PAL.mauve, { weight: 700, maxWidth: maxW });

    const lines = [
      ['Collect the floating light motes.', PAL.core],
      ['Dodge the spiders and the bats.', PAL.core],
      ['Grab the golden lantern for a warm, safe glow.', PAL.warm],
      ['Arrows / WASD, mouse, or drag a finger', PAL.cream],
    ];
    lines.forEach(([line, color], i) => {
      text(line, cx, cy + (8 + i * 29) * s, 19 * s, color, { weight: 700, maxWidth: maxW });
    });

    pillButton(cx, cy + 165 * s, 210 * s, 60 * s, 'Start');
    const best = game.best > 0 ? `Best: ${game.best}   ·   P / Esc pause   ·   M mute` : 'P / Esc pause   ·   M mute';
    text(best, cx, cy + 222 * s, 16 * s, PAL.mauve, { weight: 700, maxWidth: maxW });
  }

  function drawPaused() {
    const { W, H } = view;
    dim(0.5);
    const s = uiScale();
    const w = Math.min(W - 40, 380 * s);
    const h = 210 * s;
    panel(W / 2 - w / 2, H / 2 - h / 2, w, h);
    text('Paused', W / 2, H / 2 - 50 * s, 48 * s, PAL.warm, { weight: 800 });
    pillButton(W / 2, H / 2 + 20 * s, 180 * s, 54 * s, 'Resume');
    text('Tap, P or Esc to resume', W / 2, H / 2 + 72 * s, 16 * s, PAL.cream, { maxWidth: w - 30 });
  }

  function drawGameOver() {
    const { W, H } = view;
    dim(0.55);
    const s = uiScale();
    const w = Math.min(W - 40, 400 * s);
    const h = 320 * s;
    const top = H / 2 - h / 2;
    const cx = W / 2;
    panel(cx - w / 2, top, w, h);
    text('Game over', cx, top + 52 * s, 50 * s, PAL.warm, { weight: 800, maxWidth: w - 40 });

    drawSprite('mote-counter', cx - 70 * s, top + 118 * s, 40 * s);
    text(String(game.score), cx - 42 * s, top + 120 * s, 44 * s, PAL.core, { align: 'left', weight: 800 });
    text(`Best: ${game.best}`, cx, top + 170 * s, 22 * s, PAL.cream, { weight: 700 });
    if (game.newBest) {
      const wob = 1 + Math.sin(game.time * 6) * 0.06;
      ctx.save();
      ctx.translate(cx + w / 2 - 60 * s, top + 112 * s);
      ctx.rotate(0.18);
      ctx.scale(wob, wob);
      text('New best!', 0, 0, 20 * s, PAL.amber, { weight: 800 });
      ctx.restore();
    }
    const ready = game.overDelay <= 0;
    pillButton(cx, top + 232 * s, 220 * s, 58 * s, 'Play again', ready);
    text('Tap, Enter or Space', cx, top + 286 * s, 15 * s, PAL.mauve, { maxWidth: w - 30 });
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (ready) update(dt);
    render();
    requestAnimationFrame(frame);
  }

  // A tiny read-only handle that makes automated testing easier.
  window.mothAndLantern = {
    get state() {
      return game.state;
    },
    get score() {
      return game.score;
    },
    get lives() {
      return game.lives;
    },
    get moth() {
      return { x: moth.x, y: moth.y, face: moth.face, moving: moth.moving };
    },
    get world() {
      return { W: view.W, H: view.H };
    },
    get pickups() {
      return {
        motes: motes.map((m) => ({ x: m.x, y: m.y + m.bob })),
        lantern: lantern && { x: lantern.x, y: lantern.y },
        power: game.power,
      };
    },
  };

  resize();
  buildGlow();
  requestAnimationFrame(frame);
  loadImages()
    .then(() => {
      ready = true;
      resize();
      game.state = 'title';
    })
    .catch((err) => {
      console.error(err);
    });
})();
