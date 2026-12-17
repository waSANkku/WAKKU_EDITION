'use strict';
// 관리자 > 회원 관리: 회원제 모드 설정(사용 안 함 / 자유 가입 / 승인제), 가입 승인 및 회원 상태·메모 관리.
(() => {
  const settingsForm = $('member-settings-form');
  const editForm = $('member-edit-form');
  const pendingBox = $('member-pending-box');
  const pendingList = $('member-pending-list');
  const memberList = $('member-list');
  let state = null;
  let filter = 'all';

  const STATUS_LABELS = { active: '활성', pending: '승인 대기', suspended: '정지' };

  function updateBadge() {
    const badge = $('member-nav-badge');
    if (!badge || !state) return;
    const n = state.pending_count || 0;
    badge.hidden = !n;
    badge.textContent = n > 99 ? '99+' : String(n);
  }

  function openEdit(m) {
    editForm.elements.id.value = String(m.id);
    editForm.elements.nick.value = m.nick || '';
    editForm.elements.status.value = m.status || 'active';
    editForm.elements.memo.value = m.memo || '';
    editForm.elements.new_password.value = '';
    const avatarRow = $('member-edit-avatar-row');
    if (avatarRow) {
      avatarRow.hidden = !m.avatar;
      editForm.elements.avatar_clear.checked = false;
    }
    $('member-edit-title').textContent = `${m.nick} (@${m.username}) 정보 수정`;
    editForm.hidden = false;
    editForm.scrollIntoView({ block: 'nearest' });
    editForm.elements.nick.focus();
  }

  const adminIdField = $('member-admin-id-field');

  function syncSettingsFields() {
    if (!settingsForm || !adminIdField) return;
    adminIdField.hidden = settingsForm.elements.mode.value === 'off';
  }

  function draw() {
    if (!state) return;
    updateBadge();
    if (settingsForm) {
      settingsForm.elements.mode.value = state.settings?.mode || 'off';
      settingsForm.elements.signup_notice.value = state.settings?.signup_notice || '';
      if (settingsForm.elements.admin_username) {
        settingsForm.elements.admin_username.value = state.settings?.admin_username || '';
      }
      syncSettingsFields();
    }
    const all = state.members || [];
    const pending = all.filter(m => m.status === 'pending');
    pendingBox.hidden = !pending.length;
    pendingList.replaceChildren(...pending.map(m => {
      const mIp = m.last_ip || m.signup_ip || '';
      const pBtns = [
        action('승인', async () => {
          await api('member_approve', { id: m.id });
          await loadMembers(false);
          notice(`${m.nick} 회원을 승인했어요.`);
        }),
        action('삭제', async () => {
          if (!confirm(`"${m.nick} (@${m.username})" 가입 신청을 거절·삭제할까요?`)) return;
          await api('member_delete', { id: m.id });
          await loadMembers(false);
          notice('가입 신청을 삭제했어요.');
        })
      ];
      if (mIp) {
        pBtns.push(action('IP 차단', () => window.banBySource?.('member', m.id, `${m.nick} (@${m.username})`)));
      }
      const r = record(`${m.nick} (@${m.username})`, [`신청일: ${m.created_at}`, mIp ? `IP ${mIp}` : ''].filter(Boolean).join(' · '), pBtns);
      if (m.avatar) {
        const av = node('img'); av.src = '../' + m.avatar; av.alt = ''; av.className = 'member-row-avatar';
        r.firstChild.querySelector('strong').prepend(av);
      }
      r.firstChild.querySelector('strong').append(node('span', '대기', 'badge pending'));
      if (m.bio) r.firstChild.append(node('p', `가입 인사: ${m.bio}`, 'member-bio'));
      return r;
    }));

    const rows = all.filter(m => {
      if (filter === 'active') return m.status === 'active';
      if (filter === 'suspended') return m.status === 'suspended';
      return m.status !== 'pending';
    });
    $('member-count').textContent = `회원 목록 (${rows.length})`;
    memberList.replaceChildren(...(rows.length ? rows.map(m => {
      const mIp = m.last_ip || m.signup_ip || '';
      const sub = [
        `가입 ${m.created_at.slice(0, 10)}`,
        m.last_login_at ? `최근 로그인 ${m.last_login_at.slice(0, 16)}` : '로그인 기록 없음',
        mIp ? `IP ${mIp}` : '',
        m.memo ? `메모: ${m.memo}` : ''
      ].filter(Boolean).join(' · ');
      const btns = [];
      if (m.status !== 'active') {
        btns.push(action('승인/활성', async () => {
          await api('member_approve', { id: m.id });
          await loadMembers(false);
          notice(`${m.nick} 회원을 활성 상태로 변경했어요.`);
        }));
      }
      btns.push(action('수정', () => openEdit(m)));
      if (mIp) {
        btns.push(action('IP 차단', () => window.banBySource?.('member', m.id, `${m.nick} (@${m.username})`)));
      }
      btns.push(action('삭제', async () => {
        if (!confirm(`"${m.nick} (@${m.username})" 회원을 삭제할까요?\n작성한 글과 댓글은 남지만 작성자 연결은 해제돼요.`)) return;
        await api('member_delete', { id: m.id });
        if (editForm.elements.id.value === String(m.id)) editForm.hidden = true;
        await loadMembers(false);
        notice('회원을 삭제했어요.');
      }));
      const r = record(`${m.nick} (@${m.username})`, sub, btns);
      if (m.avatar) {
        const av = node('img'); av.src = '../' + m.avatar; av.alt = ''; av.className = 'member-row-avatar';
        r.firstChild.querySelector('strong').prepend(av);
      }
      if (m.status !== 'active') {
        r.firstChild.querySelector('strong').append(node('span', STATUS_LABELS[m.status] || m.status, 'badge ' + m.status));
      }
      if (m.bio) r.firstChild.append(node('p', m.bio, 'member-bio'));
      return r;
    }) : [node('p', '조건에 맞는 회원이 없어요.', 'hint')]));
  }

  async function loadMembers(silent) {
    state = (await api('members')).data;
    if (!silent || !$('members').hidden) draw();
    else updateBadge();
  }
  window.loadMembers = loadMembers;

  document.querySelectorAll('[data-mfilter]').forEach(btn => {
    btn.onclick = () => {
      filter = btn.dataset.mfilter;
      document.querySelectorAll('[data-mfilter]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      draw();
    };
  });

  if (settingsForm) {
    settingsForm.elements.mode.addEventListener('change', () => {
      syncSettingsFields();
      if (settingsForm.elements.mode.value !== 'off' && settingsForm.elements.admin_username && !settingsForm.elements.admin_username.value.trim()) {
        settingsForm.elements.admin_username.focus();
      }
    });
    syncSettingsFields();
    settingsForm.onsubmit = e => {
      e.preventDefault();
      const payload = values(settingsForm);
      payload.admin_username = (payload.admin_username || '').trim().toLowerCase();
      if (payload.mode !== 'off' && !payload.admin_username) {
        syncSettingsFields();
        settingsForm.elements.admin_username?.focus();
        notice('회원제를 사용하려면 관리자 로그인 아이디를 입력해 주세요.', true);
        return;
      }
      run(async () => {
        const b = settingsForm.querySelector('button[type=submit]');
        b.disabled = true;
        try {
          await api('member_settings_save', payload);
          await loadMembers(false);
          notice('회원제 설정을 저장했어요.');
        } finally { b.disabled = false; }
      });
    };
  }

  if (editForm) {
    editForm.onsubmit = e => {
      e.preventDefault();
      run(async () => {
        const b = editForm.querySelector('button[type=submit]');
        b.disabled = true;
        try {
          await api('member_update', {
            id: Number(editForm.elements.id.value),
            nick: editForm.elements.nick.value.trim(),
            status: editForm.elements.status.value,
            memo: editForm.elements.memo.value.trim(),
            new_password: editForm.elements.new_password.value,
            avatar_clear: !!editForm.elements.avatar_clear?.checked
          });
          editForm.hidden = true;
          await loadMembers(false);
          notice('회원 정보를 수정했어요.');
        } finally { b.disabled = false; }
      });
    };
  }
})();
