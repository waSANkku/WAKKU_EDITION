'use strict';
// 발췌 카드(B안): 선택한 글을 이북앱 발췌 카드처럼 "배경 이미지 + 글자"로 그려 PNG로 만들어요. 전부 브라우저 안에서만 해요.
//  · 배경 이미지는 서버로 올리지 않아요. 고른 이미지는 이 브라우저(IndexedDB)에만 남아요.
//  · 글꼴(고딕·나눔고딕·나눔명조·마루부리)은 고를 때 CDN에서 한 번 받아 와요. 글자 크기 3단계, 글자색 흰/검, 비율 1:1·3:4, 글 제목 넣기(체크).
// 카드 글은 로그에서 처음 드래그한 범위 그대로예요(입력창에서 고칠 수는 있어요). board.js의 h, toast를 써요. NHExcerptCard.panel({ text, title, onSave }) → { el, render }
const NHExcerptCard = (() => {
  const GF = 'https://fonts.googleapis.com/css2?family=Nanum+Gothic:wght@400;700&family=Nanum+Myeongjo:wght@400;700&display=swap';
  const MARU = 'https://hangeul.pstatic.net/hangeul_static/webfont/MaruBuri/MaruBuri-Regular.woff2';
  const once = (key, fn) => (once[key] = once[key] || fn());
  const gfonts = () => once('gf', () => new Promise(ok => { const l = h('link', { rel: 'stylesheet', href: GF }); l.onload = l.onerror = ok; document.head.append(l); }));
  const maru = () => once('maru', () => new FontFace('MaruBuri', `url(${MARU})`).load().then(f => document.fonts.add(f)).catch(() => {}));
  // ponytail: 산돌고딕네오는 유료 폰트라 못 넣어요 → 같은 고딕 자리에 프리텐다드(이 사이트 기본 글꼴)를 써요.
  const FONTS = [
    { id: 'gothic', label: '고딕 (프리텐다드)', css: '"Pretendard Variable",Pretendard,sans-serif', family: 'Pretendard Variable', pre: () => Promise.resolve() },
    { id: 'nanumgothic', label: '나눔고딕', css: '"Nanum Gothic",sans-serif', family: 'Nanum Gothic', pre: gfonts },
    { id: 'nanummj', label: '나눔명조', css: '"Nanum Myeongjo",serif', family: 'Nanum Myeongjo', pre: gfonts },
    { id: 'maru', label: '마루부리', css: '"MaruBuri",serif', family: 'MaruBuri', pre: maru }];
  const GRADS = [['#1e3c72', '#2a5298'], ['#614385', '#516395'], ['#134e5e', '#71b280'], ['#f2709c', '#ff9472'], ['#232526', '#414345']];   // 기본 배경 5종: 밤하늘 · 보랏빛 · 숲 · 노을 · 차콜
  const LINE_H = 1.55, PARA_GAP = .3;              // 줄 높이(글자 크기 배수) · 줄바꿈(문단) 사이 추가 간격
  const SIZES = { sm: 38, md: 46, lg: 56 };          // 1080px 폭 기준 글자 크기 (길면 알아서 줄여요)
  const ready = async (font, text) => {              // 글꼴과 쓸 글자의 조각을 받을 때까지(최대 6초) 기다려요. 못 받으면 기본 글꼴로 그려져요
    await Promise.race([font.pre().then(() => document.fonts.load(`400 40px "${font.family}"`, text)), new Promise(ok => setTimeout(ok, 6000))]).catch(() => {});
  };

  // ---- 배경 이미지 보관(IndexedDB, 이 브라우저에만)
  const idb = (mode, fn) => new Promise((ok, no) => {
    const r = indexedDB.open('nhExcerpt', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => no(r.error);
    r.onsuccess = () => { const q = fn(r.result.transaction('kv', mode).objectStore('kv')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); };
  });
  const saveBg = b => idb('readwrite', s => b ? s.put(b, 'bg') : s.delete('bg')).catch(() => {});
  const loadBg = () => idb('readonly', s => s.get('bg')).catch(() => null);
  const PREF = 'nhExCard';
  const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(PREF)) || {}; } catch (e) { return {}; } };
  const savePrefs = st => { try { localStorage.setItem(PREF, JSON.stringify({ font: st.font, size: st.size, color: st.color, ratio: st.ratio, showTitle: st.showTitle, hideNames: st.hideNames, preset: st.preset, useImage: st.useImage })); } catch (e) { /* 저장소를 못 써도 괜찮아요 */ } };

  // ---- 그리기
  function wrap(g, text, maxW) {                    // 문단은 줄바꿈 기준, 줄은 띄어쓰기 기준(한 단어가 한 줄보다 길면 글자 단위)
    const lines = [];
    text.replace(/\r/g, '').split('\n').forEach(raw => {
      const para = raw.trim();
      if (!para) return;
      let line = '', first = true;
      const flush = () => { lines.push({ t: line, gap: first && lines.length > 0 }); first = false; line = ''; };
      for (const word of para.split(/\s+/)) {
        const cand = line ? line + ' ' + word : word;
        if (g.measureText(cand).width <= maxW) { line = cand; continue; }
        if (line) flush();
        for (const ch of word) { if (line && g.measureText(line + ch).width > maxW) flush(); line += ch; }
      }
      if (line) flush();
    });
    return lines;
  }
  const ellipsize = (g, t, maxW) => { while (t && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; };

  function draw(cv, st) {                           // → 글이 넘쳐서 잘렸으면 true
    const W = 1080, H = st.ratio === '3:4' ? 1440 : 1080, P = 96, white = st.color === 'white', g = cv.getContext('2d');
    cv.width = W; cv.height = H;
    if (st.useImage && st.bg) {                     // 올린 이미지: 꽉 채우기(cover) + 글자가 읽히게 어둡게/밝게 덮기
      const k = Math.max(W / st.bg.width, H / st.bg.height), w = st.bg.width * k, hh = st.bg.height * k;
      g.drawImage(st.bg, (W - w) / 2, (H - hh) / 2, w, hh);
      g.fillStyle = white ? 'rgba(0,0,0,.5)' : 'rgba(255,255,255,.62)'; g.fillRect(0, 0, W, H);
    } else {                                        // 기본: 그라데이션(글자색에 맞춰 살짝 어둡게/밝게)
      const [c1, c2] = GRADS[st.preset] || GRADS[0], gr = g.createLinearGradient(0, 0, W, H);
      gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.fillStyle = white ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.6)'; g.fillRect(0, 0, W, H);
    }
    const font = FONTS.find(f => f.id === st.font) || FONTS[0], title = st.showTitle && st.title ? st.title : '';
    const maxW = W - P * 2, availH = H - P * 2 - (title ? 110 : 0);
    let size = SIZES[st.size] || SIZES.md, lines, lh;
    for (;; size -= 2) {                            // 안 들어가면 글자를 조금씩 줄여요(최소 24px)
      g.font = `400 ${size}px ${font.css}`; lh = size * LINE_H; lines = wrap(g, st.text, maxW);
      if (lines.reduce((s, l) => s + lh + (l.gap ? size * PARA_GAP : 0), 0) <= availH || size <= 24) break;
    }
    const shown = []; let used = 0, cut = false;
    for (const l of lines) {
      const add = lh + (l.gap ? size * PARA_GAP : 0);
      if (used + add > availH) { cut = true; break; }
      shown.push(l); used += add;
    }
    if (cut && shown.length) shown[shown.length - 1] = { ...shown[shown.length - 1], t: ellipsize(g, shown[shown.length - 1].t, maxW) };
    g.fillStyle = white ? '#ffffff' : '#111111'; g.textBaseline = 'top';
    let y = P + (availH - used) / 2;
    for (const l of shown) { if (l.gap) y += size * PARA_GAP; g.fillText(l.t, P, y + (lh - size) / 2); y += lh; }
    if (title) {                                    // 글 제목: 아래쪽에 짧은 줄 + 제목(줄과 겹쳐 보이지 않게 제목 앞 대시는 뺐어요)
      g.globalAlpha = .8; g.fillRect(P, H - P - 62, 56, 3);
      g.font = `400 30px ${font.css}`;
      g.fillText(g.measureText(title).width > maxW ? ellipsize(g, title, maxW) : title, P, H - P - 36);
      g.globalAlpha = 1;
    }
    return cut;
  }

  // ---- 화면
  function panel({ text, textNoName, title, onSave }) {
    const tidy = t => String(t || '').replace(/\u00a0/g, ' ').trim(), orig = tidy(text), noName = tidy(textNoName) || orig;
    const st = { text: orig, hideNames: false, title: title || '', showTitle: !!title, font: 'gothic', size: 'md', color: 'white', ratio: '1:1', bg: null, preset: 0, useImage: false, ...loadPrefs() };
    if (!title) st.showTitle = false;
    if (st.hideNames && noName !== orig) st.text = noName; else st.hideNames = false;
    const cv = h('canvas', { class: 'nh-ex-cv' }), note = h('p', { class: 'nh-ex-hint' }), btns = {};
    let n = 0;
    const render = async () => {
      const mine = ++n;
      await ready(FONTS.find(f => f.id === st.font) || FONTS[0], st.text + st.title);
      if (mine !== n) return;                       // 그 사이 설정이 또 바뀌었으면 건너뛰어요
      note.textContent = draw(cv, st) ? '글이 길어서 끝이 잘렸어요. 글을 줄이거나 비율을 3:4로 바꿔 보세요.' : '';
    };
    const change = (k, v) => { st[k] = v; savePrefs(st); Object.entries(btns[k] || {}).forEach(([val, b]) => { b.classList.toggle('solid', val === v); b.setAttribute('aria-pressed', String(val === v)); }); render(); };
    const seg = (k, opts, label) => h('div', { class: 'nh-ex-row' }, h('span', { class: 'nh-ex-lab' }, label),
      ...opts.map(([val, text, style, aria, glyph]) => (btns[k] = btns[k] || {})[val] = h('button', { type: 'button', class: 'tp-btn nh-ex-segb' + (st[k] === val ? ' solid' : ''), style, 'aria-label': aria, 'aria-pressed': String(st[k] === val), onclick: () => change(k, val) },
        glyph ? h('span', { style: glyph }, text) : text)));   // glyph = 안쪽 글자 크기만 따로(버튼 크기는 모두 같게)
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
    file.addEventListener('change', async () => {
      const f = file.files[0]; file.value = ''; if (!f) return;
      try { st.bg = await createImageBitmap(f); st.useImage = true; setThumb(f); saveBg(f); savePrefs(st); sync(); render(); } catch (e) { toast('이 이미지는 열 수 없어요. JPG·PNG로 다시 골라 주세요.', true); }
    });
    const sw = GRADS.map(([a, b], i) => h('button', { type: 'button', class: 'nh-ex-sw', style: `background:linear-gradient(135deg,${a},${b})`, 'aria-label': `배경 ${i + 1}`,
      onclick: () => { st.preset = i; st.useImage = false; savePrefs(st); sync(); render(); } }));
    // 올린 이미지 동그라미(있을 때만) + "+" 동그라미(올리기). 이미지는 서버로 안 가고 이 브라우저에만 남아요
    let bgUrl = '';
    const thumb = h('button', { type: 'button', class: 'nh-ex-sw', 'aria-label': '올린 배경 이미지 사용', onclick: () => { if (st.bg) { st.useImage = true; savePrefs(st); sync(); render(); } } });
    const thumbDel = h('button', { type: 'button', class: 'nh-ex-swdel', 'aria-label': '올린 배경 이미지 지우기', onclick: () => { st.bg = null; st.useImage = false; setThumb(null); saveBg(null); savePrefs(st); sync(); render(); } }, '✕');
    const thumbWrap = h('span', { class: 'nh-ex-swwrap' }, thumb, thumbDel);
    thumbWrap.style.display = 'none';
    const plus = h('button', { type: 'button', class: 'nh-ex-sw nh-ex-swplus', 'aria-label': '배경 이미지 올리기', onclick: () => file.click() }, '+');
    const setThumb = blob => { if (bgUrl) URL.revokeObjectURL(bgUrl); bgUrl = blob ? URL.createObjectURL(blob) : ''; thumb.style.backgroundImage = bgUrl ? `url(${bgUrl})` : ''; thumbWrap.style.display = bgUrl ? '' : 'none'; };
    const sync = () => {
      sw.forEach((b, i) => { const on = !st.useImage && st.preset === i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      const on = st.useImage && !!st.bg; thumb.classList.toggle('on', on); thumb.setAttribute('aria-pressed', String(on));
    };
    const sel = h('select', { class: 'nh-ex-sel2', 'aria-label': '글꼴', onchange: () => change('font', sel.value) }, ...FONTS.map(f => h('option', { value: f.id }, f.label)));
    sel.value = st.font;
    const ta = h('textarea', { class: 'nh-ex-ta', rows: 5, 'aria-label': '발췌할 글', oninput: () => { st.text = ta.value; render(); } });
    ta.value = st.text;
    const titleChk = h('input', { type: 'checkbox', onchange: () => change('showTitle', titleChk.checked) });
    titleChk.checked = st.showTitle; titleChk.disabled = !title;
    // 서술자(말한 사람) 이름 지우기: 롤20 span.by · 코코포리아 span.nm 를 뺀 글로 바꿔요(입력창에서 고친 내용은 다시 원래 글로 돌아가요)
    const nameChk = h('input', { type: 'checkbox', onchange: () => { st.hideNames = nameChk.checked; savePrefs(st); st.text = st.hideNames ? noName : orig; ta.value = st.text; render(); } });
    nameChk.checked = st.hideNames; nameChk.disabled = noName === orig;
    const el = h('div', { class: 'nh-ex-cardpanel' }, note, h('div', { class: 'nh-ex-cvwrap' }, cv),
      h('div', { class: 'nh-ex-ctl' },

        h('div', { class: 'nh-ex-row' }, h('span', { class: 'nh-ex-lab' }, '배경'), ...sw, thumbWrap, plus, file),
        h('div', { class: 'nh-ex-row' }, h('span', { class: 'nh-ex-lab' }, '글꼴'), sel),
        seg('size', [['sm', '가', '', '작은 글씨', 'font-size:13px'], ['md', '가', '', '중간 글씨', 'font-size:18px'], ['lg', '가', '', '큰 글씨', 'font-size:24px']], '크기'),
        seg('color', [['white', '가', 'color:#fff;background:#10162e;font-weight:700', '흰색 글자'], ['black', '가', 'color:#111;background:#f4f0e8;font-weight:700', '검은색 글자']], '글자색'),
        seg('ratio', [['1:1', '▢ 1:1', '', '정사각형 1대1'], ['3:4', '▯ 3:4', '', '세로형 3대4']], '비율'),
        h('label', { class: 'nh-ex-row nh-ex-chk' }, titleChk, h('span', null, title ? '글 제목 넣기' : '글 제목 넣기 (제목 없음)')),
        h('label', { class: 'nh-ex-row nh-ex-chk' }, nameChk, h('span', null, noName === orig ? '서술자 이름 지우기 (지울 이름 없음)' : '서술자 이름 지우기')),
        ta,
        h('div', { class: 'nh-ex-bar' }, h('button', { type: 'button', class: 'tp-btn solid nh-ex-save', onclick: () => cv.toBlob(b => b ? onSave(b) : toast('이미지를 만들지 못했어요.', true), 'image/png') }, '이미지 저장'))));
    sync();
    loadBg().then(async b => { if (!b) return; const bm = await createImageBitmap(b); setThumb(b); st.bg = bm; sync(); render(); }).catch(() => {});
    return { el, render };
  }
  return { panel };
})();
