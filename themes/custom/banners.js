
'use strict';
(() => {
  // Self-contained: banner rendering must not depend on a separately uploaded helper.
  function renderBanners(data, user, api) {
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const message = (id, text) => { $(id).textContent = text; };
  async function run(id, fn) { try { await fn(); } catch (e) { message(id, e.message || '요청을 처리하지 못했어요.'); } }
  function button(text, fn) { const b = el('button', text); b.type = 'button'; b.onclick = fn; return b; }
  async function copyBanner(text, field) {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else {
        const input = field || el('textarea');
        if (!field) { input.value = text; $('own-banner').append(input); }
        input.hidden = false; input.focus(); input.select();
        const copied = document.execCommand('copy');
        if (!field) input.remove(); else input.hidden = true;
        if (!copied) throw new Error();
      }
      const feedback = $('banner-copy-feedback');
      clearTimeout(feedback.hideTimer);
      feedback.textContent = '✓ 이미지 주소를 복사했어요';
      feedback.classList.add('is-visible');
      feedback.hideTimer = setTimeout(() => { feedback.classList.remove('is-visible'); feedback.textContent = ''; }, 2800);
    } catch {
      field.hidden = false; field.focus(); field.select();
      message('banner-status', '자동 복사가 지원되지 않아요. 선택된 내용을 직접 복사해 주세요.');
    }
  }
  function ownBanner() {
    const box = $('own-banner'); box.replaceChildren();
    const row = data.own_banner; box.hidden = !row?.image_url;
    if (box.hidden) return;
    const address = el('input'); address.readOnly = true; address.value = row.site_url; address.setAttribute('aria-label', '내 홈페이지 주소');
    address.onclick = () => { address.select(); };
    const imageAddress = el('textarea'); imageAddress.value = row.image_url; imageAddress.readOnly = true; imageAddress.hidden = true; imageAddress.setAttribute('aria-label', '복사할 배너 이미지 주소');
    const image = el('img'); image.src = row.image_url; image.alt = row.name + ' 배너'; image.referrerPolicy = 'no-referrer';
    image.onerror = () => image.replaceWith(el('span', '배너 이미지를 불러올 수 없어요.', 'banner-failed'));
    const preview = button('', () => copyBanner(row.image_url, imageAddress)); preview.className = 'own-banner-copy'; preview.setAttribute('aria-label', row.name + ' 배너 이미지 주소 복사'); preview.append(image);
    const feedback = el('p', '', 'banner-copy-feedback'); feedback.id = 'banner-copy-feedback'; feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite');
    preview.title = '클릭하면 배너 이미지 주소가 복사됩니다';
    box.append(preview, address, imageAddress, feedback);
  }
  function banners() {
    const notice = $('banner-notice'); notice.replaceChildren();
    const body = data.banner_notice?.body || ''; notice.hidden = !body.trim();
    if (!notice.hidden) {
      const frame = el('iframe'); frame.title = '배너 공지'; frame.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');
      const color = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#111';
      frame.srcdoc = '<!doctype html><meta charset="utf-8"><base target="_blank"><style>body{margin:0;padding:0;color:'+color+';font:14px/1.7 sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}a{color:inherit}</style>'+body;
      notice.append(frame);
    }
    ownBanner();
    const list = $('banner-list'); list.replaceChildren();
    if (!data.banners.length) list.append(el('p', '아직 연결된 배너가 없어요.', 'home-muted'));
    for (const row of data.banners) {
      const entry = el('article', undefined, 'banner-entry'), a = el('a');
      a.href = row.site_url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', row.name + ' 홈페이지 (새 창)');
      const img = el('img'); img.src = row.image_url; img.alt = row.name + ' 배너'; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      img.onerror = () => img.replaceWith(el('span', '배너 이미지를 불러올 수 없어요.', 'banner-failed'));
      a.append(img, el('span', row.name, 'banner-name')); entry.append(a);
      list.append(entry);
    }
    $('banner-form').hidden = !user.admin;
  }

  banners();
  }
  const $ = id => document.getElementById(id), root = new URL('../../', document.currentScript.src);
  const panel = $('banner-panel'), trigger = $('banner-open');
  let user = {}, data;
  async function api(route, body) {
    const response = await fetch(new URL('api/index.php?r=' + route, root), {
      method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json', 'X-CSRF-Token': user.csrf },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const out = await response.json();
    if (!response.ok || !out.success) throw new Error(out.error || '요청을 처리하지 못했어요.');
    return out.data;
  }
  let activeAnchor = trigger;
  const close = () => { panel.close(); trigger.setAttribute('aria-expanded', 'false'); activeAnchor?.setAttribute('aria-expanded', 'false'); };
  window.WakkuBannerOpen = (anchor = trigger, settings = null) => {
    if (panel.open) { close(); return; }
    activeAnchor = anchor || trigger;
    if (settings) window.WakkuTheme?.bannerStyle(settings);
    const bounds = activeAnchor.getBoundingClientRect();
    panel.style.setProperty('--panel-max', Math.max(140, innerHeight - 32) + 'px');
    panel.show(); trigger.setAttribute('aria-expanded', 'true');
    if (activeAnchor !== trigger) {
      const width = Math.min(panel.getBoundingClientRect().width, innerWidth - 32), height = Math.min(panel.getBoundingClientRect().height, innerHeight - 32);
      Object.assign(panel.style, { position: 'fixed', right: 'auto', bottom: 'auto', left: Math.max(16, Math.min(bounds.left, innerWidth - width - 16)) + 'px', top: Math.max(16, Math.min(bounds.bottom + 10, innerHeight - height - 16)) + 'px' });
    } else { Object.assign(panel.style, { position: '', right: '', bottom: '', left: '', top: '' }); }
    activeAnchor.setAttribute('aria-expanded', 'true');
  };
  trigger.onclick = () => window.WakkuBannerOpen(trigger);
  panel.querySelector('[data-close]').onclick = () => { close(); activeAnchor?.focus(); };
  panel.addEventListener('close', () => trigger.setAttribute('aria-expanded', 'false'));
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close(); trigger.focus(); } });
  document.addEventListener('pointerdown', e => { if (panel.open && !panel.contains(e.target) && !activeAnchor?.contains(e.target)) close(); });
  $('banner-form').onsubmit = async e => {
    e.preventDefault(); const form = e.target, button = form.querySelector('button'); button.disabled = true;
    try {
      const values = Object.fromEntries(new FormData(form)), out = await api('banner_save', values);
      data.banners.push({ ...values, id: out.id }); renderBanners(data, user, api); form.reset();
      $('banner-status').textContent = '배너를 추가했어요.';
    } catch (error) { $('banner-status').textContent = error.message; }
    finally { button.disabled = false; }
  };
  (async () => {
    data = await api('home'); renderBanners(data, user, api);
    user = await api('me'); renderBanners(data, user, api);
  })().catch(error => { $('banner-status').textContent = error.message || '배너를 불러오지 못했어요.'; });
})();
