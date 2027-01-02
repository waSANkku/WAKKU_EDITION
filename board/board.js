'use strict';
// Board SPA: hash routes  #/ (list)  #/p/2  #/post/12  #/write  #/edit/12  #/login
// All text goes in via textContent. The only innerHTML is 'rich' post bodies, which the server already sanitized
// with an allow-list; 'html' posts run inside a sandboxed iframe (scripts allowed, no same-origin access).
const BOARD = new URLSearchParams(location.search).get('board') || 'board';
const API = '../api/index.php';
const QUILL = 'https://cdnjs.cloudflare.com/ajax/libs/quill/1.3.7/';
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const KIND = { rich: 'RICH', html: 'HTML', pdf: 'PDF' };
const view = document.getElementById('view'), adminBox = document.getElementById('admin'), toastEl = document.getElementById('toast');
const S = { admin: false, member: null, membership: { mode: 'off' }, board: null, csrf: '' };
const canWrite = () => S.admin || (!!S.member && S.board?.write_policy === 'member' && ['default', 'compact'].includes(S.board?.skin || 'default'));
let cleanups = [];
let SKIN = null;
let skinWriteLabel = '+ WRITE';
let skinError = '';

// ---------------------------------------------------------------- tiny helpers
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, onclick }, label);

function toast(msg, bad) {
  toastEl.textContent = msg;
  toastEl.className = 'toast on' + (bad ? ' bad' : '');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.remove('on'), 3200);
}

// 닷홈 무료 호스팅처럼 요청 크기를 작게 막는 곳 대응: 큰 JSON은 gzip+base64로 바꿔 upload_chunk로 나눠 올리고,
// 실제 요청에는 {__upload, __gz}만 실어요. 서버 json_body()가 알아서 합쳐 풀어요. (관리자 요청만, 작은 요청은 그대로)
const BIG_JSON = 192 * 1024;
const b64Of = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
async function packBigJson(text, sendChunk) {
  let bytes = new TextEncoder().encode(text), gz = false;
  if (typeof CompressionStream === 'function') {
    bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); gz = true;
  }
  const b64 = b64Of(bytes);
  const up = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join('');
  for (let i = 0, n = Math.ceil(b64.length / BIG_JSON); i < n; i++) await sendChunk({ up, i, data: b64.slice(i * BIG_JSON, (i + 1) * BIG_JSON) }, i, n);
  return JSON.stringify({ __upload: up, __gz: gz });
}

async function api(route, { method = 'GET', json, form, query = '' } = {}) {
  const opt = { method, credentials: 'same-origin', headers: {} };
  if (method === 'POST') opt.headers['X-CSRF-Token'] = S.csrf;
  if (json) {
    opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(json);
    if (S.admin && route !== 'upload_chunk' && opt.body.length > BIG_JSON) {
      opt.body = await packBigJson(opt.body, (c, i, n) => { if (n > 1) toast(`올리는 중… ${i + 1}/${n}`); return api('upload_chunk', { method: 'POST', json: c }); });
    }
  }
  if (form) opt.body = form;
  let res;
  try { res = await fetch(`${API}?r=${route}&board=${encodeURIComponent(BOARD)}${query}`, opt); } catch (e) { throw new Error('서버에 연결할 수 없어요.'); }
  let data;
  try { data = await res.json(); } catch (e) {
    // JSON이 아니면 PHP까지 못 간 경우(호스팅 웹방화벽·용량 제한·시간 초과)라 상태 코드로 원인을 알려 줘요.
    const why = { 400: '호스팅 웹방화벽이 막았을 수 있어요', 403: '호스팅 웹방화벽이 막았을 수 있어요', 406: '호스팅 웹방화벽이 막았을 수 있어요', 413: '글 용량이 서버 제한보다 커요', 500: '서버 내부 오류예요(메모리 부족 등)', 502: '서버 처리 시간이 초과됐어요', 503: '서버가 잠시 응답하지 않아요', 504: '서버 처리 시간이 초과됐어요' }[res.status];
    throw new Error(`서버 응답을 읽을 수 없어요. (HTTP ${res.status}${why ? ' · ' + why : ''})`);
  }
  if (!data.success) { const err = new Error(data.error || '오류가 발생했어요.'); err.status = res.status; throw err; }
  return data;
}

const loaded = {};
function loadScript(src) {
  return loaded[src] || (loaded[src] = new Promise((ok, no) => {
    const s = h('script', { src }); s.onload = ok; s.onerror = () => { delete loaded[src]; no(new Error('load ' + src)); }; document.head.append(s);
  }));
}
function loadCss(href) {
  return loaded[href] || (loaded[href] = new Promise((ok, no) => {
    const l = h('link', { rel: 'stylesheet', href }); l.onload = ok; l.onerror = () => { delete loaded[href]; no(new Error('load ' + href)); }; document.head.append(l);
  }));
}

// ---------------------------------------------------------------- admin bar
function renderAdmin() {
  adminBox.replaceChildren(...(canWrite() && !skinError
    ? [h('a', { class: 'btn', href: '#/write' }, skinWriteLabel)]
    : []));
}
// ---------------------------------------------------------------- views
async function showList(page) {
  view.replaceChildren(h('p', { class: 'dim' }, '불러오는 중…'));
  const { data, meta } = await api('posts', { query: `&page=${page}` });
  const rows = data.map(p => h('a', { class: 'row', href: `#/post/${p.id}` },
    h('b', { class: 'no' }, p.id), h('span', { class: 'kind k-' + p.kind }, KIND[p.kind] || p.kind),
    h('span', { class: 'ttl' }, p.title),
    h('span', { class: 'meta' }, (p.author_nick ? p.author_nick + ' · ' : '') + p.created_at.slice(0, 10)),
    h('span', { class: 'meta' }, 'VIEW ' + p.views)));
  const pages = Math.max(1, Math.ceil(meta.total / meta.limit));
  const pager = pages > 1 ? h('nav', { class: 'pager' }, Array.from({ length: pages }, (_, i) =>
    h('a', { class: 'pg' + (i + 1 === meta.page ? ' on' : ''), href: `#/p/${i + 1}` }, i + 1))) : null;
  view.replaceChildren(...[h('div', { class: 'list' }, rows.length ? rows : h('p', { class: 'dim empty' }, '아직 글이 없어요.')), pager].filter(Boolean));
}

// one sandboxed iframe, re-renderable. auto=true -> grows to its content (post view); false -> fills its pane (editor preview)
// excerpt = 파일 이름(문자열)을 주면 드래그 → "발췌" 버튼 → PNG 저장이 켜져요(TRPG 세션 로그만 사용)
function liveFrame(auto, excerpt, opts = {}) {
  let cur = '';
  const fullHeight = !!(auto && opts.fullHeight);
  const f = h('iframe', { class: 'html-frame', sandbox: 'allow-scripts', title: 'HTML 글' });
  if (fullHeight) f.setAttribute('scrolling', 'no');
  const editorCss = new URL('../assets/editor.css?v=20261229-boxhr1', location.href).href;
  const head = '<meta charset="utf-8"><base target="_blank"><style>html{color:#10162e;font:16px/1.7 "Pretendard Variable",Pretendard,sans-serif}a{color:#1d4ed8}html,body{max-width:100%;overflow-x:hidden!important}body{overflow-wrap:anywhere}img,video,canvas,svg,iframe,table{max-width:100%}img,video{height:auto}pre{white-space:pre-wrap}</style>';
  // 샌드박스 iframe은 부모의 CSS 변수를 물려받지 못해서, 글 안에서만 포인트 컬러가 기본(청록)으로 돌아갔어요. 현재 테마 색을 그대로 넘겨 줘요.
  const themeVars = () => {
    const cs = getComputedStyle(document.documentElement), out = [];
    ['--pt', '--pt-rgb', '--pt-d', '--pt-l', '--pt2', '--pt2-rgb', '--pt2-l', '--pa', '--pa-rgb', '--pa-d', '--pbg', '--pnk', '--pnk-rgb', '--pnk2'].forEach(k => {
      const v = cs.getPropertyValue(k).trim(); if (v) out.push(k + ':' + v);
    });
    return out.length ? '<style>html{' + out.join(';') + '}</style>' : '';
  };
  const on = e => {
    if (e.source !== f.contentWindow || !e.data) return;
    if (auto && e.data.nhFrame === cur) {
      const rawH = Math.ceil(+e.data.h || 0);
      if (rawH > 0) {
        const target = Math.max(rawH, 120) + (f.offsetHeight - f.clientHeight);   // + 테두리(border-box라 위아래 1px씩): 안 더하면 2px 모자라 안쪽 스크롤바가 생겨요
        f.style.height = (fullHeight ? target : Math.min(target, excerpt ? 60000 : 8000)) + 'px';
      }
    }
    else if (excerpt && e.data.nhExcerptSel === cur) fl.show(e.data.rect);
    else if (excerpt && e.data.nhExcerpt === cur) NHExcerpt.capture(e.data, excerpt);
  };
  const fl = excerpt ? NHExcerpt.floater(f, () => f.contentWindow.postMessage({ nhExcerptGo: cur }, '*')) : null;   // 떠 있는 발췌 버튼은 부모 화면에(긴 iframe 안 fixed가 안드로이드에서 스크롤을 튀게 해서)
  addEventListener('message', on);
  cleanups.push(() => { removeEventListener('message', on); if (fl) fl.destroy(); });
  return {
    el: f,
    set(body) {                                    // owner-authored HTML: isolated (scripts allowed, no same-origin access)
      cur = Math.random().toString(36).slice(2);
      const fullStyle = fullHeight ? '<style>html,body{max-width:100%!important;height:auto!important;min-height:0!important;max-height:none!important;overflow:hidden!important}</style>' : '';
      const tail = auto ? `<script>(function(){var timer=0,lastH=-1;function measure(){var d=document.documentElement,b=document.body,h=Math.max(d.offsetHeight,d.scrollHeight>innerHeight?d.scrollHeight:0);if(b){var cs=getComputedStyle(b),mt=Math.max(0,parseFloat(cs.marginTop)||0),mb=Math.max(0,parseFloat(cs.marginBottom)||0);h=Math.max(h,b.scrollHeight+mt+mb,b.offsetHeight+mt+mb,b.getBoundingClientRect().height+mt+mb)}h=Math.ceil(h);if(h>0&&h!==lastH){lastH=h;parent.postMessage({nhFrame:'${cur}',h:h},'*')}}function ping(){clearTimeout(timer);timer=setTimeout(measure,16)}addEventListener('DOMContentLoaded',measure);addEventListener('load',measure);addEventListener('load',ping,true);document.fonts&&document.fonts.ready&&document.fonts.ready.then(measure);if(window.ResizeObserver){var ro=new ResizeObserver(measure);ro.observe(document.documentElement);if(document.body)ro.observe(document.body)}if(window.MutationObserver&&document.body){new MutationObserver(ping).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['style','class','open','hidden']})}measure()})()<\/script>` : '';
      f.srcdoc = '<link rel="stylesheet" href="' + editorCss + '">' + themeVars() + head + body + fullStyle + tail + (excerpt ? NHExcerpt.inject(cur) : '');
    }
  };
}
let EXCERPT_ON = false;
const htmlFrame = (body, excerpt, opts = {}) => {
  const fullHeight = opts.fullHeight ?? document.body.dataset.skin === 'trpg';
  const lf = liveFrame(true, EXCERPT_ON && excerpt, { ...opts, fullHeight });
  lf.set(body);
  return lf.el;
};

async function pdfViewer(url) {
  const info = h('span', { class: 'pgi' }, '…'), cvs = h('canvas');
  let doc = null, n = 1, scale = 1.2, busy = false;
  const render = async () => {
    if (!doc || busy) return;
    busy = true;
    try {
      const page = await doc.getPage(n), r = devicePixelRatio || 1, vp = page.getViewport({ scale: scale * r });
      cvs.width = vp.width; cvs.height = vp.height; cvs.style.width = vp.width / r + 'px';
      await page.render({ canvasContext: cvs.getContext('2d'), viewport: vp }).promise;
      info.textContent = `${n} / ${doc.numPages}`;
    } finally { busy = false; }
  };
  const go = d => { const m = Math.min(Math.max(n + d, 1), doc ? doc.numPages : 1); if (m !== n) { n = m; render(); } };
  const zoom = d => { scale = Math.min(3, Math.max(.5, scale + d)); render(); };
  const root = h('div', { class: 'pdf' },
    h('div', { class: 'pdfbar' }, btn('◀', () => go(-1), 'sm'), info, btn('▶', () => go(1), 'sm'), btn('−', () => zoom(-.2), 'sm'), btn('+', () => zoom(.2), 'sm'),
      h('a', { class: 'btn sm', href: url, target: '_blank', rel: 'noopener', download: '' }, 'DOWNLOAD')),
    h('div', { class: 'pdfcanvas' }, cvs));
  loadScript(PDFJS + 'pdf.min.js').then(() => {
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    return pdfjsLib.getDocument({ url, isEvalSupported: false }).promise;   // 악성 PDF의 스크립트 실행 차단(CVE-2024-4367)
  }).then(d => { doc = d; return render(); })
    .catch(() => { info.textContent = '미리보기를 불러올 수 없어요. DOWNLOAD로 확인해 주세요.'; });
  return root;
}

// 글 본문(rich / html / pdf)을 화면용 요소로 만들어요. 기본 글 보기와 스킨(리뷰 등)이 함께 써요.
async function postBody(p) {
  if (p.kind === 'rich') {
    await loadCss(QUILL + 'quill.snow.css').catch(() => {});
    const inner = h('div', { class: 'ql-editor rich' });
    inner.innerHTML = p.body;                                   // server-sanitized allow-list HTML
    if (window.NHActivity) NHActivity.foldSpoilers?.(inner);    // 스포일러 접기
    const notes = window.NHActivity?.footnotes?.(inner);        // 각주 번호와 목록
    if (window.NHActivity) NHActivity.emoticonize(inner);       // @{이모티콘명} → 이미지
    return h('div', { class: 'ql-snow' }, inner, notes);
  }
  if (p.kind === 'html') return htmlFrame(window.NHActivity ? await NHActivity.emoticonHtml(p.body) : p.body, p.title || '발췌');
  return h('div', null, p.body ? h('p', { class: 'note' }, p.body) : null, await pdfViewer(p.file_url));
}

async function showPost(id) {
  view.replaceChildren(h('p', { class: 'dim' }, '불러오는 중…'));
  const { data: p } = await api('post', { query: `&id=${id}` });
  const body = await postBody(p);
  const edited = p.updated_at !== p.created_at ? ' · 수정 ' + p.updated_at.slice(0, 10) : '';
  const author = p.author_nick ? ' · ' + p.author_nick : '';
  view.replaceChildren(h('div', { class: 'paper' }, h('article', { class: 'post' },
    h('header', null, h('span', { class: 'kind k-' + p.kind }, KIND[p.kind]), h('h2', null, p.title),
      h('p', { class: 'meta' }, `NO.${p.id}${author} · ${p.created_at.slice(0, 16)}${edited} · VIEW ${p.views}`)),
    body,
    h('footer', { class: 'bar' }, h('span', { class: 'grp' }, h('a', { class: 'btn', href: '#/' }, '← LIST'), NHShare.button({ cls: 'btn icon', title: p.title, done: toast })),
      (S.admin || p.mine) ? h('span', { class: 'grp' }, h('a', { class: 'btn', href: `#/edit/${p.id}` }, 'EDIT'),
        btn('DELETE', async () => {
          if (!confirm('이 글을 삭제할까요? 되돌릴 수 없어요.')) return;
          try { await api('delete', { method: 'POST', json: { id: p.id } }); toast('삭제했어요.'); location.hash = '#/'; } catch (e) { toast(e.message, true); }
        }, 'danger')) : null))));
  const comments = document.createElement('section');
  comments.setAttribute('aria-label', '게시글 댓글');
  view.querySelector('.paper').append(comments);
  cleanups.push(NHComments.mount(comments, { target: 'post', id: p.id, session: () => S }));
}

function showLogin() {
  if (S.membership?.mode !== 'off' && window.WakkuMemberOpen) {
    view.replaceChildren(h('div', { class: 'paper member-gate-box' },
      h('p', null, '로그인이 필요해요.'),
      h('span', { class: 'grp' },
        btn('회원 로그인 / 가입', () => window.WakkuMemberOpen('login'), 'solid'),
        h('a', { class: 'btn', href: '#/' }, '← LIST'))));
    return;
  }
  location.assign('../admin/');
}

// ---------------------------------------------------------------- editor
function uploadFile(file, onProgress) {            // XHR (not fetch) so the shared file picker can show real progress
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${API}?r=upload`);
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

async function pickImage() {                        // toolbar "image" button: choose -> upload -> url
  const [f] = await NHFilePicker.choose('image/*', false);
  if (!f) return null;
  toast('이미지를 올리는 중…');
  try { const d = await uploadFile(f); toast('이미지를 넣었어요.'); return d.url; } catch (e) { toast(e.message, true); return null; }
}

// ext(선택): 스킨이 에디터에 끼우는 확장. { load(): 글 불러오기, head(titleInput): 제목 입력을 포함한 상단 요소들,
//   collect(): 저장 요청에 더할 필드(null이면 저장 중단), titleLabel: 제목 입력 이름,
//   draft(): 임시저장에 더할 필드(검사·포커스 이동 없이 읽기만), restore(d): 임시본을 head()의 처음 값으로 쓰기 }
async function showEditor(id, ext) {
  if (!canWrite()) { location.hash = '#/login'; return; }
  let post = { kind: 'rich', title: '', body: '', file: null };
  if (id) post = ext && ext.load ? await ext.load() : (await api('post', { query: `&id=${id}` })).data;
  if (!S.admin && id && !post.mine) { toast('본인이 작성한 글만 수정할 수 있어요.', true); location.hash = `#/post/${id}`; return; }
  const draft = await NHDraft.open(id, post.updated_at);
  if (draft.data) { post = { ...post, ...draft.data }; if (ext && ext.restore) ext.restore(draft.data); }
  let kind = S.admin ? post.kind : 'rich', file = post.kind === 'pdf' ? post.file : null, rich = null, code = null, timer = 0;

  const title = h('input', { class: 'ed-title', maxlength: 200, placeholder: '제목을 입력하세요', value: post.title });
  // --- rich
  const richHost = h('div', { class: 'ed-rich' }, h('div', { class: 'ed-loading' }, '에디터를 불러오는 중…'));
  // --- html (CodeMirror + live preview)
  const codeHost = h('div', { class: 'ed-code' }), prevHost = h('div', { class: 'ed-prev' });
  const split = h('div', { class: 'ed-split mode-split' }, codeHost, prevHost);
  const live = liveFrame(false); prevHost.append(live.el);
  let htmlSrc = post.kind === 'pdf' ? '' : post.body;
  let richSource = htmlSrc, richDirty = false, switching = false;
  const segs = {};
  const setView = m => { split.className = 'ed-split mode-' + m; for (const k in segs) segs[k].classList.toggle('on', k === m); if (code) code.refresh(); };
  for (const [m, label] of [['code', 'CODE'], ['split', 'SPLIT'], ['prev', 'PREVIEW']]) segs[m] = h('button', { type: 'button', onclick: () => setView(m) }, label);
  // --- pdf (shared file picker)
  const fp = NHFilePicker.create({
    accept: 'application/pdf', hint: 'PDF · 최대 20MB', maxSize: 20 * 1024 * 1024, upload: uploadFile,
    existing: file ? '기존 PDF 유지' : '', onDone: d => { file = d.name; }, onClear: () => { file = null; }
  });
  const note = h('textarea', { class: 'ed-note', maxlength: 2000, placeholder: 'PDF에 붙일 메모 (선택)' });
  note.value = post.kind === 'pdf' ? post.body : '';

  const panels = {
    rich: h('div', { class: 'ed-panel' }, richHost),
    html: h('div', { class: 'ed-panel' }, h('div', { class: 'ed-seg' }, Object.values(segs)), split,
      NHResize.attach(split, { min: 280, key: 'nhEdHtml', onResize: () => { if (code) code.refresh(); } })),
    pdf: h('div', { class: 'ed-panel' }, fp.el, h('label', { class: 'ed-label' }, 'NOTE'), note)
  };
  const tabs = {};
  async function setKind(k) {
    if (switching) return;
    switching = true;
    try {
    if (kind === 'rich' && rich && richDirty) {
      htmlSrc = rich.isEmpty() ? '' : rich.getHTML();
      richSource = htmlSrc;
      richDirty = false;
    }
    kind = k;
    for (const key in panels) { panels[key].hidden = key !== k; tabs[key].classList.toggle('on', key === k); }
    if (k === 'rich' && !rich) {
      try {
        rich = await NHRich.create(richHost, { spoiler: true, footnote: true, html: htmlSrc, pickImage: S.admin ? pickImage : null });
        if (!S.admin) richHost.querySelector('button[title="이미지 올리기"]')?.remove();
        richSource = htmlSrc;
        rich.quill.on('text-change', (_delta, _old, source) => { if (source === 'user') richDirty = true; });
        const ld = richHost.querySelector('.ed-loading'); if (ld) ld.remove();
        richHost.append(NHResize.attach(rich.quill.container, { min: 260, key: 'nhEdRich' }));
      } catch (e) { richHost.textContent = '에디터를 불러오지 못했어요. 네트워크를 확인하거나 HTML 탭을 쓰세요.'; }
    }
    if (k === 'rich' && rich && richSource !== htmlSrc) {
      rich.quill.clipboard.dangerouslyPasteHTML(htmlSrc);
      rich.quill.history.clear();
      richSource = htmlSrc;
      richDirty = false;
    }
    if (k === 'html' && !code) {
      codeHost.append(h('div', { class: 'ed-loading' }, '코드 에디터를 불러오는 중…'));
      try {
        code = await NHCode.create(codeHost, { value: htmlSrc, onChange: v => { htmlSrc = v; clearTimeout(timer); timer = setTimeout(() => live.set(v), 350); } });
        const ld = codeHost.querySelector('.ed-loading'); if (ld) ld.remove();
        live.set(htmlSrc); setView('split');
      } catch (e) { codeHost.textContent = '코드 에디터를 불러오지 못했어요. 네트워크를 확인해 주세요.'; }
    }
    if (k === 'html' && code) {
      if (code.getValue() !== htmlSrc) code.setValue(htmlSrc);
      code.refresh();
      clearTimeout(timer);
      live.set(htmlSrc);
    }
    } finally { switching = false; }
  }
  for (const [k, label] of [['rich', 'RICH'], ['html', 'HTML'], ['pdf', 'PDF']]) {
    tabs[k] = h('button', { type: 'button', class: 'ed-kind', onclick: () => setKind(k) }, label);
    if (!S.admin && k !== 'rich') tabs[k].hidden = true;
  }

  const save = async () => {
    if (switching) { toast('에디터를 불러오는 중이에요. 잠시 후 저장해 주세요.', true); return; }
    const t = title.value.trim();
    if (!t) { toast(`${(ext && ext.titleLabel) || '제목'}을(를) 입력해 주세요.`, true); title.focus(); return; }
    const extra = ext && ext.collect ? ext.collect() : {};
    if (!extra) return;
    let body = '';
    if (kind === 'rich') { if (!rich) { toast('에디터가 아직 준비되지 않았어요.', true); return; } body = rich.isEmpty() ? '' : rich.getHTML(); }
    else if (kind === 'html') body = htmlSrc;
    else { body = note.value; if (!file) { toast('PDF 파일을 먼저 올려 주세요.', true); return; } }
    try {
      const { data } = await api('save', { method: 'POST', json: Object.assign({ id: id || 0, kind, title: t, body, file: kind === 'pdf' ? file : null }, extra) });
      await draft.clear();
      toast('저장했어요.'); location.hash = `#/post/${data.id}`;
    } catch (e) { toast(e.message, true); }
  };

  view.replaceChildren(h('div', { class: 'paper' }, h('form', { class: 'editor', onsubmit: e => { e.preventDefault(); save(); } },
    ext && ext.head ? ext.head(title) : title,
    S.admin ? h('div', { class: 'ed-kinds' }, Object.values(tabs)) : null,
    panels.rich, S.admin ? panels.html : null, S.admin ? panels.pdf : null,
    h('div', { class: 'ed-actions' }, h('a', { class: 'btn', href: id ? `#/post/${id}` : '#/' }, 'CANCEL'), draft.status,
      h('button', { class: 'btn solid', type: 'submit' }, 'SAVE')))));
  setKind(kind);
  draft.watch(() => ({
    kind, title: title.value, file: kind === 'pdf' ? file : null,
    body: (kind === 'pdf' ? note.value : kind === 'rich' && rich && richDirty ? rich.getHTML() : htmlSrc).replace(/\r\n?/g, '\n'),
    ...(ext && ext.draft ? ext.draft() : {})
  }));
}

// ---------------------------------------------------------------- router
async function route() {
  cleanups.forEach(f => f()); cleanups = [];
  const [, a, b] = location.hash.split('/');
  try {
    if (skinError) { view.replaceChildren(h('p', { class: 'dim empty' }, skinError)); return; }
    if (SKIN) await SKIN.route(a, b);
    else if (a === 'post') await showPost(+b || 0);
    else if (a === 'write') await showEditor(0);
    else if (a === 'edit') await showEditor(+b || 0);
    else if (a === 'login') showLogin();
    else await showList(a === 'p' ? Math.max(1, +b || 1) : 1);
  } catch (e) {
    if (e.status === 401 && window.WakkuMemberOpen) {
      view.replaceChildren(h('div', { class: 'paper member-gate-box' },
        h('p', null, e.message || '회원 로그인이 필요한 공간이에요.'),
        btn('회원 로그인 / 가입', () => window.WakkuMemberOpen('login'), 'solid')));
    } else {
      view.replaceChildren(h('p', { class: 'dim empty' }, e.message), h('a', { class: 'btn', href: '#/' }, '← LIST'));
    }
  }
  scrollTo({ top: 0, behavior: 'instant' });
}

(async function init() {
  try {
    const { data } = await api('me');
    S.admin = !!data.admin; S.member = data.member || null; S.membership = data.membership || { mode: 'off' }; S.csrf = data.csrf;
  } catch (e) { toast(e.message, true); }
  let skinName = '';
  let folderSkin = false;
  try {                                            // skin hook: 이 게시판의 스킨(TRPG·리뷰) 파일을 첫 화면 전에 불러와요
    const { data } = await api('site');
    EXCERPT_ON = !!data.site.excerpt_on && (data.site.excerpt_boards || []).includes(BOARD);   // 관리자 > 발췌 기능에서 켠 게시판만
    const me = data.boards.concat(data.hidden_boards || []).find(x => x.type === 'board' && x.slug === BOARD);
    S.board = me || null;
    const def = me && data.skins?.[me.skin];
    if (me && !def && !['default', 'compact'].includes(me.skin)) {
      skinError = '이 게시판에 지정된 스킨 폴더를 찾을 수 없어요.';
    }
    if (def?.global) {
      skinName = def.label;
      folderSkin = !!def.addon;
      document.body.dataset.skin = me.skin;
      const path = `../skins/${me.skin}/${me.skin}`;
      const cssVersion = encodeURIComponent(def.css_version || def.version);
      await Promise.all([loadCss(`${path}.css?v=${cssVersion}`), loadScript(`${path}.js?v=${encodeURIComponent(def.version)}`)]);
      SKIN = window[def.global];
      if (typeof SKIN?.route !== 'function') throw new Error('skin route');
      skinWriteLabel = def.write_label || skinWriteLabel;
    }
  } catch (e) {
    SKIN = null;
    if (folderSkin) skinError = `${skinName} 스킨을 불러오지 못했어요.`;
    else if (skinName) toast(`${skinName} 스킨을 불러오지 못했어요. 기본 화면으로 표시합니다.`, true);
    else toast(e.message, true);
  }
  renderAdmin();
  addEventListener('hashchange', route);
  route();
})();
