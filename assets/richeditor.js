'use strict';
// Rich editor = Quill 1.3.7 core + our own toolbar (Naver-blog style: every button applies to the selection instantly).
//   const ed = await NHRich.create(hostEl, { html, pickImage: async () => url|null });   ed.getHTML() / ed.isEmpty() / ed.quill
// The server sanitizer (api/lib.php) allow-lists exactly the styles/classes produced here.
(function () {
  const QUILL = 'https://cdnjs.cloudflare.com/ajax/libs/quill/1.3.7/';
  const FONTS = [['기본 (고딕)', 'Pretendard Variable'], ['명조', 'Noto Serif KR'], ['HUD', 'Chakra Petch'], ['고정폭', 'monospace']];
  const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48].map(n => n + 'px');
  const LINES = [['1.2', '촘촘하게'], ['1.5', '보통'], ['1.8', '넓게'], ['2.2', '아주 넓게']];
  const COLORS = ['#000000','#444444','#777777','#aaaaaa','#dddddd','#ffffff',
    '#b91c1c','#ef4444','#f97316','#f59e0b','#eab308','#facc15',
    '#15803d','#22c55e','#84cc16','#14b8a6','#06b6d4','#0ea5e9',
    '#1d4ed8','#6366f1','#7c3aed','#a855f7','#db2777','#ec4899',
    '#7f1d1d','#92400e','#a16207','#365314','#134e4a','#1e3a8a',
    '#fca5a5','#fdba74','#fde68a','#bbf7d0','#ddd6fe','#fbcfe8'];
  const MARKS = ['#fef08a','#fed7aa','#fecaca','#fbcfe8','#e9d5ff','#ddd6fe',
    '#bfdbfe','#a5f3fc','#99f6e4','#bbf7d0','#d9f99d','#e5e7eb',
    '#f43f5e','#f97316','#facc15','#22c55e','#a855f7','#171717'];
  const FX = [   // [class suffix, label shown on the chip]  -- CSS lives in editor.css (.ql-fx-*)
    ['musicplayer', '음악 플레이어'], ['window', '윈도우창'], ['browser', '브라우저창'],
    ['rpgdialog', 'RPG 대화창'], ['rpgchoice', 'RPG 선택지'], ['rpgsave', 'RPG 세이브'],
    ['prismflow', '프리즘 흐름'], ['shimmer', '빛 스치기'], ['neonpulse', '네온 맥박'], ['floattext', '둥실 글자'], ['jitter', '덜덜 자막'], ['scanline', '스캔 라인'], ['candyflow', '캔디 흐름'], ['chromatic', '색분리 글리치'],
    ['variety', '예능 강조'], ['shout', '버럭!'], ['shock', '충격 자막'], ['mutter', '속마음'], ['panic', '당황 자막'], ['touching', '감동 자막'],
    ['pixel', '도트 글씨'], ['pixelbox', '도트 박스'], ['dotpop', '망점'], ['polka', '땡땡이'], ['gingham', '깅엄 체크'], ['stitch', '스티치'],
    ['jelly', '젤리'], ['bubble', '버블'], ['cloud', '구름'], ['candy', '캔디'], ['hand', '손글씨'], ['diary', '다이어리'],
    ['heart', '하트'], ['star', '별별'], ['flower', '꽃'], ['note', '음표'], ['sparkle', '반짝'],
    ['ribbon', '리본'], ['sticker', '스티커'], ['tape', '마스킹'], ['memo', '포스트잇'], ['crayon', '크레용'],
    ['marker', '형광펜'], ['marker2', '하이라이트'], ['squiggle', '꼬불 밑줄'], ['wavy', '물결 밑줄'],
    ['neon', '네온'], ['glow', '글로우'], ['aurora', '오로라'], ['gradient', '그라디언트'], ['holo', '홀로'], ['3d', '3D 팝'], ['outline', '아웃라인']];
  const EMOJI = ('😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😎 🤩 🥳 😴 🤔 😮 😢 😭 😡 🙏 👍 👏 🙌 💪 👀 🔥 ✨ ⭐ 🌟 💫 ☄️ 🌌 🪐 🚀 🛰️ 🌙 ☀️ 🌈 💙 💎 ✅ ❌ 💡 📌 📎 📷 🎵 ☕ 🍀 🎉 🎁').split(' ');
  const SVG = {
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
    left: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>', center: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
    right: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>', justify: '<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>',
    ul: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>',
    indent: '<path d="M4 6h16M12 10h8M12 14h8M4 18h16"/><path d="m4 10 4 2-4 2z" fill="currentColor"/>', outdent: '<path d="M4 6h16M12 10h8M12 14h8M4 18h16"/><path d="m8 10-4 2 4 2z" fill="currentColor"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m4 17 5-4.5 3.5 3L16 12l4 4"/>',
    code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12"/>',
    emoji: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14a4 4 0 0 0 7 0"/><circle cx="9" cy="10" r=".8" fill="currentColor"/><circle cx="15" cy="10" r=".8" fill="currentColor"/>',
    quote: '<path d="M5 11h5v6H5zM13 11h5v6h-5z" fill="currentColor" stroke="none"/><path d="M5 17c0 2 1 3 3 3M13 17c0 2 1 3 3 3"/>',
    box: '<rect x="4" y="6" width="16" height="12" rx="2"/>', hr: '<path d="M4 12h16"/><path d="M8 7h8M8 17h8" opacity=".4"/>',
    eraser: '<path d="m14 5 5 5-8 8H7l-3-3z"/><path d="M9 10l5 5M13 18h7"/>'
  };
  const icon = k => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${SVG[k]}</svg>`;   // static markup only
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  const cache = {};
  const loadScript = src => cache[src] || (cache[src] = new Promise((ok, no) => {
    const s = el('script'); s.src = src; s.onload = ok; s.onerror = () => { delete cache[src]; no(new Error('load ' + src)); }; document.head.append(s);
  }));
  const loadCss = href => { if (!cache[href]) { const l = el('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l); cache[href] = 1; } };

  function register() {                              // custom formats: sizes, fonts, line-height, quote/box styles, dividers
    if (register.done) return; register.done = true;
    const P = Quill.import('parchment');
    const Size = Quill.import('attributors/style/size'); Size.whitelist = SIZES; Quill.register(Size, true);
    const Font = Quill.import('attributors/style/font'); Font.whitelist = FONTS.map(f => f[1]); Quill.register(Font, true);
    Quill.register(new P.Attributor.Style('lineheight', 'line-height', { scope: P.Scope.BLOCK, whitelist: LINES.map(l => l[0]) }), true);
    Quill.register(new P.Attributor.Class('qstyle', 'ql-qs', { scope: P.Scope.BLOCK, whitelist: ['1', '2', '3'] }), true);
    Quill.register(new P.Attributor.Class('box', 'ql-box', { scope: P.Scope.BLOCK, whitelist: ['1', '2', '3'] }), true);
    Quill.register(new P.Attributor.Class('fx', 'ql-fx', { scope: P.Scope.INLINE, whitelist: FX.map(f => f[0]) }), true);
    class FxColorStyle extends P.Attributor.Style {
      add(node, value) { if (!/^#[0-9a-f]{6}$/i.test(value)) return false; node.style.setProperty(this.keyName, value.toLowerCase()); return true; }
      remove(node) { node.style.removeProperty(this.keyName); if (!node.getAttribute('style')) node.removeAttribute('style'); }
      value(node) { const value = node.style.getPropertyValue(this.keyName).trim(); return /^#[0-9a-f]{6}$/i.test(value) ? value : ''; }
    }
    Quill.register(new FxColorStyle('fxcolor', '--fx-color', { scope: P.Scope.INLINE }), true);
    Quill.register(new FxColorStyle('fxaccent', '--fx-accent', { scope: P.Scope.INLINE }), true);
    const BlockEmbed = Quill.import('blots/block/embed');
    class Divider extends BlockEmbed {
      static create(v) { const n = super.create(); n.setAttribute('class', 'ql-hr-' + (v || 1)); return n; }
      static value(n) { return (n.getAttribute('class') || '').replace('ql-hr-', '') || '1'; }
    }
    Divider.blotName = 'divider'; Divider.tagName = 'hr';
    Quill.register(Divider);
  }

  async function create(host, opts) {
    const o = Object.assign({ html: '', pickImage: null }, opts);
    loadCss(QUILL + 'quill.snow.css');
    await loadScript(QUILL + 'quill.min.js');
    register();

    const bar = el('div', 'rt'), editHost = el('div', 'rt-edit');
    host.append(bar, editHost);
    const quill = new Quill(editHost, { theme: 'snow', placeholder: '내용을 입력하세요… 😀', modules: { toolbar: false, history: { delay: 600, maxStack: 200, userOnly: true } } });
    if (o.html) { quill.clipboard.dangerouslyPasteHTML(o.html); quill.history.clear(); }

    const syncers = [];                                  // each: fmt => void
    const fmtNow = () => { const r = quill.getSelection(); return r ? quill.getFormat(r) : null; };
    const keep = e => { if (!/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault(); };   // don't steal the text selection
    const group = (...kids) => { const g = el('div', 'rt-g'); g.append(...kids); bar.append(g); return g; };
    const setFmt = (name, val) => { quill.format(name, val, 'user'); sync(); };

    function button(html, title, run, active) {
      const b = el('button', 'rt-b'); b.type = 'button'; b.title = title; b.innerHTML = html.startsWith('<') ? html : ''; if (!html.startsWith('<')) b.textContent = html;
      b.addEventListener('mousedown', keep); b.addEventListener('click', run);
      if (active) syncers.push(f => b.classList.toggle('on', !!(f && active(f))));
      return b;
    }
    function select(title, name, options) {
      const s = el('select', 'rt-s'); s.title = title;
      s.append(Object.assign(el('option', '', title), { value: '' }));
      for (const [v, label] of options) s.append(Object.assign(el('option', '', label), { value: v }));
      s.onchange = () => { setFmt(name, s.value || false); };
      syncers.push(f => { s.value = f && f[name] ? f[name] : ''; });
      return s;
    }
    let openPop = null;
    document.addEventListener('mousedown', e => { if (openPop && !openPop.wrap.contains(e.target)) { openPop.pop.hidden = true; openPop = null; } });
    function dropdown(btn, panel, onOpen) {
      const wrap = el('div', 'rt-wrap'), pop = el('div', 'rt-pop'); pop.hidden = true; pop.append(panel); pop.addEventListener('mousedown', keep);
      wrap.append(btn, pop);
      btn.addEventListener('click', () => {
        const show = pop.hidden;
        if (openPop) { openPop.pop.hidden = true; openPop = null; }
        pop.hidden = !show;
        if (show) { openPop = { wrap, pop }; if (onOpen) onOpen(); }
      });
      return { wrap, close: () => { pop.hidden = true; openPop = null; } };
    }
    const choose = (dd, fn) => { fn(); dd.close(); };

    // ---- history
    group(button(icon('undo'), '실행 취소 (Ctrl+Z)', () => quill.history.undo()), button(icon('redo'), '다시 실행 (Ctrl+Y)', () => quill.history.redo()));

    // ---- font / size / line-height
    group(select('글꼴', 'font', FONTS.map(f => [f[1], f[0]])), select('크기', 'size', SIZES.map(s => [s, s.replace('px', '')])), select('줄 간격', 'lineheight', LINES));

    // ---- inline
    group(
      button('B', '굵게 (Ctrl+B)', () => setFmt('bold', !(fmtNow() || {}).bold), f => f.bold),
      button('I', '기울임 (Ctrl+I)', () => setFmt('italic', !(fmtNow() || {}).italic), f => f.italic),
      button('U', '밑줄 (Ctrl+U)', () => setFmt('underline', !(fmtNow() || {}).underline), f => f.underline),
      button('S', '취소선', () => setFmt('strike', !(fmtNow() || {}).strike), f => f.strike));
    bar.querySelectorAll('.rt-g:last-child .rt-b').forEach((b, i) => b.classList.add(['b', 'i', 'u', 's'][i]));

    // ---- colors
    function palette(name, colors, resetLabel) {
      const btn = button('<span class="rt-a">A</span><span class="rt-bar"></span>', name === 'color' ? '글자 색' : '형광펜 / 배경색');
      const stripe = btn.querySelector('.rt-bar'), letter = btn.querySelector('.rt-a');
      if (name === 'background') letter.classList.add('mark');
      const panel = el('div', 'rt-colors'), grid = el('div', 'rt-grid');
      let dd;
      for (const c of colors) {
        const sw = el('button', 'rt-sw'); sw.type = 'button'; sw.style.background = c; sw.title = c;
        sw.onclick = () => choose(dd, () => setFmt(name, c)); grid.append(sw);
      }
      const custom = el('input'); custom.type = 'color'; custom.title = '직접 고르기'; custom.className = 'rt-pick';
      custom.onchange = () => choose(dd, () => setFmt(name, custom.value));
      const reset = el('button', 'rt-link', resetLabel); reset.type = 'button'; reset.onclick = () => choose(dd, () => setFmt(name, false));
      const row = el('div', 'rt-row'); row.append(custom, reset);
      panel.append(grid, row);
      dd = dropdown(btn, panel);
      syncers.push(f => { stripe.style.background = (f && f[name]) || (name === 'color' ? '#10162e' : 'transparent'); });
      return dd.wrap;
    }
    group(palette('color', COLORS, '기본 색'), palette('background', MARKS, '배경 없음'));

    // ---- align / lists / indent
    group(
      button(icon('left'), '왼쪽 정렬', () => setFmt('align', false), f => !f.align),
      button(icon('center'), '가운데 정렬', () => setFmt('align', 'center'), f => f.align === 'center'),
      button(icon('right'), '오른쪽 정렬', () => setFmt('align', 'right'), f => f.align === 'right'),
      button(icon('justify'), '양쪽 정렬', () => setFmt('align', 'justify'), f => f.align === 'justify'));
    group(
      button(icon('ul'), '글머리 목록', () => setFmt('list', (fmtNow() || {}).list === 'bullet' ? false : 'bullet'), f => f.list === 'bullet'),
      button('1.', '번호 목록', () => setFmt('list', (fmtNow() || {}).list === 'ordered' ? false : 'ordered'), f => f.list === 'ordered'),
      button(icon('outdent'), '내어쓰기', () => { quill.format('indent', '-1', 'user'); }),
      button(icon('indent'), '들여쓰기', () => { quill.format('indent', '+1', 'user'); }));

    // ---- quote / box / divider styles (sample cards, applied instantly)
    function styleMenu(btnHtml, title, cls, kind, apply, active) {
      const btn = button(btnHtml, title, () => {}, active), panel = el('div', 'rt-styles'); let dd;
      for (const n of kind === 'hr' ? ['1', '2', '3', '4', '5'] : ['1', '2', '3']) {
        const it = el('button', 'rt-style'); it.type = 'button';
        const sample = el(kind === 'hr' ? 'hr' : 'div', `${cls}${n} rt-sample`); if (kind !== 'hr') sample.textContent = kind === 'quote' ? '인용구 스타일 ' + n : '박스 스타일 ' + n;
        it.append(sample); it.onclick = () => choose(dd, () => apply(n)); panel.append(it);
      }
      const off = el('button', 'rt-link', '스타일 해제'); off.type = 'button'; off.onclick = () => choose(dd, () => apply(false)); panel.append(off);
      dd = dropdown(btn, panel);
      return dd.wrap;
    }
    group(
      styleMenu(icon('quote'), '인용구', 'ql-qs-', 'quote', n => {
        if (n) { quill.format('blockquote', true, 'user'); quill.format('qstyle', n, 'user'); } else { quill.format('qstyle', false, 'user'); quill.format('blockquote', false, 'user'); } sync();
      }, f => f.blockquote),
      styleMenu(icon('box'), '박스', 'ql-box-', 'box', n => setFmt('box', n || false), f => f.box),
      styleMenu(icon('hr'), '구분선', 'ql-hr-', 'hr', n => {
        if (!n) return;
        const r = quill.getSelection(true); quill.insertEmbed(r.index, 'divider', n, 'user'); quill.setSelection(r.index + 1, 0, 'silent');
      }));

    // ---- style presets
    const presets = el('div', 'rt-styles');
    let presetDD;
    const block = ['header', 'blockquote', 'qstyle', 'box', 'lineheight', 'list', 'code-block', 'align'];
    for (const [label, cls, run] of [
      ['제목', 'p-h1', () => { setFmt('header', 2); }], ['소제목', 'p-h2', () => { setFmt('header', 3); }],
      ['본문', 'p-body', () => { block.forEach(k => { try { quill.format(k, false, 'user'); } catch (e) { /* not applicable */ } }); sync(); }],
      ['강조', 'p-em', () => { quill.format('bold', true, 'user'); quill.format('color', '#0a8f8a', 'user'); sync(); }],
      ['형광펜', 'p-mark', () => { quill.format('background', '#d9f7ff', 'user'); quill.format('bold', true, 'user'); sync(); }],
      ['작은 글씨', 'p-small', () => { quill.format('size', '12px', 'user'); quill.format('color', '#6b7595', 'user'); sync(); }]]) {
      const it = el('button', 'rt-preset ' + cls, label); it.type = 'button'; it.onclick = () => choose(presetDD, run); presets.append(it);
    }
    const presetBtn = button('Aa', '스타일 모음', () => {});
    presetDD = dropdown(presetBtn, presets);
    group(presetDD.wrap);

    // ---- decorative text effects (Y2K / diary-deco): click a chip, the selected text changes at once
    const fxPanel = el('div', 'rt-fxgrid');
    let fxDD;
    for (const [name, label] of FX) {
      const chip = el('button', 'rt-fx'); chip.type = 'button'; chip.title = label;
      const sample = el('span', 'ql-fx-' + name, label); chip.append(sample);
      chip.onclick = () => choose(fxDD, () => { if (fxRange) quill.setSelection(fxRange.index, fxRange.length, 'silent'); setFmt('fx', (fmtNow() || {}).fx === name ? false : name); });
      fxPanel.append(chip);
    }
    let fxRange = null;
    const matchingAccent = hex => {
      const rgb = [1,3,5].map(i => parseInt(hex.slice(i, i + 2), 16));
      const light = (.2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]) > 120;
      return '#' + rgb.map(channel => Math.round(light ? channel * .3 : channel + (255 - channel) * .78).toString(16).padStart(2, '0')).join('');
    };
    const effectColor = (name, label, fallback) => {
      const input = el('input', 'rt-pick'); input.type = 'color'; input.value = fallback; input.title = label; input.setAttribute('aria-label', label);
      input.onchange = () => {
        if (fxRange) quill.setSelection(fxRange.index, fxRange.length, 'silent');
        const accent = matchingAccent(input.value);
        setFmt('fxcolor', input.value); setFmt('fxaccent', accent);
        fxWrap.querySelectorAll('.rt-fx>span').forEach(sample => { sample.style.setProperty('--fx-color', input.value); sample.style.setProperty('--fx-accent', accent); });
      };
      syncers.push(f => { input.value = /^#[0-9a-f]{6}$/i.test(f[name] || '') ? f[name] : fallback; });
      const wrap = el('label', 'rt-fx-color', label); wrap.append(input); return wrap;
    };
    const fxOff = el('button', 'rt-link', '꾸미기 해제'); fxOff.type = 'button'; fxOff.onclick = () => choose(fxDD, () => { for (const name of ['fx','fxcolor','fxaccent']) setFmt(name, false); });
    const colorReset = el('button', 'rt-link', '효과 기본 색'); colorReset.type = 'button';
    colorReset.onclick = () => { if (fxRange) quill.setSelection(fxRange.index, fxRange.length, 'silent'); setFmt('fxcolor', false); setFmt('fxaccent', false); fxWrap.querySelectorAll('.rt-fx>span').forEach(sample => { sample.style.removeProperty('--fx-color'); sample.style.removeProperty('--fx-accent'); }); };
    const fxColors = el('div', 'rt-row'); fxColors.append(effectColor('fxcolor', '효과 색 · 보조색 자동 맞춤', '#ec4899'), colorReset);
    const fxHelp = el('p', 'rt-fxhelp', '글자를 선택해 링크와 FX를 함께 적용하면 꾸민 바로가기가 돼요. 플레이어·창의 버튼은 장식이며 음악은 재생되지 않아요.');
    const fxWrap = el('div', 'rt-fxwrap'); fxWrap.append(fxColors, fxHelp, fxPanel, fxOff);
    fxDD = dropdown(button('<span class="rt-fxb">FX</span>', '글자 꾸미기 · 효과 색 · 움직이는 FX', () => {}, f => f.fx), fxWrap, () => {
      fxRange = quill.getSelection(true); const f = quill.getFormat(fxRange);
      fxWrap.querySelectorAll('.rt-fx>span').forEach(sample => {
        for (const [format, property] of [['fxcolor','--fx-color'],['fxaccent','--fx-accent']]) {
          if (f[format]) sample.style.setProperty(property, f[format]); else sample.style.removeProperty(property);
        }
      });
    });
    group(fxDD.wrap);

    // ---- insert: link / image / code / emoji
    const linkPanel = el('div', 'rt-linkbox'), linkIn = el('input', 'rt-in'); linkIn.type = 'text'; linkIn.placeholder = 'https://…';
    const apply = el('button', 'rt-go', '적용'), unlink = el('button', 'rt-link', '링크 해제'); apply.type = unlink.type = 'button';
    linkPanel.append(linkIn, apply, unlink);
    const linkBtn = button(icon('link'), '링크', () => {}, f => f.link);
    let range = null;
    const linkDD = dropdown(linkBtn, linkPanel, () => {
      range = quill.getSelection(true); const f = quill.getFormat(range); linkIn.value = f.link || ''; setTimeout(() => linkIn.focus(), 0);
    });
    const doLink = () => {
      let u = linkIn.value.trim(); if (!u) return;
      if (!/^(https?:\/\/|mailto:)/i.test(u)) u = 'https://' + u;
      if (range && range.length) quill.formatText(range.index, range.length, 'link', u, 'user');
      else if (range) { quill.insertText(range.index, u, { link: u }, 'user'); }
      linkDD.close();
    };
    apply.onclick = doLink; linkIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); doLink(); } };
    unlink.onclick = () => { if (range) quill.formatText(range.index, Math.max(range.length, 1), 'link', false, 'user'); linkDD.close(); };

    const imgBtn = button(icon('image'), '이미지 올리기', async () => {
      if (!o.pickImage) return;
      const r = quill.getSelection(true), url = await o.pickImage();
      if (url) { quill.insertEmbed(r.index, 'image', url, 'user'); quill.setSelection(r.index + 1, 0, 'silent'); }
    });
    const codeBtn = button(icon('code'), '코드 블록', () => setFmt('code-block', !(fmtNow() || {})['code-block']), f => f['code-block']);

    const emoPanel = el('div', 'rt-emo'); let emoDD;
    for (const e of EMOJI) {
      const b = el('button', '', e); b.type = 'button';
      b.onclick = () => { const r = quill.getSelection(true); quill.insertText(r.index, e, 'user'); quill.setSelection(r.index + e.length, 0, 'silent'); };
      emoPanel.append(b);
    }
    emoDD = dropdown(button(icon('emoji'), '이모지', () => {}), emoPanel);
    group(linkDD.wrap, imgBtn, codeBtn, emoDD.wrap);
    group(button(icon('eraser'), '서식 지우기', () => {
      const r = quill.getSelection(true); if (r.length) quill.removeFormat(r.index, r.length, 'user'); else block.concat(['bold', 'italic', 'underline', 'strike']).forEach(k => quill.format(k, false, 'user')); sync();
    }));

    function sync() {
      const f = fmtNow(); if (!f && quill.hasFocus()) return;
      if (f) syncers.forEach(fn => fn(f));
    }
    quill.on('editor-change', sync);
    sync();

    return { quill, el: bar, getHTML: () => quill.root.innerHTML, isEmpty: () => quill.getText().trim() === '' && !quill.root.querySelector('img,hr') };
  }

  window.NHRich = { create };
})();
