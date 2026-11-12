'use strict';
// 적용 중인 "내 테마"의 전역 요소를 모든 페이지에 입혀요: 색·글꼴·배경(색/그라데이션/이미지)·FX.
// 행성·별 같은 C 테마 요소(bg.module)가 없는 테마면 우주 캔버스(#sky)를 숨겨요. 레이어 배치는 themes/custom/render.js가 맡아요.
(() => {
  let styleEl, bgEl, light = false;
  const lum = h => /^#[0-9a-f]{6}$/i.test(h) ? (.2126 * parseInt(h.slice(1, 3), 16) + .7152 * parseInt(h.slice(3, 5), 16) + .0722 * parseInt(h.slice(5, 7), 16)) / 255 : 0;
  function loadFont(f) {
    if (!f || f === 'Pretendard Variable' || document.querySelector('link[data-nt-font="' + f + '"]')) return;
    const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=' + f.replace(/ /g, '+') + '&display=swap' });
    l.dataset.ntFont = f; document.head.append(l);
  }
  const root = () => window.WakkuRoot || new URL('../', location.href);
  function globals(t) {
    styleEl = styleEl || document.head.appendChild(document.createElement('style'));
    bgEl?.remove(); bgEl = null;
    if (!t) { styleEl.textContent = ''; light = false; return; }
    const b = t.bg || {}, c = t.colors || {};
    light = lum(b.color) > .6 && !b.image && !b.module;   // 밝은 배경이면 빛을 더하는(lighter) 효과 대신 색을 입히는(multiply) 방식으로 그려요
    // 색 토큰(진한·연한 변형 포함)은 site.js의 계산을 그대로 써요.
    if (window.WakkuBg) window.WakkuBg.apply({ ...(window.WakkuBgState || {}), pt: c.pt || '', pt2: c.pt2 || '', ink: c.ink || '', bgc: b.color || '', pa: c.pa || '', pbg: c.pbg || '', pnk: c.pnk || '' }, true);
    let css = b.module ? '' : '#sky{display:none!important}';
    // 보조 글자(--dim)·구분선(--line)은 어두운 배경용 고정값이라, 글자색을 정했으면 그 색과 배경색에서 계산해요 (밝은 테마에서도 같은 느낌).
    if (c.ink) css += `:root{--dim:color-mix(in srgb,${c.ink} 58%,${b.color || '#05060f'});--line:color-mix(in srgb,${c.ink} 14%,transparent)}`;
    if (t.font) { loadFont(t.font); css += `body{font-family:'${t.font}','Pretendard Variable',sans-serif}`; }
    styleEl.textContent = css;
    // 배경은 본문 뒤(z-index:-1)에 고정된 판 하나로 그려요. 루트 배경색은 그 아래 깔려요.
    const layers = [];
    if (b.dim) layers.push(`linear-gradient(rgba(0,0,0,${b.dim / 100}),rgba(0,0,0,${b.dim / 100}))`);
    if (b.image) layers.push(`url("${new URL(b.image, root())}") ${b.fit === 'repeat' ? 'repeat center/auto' : 'no-repeat center/' + b.fit}`);
    if (b.grad) layers.push(`linear-gradient(${b.angle}deg,${b.color},${b.grad})`);
    bgEl = Object.assign(document.createElement('div'), { ariaHidden: 'true' });
    bgEl.style.cssText = `position:fixed;inset:0;z-index:-1;pointer-events:none;background:${layers.join(',') || 'none'};background-color:${b.color}`;
    document.body.prepend(bgEl);
  }

  // ---- FX ----
  const PAL = { snow: ['#ffffff'], sakura: ['#ffc8dd', '#ffafcc', '#ffd6e5'], leaf: ['#d9822b', '#b5451b', '#e8b04a', '#8c5a1f'], rain: ['#a9c8ff'],
    firefly: ['#d6ff7a', '#fff3a0'], confetti: ['#ff5d8f', '#ffd23f', '#3bceac', '#5aa9ff', '#b980f0'], heart: ['#ff6b8b', '#ff9fb5', '#ffc2d1'], bubble: ['#bfe6ff'],
    stars: ['#ffffff', '#cfe3ff', '#fff3c9'], meteor: ['#ffffff', '#9fd2ff'], aurora: ['#4dff9f', '#2fe0c0', '#b266ff'],   // 바닥(밝은 초록) → 가운데 → 꼭대기 순서
    prism: ['#ffb3c7', '#ffd9a0', '#b8f0d8', '#a9d4ff', '#d4bfff'], nebula: ['#7a3cff', '#ff4fa3', '#2ec5ff'] };
  const BASE = { snow: 90, sakura: 40, leaf: 35, rain: 130, firefly: 40, confetti: 70, heart: 28, bubble: 30, stars: 130, meteor: 4, aurora: 1, prism: 6, nebula: 1 };   // 1280×720 기준 입자 수 (aurora·nebula는 화면 전체 장면 1개, 양 = 세기)
  const SCENE = { aurora: 1, nebula: 1 };
  // 밝은 배경에서 흰색 계열이 안 보이니, 색을 직접 정하지 않았으면 이 팔레트를 써요.
  const PAL_L = { snow: ['#8fb0dc'], rain: ['#5d7fb5'], bubble: ['#6f8fb8'], stars: ['#333333', '#666666', '#8a6d3b'], meteor: ['#222222', '#5b74a8'], firefly: ['#c9a400', '#8aa800'] };
  const cols = c => c.colors?.length ? c.colors : c.color ? [c.color] : light && PAL_L[c.type] || PAL[c.type];   // 색을 여러 개 지정하면 입자마다 그중 하나를 써요
  const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
  let ac, ax, cv, ctx, raf = 0, parts = [], layers = [], W = 0, H = 0, last = 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];

  function make(first, c) {
    const k = c.size / 100, t = c.type;
    const p = { c, x: rnd(0, W), y: first ? rnd(0, H) : (t === 'heart' || t === 'bubble' ? H + 20 : -20), vx: 0, vy: 1, r: 3, rot: rnd(0, 6.28), vr: 0, ph: rnd(0, 6.28), col: pick(cols(c)), a: 1 };
    if (SCENE[t]) return Object.assign(p, { scene: true, x: 0, y: 0 });
    switch (t) {
      case 'stars': p.r = rnd(.6, 2) * k; p.vy = 0; break;
      case 'prism': {   // 큰 유리 구슬이 angle 방향(90 = 아래로)으로 천천히 떨어져요
        const a = (c.angle ?? 65) * Math.PI / 180, s = rnd(.5, 1.1);
        p.r = rnd(60, 170) * k; p.col = pick(cols(c)); p.dx = Math.cos(a); p.dy = Math.sin(a); p.vx = p.dx * s; p.vy = p.dy * s; p.vr = rnd(-.004, .004); p.a = rnd(.7, 1); p.seen = first;
        if (!first) { const D = (W + H) * .6 + p.r; p.x = rnd(0, W) - p.dx * D; p.y = rnd(0, H) - p.dy * D; }   // 화면 밖 위쪽에서 시간차를 두고 들어와요
        break;
      }
      case 'meteor': p.r = k; p.x = rnd(W * .3, W * 1.2); p.y = -rnd(20, 1400); p.vx = -rnd(7, 13); p.vy = -p.vx * rnd(.4, .7); p.rot = 0; break;
      case 'snow': p.r = rnd(1.5, 4.5) * k; p.vy = rnd(.4, 1.2); break;
      case 'sakura': p.r = rnd(5, 9) * k; p.vy = rnd(.6, 1.2); p.vx = rnd(.3, .9); p.vr = rnd(-.04, .04); p.a = .9; break;
      case 'leaf': p.r = rnd(6, 11) * k; p.vy = rnd(.8, 1.6); p.vx = rnd(.2, .8); p.vr = rnd(-.05, .05); p.a = .9; break;
      case 'rain': p.r = rnd(10, 24) * k; p.vy = rnd(9, 15); p.vx = -1.5; p.a = .5; break;
      case 'firefly': p.r = rnd(1.5, 3.5) * k; p.vy = 0; break;
      case 'confetti': p.r = rnd(4, 8) * k; p.vy = rnd(1.2, 2.7); p.vr = rnd(-.15, .15); break;
      case 'heart': p.r = rnd(5, 12) * k; p.vy = -rnd(.5, 1.3); p.a = .8; break;
      case 'bubble': p.r = rnd(4, 16) * k; p.vy = -rnd(.4, 1.2); p.a = .55; break;
    }
    return p;
  }
  function step(p, dt) {
    if (p.scene) return;
    dt *= p.c.speed / 100; p.ph += .03 * dt;
    if (p.c.type === 'stars') { p.a = .25 + .75 * Math.abs(Math.sin(p.ph * .7)); return; }
    if (p.c.type === 'prism') {
      p.x += p.vx * dt * 1.6; p.y += p.vy * dt * 1.6; p.rot += p.vr * dt;
      const R = p.r, inside = p.x > -R && p.x < W + R && p.y > -R && p.y < H + R;
      if (inside) p.seen = true; else if (p.seen) Object.assign(p, make(false, p.c));
      return;
    }
    if (p.c.type === 'meteor') {
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.x < -200 || p.y > H + 200) Object.assign(p, make(false, p.c));
      return;
    }
    if (p.c.type === 'firefly') {
      p.x += Math.cos(p.ph * 1.3) * .5 * dt; p.y += Math.sin(p.ph) * .4 * dt; p.a = .15 + .85 * Math.abs(Math.sin(p.ph * .8));
    } else {
      p.x += (p.vx + Math.sin(p.ph) * (p.c.type === 'rain' ? 0 : .5)) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
    if (p.y > H + 30 || p.y < -30) Object.assign(p, make(false, p.c));
    if (p.x > W + 30) p.x = -30; else if (p.x < -30) p.x = W + 30;
  }
  // 화면 전체 장면: 오로라(일렁이는 빛 커튼) · 프리즘(색 띠가 흐르는 빛) · 성운(번지는 우주 구름). 양 = 세기.
  function scene(p, t) {
    const c = p.c, cs = cols(c), tt = t * .00035 * c.speed / 100;
    let k = c.count / 100 * (light ? 1.7 : 1); ctx.save(); ctx.globalCompositeOperation = light ? 'multiply' : 'lighter';
    if (c.type === 'aurora') {   // 커튼 주름(물결)을 따라 번지는 빛. 두 겹이 어긋나 겹치고, 1/4 해상도로 그려 키운 뒤 블러해서 줄이 보이지 않게 해요
      const n = cs.length, wt = c.weights?.length === n ? c.weights.map(w => Math.max(1, w)) : cs.map(() => 50), wsum = wt.reduce((x, y) => x + y, 0), AL = [1, .6, .38, .3, .25];
      let cum = 0; const stops = wt.map((w, i) => { const f = (cum + w / 2) / wsum; cum += w; return { t: .86 * (1 - f), al: AL[i] ?? .25 }; });   // 색마다 비중만큼 높이를 차지해요 (아래→위)
      const cw = Math.max(3, Math.round(W / 160)), sz = (c.size || 100) / 100, aw = Math.ceil(W / 4), ah = Math.ceil(H / 4);
      if (!ac || ac.width !== aw || ac.height !== ah) { ac = Object.assign(document.createElement('canvas'), { width: aw, height: ah }); ax = ac.getContext('2d'); }
      ax.setTransform(1, 0, 0, 1, 0, 0); ax.clearRect(0, 0, aw, ah); ax.setTransform(1 / 4, 0, 0, 1 / 4, 0, 0); ax.globalCompositeOperation = 'lighter';
      for (let L = 0; L < 2; L++) {
        const ph = L * 2.7, dim = L ? .5 : 1, tl = tt * (L ? .8 : 1);
        for (let x = 0; x < W; x += cw) {
          const u = x / W;
          const fold = Math.sin(u * 6.5 + tl * 1.1 + ph) * .55 + Math.sin(u * 12.7 - tl * 1.7) * .3 + Math.sin(u * 2.9 + tl * .45 + ph) * .6;
          const yb = H * (.42 + L * .07 + .1 * fold);   // 커튼 아랫단
          const env = .2 + .8 * Math.max(0, .5 + .5 * Math.sin(u * 4.1 + tl * .6 + ph + Math.sin(u * 2.3 - tl * .3) * 1.5));   // 군데군데 짙은 부분
          const r = (Math.sin(u * 23 + tl * 1.4 + Math.sin(u * 7 + tl) * 2.5) + .6 * Math.sin(u * 41.3 - tl * 1.1 + ph) + .25 * Math.sin(u * 79 + tl * 2.2)) / 1.85;
          const ray = .66 + .34 * r;   // 은은한 결 (줄이 도드라지지 않게 낮은 대비·낮은 주파수)
          const h = H * (.24 + .32 * env) * (.5 + .5 * ray) * sz, a = Math.min(1, k * .8 * dim * env * (.3 + .7 * ray));
          if (a < .01) continue;
          const top = yb - h, g = ax.createLinearGradient(0, top, 0, yb + H * .08);
          g.addColorStop(0, rgba(cs[n - 1], 0));
          for (let i = n - 1; i >= 0; i--) { g.addColorStop(stops[i].t, rgba(cs[i], a * stops[i].al)); }   // 위 색 → 아래 색 (t가 커지는 순서)
          g.addColorStop(.9, rgba(cs[0], a)); g.addColorStop(1, rgba(cs[0], 0));
          ax.fillStyle = g; ax.fillRect(x, top, cw + 1, h + H * .08);
        }
      }
      if ('filter' in ctx) ctx.filter = `blur(${Math.round(Math.max(6, W / 110))}px)`;   // 번지게 해서 줄이 아니라 빛으로 보이게
      ctx.drawImage(ac, 0, 0, W, H);
    } else {
      cs.forEach((col, i) => {
        const x = W * (.5 + .38 * Math.sin(tt * .7 + i * 2.1)), y = H * (.5 + .32 * Math.cos(tt * .5 + i * 1.3)), r = Math.max(W, H) * .42, g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, rgba(col, Math.min(1, .3 * k))); g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      });
    }
    ctx.restore();
  }
  function draw(p, t) {
    if (p.scene) return scene(p, t);
    ctx.save(); ctx.globalAlpha = p.a; ctx.fillStyle = ctx.strokeStyle = p.col; ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.beginPath();
    switch (p.c.type) {
      case 'sakura': ctx.ellipse(0, 0, p.r, p.r * .55, 0, 0, 6.283); ctx.fill(); break;
      case 'leaf': ctx.ellipse(0, 0, p.r, p.r * .4, 0, 0, 6.283); ctx.fill(); break;
      case 'rain': ctx.lineWidth = 1; ctx.moveTo(0, 0); ctx.lineTo(-p.vx * 2, -p.r); ctx.stroke(); break;
      case 'firefly': ctx.shadowBlur = 14; ctx.shadowColor = p.col; ctx.arc(0, 0, p.r, 0, 6.283); ctx.fill(); break;
      case 'confetti': ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); break;
      case 'heart': ctx.scale(p.r / 10, p.r / 10); ctx.moveTo(0, 4); ctx.bezierCurveTo(-10, -4, -4, -10, 0, -4); ctx.bezierCurveTo(4, -10, 10, -4, 0, 4); ctx.fill(); break;
      case 'bubble': ctx.lineWidth = 1; ctx.arc(0, 0, p.r, 0, 6.283); ctx.stroke(); break;
      case 'stars': ctx.shadowBlur = 6; ctx.shadowColor = p.col; ctx.arc(0, 0, p.r, 0, 6.283); ctx.fill(); break;
      case 'prism': {   // 파스텔로 칠한 듯 가장자리가 번진 둥근 얼룩. 겹치면 색이 섞여요
        const R = p.r * 1.25, g = ctx.createRadialGradient(-R * .12, -R * .14, R * .05, 0, 0, R);
        g.addColorStop(0, rgba(p.col, .62)); g.addColorStop(.55, rgba(p.col, .5)); g.addColorStop(.82, rgba(p.col, .2)); g.addColorStop(1, rgba(p.col, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.283); ctx.fill();
        break;
      }
      case 'meteor': {
        const g = ctx.createLinearGradient(0, 0, -p.vx * 9, -p.vy * 9); g.addColorStop(0, p.col); g.addColorStop(1, rgba(p.col, 0));
        ctx.strokeStyle = g; ctx.lineWidth = 1.6 * p.r; ctx.lineCap = 'round'; ctx.shadowBlur = 8; ctx.shadowColor = p.col; ctx.moveTo(0, 0); ctx.lineTo(-p.vx * 9, -p.vy * 9); ctx.stroke(); break;
      }
      default: ctx.arc(0, 0, p.r, 0, 6.283); ctx.fill();
    }
    ctx.restore();
  }
  function frame(t) {
    const dt = Math.min(3, (t - last) / 16.7 || 1);
    last = t; ctx.clearRect(0, 0, W, H);
    for (const p of parts) { step(p, dt); draw(p, t); }
    raf = requestAnimationFrame(frame);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; cv?.remove(); cv = ctx = null; parts = []; }
  function fx(list) {
    stop();
    const home = !!document.querySelector('.poster');
    layers = (list || []).filter(c => c.count && BASE[c.type] && (c.pages !== 'home' || home));
    if (!layers.length || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    cv = Object.assign(document.createElement('canvas'), { ariaHidden: 'true' });
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:4;pointer-events:none';
    document.body.append(cv); ctx = cv.getContext('2d');
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const area = Math.max(.4, Math.min(2, W * H / 9.2e5));
    for (const c of layers) for (let i = SCENE[c.type] ? 1 : Math.round(BASE[c.type] * c.count / 100 * area); i > 0; i--) parts.push(make(true, c));
    last = performance.now(); raf = requestAnimationFrame(frame);
  }
  addEventListener('resize', () => { if (layers.length) fx(layers); });

  window.WakkuTheme = { apply: t => { globals(t || null); fx(t ? t.fx : []); } };
})();
