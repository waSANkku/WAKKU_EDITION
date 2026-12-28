'use strict';
// TRPG 세션 로그 입력폼(관리자 전용). 룰·시나리오·캠페인·라이터·GM·PC·날짜·썸네일·본문(HTML 코드 / TXT 첨부)·세션룸·비밀번호.
// board.js의 전역 도우미(h, api, S, view, toast, liveFrame, uploadFile, NHCode, NHFilePicker, NHResize)를 사용해요.
(() => {
  const field = (label, control, hint, cls) => h('label', { class: 'tp-field ' + (cls || '') }, h('span', { class: 'tp-label' }, label), control, hint ? h('small', null, hint) : null);
  const input = (attrs) => h('input', Object.assign({ class: 'tp-in', autocomplete: 'off' }, attrs));
  const seg = (items, current, onPick) => {
    const btns = {};
    const set = k => { for (const x in btns) btns[x].classList.toggle('on', x === k); onPick(k); };
    for (const [k, label] of items) btns[k] = h('button', { type: 'button', class: 'tp-seg' + (k === current ? ' on' : ''), onclick: () => set(k) }, label);
    return { el: h('div', { class: 'tp-segs', role: 'tablist' }, Object.values(btns)), set };
  };

  // PC 이름 칩 입력: Enter / 쉼표로 추가, Backspace로 마지막 삭제
  function chipInput(initial) {
    const list = [...initial];
    const wrap = h('div', { class: 'tp-chipin' });
    const field = h('input', { placeholder: list.length ? '' : 'PC 이름 입력 후 Enter', maxlength: 40, 'aria-label': 'PC 이름' });
    const draw = () => {
      field.placeholder = list.length ? '' : 'PC 이름 입력 후 Enter';
      wrap.replaceChildren(...list.map((n, i) => h('span', { class: 'tp-tag' }, n, h('button', { type: 'button', 'aria-label': n + ' 삭제', onclick: () => { list.splice(i, 1); draw(); } }, '×'))), field);
    };
    const add = focus => {
      for (const part of field.value.split(',')) { const t = part.trim(); if (t && !list.includes(t) && list.length < 12) list.push(t); }
      field.value = ''; draw(); if (focus) field.focus();
    };
    field.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(true); }
      else if (e.key === 'Backspace' && !field.value && list.length) { list.pop(); draw(); field.focus(); }
    });
    field.addEventListener('blur', () => { if (field.value.trim()) add(false); });
    draw();
    return { el: wrap, get value() { if (field.value.trim()) add(false); return [...list]; },
      get peek() { return [...list, field.value.trim()].filter(Boolean); } };   // 임시저장용: 입력 중인 칸을 건드리지 않고 읽기만 해요
  }

  // Imgur / ImgBB: 서버가 대신 올려요(API 키는 서버 설정에만 있음). XHR로 진행률 표시.
  function hostUpload(host) {
    return (file, onProgress) => new Promise((ok, no) => {
      const x = new XMLHttpRequest();
      x.open('POST', `${API}?r=thumb_upload&host=${host}&board=${encodeURIComponent(BOARD)}`);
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

  // TXT 첨부: UTF-8 우선, 아니면 한국어 윈도우 기본 인코딩(EUC-KR/CP949)으로 읽어요.
  async function readTxt(file) {
    const buf = await file.arrayBuffer();
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { text = new TextDecoder('euc-kr').decode(buf); }
    return { name: file.name, text };
  }

  // 썸네일 입력(외부 링크 / 업로드 / IMGUR / IMGBB + 미리보기). 글 입력폼과 캠페인 설정이 같이 써요.
  // initialPos = 보일 위치 "가로%,세로%,확대%". 미리보기를 끌거나 슬라이더로 바꿔요. 새 이미지를 고르면 가운데로 돌아가요.
  function thumbPicker(initial, initialPos, place) {
    initial = initial || '';
    let thumbUrl = initial;
    const start = /^(\d+),(\d+),(\d+)$/.exec(initialPos || '');
    const pos = start ? { x: +start[1], y: +start[2], z: +start[3] } : { x: 50, y: 50, z: 100 };
    const posText = () => `${pos.x},${pos.y},${pos.z}`;
    const prev = h('div', { class: 'tp-tprev' }), wide = h('div', { class: 'tp-tprev wide' });
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));
    const slider = (key, label, min, max) => {
      const out = h('output', null), el = h('input', { type: 'range', min, max, step: 1, 'aria-label': `썸네일 ${label}`, oninput: () => { pos[key] = +el.value; paint(); } });
      return { key, el, out, row: h('label', null, h('span', null, label), el, out) };
    };
    const sliders = [slider('x', '가로 위치', 0, 100), slider('y', '세로 위치', 0, 100), slider('z', '확대', 100, 300)];
    const paint = () => {
      for (const box of [prev, wide]) { const img = box.querySelector('img'); if (img) place(img, posText()); }
      for (const s of sliders) { s.el.value = pos[s.key]; s.out.textContent = pos[s.key] + '%'; }
    };
    const center = () => { pos.x = pos.y = 50; pos.z = 100; paint(); };
    const posBox = h('div', { class: 'tp-tpos' }, h('div', { class: 'tp-tprevs' }, h('figure', null, prev, h('figcaption', null, '기본 (16:9)')), h('figure', null, wide, h('figcaption', null, '와이드 보기 (21:9)'))),
      h('div', { class: 'tp-tctl' }, sliders.map(s => s.row), h('button', { type: 'button', class: 'btn sm', onclick: center }, '가운데로'), h('small', null, '미리보기를 끌어서 보일 위치를 맞추세요. 원본 이미지는 잘리지 않아요.')));
    // 끌기: 이미지가 칸 밖으로 넘치는 길이만큼만 움직여요. 넘치지 않는 방향은 확대해야 움직여요.
    for (const box of [prev, wide]) {
      let drag = null;
      box.addEventListener('pointerdown', e => {
        const img = box.querySelector('img');
        if (!img || !img.naturalWidth || e.button || e.target.closest('button')) return;
        const w = box.clientWidth, hh = box.clientHeight, k = Math.max(w / img.naturalWidth, hh / img.naturalHeight) * pos.z / 100;
        drag = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y, ox: img.naturalWidth * k - w, oy: img.naturalHeight * k - hh };
        box.setPointerCapture(e.pointerId); box.classList.add('drag'); e.preventDefault();
      });
      box.addEventListener('pointermove', e => {
        if (!drag) return;
        if (drag.ox > 1) pos.x = clamp(drag.x - (e.clientX - drag.px) / drag.ox * 100, 0, 100);
        if (drag.oy > 1) pos.y = clamp(drag.y - (e.clientY - drag.py) / drag.oy * 100, 0, 100);
        paint();
      });
      for (const t of ['pointerup', 'pointercancel']) box.addEventListener(t, () => { drag = null; box.classList.remove('drag'); });
    }
    const drawThumb = () => {
      prev.replaceChildren(); wide.replaceChildren();
      posBox.classList.toggle('empty', !thumbUrl);
      if (!thumbUrl) { prev.append(h('span', null, '썸네일 미리보기 (16:9)')); return; }
      const mkImg = () => h('img', { src: thumbUrl, alt: '', referrerpolicy: 'no-referrer', draggable: 'false' });
      const img = mkImg(); wide.append(mkImg());
      img.addEventListener('error', () => { posBox.classList.add('empty'); prev.replaceChildren(h('span', { class: 'bad' }, '이미지를 불러올 수 없어요. 주소를 확인해 주세요.')); });
      prev.append(img, h('button', { type: 'button', class: 'tp-x', onclick: () => { thumbUrl = ''; link.value = ''; drawThumb(); } }, '제거'));
      paint();
    };
    const setThumb = url => { if (url !== thumbUrl) { thumbUrl = url; pos.x = pos.y = 50; pos.z = 100; } drawThumb(); };
    const link = input({ type: 'url', placeholder: 'https://… 이미지 주소', value: /^https?:/.test(initial) ? initial : '' });
    let lt = 0;
    link.addEventListener('input', () => { clearTimeout(lt); lt = setTimeout(() => setThumb(link.value.trim()), 300); });
    const mk = (up, existing) => NHFilePicker.create({ accept: 'image/*', hint: 'JPG · PNG · GIF · WEBP · 최대 5MB', maxSize: 5 * 1024 * 1024, upload: up,
      existing, onDone: d => setThumb(d.url), onClear: () => setThumb('') });
    const local = initial.startsWith('../uploads/');
    const srcPanels = {
      link: h('div', { class: 'tp-src' }, link),
      upload: h('div', { class: 'tp-src' }, mk(uploadFile, local ? '기존 업로드 이미지 유지' : '').el),
      imgur: h('div', { class: 'tp-src' }, mk(hostUpload('imgur')).el, h('small', null, 'IMGUR 키는 관리자 → 사이트 설정 → API 키에서 등록해요.')),
      imgbb: h('div', { class: 'tp-src' }, mk(hostUpload('imgbb')).el, h('small', null, 'IMGBB 키는 관리자 → 사이트 설정 → API 키에서 등록해요.'))
    };
    const showSrc = k => { for (const x in srcPanels) srcPanels[x].hidden = x !== k; };
    const srcSeg = seg([['link', '외부 링크'], ['upload', '업로드'], ['imgur', 'IMGUR'], ['imgbb', 'IMGBB']], local ? 'upload' : 'link', showSrc);
    showSrc(local ? 'upload' : 'link'); drawThumb();
    return { els: [srcSeg.el, srcPanels.link, srcPanels.upload, srcPanels.imgur, srcPanels.imgbb, posBox], get value() { return thumbUrl; }, get pos() { return thumbUrl ? posText() : ''; } };
  }

  // 캠페인 설정: 대표 썸네일과 소개. 둘 다 비우면 예전처럼 회차 글에서 자동으로 골라요.
  async function campaign(name, ctx) {
    const { data: all } = await api('trpg_campaigns');
    const cur = all.find(c => c.name === name) || { thumb: '', synopsis: '' };
    const thumbPick = thumbPicker(cur.thumb, cur.thumb_pos, ctx.placeThumb);
    const synopsis = h('textarea', { class: 'tp-in', maxlength: 1500, rows: 6, placeholder: '캠페인 소개 (선택) — 비워두면 회차 글의 개요를 보여줘요.' });
    synopsis.value = cur.synopsis || '';
    const save = async () => {
      try {
        await api('trpg_campaign_save', { method: 'POST', json: { name, thumb: thumbPick.value, thumb_pos: thumbPick.pos, synopsis: synopsis.value.trim() } });
        toast('캠페인 설정을 저장했어요.'); location.replace(`#/campaign/${encodeURIComponent(name)}`);
      } catch (e) { toast(e.message, true); }
    };
    const section = (num, label, ...kids) => h('fieldset', { class: 'tp-sec' }, h('legend', null, h('i', null, num), label), kids);
    view.replaceChildren(h('div', { class: 'paper tp-paper' }, h('form', { class: 'editor tp-form', onsubmit: e => { e.preventDefault(); save(); } },
      h('h2', { class: 'tp-formtitle' }, '캠페인 설정'),
      h('p', { class: 'tp-note' }, `캠페인: ${name}`),
      section('01', '대표 썸네일', ...thumbPick.els, h('small', null, '목록 카드와 캠페인 페이지 표지에 쓰여요. 비우면 회차 글의 썸네일 중에서 자동으로 골라요.')),
      section('02', '캠페인 소개', synopsis),
      h('div', { class: 'ed-actions' }, h('a', { class: 'btn', href: `#/campaign/${encodeURIComponent(name)}` }, 'CANCEL'),
        h('button', { class: 'btn solid', type: 'submit' }, 'SAVE')))));
  }

  async function show(id, ctx) {
    let post = { title: '', body: '', rule: '', campaign: '', writer: '', gm: '', pcs: [], date_start: '', date_end: '', thumb: '', session_url: '', has_password: false };
    if (id) post = (await api('trpg_post', { query: `&id=${id}` })).data;
    const draft = await NHDraft.open(id, post.updated_at);
    const stored = post;   // 서버에 저장된 글. 임시본을 이어 써도 본문 저장 위치 안내는 이 값으로 보여줘요
    if (draft.data) post = { ...post, ...draft.data };
    const known = await ctx.load(true).catch(() => []);
    const uniq = f => [...new Set(known.map(f).filter(Boolean))];

    // --- 기본 정보
    // 룰 종류: 관리자 페이지에서 일괄 등록한 목록을 select로 고르고, 없으면 '새 룰 추가'로 바로 등록해요.
    let ruleList = [];
    try { ruleList = (await api('trpg_rules')).data.map(r => r.name); } catch (e) { /* 목록을 못 불러와도 새 룰 입력은 가능 */ }
    if (post.rule && !ruleList.includes(post.rule)) ruleList.push(post.rule);
    const NEW_RULE = '__new__';
    const ruleSel = h('select', { class: 'tp-in', 'aria-label': '룰 종류' }, h('option', { value: '' }, '룰을 선택하세요'),
      ruleList.map(n => h('option', { value: n }, n)), h('option', { value: NEW_RULE }, '＋ 새 룰 추가…'));
    const ruleNew = input({ maxlength: 40, placeholder: '새 룰 이름', 'aria-label': '새 룰 이름' });
    ruleSel.value = post.rule || (ruleList.length ? '' : NEW_RULE);
    ruleNew.hidden = ruleSel.value !== NEW_RULE;
    ruleSel.addEventListener('change', () => { ruleNew.hidden = ruleSel.value !== NEW_RULE; if (!ruleNew.hidden) ruleNew.focus(); });
    const rule = h('div', { class: 'tp-rulebox' }, ruleSel, ruleNew);
    const ruleValue = () => (ruleSel.value === NEW_RULE ? ruleNew.value.trim() : ruleSel.value);
    // 캠페인(연작)이면 위 칸이 "캠페인 명"(같은 이름끼리 묶음)이 되고, 이 글의 시나리오 명은 아래 "연작 이름"에 적어요. 아니면 시나리오 명 한 칸이에요.
    const title = input({ class: 'tp-in big', maxlength: 200, placeholder: '시나리오 명', value: post.campaign ? '' : post.title });
    const synopsis = h('textarea', { class: 'tp-in', maxlength: 1500, rows: 5, placeholder: '시나리오 개요 (선택) — 상세 화면 상단에 표시돼요.' });
    synopsis.value = post.synopsis || '';
    // 스포일러는 시나리오 명 / 썸네일 / 개요를 따로 골라요. 방문자·관리자 모두 블러로 가려지고, 상세 화면에서 SPOILER 뱃지를 누르면 보여요.
    const spoiler = h('input', { type: 'checkbox', checked: !!post.spoiler });
    const spoilerThumb = h('input', { type: 'checkbox', checked: !!post.spoiler_thumb });
    const spoilerSyn = h('input', { type: 'checkbox', checked: !!post.spoiler_syn });
    const spoilBox = h('div', { class: 'tp-spoils' }, h('span', { class: 'tp-label' }, '스포일러 가리기 (연작 회차도 같아요)'),
      h('div', { class: 'tp-spoilrow' },
        h('label', { class: 'tp-check' }, spoiler, h('span', null, '시나리오 명')),
        h('label', { class: 'tp-check' }, spoilerThumb, h('span', null, '썸네일')),
        h('label', { class: 'tp-check' }, spoilerSyn, h('span', null, '개요'))));
    const isCamp = h('input', { type: 'checkbox', checked: !!post.campaign });
    const camp = input({ class: 'tp-in big', list: 'tp-camps', maxlength: 80, placeholder: '캠페인 명 (같은 이름끼리 묶여요)', value: post.campaign });
    const camps = h('datalist', { id: 'tp-camps' }, uniq(p => p.campaign).map(r => h('option', { value: r })));
    const part = input({ maxlength: 200, placeholder: '이 부의 시나리오 명', value: post.campaign ? post.title : '' });
    const epNo = input({ type: 'number', min: 1, max: 9999, step: 1, inputmode: 'numeric', value: post.ep_no || '' });
    const nextEp = () => {   // 같은 캠페인의 다음 부 번호를 안내로 보여줘요 (이 글 제외)
      const eps = known.filter(p => p.campaign && p.campaign === camp.value.trim() && String(p.id) !== String(id));
      return eps.length ? Math.max(eps.length, ...eps.map(p => p.ep_no || 0)) + 1 : 1;
    };
    const syncEp = () => { epNo.placeholder = `예: ${nextEp()}`; };
    camp.addEventListener('input', syncEp); syncEp();
    const titleField = field('시나리오 명', title);
    const campField = field('캠페인 명', camp, '같은 캠페인 명으로 저장한 글끼리 한 묶음이 돼요. 기존 캠페인은 목록에서 골라도 돼요.');
    const partBox = h('div', { class: 'tp-grid2 tp-part' }, field('연작 이름', part, '이 글(부)의 시나리오 명이에요. 회차 목록에 이 이름으로 보여요.'),
      field('부', epNo, '몇 번째 부인지 숫자로. 비워두면 시작 날짜 순서로 매겨져요.'));
    const campBox = h('label', { class: 'tp-check' }, isCamp, h('span', null, '캠페인 (연작으로 묶기)'));
    const syncCamp = () => {
      const on = isCamp.checked;
      if (on && !part.value && title.value) part.value = title.value;          // 이름은 옮겨 가요
      if (!on && !title.value && part.value) title.value = part.value;
      titleField.hidden = on; campField.hidden = partBox.hidden = !on;
      if (on && !camp.value) camp.focus();
    };
    isCamp.addEventListener('change', syncCamp);
    titleField.hidden = isCamp.checked; campField.hidden = partBox.hidden = !isCamp.checked;
    const writer = input({ maxlength: 80, placeholder: '라이터', value: post.writer });
    const gm = input({ maxlength: 80, placeholder: 'GM', value: post.gm });
    const pcs = chipInput(post.pcs);
    const d1 = input({ type: 'date', value: post.date_start }), d2 = input({ type: 'date', value: post.date_end, min: post.date_start || null });
    d1.addEventListener('change', () => { d2.min = d1.value; if (d2.value && d2.value < d1.value) d2.value = d1.value; });

    // --- 썸네일
    const thumbPick = thumbPicker(post.thumb, post.thumb_pos, ctx.placeThumb);

    // --- 본문: HTML 코드 입력 / TXT 첨부 (내용은 둘 다 HTML)
    // 큰 로그(가져온 글은 수 MB)는 코드 에디터·미리보기를 열 때 브라우저가 한참 멈춰요. 클 때는 누를 때까지 열지 않고, 본문은 그대로 저장돼요.
    const BIG = 300000, wasFile = post.body_src === 'file';
    let htmlSrc = post.body, code = null, timer = 0, opened = htmlSrc.length <= BIG;
    let rich = null, richSource = null, richDirty = false, bodyKind = 'code', switching = false;
    const richHost = h('div', { class: 'ed-rich' });
    const live = liveFrame(false), txtLive = liveFrame(false);
    const codeHost = h('div', { class: 'ed-code' }), prevHost = h('div', { class: 'ed-prev' }, live.el);
    const split = h('div', { class: 'ed-split mode-split' }, codeHost, prevHost);
    const mb = n => (n / 1048576).toFixed(1) + 'MB';
    const bigNote = h('div', { class: 'tp-bignote' },
      h('p', null, `본문이 커서(${mb(htmlSrc.length)}) 편집기와 미리보기를 자동으로 열지 않았어요. 건드리지 않으면 본문은 그대로 저장돼요.`),
      h('button', { type: 'button', class: 'btn', onclick: () => { opened = true; showBody('code'); } }, '코드 편집기·미리보기 열기 (느릴 수 있어요)'));
    const txtPrev = h('div', { class: 'tp-txtprev' }, txtLive.el);
    // 저장 위치: '파일 첨부' 탭에서 저장하면 서버 파일로, RICH·코드 탭에서 저장하면 DB로 들어가요.
    const txtNote = h('small', null, !stored.body ? '첨부한 내용은 DB가 아니라 서버의 비공개 파일로 저장돼요. 용량이 큰 로그에 좋아요.'
      : stored.body_src === 'file' ? `지금 본문(${mb(stored.body.length)})은 파일로 저장돼 있어요. 새 파일을 고르면 교체되고, 그대로 저장하면 유지돼요.`
        : `지금 본문(${mb(stored.body.length)})은 DB에 저장돼 있어요. 이 탭에서 저장하면 파일로 옮겨져요(다시 첨부하지 않아도 돼요).`);
    const txtPicker = NHFilePicker.create({
      accept: '.txt,text/plain', hint: 'TXT · 내용은 HTML · 최대 12MB', maxSize: 12 * 1024 * 1024, upload: readTxt,
      onDone: d => { htmlSrc = d.text; if (htmlSrc.length <= BIG) { txtLive.set(htmlSrc); txtPrev.hidden = false; } if (code) code.setValue(htmlSrc); },
      onClear: () => { htmlSrc = ''; txtPrev.hidden = true; if (code) code.setValue(''); }
    });
    txtPrev.hidden = true;
    const bodyPanels = {
      rich: h('div', { class: 'tp-src' }, h('small', null, '복잡한 HTML 서식은 리치 편집 시 단순해질 수 있어요.'), richHost),
      code: h('div', { class: 'tp-src' }, bigNote, split, NHResize.attach(split, { min: 280, key: 'nhEdHtml', onResize: () => { if (code) code.refresh(); } })),
      txt: h('div', { class: 'tp-src' }, txtNote, txtPicker.el, txtPrev)
    };
    async function showBody(k) {
      if (switching) return;
      if (k === 'rich' && htmlSrc.length > BIG) { toast('큰 세션 로그는 HTML 코드 또는 TXT로 편집해 주세요.', true); bodySeg.set(bodyKind); return; }
      switching = true;
      try {
      if (bodyKind === 'rich' && rich && richDirty) { htmlSrc = rich.isEmpty() ? '' : rich.getHTML(); richSource = htmlSrc; richDirty = false; }
      bodyKind = k;
      for (const x in bodyPanels) bodyPanels[x].hidden = x !== k;
      if (k === 'rich') {
        if (!rich) {
          rich = await NHRich.create(richHost, { html: htmlSrc, pickImage });
          richSource = htmlSrc;
          rich.quill.on('text-change', (_d, _o, source) => { if (source === 'user') richDirty = true; });
          richHost.append(NHResize.attach(rich.quill.container, { min: 260, key: 'nhTrpgRich' }));
        }
        if (richSource !== htmlSrc) { rich.quill.clipboard.dangerouslyPasteHTML(htmlSrc); rich.quill.history.clear(); richSource = htmlSrc; richDirty = false; }
      }
      if (k === 'code') { bigNote.hidden = opened; split.hidden = !opened; if (!opened) return; }
      if (k === 'code' && !code) {
        codeHost.append(h('div', { class: 'ed-loading' }, '코드 에디터를 불러오는 중…'));
        try {
          code = await NHCode.create(codeHost, { value: htmlSrc, onChange: v => { htmlSrc = v; clearTimeout(timer); timer = setTimeout(() => live.set(v), v.length > BIG ? 2000 : 350); } });
          const ld = codeHost.querySelector('.ed-loading'); if (ld) ld.remove();
          live.set(htmlSrc);
        } catch (e) { codeHost.textContent = '코드 에디터를 불러오지 못했어요. 네트워크를 확인하거나 TXT 첨부를 쓰세요.'; }
      }
      if (k === 'code' && code) { if (code.getValue() !== htmlSrc) code.setValue(htmlSrc); code.refresh(); clearTimeout(timer); live.set(htmlSrc); }
      if (k === 'txt' && htmlSrc && htmlSrc.length <= BIG) { txtLive.set(htmlSrc); txtPrev.hidden = false; }
      } catch (e) { toast('편집기를 불러오지 못했어요. 다른 입력 탭을 사용해 주세요.', true); }
      finally { switching = false; }
    }
    const bodySeg = seg([['rich', 'RICH'], ['code', 'HTML 코드 입력'], ['txt', 'TXT 파일 첨부']], wasFile ? 'txt' : 'code', showBody);

    // --- 세션룸 / 비밀번호
    const session = input({ type: 'url', maxlength: 2048, placeholder: 'https://… (선택)', value: post.session_url });
    // 비밀번호는 중요하지 않은 용도라 관리자 편집폼에 현재 값을 그대로 보여줘요(평문 저장).
    const pw = input({ type: 'text', maxlength: 72, autocomplete: 'off', placeholder: post.has_password && !post.password ? '기존 비밀번호 유지 (표시 불가) · 바꾸려면 입력' : '비워두면 공개', value: post.password || '' });
    const clearPw = h('input', { type: 'checkbox' });
    const pwExtra = post.has_password ? h('label', { class: 'tp-check' }, clearPw, h('span', null, '비밀번호 해제 (공개로 전환)')) : null;

    // --- 카피라이트(선택). 공용 파일(assets/credits.js)이 없으면 칸을 숨기고, 저장된 내용은 건드리지 않아요.
    const credits = window.NHCredits ? NHCredits.field(post.credits, { input: 'tp-in', remove: 'btn sm', add: 'btn sm', examples: ['썸네일, 시나리오', '@artist'] }) : null;

    const save = async () => {
      if (switching) { toast('에디터가 준비된 뒤 저장해 주세요.', true); return; }
      if (bodyKind === 'rich' && rich && richDirty) htmlSrc = rich.isEmpty() ? '' : rich.getHTML();
      const t = (isCamp.checked ? part : title).value.trim(), r = ruleValue();
      if (!r) { toast('룰 종류를 선택해 주세요.', true); (ruleSel.value === NEW_RULE ? ruleNew : ruleSel).focus(); return; }
      if (isCamp.checked && !camp.value.trim()) { toast('캠페인 명을 입력해 주세요.', true); camp.focus(); return; }
      if (!t) { toast(isCamp.checked ? '연작 이름(이 부의 시나리오 명)을 입력해 주세요.' : '시나리오 명을 입력해 주세요.', true); (isCamp.checked ? part : title).focus(); return; }
      if (!htmlSrc.trim()) { toast('본문(HTML 코드 또는 TXT 파일)이 비어 있어요.', true); return; }
      const json = { id: id || 0, title: t, spoiler: spoiler.checked, spoiler_thumb: spoilerThumb.checked, spoiler_syn: spoilerSyn.checked, synopsis: synopsis.value.trim(), rule: r, is_campaign: isCamp.checked, campaign: camp.value.trim(), ep_no: isCamp.checked ? parseInt(epNo.value, 10) || 0 : 0, writer: writer.value.trim(), gm: gm.value.trim(),
        pcs: pcs.value, date_start: d1.value, date_end: d2.value, thumb: thumbPick.value, thumb_pos: thumbPick.pos, session_url: session.value.trim(), body: htmlSrc, body_src: bodyKind === 'txt' ? 'file' : 'code',
        password: pw.value, clear_password: clearPw.checked || (!!post.password && pw.value === '') };
      if (credits) json.credits = credits.value;
      try {
        const { data } = await api('trpg_save', { method: 'POST', json });
        await draft.clear();
        toast('저장했어요.'); location.replace(`#/post/${data.id}`);   // 입력폼이 기록에 남지 않게 바꿔요
      } catch (e) { toast(e.message, true); }
    };

    const section = (num, name, ...kids) => h('fieldset', { class: 'tp-sec' }, h('legend', null, h('i', null, num), name), kids);
    view.replaceChildren(h('div', { class: 'paper tp-paper' }, h('form', { class: 'editor tp-form', onsubmit: e => { e.preventDefault(); save(); } },
      h('h2', { class: 'tp-formtitle' }, id ? '세션 로그 수정' : '새 세션 로그'),
      post.pw_lost ? h('p', { class: 'tp-note' }, '비밀번호는 임시저장하지 않아요. 바꾸던 비밀번호가 있었다면 아래 06에서 다시 입력해 주세요.') : null,
      section('01', '기본 정보', camps,
        h('div', { class: 'tp-grid2' }, field('룰 종류', rule, '룰 목록은 관리자 → 콘텐츠에서 일괄 추가·수정해요. 여기서 새 룰을 바로 추가할 수도 있어요.')),
        campBox, titleField, campField, partBox, spoilBox, field('시나리오 개요', synopsis, '줄바꿈이 그대로 표시돼요. 최대 1500자.')),
      section('02', '참여자', h('div', { class: 'tp-grid2' }, field('라이터', writer), field('GM', gm)), field('PC', pcs.el, 'Enter 또는 쉼표(,)로 추가해요.')),
      section('03', '진행 날짜', h('div', { class: 'tp-grid2' }, field('시작', d1), field('종료', d2, '하루짜리면 비워두세요.'))),
      section('04', '썸네일', ...thumbPick.els),
      section('05', '본문', bodySeg.el, bodyPanels.rich, bodyPanels.code, bodyPanels.txt),
      section('06', '세션룸 · 공개 설정', field('세션룸 URL', session), field('비밀번호', pw, '설정하면 관리자 외에는 비밀번호를 입력해야 글을 볼 수 있어요. 지우면 공개로 바뀌어요.'), pwExtra),
      credits ? section('07', '카피라이트 (선택)', h('div', { class: 'tp-src' }, h('small', null, '썸네일·시나리오·로그 디자인 등의 저작권을 적어요. 글 상단에 표시되고, 비워 두면 나오지 않아요.')), credits.el) : null,
      h('div', { class: 'ed-actions' }, h('a', { class: 'btn', href: id ? `#/post/${id}` : '#/' }, 'CANCEL'), draft.status,
        h('button', { class: 'btn solid', type: 'submit' }, 'SAVE')))));
    showBody(wasFile ? 'txt' : 'code');   // 본문 파일이 없어진 글(body_missing)도 body_src가 file이에요
    draft.watch(() => ({
      title: (isCamp.checked ? part : title).value, campaign: isCamp.checked ? camp.value : '', rule: ruleValue(), ep_no: epNo.value,
      spoiler: spoiler.checked, spoiler_thumb: spoilerThumb.checked, spoiler_syn: spoilerSyn.checked, synopsis: synopsis.value,
      writer: writer.value, gm: gm.value, pcs: pcs.peek, date_start: d1.value, date_end: d2.value, thumb: thumbPick.value, thumb_pos: thumbPick.pos,
      session_url: session.value, ...(credits ? { credits: credits.value } : {}),
      body: (bodyKind === 'rich' && rich && richDirty ? rich.getHTML() : htmlSrc).replace(/\r\n?/g, '\n'), body_src: bodyKind === 'txt' ? 'file' : 'code',
      pw_lost: pw.value !== (post.password || '') || (!!post.pw_lost && !pw.value)   // 비밀번호 자체는 저장하지 않아요
    }));
  }

  window.NHTrpgEditor = { show, campaign };
})();
