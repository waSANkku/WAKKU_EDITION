'use strict';
// 뮤직 플레이어: 왼쪽 ♪ 탭 → LP판 + 플레이리스트 패널. 유튜브 IFrame API로 재생해요.
// 껍데기(index.php)에서 돌기 때문에 페이지를 옮겨도 끊기지 않고, 새로고침에 대비해 곡·위치·옵션은 localStorage에 저장해요.
(() => {
  const root = window.WakkuRoot, KEY = 'wakku-music';
  const studioPreview = window.WakkuBoot?.musicPreview === true;
  function contrastInk(sitePoint) {
    const [r, g, b] = sitePoint.slice(1).match(/../g).map(hex => {
      const s = parseInt(hex, 16) / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b >= 0.179 ? '#000' : '#fff';
  }
  const api = (r, opt) => fetch(new URL('api/index.php?r=' + r, root), { credentials: 'same-origin', ...opt }).then(x => x.json()).then(o => { if (!o.success) throw new Error(o.error); return o.data; });
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  // pl: 재생 중인 플레이리스트, i: 그 안의 곡. repeat: off | all | one
  const S = { pl: 0, i: 0, t: 0, playing: !studioPreview, shuffle: false, repeat: 'all', open: studioPreview, ...(studioPreview ? {} : load()) };
  const save = () => { if (!studioPreview) try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 저장 불가 */ } };
  let pls = [], view = 0, admin = null, yt = null, ready = false, apiReady = false, editing = null, isPlaying = false, retried = null, skin = 'lp';   // view: 패널에서 보고 있는 플레이리스트
  let loadingTrack = false;
  const songs = n => (pls[n] || { items: [] }).items;
  const cur = () => songs(S.pl)[S.i];
  function siteDefault() {
    const explicit = pls.findIndex(p => p.default && p.items.length);
    return explicit >= 0 ? explicit : pls.findIndex(p => p.items.length);
  }

  const parseId = s => { s = s.trim(); if (/^[\w-]{11}$/.test(s)) return s; try { const u = new URL(s); return u.hostname === 'youtu.be' ? u.pathname.slice(1, 12) : u.searchParams.get('v') || (u.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{11})/) || [])[1] || ''; } catch (e) { return ''; } };
  const thumb = it => it.thumb ? new URL(it.thumb, root).href : 'https://i.ytimg.com/vi/' + it.id + '/hqdefault.jpg';
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' });
  const ico = n => '<i class="fa-solid fa-' + n + '"></i>';   // Font Awesome 아이콘. btn 글자가 '@이름'이면 아이콘으로 그려요
  const setBtn = (b, text) => { if (text[0] === '@') b.innerHTML = ico(text.slice(1)); else b.textContent = text; };
  const btn = (text, title, fn, cls) => { const b = el('button', cls); setBtn(b, text); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.onclick = fn; return b; };

  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css' }));
  // ---- UI
  const tab = btn('♪', '음악 열기', () => setOpen(!S.open), 'mp-tab');
  const panel = el('aside', 'mp-panel'); panel.setAttribute('aria-label', '뮤직 플레이어');
  // 앨범아트: 스킨(LP / 앨범 커버 / 카세트)마다 모양만 다르고, 곡 썸네일(--art)과 재생 상태(.on)는 같이 써요.
  // 애니메이션은 유튜브가 실제로 '재생 중'이라고 알려줄 때만 움직여요.
  const SKINS = ['lp', 'cover', 'tape', 'player', 'wide', 'cd', 'radio'];
  const art = el('div', 'mp-art');
  art.innerHTML = '<div class="mp-lp"><div class="mp-disc"><div class="mp-label"></div></div><div class="mp-arm"></div></div>'
    + '<div class="mp-cover"><span class="mp-eq"><i></i><i></i><i></i><i></i></span></div>'
    + '<div class="mp-tape"><div class="tp-label"><div class="tp-top"><i class="tp-art"></i><span class="tp-txt"><b></b><small></small></span><em>A</em></div>'
    + '<div class="tp-win"><span class="tp-spool l"><b class="mp-reel"></b></span><span class="tp-spool r"><b class="mp-reel"></b></span></div></div>'
    + '<div class="tp-bottom"><i></i><i></i><i></i><i></i></div></div>'
    + '<div class="mp-wide"><b></b><small></small></div>'
    + '<div class="mp-cd"><i></i><span></span></div>'
    + '<div class="mp-radio"><div class="mp-dial"><span>88</span><span>92</span><span>96</span><span>100</span><span>104</span><span>108</span></div><div class="mp-grille"></div></div>'
    + '<div class="mp-card"><span class="mp-card-kicker">NOW PLAYING</span><div class="mp-card-progress"><span class="mp-elapsed"></span><div class="mp-card-bar"><i></i></div><span class="mp-duration"></span></div><b class="mp-card-title"></b><small class="mp-card-artist"></small></div>';
  const [tapeTitle, tapeArtist] = art.querySelectorAll('.tp-txt b, .tp-txt small');
  const [cardTitle, cardArtist] = art.querySelectorAll('.mp-card-title, .mp-card-artist');
  const cardBar = art.querySelector('.mp-card-bar'), cardFill = cardBar.firstElementChild;
  const headRow = el('div', 'mp-headrow');
  headRow.append(el('span', 'mp-head', 'MUSIC'), btn('@chevron-down', '닫기', () => setOpen(false), 'mp-close'));
  const now = el('div', 'mp-now'), nowTitle = el('b', 'mp-title'), nowArtist = el('span', 'mp-artist'); now.append(nowTitle, nowArtist);
  const bar = el('div', 'mp-bar'), fill = el('i'); bar.append(fill);
  const progress = el('div', 'mp-progress'), times = el('div', 'mp-times');
  times.append(el('span', 'mp-elapsed'), el('span', 'mp-duration')); progress.append(bar, times);
  const ctl = el('div', 'mp-ctl');
  const bPrev = btn('@backward-step', '이전 곡', () => step(-1)), bPlay = btn('@play', '재생/일시정지', () => toggle(), 'mp-play'), bNext = btn('@forward-step', '다음 곡', () => step(1));
  const bShuf = btn('@shuffle', '셔플', () => { S.shuffle = !S.shuffle; save(); paint(); });
  const bRep = btn('@repeat', '반복', () => { S.repeat = { off: 'all', all: 'one', one: 'off' }[S.repeat]; save(); paint(); });
  ctl.append(bShuf, bPrev, bPlay, bNext, bRep);
  // 플레이리스트 고르기(+ 관리자: 새로 만들기·이름 바꾸기·삭제)
  const plRow = el('div', 'mp-pls'), select = el('details', 'mp-pl-select');
  const selected = el('summary');
  const options = el('ul', 'mp-pl-options');
  select.append(selected, options);
  select.addEventListener('keydown', e => {
    if (e.key === 'Escape' && select.open) { e.preventDefault(); select.open = false; selected.focus(); }
  });
  select.addEventListener('focusout', e => {
    if (e.relatedTarget && !select.contains(e.relatedTarget)) select.open = false;
  });
  document.addEventListener('pointerdown', e => { if (!select.contains(e.target)) select.open = false; });
  const plTools = el('span', 'mp-tools');
  let settingDefault = false;
  const defaultBtn = btn('@star', '사이트 기본 플레이리스트로 지정', async () => {
    const a = copy();
    a.forEach((p, n) => { p.default = n === view; });
    settingDefault = defaultBtn.disabled = true;
    try { await commit(a); }
    finally { settingDefault = false; paint(); }
  }, 'mp-set-default');
  plTools.append(defaultBtn);
  plTools.append(btn('＋', '새 플레이리스트', () => plNew()), btn('✎', '플레이리스트 이름 바꾸기', () => plRename()), btn('✕', '플레이리스트 삭제', () => plDelete()));
  plRow.append(select, plTools);
  const ul = el('ul', 'mp-list'), msg = el('div', 'mp-msg');
  const addBtn = btn('＋ 곡 추가', '곡 추가', () => openEditor(-1), 'mp-addbtn');
  const ed = buildEditor();
  const holder = el('div', 'mp-yt'); holder.append(el('div'));
  holder.style.cssText = 'position:fixed;right:0;bottom:0;width:200px;height:200px;opacity:.01;pointer-events:none;z-index:2147483000';   // CSS가 늦게 와도 화면을 덮지 않게
  // 플레이리스트 이름 입력: 브라우저 팝업(prompt) 대신 패널 안에서 받아요.
  const nameRow = el('form', 'mp-nameform'); nameRow.hidden = true;
  const nameIn = el('input'); nameIn.setAttribute('aria-label', '플레이리스트 이름');
  const nameNo = btn('취소', '취소', () => { nameRow.hidden = true; });
  const nameOk = el('button', '', '저장');
  let nameDone = () => {};
  nameRow.append(nameIn, nameOk, nameNo);
  nameRow.onsubmit = e => { e.preventDefault(); const n = nameIn.value.trim(); nameRow.hidden = true; if (n) nameDone(n); };
  const askName = (initial, done) => { nameDone = done; nameIn.value = initial; nameRow.hidden = false; nameIn.focus(); nameIn.select(); };
  panel.append(headRow, art, now, progress, ctl, el('div', 'mp-sub', 'PLAYLIST'), plRow, nameRow, ul, ed.form, addBtn, msg);
  // 모바일 전용 하단 미니 플레이어(CSS가 넓은 화면에서는 숨겨요). 곡 부분을 누르면 전체 패널이 열려요.
  const mini = el('div', 'mp-mini'), miniOpen = el('button', 'mp-mini-open'), miniArt = el('i', 'mp-mini-art'), miniTxt = el('span', 'mp-mini-txt');
  const miniTitle = el('b'), miniArtist = el('small');
  miniOpen.type = 'button'; miniOpen.setAttribute('aria-label', '음악 열기'); miniOpen.onclick = () => setOpen(true);
  miniTxt.append(miniTitle, miniArtist); miniOpen.append(miniArt, miniTxt);
  const miniPlay = btn('@play', '재생/일시정지', () => toggle(), 'mp-play');
  mini.append(miniOpen, btn('@backward-step', '이전 곡', () => step(-1)), miniPlay, btn('@forward-step', '다음 곡', () => step(1)));
  document.body.append(tab, panel, mini, holder);

  function setOpen(o) {
    if (studioPreview) { parent.postMessage({ wakkuStudioMusicClose: true }, location.origin); return; }
    S.open = o; save(); panel.classList.toggle('open', o); tab.classList.toggle('open', o); tab.title = o ? '음악 닫기' : '음악 열기';
    if (o) paintProgress();
  }
  const say = t => { msg.textContent = t || ''; };
  const songLine = it => [it.title || it.id, it.artist || ''];

  function formatTime(seconds) {
    const whole = Math.floor(seconds), rest = String(whole % 60).padStart(2, '0');
    const minutes = Math.floor(whole / 60);
    return minutes < 60 ? minutes + ':' + rest : Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ':' + rest;
  }
  const secondsOrZero = value => Number.isFinite(value) && value > 0 ? value : 0;
  function timeline(elapsed, duration) {
    return { elapsed, duration, progress: duration ? elapsed / duration : 0,
      elapsedLabel: formatTime(elapsed), durationLabel: duration ? formatTime(duration) : '--:--' };
  }
  function currentTimeline() {
    if (!ready || loadingTrack || !cur()) return timeline(0, 0);
    const duration = secondsOrZero(yt.getDuration()), elapsed = secondsOrZero(yt.getCurrentTime());
    return timeline(duration ? Math.min(duration, elapsed) : elapsed, duration);
  }
  function paintProgress(state = currentTimeline()) {
    const percent = state.progress * 100;
    fill.style.width = cardFill.style.width = percent + '%';
    art.style.setProperty('--rem', 1 - state.progress);
    panel.querySelectorAll('.mp-elapsed').forEach(n => { n.textContent = state.elapsedLabel; });
    panel.querySelectorAll('.mp-duration').forEach(n => { n.textContent = state.durationLabel; });
    for (const seekBar of [bar, cardBar]) {
      seekBar.setAttribute('aria-valuenow', String(Math.round(percent)));
      seekBar.setAttribute('aria-valuetext', state.elapsedLabel + ' / ' + state.durationLabel);
      seekBar.setAttribute('aria-disabled', String(!state.duration));
    }
  }
  function seek(fraction) {
    const { duration } = currentTimeline();
    if (!duration || !Number.isFinite(fraction)) return;
    S.t = Math.max(0, Math.min(1, fraction)) * duration;
    yt.seekTo(S.t, true);
    save(); paintProgress(timeline(S.t, duration));
  }
  for (const seekBar of [bar, cardBar]) {
    seekBar.tabIndex = 0;
    seekBar.title = '재생 위치';
    seekBar.setAttribute('role', 'slider');
    seekBar.setAttribute('aria-label', '재생 위치');
    seekBar.setAttribute('aria-valuemin', '0');
    seekBar.setAttribute('aria-valuemax', '100');
    seekBar.onclick = e => {
      const rect = seekBar.getBoundingClientRect();
      if (rect.width) seek((e.clientX - rect.left) / rect.width);
    };
    seekBar.onkeydown = e => {
      const { elapsed, duration } = currentTimeline();
      if (!duration) return;
      const fraction = { ArrowLeft: (elapsed - 5) / duration, ArrowDown: (elapsed - 5) / duration,
        ArrowRight: (elapsed + 5) / duration, ArrowUp: (elapsed + 5) / duration, Home: 0, End: 1 }[e.key];
      if (fraction !== undefined) { e.preventDefault(); seek(fraction); }
    };
  }

  let playlistDisplay = '';
  function paintPlaylists() {
    plTools.hidden = !admin;
    defaultBtn.disabled = settingDefault || !songs(view).length || !!pls[view]?.default;
    const defaultIndex = siteDefault();
    // 채운 별 = 지금 사이트 기본 목록, 빈 별 = 누르면 기본으로 지정
    const starred = view === defaultIndex;
    defaultBtn.classList.toggle('on', starred);
    defaultBtn.innerHTML = '<i class="fa-' + (starred ? 'solid' : 'regular') + ' fa-star"></i>';
    defaultBtn.title = starred ? '사이트 기본 플레이리스트' : '사이트 기본 플레이리스트로 지정';
    defaultBtn.setAttribute('aria-label', defaultBtn.title);
    const display = JSON.stringify([view, S.pl, defaultIndex, pls.map(p => p.name)]);
    if (display === playlistDisplay) return;
    playlistDisplay = display;
    // 기본 배지는 펼친 목록에만: 접힌 상태에서는 옆의 별이 알려줘요
    const label = (p, n, badge) => [
      el('span', 'mp-pl-name', p.name + (n === S.pl ? ' ♪' : '')),
      ...(badge && n === defaultIndex ?[Object.assign(el('span', 'mp-default', '기본'), { title: '사이트 기본 플레이리스트' })] : [])
    ];
    selected.replaceChildren(...(pls[view] ? label(pls[view], view) : [el('span', 'mp-pl-name', '플레이리스트 없음')]));
    selected.setAttribute('aria-label', '플레이리스트: ' + [...selected.children].map(child => child.textContent).join(' · '));
    options.replaceChildren(...pls.map((p, n) => {
      const li = el('li');
      const choice = el('button');
      choice.type = 'button';
      choice.append(...label(p, n, true));
      if (n === view) choice.setAttribute('aria-current', 'true');
      choice.onclick = () => { view = n; editing = null; select.open = false; paint(); selected.focus(); };
      li.append(choice);
      return li;
    }));
  }

  let previewColors = {};
  function applySkinColors() {
    const colors = studioPreview ? previewColors : (window.WakkuBoot?.musicColors?.[skin] || {});
    panel.dataset.shape = colors.shape || '';
    panel.dataset.buttonSize = colors.buttonSize || '';
    tab.dataset.tabShape = colors.tabShape || '';
    const sitePoint = colors.sitePoint || window.WakkuBoot?.musicSitePoint;
    const accent = colors.accent || sitePoint;
    const badge = sitePoint || accent;
    const rgb = accent ? accent.slice(1).match(/../g).map(x => parseInt(x, 16)).join(',') : '';
    const properties = { '--bg': colors.background, '--ink': colors.text, '--pbg': colors.background,
      '--mp-site-point': badge, '--mp-badge-ink': badge && contrastInk(badge),
      '--mp-control-ink': accent && contrastInk(accent), '--pnk': colors.text, '--pt': accent, '--pt-rgb': rgb };
    for (const node of [tab, panel, mini]) for (const [name, value] of Object.entries(properties)) {
      if (value) node.style.setProperty(name, value);
      else node.style.removeProperty(name);
    }
  }

  if (studioPreview) addEventListener('message', e => {
    if (e.origin !== location.origin || e.source !== parent || !e.data?.wakkuStudioMusic) return;
    const { skin: nextSkin, colors, theme } = e.data.wakkuStudioMusic;
    if (!SKINS.includes(nextSkin)) return;
    skin = nextSkin;
    previewColors = colors || {};
    for (const name of ['--pt', '--pt-rgb', '--pt2', '--ink', '--bg']) {
      const value = theme?.[name];
      if (value) document.documentElement.style.setProperty(name, value);
      else document.documentElement.style.removeProperty(name);
    }
    applySkinColors();
    art.dataset.skin = panel.dataset.skin = skin;
  });

  function paint() {
    const c = cur(), on = isPlaying;
    art.classList.toggle('has-track', !!c);
    art.style.setProperty('--art', c ? 'url(' + JSON.stringify(thumb(c)) + ')' : 'none');
    art.classList.toggle('on', on); art.dataset.skin = skin; panel.dataset.skin = skin;
    [tapeTitle.textContent, tapeArtist.textContent] = c ? songLine(c) : ['NO TAPE', ''];
    art.querySelector('.mp-wide b').textContent = c ? songLine(c)[0] : 'NO TRACK';
    art.querySelector('.mp-wide small').textContent = c ? songLine(c)[1] : '';
    [cardTitle.textContent, cardArtist.textContent] = c ? songLine(c) : ['NO TRACK', ''];
    [nowTitle.textContent, nowArtist.textContent] = c ? songLine(c) : ['재생할 곡이 없어요', ''];
    [miniTitle.textContent, miniArtist.textContent] = c ? songLine(c) : ['재생할 곡이 없어요', ''];
    paintProgress();
    miniArt.style.backgroundImage = c ? 'url(' + JSON.stringify(thumb(c)) + ')' : 'none';
    setBtn(miniPlay, on ? '@pause' : '@play');
    if (!studioPreview && c && 'mediaSession' in navigator) {      // 잠금화면·알림창의 "재생 중" 표시에 곡 정보와 조작 버튼을 달아요
      const [title, artist] = songLine(c);
      navigator.mediaSession.metadata = new MediaMetadata({ title, artist, artwork: [{ src: thumb(c) }] });
    }
    setBtn(bPlay, on ? '@pause' : '@play');
    bShuf.classList.toggle('on', S.shuffle); bRep.classList.toggle('on', S.repeat !== 'off');
    bRep.innerHTML = ico('repeat') + (S.repeat === 'one' ? '<sup>1</sup>' : ''); bRep.title = '반복: ' + { off: '끔', all: '전체', one: '한 곡' }[S.repeat];
    paintPlaylists();
    const list = songs(view);
    ul.replaceChildren(...list.map((it, n) => {
      const li = el('li', view === S.pl && n === S.i ? 'cur' : ''), t = el('button', 'mp-t');
      const [title, artist] = songLine(it), txt = el('span', 'mp-txt');
      txt.append(el('b', '', title), el('small', '', artist));
      t.append(el('span', 'mp-no', String(n + 1).padStart(2, '0')), Object.assign(document.createElement('img'), { src: thumb(it), alt: '', loading: 'lazy' }), txt);
      t.type = 'button'; t.onclick = () => play(view, n);
      li.append(t);
      if (admin) { const acts = el('span', 'mp-acts'); acts.append(btn('↑', '위로', () => move(n, -1)), btn('↓', '아래로', () => move(n, 1)), btn('✎', '수정', () => openEditor(n)), btn('✕', '삭제', () => remove(n))); li.append(acts); }
      return li;
    }));
    if (!list.length) ul.append(el('li', 'mp-empty', admin ? '아래 ＋ 곡 추가로 곡을 넣어 주세요.' : '곡이 없어요.'));
    ul.hidden = editing !== null; ed.form.hidden = editing === null; addBtn.hidden = !admin || editing !== null || !pls.length;
  }

  // ---- 재생
  function makePlayer() {
    if (yt || !apiReady || !cur()) return;
    yt = new YT.Player(holder.firstChild, { width: 200, height: 200, videoId: cur().id, playerVars: { playsinline: 1, start: Math.floor(S.t), autoplay: S.playing ? 1 : 0 }, events: {
      onReady: () => {
        ready = true; paint();
        // 소리 있는 자동재생을 브라우저가 막았으면 사용자가 처음 건드리는 순간 시작해요(껍데기가 iframe 안 클릭도 전달해요).
        window.wakkuMusicKick = () => { if (S.playing && yt.getPlayerState() !== 1) yt.playVideo(); };
        if (S.playing) setTimeout(() => ['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, window.wakkuMusicKick, { once: true, capture: true })), 1200);
      },
      onStateChange: onState,
      onError: e => {
        console.warn('[music] YouTube 오류 코드', e.data);
        // 150/101은 첫 로딩에서만 일시적으로 나기도 해서, 같은 곡을 한 번 더 시도한 뒤에 건너뛰어요.
        const id = cur() && cur().id;
        if ([101, 150, 5].includes(e.data) && id && retried !== id) { retried = id; return setTimeout(() => yt.loadVideoById({ videoId: id, startSeconds: Math.floor(S.t) }), 800); }
        retried = null;
        say('「' + (cur() ? songLine(cur())[0] : '') + '」은(는) ' + ([101, 150].includes(e.data) ? '퍼가기가 막힌 영상이라' : '재생할 수 없는 영상이라') + ' 건너뛰었어요. (오류 ' + e.data + ')'); if (songs(S.pl).length > 1) step(1); },
    } });
  }
  function play(pl, n, t = 0) {
    const list = songs(pl);
    if (!list.length) return;
    loadingTrack = ready;
    S.pl = pl; S.i = (n + list.length) % list.length; S.t = t; S.playing = true; isPlaying = false; save(); paint();
    if (ready) yt.loadVideoById({ videoId: list[S.i].id, startSeconds: t }); else makePlayer();
  }
  function step(dir) {
    const len = songs(S.pl).length;
    if (S.shuffle && len > 1 && dir > 0) { let n; do n = Math.floor(Math.random() * len); while (n === S.i); return play(S.pl, n); }
    play(S.pl, S.i + dir);
  }
  function toggle() { if (!ready) return; if (yt.getPlayerState() === 1) { S.playing = false; yt.pauseVideo(); } else { S.playing = true; yt.playVideo(); } save(); paint(); }
  function onState(e) {
    console.debug('[music] state', e.data);
    isPlaying = e.data === 1;   // 1=재생 중. 일시정지·버퍼링·끝·자동재생 차단이면 애니메이션도 멈춰요.
    if ([1, 2, 5].includes(e.data)) loadingTrack = false;
    if (e.data === 0) {
      if (S.repeat === 'one') return play(S.pl, S.i);
      if (S.repeat === 'off' && !S.shuffle && S.i === songs(S.pl).length - 1) { S.playing = false; save(); return paint(); }
      return step(1);
    }
    paint();
  }

  // 테마의 "음악 미니" 요소가 쓰는 조종기 (페이지는 껍데기 안 iframe이라 parent.WakkuMusic으로 접근해요)
  window.WakkuMusic = { toggle, prev: () => step(-1), next: () => step(1),
    now: () => { const c = cur(); return { has: !!c, title: c ? songLine(c)[0] : '', artist: c ? songLine(c)[1] : '', art: c ? thumb(c) : '', playing: isPlaying, ...currentTimeline() }; } };

  // ---- 관리자: 편집은 전체 플레이리스트를 통째로 저장
  const copy = () => pls.map(p => ({ name: p.name, default: !!p.default, items: p.items.map(x => ({ ...x })) }));
  async function commit(next, keepView) {
    const playing = cur() && cur().id, playingName = pls[S.pl] && pls[S.pl].name;
    try {
      pls = await api('music_save', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': admin.csrf }, body: JSON.stringify({ playlists: next }) });
      // 재생 중이던 곡의 새 위치를 찾아요. 그 목록이 사라졌으면 첫 목록으로.
      const pl = pls.findIndex(p => p.name === playingName);
      S.pl = pl < 0 ? 0 : pl;
      const n = songs(S.pl).findIndex(x => x.id === playing); S.i = n < 0 ? Math.min(S.i, Math.max(0, songs(S.pl).length - 1)) : n;
      view = Math.min(keepView === undefined ? view : keepView, Math.max(0, pls.length - 1));
      save(); say(''); paint(); return true;
    } catch (e) { say(e.message); return false; }
  }
  const move = (n, d) => { const a = copy(), l = a[view].items, m = n + d; if (m < 0 || m >= l.length) return; [l[n], l[m]] = [l[m], l[n]]; commit(a); };
  const remove = n => { if (!confirm('이 곡을 목록에서 뺄까요?')) return; const a = copy(); a[view].items.splice(n, 1); commit(a); };
  function plNew() {
    askName('', name => commit([...copy(), { name, items: [] }], pls.length));
  }
  function plRename() {
    if (!pls[view]) return;
    askName(pls[view].name, name => { const a = copy(); a[view].name = name; commit(a); });
  }
  function plDelete() {
    if (!pls[view] || !confirm(`'${pls[view].name}' 플레이리스트를 지울까요? 안에 든 곡 ${pls[view].items.length}개도 같이 지워져요.`)) return;
    commit(copy().filter((_, k) => k !== view), 0);
  }

  // 곡 추가·수정 폼: 유튜브 링크를 넣으면 가수/곡명/썸네일을 자동으로 채우고, 직접 고칠 수 있어요.
  function buildEditor() {
    const form = el('form', 'mp-ed'); form.hidden = true;
    form.innerHTML = '<label>유튜브 링크<input name="url" required placeholder="https://youtu.be/…"></label>'
      + '<label>가수<input name="artist" maxlength="80"></label><label>곡명<input name="title" maxlength="120"></label>'
      + '<div class="mp-thumbrow"><img alt=""><div><label>썸네일 주소 <small>(비우면 유튜브 썸네일)</small><input name="thumb" placeholder="https://…"></label>'
      + '<label class="mp-file">이미지 올리기<input type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden></label></div></div>'
      + '<div class="mp-edbtns"><button>저장</button><button type="button" data-cancel>취소</button></div>';
    const f = form.elements, img = form.querySelector('img'), file = form.querySelector('input[type=file]');
    const preview = () => { const id = parseId(f.url.value); img.src = id || f.thumb.value ? thumb({ id, thumb: f.thumb.value.trim() }) : ''; };
    f.thumb.oninput = preview;
    f.url.onchange = async () => {
      preview();
      const id = parseId(f.url.value);
      if (!id || (f.artist.value && f.title.value)) return;
      try {
        const o = await (await fetch('https://noembed.com/embed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id))).json();
        const clean = s => s.replace(/\s*[([][^)\]]*(official|m\/?v|lyrics?|audio|video|가사|뮤직비디오)[^)\]]*[)\]]/gi, '').trim();
        const parts = clean(o.title || '').split(/\s+[-–]\s+/);
        if (!f.artist.value) f.artist.value = parts.length > 1 ? parts[0] : (o.author_name || '').replace(/\s*-\s*Topic$/, '');
        if (!f.title.value) f.title.value = parts.length > 1 ? parts.slice(1).join(' - ') : parts[0];
      } catch (e) { /* 자동 채우기는 선택 */ }
    };
    file.onchange = async () => {
      if (!file.files[0]) return;
      const fd = new FormData(); fd.append('file', file.files[0]);
      say('이미지를 올리는 중…');
      try { const d = await api('upload', { method: 'POST', headers: { 'X-CSRF-Token': admin.csrf }, body: fd }); f.thumb.value = 'uploads/' + d.name; preview(); say(''); }
      catch (e) { say(e.message); }
      file.value = '';
    };
    form.querySelector('[data-cancel]').onclick = () => { editing = null; say(''); paint(); };
    form.onsubmit = async e => {
      e.preventDefault();
      const id = parseId(f.url.value);
      if (!id) return say('유튜브 링크를 확인해 주세요.');
      const a = copy(), list = a[view].items, song = { id, artist: f.artist.value.trim(), title: f.title.value.trim(), thumb: f.thumb.value.trim() };
      if (list.some((x, k) => x.id === id && k !== editing)) return say('이 목록에 이미 있는 곡이에요.');
      if (editing < 0) list.push(song); else list[editing] = song;
      const first = !cur();
      if (await commit(a)) { editing = null; paint(); if (first) play(view, songs(view).length - 1); }
    };
    return { form, fill: it => { f.url.value = it ? 'https://youtu.be/' + it.id : ''; f.artist.value = it ? it.artist : ''; f.title.value = it ? it.title : ''; f.thumb.value = it ? it.thumb : ''; preview(); } };
  }
  function openEditor(n) { editing = n; ed.fill(n < 0 ? null : songs(view)[n]); say(''); paint(); ed.form.elements[n < 0 ? 'url' : 'artist'].focus(); }

  const syncMiniHeight = () => {
    const h = Math.ceil(mini.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty('--mp-mini-h', h + 'px');
    else document.documentElement.style.removeProperty('--mp-mini-h');
  };

  // ---- 시작: 목록 확보 → YouTube API → 이어 재생(자동재생이 막히면 첫 클릭/키 입력에서 시작)
  function boot() {
    if (!studioPreview && !pls.some(p => p.items.length) && !admin) return;   // 곡이 없으면 방문자에게는 버튼도 안 보여요
    if (admin && !pls.length) pls = [{ name: '기본', items: [] }];   // 첫 곡을 저장할 때 같이 만들어져요
    // 관리자가 기본 목록을 바꾸면 이전 방문자의 이어 듣기 목록도 새 기본값으로 전환해요.
    const defaultPl = Math.max(0, siteDefault());
    const defaultName = pls[defaultPl] ? pls[defaultPl].name : '';
    if (S.defaultPlaylist !== defaultName) { S.pl = defaultPl; S.i = 0; S.t = 0; }
    S.defaultPlaylist = defaultName;
    if (!songs(S.pl).length) S.pl = Math.max(0, pls.findIndex(p => p.items.length));
    if (S.i >= songs(S.pl).length) S.i = 0;
    view = S.pl;
    if (studioPreview) {
      bPlay.disabled = true;
      tab.style.display = 'flex';
      tab.classList.add('open');
      panel.classList.add('open');
      applySkinColors(); paint();
      return;
    }
    save();
    tab.style.display = 'flex'; mini.classList.add('show');
    document.documentElement.classList.add('mp-mini-on');
    syncMiniHeight();
    if (typeof ResizeObserver === 'function') new ResizeObserver(syncMiniHeight).observe(mini);
    addEventListener('resize', syncMiniHeight);
    if ('mediaSession' in navigator) for (const [a, fn] of [['play', toggle], ['pause', toggle], ['previoustrack', () => step(-1)], ['nexttrack', () => step(1)]]) { try { navigator.mediaSession.setActionHandler(a, fn); } catch (e) { /* 미지원 동작 */ } }
    panel.classList.toggle('open', S.open); tab.classList.toggle('open', S.open);
    applySkinColors(); paint();
    window.onYouTubeIframeAPIReady = () => { apiReady = true; makePlayer(); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s);
    setInterval(() => { if (ready && !loadingTrack && yt.getPlayerState() === 1) { S.t = currentTimeline().elapsed; save(); } }, 2000);
    setInterval(() => { if (S.open) paintProgress(); }, 400);
    addEventListener('pagehide', () => { if (ready && !loadingTrack) { S.t = currentTimeline().elapsed; save(); } });
  }
  Promise.all([window.WakkuBoot ? window.WakkuBoot.music : api('music'), studioPreview ? {} : api('me').catch(() => ({}))])
    .then(([m, me]) => { pls = Array.isArray(m) ? m : []; skin = (window.WakkuBoot && window.WakkuBoot.musicSkin) || 'lp'; admin = me.admin ? me : null; boot(); })
    .catch(() => { /* 음악 없이도 사이트는 동작 */ });
})();
