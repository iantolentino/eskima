// Shared by the landing page and the docs: theme, phone menu, copy, icons, back to top,
// the nav tool button that hides at the hero, the loading screens, and the docs contents highlight.
const $ = s => document.querySelector(s);

document.body.insertAdjacentHTML('beforeend', `
  <button class="to-top" aria-label="Back to top"><i data-lucide="arrow-up" class="ico"></i></button>
  <div class="loader" aria-hidden="true">
    <div class="spin"><i></i>Opening the tool</div>
    <div class="skel"><aside>${'<div class="b" style="height:28px"></div>'.repeat(1)}${'<div class="b" style="height:22px"></div>'.repeat(8)}</aside>
      <main><div class="b" style="height:30px;width:40%"></div><div class="b" style="height:16px;width:70%"></div>
        <div class="row"><div class="b" style="height:220px"></div><div class="b" style="height:220px"></div></div><div class="b" style="height:180px"></div></main></div>
  </div>`);

document.addEventListener('click', e => {
  const t = e.target.closest('[data-theme-toggle], [data-menu], [data-copy], .links a, .to-top, a[href^="app/"]');
  if (!t) return;
  if (t.matches('a[href^="app/"]')) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; // new tab: no loader
    e.preventDefault();
    const l = $('.loader');
    l.classList.add('on');
    setTimeout(() => { l.classList.add('skeleton'); location.href = t.href; }, 450); // the skeleton stays up until the tool paints
  } else if (t.matches('.to-top')) scrollTo({ top: 0, behavior: 'smooth' });
  else if (t.matches('[data-theme-toggle]')) {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('app.theme', next); // same key as the tool, so both stay in step
  } else if (t.matches('[data-menu]')) t.closest('.nav').classList.toggle('open');
  else if (t.matches('[data-copy]')) navigator.clipboard?.writeText(document.getElementById(t.dataset.copy).textContent)
    .then(() => { t.textContent = 'Copied'; setTimeout(() => (t.textContent = 'Copy'), 1500); });
  else t.closest('.nav').classList.remove('open');
});
// coming back with the browser's back button: hide the loader again
addEventListener('pageshow', () => $('.loader').classList.remove('on', 'skeleton'));
// Every container is drawn as a database table: a header with a snake_case table name, an icon and a row
// count, then the body. Runs before the icons are drawn, so icons moved into headers get drawn too.
const TABLE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14.5h18M9 9v11"/></svg>';
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'table';
const head = (name, icon, meta) => Object.assign(document.createElement('div'), { className: 'db-head',
  innerHTML: `<span class="db-ico">${icon || TABLE_ICON}</span><code>${name}</code><span class="db-meta">${meta || ''}</span>` });
function dbify() {
  document.querySelectorAll('.card:not(.db)').forEach(c => {
    const h = c.querySelector(':scope > h3'), label = c.classList.contains('stat') ? c.querySelector(':scope > span') : null, lvl = h?.querySelector('.lvl');
    const rows = c.querySelectorAll('li').length, inSteps = c.closest('.steps');
    const meta = lvl ? lvl.outerHTML : rows ? `${rows} rows` : inSteps ? 'step ' + String([...c.parentNode.children].indexOf(c) + 1).padStart(2, '0') : '';
    const icon = h?.querySelector('i, svg')?.outerHTML;
    const hd = head(c.dataset.table || (lvl ? slug(lvl.textContent) + '_rules' : slug((h || label)?.textContent || '')), icon, meta);
    h?.remove(); label?.remove();
    const body = Object.assign(document.createElement('div'), { className: 'db-body' });
    if (c.dataset.bodyStyle) body.setAttribute('style', c.dataset.bodyStyle);
    body.append(...c.childNodes);
    c.append(hd, body);
    c.classList.add('db');
  });
  // plain tables (commands, docs) get the same frame, named after their heading
  document.querySelectorAll('.cmds, .doc table').forEach(t => {
    if (t.parentNode.classList.contains('db-wrap')) return;
    let prev = t.previousElementSibling;
    while (prev && !/^H[23]$/.test(prev.tagName)) prev = prev.previousElementSibling;
    const w = Object.assign(document.createElement('div'), { className: 'db db-wrap' });
    t.before(w);
    w.append(head(t.dataset.table || slug(prev?.textContent || 'table'), '', `${t.rows.length - 1} rows`), t);
  });
}
addEventListener('DOMContentLoaded', () => { dbify(); window.lucide?.createIcons(); });

// nav tool button: hidden while the hero's own buttons are visible
const ctas = $('.hero .ctas');
if (ctas) new IntersectionObserver(([en]) => document.body.classList.toggle('at-hero', en.isIntersecting), { rootMargin: '-60px 0px 0px 0px' }).observe(ctas);

// back to top + docs contents: whichever heading was passed last is current; at the very bottom, the last one
const toc = [...document.querySelectorAll('.toc a[href^="#"]')];
const heads = toc.map(a => document.getElementById(a.getAttribute('href').slice(1))).filter(Boolean);
let picked = null;
function onScroll() {
  $('.to-top').classList.toggle('show', scrollY > 600);
  if (!heads.length) return;
  const bottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  let cur = picked || (bottom ? heads[heads.length - 1] : heads.filter(h => h.getBoundingClientRect().top < 120).pop() || heads[0]);
  toc.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + cur.id));
}
toc.forEach(a => a.addEventListener('click', () => { picked = heads.find(h => '#' + h.id === a.getAttribute('href')); onScroll(); }));
addEventListener('wheel', () => (picked = null), { passive: true });
addEventListener('touchmove', () => (picked = null), { passive: true });
addEventListener('keydown', () => (picked = null));
addEventListener('scroll', onScroll, { passive: true });
onScroll();
