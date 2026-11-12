'use strict';
// ---------- HUD: live world coordinates from sky.js ----------
const $ = id => document.getElementById(id);
const hud = { cam: $('cam'), tgt: $('tgt'), com: $('comets'), tag: $('ptag'), tagDist: $('ptag-d') };
let n = 0;
sky.onFrame = () => {
  const s = window.sky, c = s.camera;
  const ps = s.planetScreen;
  if (ps && hud.tag) {                                     // label follows the planet
    const x = ps.x + ps.r * .72, y = ps.y - ps.r * .72;
    const vis = x > 20 && x < innerWidth - 60 && y > 50 && y < innerHeight - 20;
    hud.tag.style.opacity = vis ? 1 : 0;
    hud.tag.style.transform = `translate(${x}px,${y}px)`;
  }
  if (++n % 4) return;
  hud.cam.textContent = [c.x, c.y, c.z].map(v => v.toFixed(0).padStart(5, ' ')).join(' ');
  const d = s.planetDist.toFixed(0) + ' u';
  hud.tgt.textContent = d; hud.tagDist.textContent = d;
  hud.com.textContent = s.comets();
};

// ---------- misc ----------
$('year').textContent = new Date().getFullYear();
