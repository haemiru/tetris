// 인증 + 화면 라우팅 + 관리자 페이지 로직
(() => {
  const cfg = window.TETRIS_CONFIG || {};
  const screens = {
    loading: document.getElementById('screen-loading'),
    setup:   document.getElementById('screen-setup'),
    auth:    document.getElementById('screen-auth'),
    pending: document.getElementById('screen-pending'),
    game:    document.getElementById('screen-game'),
    admin:   document.getElementById('screen-admin'),
  };

  function show(name) {
    Object.entries(screens).forEach(([k, el]) => el.classList.toggle('hidden', k !== name));
    if (name !== 'game') window.TetrisGame.stop();
  }

  // config.js 미설정 가드
  if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.includes('YOUR-PROJECT') ||
      !cfg.SUPABASE_ANON_KEY || cfg.SUPABASE_ANON_KEY.includes('YOUR-ANON')) {
    show('setup');
    return;
  }

  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);

  // ---------- 프로필 조회 후 라우팅 ----------
  async function routeForUser(user) {
    const { data, error } = await sb
      .from('tt_profiles')
      .select('email, approved, role')
      .eq('id', user.id)
      .maybeSingle();

    if (error) { console.error(error); setAuthMsg('프로필 조회 실패: ' + error.message, true); show('auth'); return; }

    // 트리거 지연 등으로 프로필이 아직 없을 수 있음
    const profile = data || { email: user.email, approved: false, role: 'user' };

    if (profile.role === 'admin') { renderAdmin(user, profile); return; }
    if (profile.approved) { renderGame(user, profile); return; }

    document.getElementById('pendingEmail').textContent = profile.email || user.email;
    show('pending');
  }

  function renderGame(user, profile) {
    document.getElementById('gameUser').textContent = profile.email || user.email;
    document.getElementById('gotoAdmin').classList.toggle('hidden', profile.role !== 'admin');
    show('game');
    window.TetrisGame.start();
  }

  // ---------- 관리자 페이지 ----------
  async function renderAdmin(user) {
    show('admin');
    await loadAdminRows();
  }

  async function loadAdminRows() {
    const tbody = document.getElementById('adminRows');
    const msg = document.getElementById('adminMsg');
    msg.textContent = '불러오는 중…';
    const { data, error } = await sb
      .from('tt_profiles')
      .select('id, email, approved, role, created_at')
      .order('created_at', { ascending: true });

    if (error) { msg.textContent = '조회 실패: ' + error.message; return; }
    msg.textContent = '';
    tbody.innerHTML = '';

    data.forEach(p => {
      const tr = document.createElement('tr');
      const date = (p.created_at || '').slice(0, 10);
      const rolePill = p.role === 'admin'
        ? '<span class="pill admin">관리자</span>'
        : '<span class="pill">사용자</span>';
      const statusPill = p.approved
        ? '<span class="pill yes">승인됨</span>'
        : '<span class="pill no">대기</span>';
      const actionBtn = p.approved
        ? `<button class="btn ghost sm" data-act="revoke" data-id="${p.id}">승인취소</button>`
        : `<button class="btn ok sm" data-act="approve" data-id="${p.id}">승인</button>`;

      tr.innerHTML =
        `<td>${escapeHtml(p.email || '')}</td>` +
        `<td>${rolePill}</td>` +
        `<td>${statusPill}</td>` +
        `<td>${date}</td>` +
        `<td><div class="row-actions">${p.role === 'admin' ? '<span class="sub" style="color:var(--muted)">—</span>' : actionBtn}</div></td>`;
      tbody.appendChild(tr);
    });
  }

  async function setApproval(id, approved) {
    const msg = document.getElementById('adminMsg');
    const { error } = await sb.from('tt_profiles').update({ approved }).eq('id', id);
    if (error) { msg.textContent = '변경 실패: ' + error.message; return; }
    await loadAdminRows();
  }

  document.getElementById('adminRows').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    setApproval(btn.dataset.id, btn.dataset.act === 'approve');
  });
  document.getElementById('adminRefresh').addEventListener('click', loadAdminRows);
  document.getElementById('adminPlay').addEventListener('click', () => {
    show('game'); window.TetrisGame.start();
    document.getElementById('gotoAdmin').classList.remove('hidden');
    sb.auth.getUser().then(({ data }) => {
      if (data?.user) document.getElementById('gameUser').textContent = data.user.email;
    });
  });
  document.getElementById('gotoAdmin').addEventListener('click', () => bootstrap());

  // ---------- 로그인 / 회원가입 ----------
  let mode = 'login';
  const emailEl = document.getElementById('email');
  const pwEl = document.getElementById('password');
  const authMsgEl = document.getElementById('authMsg');

  function setAuthMsg(text, isErr) {
    authMsgEl.textContent = text || '';
    authMsgEl.className = 'msg ' + (isErr ? 'err' : 'ok');
  }

  function setMode(m) {
    mode = m;
    document.getElementById('authTitle').textContent = m === 'login' ? '로그인' : '회원가입';
    document.getElementById('authSubmit').textContent = m === 'login' ? '로그인' : '회원가입';
    document.getElementById('authSwitch').innerHTML = m === 'login'
      ? '계정이 없으신가요? <a id="toSignup">회원가입</a>'
      : '이미 계정이 있으신가요? <a id="toLogin">로그인</a>';
    pwEl.setAttribute('autocomplete', m === 'login' ? 'current-password' : 'new-password');
    wireSwitchLinks();
    setAuthMsg('');
  }

  function wireSwitchLinks() {
    const s = document.getElementById('toSignup');
    const l = document.getElementById('toLogin');
    if (s) s.onclick = () => setMode('signup');
    if (l) l.onclick = () => setMode('login');
  }

  async function submitAuth() {
    const email = emailEl.value.trim();
    const password = pwEl.value;
    if (!email || !password) { setAuthMsg('이메일과 비밀번호를 입력하세요.', true); return; }
    if (password.length < 6) { setAuthMsg('비밀번호는 6자 이상이어야 합니다.', true); return; }

    const btn = document.getElementById('authSubmit');
    btn.disabled = true;
    try {
      if (mode === 'login') {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) { setAuthMsg(translateError(error.message), true); return; }
        // onAuthStateChange 가 라우팅 처리
      } else {
        const { data, error } = await sb.auth.signUp({ email, password });
        if (error) { setAuthMsg(translateError(error.message), true); return; }
        if (data.session) {
          setAuthMsg('가입 완료! 승인 대기 화면으로 이동합니다.', false);
        } else {
          setAuthMsg('확인 메일을 보냈습니다. 이메일 인증 후 로그인하세요.', false);
          setMode('login');
        }
      }
    } finally {
      btn.disabled = false;
    }
  }

  document.getElementById('authSubmit').addEventListener('click', submitAuth);
  pwEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitAuth(); });
  wireSwitchLinks();

  // ---------- 로그아웃 ----------
  async function logout() { await sb.auth.signOut(); show('auth'); setMode('login'); }
  document.getElementById('pendingLogout').addEventListener('click', logout);
  document.getElementById('gameLogout').addEventListener('click', logout);
  document.getElementById('adminLogout').addEventListener('click', logout);

  // ---------- 승인 대기 새로고침 ----------
  document.getElementById('pendingRefresh').addEventListener('click', async () => {
    const { data } = await sb.auth.getUser();
    if (data?.user) routeForUser(data.user);
  });

  // ---------- 부트스트랩 ----------
  async function bootstrap() {
    const { data } = await sb.auth.getSession();
    if (data.session?.user) routeForUser(data.session.user);
    else { show('auth'); setMode('login'); }
  }

  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' && session?.user) routeForUser(session.user);
    else if (event === 'SIGNED_OUT') { show('auth'); setMode('login'); }
  });

  // ---------- 유틸 ----------
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function translateError(m) {
    if (/Invalid login credentials/i.test(m)) return '이메일 또는 비밀번호가 올바르지 않습니다.';
    if (/already registered/i.test(m)) return '이미 가입된 이메일입니다.';
    if (/email/i.test(m) && /confirm/i.test(m)) return '이메일 인증이 필요합니다. 메일을 확인하세요.';
    return m;
  }

  bootstrap();
})();
