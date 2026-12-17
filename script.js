(() => {
  const root = document.documentElement;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FONT = 'ui-monospace, Menlo, Consolas, monospace';

  /* ---------------- Day / night ---------------- */
  const PALETTE = {
    night: {
      grass: ['#1a2e22', '#24402f', '#32583f', '#467a53'], // back -> front
      flower: ['#7a2b52', '#ec4899'],
      cloud: ['#2a2a32', '#3b3b45'],
      flyer: '#55555f',
      meta: '#0b0b0c',
    },
    day: {
      grass: ['#bcd5b3', '#93bb8a', '#66a064', '#3f7d47'],
      flower: ['#f2a7c9', '#db2777'],
      cloud: ['#c3cfdb', '#a9b8c8'],
      flyer: '#3f4652',
      meta: '#dfeaf3',
    },
  };
  const BUTTERFLY = ['#f59e0b', '#db2777', '#8b5cf6', '#0ea5e9'];
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  const toggle = document.getElementById('theme-toggle');
  let mode, pal;

  function applyTheme(next, save) {
    mode = next;
    pal = PALETTE[mode];
    root.dataset.theme = mode;
    metaTheme.content = pal.meta;
    toggle.setAttribute('aria-label', mode === 'day' ? 'Switch to night mode' : 'Switch to day mode');
    if (save) try { localStorage.setItem('theme', mode); } catch (e) {}
    flyer = null; nextFlyer = 0; // swap birds <-> drones right away
    if (reduceMotion && W) render(0, 0);
  }
  toggle.addEventListener('click', () => applyTheme(mode === 'day' ? 'night' : 'day', true));
  // follow the device setting until the visitor picks one
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', (e) => {
    let saved = null;
    try { saved = localStorage.getItem('theme'); } catch (err) {}
    if (!saved) applyTheme(e.matches ? 'day' : 'night', false);
  });

  /* ---------------- Canvases ---------------- */
  const grass = document.getElementById('grass'), ctx = grass.getContext('2d');
  const sky = document.getElementById('sky'), sctx = sky.getContext('2d');
  const mouse = { x: -1e4, y: -1e4 };
  let W = 0, H = 0, lineH = 14, blades = [], flies = [], flyTop = 0;
  let SW = 0, SH = 0, cfs = 14, clouds = [], band = 100;
  let flyer = null, nextFlyer = 0, lastT = 0;

  function fit(canvas, c) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [w, h];
  }

  const SHAPES = [
    ['      .--.', '   .-(    ).', '  (___.__)__)'],
    ['     _  _', '   ( `   )_', '  (    )    `)', '(_   (_ .  _) _)'],
    ['    .-~~~-.', '  .(       ).', ' (___.___ __)'],
    ['   .--.', ' .(    )-.', '(___.__)__)'],
  ];
  // clouds stay in the open sky above the text
  const cloudY = (c) => 6 + Math.random() * Math.max(0, band - c.size * 1.1 * c.shape.length - 6);

  function build() {
    /* grass */
    [W, H] = fit(grass, ctx);
    const fs = W < 600 ? 12 : 14;
    lineH = fs * 0.95;
    ctx.font = `${fs}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const step = ctx.measureText('|').width * 1.15;
    const maxRows = Math.min(11, Math.floor(H / lineH));
    blades = [];
    for (let x = -step; x < W + step; x += step) {
      for (let j = 0, n = 1 + (Math.random() < 0.35); j < n; j++) {
        const depth = Math.random();
        const hill = 0.75 + 0.25 * Math.sin(x * 0.006 + 1); // gentle rolling height
        blades.push({
          x: x + (Math.random() - 0.5) * step,
          rows: 2 + Math.round((maxRows - 2) * hill * (0.25 + 0.75 * depth) * (0.5 + 0.5 * Math.random())),
          color: Math.min(3, Math.floor(depth * 4)),
          flower: depth > 0.55 && Math.random() < 0.03,
          stiff: 0.7 + Math.random() * 0.6,
          lean: 0, vel: 0,
        });
      }
    }
    blades.sort((a, b) => a.color - b.color); // back to front, one fillStyle per layer

    /* insects: fireflies at night, butterflies by day */
    flyTop = Math.max(4, H - maxRows * lineH - 60);
    flies = [];
    for (let i = 0, n = W < 600 ? 7 : 14; i < n; i++) {
      flies.push({
        x: Math.random() * W, y: flyTop + Math.random() * (H - flyTop - 20),
        vx: 0, vy: 0, dir: Math.random() * 6.28,
        speed: 12 + Math.random() * 16,
        phase: Math.random() * 6.28, rate: 0.8 + Math.random() * 1.2,
      });
    }

    /* sky */
    [SW, SH] = fit(sky, sctx);
    cfs = SW < 600 ? 11 : 14;
    band = Math.max(50, document.querySelector('.card').getBoundingClientRect().top - 12);
    clouds = [];
    for (let i = 0, n = SW < 600 ? 3 : SW < 1000 ? 4 : 6; i < n; i++) {
      const depth = Math.random();
      const c = {
        shape: SHAPES[i % SHAPES.length],
        x: (i / n) * SW + Math.random() * (SW / n),
        size: cfs * (0.8 + 0.45 * depth),
        speed: 6 + 14 * depth, // nearer clouds drift faster (parallax)
        near: depth > 0.5 ? 1 : 0,
      };
      c.y = cloudY(c);
      clouds.push(c);
    }
    clouds.sort((a, b) => a.speed - b.speed);
  }

  /* birds (day) or a drone (night) crossing the sky now and then */
  function spawnFlyer(s) {
    const ltr = Math.random() < 0.7;
    const y = 14 + Math.random() * Math.max(10, band - 40);
    if (mode === 'day') {
      const n = 3 + ((Math.random() * 3) | 0), members = [];
      for (let i = 0; i < n; i++) {
        const k = Math.ceil(i / 2), side = i % 2 ? 1 : -1; // V formation
        members.push({ dx: (ltr ? -1 : 1) * k * 18, dy: side * k * 9, phase: Math.random() * 6.28 });
      }
      flyer = { kind: 'birds', x: ltr ? -40 : SW + 40, y, vx: (ltr ? 1 : -1) * (45 + Math.random() * 25), members };
    } else {
      flyer = { kind: 'drone', x: ltr ? -60 : SW + 60, y, vx: (ltr ? 1 : -1) * (28 + Math.random() * 18), phase: s };
    }
  }

  function drawFlyer(s, dt) {
    if (!flyer) {
      if (!nextFlyer) nextFlyer = s + 1.5;
      if (s >= nextFlyer) spawnFlyer(s);
      return;
    }
    const f = flyer;
    f.x += f.vx * dt;
    sctx.fillStyle = pal.flyer;
    if (f.kind === 'birds') {
      sctx.font = `${cfs + 2}px ${FONT}`;
      for (const m of f.members) {
        const flap = Math.sin(s * 9 + m.phase) > 0 ? 'v' : '-';
        sctx.fillText(flap, f.x + m.dx, f.y + m.dy + Math.sin(s * 2 + m.phase) * 2);
      }
    } else {
      sctx.font = `${cfs}px ${FONT}`;
      const y = f.y + Math.sin((s - f.phase) * 1.5) * 4;
      const body = Math.sin(s * 40) > 0 ? '=[o]=' : '-[o]-'; // spinning props
      sctx.fillText(body, f.x, y);
      const w = sctx.measureText(body).width;
      // blinking navigation lights
      if (Math.sin(s * 5) > 0.5) { sctx.fillStyle = '#ef4444'; sctx.fillText('.', f.x - 4, y + 4); }
      if (Math.sin(s * 5 + 2) > 0.5) { sctx.fillStyle = '#22c55e'; sctx.fillText('.', f.x + w, y + 4); }
    }
    if (f.x < -120 || f.x > SW + 120) { flyer = null; nextFlyer = s + 5 + Math.random() * 9; }
  }

  /* ---------------- Simulation ---------------- */
  function update(s, dt) {
    const gust = 0.65 + 0.35 * Math.sin(s * 0.3) * Math.sin(s * 0.17 + 2);
    const mx = mouse.x, my = mouse.y - grass.getBoundingClientRect().top;
    const R = W < 600 ? 70 : 100;

    for (const b of blades) {
      // wind: a few travelling waves, stronger during gusts
      const w = 0.5 * Math.sin(b.x * 0.004 - s * 1.1)
              + 0.3 * Math.sin(b.x * 0.012 - s * 1.9 + 1.3)
              + 0.12 * Math.sin(b.x * 0.035 - s * 3.3);
      let target = (0.3 + 0.45 * w * gust) / b.stiff;
      // cursor: blades near the pointer bend away from it
      const dx = b.x - mx, top = H - b.rows * lineH;
      if (Math.abs(dx) < R && my > top - R * 0.6 && my < H + R * 0.4) {
        const f = 1 - Math.abs(dx) / R;
        target += Math.sign(dx || 1) * f * f * 1.8;
      }
      target = Math.max(-1.6, Math.min(1.6, target));
      // spring towards target so blades whip back smoothly
      b.vel = (b.vel + (target - b.lean) * 0.07) * 0.86;
      b.lean += b.vel;
    }

    for (const f of flies) {
      f.dir += (Math.random() - 0.5) * 0.35; // lazy wandering flight
      let ax = Math.cos(f.dir) * f.speed, ay = Math.sin(f.dir) * f.speed * 0.6;
      if (f.y < flyTop) ay += 25; else if (f.y > H - 12) ay -= 25;
      const dx = f.x - mx, dy = f.y - my, d = Math.hypot(dx, dy);
      if (d < R * 1.2) { // scatter from the cursor
        const k = (1 - d / (R * 1.2)) * 260;
        ax += (dx / (d || 1)) * k; ay += (dy / (d || 1)) * k;
      }
      f.vx += (ax - f.vx) * 0.05; f.vy += (ay - f.vy) * 0.05;
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.x < -10) f.x = W + 10; else if (f.x > W + 10) f.x = -10;
    }

    for (const c of clouds) {
      c.x += c.speed * (0.6 + 0.6 * gust) * dt;
      if (c.x > SW + 10) { c.x = -c.size * 10; c.y = cloudY(c); }
    }
  }

  /* ---------------- Rendering ---------------- */
  function render(s, dt) {
    ctx.clearRect(0, 0, W, H);
    let color = -1;
    for (const b of blades) {
      if (b.color !== color) { color = b.color; ctx.fillStyle = pal.grass[color]; }
      const L = b.lean, h = b.rows * lineH;
      for (let k = 0; k < b.rows; k++) {
        const t = (k + 1) / b.rows;
        const x = b.x + L * t * t * h * 0.55;
        const y = H - k * lineH * (1 - 0.12 * Math.abs(L) * t);
        const slope = 1.1 * L * t;
        let ch = slope > 0.3 ? '/' : slope < -0.3 ? '\\' : '|';
        if (k === b.rows - 1) {
          if (b.flower) {
            ctx.fillStyle = pal.flower[b.color > 2 ? 1 : 0];
            ctx.fillText('*', x, y);
            ctx.fillStyle = pal.grass[color];
            continue;
          }
          if (ch === '|') ch = "'";
        }
        ctx.fillText(ch, x, y);
      }
    }

    ctx.save();
    if (mode === 'night') {
      // fireflies: soft pulsing glow
      ctx.fillStyle = '#e8f59a';
      ctx.shadowColor = '#d9f06a';
      ctx.shadowBlur = 8;
      for (const f of flies) {
        const glow = Math.sin(s * f.rate + f.phase);
        if (glow < -0.2) continue; // blinked off
        ctx.globalAlpha = 0.25 + 0.75 * Math.max(0, glow);
        ctx.fillText('•', f.x, f.y);
      }
    } else {
      // butterflies: half as many, flapping
      flies.forEach((f, i) => {
        if (i % 2) return;
        ctx.fillStyle = BUTTERFLY[(i / 2) % BUTTERFLY.length];
        ctx.fillText(Math.sin(s * 12 + f.phase) > 0 ? '}{' : '><', f.x, f.y);
      });
    }
    ctx.restore();

    sctx.clearRect(0, 0, SW, SH);
    for (const c of clouds) {
      sctx.font = `${c.size}px ${FONT}`;
      sctx.fillStyle = pal.cloud[c.near];
      c.shape.forEach((line, k) => sctx.fillText(line, c.x, c.y + (k + 1) * c.size * 1.1));
    }
    if (!reduceMotion) drawFlyer(s, dt);
  }

  function frame(t) {
    const s = t / 1000, dt = Math.min(0.05, (t - (lastT || t)) / 1000);
    lastT = t;
    update(s, dt);
    render(s, dt);
    requestAnimationFrame(frame);
  }

  applyTheme(root.dataset.theme === 'day' ? 'day' : 'night', false);
  build();
  let lastWidth = W;
  if (reduceMotion) { update(0, 0); render(1, 0); } else requestAnimationFrame(frame);

  let resizeTimer;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      // ignore height-only changes (mobile address bar showing/hiding)
      if (grass.clientWidth !== lastWidth) {
        build(); lastWidth = W;
        if (reduceMotion) { update(0, 0); render(1, 0); }
      }
    }, 150);
  });

  const setPointer = (e) => { mouse.x = e.clientX; mouse.y = e.clientY; };
  const clearPointer = () => { mouse.x = mouse.y = -1e4; };
  addEventListener('pointermove', setPointer, { passive: true });
  addEventListener('pointerdown', setPointer, { passive: true });
  addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') clearPointer(); });
  addEventListener('pointercancel', clearPointer);
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) clearPointer(); });
  addEventListener('blur', clearPointer);

  /* ---------------- Intro text ---------------- */
  if (reduceMotion) return;

  const bio = document.getElementById('bio');
  const links = document.querySelector('.links');
  const finalBio = bio.textContent;
  let done = false, typeTimer, i = 0;

  bio.textContent = '';
  bio.classList.add('typing');
  (function type() {
    if (done) return;
    bio.textContent = finalBio.slice(0, ++i);
    if (i < finalBio.length) typeTimer = setTimeout(type, 22);
    else setTimeout(() => bio.classList.remove('typing'), 1500);
  })();

  links.classList.add('reveal');
  setTimeout(() => links.classList.add('in'), 500);

  // tap / key to skip typing
  function finish() {
    if (done) return;
    done = true;
    clearTimeout(typeTimer);
    bio.textContent = finalBio;
    bio.classList.remove('typing');
    links.classList.add('in');
  }
  addEventListener('pointerdown', finish, { once: true });
  addEventListener('keydown', finish, { once: true });
})();
