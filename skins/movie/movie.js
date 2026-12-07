'use strict';

(() => {
  const labels = { watched: '본 영화', want: '보고 싶은 영화' };
  const posterBase = 'https://image.tmdb.org/t/p/w342';
  const post = (name, json) => api(name, { method: 'POST', json });
  const get = (name, params) => api(name, { query: '&' + new URLSearchParams(params) });
  const link = (label, href, selected = false) =>
    h('a', { class: 'btn' + (selected ? ' solid' : ''), href, 'aria-current': selected ? 'page' : null }, label);

  function poster(movie) {
    const frame = h('div', { class: 'movie-poster' }, h('span', null, '포스터 없음'));
    if (movie.poster) {
      const img = h('img', { src: posterBase + movie.poster, alt: '', loading: 'lazy' });
      img.addEventListener('error', () => img.remove(), { once: true });
      frame.append(img);
    }
    return frame;
  }

  function stars(interactive = false) {
    const wrap = h('span', { class: 'movie-stars', 'aria-hidden': interactive ? null : 'true' });
    const cells = Array.from({ length: 5 }, () => {
      const fill = h('span', { class: 'movie-star-fill', 'aria-hidden': 'true' }, '★');
      const cell = h('span', { class: 'movie-star' }, h('span', { 'aria-hidden': 'true' }, '★'), fill);
      wrap.append(cell);
      return { cell, fill };
    });
    return { wrap, cells, paint(score) {
      cells.forEach(({ fill }, i) => { fill.style.width = Math.max(0, Math.min(1, score - i)) * 100 + '%'; });
    } };
  }

  function ratingPicker(initial) {
    let value = Number(initial) || 0;
    const rating = stars(true);
    const readout = h('span', { class: 'movie-score' });
    const preview = score => {
      rating.paint(score);
      readout.textContent = score ? score.toFixed(1) + ' / 5' : '별점 없음';
    };
    const buttons = [];
    const select = score => {
      value = score;
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(score === (i + 1) / 2)));
      preview(score);
    };
    rating.cells.forEach(({ cell }, i) => {
      for (const half of [0, 1]) {
        const score = i + (half + 1) / 2;
        const button = h('button', { type: 'button', class: 'movie-star-hit ' + (half ? 'right' : 'left'),
          'aria-label': score + '점', title: score + '점', onclick: () => select(score),
          onpointerenter: event => { if (event.pointerType === 'mouse') preview(score); },
          onfocus: () => preview(score), onblur: () => preview(value) });
        buttons.push(button);
        cell.append(button);
      }
    });
    rating.wrap.addEventListener('pointerleave', () => preview(value));
    const clear = btn('지우기', () => select(0), 'sm');
    select(value);
    return { el: h('div', { class: 'movie-rating-picker', role: 'group', 'aria-label': '별점' }, rating.wrap, readout, clear),
      get value() { return value; } };
  }

  // ── 티켓 공통 ─────────────────────────────────────────────
  const imageBase = 'https://image.tmdb.org/t/p/';
  const VIEW_ICON = {
    grid: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><rect x="3.5" y="5" width="7" height="14"/><rect x="13.5" y="5" width="7" height="14"/></svg>',
    wide: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><rect x="3.5" y="5" width="17" height="14"/><path d="M3.5 14h17"/></svg>'
  };
  let viewMode = 'grid';
  try { viewMode = localStorage.getItem('nhMovieView') === 'wide' ? 'wide' : 'grid'; } catch (e) { /* 저장소를 못 써도 기본값 */ }

  function tmdbImage(path, cls, size) {
    if (!path) return null;
    const img = h('img', { class: cls, src: imageBase + size + path, alt: '', loading: 'lazy' });
    img.addEventListener('error', () => img.remove(), { once: true });
    return img;
  }
  const roundChip = movie => h('span', { class: 'mv-round' }, '#' + Math.max(1, Number(movie.views) || 1) + '회차');
  const dotted = date => (date || '').replaceAll('-', '.');
  const editLink = movie => S.admin
    ? h('a', { class: 'mv-edit', href: '#/edit/' + movie.id, onclick: e => e.stopPropagation() }, movie.status === 'want' ? '관람 기록' : '수정')
    : null;
  function scoreStars(rating) {
    if (!rating) return null;
    return h('span', { class: 'mv-score' },
      h('span', { class: 'mv-stars', style: '--v:' + rating * 20 + '%', 'aria-label': '5점 만점에 ' + rating + '점' }, '★★★★★'),
      ' ' + rating.toFixed(1));
  }
  function companions(movie) {
    return [...new Set((movie.companions || '').split(/[,，]+/).map(name => name.trim()).filter(Boolean))].join(', ');
  }

  // 바코드: 기록 번호와 관람일로 만든 장식용 무늬 (스캔용 아님)
  function barcode(seed, vertical) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    let pos = 0;
    (seed + seed).split('').forEach((ch, n) => {
      const d = Number(ch) || 3;
      const w = 1 + (d % 3);
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute(vertical ? 'y' : 'x', pos);
      rect.setAttribute(vertical ? 'x' : 'y', 0);
      rect.setAttribute(vertical ? 'height' : 'width', w);
      rect.setAttribute(vertical ? 'width' : 'height', 10);
      rect.setAttribute('fill', 'currentColor');
      svg.append(rect);
      pos += w + 1 + ((d + n) % 2);
    });
    svg.setAttribute('viewBox', vertical ? `0 0 10 ${pos}` : `0 0 ${pos} 10`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    return svg;
  }

  function trackTilt(card, tilt) {
    let frame = 0, last = null;
    card.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return;
      last = event;
      if (frame) return;
      frame = requestAnimationFrame(() => {          // 프레임당 한 번만 갱신 (버벅임·클릭 씹힘 방지)
        frame = 0;
        const box = card.getBoundingClientRect();
        const x = (last.clientX - box.left) / box.width, y = (last.clientY - box.top) / box.height;
        card.style.setProperty('--x', x * 100 + '%');
        card.style.setProperty('--y', y * 100 + '%');
        if (tilt) {
          card.style.setProperty('--rx', (0.5 - y) * 8 + 'deg');
          card.style.setProperty('--ry', (x - 0.5) * 14 + 'deg');
        }
      });
    });
    card.addEventListener('pointerleave', () => {
      cancelAnimationFrame(frame); frame = 0;
      ['--x', '--y', '--rx', '--ry'].forEach(name => card.style.removeProperty(name));
    });
  }

  // ── 세로형: 앞면 포스터, 누르면 뒤집혀서 관람 기록 ────────────
  function portraitTicket(movie) {
    const want = movie.status === 'want';
    const rating = Number(movie.rating);
    const date = dotted(movie.watched_on);
    const front = h('div', { class: 'mv-face mv-front' }, h('div', { class: 'mv-paper' },
      h('div', { class: 'mv-fallback' }, movie.title),
      tmdbImage(movie.poster, 'mv-art', 'w500'),
      want ? h('span', { class: 'mv-flag' }, '보고 싶어요')
        : h('div', { class: 'mv-stamp' }, h('time', { datetime: movie.watched_on }, date), roundChip(movie)),
      h('p', { class: 'mv-title' }, h('strong', null, movie.title),
        h('span', null, [movie.release_year, movie.director].filter(Boolean).join(' · '))),
      h('div', { class: 'mv-foil' })));
    const row = (label, value, cls) => value ? [h('dt', null, label), h('dd', { class: cls }, value)] : null;
    const sheet = h('div', { class: 'mv-sheet' },
      h('dl', { class: 'mv-spec' },
        row('Title', movie.title, 'mv-big'),
        row('Release', movie.release_year, 'mv-num'),
        row('Director', movie.director),
        row('Rating', scoreStars(rating), 'mv-num'),
        row('With', companions(movie))),
      h('p', { class: 'mv-review' }, movie.review || ''),
      h('div', { class: 'mv-stub' },
        h('div', { class: 'mv-when mv-silver' },
          h('small', null, want ? 'NOT YET' : '#' + Math.max(1, Number(movie.views) || 1) + '회차'),
          want ? '관람 전' : h('time', { datetime: movie.watched_on }, date)),
        editLink(movie)));
    const back = h('div', { class: 'mv-face mv-back' }, h('div', { class: 'mv-paper' }, tmdbImage(movie.poster, 'mv-tint', 'w185'), sheet));
    const turn = h('button', { type: 'button', class: 'mv-turn' });
    const card = h('article', { class: 'mv-ticket' + (want ? ' is-want' : '') + (movie.poster ? '' : ' no-art') },
      h('div', { class: 'mv-tilt' }, h('div', { class: 'mv-flip' }, front, back)), turn);
    const flip = flipped => {
      card.classList.toggle('is-flipped', flipped);
      front.inert = flipped;
      back.inert = !flipped;
      turn.setAttribute('aria-pressed', String(flipped));
      turn.setAttribute('aria-label', movie.title + (flipped ? ' 티켓 앞면 보기' : ' 티켓 뒷면 보기'));
    };
    turn.addEventListener('click', () => flip(!card.classList.contains('is-flipped')));
    sheet.addEventListener('click', () => { flip(false); turn.focus({ preventScroll: true }); });
    trackTilt(card, true);
    flip(false);
    return card;
  }

  // ── 가로형: 스틸컷 본권 | 절취선 | 반권(날짜·바코드) ──────────
  function wideTicket(movie) {
    const want = movie.status === 'want';
    const rating = Number(movie.rating);
    const code = String(movie.id).padStart(4, '0') + ((movie.watched_on || '').replaceAll('-', '') || '00000000');
    const field = (label, value, cls) => value ? h('div', null, h('dt', null, label), h('dd', { class: cls }, value)) : null;
    const bar = dir => h('div', { class: 'mv-bar mv-bar-' + dir }, barcode(code, dir === 'v'), h('span', null, code));
    const fields = () => h('dl', { class: 'mv-fields' },
      field('Release', movie.release_year, 'mv-num'),
      field('Director', movie.director),
      field('Rating', scoreStars(rating), 'mv-num'),
      field('With', companions(movie)));
    const front = h('div', { class: 'mv-wpaper mv-wfront' },
        tmdbImage(movie.poster, 'mv-tint', 'w185'),
        h('div', { class: 'mv-wmain' },
          tmdbImage(movie.backdrop, 'mv-still', 'w1280'),
          h('div', { class: 'mv-wtitle' }, h('h2', null, movie.title), movie.review ? h('p', null, movie.review) : null),
          fields()),
        h('div', { class: 'mv-wstub' },
          h('div', { class: 'mv-when' },
            want ? h('span', { class: 'mv-flag' }, '보고 싶어요') : h('div', { class: 'mv-year' }, roundChip(movie)),
            want ? h('span', { class: 'mv-md mv-silver mv-md-want' }, '관람 전')
              : h('time', { class: 'mv-md mv-silver', datetime: movie.watched_on }, dotted(movie.watched_on)),
            h('span', { class: 'mv-what' }, want ? 'NOT YET' : Number(movie.views) > 1 ? 'LAST WATCHED' : 'WATCHED')),
          bar('v'), bar('h'), editLink(movie)),
        h('div', { class: 'mv-foil' }));
    // 뒷면: 잘리지 않은 전체 후기 + 정보 (길면 스크롤)
    const back = h('div', { class: 'mv-wpaper mv-wback' },
      tmdbImage(movie.poster, 'mv-tint', 'w185'),
      h('div', { class: 'mv-wsheet' },
        h('div', { class: 'mv-whead' }, h('h3', null, movie.title), editLink(movie)),
        fields(),
        h('p', { class: 'mv-wreview' }, movie.review || '아직 남긴 후기가 없어요.')));
    const turn = h('button', { type: 'button', class: 'mv-wturn' });
    const card = h('article', { class: 'mv-wide' + (want ? ' is-want' : '') },
      h('div', { class: 'mv-wflip' }, front, back), turn);
    const flip = flipped => {
      card.classList.toggle('is-flipped', flipped);
      front.inert = flipped;
      back.inert = !flipped;
      turn.setAttribute('aria-pressed', String(flipped));
      turn.setAttribute('aria-label', movie.title + (flipped ? ' 티켓 앞면 보기' : ' 티켓 상세 보기'));
    };
    turn.addEventListener('click', () => flip(!card.classList.contains('is-flipped')));
    card.addEventListener('click', event => {                     // 티켓 아무 데나 눌러도 뒤집기 (링크 제외)
      if (event.target === turn || event.target.closest('a')) return;
      if (getSelection().toString()) return;                       // 후기 글자 드래그 중이면 무시
      flip(!card.classList.contains('is-flipped'));
    });
    trackTilt(card, false);
    flip(false);
    return card;
  }

  function viewToggle(redraw) {
    const mode = (value, label) => {
      const button = h('button', { type: 'button', class: 'btn mv-view', 'aria-pressed': String(viewMode === value), 'aria-label': label, title: label,
        onclick: () => {
          viewMode = value;
          try { localStorage.setItem('nhMovieView', value); } catch (e) { /* 무시 */ }
          redraw();
        } });
      button.innerHTML = VIEW_ICON[value];                                   // 정적 아이콘 마크업
      return button;
    };
    return h('div', { class: 'mv-views', role: 'group', 'aria-label': '보기 방식' }, mode('grid', '세로형 보기'), mode('wide', '가로형 보기'));
  }

  function credits() {
    return h('footer', { class: 'movie-credits', 'aria-label': '영화 데이터 출처' },
      h('a', { href: 'https://www.themoviedb.org/' },
        h('img', { alt: 'TMDB', width: 88, src: 'https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg',
          onerror: e => e.target.replaceWith(document.createTextNode('TMDB')) })),
      'This product uses the TMDB API but is not endorsed or certified by TMDB.');
  }

  async function list(status, page) {
    const tabs = h('nav', { class: 'movie-controls', 'aria-label': '관람 상태' },
      link(labels.watched, '#/', status === 'watched'), link(labels.want, '#/want', status === 'want'));
    const bar = h('div', { class: 'mv-bar-top' }, tabs);
    const loading = h('p', { class: 'empty' }, '영화 기록을 불러오는 중…');
    view.replaceChildren(bar, loading);
    const { data } = await get('movie_list', { status, page });
    if (!loading.isConnected) return;
    const base = status === 'want' ? '#/want' : '#/watched';
    const tickets = h('div');
    const draw = () => {
      tickets.className = viewMode === 'wide' ? 'mv-rows' : 'mv-grid';
      tickets.replaceChildren(...data.entries.map(viewMode === 'wide' ? wideTicket : portraitTicket));
      bar.replaceChildren(tabs, viewToggle(draw));
    };
    draw();
    loading.replaceWith(
      data.entries.length ? tickets
        : h('p', { class: 'empty' }, status === 'want' ? '보고 싶은 영화가 아직 없어요.' : '관람을 기록한 영화가 아직 없어요.'),
      page > 1 || data.more ? h('nav', { class: 'movie-controls movie-pages', 'aria-label': '목록 페이지' },
        page > 1 ? link('이전', base + '/' + (page - 1)) : null,
        h('span', null, page + '쪽'), data.more ? link('다음', base + '/' + (page + 1)) : null) : h('div', { hidden: true }),
      credits());
  }

  // 가로형 티켓 배경으로 쓸 스틸컷 고르기 (TMDB 영화만)
  function stillPicker(movie) {
    let value = movie.backdrop || '';
    const grid = h('div', { class: 'mv-pick-grid', role: 'radiogroup', 'aria-label': '스틸컷' });
    const note = h('p', { class: 'movie-feedback', role: 'status' }, '스틸컷을 불러오는 중…');
    const mark = () => grid.querySelectorAll('button').forEach(button =>
      button.setAttribute('aria-checked', String(button.dataset.still === value)));
    const choice = (path, label) => {
      const button = h('button', { type: 'button', role: 'radio', class: path ? '' : 'mv-pick-none', 'aria-label': label,
        onclick: () => { value = path; mark(); } }, path ? tmdbImage(path, '', 'w300') : '스틸컷 없이');
      button.dataset.still = path;
      return button;
    };
    (async () => {
      try {
        const { data } = await get('movie_stills', { tmdb_id: movie.tmdb_id });
        const paths = value && !data.includes(value) ? [value, ...data] : data;
        grid.replaceChildren(...paths.map((path, i) => choice(path, '스틸컷 ' + (i + 1))), choice('', '스틸컷 없이'));
        note.textContent = paths.length ? '' : 'TMDB에 등록된 스틸컷이 없어요.';
      } catch (err) {
        grid.replaceChildren(...(value ? [choice(value, '지금 스틸컷')] : []), choice('', '스틸컷 없이'));
        note.textContent = err.message;
      }
      mark();
    })();
    return { el: h('div', { class: 'mv-pick' }, h('span', null, '스틸컷 (가로형 티켓 배경)'), note, grid), get value() { return value; } };
  }

  function entryForm(host, movie, initialStatus, manual = false) {
    const still = !manual && movie.tmdb_id ? stillPicker(movie) : null;
    const state = h('input', { type: 'checkbox', checked: (movie.status || initialStatus) === 'watched' });
    const status = () => state.checked ? 'watched' : 'want';
    const dateRows = h('div', { class: 'movie-date-rows' });
    const dates = () => [...dateRows.querySelectorAll('input')].map(input => input.value).filter(Boolean);
    const addDate = (value = '') => {
      const input = h('input', { class: 'in', type: 'date', value, 'aria-label': '관람 날짜' });
      const row = h('div', { class: 'movie-date-row' }, input, btn('삭제', () => {
        row.remove();
        add.disabled = false;
        add.focus();
      }, 'sm'));
      dateRows.append(row);
      add.disabled = dateRows.childElementCount >= 200;
      return input;
    };
    const add = btn('+ 날짜 추가', () => addDate().focus(), 'sm');
    for (const value of movie.watched_dates?.length ? movie.watched_dates : [movie.watched_on || '']) addDate(value);
    const companions = h('input', { class: 'in', maxlength: 160, value: movie.companions || '', placeholder: '쉼표로 구분 · 예: 지수, 민지' });
    const rate = ratingPicker(movie.rating);
    const review = h('textarea', { class: 'in', maxlength: 300, rows: 3 }, movie.review || '');
    const title = h('input', { class: 'in', required: true, maxlength: 250, value: movie.title || '' });
    const year = h('input', { class: 'in', inputmode: 'numeric', pattern: '[1-9][0-9]{3}', maxlength: 4, value: movie.release_year || '' });
    const director = h('input', { class: 'in', maxlength: 250, value: movie.director || '' });
    const field = (label, control) => h('label', null, h('span', null, label), control);
    const watched = h('div', { class: 'movie-fields' },
      h('div', { class: 'movie-date-group' },
        h('span', null, '관람일'), dateRows, add),
      h('div', { class: 'movie-rating-group' }, h('span', null, '별점'), rate.el),
      field('함께 본 사람', companions), field('짧은 리뷰 (300자까지)', review));
    const feedback = h('p', { role: 'status', class: 'movie-feedback' });
    const submit = h('button', { class: 'btn solid', type: 'submit' }, '저장');
    const del = movie.id ? btn('삭제', async () => {
      if (!confirm('이 영화 기록을 삭제할까요?')) return;
      submit.disabled = del.disabled = true;
      try { await post('movie_delete', { id: Number(movie.id) }); location.hash = '#/' + movie.status; }
      catch (e) { feedback.textContent = e.message; submit.disabled = del.disabled = false; }
    }) : null;
    const form = h('form', { class: 'movie-form' },
      manual ? h('div', { class: 'movie-fields' }, field('영화 제목', title), field('개봉연도', year), field('감독', director))
        : h('div', { class: 'movie-picked' }, poster(movie), h('div', null,
          h('h2', null, movie.title), h('p', { class: 'movie-meta' }, [movie.release_year, movie.director].filter(Boolean).join(' · ')))),
      still ? still.el : null,
      h('label', { class: 'nh-check movie-check' }, state, '관람 완료'), watched, feedback,
      h('div', { class: 'movie-controls' }, submit, link('취소', '#/' + (movie.status || initialStatus)), del));
    state.onchange = () => { watched.hidden = !state.checked; };
    state.onchange();
    form.onsubmit = async e => {
      e.preventDefault();
      if (movie.status === 'watched' && !state.checked &&
          (dates().length || companions.value || rate.value || review.value) &&
          !confirm('보고 싶은 영화로 옮기면 관람일, 동행, 별점, 리뷰가 지워져요. 옮길까요?')) return;
      submit.disabled = true;
      if (del) del.disabled = true;
      feedback.textContent = '저장 중…';
      try {
        const payload = { id: Number(movie.id || 0), tmdb_id: Number(movie.tmdb_id || 0), status: status(),
          watched_dates: dates(), companions: companions.value, rating: rate.value, review: review.value };
        if (manual) Object.assign(payload, { title: title.value, release_year: year.value, director: director.value });
        if (still) payload.backdrop = still.value;
        await post('movie_save', payload);
        location.hash = '#/' + status();
      } catch (err) {
        feedback.textContent = err.message;
        submit.disabled = false;
        if (del) del.disabled = false;
      }
    };
    host.replaceChildren(form);
    return manual ? title : state;
  }

  function search() {
    const query = h('input', { class: 'in', type: 'search', maxlength: 100, required: true, placeholder: '영화 제목', 'aria-label': '영화 제목' });
    const results = h('div', { class: 'movie-list', 'aria-label': '검색 결과' });
    const message = h('p', { role: 'status', class: 'movie-feedback' });
    const editor = h('div');
    const submit = h('button', { type: 'submit', class: 'btn solid' }, 'TMDB 검색');
    const form = h('form', { class: 'movie-search' }, query, submit);
    const openEditor = (movie, manual) => {
      entryForm(editor, movie, 'want', manual).focus({ preventScroll: true });
      editor.scrollIntoView({ block: 'nearest' });
    };
    const manual = btn('직접 입력', () => openEditor({}, true));
    form.onsubmit = async e => {
      e.preventDefault();
      submit.disabled = true;
      results.replaceChildren();
      editor.replaceChildren();
      message.textContent = '영화를 찾는 중…';
      try {
        const { data } = await get('movie_search', { q: query.value.trim() });
        message.textContent = data.length ? '등록할 영화를 선택해 주세요.' : '검색 결과가 없어요.';
        results.replaceChildren(...data.map(movie => h('button', { type: 'button', class: 'movie-result',
          onclick: () => openEditor(movie, false) },
          poster(movie), h('span', null, h('strong', null, movie.title), movie.release_year || '개봉연도 미상'))));
      } catch (err) { message.textContent = err.message; }
      finally { submit.disabled = false; }
    };
    view.replaceChildren(h('div', { class: 'movie-controls' }, link('목록', '#/'), manual),
      form, message, results, editor, credits());
  }

  window.NHMovie = {
    async route(action, value) {
      if (action === 'write' || action === 'edit') {
        if (!S.admin) { location.assign('../admin/'); return; }
        if (action === 'write') { search(); return; }
        const editor = h('div', null, '영화 기록을 불러오는 중…');
        view.replaceChildren(editor, credits());
        const { data } = await get('movie_entry', { id: value });
        if (!editor.isConnected) return;
        entryForm(editor, data, data.status, !data.tmdb_id);
        return;
      }
      await list(action === 'want' ? 'want' : 'watched', Math.max(1, Math.min(1000000, parseInt(value, 10) || 1)));
    }
  };
})();
