// Shared by the landing page and the docs: theme, phone menu, copy buttons, icons, docs contents highlight.
document.addEventListener('click', e => {
  const t = e.target.closest('[data-theme-toggle], [data-menu], [data-copy], .links a');
  if (!t) return;
  if (t.matches('[data-theme-toggle]')) {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('app.theme', next); // same key as the tool, so both stay in step
  } else if (t.matches('[data-menu]')) t.closest('.nav').classList.toggle('open');
  else if (t.matches('[data-copy]')) navigator.clipboard?.writeText(document.getElementById(t.dataset.copy).textContent)
    .then(() => { t.textContent = 'Copied'; setTimeout(() => (t.textContent = 'Copy'), 1500); });
  else t.closest('.nav').classList.remove('open');
});
addEventListener('DOMContentLoaded', () => window.lucide?.createIcons());

const toc = document.querySelectorAll('.toc a[href^="#"]');
if (toc.length) {
  const seen = new IntersectionObserver(es => es.forEach(en => {
    if (en.isIntersecting) toc.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + en.target.id));
  }), { rootMargin: '-80px 0px -70% 0px' });
  document.querySelectorAll('.doc h2[id]').forEach(h => seen.observe(h));
}
