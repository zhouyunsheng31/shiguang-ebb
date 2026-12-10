(() => {
  'use strict';

  const DAY = 24 * 60 * 60 * 1000;
  const INTERVALS = [1, 2, 4, 7, 15, 30];
  const STORAGE = 'sg.local.v1';
  const ONBOARDED = 'sg.onboarded.v1';
  const HINT = 'sg.hint.v1';
  const MIN_KEY = 'sg.min.v1';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const S = {
    user: null,
    items: [],
    reviews: [],
    selectedMin: 15,
    cursor: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    selectedDate: null,
    onboardItems: [],
    hintDismissed: false,
  };

  let authMode = 'login';
  let imm = null;
  let toastTimer = null;

  /* ---------------- 小工具 ---------------- */

  function uid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function startOfToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function dateKey(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function monthStart(d) {
    return new Date(d.getFullYear(), d.getMonth(), 1);
  }

  function relDay(ts) {
    const d = new Date(ts);
    const that = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diff = Math.round((that - startOfToday()) / DAY);
    if (diff === 0) return '今天';
    if (diff === 1) return '明天';
    if (diff === 2) return '后天';
    if (diff === -1) return '昨天';
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }

  function fmtDateTime(ts) {
    const d = new Date(ts);
    return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function fmtClock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function fmtDateLong(ts) {
    const d = new Date(ts);
    return `${d.getMonth() + 1}月${d.getDate()}日 ${WEEK[d.getDay()]}`;
  }

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }

  async function api(path, opts = {}) {
    const res = await fetch(path, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      ...opts,
    });
    let data = {};
    try {
      data = await res.json();
    } catch (_) {
      /* ignore */
    }
    if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
    return data;
  }

  /* ---------------- 本地数据 ---------------- */

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE);
      if (!raw) return { items: [], reviews: [] };
      const data = JSON.parse(raw);
      return {
        items: Array.isArray(data.items) ? data.items : [],
        reviews: Array.isArray(data.reviews) ? data.reviews : [],
      };
    } catch (_) {
      return { items: [], reviews: [] };
    }
  }

  function saveLocal() {
    const data = {
      items: S.items.map((i) => ({ id: i.id, title: i.title, created_at: i.created_at })),
      reviews: S.reviews.map((r) => ({
        id: r.id,
        item_id: r.item_id,
        stage: r.stage,
        due_at: r.due_at,
        completed_at: r.completed_at || null,
        duration_sec: r.duration_sec || 0,
        title: r.title,
      })),
    };
    try {
      localStorage.setItem(STORAGE, JSON.stringify(data));
    } catch (_) {
      /* 存储满了也不打断使用 */
    }
  }

  /* ---------------- 派生数据 ---------------- */

  function dueReviews() {
    const now = Date.now();
    return S.reviews
      .filter((r) => !r.completed_at && r.due_at <= now)
      .sort((a, b) => a.due_at - b.due_at);
  }

  function pendingReviews() {
    return S.reviews.filter((r) => !r.completed_at);
  }

  function nextUpcoming() {
    const now = Date.now();
    return pendingReviews()
      .filter((r) => r.due_at > now)
      .sort((a, b) => a.due_at - b.due_at)[0] || null;
  }

  function stageText(stage) {
    return `第${stage + 1}次`;
  }

  /* ---------------- 渲染：顶栏 ---------------- */

  function renderAuth() {
    const el = $('#authArea');
    if (S.user) {
      el.innerHTML = `
        <div class="user-chip">
          <span class="avatar">${esc((S.user.name || '拾').slice(0, 1))}</span>
          <span>${esc(S.user.name)}</span>
          <button class="logout-btn" data-action="logout" title="退出登录" aria-label="退出登录">
            <svg class="icon"><use href="#i-logout"/></svg>
          </button>
        </div>`;
      return;
    }
    const hint = S.hintDismissed
      ? ''
      : `<div class="login-hint" data-action="login-open">
           <svg class="icon hint-arrow"><use href="#i-chevron-left"/></svg>
           <span>登录后可同步</span>
           <button class="hint-close" data-action="dismiss-hint" aria-label="关闭提示">
             <svg class="icon"><use href="#i-close"/></svg>
           </button>
         </div>`;
    el.innerHTML = `<button class="btn outlined" data-action="login-open">登录 / 注册</button>${hint}`;
  }

  /* ---------------- 渲染：今日复习 ---------------- */

  function renderHero() {
    const el = $('#reviewCard');
    const due = dueReviews();
    const today = new Date();
    const overdue = due.filter((r) => r.due_at < startOfToday()).length;

    const head = `
      <div class="hero-top">
        <div class="hero-label">
          <svg class="icon"><use href="#i-timer"/></svg>
          今日复习
        </div>
        <div class="hero-date">${fmtDateLong(today.getTime())}</div>
      </div>`;

    if (!due.length) {
      const next = nextUpcoming();
      el.innerHTML = `
        ${head}
        <div class="hero-main">
          <div class="hero-count"><span class="num">0</span><span class="unit">项待复习</span></div>
        </div>
        <p class="hero-empty">
          ${
            next
              ? `今天没有到期内容，下一轮在 <strong>${relDay(next.due_at)}</strong>。先把今天新学的记下来吧。`
              : '今天没有到期内容。先记录今天学到的东西，复习计划会自动排好。'
          }
        </p>
        <div class="hero-bottom">
          <button class="start-btn ghost" data-action="focus-compose">
            记录今天所学
            <svg class="icon"><use href="#i-arrow-right"/></svg>
          </button>
        </div>`;
      return;
    }

    const chips = due
      .slice(0, 5)
      .map(
        (r) =>
          `<span class="hero-chip"><span class="stage">${stageText(r.stage)}</span>${esc(r.title)}</span>`
      )
      .join('');
    const more =
      due.length > 5 ? `<span class="hero-chip">还有 ${due.length - 5} 项</span>` : '';

    const timeChips = [5, 10, 15, 25, 45]
      .map(
        (m) =>
          `<button type="button" class="tchip ${m === S.selectedMin ? 'active' : ''}" data-action="pick-time" data-min="${m}">${m} 分钟</button>`
      )
      .join('');

    el.innerHTML = `
      ${head}
      <div class="hero-main">
        <div class="hero-count"><span class="num">${due.length}</span><span class="unit">项</span></div>
        <div class="hero-copy">${
          overdue > 0 ? `其中 ${overdue} 项已逾期，先从最早的开始` : '都到时间了，趁现在'
        }</div>
      </div>
      <div class="hero-list">${chips}${more}</div>
      <div class="hero-bottom">
        <div class="timer-picker">
          <div class="timer-label">专注时长</div>
          <div class="tchips">${timeChips}</div>
        </div>
        <button class="start-btn" data-action="start-review">
          开始复习
          <svg class="icon"><use href="#i-arrow-right"/></svg>
        </button>
      </div>`;
  }

  /* ---------------- 渲染：今日记录 ---------------- */

  function renderTodayList() {
    const el = $('#todayList');
    const todayKey = dateKey(Date.now());
    const list = S.items.filter((i) => dateKey(i.created_at) === todayKey);

    if (!list.length) {
      el.innerHTML = '<p class="empty-hint">今天还没有记录，写下第一条吧。</p>';
      return;
    }

    el.innerHTML = list
      .map((item) => {
        const rv = S.reviews.find((r) => r.item_id === item.id && !r.completed_at);
        const dueText = rv ? `${relDay(rv.due_at)} · ${stageText(rv.stage)}` : '已排完';
        return `<span class="item-pill">
          <span class="check"><svg class="icon"><use href="#i-check"/></svg></span>
          <span>${esc(item.title)}</span>
          <span class="due">${dueText}</span>
          <button class="del" data-action="delete-item" data-id="${esc(item.id)}" aria-label="删除">
            <svg class="icon"><use href="#i-trash"/></svg>
          </button>
        </span>`;
      })
      .join('');
  }

  /* ---------------- 渲染：日历 ---------------- */

  function renderCalendar() {
    const y = S.cursor.getFullYear();
    const m = S.cursor.getMonth();
    $('#calTitle').textContent = `${y}年${m + 1}月`;

    const first = new Date(y, m, 1);
    const offset = (first.getDay() + 6) % 7;
    const gridStart = new Date(y, m, 1 - offset);
    const todayKey = dateKey(Date.now());
    const selKey = S.selectedDate ? dateKey(S.selectedDate) : null;

    let html = '';
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + i
      );
      const start = d.getTime();
      const end = start + DAY;
      const outside = d.getMonth() !== m;
      const key = dateKey(start);
      const isToday = key === todayKey;
      const selected = selKey === key;

      const dueHere = S.reviews.filter(
        (r) => !r.completed_at && r.due_at >= start && r.due_at < end
      );
      const doneHere = S.reviews.filter(
        (r) => r.completed_at && r.completed_at >= start && r.completed_at < end
      );
      const level =
        doneHere.length === 0
          ? 0
          : doneHere.length <= 1
            ? 1
            : doneHere.length <= 3
              ? 2
              : doneHere.length <= 5
                ? 3
                : 4;

      const badge = dueHere.length
        ? `<span class="due-badge">${dueHere.length}</span>`
        : '';

      html += `<button type="button" class="cal-cell${outside ? ' outside' : ''}${
        isToday ? ' today' : ''
      }${selected ? ' selected' : ''} h${level}" data-action="cal-day" data-date="${start}" aria-label="${
        d.getMonth() + 1
      }月${d.getDate()}日">
        <span class="day-num">${d.getDate()}</span>
        ${badge}
      </button>`;
    }
    $('#calGrid').innerHTML = html;
    renderDetail();
  }

  function renderDetail() {
    const el = $('#calDetail');
    if (!S.selectedDate) {
      el.innerHTML = '';
      return;
    }
    const start = S.selectedDate;
    const end = start + DAY;
    const due = S.reviews
      .filter((r) => !r.completed_at && r.due_at >= start && r.due_at < end)
      .sort((a, b) => a.due_at - b.due_at);
    const done = S.reviews
      .filter((r) => r.completed_at && r.completed_at >= start && r.completed_at < end)
      .sort((a, b) => a.completed_at - b.completed_at);

    const rows = [];
    if (due.length) {
      rows.push(
        ...due.map(
          (r) =>
            `<div class="detail-row">
              <svg class="icon"><use href="#i-timer"/></svg>
              <span>${esc(r.title)}</span>
              <span class="meta">${stageText(r.stage)} · ${relDay(r.due_at)}</span>
            </div>`
        )
      );
    }
    if (done.length) {
      rows.push(
        ...done.map((r) => {
          const d = new Date(r.completed_at);
          return `<div class="detail-row done">
            <svg class="icon"><use href="#i-check"/></svg>
            <span>${esc(r.title)}</span>
            <span class="meta">${pad(d.getHours())}:${pad(d.getMinutes())} 完成</span>
          </div>`;
        })
      );
    }

    const label =
      dateKey(start) === dateKey(Date.now())
        ? `${fmtDateTime(start).split(' ')[0]} · 今天`
        : fmtDateLong(start);

    el.innerHTML = `<h3>${label}<span>${due.length} 项待复习 · ${done.length} 项已完成</span></h3>
      <div class="detail-list">${
        rows.length ? rows.join('') : '<p class="detail-empty">这一天还没有安排，也没有记录。</p>'
      }</div>`;
  }

  /* ---------------- 总渲染 ---------------- */

  function renderAll() {
    renderAuth();
    renderHero();
    renderTodayList();
    renderCalendar();
  }

  /* ---------------- 添加条目 ---------------- */

  async function addItem(title, silent) {
    const clean = String(title || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!clean) return false;

    if (S.user) {
      const data = await api('/api/items', {
        method: 'POST',
        body: JSON.stringify({ title: clean }),
      });
      S.items.push(data.item);
      S.reviews.push(data.review);
    } else {
      const now = Date.now();
      const item = { id: uid(), title: clean, created_at: now };
      const review = {
        id: uid(),
        item_id: item.id,
        stage: 0,
        due_at: now + INTERVALS[0] * DAY,
        completed_at: null,
        duration_sec: 0,
        title: clean,
      };
      S.items.push(item);
      S.reviews.push(review);
      saveLocal();
    }
    if (!silent) renderAll();
    return true;
  }

  async function handleAdd() {
    const input = $('#composeInput');
    const value = input.value.trim();
    if (!value) {
      input.focus();
      return;
    }
    const btn = $('#addBtn');
    btn.disabled = true;
    try {
      await addItem(value, true);
      input.value = '';
      renderAll();
      toast('已加入明天的复习计划');
      input.focus();
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  }

  async function handleDelete(id) {
    if (!id) return;
    try {
      if (S.user) {
        const data = await api(`/api/items/${encodeURIComponent(id)}`, { method: 'DELETE' });
        S.items = data.items;
        S.reviews = data.reviews;
      } else {
        S.items = S.items.filter((i) => i.id !== id);
        S.reviews = S.reviews.filter((r) => r.item_id !== id);
        saveLocal();
      }
      renderAll();
      toast('已删除');
    } catch (err) {
      toast(err.message);
    }
  }

  /* ---------------- 沉浸复习 ---------------- */

  function startReview() {
    const due = dueReviews();
    if (!due.length) return;

    imm = {
      reviews: due,
      total: S.selectedMin * 60 * 1000,
      endAt: Date.now() + S.selectedMin * 60 * 1000,
      startedAt: Date.now(),
      paused: false,
      remaining: 0,
      timer: null,
    };

    $('#immersion').hidden = false;
    $('#immHint').textContent = '轻触屏幕暂停';
    $('#immBar').style.width = '0%';
    document.body.style.overflow = 'hidden';
    imm.timer = setInterval(tick, 200);
    tick();
  }

  function tick() {
    if (!imm || imm.paused) return;
    const left = Math.max(0, imm.endAt - Date.now());
    $('#immTime').textContent = fmtClock(left);
    const progress = 1 - left / imm.total;
    $('#immBar').style.width = `${Math.max(0, Math.min(1, progress)) * 100}%`;
    if (left <= 0) endTimer();
  }

  function togglePause() {
    if (!imm) return;
    if (imm.paused) {
      imm.endAt = Date.now() + imm.remaining;
      imm.paused = false;
      $('#immHint').textContent = '轻触屏幕暂停';
    } else {
      imm.remaining = Math.max(0, imm.endAt - Date.now());
      imm.paused = true;
      $('#immHint').textContent = '已暂停 · 轻触继续';
    }
  }

  function endTimer() {
    if (!imm) return;
    clearInterval(imm.timer);
    imm.timer = null;
    $('#endLayer').hidden = false;
  }

  function extendTimer() {
    if (!imm) return;
    $('#endLayer').hidden = true;
    imm.total += 5 * 60 * 1000;
    imm.endAt = Date.now() + 5 * 60 * 1000;
    imm.paused = false;
    $('#immHint').textContent = '轻触屏幕暂停';
    imm.timer = setInterval(tick, 200);
    tick();
  }

  function closeImmersion() {
    if (imm && imm.timer) clearInterval(imm.timer);
    imm = null;
    $('#immersion').hidden = true;
    $('#endLayer').hidden = true;
    $('#exitLayer').hidden = true;
    document.body.style.overflow = '';
  }

  async function finishSession() {
    if (!imm) return;
    $('#endLayer').hidden = true;
    const ids = imm.reviews.map((r) => r.id);
    const duration = Math.max(1, Math.round((Date.now() - imm.startedAt) / 1000));

    try {
      if (S.user) {
        const data = await api('/api/complete', {
          method: 'POST',
          body: JSON.stringify({ ids, duration_sec: duration }),
        });
        S.items = data.items;
        S.reviews = data.reviews;
      } else {
        const now = Date.now();
        for (const r of imm.reviews) {
          r.completed_at = now;
          r.duration_sec = duration;
          const nextStage = r.stage + 1;
          if (nextStage < INTERVALS.length) {
            const base = Math.max(now, r.due_at);
            S.reviews.push({
              id: uid(),
              item_id: r.item_id,
              stage: nextStage,
              due_at: base + INTERVALS[nextStage] * DAY,
              completed_at: null,
              duration_sec: 0,
              title: r.title,
            });
          }
        }
        saveLocal();
      }
    } catch (err) {
      toast(err.message);
      return;
    }

    closeImmersion();
    renderAll();

    const next = nextUpcoming();
    $('#doneText').textContent = next
      ? `下一次复习：${fmtDateTime(next.due_at)}`
      : '这一组内容已经完成全部复习';
    $('#doneLayer').hidden = false;
    toast(`已记录完成，用时 ${fmtClock(duration * 1000)}`);
  }

  /* ---------------- 登录 / 注册 ---------------- */

  function openLogin(mode) {
    authMode = mode || 'login';
    $('#loginModal').hidden = false;
    updateAuthUI();
    setTimeout(() => $('#authEmail').focus(), 80);
  }

  function closeLogin() {
    $('#loginModal').hidden = true;
    $('#authError').hidden = true;
    $('#authPassword').value = '';
  }

  function updateAuthUI() {
    $$('.seg').forEach((b) => b.classList.toggle('active', b.dataset.mode === authMode));
    $('#nameField').hidden = authMode === 'login';
    $('#authSubmit').textContent = authMode === 'login' ? '登录' : '创建账号';
    $('#loginTitle').textContent = authMode === 'login' ? '欢迎回来' : '创建账号';
    $('#loginSub').textContent =
      authMode === 'login'
        ? '登录后，复习记录会自动同步到云端'
        : '注册后，本机记录会自动合并到账号';
    $('#authPassword').autocomplete =
      authMode === 'login' ? 'current-password' : 'new-password';
  }

  function setAuthError(msg) {
    const el = $('#authError');
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  async function submitAuth(event) {
    event.preventDefault();
    setAuthError('');

    const email = $('#authEmail').value.trim();
    const password = $('#authPassword').value;
    const name = $('#authName').value.trim();

    if (authMode === 'register' && !name) {
      setAuthError('给自己起个昵称吧');
      return;
    }

    const btn = $('#authSubmit');
    btn.disabled = true;
    try {
      const path = authMode === 'login' ? '/api/login' : '/api/register';
      const payload =
        authMode === 'login' ? { email, password } : { email, password, name };
      const data = await api(path, { method: 'POST', body: JSON.stringify(payload) });

      S.user = data.user;
      S.items = data.items || [];
      S.reviews = data.reviews || [];
      S.hintDismissed = true;
      sessionStorage.setItem(HINT, '1');

      const local = loadLocal();
      if (local.items.length || local.reviews.length) {
        try {
          const merged = await api('/api/import', {
            method: 'POST',
            body: JSON.stringify(local),
          });
          S.items = merged.items;
          S.reviews = merged.reviews;
          localStorage.removeItem(STORAGE);
          if (merged.imported) toast(`已合并 ${merged.imported} 条本机记录`);
        } catch (_) {
          /* 合并失败不影响登录 */
        }
      }

      closeLogin();
      renderAll();
      toast(authMode === 'login' ? `欢迎回来，${S.user.name}` : '注册成功，记录开始同步');
      maybeOnboard();
    } catch (err) {
      setAuthError(err.message);
    } finally {
      btn.disabled = false;
    }
  }

  async function handleLogout() {
    try {
      await api('/api/logout', { method: 'POST' });
    } catch (_) {
      /* ignore */
    }
    S.user = null;
    S.items = [];
    S.reviews = [];
    closeLogin();
    renderAll();
    toast('已退出登录');
  }

  /* ---------------- 首次引导 ---------------- */

  function maybeOnboard() {
    if (localStorage.getItem(ONBOARDED)) return;
    if (S.items.length || S.reviews.length) return;
    if (!$('#onboarding').hidden) return;
    $('#onboarding').hidden = false;
    $('#onboardFinish').disabled = true;
    $('#onboardChips').innerHTML = '';
    S.onboardItems = [];
    setTimeout(() => $('#onboardInput').focus(), 120);
  }

  function renderOnboardChips() {
    $('#onboardChips').innerHTML = S.onboardItems
      .map(
        (t) =>
          `<span class="item-pill"><span class="check"><svg class="icon"><use href="#i-check"/></svg></span><span>${esc(
            t
          )}</span></span>`
      )
      .join('');
    $('#onboardFinish').disabled = S.onboardItems.length === 0;
  }

  function confirmOnboard() {
    const input = $('#onboardInput');
    const value = input.value.trim().replace(/\s+/g, ' ');
    if (!value) {
      input.focus();
      return;
    }
    if (S.onboardItems.length >= 20) {
      toast('一次先记 20 条，剩下的进去再记');
      return;
    }
    S.onboardItems.push(value.slice(0, 60));
    input.value = '';
    renderOnboardChips();
    input.focus();
  }

  async function finishOnboard() {
    const list = S.onboardItems.slice();
    if (!list.length) return;
    const btn = $('#onboardFinish');
    btn.disabled = true;
    try {
      for (const title of list) {
        await addItem(title, true);
      }
      localStorage.setItem(ONBOARDED, '1');
      $('#onboarding').hidden = true;
      S.onboardItems = [];
      renderAll();
      toast(`已记录 ${list.length} 条，明天开始第一次复习`);
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
    }
  }

  function skipOnboard() {
    localStorage.setItem(ONBOARDED, '1');
    $('#onboarding').hidden = true;
    S.onboardItems = [];
    renderAll();
  }

  /* ---------------- 事件 ---------------- */

  document.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    switch (action) {
      case 'login-open':
        openLogin('login');
        break;
      case 'login-close':
        closeLogin();
        break;
      case 'auth-tab':
        authMode = target.dataset.mode;
        updateAuthUI();
        break;
      case 'dismiss-hint':
        event.stopPropagation();
        S.hintDismissed = true;
        sessionStorage.setItem(HINT, '1');
        renderAuth();
        break;
      case 'logout':
        await handleLogout();
        break;
      case 'pick-time': {
        const min = Number(target.dataset.min);
        if (min) {
          S.selectedMin = min;
          localStorage.setItem(MIN_KEY, String(min));
          renderHero();
        }
        break;
      }
      case 'start-review':
        startReview();
        break;
      case 'add-item':
        await handleAdd();
        break;
      case 'delete-item':
        await handleDelete(target.dataset.id);
        break;
      case 'focus-compose': {
        const input = $('#composeInput');
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => input.focus(), 320);
        break;
      }
      case 'cal-prev': {
        S.cursor = new Date(S.cursor.getFullYear(), S.cursor.getMonth() - 1, 1);
        S.selectedDate = null;
        renderCalendar();
        break;
      }
      case 'cal-next': {
        S.cursor = new Date(S.cursor.getFullYear(), S.cursor.getMonth() + 1, 1);
        S.selectedDate = null;
        renderCalendar();
        break;
      }
      case 'cal-day': {
        const ts = Number(target.dataset.date);
        S.selectedDate = ts;
        const d = new Date(ts);
        S.cursor = new Date(d.getFullYear(), d.getMonth(), 1);
        renderCalendar();
        break;
      }
      case 'onboard-confirm':
        confirmOnboard();
        break;
      case 'onboard-finish':
        await finishOnboard();
        break;
      case 'onboard-skip':
        skipOnboard();
        break;
      case 'immersion-exit':
        if (imm) $('#exitLayer').hidden = false;
        break;
      case 'exit-cancel':
        $('#exitLayer').hidden = true;
        break;
      case 'exit-confirm':
        closeImmersion();
        break;
      case 'extend':
        extendTimer();
        break;
      case 'finish':
        await finishSession();
        break;
      case 'done-back':
        $('#doneLayer').hidden = true;
        break;
      default:
        break;
    }
  });

  $('#composeInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAdd();
    }
  });

  $('#onboardInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      confirmOnboard();
    }
  });

  $('#immersion').addEventListener('click', (event) => {
    if (event.target.closest('[data-action]')) return;
    togglePause();
  });

  $('#authForm').addEventListener('submit', submitAuth);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!$('#loginModal').hidden) closeLogin();
  });

  /* ---------------- 启动 ---------------- */

  async function boot() {
    const savedMin = Number(localStorage.getItem(MIN_KEY));
    if ([5, 10, 15, 25, 45].includes(savedMin)) S.selectedMin = savedMin;
    S.hintDismissed = sessionStorage.getItem(HINT) === '1';

    let loaded = false;
    try {
      const res = await fetch('/api/me', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        S.user = data.user || null;
        S.items = data.items || [];
        S.reviews = data.reviews || [];
        loaded = Boolean(S.user);
      }
    } catch (_) {
      /* 静态环境或网络异常时退回本地模式 */
    }

    if (!loaded) {
      const local = loadLocal();
      S.items = local.items;
      S.reviews = local.reviews;
    }

    S.cursor = monthStart(new Date());
    S.selectedDate = startOfToday();
    renderAll();
    maybeOnboard();
  }

  boot();
})();
