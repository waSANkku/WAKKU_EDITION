'use strict';
(() => {
function init() {
// ---------- ruler scrollbar ----------
const ruler = document.getElementById('ruler'), thumb = document.getElementById('thumb'), pct = document.getElementById('pct');
if (!ruler || !thumb || !pct || ruler.dataset.bound) return;
ruler.dataset.bound = '1';
const maxScroll = () => document.documentElement.scrollHeight - innerHeight;
function syncRuler() {
  const p = maxScroll() > 0 ? scrollY / maxScroll() : 0;
  thumb.style.top = (p * (innerHeight - 2)) + 'px';
  pct.textContent = Math.round(p * 100) + '%';
}
const topBtn = document.getElementById('top');
const syncTop = () => topBtn?.classList.toggle('on', scrollY > 300);
topBtn?.addEventListener('click', () => scrollTo({ top: 0, behavior: 'instant' }));   // immediate jump
addEventListener('scroll', () => { syncRuler(); syncTop(); }, { passive: true });
syncTop();
addEventListener('resize', syncRuler);
let drag = false;
const seek = e => scrollTo({ top: e.clientY / innerHeight * maxScroll(), behavior: 'instant' });
ruler.addEventListener('pointerdown', e => { drag = true; ruler.setPointerCapture(e.pointerId); seek(e); });
ruler.addEventListener('pointermove', e => drag && seek(e));
ruler.addEventListener('pointerup', () => drag = false);
syncRuler();
}
window.WakkuRuler = { init }; init();
})();
