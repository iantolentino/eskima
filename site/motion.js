// Page motion with GSAP (ScrollTrigger + SplitText). Every effect lives inside a
// prefers-reduced-motion check, so people who ask for less motion get a still page.
// If the CDN fails, nothing breaks: the page simply shows without animation.
addEventListener('DOMContentLoaded', () => { // after site.js has turned <i data-lucide> into SVGs
  const root = document.documentElement;
  if (!window.gsap) { root.classList.remove('pre-anim'); return; }
  gsap.registerPlugin(ScrollTrigger, ...(window.SplitText ? [SplitText] : []));
  const $$ = s => gsap.utils.toArray(s);
  const words = el => (window.SplitText ? SplitText.create(el, { type: 'words', mask: 'words' }).words : [el]);

  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
    // scroll progress along the bottom edge of the nav
    const bar = Object.assign(document.createElement('div'), { className: 'progress' });
    document.querySelector('.nav')?.append(bar);
    gsap.to(bar, { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: .3 } });

    // hero: eyebrow, headline word by word, then the rest, then the live audit card
    const h1 = document.querySelector('.hero h1');
    if (h1) {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.from('.hero .eyebrow', { y: 12, autoAlpha: 0, duration: .5 })
        .from(words(h1), { yPercent: 110, duration: .9, stagger: .07 }, '-=.2')
        .from('.hero .sub', { y: 18, autoAlpha: 0, duration: .7 }, '-=.55')
        .from('.hero .ctas .btn', { y: 16, autoAlpha: 0, scale: .94, stagger: .1, duration: .55 }, '-=.45')
        .from('.hero .console', { y: 60, autoAlpha: 0, rotateX: 10, transformPerspective: 1000, transformOrigin: '50% 100%', duration: 1.1 }, '-=.9')
        .from('#demoOut li', { x: -14, autoAlpha: 0, stagger: .05, duration: .4 }, '-=.5');
      root.classList.remove('pre-anim');
      // the card drifts a little slower than the page, for depth
      gsap.to('.hero .console', { y: -40, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
    }

    // every section heading rises in word by word
    $$('section h2, .doc h2').forEach(h => gsap.from(words(h), {
      yPercent: 105, autoAlpha: 0, duration: .8, stagger: .05, ease: 'power3.out',
      scrollTrigger: { trigger: h, start: 'top 88%', once: true },
    }));

    // cards, panes, table rows and list items arrive in small staggered waves
    const wave = (sel, from) => {
      const els = $$(sel);
      if (!els.length) return;
      gsap.set(els, { autoAlpha: 0, ...from });
      ScrollTrigger.batch(els, { start: 'top 90%', once: true,
        onEnter: b => gsap.to(b, { autoAlpha: 1, x: 0, y: 0, scale: 1, rotate: 0, duration: .75, stagger: .08, ease: 'power3.out', overwrite: true }) });
    };
    wave('#numbers .card, #see .card, #install .card', { y: 40 });
    wave('.steps .card', { y: 50, scale: .96 });
    wave('.pane', { y: 50 });
    wave('.cmds tr', { x: -30 });
    wave('.rules .card', { y: 40 });
    wave('.rules li', { x: -16 });
    wave('.doc table tr, .doc pre, .callout', { y: 16 });

    // icons in the "See it" cards spin in when their card arrives
    $$('#see .card h3 .lucide').forEach(ic => gsap.from(ic, { rotate: -120, scale: 0, duration: .8, ease: 'back.out(2)', scrollTrigger: { trigger: ic, start: 'top 90%', once: true } }));

    // step numbers: the dashed line after each number draws across
    $$('.steps .card').forEach((c, i) => gsap.fromTo(c, { '--draw': 0 }, { '--draw': 1, duration: .9, delay: .3 + i * .12, ease: 'power2.inOut', scrollTrigger: { trigger: c, start: 'top 90%', once: true } }));

    // the numbers count up (and 4 counts down to 0: the criticals Eskima fixed)
    $$('[data-count]').forEach(el => {
      const to = +el.dataset.count, from = +(el.dataset.from || 0), dec = +(el.dataset.dec || 0), o = { v: from };
      el.textContent = from.toFixed(dec);
      gsap.to(o, { v: to, duration: 1.6, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true },
        onUpdate: () => (el.textContent = o.v.toFixed(dec)) });
    });

    // before / after: the migration prints like a terminal, then the tallies pop
    const after = document.getElementById('baAfter');
    if (after) {
      const tl = gsap.timeline({ scrollTrigger: { trigger: after, start: 'top 80%', once: true } });
      tl.fromTo(after, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 2, ease: 'steps(28)' })
        .from('#baBeforeTally .lvl, #baAfterTally .lvl', { scale: 0, duration: .45, stagger: .08, ease: 'back.out(3)' }, '-=.4');
    }

    // magnetic primary buttons: they lean toward the pointer
    if (matchMedia('(hover: hover)').matches) $$('.btn.big, .install .btn.primary').forEach(b => {
      const x = gsap.quickTo(b, 'x', { duration: .4, ease: 'power3' }), y = gsap.quickTo(b, 'y', { duration: .4, ease: 'power3' });
      b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); x((e.clientX - r.left - r.width / 2) * .25); y((e.clientY - r.top - r.height / 2) * .35); });
      b.addEventListener('pointerleave', () => { x(0); y(0); });
    });

    // live audit: when you type, only findings that are new slide in
    const out = document.getElementById('demoOut'), box = document.getElementById('demoSql');
    if (out && box) {
      let seen = new Set($$('#demoOut li').map(li => li.textContent));
      box.addEventListener('input', () => {
        const fresh = $$('#demoOut li').filter(li => !seen.has(li.textContent));
        if (fresh.length) gsap.from(fresh, { x: -16, autoAlpha: 0, backgroundColor: 'rgba(0,113,227,.12)', duration: .5, stagger: .04, ease: 'power3.out' });
        seen = new Set($$('#demoOut li').map(li => li.textContent));
      });
    }
  });
  root.classList.remove('pre-anim'); // reduced motion: show everything at once
});
