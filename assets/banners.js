'use strict';
// Shared banner contents for built-in (including MONO) and custom themes.
window.NHBanners = { render(data, user, api) {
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
        input.focus(); input.select();
        const copied = document.execCommand('copy');
        if (!field) input.remove();
        if (!copied) throw new Error();
      }
      message('banner-status', '복사했어요. 원하는 곳에 붙여넣어 주세요.');
    } catch {
      field.focus(); field.select();
      message('banner-status', '자동 복사가 지원되지 않아요. 선택된 내용을 직접 복사해 주세요.');
    }
  }
  function ownBanner() {
    const box = $('own-banner'); box.replaceChildren();
    const row = data.own_banner; box.hidden = !row?.image_url;
    if (box.hidden) return;
    const escape = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const label = el('label', 'HTML'), html = el('textarea');
    html.readOnly = true; html.rows = 3; html.setAttribute('aria-label', '내 배너 HTML 코드');
    html.value = `<a href="${escape(row.site_url)}" target="_blank" rel="noopener noreferrer"><img src="${escape(row.image_url)}" alt="${escape(row.name)}"></a>`;
    html.onclick = () => { html.select(); }; label.append(html);
    const address = el('input'); address.readOnly = true; address.value = row.image_url; address.setAttribute('aria-label', '배너 이미지 주소');
    address.onclick = () => { address.select(); };
    const image = el('img'); image.src = row.image_url; image.alt = row.name + ' 배너'; image.referrerPolicy = 'no-referrer';
    image.onerror = () => image.replaceWith(el('span', '배너 이미지를 불러올 수 없어요.', 'banner-failed'));
    const preview = button('', () => copyBanner(row.image_url, address)); preview.className = 'own-banner-copy'; preview.setAttribute('aria-label', row.name + ' 배너 이미지 주소 복사'); preview.append(image);
    box.append(label, button('HTML 복사', () => copyBanner(html.value, html)), preview, el('p', '배너를 클릭하면 이미지 주소가 복사돼요.', 'home-muted'), address);
  }
  function banners() {
    ownBanner();
    const list = $('banner-list'); list.replaceChildren();
    if (!data.banners.length) list.append(el('p', '아직 연결된 배너가 없어요.', 'home-muted'));
    for (const row of data.banners) {
      const entry = el('article', undefined, 'banner-entry'), a = el('a');
      a.href = row.site_url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', row.name + ' 홈페이지 (새 창)');
      const img = el('img'); img.src = row.image_url; img.alt = row.name + ' 배너'; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      img.onerror = () => img.replaceWith(el('span', '배너 이미지를 불러올 수 없어요.', 'banner-failed'));
      a.append(img, el('span', row.name)); entry.append(a);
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
