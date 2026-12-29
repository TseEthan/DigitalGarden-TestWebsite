// The Projects button and its dialog (essays.html). Nothing is in it yet: add the case studies, artifacts and flagship
// projects to #projects in essays.html. While it is open the room's own keys (walking, transform, view) stay quiet.
const dlg = document.getElementById('projects'), btn = document.getElementById('projBtn');
if (dlg && btn) {
  btn.onclick = () => { if (!document.querySelector('dialog[open]')) dlg.showModal(); };
  dlg.querySelector('.close').onclick = () => dlg.close();
  dlg.addEventListener('click', (e) => { if (e.target !== dlg) return; const r = dlg.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close(); });
  addEventListener('keydown', (e) => { if (dlg.open) e.stopImmediatePropagation(); }, true); // Escape, Tab and Enter still work: only the page's listeners are skipped
}
