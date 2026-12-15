'use strict';
// Shared banner contents for built-in (including MONO) and custom themes.
window.NHBanners = {
  notice(value) {
    const notice = document.getElementById('banner-notice');
    if (!notice) return;
    const body = value?.body || '';
    notice.replaceChildren();
    notice.hidden = !body.trim();
    if (notice.hidden) return;
    const frame = document.createElement('iframe');
    frame.title = '배너 공지';
    const rich = value.kind === 'rich';
    frame.setAttribute('sandbox', rich ? 'allow-same-origin allow-popups allow-popups-to-escape-sandbox' : 'allow-popups allow-popups-to-escape-sandbox');
    const color = getComputedStyle(notice).color;
    frame.srcdoc = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><base target="_blank"><style>
      body{margin:0;display:flow-root;color:${color};font:14px/1.7 system-ui,sans-serif;overflow-wrap:anywhere}
      p{margin:0 0 .6em}p:last-child{margin-bottom:0}img{max-width:100%;height:auto}a{color:inherit}
      .ql-align-center{text-align:center}.ql-align-right{text-align:right}.ql-align-justify{text-align:justify}
      </style></head><body>${body}</body></html>`;
    if (rich) frame.addEventListener('load', () => {
      const content = frame.contentDocument?.body;
      if (!content) return;
      const resize = () => { frame.style.height = Math.ceil(content.getBoundingClientRect().height) + 'px'; };
      new ResizeObserver(resize).observe(content);
      resize();
    }, { once: true });
    notice.append(frame);
  },
  render(data, user, api) {
  window.NHBanners.notice(data.banner_notice);
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const message = (id, text) => { $(id).textContent = text; };
  async function run(id, fn) { try { await fn(); } catch (e) { message(id, e.message || '요청을 처리하지 못했어요.'); } }
  function button(text, fn) { const b = el('button', text, 'btn sm'); b.type = 'button'; b.onclick = fn; return b; }
  async function copyBanner(text, field, details, okMsg = '복사했어요. 원하는 곳에 붙여넣어 주세요.') {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else {
        details.open = true;
        const input = field || el('textarea');
        if (!field) { input.value = text; $('own-banner').append(input); }
        input.focus(); input.select();
        const copied = document.execCommand('copy');
        if (!field) input.remove();
        if (!copied) throw new Error();
      }
      message('banner-status', okMsg);
    } catch {
      details.open = true;
      field.focus(); field.select();
      message('banner-status', '자동 복사가 지원되지 않아요. 선택된 내용을 직접 복사해 주세요.');
    }
  }
  function ownBanner() {
    const box = $('own-banner'); box.replaceChildren();
    const row = data.own_banner; box.hidden = !row?.image_url;
    if (box.hidden) return;
    const escape = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const label = el('label', 'HTML 코드'), html = el('textarea');
    html.readOnly = true; html.rows = 2; html.setAttribute('aria-label', '내 배너 HTML 코드');
    html.value = `<a href="${escape(row.site_url)}" target="_blank" rel="noopener noreferrer"><img src="${escape(row.image_url)}" alt="${escape(row.name)}"></a>`;
    html.onclick = () => { html.select(); }; label.append(html);
    const address = el('input'); address.readOnly = true; address.value = row.image_url; address.setAttribute('aria-label', '배너 이미지 주소');
    address.onclick = () => { address.select(); };
    const syncAr = elImg => { if (elImg.naturalWidth && elImg.naturalHeight) elImg.style.setProperty('--img-ar', String(elImg.naturalWidth / elImg.naturalHeight)); };
    const image = el('img'); image.alt = row.name + ' 배너'; image.referrerPolicy = 'no-referrer';
    image.addEventListener('load', () => syncAr(image));
    image.src = row.image_url;
    if (image.complete) syncAr(image);
    image.onerror = () => image.replaceWith(el('span', '배너 이미지를 불러올 수 없어요.', 'banner-failed'));
    const details = el('details', undefined, 'own-banner-details');
    details.open = true;
    const addressLabel = el('label', '이미지 주소');
    addressLabel.append(address);
    details.append(el('summary', '코드와 주소 보기'), label, addressLabel);
    const preview = button('', () => copyBanner(row.image_url, address, details, '이미지 주소를 복사했어요. 원하는 곳에 붙여넣어 주세요.')); preview.classList.add('own-banner-copy'); preview.setAttribute('aria-label', row.name + ' 배너 이미지 주소 복사'); preview.append(image);
    const actions = el('div', undefined, 'own-banner-actions');
    actions.append(button('HTML 복사', () => copyBanner(html.value, html, details, 'HTML 코드를 복사했어요. 원하는 곳에 붙여넣어 주세요.')), button('이미지 주소 복사', () => copyBanner(row.image_url, address, details, '이미지 주소를 복사했어요. 원하는 곳에 붙여넣어 주세요.')));
    box.append(el('h3', '내 배너'), preview, actions, details);
  }
  function banners() {
    ownBanner();
    const list = $('banner-list'); list.replaceChildren();
    if (!data.banners.length) list.append(el('p', '아직 연결된 배너가 없어요.', 'home-muted'));
    for (const row of data.banners) {
      const entry = el('article', undefined, 'banner-entry'), a = el('a');
      a.href = row.site_url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', row.name + ' 홈페이지 (새 창)' + (row.has_new ? ' · 새 글 있음' : ''));
      const img = el('img'); img.alt = row.name + ' 배너'; img.referrerPolicy = 'no-referrer';
      img.addEventListener('load', () => { if (img.naturalWidth && img.naturalHeight) img.style.setProperty('--img-ar', String(img.naturalWidth / img.naturalHeight)); });
      img.src = row.image_url;
      if (img.complete && img.naturalWidth && img.naturalHeight) img.style.setProperty('--img-ar', String(img.naturalWidth / img.naturalHeight));
      img.onerror = () => img.replaceWith(el('span', '배너 이미지를 불러올 수 없어요.', 'banner-failed'));
      a.append(img, el('span', row.name, 'banner-name'));
      if (row.has_new) { const b = el('em', 'N', 'banner-new-badge'); b.setAttribute('aria-label', '새 글'); a.append(b); }
      entry.append(a);
      if (user.admin) entry.append(button('삭제', () => run('banner-status', async () => {
        if (!confirm(row.name + '님의 배너를 삭제할까요?')) return;
        await api('banner_delete', { id: Number(row.id) }); data.banners = data.banners.filter(b => b.id !== row.id); banners(); message('banner-status', '배너를 삭제했어요.');
      })));
      list.append(entry);
    }
    $('banner-form').hidden = !user.admin;
  }

  banners();
} };
