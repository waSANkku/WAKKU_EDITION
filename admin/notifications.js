'use strict';
// 관리자 > 알림: 새 댓글·방명록·회원 게시글·가입/이웃 신청 통합 조회 및 읽음 처리.
(() => {
  const listEl = $('notif-list');
  const rangeEl = $('notif-range');
  const metaEl = $('notif-meta');
  let state = null;
  let filter = 'all';

  try {
    const saved = localStorage.getItem('wakku-notif-range');
    if (saved !== null && rangeEl && [...rangeEl.options].some(o => o.value === saved)) {
      rangeEl.value = saved;
    }
  } catch {}

  const KIND_INFO = {
    comment: ['댓글', 'notif-comment'],
    guestbook: ['방명록', 'notif-guestbook'],
    post: ['회원 글', 'notif-post'],
    member_pending: ['가입 승인', 'pending'],
    neighbor_pending: ['이웃 신청', 'pending'],
  };

  function rangeCutoff() {
    const days = Number(rangeEl?.value);
    if (!Number.isFinite(days) || days <= 0) return '';
    const d = new Date(Date.now() - days * 86400000);
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  function updateBadge() {
    const badge = $('notif-nav-badge');
    if (!badge || !state) return;
    const n = state.unread_count || 0;
    badge.hidden = !n;
    badge.textContent = n > 99 ? '99+' : String(n);
  }

  async function markOneRead(item) {
    if (!item.unread || item.action_needed) return;
    item.unread = false;
    state.unread_count = Math.max(0, (state.unread_count || 0) - 1);
    updateBadge();
    try {
      await api('notification_seen', { uid: item.uid });
    } catch {}
    draw();
  }

  function draw() {
    if (!state) return;
    updateBadge();
    const cutoff = rangeCutoff();
    const items = (state.items || []).filter(item => {
      if (filter === 'pending') { if (!item.action_needed) return false; }
      else if (filter !== 'all') { if (item.kind !== filter) return false; }
      if (!item.action_needed && cutoff && item.created_at < cutoff) return false;
      return true;
    });
    const unreadInView = items.filter(i => i.unread).length;
    if (metaEl) metaEl.textContent = `표시 ${items.length}건 · 미확인 ${unreadInView}건`;

    if (!items.length) {
      listEl.replaceChildren(node('p', '선택한 조건에 해당하는 알림이 없어요.', 'hint'));
      return;
    }

    listEl.replaceChildren(...items.map(item => {
      const btns = [];
      if (item.url && item.url.startsWith('#')) {
        btns.push(action('이동', () => { location.hash = item.url.slice(1); }));
      } else {
        const openBtn = link('열기', item.url || '#content');
        openBtn.target = '_blank';
        openBtn.rel = 'noopener noreferrer';
        openBtn.addEventListener('click', () => { markOneRead(item); });
        btns.push(openBtn);
      }
      if (item.unread && !item.action_needed) {
        btns.push(action('읽음', () => markOneRead(item)));
      }
      const head = `${item.actor} · ${item.title}`;
      const sub = [item.space, item.created_at.slice(0, 16)].filter(Boolean).join(' · ');
      const row = record(head, sub, btns);
      if (item.unread) row.classList.add('notif-record', 'unread');
      else row.classList.add('notif-record');

      const [kLabel, kCls] = KIND_INFO[item.kind] || ['알림', ''];
      const strong = row.firstChild.querySelector('strong');
      if (strong) {
        strong.prepend(node('span', kLabel, 'badge ' + kCls));
        if (item.is_secret) strong.append(node('span', '비밀', 'badge notif-secret'));
        if (item.unread && !item.action_needed) strong.append(node('span', 'N', 'badge new'));
      }
      if (item.excerpt) row.firstChild.append(node('p', item.excerpt, 'notif-excerpt'));
      return row;
    }));
  }

  async function loadNotifications(silent) {
    state = (await api('notifications')).data;
    if (!silent || !$('notifications').hidden) draw();
    else updateBadge();
  }
  window.loadNotifications = loadNotifications;

  document.querySelectorAll('[data-nfilter]').forEach(btn => {
    btn.onclick = () => {
      filter = btn.dataset.nfilter;
      document.querySelectorAll('[data-nfilter]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      draw();
    };
  });

  if (rangeEl) {
    rangeEl.onchange = () => {
      try { localStorage.setItem('wakku-notif-range', rangeEl.value); } catch {}
      draw();
    };
  }

  $('notif-refresh-btn').onclick = () => run(async () => {
    const b = $('notif-refresh-btn');
    b.disabled = true;
    try {
      await loadNotifications(false);
      notice('알림을 새로고침했어요.');
    } finally { b.disabled = false; }
  });

  $('notif-seen-btn').onclick = () => run(async () => {
    await api('notification_seen', { all: true });
    await loadNotifications(false);
    notice('모든 알림을 읽음으로 표시했어요.');
  });
})();
