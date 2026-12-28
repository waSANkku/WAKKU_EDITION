'use strict';
// 리뷰 스킨
//  · 목록: 표지(2:3) 카드 그리드 · 분류 칩 · 최신/평점 정렬 · 검색 · 페이지
//  · 상세: 표지 + 작품명·분류·별점 / 줄거리 및 개요 / 리뷰 본문(rich·html·pdf) / 댓글
//  · 스포일러 글: 서버가 줄거리·본문을 내보내지 않다가 "내용 보기"를 누르면(reveal=1) 받아서 보여줘요.
// board/board.js의 전역 도우미(h, api, S, view, toast, btn, cleanups, postBody, showEditor, loadScript, NHComments, NHShare)를 사용해요.
// 화면 텍스트는 모두 textContent(h 도우미)로만 넣어요. innerHTML은 이 파일 안의 정적 SVG에만 써요.
(() => {
  const STAR = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.6l2.9 6 6.5.9-4.8 4.5 1.2 6.5L12 17.4 6.2 20.5l1.2-6.5L2.6 9.5l6.5-.9z"/></svg>';
  const BACK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>';
  const EYE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const icon = (svg, cls) => { const s = h('span', { class: cls || 'rv-ic' }); s.innerHTML = svg; return s; };   // 정적 SVG만

  // ---------------------------------------------------------------- 별점 (0.5점 단위)
  // star(): 별 하나. set(0~1)로 채움 비율을 바꿔요. 에디터의 별점 입력도 이걸 써요.
  function star() {
    const el = h('span', { class: 'rv-star' }), base = h('span', { class: 'rv-sb' }), fill = h('span', { class: 'rv-sf' });
    base.innerHTML = STAR; fill.innerHTML = STAR;
    el.append(base, fill);
    return { el, set(f) { fill.style.width = Math.round(Math.min(1, Math.max(0, f)) * 100) + '%'; } };
  }
  function stars(rating, size) {
    const wrap = h('span', { class: 'rv-stars', role: 'img', 'aria-label': `별점 5점 만점에 ${rating}점` });
    wrap.style.setProperty('--s', (size || 16) + 'px');
    for (let i = 0; i < 5; i++) { const s = star(); s.set(rating - i); wrap.append(s.el); }
    return wrap;
  }
  const score = r => h('b', { class: 'rv-score' }, r ? r.toFixed(1) : '–');
  const rateLine = (r, size) => h('span', { class: 'rv-rate' }, stars(r, size), score(r));

  const enc = encodeURIComponent;
  const day = s => (s || '').slice(0, 10).replace(/-/g, '.');
  const badge = (text, cls) => h('span', { class: 'rv-badge ' + (cls || '') }, text);

  // ---------------------------------------------------------------- 표지
  function cover(p, cls) {
    const box = h('div', { class: 'rv-cover ' + (cls || '') });
    const ph = () => box.replaceChildren(h('div', { class: 'rv-ph' }, h('span', null, p.category || 'REVIEW'), h('b', null, [...(p.title || '')][0] || '')));
    if (p.thumb) {
      const img = h('img', { src: p.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', decoding: 'async' });
      img.addEventListener('error', ph);
      box.append(img);
    } else ph();
    return box;
  }

  // ---------------------------------------------------------------- 목록
  let cache = null;
  let savedSort = 'new';
  try { savedSort = localStorage.getItem('nhRvSort') === 'rating' ? 'rating' : 'new'; } catch (e) { /* 저장소를 못 써도 기본값 */ }
  const state = { cat: '', q: '', sort: savedSort, page: 1 };
  const PER_PAGE = 12;
  async function load(force) {
    if (!cache || force) cache = (await api('review_posts')).data;
    return cache;
  }

  function card(p) {
    const href = `#/post/${p.id}`;
    return h('article', { class: 'rv-card' + (p.spoiler ? ' spoil' : '') },
      h('a', { class: 'rv-link', href, 'aria-label': p.title },
        h('div', { class: 'rv-frame' }, cover(p), h('div', { class: 'rv-tags' }, badge(p.category || '미분류', 'solid'), p.spoiler ? badge('SPOILER') : null)),
        h('h4', null, p.title),
        h('div', { class: 'rv-sub' }, rateLine(p.rating, 14)),
        p.excerpt ? h('p', { class: 'rv-ex' }, p.excerpt) : null,
        h('small', { class: 'rv-date' }, day(p.created_at))));
  }

  const matches = p => (!state.cat || p.category === state.cat) &&
    (!state.q || [p.title, p.category, p.excerpt].join('\n').toLowerCase().includes(state.q.toLowerCase()));
  const order = (a, b) => state.sort === 'rating' ? (b.rating - a.rating || b.id - a.id) : b.id - a.id;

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
    if (!posts.length) { view.replaceChildren(h('p', { class: 'dim empty' }, '아직 리뷰가 없어요.')); return; }
    const body = h('div', { class: 'rv-body' }), pager = h('nav', { class: 'pager', 'aria-label': '페이지' }), bar = h('div');
    const cats = [...new Set(posts.map(p => p.category).filter(Boolean))];
    const q = h('input', { class: 'rv-search', type: 'search', placeholder: '작품명 검색', value: state.q, 'aria-label': '검색' });
    let t = 0;
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { state.q = q.value.trim(); state.page = 1; draw(); }, 160); });

    const toolbar = () => {
      const chip = (label, v) => h('button', { type: 'button', class: 'rv-chip' + (state.cat === v ? ' on' : ''), 'aria-pressed': String(state.cat === v),
        onclick: () => { state.cat = v; state.page = 1; bar.replaceChildren(toolbar()); draw(); } },
        label, h('em', null, v ? posts.filter(p => p.category === v).length : posts.length));
      const sort = (v, label) => h('button', { type: 'button', class: 'rv-chip' + (state.sort === v ? ' on' : ''), 'aria-pressed': String(state.sort === v),
        onclick: () => { state.sort = v; state.page = 1; try { localStorage.setItem('nhRvSort', v); } catch (e) { /* 무시 */ } bar.replaceChildren(toolbar()); draw(); } }, label);
      return h('div', { class: 'rv-bar' }, h('div', { class: 'rv-chips rv-cats' }, chip('ALL', ''), cats.map(c => chip(c, c))),
        h('div', { class: 'rv-chips' }, sort('new', '최신순'), sort('rating', '평점순')));
    };
    const draw = () => {
      const rows = posts.filter(matches).sort(order);
      const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
      state.page = Math.min(Math.max(1, state.page), pages);
      body.replaceChildren(rows.length ? h('div', { class: 'rv-grid' }, rows.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE).map(card)) : h('p', { class: 'dim empty' }, '조건에 맞는 리뷰가 없어요.'));
      const go = n => () => { state.page = n; draw(); scrollTo({ top: 0, behavior: 'smooth' }); };
      const num = n => n === 0 ? h('span', { class: 'pg gap' }, '…')
        : h('button', { type: 'button', class: 'pg' + (n === state.page ? ' on' : ''), 'aria-current': n === state.page ? 'page' : null, onclick: go(n) }, n);
      pager.replaceChildren(...(pages > 1 ? [
        h('button', { type: 'button', class: 'pg', 'aria-label': '이전 페이지', disabled: state.page === 1, onclick: go(state.page - 1) }, '‹'),
        ...pageNumbers(state.page, pages).map(num),
        h('button', { type: 'button', class: 'pg', 'aria-label': '다음 페이지', disabled: state.page === pages, onclick: go(state.page + 1) }, '›')] : []));
    };
    bar.append(toolbar());
    view.replaceChildren(bar, body, h('div', { class: 'rv-foot' }, pager, q));
    draw();
  }

  // ---------------------------------------------------------------- 상세
  const section = (title, ...kids) => h('section', { class: 'rv-sec' }, h('h3', { class: 'rv-sech' }, title), kids);

  function plotSection(p) {
    return section('줄거리 및 개요', p.plot ? h('p', { class: 'rv-plot' }, p.plot) : h('p', { class: 'rv-plot dim' }, '등록된 줄거리가 없어요.'));
  }

  async function reviewSection(p) {
    const frame = await postBody({ kind: p.kind, body: p.body, file_url: p.file_url });
    const paper = h('div', { class: 'paper rv-paper' }, h('article', { class: 'post' }, frame));
    const comments = document.createElement('section');
    comments.setAttribute('aria-label', '게시글 댓글');
    paper.append(comments);
    cleanups.push(NHComments.mount(comments, { target: 'post', id: p.id, session: () => S }));
    return section('리뷰', paper);
  }

  async function post(id) {
    view.replaceChildren(h('p', { class: 'dim' }, '불러오는 중…'));
    let { data: p } = await api('review_post', { query: `&id=${id}` });
    const edited = p.updated_at !== p.created_at ? ` · 수정 ${p.updated_at.slice(0, 10)}` : '';
    const del = h('button', { type: 'button', class: 'btn danger', onclick: async () => {
      if (!confirm('이 리뷰를 삭제할까요? 되돌릴 수 없어요.')) return;
      try { await api('delete', { method: 'POST', json: { id: p.id } }); toast('삭제했어요.'); location.hash = '#/'; } catch (e) { toast(e.message, true); }
    } }, 'DELETE');

    const head = h('header', { class: 'rv-hero' },
      cover(p, 'big'),
      h('div', { class: 'rv-info' },
        h('div', { class: 'rv-tags inline' }, badge(p.category || '미분류', 'solid'), p.spoiler ? badge('SPOILER') : null),
        h('h2', null, p.title),
        h('div', { class: 'rv-big' }, rateLine(p.rating, 26), p.rating ? h('small', null, '/ 5') : h('small', null, '평점 없음')),
        h('p', { class: 'rv-note' }, `NO.${p.id} · ${p.created_at.slice(0, 16)}${edited} · VIEW ${p.views}`),
        h('div', { class: 'rv-actions' },
          h('a', { class: 'btn', href: '#/' }, icon(BACK), '목록'),
          NHShare.button({ cls: 'btn icon', title: p.title, done: toast }),
          S.admin ? h('a', { class: 'btn', href: `#/edit/${p.id}` }, 'EDIT') : null, S.admin ? del : null)));

    const content = h('div', { class: 'rv-content' });
    view.replaceChildren(head, content);
    const fill = async () => content.replaceChildren(plotSection(p), await reviewSection(p));

    if (!p.hidden) { await fill(); return; }
    const reveal = h('button', { type: 'button', class: 'btn solid' }, icon(EYE), '내용 보기');
    reveal.addEventListener('click', async () => {
      reveal.disabled = true;
      try { ({ data: p } = await api('review_post', { query: `&id=${id}&reveal=1` })); await fill(); }
      catch (e) { toast(e.message, true); reveal.disabled = false; }
    });
    content.append(h('div', { class: 'rv-veil' }, h('strong', null, '스포일러가 포함된 리뷰예요'),
      h('p', null, '줄거리와 리뷰 내용을 가리고 있어요. 작품을 이미 보셨거나 괜찮다면 눌러서 확인하세요.'), reveal));
  }

  async function route(a, b) {
    if (a === 'post') return post(+b || 0);
    if (a === 'write' || a === 'edit') {
      if (!S.admin) { location.assign('../admin/'); return; }
      await loadScript('../skins/review/review-editor.js?v=20261228-draft1');
      return window.NHReviewEditor.show(a === 'edit' ? +b || 0 : 0);
    }
    if (a === 'login') { location.assign('../admin/'); return; }
    return list();
  }

  window.NHReview = { route, star, stars };
})();
