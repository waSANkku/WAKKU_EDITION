'use strict';
// 적용 중인 "내 테마"의 전역 요소를 모든 페이지에 입혀요: 색·글꼴·배경(색/그라데이션/이미지)·FX.
// 행성·별 같은 C 테마 요소(bg.module)가 없는 테마면 우주 캔버스(#sky)를 숨겨요. 레이어 배치는 themes/custom/render.js가 맡아요.
(() => {
  const SRC = document.currentScript?.src || '';   // 이 파일 주소(+?v=버전): 배경 효과 스크립트를 같은 위치·버전으로 불러와요
  let styleEl, bgEl, gridEl, light = false, fxMod = '';
  // 심해 배경 효과: 모든 페이지에서 불러오고, 값이 바뀌면 교체해요. (우주는 각 페이지의 #sky + bg.js가 그려요)
  let activeScript;
  function bgModule(m) {
    const want = ['deep', 'nature'].includes(m) ? m : '';
    if (want === fxMod) { window.WakkuFxBg?.refresh?.(); return; }
    fxMod = want; window.WakkuFxBg?.stop?.(); window.WakkuFxBg = null;
    if (want && SRC) {
      const script = Object.assign(document.createElement('script'), { src: new URL('bg-' + want + '.js', SRC).href + new URL(SRC).search });
      script.isCurrentScene = () => fxMod === want && activeScript === script;
      activeScript = script;
      script.onload = script.onerror = () => { if (script.isCurrentScene()) window.WakkuReveal?.(); };
      document.body.append(script);
    }
  }
  const lum = h => /^#[0-9a-f]{6}$/i.test(h) ? (.2126 * parseInt(h.slice(1, 3), 16) + .7152 * parseInt(h.slice(3, 5), 16) + .0722 * parseInt(h.slice(5, 7), 16)) / 255 : 0;
  function loadFont(f) {
    if (!f || f === 'Pretendard Variable' || document.querySelector('link[data-nt-font="' + f + '"]')) return;
    const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: f === 'Y이드스트릿' ? new URL('fonts/yde-street.css', SRC).href : 'https://fonts.googleapis.com/css2?family=' + f.replace(/ /g, '+') + '&display=swap' });
    l.dataset.ntFont = f; document.head.append(l);
  }
  // 게시판·방명록·캘린더·앨범 공통 요소(.head h1 · .crumb · .head 선 · .wrap · .paper · .btn) 꾸미기 + 추가 CSS
  function pageCss(p, bannerOnly = false, dashboardDefaults = false) {
    if (!p) return '';
    const r = [], rule = (sel, decl) => { if (decl.length) r.push(`${sel}{${decl.join(';')}}`); };
    const h1 = [];
    if (p.h1Font) { loadFont(p.h1Font); h1.push(`font-family:'${p.h1Font}','Pretendard Variable',sans-serif`); }
    if (p.h1Size) h1.push(`font-size:${p.h1Size}px`);
    if (p.h1Weight) h1.push(`font-weight:${p.h1Weight}`);
    if (p.h1Color) h1.push(`color:${p.h1Color}`, '-webkit-text-fill-color:currentColor', 'background:none');
    if (p.h1Spacing) h1.push(`letter-spacing:${p.h1Spacing / 100}em`);
    if (p.h1Align) h1.push(`text-align:${p.h1Align}`, 'flex:1');
    if (p.h1Hide) h1.push('display:none');
    rule('.head h1', h1);
    if (p.h1Size) r.push(`@media(max-width:700px){.head h1{font-size:${Math.max(20, Math.round(p.h1Size * .65))}px}}`);
    const cr = [];
    if (p.crumbColor) cr.push(`color:${p.crumbColor}`); if (p.crumbSize) cr.push(`font-size:${p.crumbSize}px`); if (p.crumbHide) cr.push('display:none');
    rule('.crumb', cr);
    if (p.lineHide) rule('.head', ['border-bottom:0']); else if (p.lineColor || p.lineWidth) rule('.head', [`border-bottom:${p.lineWidth || 1}px solid ${p.lineColor || 'var(--line)'}`]);
    // 사용자가 정한 값은 테마 CSS(MONO·틀 테마의 더 구체적인 규칙)보다 앞서야 해서 !important예요.
    // 틀 테마는 본문 폭을 width로 정하니 --wrap-w 변수로도 넘겨요.
    if (p.wrapWidth) { rule(':root', [`--wrap-w:${p.wrapWidth}px`]); rule('.wrap:not(.home-grid)', [`max-width:${p.wrapWidth}px!important`]); }
    const pp = [];
    if (p.paperRadius) pp.push(`border-radius:${p.paperRadius}px!important`);
    if (p.paperShadow) pp.push(`box-shadow:0 ${Math.round(p.paperShadow * .2)}px ${p.paperShadow}px rgba(0,0,0,.35)!important`);
    rule('.paper', pp);
    if (p.paperCorners === false) rule('.paper::before,.paper::after', ['display:none!important']);
    if (p.btnRadius) rule('.btn', [`border-radius:${p.btnRadius}px!important`]);
    const banner = [], trigger = [], accent = p.bannerBorder || 'var(--pt,#7aa5ff)';
    const presets = {
      minimal: ['background:var(--bg,#fff)', 'border:1px solid var(--line)', 'box-shadow:none', 'background-image:none', 'border-radius:0'],
      glass: ['background:color-mix(in srgb,var(--bg,#101d35) 70%,transparent)', 'backdrop-filter:blur(18px)', 'border:1px solid ' + accent, 'border-radius:20px', 'background-image:none'],
      card: ['background:var(--pbg,#fff)', 'color:var(--pnk,#111)', 'border:0', 'border-radius:24px', 'box-shadow:0 16px 50px #0003', 'background-image:none'],
      neon: ['background:var(--bg,#05060f)', 'border:1px solid ' + accent, 'border-radius:12px', 'box-shadow:0 0 20px ' + accent, 'background-image:none'],
      retro: ['background:var(--bg,#101d35)', 'border:3px solid ' + accent, 'border-radius:0', 'box-shadow:6px 6px 0 ' + accent, 'background-image:none'],
    };
    if (presets[p.bannerStyle]) { banner.push(...presets[p.bannerStyle]); trigger.push(...presets[p.bannerStyle]); }
    if (p.bannerWidth) banner.push(`width:min(${p.bannerWidth}px,calc(100vw - 32px))`, 'max-width:calc(100vw - 32px)');
    if (p.bannerBg) { banner.push('background:' + p.bannerBg); trigger.push('background:' + p.bannerBg); }
    if (p.bannerInk) { banner.push('color:' + p.bannerInk, '--ink:' + p.bannerInk, '--home-muted:' + p.bannerInk); trigger.push('color:' + p.bannerInk); }
    if (p.bannerBorder) { banner.push('border-color:' + p.bannerBorder); trigger.push('border-color:' + p.bannerBorder); }
    rule('#banner-panel', banner);
    // 스튜디오 요소(.ly-banner)도 같은 프리셋·색을 입어요. 기본 BANNER 버튼만 고정 여백·글자 크기를 더해요.
    rule('.ly-banner', trigger);
    rule('#banner-open.banner-trigger', presets[p.bannerStyle] ? [...trigger, 'padding:10px 16px', 'font-size:18px'] : trigger);
    if (p.bannerStyle === 'card' && !p.bannerInk) rule('#banner-panel', ['--ink:var(--pnk,#111)', '--home-muted:var(--pnk,#111)']);
    // 옛 저장본의 1열은 당시 기본값이므로 자동 배치를 쓰고, 새로 지정한 1열만 유지해요.
    const columns = p.bannerColumns > 1 || p.bannerColumnsFixed ? p.bannerColumns : 0;
    if (columns) rule('#banner-panel .banner-list', [`grid-template-columns:repeat(${columns},minmax(0,1fr))`]);
    if (p.bannerGap !== undefined) rule('#banner-panel .banner-list', [`gap:${p.bannerGap}px`]);
    const images = [];
    if (p.bannerRadius) images.push(`border-radius:${p.bannerRadius}px`);
    if (p.bannerImageHeight) images.push(`height:${p.bannerImageHeight}px`, `object-fit:${p.bannerFit || 'contain'}`);
    rule('#banner-panel .banner-entry img,#banner-panel .own-banner img', images);
    if (columns === 3) r.push('@media(max-width:480px){#banner-panel .banner-list{grid-template-columns:repeat(2,minmax(0,1fr))}}');
    if (bannerOnly) return r.join(' ');
    if (dashboardDefaults && !p.scrollStyle) return r.join(' ') + (p.css ? ' ' + p.css : '');
    rule(':root', [`--ruler-space:${p.scrollStyle === 'grid' ? 34 : 0}px`]);
    if (p.scrollStyle === 'grid') {
      rule('#ruler', ['display:block', ...(p.scrollTrack ? ['background-color:' + p.scrollTrack] : [])]);
      rule('html', ['scrollbar-width:none']); rule('html::-webkit-scrollbar', ['display:none', 'width:0', 'height:0']);
      if (p.scrollThumb) rule('#ruler .thumb,#ruler .thumb i', ['background:' + p.scrollThumb, 'box-shadow:none']);
    } else {
      rule('#ruler', ['display:none']); rule('html', ['scrollbar-width:auto']);
      rule('html::-webkit-scrollbar', ['display:block', 'width:auto', 'height:auto']);
    }
    if (p.scrollStyle === 'grid') r.push('@media(max-width:640px){:root{--ruler-space:0px}#ruler{display:none}}');   // 모바일은 터치 스크롤: 격자 바·여백 제거
    if (['slim', 'round', 'square', 'neon', 'stripe'].includes(p.scrollStyle)) {
      const thumb = p.scrollThumb || 'var(--pt,#7aa5ff)', track = p.scrollTrack || 'var(--bg,#101d35)', width = p.scrollStyle === 'slim' ? 6 : p.scrollWidth || 10;
      rule(':root,:root *', [`scrollbar-color:${thumb} ${track}`, `scrollbar-width:${width <= 8 ? 'thin' : 'auto'}`]);
      // Chromium's native scrollbar-color overrides pseudo-elements, so reset inside the feature query.
      r.push('@supports selector(::-webkit-scrollbar){:root,:root *{scrollbar-color:auto;scrollbar-width:auto}}');
      rule('html::-webkit-scrollbar,*::-webkit-scrollbar', ['display:block', `width:${width}px`, `height:${width}px`]);
      rule('::-webkit-scrollbar-track', ['background:' + track]);
      rule('::-webkit-scrollbar-thumb', ['background:' + (p.scrollStyle === 'stripe' ? `repeating-linear-gradient(45deg,${thumb} 0 4px,${track} 4px 8px)` : thumb), `border-radius:${p.scrollStyle === 'square' ? 0 : 20}px`, ...(p.scrollStyle === 'neon' ? [`box-shadow:inset 0 0 5px ${thumb}`] : [])]);
    }
    return r.join(' ') + (p.css ? ' ' + p.css : '');
  }
  const root = () => window.WakkuRoot || new URL('../', location.href);
  function rulerPreset(p) {
    if (p?.scrollStyle !== 'grid') return;
    if (!document.getElementById('ruler')) {
      const ruler = Object.assign(document.createElement('div'), { id: 'ruler', className: 'ruler' });
      ruler.setAttribute('aria-hidden', 'true');
      const thumb = Object.assign(document.createElement('div'), { id: 'thumb', className: 'thumb' });
      thumb.append(Object.assign(document.createElement('i'), { id: 'pct', textContent: '0%' }));
      ruler.append(thumb); document.body.append(ruler);
    }
    if (window.WakkuRuler) window.WakkuRuler.init();
    else if (!document.querySelector('script[data-theme-ruler]')) {
      const script = Object.assign(document.createElement('script'), { src: new URL('ruler.js', SRC).href + new URL(SRC).search });
      script.dataset.themeRuler = '1'; document.body.append(script);
    }
  }
  function menuCss(c) {
    const valid = value => /^#[0-9a-f]{6}$/i.test(value || '');
    let css = '';
    if (c.logoHeight > 0) css += `html.mono.f-mag[data-nav] .nav>.logo{height:${c.logoHeight}px;display:flex;align-items:center;justify-content:center}@media(max-width:740px){html.mono.f-mag[data-nav] .nav>.logo{justify-content:flex-start}}`;
    if (valid(c.navInk)) {
      css += `.nav,.cmd-panel{--ink:${c.navInk};--dim:${c.navInk}}`;
      css += `.nav :is(.logo,nav a,.nav-group-btn,.nav-fab,.site-account>a,.site-account>button),.cmd-panel :is(a,input){color:${c.navInk}!important;-webkit-text-fill-color:currentColor;text-shadow:none!important}`;
      css += '.nav .logo{background:none!important}.nav nav .nl{color:inherit!important}';
    }
    if (valid(c.navAccent)) css += `.nav nav :is(a,.nav-group-btn):is(:hover,:focus-visible,.cur),.nav :is(.nav-fab,.site-account>a,.site-account>button):is(:hover,:focus-visible),.cmd-list a:is(:hover,.on){color:${c.navAccent}!important;-webkit-text-fill-color:currentColor;text-shadow:none!important}`;
    if (valid(c.navBg) || (typeof c.navBgOpacity === 'number' && c.navBgOpacity < 100)) {
      const alpha = Math.max(0, Math.min(100, c.navBgOpacity ?? 100));
      const background = `color-mix(in srgb,${valid(c.navBg) ? c.navBg : 'var(--bg,#05060f)'} ${alpha}%,transparent)`;
      css += `.nav,.nav-sub,.nav-fab,.cmd-panel{background:${background}!important}`;
      // Keep nested menu surfaces clear so alpha is not stacked twice.
      css += '.nav nav{background:transparent!important}';
    }
    if (valid(c.navLine)) css += `.nav,.nav nav,.nav-sub,.nav-fab,.nav-group-btn,.cmd-panel,.cmd-panel input{border-color:${c.navLine}!important}`;
    // 페이지 제목(h1): 비워 두면 SPACE ODDITY 기본 그라데이션, 색을 고르면 그 한 색으로
    if (valid(c.title)) css += `.head h1,.poster h1,.prism{background:none!important;color:${c.title}!important;-webkit-text-fill-color:currentColor!important;filter:none!important}`;
    return css;
  }
  function globals(t) {
    styleEl = styleEl || document.head.appendChild(document.createElement('style'));
    bgEl?.remove(); bgEl = null;
    const dashboard = t?.dashboard || window.WakkuBoot?.dashboardGrid || window.WakkuDashboardGrid;
    if (dashboard && (document.body.classList?.contains('dash-home') || (t?.frame && document.body.classList?.contains('frame-home')))) {
      for (const element of Object.values(dashboard.elements || {})) {
        if (/^[\p{L}\d _-]{1,50}$/u.test(element?.font || '')) loadFont(element.font);
      }
    }
    // 틀 테마(frame-*.css)는 자체 스크롤바를 쓰는데, 테마에서 스크롤바 디자인을 정하면 이 클래스를 보고 비켜 줘요.
    document.documentElement.classList?.toggle('custom-scroll', !!t?.page?.scrollStyle);
    document.documentElement.classList?.toggle('dash-framed', dashboard?.subLayout === 'frame');
    document.documentElement.style.setProperty('--dash-side-w', dashboard?.side ? dashboard.side + 'px' : '');
    if (!t) { styleEl.textContent = ''; gridEl?.remove(); gridEl = null; light = false; bgModule(''); return; }
    const b = t.bg || {}, c = t.colors || {};
    light = lum(b.color) > .6 && !b.image && !b.module;   // 밝은 배경이면 빛을 더하는(lighter) 효과 대신 색을 입히는(multiply) 방식으로 그려요
    // 색 토큰(진한·연한 변형 포함)은 site.js의 계산을 그대로 써요.
    // 틀 테마(DESKTOP·NEWSPAPER)는 “배경”이 창·지면 바깥이라, 페이지 바탕색(--bg)에는 창·지면 색을 써요.
    const paper = t.frame ? c.paper || '#f2f1ed' : b.color;
    // 새 컬러 틀 복제본은 카드 포인트(pa)가 비어 있으면 포인트 색을 써요(캘린더 오늘 표시 등이 검정으로 남지 않게).
    if (window.WakkuBg) window.WakkuBg.apply({ ...(window.WakkuBgState || {}), pt: c.pt || '', pt2: c.pt2 || '', ink: c.ink || '', bgc: paper || '', pa: c.pa || (['k', 'j', 'o', 's', 'g'].includes(t.frame) ? c.pt || '' : ''), pbg: c.pbg || '', pnk: c.pnk || '' , ...(['c-sky','c-orbit'].includes(b.module) && b.opts && !Array.isArray(b.opts) ? b.opts[b.module] : {}) }, true);
    window.WakkuBgOpts = Array.isArray(b.opts) ? {} : b.opts || {};   // 배경 효과 세부 값 (스크립트가 매 프레임 읽어요)
    bgModule(b.module);
    // MONO·DASHBOARD CSS는 #sky·격자를 !important로 숨겨 두니, 테마에서 우주 효과·격자를 고르면 그보다 높은 우선순위로 다시 켜요.
    let css = b.module === 'c-sky' || b.module === 'c-orbit' ? 'html.mono #sky,html.dashboard #sky{display:block!important}' : '#sky{display:none!important}';
    // page.php가 html에 바탕색을 넣으면 body의 단색 배경이 z-index:-1 배경판을 가려요.
    // 테마를 쓰는 동안 본문을 투명하게 하고, 해제하면 기본 body 배경으로 돌아가요.
    // 기본 테마 CSS(html.dashboard body 등)가 더 구체적이라, 같은 대상을 더 높은 우선순위로도 지정해야 배경판이 보여요.
    css += 'body,html.dashboard.dashboard body{background:transparent}';
    // 격자(.grid)는 배경 설정의 "격자" 옵션이에요. 우주 효과가 아니면 켠 테마에서만 보여요.
    const gridOn = b.grid ?? ['c-sky', 'c-orbit'].includes(b.module);
    if (!gridOn) {
      gridEl?.remove(); gridEl = null;
      css += '.grid{display:none!important}';
    } else {
      if (!document.querySelector('.grid')) {
        // 틀·대시보드 홈에는 기본 격자 요소가 없어요.
        gridEl = Object.assign(document.createElement('div'), { className: 'grid', ariaHidden: 'true' });
        document.body.prepend(gridEl);
      }
      // 틀의 --line은 카드 구분선에 맞춰져 있으므로 격자는 바깥 배경색을 기준으로 그려요.
      const line = t.frame ? `;--line:${lum(b.color) > .35 ? '#0000002e' : '#ffffff2e'}` : '';
      css += `.grid{opacity:${(b.gridOp ?? 100) / 100}${line}}html.mono .grid,html.dashboard .grid{display:block!important}`;
    }
    // 보조 글자(--dim)·구분선(--line)은 어두운 배경용 고정값이라, 글자색을 정했으면 그 색과 배경색에서 계산해요 (밝은 테마에서도 같은 느낌).
    if (c.ink) css += `:root${t.frame ? ':root:root' : ''}{--dim:color-mix(in srgb,${c.ink} 58%,${paper || '#05060f'});--line:color-mix(in srgb,${c.ink} 14%,transparent)}`;
    if (t.frame) {
      // 바탕에 이미지나 그라데이션을 쓰면 틀의 점·빗금 무늬는 걷어요. 기본 글꼴은 제호·제목의 명조에도 적용해요.
      if (b.image || b.grad) css += 'html.frame-custom.frame-custom body{background-image:none}';
      // 창 버튼 색(DESKTOP). 비워 두면 틀의 흑백 기본값이에요. 세 번째 버튼은 색을 정하면 테두리도 같은 색이에요.
      const dots = ['dot1', 'dot2', 'dot3'].filter(k => /^#[0-9a-f]{6}$/i.test(c[k] || '')).map(k => `--${k}:${c[k]}` + (k === 'dot3' ? `;--dot3-ring:${c[k]}` : ''));
      if (dots.length) css += `html.frame-custom.frame-custom{${dots.join(';')}}`;
      // DESKTOP 창 배경·창 글자색. 게시글 카드(카드 배경·카드 글자)와는 따로예요.
      const hex = v => /^#[0-9a-f]{6}$/i.test(v || '');
      if (hex(c.win)) css += `html.frame-custom.frame-custom{--win:${c.win}}`;
      // HUD·GRID 복제본의 틀 강조색: 보조 포인트, 비어 있으면(1.0.5에서 만든 복제본) 포인트 색
      const fa2 = hex(c.pt2) ? c.pt2 : hex(c.pt) ? c.pt : '';
      if (fa2) css += `html.frame-custom.frame-custom{--fa2:${fa2}}`;
      // 타이틀 바 글자색: 창 안 글자와 따로예요.
      if (hex(c.titleInk)) css += `html.desk.frame-custom .w:not(.card-ink)>.w-title{color:${c.titleInk}!important;-webkit-text-fill-color:currentColor}`;
      if (hex(c.winInk)) {
        const tone = `--dim:color-mix(in srgb,${c.winInk} 62%,${c.win || '#ffffff'});--line:color-mix(in srgb,${c.winInk} 16%,transparent)`;
        const win = 'html.desk.frame-custom .w:not(.card-ink)';
        // 검은 소개 블록은 “포인트” 색 바탕이라 글자색을 바꾸지 않아요. 창 테두리·버튼은 “글자” 색을 그대로 써요.
        css += `${win}:not(.w-intro)>.w-body{color:${c.winInk};--ink:${c.winInk};${tone}}`;
        css += `html.desk.frame-custom main.wrap:not(.home-grid)>*{color:${c.winInk};--ink:${c.winInk};${tone}}`;
        css += `html.desk.frame-custom main.wrap :is(.paper,.guest-card,.calendar-layout,.blog-composer){--ink:var(--pnk,#111111);--dim:#77756f}`;
      }
      if (t.font) css += `.frame-home :is(.w-title,.home-name,.face,.lead,.today-day,.song,.r-label),.nav.nav.nav .logo{font-family:'${t.font}','Pretendard Variable',sans-serif!important}`;
    }
    if (t.font) { loadFont(t.font); css += `body,html.dashboard.dashboard body{font-family:'${t.font}','Pretendard Variable',sans-serif}`; }
    // DASHBOARD 카드는 자체 --dash-* 변수를 써서, 사이트 색·글꼴을 그 변수에도 연결해요. 카드·요소별 설정(!important·inline)은 그대로 우선해요.
    if (t.dashboard && !t.frame) {
      const dash = [];
      if (t.font) dash.push(`--dash-font:'${t.font}','Pretendard Variable',sans-serif`, `--dash-mono:'${t.font}','Pretendard Variable',monospace`);
      if (c.ink) dash.push(`--dash-dark:${c.ink}`, `--dash-navy:${c.ink}`);
      if (c.pt) dash.push(`--dash-pale:${c.pt}`, `--dash-pale-dark:${c.pt}`);
      if (dash.length) css += `html.dashboard body.dash-home{${dash.join(';')}}`;
      if (c.ink) css += `html.dashboard body.dash-home :is(.card-kicker,.cal-date,.music-controls button){color:${c.ink}}`;
    }
    const bannerLayer = t.layers?.find(L => L.kind === 'banner' && !L.hidden);
    css += menuCss(c) + pageCss({ ...(t.page || {}), ...(bannerLayer?.banner || {}) }, false, !!t.dashboard);
    rulerPreset(t.page);
    styleEl.textContent = css;
    // 배경은 본문 뒤(z-index:-1)에 고정된 판 하나로 그려요. 루트 배경색은 그 아래 깔려요.
    // 이미지는 따로 깔고(px·py = 보일 위치 %, zoom = 확대), 어둡게는 그 위에 덮어요. 확대는 이미지 위치 기준점을 고정한 채 키워요.
    bgEl = Object.assign(document.createElement('div'), { ariaHidden: 'true' });
    bgEl.style.cssText = `position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden;background-color:${b.color || '#f2f1ed'};background-image:${b.grad ? `linear-gradient(${b.angle ?? 180}deg,${b.color || '#05060f'},${b.grad})` : 'none'}`;
    if (b.image) {
      const px = b.px ?? 50, py = b.py ?? 50, img = document.createElement('div');
      img.style.cssText = `position:absolute;inset:0;background:url("${new URL(b.image, root())}") ${px}% ${py}%/${b.fit === 'repeat' ? 'auto' : b.fit === 'size' ? `${b.bw || 100}% ${b.bh ? b.bh + '%' : 'auto'}` : b.fit} ${b.fit === 'repeat' ? 'repeat' : 'no-repeat'};transform:scale(${(b.zoom || 100) / 100});transform-origin:${px}% ${py}%`;
      bgEl.append(img);
    }
    if (b.dim) { const dim = document.createElement('div'); dim.style.cssText = `position:absolute;inset:0;background:rgba(0,0,0,${b.dim / 100})`; bgEl.append(dim); }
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
  // 스크린 효과 캔버스: 앞(cvF, 게시판·카드 위)과 뒤(cvB, 배경 위·내용 아래). ctx는 지금 그리는 쪽을 가리켜요.
  let ac, ax, cvF, cvB, ctxF, ctxB, ctx, raf = 0, parts = [], layers = [], W = 0, H = 0, last = 0;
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
      case 'rain': {   // angle 방향(90 = 아래로)으로 빠르게. 빗줄기는 이동 방향 그대로 눕기 때문에 회전값은 쓰지 않아요
        const a = (c.angle ?? 100) * Math.PI / 180, sp = rnd(10, 16), over = Math.min(2 * W, Math.abs(H * Math.cos(a) / (Math.sin(a) || .01)));
        p.r = rnd(10, 24) * k; p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp; p.sp = sp; p.rot = 0; p.a = rnd(.35, .6);
        p.x = rnd(-over * (p.vx > 0 ? 1 : 0), W + over * (p.vx < 0 ? 1 : 0));   // 기울어진 비가 화면 모서리에도 닿게 넓게 뿌려요
        break;
      }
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
    if (p.c.type === 'rain') { if (p.x > W * 2 + 30 || p.x < -W - 30) Object.assign(p, make(false, p.c)); return; }   // 비는 옆으로 감기지 않고, 멀리 벗어나면 다시 뿌려요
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
    ctx.save(); ctx.globalAlpha = p.a * (p.c.op ?? 100) / 100; ctx.fillStyle = ctx.strokeStyle = p.col; ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.beginPath();
    switch (p.c.type) {
      case 'sakura': ctx.ellipse(0, 0, p.r, p.r * .55, 0, 0, 6.283); ctx.fill(); break;
      case 'leaf': ctx.ellipse(0, 0, p.r, p.r * .4, 0, 0, 6.283); ctx.fill(); break;
      case 'rain': {   // 꼬리는 투명, 머리는 진하게 (끝이 둥근 빗줄기)
        const tx = -p.vx / p.sp * p.r, ty = -p.vy / p.sp * p.r, g = ctx.createLinearGradient(0, 0, tx, ty);
        g.addColorStop(0, p.col); g.addColorStop(1, rgba(p.col, 0));
        ctx.strokeStyle = g; ctx.lineWidth = (p.c.thick ?? 10) / 10; ctx.lineCap = 'round'; ctx.moveTo(0, 0); ctx.lineTo(tx, ty); ctx.stroke(); break;
      }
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
    last = t; ctxF?.clearRect(0, 0, W, H); ctxB?.clearRect(0, 0, W, H);
    for (const p of parts) {
      ctx = p.c.back ? ctxB : ctxF; step(p, dt);
      ctx.save(); ctx.globalAlpha = (p.c.op ?? 100) / 100;   // 장면형(오로라 등)은 이 값이 바탕 투명도가 돼요
      draw(p, t); ctx.restore();
    }
    raf = requestAnimationFrame(frame);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; cvF?.remove(); cvB?.remove(); cvF = cvB = ctxF = ctxB = ctx = null; parts = []; }
  function fx(list) {
    stop();
    const home = !!document.querySelector('.poster, .dash-home, .frame-home');
    layers = (list || []).filter(c => c.count && BASE[c.type] && (c.pages !== 'home' || home));
    if (!layers.length || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    // 앞: 화면 맨 위(z 4). 뒤: 배경 위·내용 아래(z -1, 배경판보다 나중에 붙어서 그 위에 그려져요).
    const canvas = z => {
      const c = Object.assign(document.createElement('canvas'), { ariaHidden: 'true', width: W * dpr, height: H * dpr });
      c.style.cssText = `position:fixed;inset:0;width:100%;height:100%;z-index:${z};pointer-events:none`;
      document.body.append(c); const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); return [c, x];
    };
    if (layers.some(c => !c.back)) [cvF, ctxF] = canvas(4);
    if (layers.some(c => c.back)) [cvB, ctxB] = canvas(-1);
    ctx = ctxF || ctxB;
    const area = Math.max(.4, Math.min(2, W * H / 9.2e5));
    for (const c of layers) for (let i = SCENE[c.type] ? 1 : Math.round(BASE[c.type] * c.count / 100 * area); i > 0; i--) parts.push(make(true, c));
    last = performance.now(); raf = requestAnimationFrame(frame);
  }
  addEventListener('resize', () => { if (layers.length) fx(layers); });

  let bannerStyleEl;
  window.WakkuTheme = { bannerStyle: p => {
    bannerStyleEl = bannerStyleEl || document.head.appendChild(document.createElement('style'));
    bannerStyleEl.textContent = pageCss(p || {}, true);
  }, apply: t => {
    if (bannerStyleEl) bannerStyleEl.textContent = '';
    try { const preview = parent !== window && parent.WakkuStudioPreview?.(window); if (preview) t = preview.draft; } catch { /* Separate origin. */ }
    globals(t || null); fx(t ? t.fx : []);
    // Background modules paint their first frame before their script load event.
    if (!fxMod || window.WakkuFxBg) window.WakkuReveal?.();
  } };
})();
