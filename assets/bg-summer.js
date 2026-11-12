(() => {
'use strict';
// 배경 효과 "여름": 파란 하늘 아래쪽에 적란운(뭉게뭉게 솟은 구름 탑)이 쌓여 있고, 위쪽으로 작은 구름과 구름결이 천천히 흘러가요. 모든 페이지에서 assets/theme.js가 불러와요.
// 구름은 SVG 필터로 만들어요: 둥근 덩어리 → 노이즈로 일그러뜨림(feDisplacementMap) → 노이즈를 높이로 삼아 빛을 비춤(feDiffuseLighting) → 몽글몽글한 입체감. 한 번 그려 캔버스에 옮겨 두고 재사용해요.
// 페이지를 옮겨도 이어지게: 난수는 저장된 씨앗(wakku-fxseed), 위치는 저장된 시작 시각(wakku-fxt0)부터 흐른 시간으로 계산해요.
// 세부 값은 테마 설정(window.WakkuBgOpts.summer)에서 매 프레임 읽어요: clouds·cloudSpeed·cloudSize·cloudDir·sun·skyTop·skyBottom
window.WakkuFxBg?.stop?.();
const store = (k, mk) => { try { let v = +localStorage.getItem(k); if (!v) { v = mk(); localStorage.setItem(k, v); } return v; } catch (e) { return mk(); } };
const SEED = store('wakku-fxseed', () => Math.floor(Math.random() * 2 ** 31) + 1), T0 = store('wakku-fxt0', () => Date.now());
const frames = () => (Date.now() - T0) / 16.667;   // 시작 이후 흐른 시간(60fps 기준 프레임 수)
const cv = Object.assign(document.createElement('canvas'), { ariaHidden: 'true' }), cx = cv.getContext('2d');
cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none';
document.body.prepend(cv);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEF = { clouds: 60, cloudSpeed: 100, cloudSize: 100, cloudDir: 'ltr', sun: 70, skyTop: '#2f78c8', skyBottom: '#a9d0f2' };
const O = () => Object.assign({}, DEF, window.WakkuBgOpts?.summer || {});
let R = Math.random;
const seeded = () => { let a = SEED; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const rnd = (a, b) => a + R() * (b - a);
let W = 0, H = 0, sig = '', puffs = [], cirrus = [], towers = [], bank = [], raf = 0;

// 구름 덩어리 하나. shapes = 0~1 좌표의 타원들 [cx, cy, rx, ry]이 전체 윤곽이고, 그 안에 크고 작은 둥근 봉우리(돔)를 난수로 수십~백여 개 쌓아요.
// 돔마다 가운데가 높은 "높이 지도"(투명도)를 만들고, 이를 빛(feDiffuseLighting)으로 비춰 몽글몽글한 입체감을 내요. 빛은 오른쪽 위, 아랫면·왼쪽은 푸른 회색 그늘(shade 0~1).
function volume(w, h, shapes, shade, dens = 1) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'), seed = Math.floor(R() * 1000), tot = shapes.reduce((a, e) => a + e[2] * e[3], 0);
  const doms = [], count = Math.round(Math.PI * tot * w * h / (Math.PI * (w * .075) ** 2 * .45) * dens);   // 윤곽 넓이를 봉우리로 넉넉히 덮어요(구멍이 안 나게)
  for (let i = 0; i < count; i++) {
    let k = R() * tot, e = shapes[0]; for (const q of shapes) { k -= q[2] * q[3]; if (k <= 0) { e = q; break; } }
    const a = R() * 6.283, d = Math.sqrt(R());   // 타원 안의 한 점
    doms.push({ x: (e[0] + Math.cos(a) * d * e[2]) * w, y: (e[1] + Math.sin(a) * d * e[3]) * h, r: w * rnd(.05, .12) * (.65 + .7 * (1 - d)) });   // 가운데일수록 큰 봉우리
  }
  doms.sort((p, q) => p.y - q.y);   // 위쪽 봉우리부터, 아래쪽이 앞에 겹치게
  const circles = doms.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.r.toFixed(1)}" fill="url(#d)"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>` +
    `<radialGradient id="d"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".5" stop-color="#fff" stop-opacity=".88"/><stop offset=".8" stop-color="#fff" stop-opacity=".6"/><stop offset=".95" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>` +
    `<filter id="v" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="${((9 + R() * 3) / w).toFixed(5)}" numOctaves="3" seed="${seed}" result="n"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="n" scale="${(w * .03).toFixed(1)}" xChannelSelector="R" yChannelSelector="G" result="d0"/><feGaussianBlur in="d0" stdDeviation="${(w * .007).toFixed(1)}" result="height"/>` +
    `<feDiffuseLighting in="height" surfaceScale="${(w * .06).toFixed(1)}" diffuseConstant="1.1" lighting-color="#fff8ee" result="lit0"><feDistantLight azimuth="300" elevation="46"/></feDiffuseLighting>` +
    `<feComponentTransfer in="lit0" result="lit"><feFuncR type="linear" slope="1.28" intercept=".05"/><feFuncG type="linear" slope="1.28" intercept=".05"/><feFuncB type="linear" slope="1.28" intercept=".06"/></feComponentTransfer>` +
    `<feComposite in="lit" in2="height" operator="in"/></filter></defs><g filter="url(#v)">${circles}</g></svg>`;
  const img = new Image();
  img.onload = () => {
    x.drawImage(img, 0, 0, w, h);
    x.globalCompositeOperation = 'source-atop';
    const v = x.createLinearGradient(0, h * .3, 0, h);   // 아래로 갈수록 어둡게 (적란운 밑은 푸른 회색)
    v.addColorStop(0, 'rgba(120,142,178,0)'); v.addColorStop(1, `rgba(96,118,158,${.75 * shade})`); x.fillStyle = v; x.fillRect(0, 0, w, h);
    const l = x.createLinearGradient(0, 0, w * .55, 0);   // 빛 반대쪽(왼쪽) 살짝 그늘
    l.addColorStop(0, `rgba(120,142,178,${.2 * shade})`); l.addColorStop(1, 'rgba(120,142,178,0)'); x.fillStyle = l; x.fillRect(0, 0, w, h);
    const t = x.createRadialGradient(w * .66, h * .16, 0, w * .66, h * .16, w * .5);   // 오른쪽 위는 햇빛에 따뜻하게
    t.addColorStop(0, 'rgba(255,238,205,.35)'); t.addColorStop(1, 'rgba(255,238,205,0)'); x.fillStyle = t; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'destination-out';   // 좌우 가장자리는 부드럽게 사라져서 스프라이트 경계(네모)가 안 보여요
    for (const [x0, x1] of [[0, w * .08], [w, w * .92]]) { const e = x.createLinearGradient(x0, 0, x1, 0); e.addColorStop(0, 'rgba(0,0,0,1)'); e.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = e; x.fillRect(Math.min(x0, x1), 0, w * .08, h); }
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return c;
}
const TOWER = [[.5, .88, .52, .2], [.5, .72, .44, .2], [.44, .54, .34, .19], [.57, .5, .3, .18], [.5, .32, .25, .17], [.54, .19, .17, .12], [.38, .42, .2, .14], [.64, .6, .2, .14], [.3, .66, .22, .15]];
const PUFF = [[.5, .66, .42, .2], [.38, .52, .26, .19], [.62, .5, .27, .19], [.5, .38, .19, .14]];
function bankShapes() { const n = 7, out = [[.5, .86, .56, .2]]; for (let i = 0; i < n; i++) out.push([.06 + .88 * i / (n - 1) + rnd(-.03, .03), rnd(.55, .72), rnd(.16, .26), rnd(.15, .24)]); return out; }
// 높은 하늘의 가는 구름결
function wisp(w, h) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d');
  for (let i = 0; i < 9; i++) {
    const cxp = rnd(.15, .85) * w, cyp = rnd(.3, .7) * h, rx = w * rnd(.12, .4), ry = h * rnd(.03, .09), g = x.createRadialGradient(cxp, cyp, 0, cxp, cyp, rx);
    g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.save(); x.translate(cxp, cyp); x.rotate(rnd(-.12, .05)); x.scale(1, ry / rx); x.translate(-cxp, -cyp); x.fillStyle = g; x.beginPath(); x.arc(cxp, cyp, rx, 0, 6.283); x.fill(); x.restore();
  }
  return c;
}
function build() {
  R = seeded();
  const o = O(), f = o.clouds / 60, sz = o.cloudSize / 100, I = n => Math.max(0, Math.round(n));
  cirrus = Array.from({ length: I(2 * f) }, () => { const w = Math.round(W * .5 * sz * rnd(.8, 1.2)), h = Math.round(w * .22); return { s: wisp(w, h), w, h, x0: rnd(0, W + w), y: H * rnd(.04, .22), v: .05 * rnd(.8, 1.2), a: .6 }; });
  puffs = Array.from({ length: I(3 * f) }, () => { const w = Math.round(W * rnd(.16, .28) * sz), h = Math.round(w * .6); return { s: volume(w, h, PUFF, .45), w, h, x0: rnd(0, W + w), y: H * rnd(.12, .45), v: rnd(.08, .2), a: .92 }; });
  // 적란운 탑: 화면 아래에서 솟아 있고, 아주 조금씩 흔들려요
  const nt = Math.min(3, I(1.4 * f)), nb = f > 0 ? Math.max(2, I(W / (W * .5 * sz) * 1.5 * f)) : 0;
  towers = Array.from({ length: nt }, (_, i) => { const h = Math.round(H * rnd(.78, .92) * sz), w = Math.round(Math.min(W * .62, h * rnd(.8, .95)));
    return { s: volume(w, h, TOWER, 1), w, h, x: W * (nt === 1 ? rnd(.42, .62) : .2 + .6 * i / (nt - 1)) - w / 2, y: H - h * .86, ph: rnd(0, 6.28) }; });
  // 아래쪽 구름 띠: 탑 앞쪽을 가로로 넓게 덮어요
  bank = Array.from({ length: nb }, (_, i) => { const w = Math.round(W * rnd(.5, .7) * sz), h = Math.round(Math.min(H * .5, w * .45));
    return { s: volume(w, h, bankShapes(), .9), w, h, x: (nb === 1 ? W / 2 : W * i / (nb - 1)) - w / 2 + rnd(-.05, .05) * W, y: H - h * rnd(.72, .86), ph: rnd(0, 6.28) }; });
}
function frame() {
  const o = O(), sg = [o.clouds, o.cloudSize, W, H].join();
  if (sg !== sig) { sig = sg; build(); }
  const sky = cx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, o.skyTop); sky.addColorStop(1, o.skyBottom);
  cx.globalAlpha = 1; cx.fillStyle = sky; cx.fillRect(0, 0, W, H);
  if (o.sun > 0) {   // 오른쪽 위 햇빛 번짐
    const k = o.sun / 100, sun = cx.createRadialGradient(W * .82, H * .1, 0, W * .82, H * .1, Math.max(W, H) * .55);
    sun.addColorStop(0, `rgba(255,250,222,${.9 * k})`); sun.addColorStop(.2, `rgba(255,244,200,${.4 * k})`); sun.addColorStop(1, 'rgba(255,244,200,0)');
    cx.fillStyle = sun; cx.fillRect(0, 0, W, H);
  }
  const dir = o.cloudDir === 'rtl' ? -1 : 1, tf = still ? 0 : frames(), sp = o.cloudSpeed / 100;
  for (const c of cirrus.concat(puffs)) {   // 위쪽 구름은 천천히 흘러가요 (시간으로 위치를 정해서 페이지를 옮겨도 이어져요)
    const span = W + c.w, x = (((c.x0 + dir * c.v * sp * tf) % span) + span) % span - c.w;
    cx.globalAlpha = c.a; cx.drawImage(c.s, x, c.y, c.w, c.h);
  }
  cx.globalAlpha = 1;
  for (const c of towers.concat(bank)) cx.drawImage(c.s, c.x + Math.sin(tf * .0007 * sp + c.ph) * W * .012, c.y + Math.sin(tf * .0005 * sp + c.ph * 2) * H * .006, c.w, c.h);   // 탑·구름 띠는 제자리에서 살짝 일렁여요
}
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  sig = ''; frame();
}
const loop = () => { frame(); raf = requestAnimationFrame(loop); };
addEventListener('resize', resize); resize();
if (!still) raf = requestAnimationFrame(loop);
window.WakkuFxBg = { stop() { cancelAnimationFrame(raf); removeEventListener('resize', resize); cv.remove(); } };
})();
