// The site menu: always on screen, as plain words. A column at top right; one line across the top on narrow screens.
const PAGES = [['About', './'], ['Introspection', './introspection.html'], ['Systems', './systems.html'], ['Essays', './essays.html'], ['Contact', './contact.html']];
const here = location.pathname.replace(/index\.html$/, '').split('/').pop(), home = here === '', at = document.body.dataset.in || here, nav = document.createElement('nav'), still = matchMedia('(prefers-reduced-motion: reduce)');
nav.id = 'menu'; nav.setAttribute('aria-label', 'Site'); if (home) document.body.classList.add('story');
nav.innerHTML = `<ol>${PAGES.map(([t, h], i) => `<li><a href="${h}"${h.replace('./', '') === at ? ' aria-current="page"' : ''}><span>0${i + 1}</span>${t}</a></li>`).join('')}</ol><a class="orig" href="/">Back to the original site</a>`;
document.body.prepend(nav);
if (home) {
  nav.querySelector('a').onclick = (e) => { e.preventDefault(); scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }); };
  // chapter text fades as it leaves, so it never slides through the menu
  const pins = [...document.querySelectorAll('.pin')], fade = () => { const span = innerHeight * (innerWidth < 901 ? .1 : .45); for (const p of pins) { const y = p.getBoundingClientRect().top; p.style.opacity = y < 0 ? Math.max(0, 1 + y / span) : 1; } document.body.classList.toggle('ending', scrollY > document.documentElement.scrollHeight - innerHeight * 1.35); };
  addEventListener('scroll', fade, { passive: true }); addEventListener('resize', fade); fade();
}

// "how I got here": a slow flight down to the first chapter, handed back the moment the visitor takes over
const how = document.getElementById('how');
if (how) how.onclick = (e) => {
  e.preventDefault(); const s = document.getElementById('s2'), to = s.offsetTop + innerHeight * .1, from = scrollY; if (matchMedia('(prefers-reduced-motion: reduce)').matches) return scrollTo(0, to);
  let live = true, t0; const stop = () => { live = false; }; for (const k of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(k, stop, { once: true, passive: true });
  requestAnimationFrame(function go(t) { if (!live) return; t0 ??= t; const k = Math.min(1, (t - t0) / 3400), q = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; scrollTo(0, from + (to - from) * q); if (k < 1) requestAnimationFrame(go); });
};
