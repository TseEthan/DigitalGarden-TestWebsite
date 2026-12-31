// The Projects button and its dialog (essays.html). No real project is in it yet: the card shows how one is put together
// (flagship project > case study + artifacts). Keep it in step with #projects-sec in the original site (v2/index.html).
// While it is open the room's own keys (walking, transform, view) stay quiet.
const dlg = document.getElementById('projects'), btn = document.getElementById('projBtn');
if (dlg && btn) {
  btn.onclick = () => { if (!document.querySelector('dialog[open]')) dlg.showModal(); };
  dlg.querySelector('.close').onclick = () => dlg.close();
  dlg.addEventListener('click', (e) => { if (e.target !== dlg) return; const r = dlg.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close(); });
  addEventListener('keydown', (e) => { if (dlg.open) e.stopImmediatePropagation(); }, true); // Escape, Tab and Enter still work: only the page's listeners are skipped
}
