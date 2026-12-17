// Site background: a living schema behind every page. Tables drift, foreign-key links carry small pulses of data,
// and every few seconds an audit scan finds a problem in one table (red) and fixes it (green).
// Colours come from the theme tokens; it pauses off-screen and draws a single still frame for reduced motion.
(() => {
  const canvas = document.querySelector('.site-bg');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  // lite (low-end device or data saver): fewer tables, fewer pixels, fewer frames; very weak devices get one still frame
  const lite = document.documentElement.classList.contains('lite'), weak = (navigator.hardwareConcurrency || 8) <= 2 || navigator.connection?.saveData;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || weak, FRAME = lite ? 1000 / 20 : 1000 / 30; // the background never needs 60 fps
  let drawn = 0;
  let W = 0, H = 0, dpr = 1, tables = [], links = [], pulses = [], scan = null, colors = {}, running = true, last = 0, nextScan = 1200;

  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const readColors = () => (colors = { tint: css('--tint'), red: css('--red'), green: css('--green'), ink: css('--secondary'), card: css('--surface'), line: css('--separator') });
  const rand = (a, b) => a + Math.random() * (b - a);

  function build() {
    const r = canvas.getBoundingClientRect();
    dpr = lite ? 1 : Math.min(devicePixelRatio || 1, 1.5);
    W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // ponytail: count scales with the screen area, capped at 36 for slow machines
    const n = Math.max(lite ? 8 : 12, Math.min(lite ? 14 : 36, Math.round(W * H / (lite ? 60000 : 28000))));
    // spread on a loose grid, one table per cell, so they never pile up
    const cols = Math.max(2, Math.round(Math.sqrt(n * W / H))), rowsN = Math.ceil(n / cols), cw = W / cols, ch = H / rowsN;
    tables = Array.from({ length: n }, (_, i) => ({
      x: (i % cols) * cw + rand(8, Math.max(9, cw - 128)), y: (i / cols | 0) * ch + rand(8, Math.max(9, ch - 70)), w: rand(78, 118), rows: 2 + (Math.random() * 3 | 0),
      vx: rand(-.12, .12), vy: rand(-.08, .08), state: 0, t: 0, // state: 0 calm, 1 finding, 2 fixed
    }));
    links = [];
    tables.forEach((a, i) => {
      const near = tables.map((b, j) => [j, Math.hypot(a.x - b.x, a.y - b.y)]).filter(([j]) => j !== i).sort((p, q) => p[1] - q[1]);
      near.slice(0, 1 + (Math.random() < .5)).forEach(([j]) => {
        if (!links.some(l => (l.a === i && l.b === j) || (l.a === j && l.b === i))) links.push({ a: i, b: j });
      });
    });
    pulses = [];
  }

  const h = t => 16 + t.rows * 11; // table height: header + rows
  const anchor = (t, other) => ({ x: other.x > t.x ? t.x + t.w : t.x, y: t.y + 8 });

  function path(a, b) {
    const p = anchor(a, b), q = anchor(b, a), mx = (p.x + q.x) / 2;
    return [p, { x: mx, y: p.y }, { x: mx, y: q.y }, q]; // a cubic, like an ER connector
  }
  const at = ([p0, p1, p2, p3], t) => {
    const u = 1 - t;
    return { x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y };
  };

  function roundRect(x, y, w, hh, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, hh, r) : ctx.rect(x, y, w, hh); }

  function draw(dt) {
    ctx.clearRect(0, 0, W, H);
    // links
    ctx.lineWidth = 1.2;
    for (const l of links) {
      const c = path(tables[l.a], tables[l.b]);
      ctx.strokeStyle = colors.tint; ctx.globalAlpha = .32;
      ctx.beginPath(); ctx.moveTo(c[0].x, c[0].y); ctx.bezierCurveTo(c[1].x, c[1].y, c[2].x, c[2].y, c[3].x, c[3].y); ctx.stroke();
      // crow's-foot hint at the "many" end
      ctx.globalAlpha = .3; ctx.beginPath();
      const e = c[3], dir = c[3].x > c[2].x ? -1 : 1;
      ctx.moveTo(e.x + dir * 7, e.y); ctx.lineTo(e.x, e.y - 4); ctx.moveTo(e.x + dir * 7, e.y); ctx.lineTo(e.x, e.y + 4); ctx.stroke();
    }
    // data pulses travelling along links
    for (const p of pulses) {
      const l = links[p.l]; if (!l) continue;
      const pt = at(path(tables[l.a], tables[l.b]), p.t);
      ctx.globalAlpha = .75 * Math.sin(Math.PI * p.t); ctx.fillStyle = colors.tint;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 2.4, 0, 7); ctx.fill();
    }
    // tables
    for (const t of tables) {
      const hh = h(t), col = t.state === 1 ? colors.red : t.state === 2 ? colors.green : colors.tint;
      const glow = t.state ? Math.max(0, 1 - t.t / 2600) : 0;
      ctx.globalAlpha = .7 + glow * .3;
      ctx.fillStyle = colors.card; roundRect(t.x, t.y, t.w, hh, 6); ctx.fill();
      ctx.strokeStyle = t.state ? col : colors.line; ctx.lineWidth = t.state ? 1.5 : 1; ctx.stroke();
      ctx.fillStyle = col; ctx.globalAlpha = (.35 + glow * .5); roundRect(t.x, t.y, t.w, 12, [6, 6, 0, 0]); ctx.fill();
      ctx.globalAlpha = .28; ctx.fillStyle = colors.ink;
      for (let i = 0; i < t.rows; i++) {
        const y = t.y + 19 + i * 11;
        ctx.fillRect(t.x + 7, y, t.w * (i % 2 ? .38 : .5), 3);
        ctx.fillRect(t.x + t.w * .64, y, t.w * .26, 3);
      }
      if (t.state === 2 && glow > 0) { // a small check mark when fixed
        ctx.globalAlpha = glow; ctx.strokeStyle = colors.green; ctx.lineWidth = 2; ctx.beginPath();
        ctx.moveTo(t.x + t.w - 16, t.y + hh / 2 + 2); ctx.lineTo(t.x + t.w - 12, t.y + hh / 2 + 6); ctx.lineTo(t.x + t.w - 5, t.y + hh / 2 - 3); ctx.stroke();
      }
    }
    // audit scan ring
    if (scan) {
      const p = scan.t / 900;
      ctx.globalAlpha = Math.max(0, .5 * (1 - p)); ctx.strokeStyle = colors.tint; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(scan.x, scan.y, 14 + p * 70, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function step(dt) {
    for (const t of tables) {
      t.x += t.vx * dt * .06; t.y += t.vy * dt * .06;
      if (t.x < 10 || t.x + t.w > W - 10) t.vx *= -1;
      if (t.y < 10 || t.y + h(t) > H - 10) t.vy *= -1;
      if (t.state) {
        t.t += dt;
        if (t.state === 1 && t.t > 1400) { t.state = 2; t.t = 0; }       // found, then fixed
        else if (t.state === 2 && t.t > 2600) { t.state = 0; t.t = 0; }  // fades back to calm
      }
    }
    if (Math.random() < dt / 260 && links.length) pulses.push({ l: Math.random() * links.length | 0, t: 0, v: rand(.00035, .0006) });
    pulses.forEach(p => (p.t += p.v * dt));
    pulses = pulses.filter(p => p.t < 1);
    nextScan -= dt;
    if (nextScan <= 0) {
      const c = canvas.getBoundingClientRect(), blocks = [...document.querySelectorAll('.console, .card, .pane, .db-wrap, h1, h2, .sub, .doc p')].map(e => e.getBoundingClientRect());
      const hidden = t => blocks.some(r => t.x + c.left < r.right && t.x + t.w + c.left > r.left && t.y + c.top < r.bottom && t.y + h(t) + c.top > r.top);
      const calm = tables.filter(t => !t.state && !hidden(t)); // scan only tables you can see, not behind cards or text
      const t = calm[Math.random() * calm.length | 0];
      if (t) { scan = { x: t.x + t.w / 2, y: t.y + h(t) / 2, t: 0 }; t.state = 1; t.t = 0; }
      nextScan = rand(2200, 3600);
    }
    if (scan && (scan.t += dt) > 900) scan = null;
  }

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (now - drawn < FRAME) return; // frame cap
    drawn = now;
    const dt = Math.min(80, now - (last || now)); last = now;
    step(dt); draw(dt);
  }

  readColors(); build();
  if (still) { tables[1] && (tables[1].state = 2); draw(0); }
  else requestAnimationFrame(frame);

  addEventListener('resize', () => { build(); if (still) draw(0); });
  // re-read colours when the theme flips
  new MutationObserver(() => { readColors(); if (still) draw(0); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  // pause while the tab is hidden
  if (!still) {
    const go = on => { if (on && !running) { running = true; last = 0; requestAnimationFrame(frame); } else if (!on) running = false; };
    new IntersectionObserver(([e]) => go(e.isIntersecting && !document.hidden)).observe(canvas);
    document.addEventListener('visibilitychange', () => go(!document.hidden && canvas.getBoundingClientRect().bottom > 0));
  }
})();
