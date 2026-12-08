'use strict';
(() => {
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
  const renderPanel = () => window.NHBanners?.render(data, user, api);
  let activeAnchor = trigger;
  const close = () => { if (panel.open) panel.close(); };
  window.WakkuBannerOpen = (anchor = trigger, settings = null) => {
    if (panel.open) { close(); return; }
    activeAnchor = anchor || trigger;
    window.WakkuTheme?.bannerStyle(settings || {});
    panel.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    activeAnchor.setAttribute('aria-expanded', 'true');
  };
  trigger.onclick = () => window.WakkuBannerOpen(trigger);
  panel.querySelector('[data-close]')?.addEventListener('click', () => { close(); activeAnchor?.focus(); });
  panel.addEventListener('click', e => { if (e.target === panel) close(); });
  panel.addEventListener('close', () => {
    window.WakkuTheme?.bannerStyle({});
    trigger.setAttribute('aria-expanded', 'false');
    activeAnchor?.setAttribute('aria-expanded', 'false');
  });
  $('banner-form').onsubmit = async e => {
    e.preventDefault(); const form = e.target, button = form.querySelector('button'); button.disabled = true;
    try {
      const values = Object.fromEntries(new FormData(form)), out = await api('banner_save', values);
      data.banners.push({ ...values, id: out.id }); renderPanel(); form.reset();
      $('banner-status').textContent = '배너를 추가했어요.';
    } catch (error) { $('banner-status').textContent = error.message; }
    finally { button.disabled = false; }
  };
  (async () => {
    data = await api('home'); renderPanel();
    user = await api('me').catch(() => ({})); renderPanel();
  })().catch(error => { $('banner-status').textContent = error.message || '배너를 불러오지 못했어요.'; });
})();
