// Page motion with GSAP (ScrollTrigger + SplitText).
// Wide screens: the landing page is one big diagram. Each part sits on a canvas and scrolling moves a camera
// along the connectors: right, down, left, down, zoom out over parts 1-5, down into part 6, far right, down.
// Phones and reduced motion: a normal vertical page; each part fades in once.
// If the CDN fails nothing breaks: the page shows without animation.
addEventListener('DOMContentLoaded', () => {
  const root = document.documentElement;
  if (!window.gsap) { root.classList.remove('pre-anim'); return; }
  gsap.registerPlugin(ScrollTrigger, ...(window.SplitText ? [SplitText] : []));
  const $$ = (s, el = document) => gsap.utils.toArray(s, el);

  // one entrance per part, used by the scroll triggers and by the camera
  // The part's frame is always there; what is inside stays hidden until the part is entered, then fades in once.
  const entered = new WeakSet();
  const texts = sec => $$(':scope > .wrap > h2, :scope > .wrap > p, .doc h2', sec), boxes = sec => $$('.card, .pane, .db-wrap', sec);
  const conceal = sec => { gsap.set(texts(sec), { y: 24, autoAlpha: 0 }); gsap.set(boxes(sec), { y: 36, autoAlpha: 0 }); };
  const enter = sec => {
    if (!sec || entered.has(sec)) return;
    entered.add(sec);
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    tl.to(texts(sec), { y: 0, autoAlpha: 1, duration: .7, stagger: .08 })
      .to(boxes(sec), { y: 0, autoAlpha: 1, duration: .7, stagger: .08 }, '-=.45');
    $$('[data-count]', sec).forEach(el => { // numbers count up (4 criticals count down to 0)
      const to = +el.dataset.count, from = +(el.dataset.from || 0), dec = +(el.dataset.dec || 0), o = { v: from };
      tl.to(o, { v: to, duration: 1.6, ease: 'power2.out', onUpdate: () => (el.textContent = o.v.toFixed(dec)) }, .3);
    });
    const after = sec.querySelector('#baAfter'); // the migration prints like a terminal, then the tallies pop
    if (after) tl.fromTo(after, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 2, ease: 'steps(28)' }, .4)
      .from($$('.tally .lvl', sec), { scale: 0, duration: .45, stagger: .08, ease: 'back.out(3)' }, '-=.4');
  };
  const reset = sec => $$('[data-count]', sec).forEach(el => (el.textContent = (+(el.dataset.from || 0)).toFixed(+(el.dataset.dec || 0))));

  gsap.matchMedia().add({
    // the journey needs a big screen, a mouse or trackpad (touch scrolling a pinned stage feels sticky) and a capable device
    journey: '(min-width: 1100px) and (min-height: 620px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
    still: '(prefers-reduced-motion: reduce)',
  }, ctx => {
    const { still } = ctx.conditions, lite = root.classList.contains('lite'), journey = ctx.conditions.journey && !lite;
    if (still) return;

    // scroll progress along the bottom edge of the nav
    const bar = Object.assign(document.createElement('div'), { className: 'progress' });
    document.querySelector('.nav')?.append(bar);
    gsap.to(bar, { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: .3 } });

    // hero: headline word by word, then the rest, then the live audit card
    const h1 = document.querySelector('.hero h1');
    if (h1) {
      const words = window.SplitText ? SplitText.create(h1, { type: 'words', mask: 'words' }).words : [h1];
      gsap.timeline({ defaults: { ease: 'power3.out' } })
        .from(words, { yPercent: 110, duration: .9, stagger: .07 })
        .from('.hero .sub', { y: 18, autoAlpha: 0, duration: .7 }, '-=.55')
        .from('.hero .ctas .btn', { y: 16, autoAlpha: 0, stagger: .1, duration: .55 }, '-=.45')
        .from('.hero .console', { y: 60, autoAlpha: 0, rotateX: 10, transformPerspective: 1000, transformOrigin: '50% 100%', duration: 1.1 }, '-=.9')
        .from('#demoOut li', { x: -14, autoAlpha: 0, stagger: .05, duration: .4 }, '-=.5');
    }
    root.classList.remove('pre-anim');

    // magnetic primary buttons: they lean toward the pointer
    if (!lite && matchMedia('(hover: hover)').matches) $$('.btn.big, .install .btn.primary').forEach(b => {
      const x = gsap.quickTo(b, 'x', { duration: .4, ease: 'power3' }), y = gsap.quickTo(b, 'y', { duration: .4, ease: 'power3' });
      b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); x((e.clientX - r.left - r.width / 2) * .25); y((e.clientY - r.top - r.height / 2) * .35); });
      b.addEventListener('pointerleave', () => { x(0); y(0); });
    });

    const secs = $$('main section, .doc');
    secs.forEach(s => { reset(s); conceal(s); });
    if (!journey || !document.querySelector('.hero')) {
      secs.forEach(s => ScrollTrigger.create({ trigger: s, start: 'top 80%', once: true, onEnter: () => enter(s) }));
      return;
    }
    return buildJourney(secs);
  });

  function buildJourney(secs) {
    const hero = document.querySelector('.hero'), main = document.querySelector('main'), parts = [hero, ...secs];
    const stage = Object.assign(document.createElement('div'), { className: 'stage' });
    const world = Object.assign(document.createElement('div'), { className: 'world' });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('wires');
    world.append(svg, ...parts); stage.append(world); main.before(stage);
    document.body.classList.add('journey');

    // lay the parts out: P1, right P2, down P3, left P4, down P5, (zoom out), down P6, far right P7, down P8...
    const W = 1240, gx = 360, gy = 280, far = 1500, box = [];
    const put = (i, x, y) => { gsap.set(parts[i], { x, y }); box[i] = { x, y, w: W, h: parts[i].offsetHeight }; };
    const bottom = (...is) => Math.max(...is.map(i => box[i].y + box[i].h));
    put(0, 0, 0);
    if (parts[1]) put(1, W + gx, 0);
    if (parts[2]) put(2, W + gx, bottom(0, 1) + gy);
    if (parts[3]) put(3, 0, box[2].y);
    if (parts[4]) put(4, 0, bottom(2, 3) + gy);
    for (let i = 5; i < parts.length; i++)
      i === 5 ? put(i, 0, bottom(4) + gy * 2) : i === 6 ? put(i, W + far, box[5].y) : put(i, box[i - 1].x, bottom(i - 1) + gy);

    // connectors between consecutive parts: a faint dashed track, and a bright wire that draws as the camera travels
    const wires = [];
    for (let i = 0; i < parts.length - 1; i++) {
      const a = box[i], b = box[i + 1], side = Math.abs(a.y - b.y) < 10;
      const ya = a.y + Math.min(a.h / 2, 300), yb = b.y + Math.min(b.h / 2, 300);
      const [x1, y1, x2, y2] = side ? (b.x > a.x ? [a.x + W, ya, b.x, yb] : [a.x, ya, b.x + W, yb]) : [a.x + W / 2, a.y + a.h, b.x + W / 2, b.y];
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const d = side ? `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}` : `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}`;
      svg.insertAdjacentHTML('beforeend', `<path class="track" d="${d}"/><path class="wire" d="${d}"/><circle class="port" cx="${x1}" cy="${y1}" r="10"/><circle class="port" cx="${x2}" cy="${y2}" r="10"/>`);
      const wire = svg.querySelectorAll('.wire')[i], len = wire.getTotalLength();
      gsap.set(wire, { strokeDasharray: len, strokeDashoffset: len });
      wires.push(wire);
    }
    const ext = box.reduce((m, b) => ({ x: Math.max(m.x, b.x + b.w), y: Math.max(m.y, b.y + b.h) }), { x: 0, y: 0 });
    gsap.set(svg, { attr: { width: ext.x + 40, height: ext.y + 40 } });

    // the camera looks at a point of the canvas at a zoom level
    const vw = stage.clientWidth, vh = stage.clientHeight, cam = { x: 0, y: 0, s: 1 };
    // each part is shown as large as it can be while the whole container fits on screen (up to 125% on big monitors)
    const fit = b => Math.min(1.25, vw * .92 / b.w, vh * .9 / b.h), mid = b => b.y + b.h / 2;
    const apply = () => gsap.set(world, { x: vw / 2 - cam.x * cam.s, y: vh / 2 - cam.y * cam.s, scale: cam.s });
    Object.assign(cam, { x: W / 2, y: mid(box[0]), s: fit(box[0]) }); apply();

    const tl = gsap.timeline({ defaults: { ease: 'power2.inOut' }, onUpdate: apply });
    const read = () => tl.to({}, { duration: .8 }); // hold on each part so it can be read
    tl.addLabel('top'); read();
    for (let i = 1; i < parts.length; i++) {
      const b = box[i], id = parts[i].id || 'p' + i;
      if (i === 5) { // zoom out over parts 1-5 as one diagram, then dive down into part 6 rising from below
        const s = Math.min(vw * .9 / (box[1].x + W), vh * .9 / bottom(4));
        tl.addLabel('overview').to(cam, { x: (box[1].x + W) / 2, y: bottom(4) / 2, s, duration: 2.2 }).to({}, { duration: .8 });
        tl.addLabel(id).to(wires[4], { strokeDashoffset: 0, duration: 1.2, ease: 'none' })
          .to(cam, { x: b.x + W / 2, y: mid(b), s: fit(b), duration: 2.2, ease: 'power3.inOut' }, '<');
      } else { // travel along the connector, pulling back mid-way; the road to part 7 pulls back further so it feels far
        const d = i === 6 ? 2.6 : 1.4, dip = i === 6 ? .34 : .7;
        tl.addLabel(id).to(wires[i - 1], { strokeDashoffset: 0, duration: d, ease: 'none' })
          .to(cam, { x: b.x + W / 2, y: mid(b), duration: d }, '<')
          .to(cam, { s: Math.min(fit(box[i - 1]), fit(b)) * dip, duration: d / 2, ease: 'sine.out' }, '<')
          .to(cam, { s: fit(b), duration: d / 2, ease: 'sine.in' }, '>');
      }
      tl.call(enter, [parts[i]]); // only once the camera has arrived
      read();
    }

    const st = ScrollTrigger.create({ trigger: stage, start: 'top 60px', end: () => '+=' + tl.duration() * 520, pin: true, scrub: .8, animation: tl });
    const go = e => { // nav links move the camera to their part
      const href = e.target.closest('a[href^="#"]')?.getAttribute('href'), id = href?.slice(1);
      if (!href || (id !== 'top' && tl.labels[id] === undefined)) return;
      e.preventDefault();
      scrollTo({ top: id === 'top' ? 0 : st.labelToScroll(id) + 2, behavior: 'smooth' });
    };
    document.addEventListener('click', go, true);
    let t; const onResize = () => { clearTimeout(t); t = setTimeout(() => location.reload(), 400); }; // ponytail: the layout depends on the viewport, so a resize rebuilds by reloading
    addEventListener('resize', onResize);

    return () => { // leaving journey mode (e.g. reduced motion switched on): back to a normal column
      document.removeEventListener('click', go, true); removeEventListener('resize', onResize);
      gsap.set(parts, { clearProps: 'transform' });
      stage.before(hero); main.append(...secs); stage.remove();
      document.body.classList.remove('journey');
    };
  }
});
