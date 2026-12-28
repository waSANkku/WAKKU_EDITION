'use strict';
// 리뷰 입력폼(관리자 전용). 분류 · 작품명 · 표지 · 스포일러 · 별점(0.5점) · 줄거리 및 개요 + 기본 게시판의 본문 입력란(RICH/HTML/PDF).
// board.js의 showEditor(id, ext)에 끼워 넣는 확장이에요. 전역 도우미(h, api, S, API, toast, uploadFile, showEditor, NHFilePicker)를 사용해요.
(() => {
  const field = (label, control, hint) => h('label', { class: 'rv-field' }, h('span', { class: 'rv-label' }, label), control, hint ? h('small', null, hint) : null);
  const input = attrs => h('input', Object.assign({ class: 'rv-in', autocomplete: 'off' }, attrs));
  const seg = (items, current, onPick) => {
    const btns = {};
    const set = k => { for (const x in btns) btns[x].classList.toggle('on', x === k); onPick(k); };
    for (const [k, label] of items) btns[k] = h('button', { type: 'button', class: 'rv-seg' + (k === current ? ' on' : ''), onclick: () => set(k) }, label);
    return h('div', { class: 'rv-segs', role: 'group' }, Object.values(btns));
  };

  // Imgur / ImgBB: 서버가 대신 올려요(API 키는 서버에만 있음). XHR로 진행률을 보여줘요.
  function hostUpload(host) {
    return (file, onProgress) => new Promise((ok, no) => {
      const x = new XMLHttpRequest();
      x.open('POST', `${API}?r=thumb_upload&host=${host}`);
      x.setRequestHeader('X-CSRF-Token', S.csrf);
      x.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(Math.round(e.loaded / e.total * 100)); };
      x.onerror = () => no(new Error('서버에 연결할 수 없어요.'));
      x.onload = () => {
        let d; try { d = JSON.parse(x.responseText); } catch (e) { return no(new Error('서버 응답을 읽을 수 없어요.')); }
        d.success ? ok(d.data) : no(new Error(d.error || '업로드에 실패했어요.'));
      };
      const fd = new FormData(); fd.append('file', file); x.send(fd);
    });
  }

  // 별점 입력: 별마다 왼쪽 절반 = x.5점, 오른쪽 절반 = x+1점. 마우스를 올리면 미리 보여주고, 같은 점수를 다시 누르면 지워져요.
  function ratingInput(initial) {
    let val = initial || 0;
    const wrap = h('div', { class: 'rv-rin', role: 'group', 'aria-label': '별점' }), out = h('output', { class: 'rv-rout' });
    wrap.style.setProperty('--s', '34px');
    const cells = [];
    const paint = v => { cells.forEach((c, i) => c.set(v - i)); out.textContent = v ? v.toFixed(1) + ' / 5' : '평점 없음'; };
    const set = v => { val = v === val ? 0 : v; paint(val); };
    for (let i = 0; i < 5; i++) {
      const s = NHReview.star(); cells.push(s);
      for (const [half, v] of [['l', i + .5], ['r', i + 1]]) {
        s.el.append(h('button', { type: 'button', class: 'rv-half ' + half, 'aria-label': `${v}점`, title: `${v}점`,
          onclick: () => set(v), onmouseenter: () => paint(v), onfocus: () => paint(v), onblur: () => paint(val) }));
      }
      wrap.append(s.el);
    }
    wrap.addEventListener('mouseleave', () => paint(val));
    const clear = h('button', { type: 'button', class: 'rv-clear', onclick: () => { val = 0; paint(0); } }, '지우기');
    paint(val);
    return { el: h('div', { class: 'rv-ratebox' }, wrap, out, clear), get value() { return val; } };
  }

  async function show(id) {
    let cats = [];
    try { cats = (await api('review_cats')).data.map(c => c.name); } catch (e) { /* 목록을 못 불러와도 새 분류 입력은 가능 */ }
    let saved = null, rating = null, getMeta = null, getDraft = null;

    const ext = {
      titleLabel: '작품명',
      load: async () => { saved = (await api('review_post', { query: `&id=${id}` })).data; return saved; },
      collect: () => getMeta(),
      draft: () => getDraft(),
      restore: d => { saved = { ...saved, ...d }; },
      head: title => {
        const p = saved || { category: '', rating: 0, thumb: '', plot: '', spoiler: false };

        // --- 분류: 관리자 페이지에서 만든 목록을 고르고, 없으면 '새 분류 추가'로 바로 등록해요.
        if (p.category && !cats.includes(p.category)) cats.push(p.category);
        const NEW = '__new__';
        const sel = h('select', { class: 'rv-in', 'aria-label': '분류' }, h('option', { value: '' }, '분류를 선택하세요'),
          cats.map(n => h('option', { value: n }, n)), h('option', { value: NEW }, '＋ 새 분류 추가…'));
        const newCat = input({ maxlength: 40, placeholder: '새 분류 이름', 'aria-label': '새 분류 이름' });
        sel.value = p.category || (cats.length ? '' : NEW);
        newCat.hidden = sel.value !== NEW;
        sel.addEventListener('change', () => { newCat.hidden = sel.value !== NEW; if (!newCat.hidden) newCat.focus(); });
        const catValue = () => (sel.value === NEW ? newCat.value.trim() : sel.value);

        // --- 작품명 / 스포일러 / 별점
        title.placeholder = '작품명';
        title.classList.add('rv-title');
        const spoiler = h('input', { type: 'checkbox', checked: !!p.spoiler });
        rating = ratingInput(p.rating);

        // --- 표지(이미지): 외부 링크 / 업로드 / IMGUR / IMGBB
        let thumbUrl = p.thumb || '';
        const prev = h('div', { class: 'rv-cprev' });
        const draw = () => {
          prev.replaceChildren();
          if (!thumbUrl) { prev.append(h('span', null, '표지 미리보기 (2:3)')); return; }
          const img = h('img', { src: thumbUrl, alt: '', referrerpolicy: 'no-referrer' });
          img.addEventListener('error', () => prev.replaceChildren(h('span', { class: 'bad' }, '이미지를 불러올 수 없어요. 주소를 확인해 주세요.')));
          prev.append(img, h('button', { type: 'button', class: 'rv-x', onclick: () => { thumbUrl = ''; link.value = ''; draw(); } }, '제거'));
        };
        const link = input({ type: 'url', placeholder: 'https://… 이미지 주소', value: /^https?:/.test(thumbUrl) ? thumbUrl : '' });
        let lt = 0;
        link.addEventListener('input', () => { clearTimeout(lt); lt = setTimeout(() => { thumbUrl = link.value.trim(); draw(); }, 300); });
        const mk = (up, existing) => NHFilePicker.create({ accept: 'image/*', hint: 'JPG · PNG · GIF · WEBP · 최대 5MB', maxSize: 5 * 1024 * 1024, upload: up,
          existing, onDone: d => { thumbUrl = d.url; draw(); }, onClear: () => { thumbUrl = ''; draw(); } });
        const local = thumbUrl.startsWith('../uploads/');
        const panels = {
          link: h('div', { class: 'rv-src' }, link),
          upload: h('div', { class: 'rv-src' }, mk(uploadFile, local ? '기존 업로드 이미지 유지' : '').el),
          imgur: h('div', { class: 'rv-src' }, mk(hostUpload('imgur')).el, h('small', null, 'IMGUR 키는 관리자 → 사이트 설정 → API 키에서 등록해요.')),
          imgbb: h('div', { class: 'rv-src' }, mk(hostUpload('imgbb')).el, h('small', null, 'IMGBB 키는 관리자 → 사이트 설정 → API 키에서 등록해요.'))
        };
        const showSrc = k => { for (const x in panels) panels[x].hidden = x !== k; };
        const srcSeg = seg([['link', '외부 링크'], ['upload', '업로드'], ['imgur', 'IMGUR'], ['imgbb', 'IMGBB']], local ? 'upload' : 'link', showSrc);
        showSrc(local ? 'upload' : 'link'); draw();

        // --- 줄거리 및 개요
        const plot = h('textarea', { class: 'rv-in', maxlength: 5000, rows: 7, placeholder: '줄거리 및 개요 (선택) — 리뷰 위에 표시돼요.' });
        plot.value = p.plot || '';

        getMeta = () => {
          const c = catValue();
          if (!c) { toast('분류를 선택해 주세요.', true); (sel.value === NEW ? newCat : sel).focus(); return null; }
          return { category: c, rating: rating.value, plot: plot.value.trim(), thumb: thumbUrl, spoiler: spoiler.checked };
        };

        getDraft = () => ({ category: catValue(), rating: rating.value, plot: plot.value, thumb: thumbUrl, spoiler: spoiler.checked });

        const box = (num, name, ...kids) => h('fieldset', { class: 'rv-sec-f' }, h('legend', null, h('i', null, num), name), kids);
        return [
          h('h2', { class: 'rv-formtitle' }, id ? '리뷰 수정' : '새 리뷰'),
          box('01', '작품 정보',
            field('분류', h('div', { class: 'rv-catbox' }, sel, newCat), '분류 목록은 관리자 → 콘텐츠에서 일괄 추가·수정해요. 여기서 새 분류를 바로 추가할 수도 있어요.'),
            field('작품명', title),
            h('label', { class: 'rv-check' }, spoiler, h('span', null, '스포일러 포함 (줄거리와 리뷰를 가려요 · 관리자에게는 보여요)')),
            field('평점', rating.el, '별의 왼쪽 절반은 0.5점, 오른쪽 절반은 1점이에요. 같은 점수를 다시 누르면 지워져요.')),
          box('02', '표지', srcSeg, panels.link, panels.upload, panels.imgur, panels.imgbb, prev),
          box('03', '줄거리 및 개요', field('줄거리 및 개요', plot, '줄바꿈이 그대로 표시돼요. 최대 5000자.')),
          h('p', { class: 'rv-bodyhead' }, h('i', null, '04'), '리뷰 내용')
        ];
      }
    };
    return showEditor(id, ext);
  }

  window.NHReviewEditor = { show };
})();
