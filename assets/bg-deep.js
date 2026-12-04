(() => {
'use strict';
if (document.currentScript?.isCurrentScene?.() === false) return;
// 배경 효과 "심해": 어두워지는 바닷속. 위에서 내려오는 빛줄기, 떠오르는 물방울, 떠다니는 입자, 지나가는 물고기 떼. 모든 페이지에서 assets/theme.js가 불러와요.
// 페이지를 옮겨도 이어지게: 난수는 저장된 씨앗(wakku-fxseed), 위치는 저장된 시작 시각(wakku-fxt0)부터 흐른 시간으로 계산해요.
// 세부 값은 테마 설정(window.WakkuBgOpts.deep)에서 매 프레임 읽어요.
window.WakkuFxBg?.stop?.();
const store = (k, mk) => { try { let v = +localStorage.getItem(k); if (!v) { v = mk(); localStorage.setItem(k, v); } return v; } catch (e) { return mk(); } };
const SEED = store('wakku-fxseed', () => Math.floor(Math.random() * 2 ** 31) + 1), T0 = store('wakku-fxt0', () => Date.now());
const frames = () => (Date.now() - T0) / 16.667;
const cv = Object.assign(document.createElement('canvas'), { ariaHidden: 'true' }), cx = cv.getContext('2d');
cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none';
document.body.prepend(cv);
const rc = document.createElement('canvas'), rx = rc.getContext('2d');   // 빛줄기는 작게 그려서 키우며 번지게 해요
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
// fishPath: across 좌우로 오가며 · ltr 왼→오 · rtl 오→왼 · wave 물결치며 · circle 큰 원을 돌며 · rise 비스듬히 떠오르며 · dive 비스듬히 내려가며
const DEF = { light: 60, lightBlur: 30, rays: 7, fish: 60, fishSpread: 100, fishSpeed: 100, fishSize: 100, fishPath: 'across', bubbles: 60, snow: 60, waterTop: '#0e6d9c', waterBottom: '#020e1c' };
const O = () => Object.assign({}, DEF, window.WakkuBgOpts?.deep || {});
let R = Math.random;
const seeded = () => { let a = SEED; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const rnd = (a, b) => a + R() * (b - a), wrap = (v, lo, hi) => ((v - lo) % (hi - lo) + (hi - lo)) % (hi - lo) + lo;
const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), mix = (a, b, t) => { const A = hx(a), B = hx(b); return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',') + ')'; };
let W = 0, H = 0, sig = '', rays = [], bubbles = [], snow = [], schools = [], raf = 0;

function build() {
  R = seeded();
  const o = O(), area = W * H;
  rays = Array.from({ length: 12 }, (_, i) => ({ x: W * (i + rnd(-.2, .6)) / 11.5, w: rnd(.06, .16) * W, ph: rnd(0, 6.28), sp: rnd(.2, .5), a: rnd(.05, .11) }));
  bubbles = Array.from({ length: Math.round((area / 40000 + 6) * o.bubbles / 60) }, () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(1.5, 7), v: rnd(.3, 1), ph: rnd(0, 6.28) }));
  snow = Array.from({ length: Math.round((area / 6000 + 30) * o.snow / 60) }, () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(.6, 1.8), v: rnd(.08, .3), d: rnd(-.05, .05), a: rnd(.2, .7) }));
  // 긴 띠 모양의 무리. 좌우 간격은 고르게 흩뜨리고, 위아래는 좁게 모아 수족관의 군영처럼 보여요.
  const ns = o.fish > 0 ? Math.max(1, Math.round(o.fish / 100 * 6)) : 0, g = () => (R() + R() + R() - 1.5) / 1.5;
  schools = Array.from({ length: ns }, (_, i) => {
    const count = Math.max(2, Math.round(rnd(5, 36) * (.35 + o.fish / 100))), length = W * rnd(.38, .64) * o.fishSpread / 100, thickness = Math.min(45, H * rnd(.035, .06));
    return { dir: o.fishPath === 'rtl' ? -1 : o.fishPath === 'ltr' ? 1 : R() < .5 ? 1 : -1, v: rnd(.12, .28), s: rnd(.22, .62), ph: rnd(0, 6.28), x0: (i + rnd(.1, .9)) / ns * W, y0: H * (.16 + ((i * .61803398875 + rnd(-.08, .08) + 1) % 1) * .7),
    k: i / Math.max(1, ns), th0: rnd(0, 6.28), cxr: rnd(.3, .7), cyr: rnd(.35, .65),
    fish: Array.from({ length: count }, (_, j) => {
      const along = (j + rnd(.08, .92)) / count - .5;
      return { ox: along * length, oy: g() * thickness * (1 - Math.abs(along)), ph: rnd(0, 6.28), sc: rnd(.65, 1.3), sp: rnd(.7, 1.35) };
    }) };
  });
}
// 한 떼의 중심 위치와 헤엄치는 방향(ang): 흐른 시간 tf로 바로 계산해요
function schoolAt(s, o, tf) {
  const d = s.v * o.fishSpeed / 100 * tf, p = o.fishPath;
  if (p === 'circle') {
    const Rx = W * (.14 + .12 * s.k), Ry = H * (.12 + .1 * s.k), th = s.th0 + s.dir * d / Rx;
    return { x: W * s.cxr + Rx * Math.cos(th), y: H * s.cyr + Ry * Math.sin(th), ang: Math.atan2(Ry * Math.cos(th) * s.dir, -Rx * Math.sin(th) * s.dir) };
  }
  if (p === 'rise' || p === 'dive') {
    const sg = p === 'rise' ? -1 : 1, margin = Math.max(250, W * .4 * o.fishSpread / 100), L = W + margin * 2, q = wrap(s.x0 + d, 0, L);
    return { x: s.dir > 0 ? -margin + q : W + margin - q, y: s.y0 + sg * .4 * (q - L / 2), ang: Math.atan2(sg * .4, s.dir) };
  }
  const margin = Math.max(250, W * .4 * o.fishSpread / 100);
  const x = wrap(s.x0 + s.dir * d, -margin, W + margin);
  if (p === 'wave') { const k = .006, A = H * .12, ph = x * k + s.ph; return { x, y: s.y0 + Math.sin(ph) * A, ang: Math.atan2(Math.cos(ph) * k * A * s.dir, s.dir) }; }
  return { x, y: s.y0 + Math.sin(tf * .01 + s.ph) * H * .02, ang: s.dir > 0 ? 0 : Math.PI };
}
function fishShape(x, y, s, ang, beat) {   // A tapered, fork-tailed silhouette, without eyes or colored detail.
  cx.save(); cx.translate(x, y); cx.rotate(ang); cx.scale(s, s); cx.beginPath();
  cx.moveTo(11, 0); cx.bezierCurveTo(6, -4.5, -2, -4, -9, -1);
  cx.lineTo(-16, -4.5 * beat); cx.lineTo(-13, 0); cx.lineTo(-16, 4.5 * beat); cx.lineTo(-9, 1);
  cx.bezierCurveTo(-2, 4, 6, 3.5, 11, 0); cx.closePath();
  cx.moveTo(-2, -3); cx.lineTo(1, -6); cx.lineTo(4, -3);
  cx.moveTo(-1, 2); cx.lineTo(-3, 5); cx.lineTo(3, 2);
  cx.fill(); cx.restore();
}
function frame() {
  const o = O(), tf = still ? 0 : frames(), T = tf * .016, sg = [o.rays, o.fish, o.fishSpread, o.fishPath, o.bubbles, o.snow, W, H].join();
  if (sg !== sig) { sig = sg; build(); }
  const g = cx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, o.waterTop); g.addColorStop(.35, mix(o.waterTop, o.waterBottom, .35)); g.addColorStop(.75, mix(o.waterTop, o.waterBottom, .8)); g.addColorStop(1, o.waterBottom);
  cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; cx.fillStyle = g; cx.fillRect(0, 0, W, H);
  if (o.light > 0 && o.rays > 0) {   // 빛줄기: 위에서 아래로 옅어지는 기울어진 띠, 천천히 흔들려요. 흐림 값만큼 번져요
    const sc = 1 / 3, kk = o.light / 60;
    rx.setTransform(1, 0, 0, 1, 0, 0); rx.clearRect(0, 0, rc.width, rc.height); rx.setTransform(sc, 0, 0, sc, 0, 0); rx.globalCompositeOperation = 'lighter';
    for (const r of rays.slice(0, o.rays)) {
      const x0 = r.x + Math.sin(T * r.sp + r.ph) * W * .04, lg = rx.createLinearGradient(0, 0, 0, H * .85);
      lg.addColorStop(0, 'rgba(150,220,255,' + Math.min(1, r.a * kk * (.7 + .3 * Math.sin(T * 1.3 + r.ph))) + ')'); lg.addColorStop(1, 'rgba(150,220,255,0)');
      rx.fillStyle = lg; rx.beginPath(); rx.moveTo(x0, 0); rx.lineTo(x0 + r.w, 0); rx.lineTo(x0 + r.w * 1.8 - W * .12, H * .85); rx.lineTo(x0 + r.w * .6 - W * .12, H * .85); rx.closePath(); rx.fill();
    }
    cx.globalCompositeOperation = 'lighter';
    if ('filter' in cx) cx.filter = 'blur(' + Math.round(o.lightBlur / 100 * 36) + 'px)';
    cx.drawImage(rc, 0, 0, W, H); cx.filter = 'none'; cx.globalCompositeOperation = 'source-over';
  }
  // Broad surface glow and a deep vignette give the open water a sense of scale.
  const glow = cx.createRadialGradient(W * .42, -H * .15, 0, W * .42, -H * .15, H * 1.1);
  glow.addColorStop(0, `rgba(130,221,235,${o.light / 100 * .2})`); glow.addColorStop(1, 'rgba(0,20,35,0)');
  cx.fillStyle = glow; cx.fillRect(0, 0, W, H);
  const shade = cx.createRadialGradient(W * .48, H * .2, W * .12, W * .48, H * .2, Math.max(W, H) * .82);
  shade.addColorStop(0, 'rgba(0,5,13,0)'); shade.addColorStop(1, 'rgba(0,5,13,.55)');
  cx.fillStyle = shade; cx.fillRect(0, 0, W, H);
  cx.fillStyle = '#000000'; cx.globalAlpha = 1;   // 완전히 불투명한 검은 실루엣.
  for (const s of schools) {
    const c = schoolAt(s, o, tf), ca = Math.cos(c.ang), sa = Math.sin(c.ang), sz = s.s * o.fishSize / 100;
    for (const f of s.fish) {
      // 무리의 폭은 물고기 크기와 독립적. 전체가 같은 물결을 타며 개별 움직임만 조금 달라요.
      const wave = Math.sin(tf * .009 - f.ox * .007 + s.ph), hd = c.ang + Math.cos(tf * .009 - f.ox * .007 + s.ph) * .035;
      const ox = f.ox + Math.sin(tf * .006 * f.sp + f.ph) * 3, oy = f.oy + wave * 5 + Math.sin(tf * .018 * f.sp + f.ph) * 2;
      fishShape(c.x + ox * ca - oy * sa, c.y + ox * sa + oy * ca, sz * f.sc, hd, .35 + .65 * Math.abs(Math.sin(tf * .07 * f.sp + f.ph)));
    }
  }
  cx.globalAlpha = 1;
  cx.fillStyle = '#cdeeff';   // 떠다니는 입자(마린 스노우)
  for (const s of snow) { cx.globalAlpha = s.a; cx.beginPath(); cx.arc(wrap(s.x + s.d * tf, 0, W), wrap(s.y + s.v * tf, -4, H + 4), s.r, 0, 6.283); cx.fill(); }
  cx.strokeStyle = '#bfe8ff'; cx.lineWidth = 1;   // 물방울
  for (const b of bubbles) {
    const x = b.x + Math.sin(b.ph + tf * .02) * 15, y = wrap(b.y - b.v * tf, -10, H + 10);
    cx.globalAlpha = .45; cx.beginPath(); cx.arc(x, y, b.r, 0, 6.283); cx.stroke();
    cx.globalAlpha = .5; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(x - b.r * .35, y - b.r * .35, Math.max(.6, b.r * .18), 0, 6.283); cx.fill(); cx.fillStyle = '#cdeeff';
  }
  cx.globalAlpha = 1;
}
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  rc.width = Math.ceil(W / 3); rc.height = Math.ceil(H / 3); sig = ''; frame();
}
const loop = () => { frame(); raf = requestAnimationFrame(loop); };
addEventListener('resize', resize); resize();
if (!still) raf = requestAnimationFrame(loop);
window.WakkuFxBg = { stop() { cancelAnimationFrame(raf); removeEventListener('resize', resize); cv.remove(); } };
})();
