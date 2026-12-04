'use strict';
const NB = () => window.WakkuBgState || {};   // 관리자·메인 꾸미기의 배경 설정(별·행성·혜성 포함)
// Calm background for content pages (board etc.): blue nebula + drifting stars + the odd thin comet. No diagram.
const cv = document.getElementById('sky'), cx = cv.getContext('2d');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = { W: 0, H: 0 }, mouse = { x: 0, y: 0 }, sm = { x: 0, y: 0 };
let stars = [], comet = null, nextComet = 4000, last = 0;
const neb = document.createElement('canvas'), nx = neb.getContext('2d');
const BLOBS = [
  { h: 180, ax: .32, ay: .28, r: .55, sp: .00011, ph: 0, l: 60 }, { h: 205, ax: .28, ay: .32, r: .5, sp: .00009, ph: 1.7, l: 66 },
  { h: 235, ax: .36, ay: .24, r: .6, sp: .00013, ph: 3.1, l: 64 }, { h: 190, ax: .26, ay: .3, r: .42, sp: .0001, ph: 4.4, l: 58 },
  { h: 250, ax: .3, ay: .26, r: .46, sp: .00012, ph: 5.6, l: 66 }, { h: 220, ax: .34, ay: .3, r: .52, sp: .00008, ph: 2.4, l: 62 }
];

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  V.W = innerWidth; V.H = innerHeight;
  cv.width = V.W * dpr; cv.height = V.H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  neb.width = Math.ceil(V.W / 4); neb.height = Math.ceil(V.H / 4);
  stars = Array.from({ length: Math.min(700, Math.round(V.W * V.H / 2400)) }, () => ({
    x: Math.random() * V.W, y: Math.random() * V.H, d: Math.random() * .8 + .2, s: Math.random() * .7 + .3,
    tw: Math.random() * 6.28, tint: Math.random() < .3, hue: [185, 200, 220, 245][Math.random() * 4 | 0]
  }));
  if (still) frame(0, 1);
}

function frame(t, dt) {
  cx.clearRect(0, 0, V.W, V.H);
  sm.x += (mouse.x * 2 - sm.x) * .05 * dt; sm.y += (mouse.y * 2 - sm.y) * .05 * dt;
  nx.globalCompositeOperation = 'source-over'; nx.clearRect(0, 0, neb.width, neb.height); nx.globalCompositeOperation = 'lighter';
  for (const b of BLOBS) {
    const x = (.5 + Math.sin(t * b.sp + b.ph) * b.ax - sm.x * .05) * neb.width, y = (.5 + Math.cos(t * b.sp * 1.3 + b.ph) * b.ay - sm.y * .04) * neb.height;
    const nb = window.WakkuBgState || {}, hue = b.h + (nb.hue || 0) + Math.sin(t * .0004 + b.ph) * 16, r = b.r * Math.max(neb.width, neb.height);
    const g = nx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `hsla(${hue},${Math.min(100, 95 * (nb.sat ?? 100) / 100)}%,${Math.min(100, b.l * (nb.bri ?? 100) / 100)}%,${.09 * (nb.op ?? 100) / 100})`); g.addColorStop(1, `hsla(${hue + 15},${Math.min(100, 95 * (nb.sat ?? 100) / 100)}%,${Math.min(100, b.l * (nb.bri ?? 100) / 100)}%,0)`);
    nx.fillStyle = g; nx.fillRect(0, 0, neb.width, neb.height);
  }
  cx.globalCompositeOperation = 'lighter'; cx.drawImage(neb, 0, 0, V.W, V.H);
  const sy = scrollY;                                                        // stars slide with the page a little
  for (const s of stars.slice(0, Math.round(stars.length * (NB().starn ?? 100) / 100))) {
    const X = ((s.x - t * .004 * s.d - sm.x * 40 * s.d) % V.W + V.W) % V.W, Y = ((s.y - sy * .08 * s.d - sm.y * 25 * s.d) % V.H + V.H) % V.H;
    const a = Math.min(1, (.5 + s.d * .5) * (.8 + .2 * Math.sin(t / 650 + s.tw)));
    cx.fillStyle = s.tint ? `hsla(${s.hue},80%,86%,${a * (NB().star ?? 100) / 100})` : `rgba(235,242,255,${a * (NB().star ?? 100) / 100})`;
    cx.beginPath(); cx.arc(X, Y, s.s * (.4 + s.d) * .8 + .5, 0, 6.28); cx.fill();
  }
  if (!still && !comet && (NB().comet ?? 100) > 0 && t > nextComet) {
    const ang = Math.PI * (.68 + Math.random() * .12), sp = 5 + Math.random() * 4;
    comet = { x: V.W * (.3 + Math.random() * .8), y: -40, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, len: 160 + Math.random() * 120, age: 0 };
  }
  if (comet) {
    const c = comet, sp = Math.hypot(c.vx, c.vy), ux = c.vx / sp, uy = c.vy / sp;
    c.x += c.vx * dt; c.y += c.vy * dt; c.age += dt;
    const fade = Math.min(1, c.age / 18) * Math.max(0, 1 - c.age / 150);
    const g = cx.createLinearGradient(c.x, c.y, c.x - ux * c.len, c.y - uy * c.len);
    g.addColorStop(0, `rgba(255,255,255,${.9 * fade})`); g.addColorStop(1, 'rgba(180,210,255,0)');
    cx.strokeStyle = g; cx.lineWidth = 1.4; cx.lineCap = 'round';
    if ('filter' in cx) cx.filter = 'blur(.8px)';
    cx.beginPath(); cx.moveTo(c.x, c.y); cx.lineTo(c.x - ux * c.len, c.y - uy * c.len); cx.stroke();
    if ('filter' in cx) cx.filter = 'none';
    if (c.age > 150 || c.y > V.H + 200) { comet = null; nextComet = t + (6000 + Math.random() * 8000) * 100 / Math.max(5, NB().comet ?? 100); }
  }
  cx.globalCompositeOperation = 'source-over';
}
function loop(now) { const dt = Math.min(3, (now - last) / 16.667 || 1); last = now; if (cv.getClientRects().length) frame(now, dt); requestAnimationFrame(loop); }   // 캔버스가 숨겨져 있으면(MONO 기본 등) 그리지 않아요. 테마에서 “우주”를 고르면 MONO·틀 테마에서도 그려요
addEventListener('resize', resize);
addEventListener('pointermove', e => { mouse.x = e.clientX / V.W - .5; mouse.y = e.clientY / V.H - .5; }, { passive: true });
resize();
if (still) addEventListener('scroll', () => frame(0, 1), { passive: true }); else requestAnimationFrame(loop);
