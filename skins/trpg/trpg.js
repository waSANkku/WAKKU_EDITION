'use strict';
// TRPG 세션 로그 스킨
//  · 목록: 월별 타임라인 아카이브(왼쪽 눈금 + 가로 도시에 카드) · 캠페인은 한 항목으로 묶고 회차 칩 제공
//  · 상세: 넷플릭스 상세 모달 같은 패널(히어로 + 시나리오 개요 + 정보 + 회차) 아래에 세션 로그 본문
// board/board.js의 전역 도우미(h, api, S, view, toast, btn, htmlFrame, cleanups, NHComments)를 사용해요.
// 모든 화면 텍스트는 textContent로만 넣어요(h() 도우미). 본문 HTML은 샌드박스 iframe에서만 실행돼요.
(() => {
  const LOCK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const EXT = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>';
  const PLAY = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z"/></svg>';
  const BACK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>';
  const icon = (svg, cls) => { const s = h('span', { class: cls || 'tp-ic' }); s.innerHTML = svg; return s; };   // static trusted markup
  const dot = d => (d || '').replace(/-/g, '.');
  const dateText = p => !p.date_start ? '' : p.date_end && p.date_end !== p.date_start ? `${dot(p.date_start)} – ${dot(p.date_end)}` : dot(p.date_start);
  const key = p => p.date_start || p.created_at.slice(0, 10);
  // 회차 순서: 직접 번호(ep_no)를 준 글이 번호 순으로 먼저, 번호 없는 글은 날짜 순으로 뒤에 와요.
  const asc = (a, b) => (a.ep_no && b.ep_no ? a.ep_no - b.ep_no || a.id - b.id : a.ep_no ? -1 : b.ep_no ? 1 : key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.id - b.id);
  const epLabel = (e, i) => e.ep_no || i + 1;
  const enc = encodeURIComponent;

  let cache = null;
  let savedView = 'grid';
  try { savedView = localStorage.getItem('nhTpView') === 'wide' ? 'wide' : 'grid'; } catch (e) { /* 저장소를 못 써도 기본값 */ }
  const state = { rule: '', q: '', view: savedView, page: 1 };
  async function load(force) {
    if (!cache || force) cache = (await api('trpg_posts')).data;
    return cache;
  }
  // 캠페인 설정(대표 썸네일·소개). 이름 → { thumb, synopsis }. 못 불러와도 목록은 떠요.
  let campMap = {};
  async function loadCamps() {
    try { campMap = Object.fromEntries((await api('trpg_campaigns')).data.map(c => [c.name, c])); } catch (e) { campMap = {}; }
    return campMap;
  }

  // 같은 캠페인은 한 항목으로 묶고, 단편은 각각 항목이 돼요.
  function groupsOf(posts) {
    const map = new Map(), out = [];
    for (const p of posts) {
      if (p.campaign) {
        let g = map.get(p.campaign);
        if (!g) { g = { campaign: p.campaign, items: [] }; map.set(p.campaign, g); out.push(g); }
        g.items.push(p);
      } else out.push({ campaign: '', items: [p] });
    }
    for (const g of out) {
      g.items.sort(asc);
      g.head = g.items[g.items.length - 1];
      const rev = [...g.items].reverse();      // 표지는 스포일러가 아닌 회차 그림을 먼저, 없으면 블러된 스포일러 그림
      const set = g.campaign && campMap[g.campaign];
      g.cover = set && set.thumb ? { thumb: set.thumb, thumb_pos: set.thumb_pos, rule: g.head.rule }      // 캠페인 설정의 대표 썸네일이 먼저
        : rev.find(x => x.thumb && !hidI(x)) || rev.find(x => x.thumb) || g.head;
    }
    return out.sort((a, b) => (key(b.head) < key(a.head) ? -1 : key(b.head) > key(a.head) ? 1 : b.head.id - a.head.id));
  }

  // 스포일러 글은 관리자·방문자 모두 썸네일·개요·시나리오 명을 블러로 보여줘요. 관리자는 서버가 원문을 보내므로 화면에서 ■로 바꿔요.
  // 제목(spoiler)·썸네일(spoiler_thumb)·개요(spoiler_syn)를 따로 가려요.
  const hidT = p => !!(p && p.spoiler), hidI = p => !!(p && p.spoiler_thumb), hidS = p => !!(p && p.spoiler_syn);
  const anyHid = p => hidT(p) || hidI(p) || hidS(p);
  const mask = s => String(s || '').replace(/\S/gu, '■');
  const txtT = (p, s) => (hidT(p) ? mask(s) : s), txtS = (p, s) => (hidS(p) ? mask(s) : s);

  // 썸네일에서 보일 위치 "가로%,세로%,확대%". 확대는 scale 속성이라 마우스 올림 효과(transform)와 겹쳐도 괜찮아요.
  function placeThumb(img, pos) {
    const m = /^(\d+),(\d+),(\d+)$/.exec(pos || '');
    const at = m ? `${m[1]}% ${m[2]}%` : '';
    img.style.objectPosition = at; img.style.transformOrigin = at; img.style.scale = m && +m[3] > 100 ? String(m[3] / 100) : '';
  }

  function thumb(p, cls, showLock = true) {
    const box = h('div', { class: 'tp-thumb ' + (hidI(p) ? 'sp-blur ' : '') + (cls || '') });
    const ph = () => { box.replaceChildren(h('div', { class: 'tp-ph' }, showLock && p.locked ? icon(LOCK, 'tp-ic big') : null, h('span', null, p.rule || 'TRPG'))); };
    if (p.thumb) {
      const img = h('img', { src: p.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', decoding: 'async' });
      placeThumb(img, p.thumb_pos);
      img.addEventListener('error', ph);
      box.append(img);
    } else ph();
    return box;
  }

  const badge = (text, cls) => h('span', { class: 'tp-badge ' + (cls || '') }, text);
  const names = arr => arr.map(n => h('span', { class: 'tp-name' }, n));

  // ------------------------------------------------------------ 목록: 큰 썸네일 카드 그리드
  // 썸네일 위에 뱃지·제목·GM/PC/날짜를 얹은 카드. 마우스를 올리면 개요가 나타나요. 캠페인은 겹친 카드 + EP 칩.
  function entry(g) {
    const camp = g.campaign, p = g.head;
    const href = camp ? `#/campaign/${enc(camp)}` : `#/post/${p.id}`;
    const title = camp ? camp : txtT(p, p.title);
    const syn = camp ? `최근 회차 · ${txtT(p, p.title)}` : txtS(p, p.synopsis);
    return h('article', { class: 'cd' + (camp ? ' camp' : '') + (p.locked ? ' locked' : '') },
      h('div', { class: 'cd-frame' }, thumb(g.cover, '', false), h('a', { class: 'cd-cover', href, 'aria-hidden': 'true', tabindex: '-1' }),
        h('div', { class: 'cd-top' }, h('div', { class: 'tp-badges' }, badge(p.rule, 'solid'), camp ? badge('CAMPAIGN') : null, anyHid(p) && !camp ? badge('SPOILER') : null)),
        h('div', { class: 'cd-info' },
          h('h4', null, !camp && p.has_password ? h('span', { class: 'tp-ic cd-title-lock', role: 'img', 'aria-label': '비밀번호 설정' }, icon(LOCK)) : null,
            h('a', { class: 'cd-link' + (!camp && hidT(p) ? ' sp-text' : ''), href }, title)),
          syn ? h('p', { class: 'cd-syn' + ((camp ? hidT(p) : hidS(p)) ? ' sp-text' : '') }, syn) : null,
          h('div', { class: 'cd-meta' },
            camp ? h('span', { class: 'cd-count' }, g.items.length + '회차') : null,
            p.gm ? h('span', null, h('i', null, 'GM'), p.gm) : null,
            p.pcs.length ? h('span', null, h('i', null, 'PC'), p.pcs.join(', ')) : null,
            dateText(p) ? h('span', null, h('i', null, 'DATE'), dateText(p)) : null),
          camp ? h('div', { class: 'cd-eps' }, g.items.map((e, i) => h('a', { class: 'cd-chip', href: `#/post/${e.id}`, title: txtT(e, e.title) }, 'EP.' + epLabel(e, i)))) : null)));
  }

  function timeline(groups) {
    return h('div', { class: 'cd-grid' + (state.view === 'wide' ? ' wide' : '') }, groups.map(entry));
  }

  // 룰 카테고리(왼쪽) + 보기 전환 아이콘(오른쪽)을 한 줄에. 검색은 목록 아래(페이지 번호 밑)에 둬요.
  const VIEW_ICON = {
    grid: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><rect x="3.5" y="5" width="7" height="14"/><rect x="13.5" y="5" width="7" height="14"/></svg>',
    wide: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><rect x="3.5" y="5" width="17" height="14"/><path d="M3.5 14h17"/></svg>'
  };
  const PER_PAGE = { grid: 8, wide: 4 };

  function toolbar(posts, rerender) {
    const rules = [...new Set(posts.map(p => p.rule).filter(Boolean))];
    const chip = (label, v) => h('button', { type: 'button', class: 'tp-chip' + (state.rule === v ? ' on' : ''), onclick: () => { state.rule = v; state.page = 1; rerender(true); } },
      label, h('em', null, v ? posts.filter(p => p.rule === v).length : posts.length));
    const mode = (v, label) => {
      const b = h('button', { type: 'button', class: 'tp-chip tp-iconbtn' + (state.view === v ? ' on' : ''), 'aria-pressed': String(state.view === v), 'aria-label': label, title: label,
        onclick: () => { state.view = v; state.page = 1; try { localStorage.setItem('nhTpView', v); } catch (e) { /* 무시 */ } rerender(true); } });
      b.innerHTML = VIEW_ICON[v];                                          // 정적 아이콘 마크업
      return b;
    };
    return h('div', { class: 'tp-bar' }, h('div', { class: 'tp-chips tp-rules' }, chip('ALL', ''), rules.map(r => chip(r, r))),
      h('div', { class: 'tp-chips tp-modes' }, mode('grid', '2열 보기'), mode('wide', '와이드 보기')));
  }

  const matches = p => (!state.rule || p.rule === state.rule) &&
    (!state.q || [p.title, p.campaign, p.gm, p.writer, p.rule, p.pcs.join(' ')].join('\n').toLowerCase().includes(state.q.toLowerCase()));

  function pageNumbers(cur, total) {
    if (total <= 9) return Array.from({ length: total }, (_, i) => i + 1);
    const set = new Set([1, total]);
    for (let i = cur - 2; i <= cur + 2; i++) if (i > 1 && i < total) set.add(i);
    const out = []; let prev = 0;
    for (const n of [...set].sort((a, b) => a - b)) { if (n - prev > 1) out.push(0); out.push(n); prev = n; }
    return out;
  }

  async function list() {
    view.replaceChildren(h('p', { class: 'dim' }, '불러오는 중…'));
    const posts = await load(true);
    await loadCamps();
    if (!posts.length) { view.replaceChildren(h('p', { class: 'dim empty' }, '아직 세션 로그가 없어요.')); return; }
    const body = h('div', { class: 'tp-body' }), pager = h('nav', { class: 'pager', 'aria-label': '페이지' });
    const q = h('input', { class: 'tp-search', type: 'search', placeholder: '시나리오·GM·PC 검색', value: state.q, 'aria-label': '검색' });
    let t = 0;
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { state.q = q.value.trim(); state.page = 1; draw(); }, 160); });
    const draw = () => {
      const groups = groupsOf(posts.filter(matches));
      const per = PER_PAGE[state.view], pages = Math.max(1, Math.ceil(groups.length / per));
      state.page = Math.min(Math.max(1, state.page), pages);
      body.replaceChildren(groups.length ? timeline(groups.slice((state.page - 1) * per, state.page * per)) : h('p', { class: 'dim empty' }, '조건에 맞는 세션 로그가 없어요.'));
      const go = n => () => { state.page = n; draw(); scrollTo({ top: 0, behavior: 'smooth' }); };
      const num = n => n === 0 ? h('span', { class: 'pg gap' }, '…')
        : h('button', { type: 'button', class: 'pg' + (n === state.page ? ' on' : ''), 'aria-current': n === state.page ? 'page' : null, onclick: go(n) }, n);
      pager.replaceChildren(...(pages > 1 ? [
        h('button', { type: 'button', class: 'pg', 'aria-label': '이전 페이지', disabled: state.page === 1, onclick: go(state.page - 1) }, '‹'),
        ...pageNumbers(state.page, pages).map(num),
        h('button', { type: 'button', class: 'pg', 'aria-label': '다음 페이지', disabled: state.page === pages, onclick: go(state.page + 1) }, '›')] : []));
    };
    const tb = h('div');
    const rerender = rebuildBar => { if (rebuildBar) tb.replaceChildren(toolbar(posts, rerender)); draw(); };
    tb.append(toolbar(posts, rerender));
    view.replaceChildren(tb, body, h('div', { class: 'tp-foot' }, pager, q));
    draw();
  }

  // ------------------------------------------------------------ 비밀번호 화면
  async function lockScreen(p) {
    const pw = h('input', { class: 'tp-in', type: 'password', maxlength: 72, placeholder: '비밀번호', autocomplete: 'off', 'aria-label': '비밀번호' });
    const submit = async e => {
      e.preventDefault();
      if (!pw.value) { pw.focus(); return; }
      try { await api('trpg_unlock', { method: 'POST', json: { id: p.id, password: pw.value } }); cache = null; await post(p.id); }
      catch (err) { toast(err.message, true); pw.select(); }
    };
    view.replaceChildren(h('section', { class: 'tp-lockbox' },
      icon(LOCK, 'tp-ic huge'), badge(p.rule, 'solid'), h('h2', null, p.title),
      h('p', { class: 'dim' }, '비밀번호가 설정된 세션 로그예요.'),
      h('form', { class: 'tp-lockform', onsubmit: submit }, pw, h('button', { class: 'tp-btn solid', type: 'submit' }, '열기')),
      h('a', { class: 'tp-btn', href: '#/' }, '← 목록')));
    pw.focus();
  }

  // ------------------------------------------------------------ 상세 패널
  // 스포일러: 방문자에게는 제목을 ■로 가리고, 제목이나 SPOILER 뱃지를 누르면 토글해요. 뱃지는 룰·비밀번호 뱃지 줄에 함께 나와요.
  // onFlip(shown): 제목을 보이거나 가릴 때 개요·표지 그림도 함께 바꾸려고 부르는 함수
  function spoilerParts(p, onFlip) {
    const el = h('h2', null, p.title);
    if (!anyHid(p)) return { title: el, tag: null };
    const hidden = mask(p.title);
    let shown = false;
    const tag = h('button', { type: 'button', class: 'tp-badge tp-spoil-badge', 'aria-pressed': 'false' });
    const paint = () => {
      if (hidT(p)) { el.textContent = shown ? p.title : hidden; el.classList.toggle('sp-text', !shown); }
      tag.textContent = shown ? 'SPOILER · 다시 가리기' : 'SPOILER · 보기';
      tag.setAttribute('aria-pressed', String(shown));
      if (onFlip) onFlip(shown);
    };
    const flip = () => { shown = !shown; paint(); };
    tag.addEventListener('click', flip);
    if (hidT(p)) {      // 제목을 가린 글은 제목을 눌러도 토글돼요
      el.className = 'tp-spoil'; el.tabIndex = 0; el.setAttribute('role', 'button');
      el.addEventListener('click', flip);
      el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
    }
    paint();
    return { title: el, tag };
  }

  const kv = (k, v) => v ? h('div', null, h('dt', null, k), h('dd', null, v)) : null;

  function episodes(eps, curId) {
    return h('section', { class: 'tp-eps-sec' },
      h('h3', null, '회차', h('em', null, eps.length + '편')),
      h('div', { class: 'tp-eplist' }, eps.map((e, i) => h('a', { class: 'tp-ep' + (e.id === curId ? ' cur' : '') + (e.locked ? ' locked' : ''), href: `#/post/${e.id}` },
        h('b', { class: 'tp-epno' }, epLabel(e, i)),
        h('div', { class: 'tp-epthumb' }, thumb(e, '', false)),
        h('div', { class: 'tp-eptxt' }, h('strong', null,
          e.has_password ? h('span', { class: 'tp-ic cd-title-lock', role: 'img', 'aria-label': '비밀번호 설정' }, icon(LOCK)) : null,
          h('span', { class: hidT(e) ? 'sp-text' : '' }, txtT(e, e.title))),
          h('small', { class: hidS(e) && e.synopsis ? 'sp-text' : '' }, txtS(e, e.synopsis) ||[e.gm ? 'GM ' + e.gm : '', e.pcs.join(', ')].filter(Boolean).join(' · '))),
        h('span', { class: 'tp-epdate' }, dateText(e))))));
  }

  // 넷플릭스 상세 모달 형태: 히어로(+닫기) / 개요·정보 2단 / 회차
  function panel({ cover, heroIn, left, right, extra, shareTitle }) {
    return h('section', { class: 'tp-panel' },
      h('div', { class: 'tp-phero' }, h('div', { class: 'tp-pimg' }, cover), h('a', { class: 'tp-back', href: '#/' }, icon(BACK), '목록'), NHShare.button({ cls: 'tp-share', title: shareTitle, done: toast }), h('div', { class: 'tp-phero-in' }, heroIn)),
      h('div', { class: 'tp-pbody' }, h('div', { class: 'tp-pleft' }, left), h('dl', { class: 'tp-pright' }, right)),
      extra || null);
  }

  async function post(id) {
    view.replaceChildren(h('p', { class: 'dim' }, '불러오는 중…'));
    let p;
    try { p = (await api('trpg_post', { query: `&id=${id}` })).data; } catch (e) {
      // 삭제됐거나 없는 글 주소(뒤로가기 등)로 오면 오류 화면 대신 목록으로 돌려보내요. 기록에도 남기지 않아요.
      if (e.status === 404) { toast('삭제되었거나 없는 글이에요.', true); location.replace('#/'); return; }
      throw e;
    }
    if (p.locked) return lockScreen(p);
    const eps = p.campaign ? (await load(true).catch(() => [])).filter(x => x.campaign === p.campaign).sort(asc) : [];
    const edited = p.updated_at !== p.created_at ? ` · 수정 ${p.updated_at.slice(0, 10)}` : '';
    const del = h('button', { type: 'button', class: 'tp-btn danger', onclick: async () => {
      if (!confirm('이 세션 로그를 삭제할까요? 되돌릴 수 없어요.')) return;
      try { await api('delete', { method: 'POST', json: { id: p.id } }); toast('삭제했어요.'); location.replace('#/'); } catch (e) { toast(e.message, true); }
    } }, 'DELETE');
    const cover = thumb(p, 'tp-fill');
    const synEl = p.synopsis ? h('p', { class: 'tp-syn' }, txtS(p, p.synopsis)) : h('p', { class: 'tp-syn dim' }, '등록된 개요가 없어요.');
    if (hidS(p) && p.synopsis) synEl.classList.add('sp-text');
    const sp = spoilerParts(p, shown => {      // 제목·SPOILER 뱃지를 누르면 가려진 제목·개요·표지가 같이 보여요
      cover.classList.toggle('sp-blur', hidI(p) && !shown);
      if (p.synopsis && hidS(p)) { synEl.textContent = shown ? p.synopsis : mask(p.synopsis); synEl.classList.toggle('sp-text', !shown); }
    });
    const frameBody = p.body && window.NHActivity ? await NHActivity.emoticonHtml(p.body) : p.body;
    const frame = frameBody ? htmlFrame(frameBody, p.title || '세션 로그', { fullHeight: true }) : h('p', { class: 'dim' }, p.body_missing ? '본문 파일을 찾을 수 없어요. 관리자가 파일을 다시 첨부해야 해요.' : '본문이 비어 있어요.');
    const paper = h('div', { class: 'paper tp-paper' }, h('article', { class: 'post' }, frame));
    const comments = document.createElement('section');
    comments.setAttribute('aria-label', '게시글 댓글');
    paper.append(comments);

    const head = panel({
      shareTitle: hidT(p) ? '세션 로그' : p.title,
      cover,
      heroIn: [
        h('div', { class: 'tp-badges' }, badge(p.rule, 'solid'),
          p.campaign ? h('a', { class: 'tp-badge link', href: `#/campaign/${enc(p.campaign)}` }, 'CAMPAIGN · ' + p.campaign) : null,
          p.has_password ? h('span', { class: 'tp-badge' }, icon(LOCK), '비밀번호') : null, sp.tag),
        sp.title,
        h('div', { class: 'tp-actions' },
          h('a', { class: 'tp-btn solid', href: '#log', onclick: e => { e.preventDefault(); document.getElementById('tp-log').scrollIntoView({ behavior: 'smooth' }); } }, icon(PLAY), '세션 로그 읽기'),
          p.session_url ? h('a', { class: 'tp-btn', href: p.session_url, target: '_blank', rel: 'noopener noreferrer' }, icon(EXT), '세션룸 열기') : null,
          S.admin ? h('a', { class: 'tp-btn', href: `#/edit/${p.id}` }, 'EDIT') : null, S.admin ? del : null)],
      left: [
        h('h3', { class: 'tp-synh' }, '시나리오 개요'),
        synEl,
        h('p', { class: 'tp-note' }, `NO.${p.id} · ${p.created_at.slice(0, 16)}${edited} · VIEW ${p.views}`)],
      right: [kv('GM', p.gm), kv('라이터', p.writer),
        p.pcs.length ? h('div', null, h('dt', null, 'PC'), h('dd', { class: 'tp-pcs' }, names(p.pcs))) : null,
        kv('룰', p.rule), kv('캠페인', p.campaign ? p.campaign + (p.ep_no ? ` · EP.${p.ep_no}` : '') : ''), kv('진행', dateText(p))],
      extra: eps.length > 1 ? episodes(eps, p.id) : null
    });
    // 카피라이트(선택)는 로그가 길어도 보이게 로그 위에 둬요.
    const credits = window.NHCredits ? NHCredits.box(p.credits) : null;
    view.replaceChildren(head, ...(credits ? [h('div', { class: 'tp-logwrap' }, credits)] : []), h('div', { class: 'tp-logwrap', id: 'tp-log' }, logTabs(p, paper)));
    cleanups.push(NHComments.mount(comments, { target: 'post', id: p.id, session: () => S }));
    cleanups.push(scrollHandle());
  }

  // 긴 로그용 스크롤 손잡이: 글이 아무리 길어도 크기가 그대로이고, 마우스·손가락으로 잡고 끌 수 있어요.
  function scrollHandle() {
    const root = document.documentElement, pct = h('span', { class: 'tp-sb-pct' }), grip = h('div', { class: 'tp-sb-grip' }, h('i'), pct);
    const bar = h('div', { class: 'tp-sb', 'aria-hidden': 'true' }, grip);
    document.body.append(bar);
    const max = () => root.scrollHeight - innerHeight, room = () => bar.clientHeight - grip.offsetHeight;
    let hold = null;       // 손잡이를 잡은 지점(손잡이 위쪽 끝에서의 거리)
    const sync = () => {
      const on = max() > innerHeight * 1.5;
      root.classList.toggle('tp-sb-on', on);
      if (!on) return;
      const p = Math.min(1, Math.max(0, scrollY / max()));
      grip.style.transform = `translateY(${p * room()}px)`;
      pct.textContent = Math.round(p * 100) + '%';
    };
    const seek = e => { if (room() > 0) scrollTo({ top: Math.min(1, Math.max(0, (e.clientY - bar.getBoundingClientRect().top - hold) / room())) * max(), behavior: 'instant' }); };
    const end = () => { hold = null; bar.classList.remove('drag'); };
    bar.addEventListener('pointerdown', e => {
      if (e.button) return;
      e.preventDefault();
      hold = grip.contains(e.target) ? e.clientY - grip.getBoundingClientRect().top : grip.offsetHeight / 2;
      bar.setPointerCapture(e.pointerId); bar.classList.add('drag'); seek(e);
    });
    bar.addEventListener('pointermove', e => { if (hold !== null) seek(e); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) bar.addEventListener(type, end);
    addEventListener('scroll', sync, { passive: true });
    addEventListener('resize', sync);
    const watch = new ResizeObserver(sync);   // 로그·이미지가 늦게 떠서 길이가 바뀔 때
    watch.observe(document.body);
    sync();
    return () => { watch.disconnect(); removeEventListener('scroll', sync); removeEventListener('resize', sync); bar.remove(); root.classList.remove('tp-sb-on'); };
  }

  // ------------------------------------------------------------ 세션 로그 / 세션타래 / 후기 탭
  // 후기는 로그와 별개인 글이에요: 제목 + 리치 본문 + 닉네임/삭제 비밀번호. 방문자도 쓰고, 관리자는 모두 지울 수 있어요.
  function logTabs(p, logPane) {
    const rvPane = h('div', { class: 'tp-rvpane' }), list = h('div', { class: 'tp-rvlist' });
    const tab = (label, on) => h('button', { type: 'button', class: 'tp-tab' + (on ? ' on' : ''), role: 'tab', 'aria-selected': String(on) }, label);
    const bLog = tab('세션 로그', true), bTh = tab('세션타래', false), bRv = tab('후기', false), bar = h('div', { class: 'tp-tabs', role: 'tablist' }, bLog, bTh, bRv);
    const thPane = threadPane(p, n => { bTh.textContent = n ? `세션타래 ${n}` : '세션타래'; bTh.hidden = !n && !S.admin; });
    rvPane.hidden = thPane.hidden = bTh.hidden = true;
    const panes = [[bLog, logPane], [bTh, thPane], [bRv, rvPane]];
    for (const [b] of panes) b.onclick = () => {
      for (const [x, pane] of panes) { const on = x === b; pane.hidden = !on; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); }
    };

    let reviewCleanups = [];
    const disposeReviews = () => { reviewCleanups.forEach(fn => fn()); reviewCleanups = []; };
    cleanups.push(disposeReviews);
    const countLabel = n => { bRv.textContent = n ? `후기 ${n}` : '후기'; };
    async function refresh() {
      disposeReviews();
      list.replaceChildren(h('p', { class: 'dim' }, '불러오는 중…'));
      let rows = [];
      try { rows = (await api('trpg_reviews', { query: `&id=${p.id}` })).data; } catch (e) { list.replaceChildren(h('p', { class: 'dim' }, e.message)); return; }
      countLabel(rows.length);
      list.replaceChildren(...(rows.length ? rows.map(reviewItem) : [h('p', { class: 'dim' }, '아직 후기가 없어요. 첫 후기를 남겨 보세요.')]));
    }
    function reviewItem(r) {
      const body = h('div', { class: 'ql-editor rich' });
      body.innerHTML = r.body;                                    // 서버가 허용 목록으로 걸러 둔 HTML
      if (window.NHActivity) NHActivity.emoticonize(body);        // @{이모티콘명} → 이미지
      const del = h('button', { type: 'button', class: 'tp-btn danger', onclick: async () => {
        const password = S.admin ? '' : prompt('삭제 비밀번호를 입력해 주세요.');
        if (!S.admin && !password) return;
        if (S.admin && !confirm('이 후기를 삭제할까요?')) return;
        try { await api('trpg_review_delete', { method: 'POST', json: { id: r.id, password } }); toast('삭제했어요.'); refresh(); } catch (e) { toast(e.message, true); }
      } }, 'DELETE');
      const comments = h('section', { 'aria-label': '후기 댓글' });
      const edit = h('button', { type: 'button', class: 'tp-btn', onclick: () => openReviewForm(r) }, 'EDIT');
      reviewCleanups.push(NHComments.mount(comments, { target: 'trpg_review', id: r.id, session: () => S }));
      return h('article', { class: 'paper tp-paper tp-rv' },
        h('header', null, h('strong', null, r.title), h('small', null, `${r.nick} · ${r.created_at.slice(0, 16)}`), h('span', { class: 'tp-rv-actions' }, edit, del)),
        h('div', { class: 'post ql-snow' }, body), comments);
    }

    // 쓰기 폼: 편집기(Quill)는 열 때 불러와요.
    const formHost = h('div', { class: 'tp-rvform' }), openBtn = h('button', { type: 'button', class: 'tp-btn solid' }, '후기 쓰기');
    openBtn.onclick = () => openReviewForm();
    async function openReviewForm(editing = null) {
      openBtn.hidden = true;
      const nick = h('input', { class: 'tp-in', maxlength: 20, placeholder: '닉네임', 'aria-label': '닉네임' });
      const pw = h('input', { class: 'tp-in', type: 'password', maxlength: 72, autocomplete: 'new-password', placeholder: '삭제 비밀번호', 'aria-label': '삭제 비밀번호' });
      const title = h('input', { class: 'tp-in big', maxlength: 200, placeholder: '제목', 'aria-label': '제목' });
      if (editing) {
        nick.value = editing.nick; title.value = editing.title;
        pw.placeholder = S.admin ? '관리자 수정: 비밀번호 불필요' : '작성할 때 설정한 비밀번호'; pw.hidden = !!S.admin;
      }
      const trap = h('input', { class: 'tp-hp', name: 'website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' });
      const host = h('div', { class: 'tp-rvedit' }, h('p', { class: 'dim' }, '편집기를 불러오는 중…'));
      const source = h('textarea', { class: 'tp-in', rows: 14, 'aria-label': '후기 HTML 코드' });
      source.value = editing?.body || '';
      source.placeholder = '<p>후기를 적어 주세요.</p>\n<img src="https://…/image.png" alt="이미지 설명">';
      const codeHost = h('div', { class: 'ed-code' }, source), live = liveFrame(true);
      const htmlPanel = h('div', { class: 'ed-split mode-split' }, codeHost, h('div', { class: 'ed-prev' }, live.el));
      let mode = '', richSource = '', dirty = false, ed = null, code = null, timer = 0, disposed = false, switching = false;
      host.hidden = false;
      htmlPanel.hidden = true;
      const readSource = () => code ? code.getValue() : source.value;
      const previewSource = value => { source.value = value; clearTimeout(timer); timer = setTimeout(() => { if (!disposed) live.set(value); }, 250); };
      source.oninput = () => previewSource(source.value);
      const dispose = () => { disposed = true; clearTimeout(timer); };
      reviewCleanups.push(dispose);
      const modes = {};
      const setMode = async k => {
        if (disposed || switching || k === mode) return;
        switching = true;
        try {
          if (k === 'rich' && !ed) {
            ed = await NHRich.create(host, { html: readSource(), pickImage: async () => { const u = prompt('이미지 주소 (https://…)'); return u && /^https:\/\/\S+$/i.test(u.trim()) ? u.trim() : null; } });
            if (disposed) return;
            host.querySelector('p.dim')?.remove(); richSource = readSource();
            ed.quill.on('text-change', (_d, _o, origin) => { if (origin === 'user') dirty = true; });
          }
          if (mode === 'rich' && dirty) {
            source.value = ed.isEmpty() ? '' : ed.getHTML(); richSource = source.value; dirty = false;
            if (code) code.setValue(source.value);
          }
          if (k === 'rich' && richSource !== readSource()) { ed.quill.clipboard.dangerouslyPasteHTML(readSource()); ed.quill.history.clear(); richSource = readSource(); dirty = false; }
          mode = k; host.hidden = k !== 'rich'; htmlPanel.hidden = k !== 'html';
          for (const x in modes) modes[x].classList.toggle('on', x === k);
          if (k === 'html') { code?.refresh(); live.set(readSource()); }
        } catch (err) {
          mode = 'html'; host.hidden = true; htmlPanel.hidden = false;
          for (const x in modes) modes[x].classList.toggle('on', x === 'html');
          toast('RICH 편집기를 불러오지 못했어요. HTML 모드로 계속 작성할 수 있어요.', true);
        }
        finally { switching = false; }
      };
      for (const [k, label] of [['rich', 'RICH'], ['html', 'HTML 코드']]) modes[k] = h('button', { type: 'button', class: 'tp-seg' + (k === 'rich' ? ' on' : ''), onclick: () => setMode(k) }, label);
      const modeBar = h('div', { class: 'tp-segs' }, Object.values(modes));
      const cancel = h('button', { type: 'button', class: 'tp-btn' }, 'CANCEL'), send = h('button', { type: 'submit', class: 'tp-btn solid' }, 'SAVE');
      formHost.replaceChildren(h('form', { class: 'tp-rvf', onsubmit: async e => {
        e.preventDefault();
        if (switching || disposed) return;
        const body = mode === 'html' ? readSource() : (ed.isEmpty() ? '' : ed.getHTML());
        if (!body.trim()) { toast('후기 내용을 입력해 주세요.', true); return; }
        send.disabled = true;
        try {
          await api('trpg_review_save', { method: 'POST', json: { id: editing?.id || 0, post_id: p.id, nick: nick.value, password: pw.value, title: title.value, body, website: trap.value } });
          dispose(); toast(editing ? '후기를 수정했어요.' : '후기를 등록했어요.'); formHost.replaceChildren(); openBtn.hidden = false; refresh();
        } catch (err) { toast(err.message, true); } finally { send.disabled = false; }
      } }, h('div', { class: 'tp-grid2' }, nick, pw), title, modeBar, h('p', { class: 'dim' }, 'HTML 태그를 입력하면 미리보기에 반영돼요. 이미지: <img src="https://…/image.png" alt="설명">'), host, htmlPanel, trap, h('div', { class: 'ed-actions' }, cancel, send)));
      cancel.onclick = () => { dispose(); formHost.replaceChildren(); openBtn.hidden = false; };
      live.set(source.value);
      await setMode('rich');
      if (disposed) return;
      try {
        // Keep the fallback textarea usable while CodeMirror and its formatter load.
        const created = await NHCode.create(codeHost, { value: source.value, onChange: value => { if (code) previewSource(value); } });
        if (disposed) return;
        code = created; if (code.getValue() !== source.value) code.setValue(source.value);
        source.hidden = true; if (mode === 'html') code.refresh();
      } catch (err) { toast('코드 편집기를 불러오지 못해 기본 HTML 입력창을 사용해요. 미리보기와 저장은 계속 가능해요.', true); }
    }
    rvPane.append(h('div', { class: 'tp-rvtop' }, h('h3', { class: 'tp-loghead' }, '후기'), openBtn), formHost, list);
    refresh();
    return [bar, logPane, thPane, rvPane];
  }

  // ------------------------------------------------------------ 세션타래: X(트위터) 타래를 저장해 둔 기록
  // 글은 가져온 때의 내용이 홈페이지에 저장돼 있어요. 이미지는 X 주소를 쓰거나(기본) 홈페이지에 저장한 사본을 써요.
  function tweetText(text) {        // 주소만 링크로 바꿔요
    return h('p', { class: 'tw-text' }, text.split(/(https?:\/\/[^\s<>"']+)/).map((part, i) => i % 2
      ? h('a', { href: part, target: '_blank', rel: 'noopener noreferrer nofollow' }, part.replace(/^https?:\/\/(www\.)?/, '')) : part));
  }
  function tweetMedia(list, tweetUrl) {
    if (!list.length) return null;
    return h('div', { class: 'tw-media n' + Math.min(list.length, 4) }, list.map(m => {
      const video = m.type === 'video';
      const box = h('a', { class: 'tw-shot' + (video ? ' video' : ''), href: video ? tweetUrl : m.src, target: '_blank', rel: 'noopener noreferrer' });
      const lost = () => box.replaceWith(h('div', { class: 'tw-shot lost' }, video ? '영상 미리보기가 삭제되었어요' : '이미지가 삭제되었어요'));
      if (m.gone) { queueMicrotask(lost); return box; }
      const img = h('img', { alt: m.alt || (video ? '영상 미리보기' : '트윗 이미지'), loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
      if (list.length === 1 && m.w && m.h) img.style.aspectRatio = `${m.w} / ${m.h}`;
      img.addEventListener('error', lost);
      img.src = m.src;
      box.append(img);
      if (video) box.append(h('span', { class: 'tw-play' }, icon(PLAY), 'X에서 영상 보기'));
      return box;
    }));
  }
  const tweetTime = at => { if (!at) return ''; const d = new Date(at * 1000), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}.${z(d.getMonth() + 1)}.${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
  function tweetItem(t, authors) {
    const who = authors[t.author] || { name: t.author, avatar: '' }, url = `https://x.com/${t.author}/status/${t.id}`;
    const face = h('span', { class: 'tw-face', 'aria-hidden': 'true' }, (who.name || t.author).slice(0, 1));
    if (who.avatar && !who.gone) { const img = h('img', { alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }); img.addEventListener('error', () => img.remove()); img.src = who.avatar; face.append(img); }
    const q = t.quote, qUrl = q && `https://x.com/${q.author}/status/${q.id}`;
    return h('li', { class: 'tw' }, face, h('div', { class: 'tw-main' },
      h('div', { class: 'tw-head' }, h('strong', null, who.name || t.author), h('span', null, '@' + t.author), h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', title: 'X에서 보기' }, tweetTime(t.at) || 'X에서 보기')),
      t.text ? tweetText(t.text) : null,
      tweetMedia(t.media, url),
      q ? h('blockquote', { class: 'tw-quote' },
        h('div', { class: 'tw-head' }, h('strong', null, q.name || q.author), h('a', { href: qUrl, target: '_blank', rel: 'noopener noreferrer' }, '@' + q.author)),
        q.text ? tweetText(q.text) : null, tweetMedia(q.media, qUrl)) : null));
  }

  function threadPane(p, onCount) {
    const list = h('div', { class: 'tp-rvlist' }), formHost = h('div');
    const pane = h('div', { class: 'tp-thpane' }, h('h3', { class: 'tp-loghead' }, '세션타래'), formHost, list);
    const call = (route, json) => api(route, { method: 'POST', json }).then(r => r.data);
    // 이미지를 몇 장씩 나눠 저장해요. 중간에 끊겨도 저장한 데까지 남고, 버튼으로 이어서 할 수 있어요.
    async function saveImages(id, say) {
      let saved = 0, gone = 0;
      for (;;) {
        const r = await call('trpg_thread_media', { id });
        saved += r.saved; gone += r.gone;
        if (!r.left) break;
        if (!r.saved && !r.gone) throw new Error(`이미지 ${r.left}장을 저장하지 못했어요. 잠시 뒤 「이미지 저장」을 다시 눌러 주세요.`);
        say(`이미지를 저장하는 중… ${saved}장 완료, ${r.left}장 남음`);
      }
      return `이미지 ${saved}장을 저장했어요.` + (gone ? ` ${gone}장은 X에서 이미 삭제됐어요.` : '');
    }
    function card(t) {
      const status = h('p', { class: 'tw-status', role: 'status' }), acts = h('span', { class: 'tp-rv-actions' });
      const act = (label, fn, cls) => h('button', { type: 'button', class: 'tp-btn ' + (cls || ''), onclick: async () => {
        const all = [...acts.querySelectorAll('button')];
        all.forEach(b => { b.disabled = true; });
        try { const done = await fn(text => { status.textContent = text; }); if (done) { toast(done); await refresh(); } }
        catch (e) { status.textContent = e.message; } finally { all.forEach(b => { b.disabled = false; }); }
      } }, label);
      if (S.admin) {
        acts.append(act('다시 가져오기', async say => {
          say('타래를 다시 가져오는 중…');
          const r = await call('trpg_thread_refresh', { id: t.id });
          if (t.save_images) await saveImages(t.id, say);
          return r.added ? `트윗 ${r.added}개를 새로 가져왔어요.` : '새로 추가된 트윗이 없어요.';
        }));
        if (!t.save_images || t.images_left) acts.append(act('이미지 저장', say => { say('이미지를 저장하는 중…'); return saveImages(t.id, say); }));
        acts.append(act('DELETE', async () => {
          if (!confirm('이 타래를 삭제할까요? 저장한 글과 이미지도 함께 지워져요.')) return '';
          await call('trpg_thread_delete', { id: t.id });
          return '삭제했어요.';
        }, 'danger'));
      }
      return h('article', { class: 'paper tp-paper tp-rv tw-card' },
        h('header', null, h('a', { class: 'tw-src', href: t.url, target: '_blank', rel: 'noopener noreferrer' }, icon(EXT), 'X에서 원본 보기'),
          h('small', null, `트윗 ${t.tweets.length}개 · ${t.fetched_at.slice(0, 16)} 저장` + (S.admin ? (t.save_images ? ' · 이미지 홈페이지 저장' : ' · 이미지 X 주소') : '')), acts),
        status, h('ol', { class: 'tw-list' }, t.tweets.map(x => tweetItem(x, t.authors))));
    }
    async function refresh() {
      let rows;
      try { rows = (await api('trpg_threads', { query: `&id=${p.id}` })).data; }
      catch (e) { onCount(0); list.replaceChildren(h('p', { class: 'dim' }, e.message)); return; }
      onCount(rows.length);
      list.replaceChildren(...(rows.length ? rows.map(card) : [h('p', { class: 'dim' }, '아직 타래가 없어요. 트윗 주소를 넣어 추가해 보세요. 타래가 없으면 방문자에게 이 탭이 보이지 않아요.')]));
    }
    if (S.admin) {
      const url = h('input', { class: 'tp-in', type: 'url', maxlength: 300, placeholder: 'https://x.com/아이디/status/…', autocomplete: 'off', 'aria-label': '트윗 주소' });
      const keep = h('input', { type: 'checkbox' }), status = h('p', { class: 'tw-status', role: 'status' });
      const send = h('button', { type: 'submit', class: 'tp-btn solid' }, '타래 가져오기');
      formHost.append(h('form', { class: 'tw-form', onsubmit: async e => {
        e.preventDefault();
        if (!url.value.trim()) { url.focus(); return; }
        send.disabled = true; status.textContent = '타래를 가져오는 중…';
        try {
          const r = await call('trpg_thread_add', { post_id: p.id, url: url.value.trim(), save_images: keep.checked });
          url.value = ''; status.textContent = '';
          toast(`트윗 ${r.tweets}개를 저장했어요.`);
          if (keep.checked) { try { toast(await saveImages(r.id, text => { status.textContent = text; })); status.textContent = ''; } catch (err) { status.textContent = err.message; } }
          await refresh();
        } catch (err) { status.textContent = err.message; } finally { send.disabled = false; }
      } }, h('div', { class: 'tw-row' }, url, send),
      h('label', { class: 'tw-keep' }, keep, h('span', null, '이미지도 내 홈페이지에 저장 (X에서 삭제돼도 남아요)')),
      h('p', { class: 'dim' }, '타래의 아무 트윗 주소나 넣으면 작성자가 이어 쓴 타래 전체를 가져와요. 공개 계정만 돼요.'), status));
    }
    refresh();
    return pane;
  }

  async function campaign(name) {
    view.replaceChildren(h('p', { class: 'dim' }, '불러오는 중…'));
    const eps = (await load(true)).filter(x => x.campaign === name).sort(asc);
    if (!eps.length) { view.replaceChildren(h('p', { class: 'dim empty' }, '캠페인을 찾을 수 없어요.'), h('a', { class: 'tp-btn', href: '#/' }, '← 목록')); return; }
    const set = (await loadCamps())[name] || { thumb: '', synopsis: '' };       // 캠페인 설정이 있으면 그걸 먼저 써요
    const rev = [...eps].reverse();      // 없으면 스포일러가 아닌 회차의 그림·개요를 먼저 (스포일러뿐이면 블러로)
    const cover = set.thumb ? { thumb: set.thumb, thumb_pos: set.thumb_pos, rule: eps[0].rule } : rev.find(x => x.thumb && !hidI(x)) || rev.find(x => x.thumb) || eps[0];
    const uniq = f => [...new Set(eps.flatMap(f).filter(Boolean))];
    const first = eps.find(x => x.date_start), last = [...eps].reverse().find(x => x.date_end || x.date_start);
    const span = first ? `${dot(first.date_start)} – ${dot(last.date_end || last.date_start)}` : '';
    const introPost = eps.find(x => x.synopsis && !hidS(x)) || eps.find(x => x.synopsis);
    const intro = set.synopsis || (introPost ? introPost.synopsis : '');
    const introHid = !set.synopsis && hidS(introPost);
    view.replaceChildren(panel({
      shareTitle: name,
      cover: thumb(cover, 'tp-fill'),
      heroIn: [h('div', { class: 'tp-badges' }, badge('CAMPAIGN', 'solid'), uniq(x => [x.rule]).map(r => badge(r))), h('h2', null, name),
        h('div', { class: 'tp-actions' }, h('a', { class: 'tp-btn solid', href: `#/post/${eps[0].id}` }, icon(PLAY), '1회차부터 보기'),
          S.admin ? h('a', { class: 'tp-btn', href: `#/campedit/${enc(name)}` }, '캠페인 설정') : null)],
      left: [h('h3', { class: 'tp-synh' }, '캠페인 소개'), intro ? h('p', { class: 'tp-syn' + (introHid ? ' sp-text' : '') }, introHid ? mask(intro) : intro) : h('p', { class: 'tp-syn dim' }, '등록된 개요가 없어요.')],
      right: [kv('GM', uniq(x => [x.gm]).join(', ')), uniq(x => x.pcs).length ? h('div', null, h('dt', null, 'PC'), h('dd', { class: 'tp-pcs' }, names(uniq(x => x.pcs)))) : null,
        kv('룰', uniq(x => [x.rule]).join(', ')), kv('진행', span)],
      extra: episodes(eps, 0)
    }));
  }

  async function route(a, b) {
    if (a === 'post') return post(+b || 0);
    if (a === 'campaign') return campaign(decodeURIComponent(b || ''));
    if (a === 'campedit') {
      if (!S.admin) { location.assign('../admin/'); return; }
      await loadScript('../skins/trpg/trpg-editor.js?v=20261228-draft1');
      return window.NHTrpgEditor.campaign(decodeURIComponent(b || ''), { load, placeThumb });
    }
    if (a === 'write' || a === 'edit') {
      if (!S.admin) { location.assign('../admin/'); return; }
      await loadScript('../skins/trpg/trpg-editor.js?v=20261228-draft1');
      return window.NHTrpgEditor.show(a === 'edit' ? +b || 0 : 0, { load, placeThumb });
    }
    if (a === 'login') { location.assign('../admin/'); return; }
    return list();
  }

  window.NHTrpg = { route };
})();
