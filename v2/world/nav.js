// The site menu: an open card at the start of the story, a small Menu button everywhere else.
const PAGES = [['About', './'], ['Introspection', './introspection.html'], ['Systems', './systems.html'], ['Essays', './essays.html'], ['Contact', './contact.html']];
const here = location.pathname.replace(/index\.html$/, '').split('/').pop(), home = here === '', at = document.body.dataset.in || here, nav = document.createElement('nav'), wide = matchMedia('(min-width:901px) and (min-height:560px)');
nav.id = 'menu'; nav.setAttribute('aria-label', 'Site');
nav.innerHTML = `<button type="button" aria-expanded="false" aria-controls="menuList">Menu</button><ol id="menuList">${PAGES.map(([t, h], i) => `<li><a href="${h}"${h.replace('./', '') === at ? ' aria-current="page"' : ''}><span>0${i + 1}</span>${t}</a></li>`).join('')}<li class="orig"><a href="/">Back to the original site</a></li></ol>`;
document.body.prepend(nav);
const btn = nav.querySelector('button'); let picked = false;
const set = (open) => { nav.classList.toggle('open', open); btn.setAttribute('aria-expanded', open); };
const pinned = () => wide.matches && (home ? scrollY < innerHeight * 1.15 || scrollY > document.documentElement.scrollHeight - innerHeight * 1.2 : document.body.dataset.menu === 'pinned');
const sync = () => { const p = pinned(); if (p !== nav.classList.contains('pinned')) { nav.classList.toggle('pinned', p); if (!p) picked = false; } set(p || picked); };
btn.onclick = () => { picked = !picked; sync(); };
addEventListener('scroll', () => { if (picked && !pinned()) picked = false; sync(); }, { passive: true }); wide.addEventListener('change', sync);
document.addEventListener('pointerdown', (e) => { if (picked && !nav.contains(e.target)) { picked = false; sync(); } });
nav.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picked) { picked = false; sync(); btn.focus(); } });
nav.addEventListener('focusout', (e) => { if (picked && e.relatedTarget && !nav.contains(e.relatedTarget)) { picked = false; sync(); } });
if (home) nav.querySelector('a').onclick = (e) => { e.preventDefault(); picked = false; scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); sync(); };
sync();

// "how I got here": a slow flight down to the first chapter, handed back the moment the visitor takes over
const how = document.getElementById('how');
if (how) how.onclick = (e) => {
  e.preventDefault(); const s = document.getElementById('s2'), to = s.offsetTop + innerHeight * .12, from = scrollY; if (matchMedia('(prefers-reduced-motion: reduce)').matches) return scrollTo(0, to);
  let live = true, t0; const stop = () => { live = false; }; for (const k of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(k, stop, { once: true, passive: true });
  requestAnimationFrame(function go(t) { if (!live) return; t0 ??= t; const k = Math.min(1, (t - t0) / 5000), q = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; scrollTo(0, from + (to - from) * q); if (k < 1) requestAnimationFrame(go); });
};
