'use strict';
// 발췌: 세션 로그(샌드박스 iframe)에서 글을 드래그하면 "발췌" 버튼이 뜨고, 누르면 선택한 부분이 든 블록(div·p 등)을 통째로 PNG로 저장해요.
//  · 샌드박스 iframe 안(opaque origin)에서는 이미지가 캔버스를 오염시키고 다운로드도 막혀요 → iframe은 "블록 HTML + 스타일"만 postMessage로 보내고,
//    그림은 스크립트를 끈(allow-same-origin만) 화면 밖 iframe에서 부모가 찍어요.
//  · 블록 고르기: 선택 영역 → 가장 가까운 공통 블록 조상 → 선택과 겹치는 자식 블록들(한 블록 안이면 그 블록). 조상 껍데기는 클래스만 살려서 CSS 선택자가 그대로 먹게 해요.
// board.js의 h, toast, loadScript를 써요. NHExcerpt.inject(token) → iframe srcdoc 끝에 붙일 <script>, NHExcerpt.capture(data, name) → 미리보기 창.
const NHExcerpt = (() => {
  // ---- iframe 안에서 도는 코드 (toString으로 문자열화해서 넣어요: 이 함수 밖의 변수는 못 써요)
  // 버튼은 iframe 안이 아니라 부모 화면에 띄워요(아주 긴 iframe 안의 fixed 요소가 안드로이드에서 스크롤을 튀게 했어요). 여기서는 선택 위치만 알려줘요.
  function inFrame(token) {
    var BLOCK = /^(DIV|P|LI|TR|TD|SECTION|ARTICLE|BLOCKQUOTE|H[1-6]|PRE|UL|OL|TABLE|BODY)$/;
    var range = null, raf = 0, clearT = 0, selText = '', muting = false;
    function clearNow() {
      clearTimeout(clearT); clearT = 0;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (range) { range = null; parent.postMessage({ nhExcerptSel: token, rect: null }, '*'); }
    }
    function report() {
      raf = 0;
      var s = getSelection();
      if (s && s.rangeCount && !s.isCollapsed && String(s).trim()) {
        clearTimeout(clearT); clearT = 0;
        selText = String(s);                      // 카드(B안)용 순수 텍스트
        range = s.getRangeAt(0).cloneRange();     // 복제: 부모 버튼을 눌러 선택이 풀려도 범위는 남게
        var rs = range.getClientRects(), last = rs[rs.length - 1] || range.getBoundingClientRect();
        parent.postMessage({ nhExcerptSel: token, rect: { right: last.right, bottom: last.bottom } }, '*');
      } else if (range && !clearT) {              // 선택이 풀려도 잠깐은 유지: 버튼을 누르는 순간 선택이 풀리는 기기가 있어요
        clearT = setTimeout(clearNow, 350);
      }
    }
    function checkCollapsed() {
      var s = getSelection();
      if (!s || !s.rangeCount || s.isCollapsed || !String(s).trim()) clearNow();
    }
    document.addEventListener('selectionchange', function () { if (!muting && !raf) raf = requestAnimationFrame(report); });
    document.addEventListener('pointerup', function () { setTimeout(checkCollapsed, 0); });
    document.addEventListener('click', checkCollapsed);
    addEventListener('message', function (e) { if (e.source === parent && e.data && e.data.nhExcerptGo === token) go(); });
    // 서술자 이름 요소(롤20 span.by · 코코포리아 span.nm)를 잠깐 숨기고 선택 글을 다시 읽어요(보이는 대로 읽는 Selection이라 숨긴 건 빠져요). 선택은 복제본으로 만들어서 원래 범위는 안 건드려요
    function textWithoutNames(r) {
      var st = document.createElement('style'), s = getSelection(), t = '';
      muting = true;
      try {
        st.textContent = 'span.by,span.nm{display:none!important}';
        document.head.appendChild(st);
        s.removeAllRanges(); s.addRange(r.cloneRange()); t = String(s);
        st.remove(); s.removeAllRanges(); s.addRange(r.cloneRange());
      } finally {
        setTimeout(function () { muting = false; }, 0);
      }
      return t.replace(/^[ \t]+/gm, '').replace(/\n{3,}/g, '\n\n').trim();
    }
    function go() {
      var r = range; if (!r) return;
      var a = r.commonAncestorContainer; if (a.nodeType === 3) a = a.parentNode;
      while (a !== document.body && !BLOCK.test(a.tagName)) a = a.parentNode;
      for (;;) {                                   // 선택이 한 블록 안에 몰려 있으면 그 블록까지 내려가요
        var one = [].filter.call(a.children, function (c) { return r.intersectsNode(c); });
        if (one.length === 1 && BLOCK.test(one[0].tagName)) a = one[0]; else break;
      }
      var kids = [].filter.call(a.children, function (c) { return r.intersectsNode(c); });
      var spans = kids.some(function (c) { return BLOCK.test(c.tagName); });
      var blocks = spans || a === document.body ? kids : [a];
      if (!blocks.length) return;
      var chain = [], p = spans || a === document.body ? a : a.parentNode;
      for (; p && p !== document.documentElement; p = p.parentNode) chain.unshift({ tag: p.tagName.toLowerCase(), cls: p.getAttribute('class') || '', id: p.id || '', style: p.getAttribute('style') || '' });
      var styles = [].map.call(document.querySelectorAll('style,link[rel~=stylesheet]'), function (n) { return n.tagName === 'LINK' ? '<link rel="stylesheet" href="' + n.href + '">' : n.outerHTML; }).join('');
      parent.postMessage({ nhExcerpt: token, styles: styles, chain: chain, text: selText, textNoName: textWithoutNames(r), html: blocks.map(function (b) { return b.outerHTML; }).join(''), width: document.documentElement.clientWidth }, '*');
    }
  }
  const inject = token => '<script>(' + inFrame.toString() + ')(' + JSON.stringify(token) + ')<\/script>';

  // 셸(바깥 페이지)의 모바일 하단 미니 플레이어(.mp-mini.show) 높이: 이 위로는 버튼이 가려지니 팝업·떠 있는 버튼이 비켜 줘요
  const miniH = () => { try { const m = parent.document.querySelector('.mp-mini.show'); return m ? m.offsetHeight : 0; } catch (e) { return 0; } };

  // 부모 화면의 떠 있는 "발췌" 버튼: iframe이 알려준 선택 끝 위치(iframe 좌표) 아래에 붙여요. go = 눌렀을 때 iframe에 "블록 보내줘" 요청
  function floater(frame, go) {
    let rect = null;
    const b = h('button', { type: 'button', class: 'nh-ex-fab', onpointerdown: e => e.preventDefault(), onclick: () => { rect = null; place(); go(); } }, '✂ 발췌');
    b.style.display = 'none'; document.body.append(b);
    const place = () => {
      if (!rect) { b.style.display = 'none'; return; }
      const fr = frame.getBoundingClientRect();
      b.style.display = 'block';
      b.style.top = Math.max(8, Math.min(fr.top + frame.clientTop + rect.bottom + 12, innerHeight - miniH() - b.offsetHeight - 8)) + 'px';   // 선택 끝 아래: 폰의 복사 메뉴는 선택 위쪽에 떠요
      b.style.left = Math.max(8, Math.min(fr.left + frame.clientLeft + rect.right - 40, innerWidth - b.offsetWidth - 8)) + 'px';
    };
    const onOutside = e => { if (rect && e.target !== b && !b.contains(e.target)) { rect = null; place(); } };
    addEventListener('scroll', place, true); addEventListener('resize', place);
    document.addEventListener('pointerdown', onOutside, true);
    return { show: r => { rect = r; place(); }, destroy: () => { removeEventListener('scroll', place, true); removeEventListener('resize', place); document.removeEventListener('pointerdown', onOutside, true); b.remove(); } };
  }

  // ---- 부모: 미리보기 창 안에 블록을 다시 지어 보여주고(스크립트 끈 allow-same-origin iframe), 글자를 드래그해 블러/가리기 → 그 화면 그대로 PNG
  const MAX_PIXELS = 16e6;                          // ponytail: iOS Safari 캔버스 한계(~16.7M px). 더 길면 배율을 낮추고, 0.5배로도 안 되면 포기
  const settle = (doc, ms) => Promise.race([
    Promise.all([doc.fonts ? doc.fonts.ready : null, ...[...doc.images].map(i => i.decode ? i.decode().catch(() => {}) : null)]),
    new Promise(ok => setTimeout(ok, ms))]);
  const PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';   // 못 불러온 그림 하나 때문에 통째로 실패하지 않게

  // 선택 범위 안의 글자만 <span class=nh-mask>로 감싸요(여러 태그에 걸쳐도 글자 노드 단위로). kind: blur=번짐, fill=가림
  function mask(doc, range, kind) {
    const root = range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentNode : range.commonAncestorContainer;
    const tw = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT), parts = [];
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (!range.intersectsNode(n)) continue;
      const s = n === range.startContainer ? range.startOffset : 0, e = n === range.endContainer ? range.endOffset : n.data.length;
      if (e > s && n.data.slice(s, e).trim()) parts.push([n, s, e]);
    }
    return parts.map(([n, s, e]) => {
      const col = doc.defaultView.getComputedStyle(n.parentNode).color, sub = doc.createRange(), span = doc.createElement('span');
      span.className = 'nh-mask';
      span.style.cssText = kind === 'blur' ? `color:transparent;text-shadow:0 0 .45em ${col}` : `color:transparent;background:${col}`;   // text-shadow 블러: iOS 포함 어디서나 돼요
      sub.setStart(n, s); sub.setEnd(n, e); sub.surroundContents(span);
      return span;
    });
  }
  const unmask = spans => spans.forEach(sp => { const p = sp.parentNode; if (!p) return; while (sp.firstChild) p.insertBefore(sp.firstChild, sp); sp.remove(); p.normalize(); });

  const bgOf = (doc, target) => {
    const clear = c => !c || c === 'transparent' || c === 'rgba(0, 0, 0, 0)';
    return [target, doc.body, doc.documentElement].map(n => getComputedStyle(n).backgroundColor).find(c => !clear(c)) || '#ffffff';
  };

  async function toPng(doc, target, square) {
    const w = Math.ceil(target.getBoundingClientRect().width), hgt = Math.ceil(target.getBoundingClientRect().height);
    const side = square ? Math.max(w, hgt) : 0, pr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (square ? side * side : w * hgt)));
    if (pr < 0.5) throw new Error('발췌 구간이 너무 길어요. 조금 줄여서 다시 선택해 주세요.');
    const bg = bgOf(doc, target);
    const blob = await window.htmlToImage.toBlob(target, { width: w, height: hgt, pixelRatio: pr, backgroundColor: bg, cacheBust: false, imagePlaceholder: PLACEHOLDER });
    if (!blob) throw new Error('이미지를 만들지 못했어요.');
    return square ? centerOnSquare(blob, bg) : blob;
  }
  // 정사각형: 긴 쪽에 맞춘 정사각 캔버스 가운데에 놓고 남는 곳은 배경색으로 채워요
  async function centerOnSquare(blob, bg) {
    const bmp = await createImageBitmap(blob), side = Math.max(bmp.width, bmp.height), cv = document.createElement('canvas');
    cv.width = cv.height = side;
    const g = cv.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, side, side);
    g.drawImage(bmp, Math.round((side - bmp.width) / 2), Math.round((side - bmp.height) / 2)); bmp.close();
    return new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('이미지를 만들지 못했어요.')), 'image/png'));
  }

  async function build(d, fit) {                    // 미리보기 iframe을 지어 {f, doc, target} 반환
    const f = h('iframe', { sandbox: 'allow-same-origin', title: '발췌 미리보기' });
    f.style.cssText = `position:absolute;left:0;top:0;width:${d.width}px;height:10px;border:0;background:transparent;transform-origin:0 0`;
    f.srcdoc = '<!doctype html><meta charset="utf-8">' + d.styles + '<style>body{margin:0;display:flow-root}</style>';
    fit.append(f);
    await new Promise((ok, no) => { f.onload = ok; f.onerror = no; });
    const doc = f.contentDocument;
    let host = doc.body;
    for (const c of d.chain) {                      // 껍데기 조상: 태그·class·id·style만 복원(스크립트·이벤트 속성은 버려요)
      if (c.tag === 'body') { if (c.cls) doc.body.className = c.cls; if (c.style) doc.body.style.cssText = c.style; continue; }
      const n = doc.createElement(/^[a-z][a-z0-9]*$/.test(c.tag) ? c.tag : 'div');
      if (c.cls) n.className = c.cls; if (c.id) n.id = c.id; if (c.style) n.style.cssText = c.style;
      host.append(n); host = n;
    }
    host.insertAdjacentHTML('beforeend', d.html);
    doc.querySelectorAll('script').forEach(s => s.remove());
    await settle(doc, 4000);
    // 찍을 대상: 가장 바깥 껍데기(없으면 body) — 페이지 좌우 여백은 빼고 그 껍데기 크기만큼
    const shell = doc.body.firstElementChild, target = d.chain.some(c => c.tag !== 'body') && shell ? shell : doc.body;
    if (target !== doc.body) { const w = Math.ceil(target.getBoundingClientRect().width); target.style.margin = '0'; target.style.width = w + 'px'; }
    return { f, doc, target };
  }

  // 아이콘(정적 SVG 문자열, 24x24 선 스타일). 도구 버튼은 아이콘만 두고 설명은 title/aria-label로
  const ICONS = {
    blur: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    fill: '<rect x="3" y="9" width="18" height="6" fill="currentColor"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    square: '<rect x="5" y="5" width="14" height="14"/>',
    width: '<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>',
    save: '<path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    crop: '<path d="M7 3v14h14M3 7h14v14"/>',
    card: '<rect x="5" y="3" width="14" height="18"/><path d="M8 8h8M8 12h8M8 16h5"/>'
  };
  const ico = name => { const s = h('span', { class: 'nh-ex-ico', 'aria-hidden': 'true' }); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square">${ICONS[name]}</svg>`; return s; };
  // 원본 캡처의 가로폭: 기기 화면 폭이 아니라 고정 폭으로 다시 그려요(폰 폭에 묶이면 줄바꿈이 어색하게 잘려 중간에 빈칸이 생겨요). 좁게·보통·넓게
  const WIDTHS = [480, 720, 960];

  function openEditor(d, name, title) {
    const ops = [], fit = h('div', { class: 'nh-ex-fit' }), msg = h('p', { class: 'nh-ex-hint' }, '불러오는 중…');
    let ctx = null, saved = null, square = true, wi = 1;
    const close = () => { clearInterval(mt); removeEventListener('resize', inset); box.remove(); removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    const keep = e => e.preventDefault();             // 버튼을 눌러도 iframe 안 선택이 풀리지 않게
    const act = kind => () => {
      if (!ctx || !saved) { toast('먼저 가릴 글자를 드래그로 선택해 주세요.', true); return; }
      const spans = mask(ctx.doc, saved, kind);
      if (spans.length) { ops.push(spans); ctx.doc.getSelection().removeAllRanges(); saved = null; } else toast('선택한 곳에 글자가 없어요.', true);
    };
    // 미리보기 배치: 정사각형이면 긴 쪽 기준 정사각 판 가운데에 놓고(남는 곳은 배경색), 폭이 좁으면 통째로 줄여서 보여줘요(선택은 그대로 돼요)
    const layout = () => {
      if (!ctx || !box.querySelector('.nh-ex-img').clientWidth) return;   // 탭에 가려져 있으면 나중에(탭을 바꿀 때) 배치
      const sw = square ? Math.max(ctx.tw, ctx.th) : ctx.tw, sh = square ? sw : ctx.th, k = Math.min(1, box.querySelector('.nh-ex-img').clientWidth / sw);
      Object.assign(fit.style, { width: Math.round(sw * k) + 'px', height: Math.round(sh * k) + 'px', background: square ? ctx.bg : '', margin: '0 auto' });
      Object.assign(ctx.f.style, { left: Math.round((sw - ctx.tw) / 2 * k) + 'px', top: Math.round((sh - ctx.th) / 2 * k) + 'px', transform: `scale(${k})` });
    };
    const undo = () => { const o = ops.pop(); if (o) unmask(o); };
    const deliver = async out => {
      const file = new File([out], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer:coarse)').matches) {   // 폰: 공유 시트의 "이미지 저장"
        try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      const url = URL.createObjectURL(out), a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
    const save = async () => {
      if (!ctx) return;
      ctx.doc.getSelection().removeAllRanges();
      try { await deliver(await toPng(ctx.doc, ctx.target, square)); } catch (e) { toast(e.message || '이미지를 만들지 못했어요.', true); }
    };
    // 미리보기 iframe을 (다시) 지어요. 폭을 바꾸면 줄바꿈이 달라지므로 처음부터 다시(블러·가리기는 초기화)
    const load = async () => {
      if (ctx) ctx.f.remove();
      ctx = null; ops.length = 0; saved = null;
      msg.textContent = '불러오는 중…';
      const c = await build({ ...d, width: WIDTHS[wi] }, fit), r = c.target.getBoundingClientRect();
      c.tw = Math.ceil(r.width); c.th = Math.ceil(r.height); c.bg = bgOf(c.doc, c.target);
      c.f.style.width = c.tw + 'px'; c.f.style.height = c.th + 'px';
      c.doc.addEventListener('selectionchange', () => { const s = c.doc.getSelection(); if (s.rangeCount && !s.isCollapsed) saved = s.getRangeAt(0).cloneRange(); });
      ctx = c; layout();
      msg.textContent = '가릴 글자를 드래그로 선택한 뒤 물방울(블러)이나 막대(가리기)를 누르세요.';
    };
    // 도구 버튼: 아이콘 + (필요한 곳만) 짧은 글자
    const ib = (icon, label, fn, cls, text) => h('button', { type: 'button', class: 'tp-btn nh-ex-ib' + (cls ? ' ' + cls : ''), title: label, 'aria-label': label, onpointerdown: keep, onclick: fn }, ico(icon), text ? h('span', null, text) : null);
    const sq = ib('square', '정사각형으로 저장', () => { square = !square; layout(); sq.classList.toggle('solid', square); sq.setAttribute('aria-pressed', String(square)); }, 'solid', '1:1');
    sq.setAttribute('aria-pressed', 'true');
    const wBtn = ib('width', '가로폭 바꾸기 (좁게·보통·넓게)', async () => { wi = (wi + 1) % WIDTHS.length; wBtn.lastChild.textContent = WIDTHS[wi]; try { await load(); } catch (e) { toast(e.message || '다시 불러오지 못했어요.', true); } }, '', WIDTHS[wi]);
    const aPanel = h('div', { class: 'nh-ex-apanel' }, msg, h('div', { class: 'nh-ex-img' }, fit),
      h('div', { class: 'nh-ex-bar' }, ib('blur', '블러', act('blur')), ib('fill', '가리기', act('fill')), ib('undo', '되돌리기', undo), sq, wBtn, ib('save', '이미지 저장', save, 'solid nh-ex-save', '저장')));
    const card = NHExcerptCard.panel({ text: d.text, textNoName: d.textNoName, title, onSave: deliver });   // B안: 선택한 글을 배경 위 글자 카드로
    let tab = 'a';
    try { if (localStorage.getItem('nhExTab') === 'b') tab = 'b'; } catch (e) { /* 저장소를 못 써도 괜찮아요 */ }
    const tabs = [['a', 'crop', '원본 캡처', '원본'], ['b', 'card', '카드 만들기', '카드']].map(([id, icon, label, text]) => ib(icon, label, () => show(id), '', text));
    const show = id => {
      tab = id;
      try { localStorage.setItem('nhExTab', id); } catch (e) { /* 괜찮아요 */ }
      aPanel.style.display = id === 'a' ? '' : 'none'; card.el.style.display = id === 'b' ? '' : 'none';
      tabs.forEach((b, i) => { const on = ['a', 'b'][i] === id; b.classList.toggle('solid', on); b.setAttribute('aria-pressed', String(on)); });
      if (id === 'a') layout(); else card.render();
    };
    const box = h('div', { class: 'nh-ex', role: 'dialog', 'aria-label': '발췌' },
      h('div', { class: 'nh-ex-card' }, h('div', { class: 'nh-ex-bar nh-ex-tabs' }, ...tabs, ib('close', '닫기', close)), aPanel, card.el));
    show(tab);
    const inset = () => { box.style.paddingBottom = 16 + miniH() + 'px'; };   // 하단 미니 플레이어가 켜지고 꺼질 수 있어서 1초마다 맞춰요
    inset(); const mt = setInterval(inset, 1000); addEventListener('resize', inset);
    box.addEventListener('click', e => { if (e.target === box) close(); });
    addEventListener('keydown', esc);
    document.body.append(box);
    return (async () => {
      try { await loadScript('../assets/html-to-image.js'); await load(); } catch (e) { close(); throw e; }
    })();
  }

  let busy = false;
  async function capture(d, name) {
    if (busy) return;
    busy = true;
    try { await openEditor(d, (name || '발췌').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) + ' 발췌.png', name || ''); }
    catch (e) { toast(e.message || '발췌에 실패했어요.', true); }
    finally { busy = false; }
  }

  return { inject, capture, floater };
})();
