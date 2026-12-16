/* global LOZA_DATA, LOZA_API, LOZA_MEDIA, LOZA_LIBRARY_CONTENT */
(function () {
  const D = window.LOZA_DATA;
  const API = window.LOZA_API;
  const M = window.LOZA_MEDIA;
  const LIBRARY = window.LOZA_LIBRARY_CONTENT || {
    sections: D.LIBRARY_SECTIONS,
    items: D.LIBRARY_ITEMS,
  };
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  function isCompactDevice() {
    const shortSide = Math.min(window.screen?.width || 0, window.screen?.height || 0);
    const touch = navigator.maxTouchPoints > 1
      || /iPhone|iPod|Android.+Mobile/i.test(navigator.userAgent || '');
    if (touch && shortSide && shortSide <= 767) return true;
    const layout = window.innerWidth || document.documentElement.clientWidth || 0;
    const visual = window.visualViewport?.width || layout;
    return Math.min(layout, visual) <= 980;
  }

  function syncCompactLayout() {
    document.documentElement.classList.toggle('is-compact', isCompactDevice());
  }

  /** Resolve image/media paths from this origin only (GitHub Pages). Never remote CDN. */
  function asset(path) {
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) {
      // Legacy remote Timeweb URLs break on many RU mobile networks — refuse them.
      if (/twc1\.net|rickytickytavylm-loza-front/i.test(path)) return '';
      return path;
    }
    const clean = String(path).replace(/^\.\//, '').replace(/^\//, '');
    return localAsset(clean);
  }

  function localAsset(path) {
    return new URL(path, window.location.href).toString();
  }

  function brandMark(className = '') {
    return `<img class="brand-mark ${className}" src="${localAsset('assets/webp/new_logo.webp')}" alt="" />`;
  }

  function innerBrand(label) {
    return `<div class="inner-page-brand">${brandMark('inner-page-logo')}<div><strong>Лоза</strong><span>${esc(label)}</span></div></div>`;
  }

  // Render a lucide-style SVG icon by name (matches React lucide-react icons)
  function ic(name, size = 24, opts = {}) {
    const paths = D.ICON_PATHS[name];
    if (!paths) return '';
    const fill = opts.fill || 'none';
    const sw = opts.strokeWidth || 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  }

  const ONBOARDING_SLIDES = [
    {
      mobile: 'assets/webp/onboarding/onboarding_one.webp',
      desktop: 'assets/webp/onboarding/onboarding_one_desktop.webp',
    },
    {
      mobile: 'assets/webp/onboarding/onboarding_two.webp',
      desktop: 'assets/webp/onboarding/onboarding_two_desktop.webp',
    },
    {
      mobile: 'assets/webp/onboarding/onboarding_three.webp',
      desktop: 'assets/webp/onboarding/onboarding_three_desktop.webp',
    },
    {
      mobile: 'assets/webp/onboarding/onboarding_four.webp',
      desktop: 'assets/webp/onboarding/onboarding_four_desktop.webp',
    },
    {
      mobile: 'assets/webp/onboarding/onboarding_five.webp',
      desktop: 'assets/webp/onboarding/onboarding_five_desktop.webp',
    },
  ];

  const state = {
    tab: 'home',
    booting: true,
    onboardingStep: 0,
    onboardingDone: false,
    authDone: false,
    user: null,
    selectedItemId: '',
    selectedMovieId: '',
    // Never paint bundled demo posts before the API answers: that caused a
    // visible flash of unrelated content on every cold feed open.
    feedPosts: [],
    feedLoaded: false,
    feedLoading: false,
    feedLoadPromise: null,
    feedError: false,
    librarySections: [...LIBRARY.sections],
    libraryItems: [...LIBRARY.items],
    movies: [...D.MOVIES],
    chatRooms: [],
    chatStream: null,
    chatStreamReady: false,
    chatStreamRetry: 0,
    chatStreamSeenAt: 0,
    chatPollTimer: null,
    feedPollTimer: null,
    mediaPollTimer: null,
    copyLockBound: false,
    liveClubSessions: [],
    liveClubSessionId: null,
    chatPollTick: 0,
    chatPollBusy: false,
    chatView: 'rooms',
    selectedRoomId: '',
    chatCompose: null, // { mode: 'reply'|'edit', messageId, preview, authorName, body? }
    chatDrafts: {}, // { [roomId]: text } — survives leaving the chat to check a movie
    chatDraftMentions: {}, // { [roomId]: [{ userId, name }] } chosen from the @ sheet
    chatAttachments: [], // { localId, previewUrl, status: 'uploading'|'ready'|'error', id? }
    pushEndpoint: '',
    // Per-room read marks: { [roomId]: { id, at } } — the newest message the
    // user actually saw. Drives unread badges and "resume where you left off".
    chatReads: (() => {
      try { return JSON.parse(localStorage.getItem('loza-chat-reads') || '{}'); } catch { return {}; }
    })(),
    chatUnreadAnchor: null, // { roomId, beforeId } — where the "new messages" line sits
    chatScrollPending: false, // next thread render should apply the resume position
    chatTyping: null, // { roomId, authorName, until }
    chatHistoryLoading: false,
    chatRoomsLoaded: false,
    chatTag: '',
    chatTagHits: [],
    chatTagHasMore: false,
    chatTagLoading: false,
    chatSearchOpen: false,
    chatSearchQuery: '',
    chatSearchHits: [],
    chatSearchLoading: false,
    chatDateJump: null,
    chatCalendarOpen: false,
    chatCalendarMonth: '',
    chatCalendarDays: [],
    chatStreamStatus: 'connecting', // connecting | live | offline
    // Persisted so your own messages stay "yours" after a reload, even when the
    // session drops and the server briefly treats you as a fresh guest.
    myChatMessageIds: new Set((() => {
      try { return JSON.parse(localStorage.getItem('loza-my-chat-ids') || '[]'); } catch { return []; }
    })()),
    seenIntroIds: new Set(),
    introSeeded: false,
    chatBg: localStorage.getItem('chat-bg') || 'aurora',
    mediaSection: 'all',
    profileView: '',
    psychologistView: null,
    mediaQuery: '',
    mediaLikes: (() => {
      try {
        const parsed = JSON.parse(localStorage.getItem('media-likes') || '[]');
        return Array.isArray(parsed) ? parsed.map(String) : [];
      } catch {
        return [];
      }
    })(),
    aiMessages: (() => {
      try {
        const parsed = JSON.parse(localStorage.getItem('loza-ai-messages') || '[]');
        if (!Array.isArray(parsed)) return [];
        return parsed
          .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && String(item.content || '').trim())
          .slice(-40);
      } catch {
        return [];
      }
    })(),
    aiSending: false,
    feedLikes: {},
    feedComments: {},
    feedExpanded: {},
    listScroll: null, // { tab, media, shell } — restore after closing a material
    access: null,
    aiUsage: null,
    plans: [],
    freeTier: null,
    paymentProvider: 'mock',
  };

  function currentTier() {
    return state.access?.tier || 'basic';
  }

  function tierLabel(tier) {
    if (tier === 'library') return 'Медиатека. Теория';
    if (tier === 'club') return 'Клуб';
    if (tier === 'club_plus') return 'Клуб Плюс';
    return 'Базовый';
  }

  function isStaffUser() {
    return Boolean(state.access?.isStaff)
      || ['OWNER', 'ADMIN', 'CURATOR'].includes(state.user?.role);
  }

  function hasLibraryAccess() {
    return isStaffUser() || ['library', 'club', 'club_plus'].includes(currentTier());
  }

  function hasClubAccess() {
    return isStaffUser() || ['club', 'club_plus'].includes(currentTier());
  }

  function isClubOnlyMediaSection(id) {
    return id === 'home_reviews' || id === 'club_reviews';
  }

  function visibleMediaSectionIds() {
    return Object.keys(D.MEDIA_SECTION_LABELS);
  }

  function isMediaSectionLocked(id) {
    if (isStaffUser()) return false;
    if (id === 'all') return !hasLibraryAccess();
    if (isClubOnlyMediaSection(id)) return !hasClubAccess();
    return !hasLibraryAccess();
  }

  function canPostInRoom(room) {
    if (!room) return false;
    if (isStaffUser()) return true;
    if (!hasClubAccess()) return false;
    if (room.canPost === false) return false;
    return !room.locked;
  }

  function lockChatRoomsForViewer(rooms) {
    if (isStaffUser() || hasClubAccess()) {
      return (rooms || []).map((room) => ({ ...room, locked: Boolean(room.locked) }));
    }
    return (rooms || []).map((room) => ({
      ...room,
      locked: true,
      requiredTier: 'club',
      unreadCount: 0,
      serverUnreadCount: 0,
      hasMore: false,
      messages: [],
      pinned: [],
    }));
  }

  const FALLBACK_PLANS = [
    {
      code: 'library_30',
      tier: 'library',
      planName: 'Доступ к теоретической части медиатеки закрытого клуба для родителей «Лоза»',
      priceRub: 4000,
      planDays: 30,
      autoRenew: true,
      cardTitle: 'Медиатека',
      description: 'Доступ к теоретической части закрытого клуба «Лоза».',
      info: 'Что не входит: задания, разборы участниц, чаты.',
      benefits: ['Подкасты, вопросы, эфиры, киноклуб', 'AI — 15 запросов в неделю'],
    },
    {
      code: 'club_30',
      tier: 'club',
      planName: 'Доступ к материалам и чату закрытого клуба «Лоза» для родителей подростков, абонемент на 30 дней',
      priceRub: 7300,
      planDays: 30,
      description: 'Полный доступ к клубу на 30 дней с закрытыми чатами и AI без лимита',
      benefits: ['Доступ ко всему контенту', 'AI без ограничений', 'Закрытые чаты клуба'],
    },
    {
      code: 'club_90',
      tier: 'club',
      planName: 'Доступ к материалам и чату закрытого клуба «Лоза» для родителей подростков, абонемент на 90 дней',
      priceRub: 17000,
      planDays: 90,
      description: 'Полный доступ к клубу на 90 дней',
      benefits: ['Доступ ко всему контенту', 'AI без ограничений', 'Закрытые чаты клуба'],
    },
    {
      code: 'club_plus_30',
      tier: 'club_plus',
      planName: 'Доступ к материалам и чату закрытого клуба «Лоза» для родителей подростков + 2 консультации психолога, абонемент на 30 дней',
      priceRub: 23000,
      planDays: 30,
      description: 'Клуб плюс 2 личные консультации психолога',
      benefits: ['Всё из тарифа «Клуб»', '2 личные консультации'],
    },
  ];
  state.plans = FALLBACK_PLANS;

  function libraryPlanInfo(plan) {
    return plan?.info || D.LIBRARY_PLAN_INFO || '';
  }

  function paymentBrand() {
    return 'Продамус';
  }

  function paymentCheckoutNote() {
    return 'Оплата картой через Продамус. После оплаты доступ откроется сам.';
  }

  function clubPlanIsClosed(plan) {
    return (plan?.tier === 'club' || plan?.tier === 'club_plus')
      && state.access?.clubEntryOpen === false;
  }

  const TIER_ORDER = ['basic', 'library', 'club', 'club_plus'];

  const PLAN_PRICES = {
    library_30: 4000,
    club_30: 7300,
    club_90: 17000,
    club_plus_30: 23000,
  };

  function shownPlan(plan) {
    if (!plan) return plan;
    const priceRub = PLAN_PRICES[plan.code] || plan.priceRub;
    if (plan.code !== 'library_30') return { ...plan, priceRub };
    return {
      ...plan,
      priceRub,
      cardTitle: 'Медиатека',
      description: 'Доступ к теоретической части закрытого клуба «Лоза».',
      info: 'Что не входит: задания, разборы участниц, чаты.',
      benefits: ['Подкасты, вопросы, эфиры, киноклуб', 'AI — 15 запросов в неделю'],
    };
  }

  function planRenewHtml(plan) {
    if (plan?.autoRenew === false) return '';
    return `<div class="plan-renew">
      <p>Списание за продление подписки происходит автоматически.</p>
      <details>
        <summary>Как отменить подписку</summary>
        <ol>
          <li>По ссылке из письма, которое придёт на почту незадолго до продления.</li>
          <li>Написать в службу заботы: Профиль, пункт «Служба заботы», и попросить отключить подписку.</li>
          <li>Написать в поддержку Prodamus, сервис, через который проходит оплата. <a href="https://help.prodamus.ru/payform/rekurrent-i-kluby/kak-otkazatsya-ot-podpiski" target="_blank" rel="noopener noreferrer">Как отказаться от подписки</a>.</li>
        </ol>
      </details>
    </div>`;
  }

  function clubPlanActionHtml(plan) {
    // No-end-date access is paid for outside the app: never invite a second payment for it.
    if (state.access?.accessForever
      && TIER_ORDER.indexOf(plan?.tier) <= TIER_ORDER.indexOf(currentTier())) {
      return '<p class="plan-card-note">У вас доступ без срока, оплачивать не нужно.</p>';
    }
    if (!clubPlanIsClosed(plan)) {
      return `<button type="button" class="plan-card-buy" data-buy-plan="${esc(plan.code)}">Оплатить картой</button>`;
    }
    if (state.access?.clubReminderSet) {
      return `<p class="plan-card-note">Вход для новых участников открыт 1–3 числа. Напомним 1 и 3 числа.</p>`;
    }
    return `<p class="plan-card-note">Вход для новых участников открыт 1–3 числа. Кто уже был в клубе, заходит в любой день.</p>
      <button type="button" class="plan-card-buy" data-club-remind="1">Напомнить об открытии</button>`;
  }

  function planCardHtml(plan, { featured = false } = {}) {
    const shown = shownPlan(plan);
    const price = `${Number(shown.priceRub).toLocaleString('ru-RU')} ₽`;
    const days = shown.planDays === 90 ? '90 дней' : '30 дней';
    const info = shown.code === 'library_30' ? libraryPlanInfo(shown) : '';
    const benefits = (shown.benefits || []).slice(0, 3)
      .map((line) => `<li>${esc(line)}</li>`)
      .join('');
    return `<article class="plan-card${featured ? ' is-featured' : ''}">
      <strong>${esc(shown.cardTitle || shown.planName)}</strong>
      <span class="plan-card-price">${price}<small> / ${days}</small></span>
      <span class="plan-card-desc">${esc(shown.description || '')}</span>
      ${shown.code === 'library_30' && benefits ? '<p class="plan-card-note">Что входит</p>' : ''}
      ${benefits ? `<ul class="plan-card-benefits">${benefits}</ul>` : ''}
      ${info ? `<p class="plan-card-note">${esc(info)}</p>` : ''}
      ${planRenewHtml(shown)}
      ${clubPlanActionHtml(shown)}
    </article>`;
  }

  // Web Push helpers (server-sent notifications via VAPID)
  function isPWA() {
    return window.matchMedia('(display-mode: standalone)').matches
      || window.matchMedia('(display-mode: fullscreen)').matches
      || navigator.standalone === true
      || document.referrer?.includes('android-app://');
  }

  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function canUseWebPush() {
    return Boolean(
      isPWA()
      && 'Notification' in window
      && 'serviceWorker' in navigator
      && 'PushManager' in window,
    );
  }

  function getNotificationSetting() {
    try {
      return localStorage.getItem('loza-notify-enabled') === '1';
    } catch {
      return false;
    }
  }

  function setNotificationSetting(value) {
    try {
      localStorage.setItem('loza-notify-enabled', value ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = window.atob(base64);
    const output = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
    return output;
  }

  async function getPushSubscription() {
    const reg = await navigator.serviceWorker?.ready;
    if (!reg?.pushManager) return null;
    return reg.pushManager.getSubscription();
  }

  /** Remember this device's push endpoint so it can be skipped on its own posts. */
  async function syncPushEndpoint() {
    try {
      const sub = await getPushSubscription();
      state.pushEndpoint = sub?.endpoint || '';
    } catch {
      /* push may be unavailable; nothing to skip then */
    }
  }

  async function subscribeWebPush() {
    const keyData = await API.pushVapidKey();
    const publicKey = keyData.publicKey;
    if (!publicKey) throw new Error('PUSH_NOT_CONFIGURED');

    const reg = await navigator.serviceWorker.ready;
    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    await API.pushSubscribe(subscription.toJSON());
    state.pushEndpoint = subscription.endpoint || '';
    return subscription;
  }

  async function unsubscribeWebPush() {
    const subscription = await getPushSubscription();
    if (!subscription) {
      setNotificationSetting(false);
      return;
    }
    try {
      await API.pushUnsubscribe(subscription.endpoint);
    } catch {
      /* still drop local subscription */
    }
    try {
      await subscription.unsubscribe();
    } catch {
      /* ignore */
    }
    setNotificationSetting(false);
  }

  async function testPushNotification() {
    try {
      await API.pushTest();
      showAppToast('Тестовое уведомление отправлено', { title: 'Уведомления' });
    } catch (error) {
      const code = String(error?.message || '');
      if (code === 'NO_PUSH_SUBSCRIPTION') {
        showAppToast('Сначала включите уведомления тумблером', { title: 'Уведомления', tone: 'warn' });
      } else if (code === 'PUSH_NOT_CONFIGURED') {
        showAppToast('Push ещё не настроен на сервере', { title: 'Уведомления', tone: 'warn' });
      } else {
        showAppToast('Не удалось отправить тест', { title: 'Уведомления', tone: 'warn' });
      }
    }
  }

  async function toggleNotifications(nextEnabled) {
    if (!canUseWebPush()) {
      if (!isPWA()) {
        showAppToast('Установите приложение на домашний экран', { title: 'Уведомления', tone: 'warn' });
      } else if (isIOS()) {
        showAppToast('Разрешите уведомления в настройках iPhone', { title: 'Уведомления', tone: 'warn' });
      } else {
        showAppToast('Уведомления недоступны в этом браузере', { title: 'Уведомления', tone: 'warn' });
      }
      return false;
    }

    if (!nextEnabled) {
      await unsubscribeWebPush();
      return false;
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setNotificationSetting(false);
      showAppToast('Разрешите уведомления в настройках телефона', { title: 'Уведомления', tone: 'warn' });
      return false;
    }

    try {
      await subscribeWebPush();
      setNotificationSetting(true);
      // Real server push with congratulations — not a local fake.
      await testPushNotification();
      return true;
    } catch (error) {
      setNotificationSetting(false);
      const code = String(error?.message || '');
      showAppToast(
        code === 'PUSH_NOT_CONFIGURED'
          ? 'Push ещё не настроен на сервере'
          : 'Не удалось включить уведомления',
        { title: 'Уведомления', tone: 'warn' },
      );
      return false;
    }
  }

  async function requestClubReminder(statusEl) {
    if (!isAuthorized() || !state.user) {
      showAuthScreen('Чтобы напомнить об открытии, войдите через Яндекс.');
      return;
    }
    if (statusEl) statusEl.textContent = 'Включаем напоминание…';
    if (!canUseWebPush()) {
      const text = isPWA()
        ? 'Разрешите уведомления в настройках телефона.'
        : 'Сначала установите приложение на экран телефона и разрешите уведомления.';
      if (statusEl) statusEl.textContent = text;
      showAppToast(text, { title: 'Напоминание', tone: 'warn' });
      return;
    }
    const permission = Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
    if (permission !== 'granted') {
      if (statusEl) statusEl.textContent = 'Без разрешения уведомление не придёт.';
      return;
    }
    try {
      await subscribeWebPush();
      setNotificationSetting(true);
      await API.remindClubOpen();
      if (state.access) state.access.clubReminderSet = true;
      if (statusEl) statusEl.textContent = 'Напомним 1 и 3 числа, если вы ещё не в клубе.';
      showAppToast('Напомним 1 и 3 числа, если вы ещё не в клубе.', { title: 'Клуб' });
      renderScreen();
    } catch (error) {
      const code = String(error?.message || '');
      const text = code === 'PUSH_NOT_CONFIGURED'
        ? 'Уведомления на сервере ещё не включены.'
        : 'Не удалось сохранить напоминание.';
      if (statusEl) statusEl.textContent = text;
    }
  }

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pseudoLikes(id) {
    let hash = 0;
    for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    return 178 + (hash % 177);
  }

  function formatFeedTime(v) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  }

  function roleLabel(role) {
    if (role === 'ADMIN' || role === 'OWNER') return 'команда Лозы';
    if (role === 'CURATOR') return 'куратор клуба';
    if (!role) return 'клуб Лозы';
    return role;
  }

  function isTeamRole(role) {
    return role === 'ADMIN' || role === 'OWNER' || role === 'CURATOR';
  }

  const SECTION_TITLE_OVERRIDES = {
    home_reviews: 'Задания',
    club_reviews: 'Разборы',
    movies: 'Киноклуб',
  };

  function sectionTitle(id) {
    if (SECTION_TITLE_OVERRIDES[id]) return SECTION_TITLE_OVERRIDES[id];
    return state.librarySections.find((s) => s.id === id)?.title || id;
  }

  function bgImage(i) {
    return asset(D.EDITORIAL_BACKGROUNDS[Math.abs(i) % D.EDITORIAL_BACKGROUNDS.length]);
  }

  function applyMemberCopyLock() {
    document.documentElement.classList.toggle('is-staff', isStaffUser());
    if (isStaffUser() || state.copyLockBound) return;
    state.copyLockBound = true;
    const locked = '.insta-post, .media-feed-card, .material-page, .chat-bubble-main, .telegram-thread, .telegram-messages, .telegram-room-list';
    const asElement = (node) => (node instanceof Element ? node : node?.parentElement || null);
    const inField = (node) => Boolean(asElement(node)?.closest('input, textarea, [contenteditable="true"]'));
    const hitsLocked = (event) => {
      if (inField(event.target)) return false;
      if (event.target instanceof Element && event.target.closest(locked)) return true;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount || inField(sel.anchorNode)) return false;
      const range = sel.getRangeAt(0);
      const root = asElement(range.commonAncestorContainer);
      if (!root) return false;
      if (root.closest(locked)) return true;
      for (const node of root.querySelectorAll(locked)) {
        try {
          if (range.intersectsNode(node)) return true;
        } catch {
          /* node left the document */
        }
      }
      return false;
    };
    const block = (event) => {
      if (hitsLocked(event)) event.preventDefault();
    };
    document.addEventListener('copy', block);
    document.addEventListener('cut', block);
    document.addEventListener('contextmenu', block);
    document.addEventListener('selectstart', block);
  }

  function setImmersive() {
    const app = $('#app');
    app.classList.toggle('immersive-ai', state.tab === 'ai');
    app.classList.toggle('immersive-chat', state.tab === 'chat' && state.chatView === 'thread');
    syncSnow();
  }

  let snowCanvas = null;
  let snowRAF = 0;

  function isSnowSeason() {
    const now = new Date();
    return now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 14);
  }

  function syncSnow() {
    const want = state.tab === 'home'
      && isSnowSeason()
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (want === Boolean(snowCanvas)) return;
    if (want) startSnow(); else stopSnow();
  }

  function startSnow() {
    const canvas = document.createElement('canvas');
    canvas.className = 'snow-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    $('#app').appendChild(canvas);
    snowCanvas = canvas;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let flakes = [];
    const resize = () => {
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      const count = Math.min(90, Math.max(36, Math.round(window.innerWidth / 10)));
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: (0.8 + Math.random() * 1.9) * dpr,
        vy: (0.4 + Math.random() * 0.8) * dpr,
        phase: Math.random() * Math.PI * 2,
        swayAmp: (8 + Math.random() * 22) * dpr,
        swaySpd: 0.4 + Math.random() * 0.8,
      }));
    };
    resize();
    window.addEventListener('resize', resize);
    let t = 0;
    const tick = () => {
      t += 0.016;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (const f of flakes) {
        f.y += f.vy;
        if (f.y > canvas.height + 4 * dpr) { f.y = -4 * dpr; f.x = Math.random() * canvas.width; }
        const x = f.x + Math.sin(t * f.swaySpd + f.phase) * f.swayAmp;
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      snowRAF = requestAnimationFrame(tick);
    };
    snowRAF = requestAnimationFrame(tick);
    snowCanvas._cleanup = () => window.removeEventListener('resize', resize);
  }

  function stopSnow() {
    cancelAnimationFrame(snowRAF);
    snowRAF = 0;
    snowCanvas?._cleanup?.();
    snowCanvas?.remove();
    snowCanvas = null;
  }

  function pageShellModifier(tab = state.tab) {
    if (tab === 'media') return ' page-shell-media';
    if (tab === 'feed') return ' page-shell-feed';
    if (tab === 'movies') return ' page-shell-movies';
    if (tab === 'ai') return ' page-shell-ai';
    if (tab === 'chat') return ' page-shell-chat';
    return '';
  }

  function syncPageShell(tab = state.tab) {
    const shell = $('#page-shell');
    if (!shell) return;
    shell.className = `page-shell${pageShellModifier(tab)}`;
    shell.setAttribute('aria-label', D.TAB_TITLES[tab] || tab);
  }

  function syncInnerTopbar() {
    const app = $('#app');
    const button = $('#topbar-back');
    const onHome = state.tab === 'home' && !state.selectedItemId && !state.selectedMovieId;
    const live = onHome && state.liveClubOpen;
    const person = onHome && state.psychologistView?.kind === 'person';
    app?.classList.toggle('has-inner-back', live || person);
    if (!button) return;
    button.hidden = !(live || person);
    button.onclick = () => {
      const shell = $('#page-shell');
      if (shell) shell.scrollTop = 0;
      if (state.liveClubOpen) {
        state.liveClubOpen = false;
        renderScreen();
        return;
      }
      psychologistBack();
    };
  }

  function setTab(tab, options = {}) {
    if (tab === 'movies') {
      state.mediaSection = 'movies';
      tab = 'media';
    }
    const keepPsychologist = Boolean(options.preservePsychologist) && tab === 'home';
    const psychologistRoute = keepPsychologist ? psychologistRouteFromHash() : null;
    if (psychologistRoute) state.psychologistView = psychologistRoute;
    else {
      state.psychologistView = null;
      if (/^#psychologist/.test(location.hash)) {
        history.replaceState({ lozaStay: 1 }, '', `${location.pathname}${location.search}`);
      }
    }
    if (tab === 'chat' && needsChatRules()) {
      openChatRules();
      return;
    }
    state.tab = tab;
    state.selectedItemId = '';
    state.selectedMovieId = '';
    state.profileView = '';
    state.liveClubOpen = false;
    document.body.classList.remove('material-immersive-open');
    closePortal();
    if (tab !== 'chat') {
      captureChatDraft();
      state.chatView = 'rooms';
      state.selectedRoomId = '';
      chatPositionedRoomId = '';
      cancelChatSettle();
      clearChatCompose();
      clearChatAttachments();
    }
    const shell = $('#page-shell');
    if (shell) shell.scrollTop = 0;
    syncPageShell(tab);
    if (tab === 'feed' || tab === 'media') noteShelf(tab);
    renderNav();
    renderScreen();
    setImmersive();
    applyMemberCopyLock();
    if (tab === 'feed') {
      const wasLoaded = state.feedLoaded;
      const before = feedFingerprint(state.feedPosts);
      loadFeed().then(() => {
        if (
          state.tab === 'feed'
          && (!wasLoaded || feedFingerprint(state.feedPosts) !== before)
        ) renderScreen();
      });
    }
    if (tab === 'media') {
      refreshMediaFromServer();
    }
  }

  function needsLegalConsents() {
    if (!state.user) return false;
    return !state.user.acceptedTermsAt || !state.user.acceptedPrivacyAt;
  }

  function needsChatRules() {
    if (!state.user) return false;
    return !state.user.acceptedClubRulesAt;
  }

  function openLegalConsentsGate() {
    document.body.classList.add('paywall-open');
    $('#portal').innerHTML = `<div class="modal-backdrop paywall-backdrop">
      <section class="paywall-modal glass-panel consent-modal" role="dialog" aria-modal="true" onclick="event.stopPropagation()">
        <h2>Согласие на обработку данных</h2>
        <p>Чтобы пользоваться клубом, примите условия и политику конфиденциальности.</p>
        <label class="auth-consent"><input type="checkbox" id="gate-terms" /><span>Принимаю <a href="./terms.html">условия использования</a> и даю <a href="./consent.html">согласие на обработку персональных данных</a></span></label>
        <label class="auth-consent"><input type="checkbox" id="gate-privacy" /><span>Ознакомлен(а) с <a href="./privacy.html">политикой конфиденциальности</a></span></label>
        <p class="checkout-note" id="consent-status"></p>
        <button type="button" class="primary-button" id="consent-save">Продолжить</button>
      </section>
    </div>`;
    $('#consent-save')?.addEventListener('click', async () => {
      const terms = $('#gate-terms')?.checked;
      const privacy = $('#gate-privacy')?.checked;
      const status = $('#consent-status');
      if (!terms || !privacy) {
        if (status) status.textContent = 'Отметьте оба пункта, чтобы продолжить.';
        return;
      }
      try {
        const data = await API.acceptConsents({ terms: true, privacy: true });
        state.user = data.user || state.user;
        closePortal();
        renderScreen();
      } catch (error) {
        if (status) status.textContent = error instanceof Error ? error.message : 'Не удалось сохранить согласие';
      }
    });
  }

  function enterChatTab() {
    state.tab = 'chat';
    if (!hasClubAccess()) {
      state.chatView = 'rooms';
      state.selectedRoomId = '';
    }
    const shell = $('#page-shell');
    shell.scrollTop = 0;
    shell.className = 'page-shell page-shell-chat';
    shell.setAttribute('aria-label', D.TAB_TITLES.chat || 'Чаты');
    renderNav();
    renderScreen();
    setImmersive();
  }

  function openChatIntroGuide({ afterRules = false } = {}) {
    document.body.classList.add('rules-open');
    const questions = (D.CHAT_INTRO_QUESTIONS || [])
      .map((question) => `<li>${esc(question)}</li>`)
      .join('');
    $('#portal').innerHTML = `<div class="modal-backdrop paywall-backdrop">
      <section class="paywall-modal glass-panel consent-modal club-intro-modal" role="dialog" aria-modal="true" onclick="event.stopPropagation()">
        <span class="paywall-kicker">Знакомство</span>
        <h2>Расскажите немного о себе</h2>
        <p>В чате для общения напишите пару слов о себе.</p>
        <ul class="club-intro-list">${questions}</ul>
        <p class="club-intro-tag">Обязательно поставьте тег <strong>#знакомство</strong></p>
        <p class="club-intro-welcome">Добро пожаловать в чат клуба!</p>
        <div class="club-intro-actions">
          <button type="button" class="primary-button" id="intro-write">Написать о себе</button>
          <button type="button" class="paywall-later" id="intro-later">Позже</button>
        </div>
      </section>
    </div>`;

    const finish = (prefill) => {
      closePortal();
      if (afterRules) enterChatTab();
      if (!prefill) return;
      window.setTimeout(() => {
        const input = $('#chat-draft');
        if (!input) return;
        input.value = D.CHAT_INTRO_TEMPLATE || '#знакомство';
        input.focus();
      }, 120);
    };

    $('#intro-write')?.addEventListener('click', () => finish(true));
    $('#intro-later')?.addEventListener('click', () => finish(false));
  }

  function clubRulesHtml() {
    const items = (D.CLUB_RULES || []).map((rule, index) => {
      const list = rule.list
        ? `<ul>${rule.list.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>`
        : '';
      return `<li class="club-rule">
        <span class="club-rule-num">${index + 1}</span>
        <div class="club-rule-copy">
          <strong>${esc(rule.title)}</strong>
          <p>${esc(rule.text)}</p>
          ${list}
        </div>
      </li>`;
    }).join('');
    return `<ol class="club-rules-list">${items}</ol>`;
  }

  function openChatRules() {
    document.body.classList.add('rules-open');
    $('#portal').innerHTML = `<div class="modal-backdrop paywall-backdrop" id="modal-close">
      <section class="paywall-modal glass-panel consent-modal club-rules-modal" role="dialog" aria-modal="true" onclick="event.stopPropagation()">
        <button class="paywall-close" type="button" id="modal-x" aria-label="Закрыть">${ic('x', 16)}</button>
        <span class="paywall-kicker">Чаты клуба</span>
        <h2>${esc(D.CLUB_RULES_TITLE || 'Правила клуба')}</h2>
        ${clubRulesHtml()}
        <p class="club-rules-outro">${esc(D.CLUB_RULES_OUTRO || '')}</p>
        <p class="club-rules-sign">С уважением,<br />${esc(D.CLUB_RULES_SIGN || '')}</p>
        <p class="checkout-note" id="rules-status"></p>
        <button type="button" class="primary-button" id="rules-accept">Принимаю правила</button>
      </section>
    </div>`;
    bindModalClose();
    $('#rules-accept')?.addEventListener('click', async () => {
      const status = $('#rules-status');
      try {
        if (state.user) {
          const data = await API.acceptConsents({ clubRules: true });
          state.user = data.user || state.user;
        }
        closePortal();
        if (!hasClubAccess()) {
          enterChatTab();
          openPaywall({
            reason: 'chat',
            title: 'Чаты только с тарифа «Клуб»',
            text: 'Правила приняты. Читать и писать в чатах можно после оплаты тарифа «Клуб».',
            preferPlan: 'club_30',
          });
          return;
        }
        openChatIntroGuide({ afterRules: true });
      } catch (error) {
        if (status) status.textContent = error instanceof Error ? error.message : 'Не удалось сохранить';
      }
    });
  }

  function userDisplayName() {
    return state.user?.name || 'Гость';
  }

  function userAvatarUrl() {
    return state.user?.avatarUrl || state.user?.yandexAvatarUrl || '';
  }

  function hasCustomName() {
    const own = String(state.user?.name || '').trim();
    const yandex = String(state.user?.yandexName || '').trim();
    return Boolean(yandex) && own !== yandex;
  }

  function hasCustomAvatar() {
    const own = String(state.user?.avatarUrl || '').trim();
    const yandex = String(state.user?.yandexAvatarUrl || '').trim();
    if (!own || /avatars\.yandex\.net/i.test(own)) return false;
    return own !== yandex;
  }

  function applyOwnAvatar(user) {
    state.user = user || state.user;
    const url = userAvatarUrl();
    const id = state.user?.id;
    if (!id) return;
    const name = userDisplayName();
    const paint = (message) => {
      const authorId = message.author?.id || message.authorId;
      if (authorId !== id) return;
      message.authorName = name;
      if (message.author) {
        message.author.avatarUrl = url;
        message.author.name = name;
      }
    };
    for (const room of state.chatRooms) {
      for (const message of room.messages || []) paint(message);
    }
    for (const message of state.chatTagHits || []) paint(message);
  }

  function userInitial() {
    const name = userDisplayName();
    return (name[0] || '?').toUpperCase();
  }

  function syncHeaderIdentity() {
    const pill = $('#header-initial');
    if (!pill) return;
    const avatar = userAvatarUrl();
    if (avatar) {
      pill.innerHTML = `<img class="profile-pill-avatar" src="${esc(avatar)}" alt="" />`;
      pill.classList.add('has-avatar');
    } else {
      pill.textContent = userInitial();
      pill.classList.remove('has-avatar');
    }
  }

  function renderNav() {
    const desk = $('#desktop-nav');
    const mobile = $('#mobile-nav');
    desk.innerHTML = D.NAV.map((n) =>
      `<button type="button" class="${state.tab === n.id ? 'active' : ''}" data-tab="${n.id}">${esc(n.label)}${navTabBadgeHtml(n.id)}</button>`,
    ).join('');
    mobile.innerHTML = D.NAV.map((n) =>
      `<button type="button" class="${state.tab === n.id ? 'active' : ''}" data-tab="${n.id}">${ic(n.id, 20)}<span>${esc(n.label)}</span>${navTabBadgeHtml(n.id)}</button>`,
    ).join('');
    $$('[data-tab]').forEach((btn) => {
      btn.onclick = () => setTab(btn.dataset.tab);
    });
    syncHeaderIdentity();
  }

  function renderScreen() {
    const shell = $('#page-shell');
    document.getElementById('live-club-buybar')?.remove();
    syncInnerTopbar();
    syncPageShell();
    if (state.selectedMovieId) {
      const movie = state.movies.find((x) => x.id === state.selectedMovieId);
      if (movie) {
        if (state.tab === 'media' && !shell.querySelector('.media-feed-page')) {
          shell.innerHTML = renderMedia();
          bindMedia(shell);
        }
        $('#portal').innerHTML = renderMovieDetail(movie);
        bindMovieDetail($('#portal'), movie);
        document.body.classList.add('material-immersive-open');
        return;
      }
      state.selectedMovieId = '';
      document.body.classList.remove('material-immersive-open');
      $('#portal').innerHTML = '';
    }
    if (state.selectedItemId) {
      const item = state.libraryItems.find((x) => x.id === state.selectedItemId);
      if (item) {
        if (state.tab === 'media' && !shell.querySelector('.media-feed-page')) {
          shell.innerHTML = renderMedia();
          bindMedia(shell);
        }
        $('#portal').innerHTML = renderMaterialDetail(item);
        bindMaterialDetail($('#portal'), item);
        document.body.classList.add('material-immersive-open');
        return;
      }
      state.selectedItemId = '';
      document.body.classList.remove('material-immersive-open');
      $('#portal').innerHTML = '';
    }
    document.body.classList.remove('material-immersive-open');
    switch (state.tab) {
      case 'home':
        if (state.liveClubOpen) {
          shell.innerHTML = renderLiveClub();
          bindLiveClub(shell);
        } else if (state.psychologistView?.kind === 'person') {
          shell.innerHTML = renderPsychologistPage(state.psychologistView.slug);
          bindPsychologistPage(shell);
        } else if (state.psychologistView?.kind === 'catalog') {
          shell.innerHTML = renderPsychologistCatalog();
          bindPsychologistCatalog(shell);
        } else {
          shell.innerHTML = renderHome();
          bindHome(shell);
        }
        break;
      case 'feed': shell.innerHTML = state.blogEnabled ? renderBlog() : renderFeed(); bindFeed(shell); break;
      case 'media': shell.innerHTML = renderMedia(); bindMedia(shell); break;
      case 'chat': shell.innerHTML = renderChat(); bindChat(shell); break;
      case 'movies': shell.innerHTML = renderMovies(); bindMovies(shell); break;
      case 'ai': shell.innerHTML = renderAi(); bindAi(shell); break;
      case 'profile':
        if (state.profileView === 'about') {
          shell.innerHTML = renderAboutLoza();
          bindAboutLoza(shell);
        } else if (state.profileView === 'care') {
          shell.innerHTML = renderCare();
          bindCare(shell);
        } else {
          shell.innerHTML = renderProfile();
          bindProfile(shell);
        }
        break;
      default: shell.innerHTML = '';
    }
  }

  function psychologists() {
    return Array.isArray(window.LOZA_PSYCHOLOGISTS) ? window.LOZA_PSYCHOLOGISTS : [];
  }

  function psychologistBySlug(slug) {
    return psychologists().find((item) => item.slug === slug) || null;
  }

  function psychologistRouteFromHash() {
    const hash = String(location.hash || '').replace(/^#/, '');
    if (hash === 'psychologists') return { kind: 'catalog' };
    const match = hash.match(/^psychologist\/([a-z0-9-]+)$/);
    if (match && psychologistBySlug(match[1])) return { kind: 'person', slug: match[1] };
    return null;
  }

  function formatRub(value) {
    return `${Number(value || 0).toLocaleString('ru-RU')} ₽`;
  }

  function psychologistPhoto(person) {
    return asset(`/${person.image}`);
  }

  function showPsychologistRoute(view) {
    state.tab = 'home';
    state.psychologistView = view;
    const hash = view.kind === 'catalog' ? '#psychologists' : `#psychologist/${view.slug}`;
    history.pushState({ lozaPsych: view.kind, slug: view.slug || '' }, '', hash);
    const shell = $('#page-shell');
    if (shell) shell.scrollTop = 0;
    syncPageShell('home');
    renderNav();
    renderScreen();
    setImmersive();
  }

  function psychologistBack() {
    if (history.state?.lozaPsych) {
      history.back();
      return;
    }
    state.psychologistView = null;
    history.replaceState({ lozaStay: 1 }, '', `${location.pathname}${location.search}`);
    const shell = $('#page-shell');
    if (shell) shell.scrollTop = 0;
    renderScreen();
  }

  function bindPsychologistLinks(root) {
    $$('[data-psy-catalog]', root).forEach((button) => {
      button.onclick = () => showPsychologistRoute({ kind: 'catalog' });
    });
    $$('[data-psy]', root).forEach((button) => {
      button.onclick = () => {
        const slug = button.dataset.psy;
        if (!psychologistBySlug(slug)) return;
        showPsychologistRoute({ kind: 'person', slug });
      };
    });
    $$('[data-psy-back]', root).forEach((button) => {
      button.onclick = () => psychologistBack();
    });
  }

  function psychologistCardsHtml() {
    return psychologists().map((person) => `
      <button class="psy-card" type="button" data-psy="${esc(person.slug)}">
        <span class="psy-card-photo">
          <img src="${esc(psychologistPhoto(person))}" alt="" style="object-position:${esc(person.focus || 'center 20%')}" />
        </span>
        <span class="psy-card-copy">
          <strong>${esc(person.shortName)}</strong>
          <span class="psy-card-role">${esc(person.role)}</span>
          <span class="psy-card-focus">${esc(person.shortDescription)}</span>
          <span class="psy-card-price">От ${esc(formatRub(person.individualPrice))}</span>
        </span>
      </button>`).join('');
  }

  function renderPsychologistCatalog() {
    const cards = psychologists().map((person) => `
      <button class="psy-list-card" type="button" data-psy="${esc(person.slug)}">
        <span class="psy-list-photo">
          <img src="${esc(psychologistPhoto(person))}" alt="" style="object-position:${esc(person.focus || 'center 20%')}" />
        </span>
        <span class="psy-list-copy">
          <strong>${esc(person.shortName)}</strong>
          <span class="psy-card-role">${esc(person.role)}</span>
          <span class="psy-list-topics">${esc(person.specializations.slice(0, 3).join(' · '))}</span>
          <span class="psy-list-foot"><span>От ${esc(formatRub(person.individualPrice))}</span>${ic('chevronRight', 18)}</span>
        </span>
      </button>`).join('');
    return `<article class="psy-catalog">
      <div class="psy-catalog-body">
        <p>Выберите специалиста, с которым сможете обсудить то, что важно именно вам.</p>
        <div class="psy-list">${cards}</div>
      </div>
    </article>`;
  }

  function bindPsychologistCatalog(root) {
    bindPsychologistLinks(root);
  }

  function renderPsychologistPage(slug) {
    const person = psychologistBySlug(slug);
    if (!person) {
      return `<article class="psy-catalog"><div class="psy-catalog-body"><p>Специалист не найден.</p></div></article>`;
    }
    const topics = person.specializations.map((item) => `<li>${esc(item)}</li>`).join('');
    const formats = person.formats.map((item) => `<li>${esc(item)}</li>`).join('');
    return `<article class="psy-profile">
      <div class="psy-hero">
        <img src="${esc(psychologistPhoto(person))}" alt="" style="object-position:${esc(person.focus || 'center 20%')}" />
      </div>
      <div class="psy-profile-body">
        <h1>${esc(person.shortName)}</h1>
        <p class="psy-role">${esc(person.roleLine || person.role)}</p>
        <section>
          <h2>С чем помогает</h2>
          <ul>${topics}</ul>
        </section>
        <section>
          <h2>О работе со специалистом</h2>
          <p>${esc(person.approachDescription)}</p>
        </section>
        <section>
          <h2>Формат консультаций</h2>
          <ul>${formats}</ul>
        </section>
        <section class="psy-prices">
          <h2>Стоимость консультаций</h2>
          <div>
            <span>Индивидуальная · ${esc(person.individualDuration)}</span>
            <strong>${esc(formatRub(person.individualPrice))}</strong>
          </div>
          <div>
            <span>Семейная · ${esc(person.familyDuration)}</span>
            <strong>${esc(formatRub(person.familyPrice))}</strong>
          </div>
        </section>
      </div>
      <div class="psy-bookbar">
        <a class="primary-button psy-book" href="${esc(person.bookingUrl)}" target="_blank" rel="noopener noreferrer">Записаться на консультацию ${ic('arrowRight', 18)}</a>
        <span>Запись через администратора клуба</span>
      </div>
    </article>`;
  }

  function bindPsychologistPage(root) {
    bindPsychologistLinks(root);
  }

  function renderHome() {
    const cards = state.libraryItems.slice(0, 3).map((item, i) => `
      <article class="editorial-card">
        <div class="editorial-card-art" style="background-image:url(${bgImage(i + 2)})"></div>
        <div class="editorial-card-body">
          <span class="editorial-kicker">${i === 0 ? 'Новое в клубе' : 'Материал дня'}</span>
          <h3>${esc(item.title)}</h3>
          <p>${esc(M.getMaterialSummary(item))}</p>
        </div>
        <footer class="editorial-card-footer">
          <img alt="" class="editorial-icon" src="${asset('/assets/webp/new_logo.webp')}" />
          <div class="editorial-meta"><strong>${esc(item.meta || '')}</strong><span>${item.kind === 'video' ? 'Видеоответ' : item.kind === 'audio' ? 'Аудио' : 'Текст'}</span></div>
          <button class="editorial-cta" type="button" data-open-media="${esc(item.id)}">${item.kind === 'video' ? 'Смотреть' : item.kind === 'audio' ? 'Слушать' : 'Читать'}</button>
        </footer>
      </article>`).join('');

    return `<div class="stack">
      <section class="hero glass-panel">
        <div class="hero-copy">
          <div class="eyebrow">Психологический клуб для родителей</div>
          <h1>Бережная опора, когда подростковый возраст становится штормом</h1>
          <p>Лекции, разборы и практики от психологов клуба, киноклуб и живой чат с родителями, которые проходят через то же самое.</p>
          <div class="hero-actions">
            <button class="primary-button" type="button" data-tab-link="media">Открыть медиатеку ${ic('arrowRight', 18)}</button>
            <button class="secondary-button" type="button" data-tab-link="feed">Смотреть ленту</button>
          </div>
        </div>
        <div class="hero-art">
          <img src="${asset('/assets/webp/hero_logo.webp')}" alt="Лоза" />
          <div class="hero-note">${ic('shieldCheck', 18)} Лента и превью открыты</div>
        </div>
      </section>
      <section class="section">
        <header class="section-header"><span>Сегодня для вас</span><h2>Материалы, которые помогают не срываться в контроль</h2></header>
        <div class="editorial-rail editorial-rail-featured">${cards}</div>
      </section>
      <section class="section psy-home">
        <header class="psy-home-head">
          <div>
            <span class="eyebrow">Поддержка рядом</span>
            <h2>Психологи клуба</h2>
          </div>
          <button class="psy-all" type="button" data-psy-catalog aria-label="Все психологи">${ic('arrowRight', 22)}</button>
        </header>
        <p class="psy-lead">Специалисты, которые помогут разобраться в сложной ситуации и найти путь к изменениям.</p>
        <div class="psy-rail">${psychologistCardsHtml()}</div>
      </section>
      <section class="section live-club-home">
        <header class="psy-home-head">
          <div>
            <span class="eyebrow">В Москве</span>
            <h2>Живой клуб</h2>
          </div>
        </header>
        <p class="psy-lead">Небольшая группа для родителей. Можно выдохнуть и быть среди своих.</p>
        <button class="live-club-card" type="button" data-live-club>
          <img src="${asset('/assets/webp/live-club.webp')}" alt="" />
          <span class="live-club-card-copy">
            <span class="live-club-card-meta"><b>7 мест</b><b>Среда, 19:30</b></span>
          </span>
        </button>
      </section>
    </div>`;
  }

  function bindHome(root) {
    $$('[data-tab-link]', root).forEach((b) => { b.onclick = () => setTab(b.dataset.tabLink); });
    $$('[data-open-media]', root).forEach((b) => {
      b.onclick = () => openItem(b.dataset.openMedia);
    });
    bindPsychologistLinks(root);
    $$('[data-live-club]', root).forEach((button) => {
      button.onclick = () => {
        state.liveClubOpen = true;
        renderScreen();
        const shell = $('#page-shell');
        if (shell) shell.scrollTop = 0;
      };
    });
  }

  function renderLiveClub() {
    const map = 'https://yandex.ru/map-widget/v1/?ll=37.664185%2C55.753125&z=17&pt=37.664185%2C55.753125%2Cpm2rdm';
    const mapsLink = 'https://yandex.ru/maps/?ll=37.664185%2C55.753125&z=17&pt=37.664185%2C55.753125%2Cpm2rdm&text=%D0%9C%D0%BE%D1%81%D0%BA%D0%B2%D0%B0%2C%203-%D0%B9%20%D0%A1%D1%8B%D1%80%D0%BE%D0%BC%D1%8F%D1%82%D0%BD%D0%B8%D1%87%D0%B5%D1%81%D0%BA%D0%B8%D0%B9%20%D0%BF%D0%B5%D1%80%D0%B5%D1%83%D0%BB%D0%BE%D0%BA%2C%203%2F9%D1%812';
    return `<article class="live-club">
      <div class="live-club-hero">
        <img src="${asset('/assets/webp/live-club.webp')}" alt="" />
        <div><span>В Москве</span><h1>Живой клуб</h1></div>
      </div>
      <div class="live-club-body">
        <p class="live-club-lead">Небольшая группа для родителей проблемных подростков. Место, где можно выдохнуть, перестать изображать идеального родителя и оказаться среди своих.</p>
        <p>Встречаемся, пьём чай, разговариваем, получаем поддержку и разбираем то, что сейчас происходит у вас дома. Ищем те места, с которыми действительно стоит поработать, а иногда просто бываем вместе без детей. Это тоже терапевтично.</p>
        <p>Здесь можно быть любой: уставшей, злой, растерянной, весёлой. Вас поймут и не осудят.</p>
        <p>В группе всего 7 участников. Всё личное, что происходит на встречах, остаётся внутри группы.</p>
        <ul class="live-club-facts">
          <li><span>Место</span><strong>Москва, район Курской и Чкаловской</strong></li>
          <li><span>Старт</span><strong>7 октября</strong></li>
          <li><span>Когда</span><strong>По средам, начало в 19:30 мск</strong></li>
          <li><span>Сколько</span><strong>1,5 часа</strong></li>
        </ul>
        <section class="live-club-place">
          <div>
            <h2>Как пройти</h2>
            <p>3-й Сыромятнический переулок, 3/9, строение 2.</p>
            <p>Если идти от метро Чкаловская, выход номер шесть. Двигайтесь направо вдоль железнодорожных путей. Дальше на карте всё нарисовано.</p>
            <p>Вам нужно пройти в металлическую калитку, она открыта. Наше здание будет напротив калитки. Входите в подъезд с вывеской «Профилактика», дальше поднимайтесь один лестничный пролёт. По правой стороне будет дверь с такой же вывеской.</p>
          </div>
          <div class="live-club-map">
            <iframe title="Живой клуб на карте" loading="lazy" src="${map}"></iframe>
            <a href="${mapsLink}" target="_blank" rel="noopener noreferrer">Открыть в Яндекс.Картах</a>
          </div>
        </section>
        <div class="live-club-sessions" id="live-club-sessions"></div>
      </div>
      <div class="live-club-buybar" id="live-club-buybar">
        <button class="primary-button" type="button" data-live-club-buy>Купить место</button>
      </div>
    </article>`;
  }

  function bindLiveClub(root) {
    const bar = document.getElementById('live-club-buybar');
    const host = document.getElementById('app');
    if (bar && host && bar.parentElement !== host) host.appendChild(bar);
    $$('[data-live-club-back]', root).forEach((button) => {
      button.onclick = () => {
        state.liveClubOpen = false;
        renderScreen();
      };
    });
    const sessionsHost = document.getElementById('live-club-sessions');
    const buyButton = bar?.querySelector('[data-live-club-buy]');
    const renderLiveClubSessions = () => {
      const sessions = state.liveClubSessions || [];
      if (sessionsHost) {
        if (!sessions.length) {
          sessionsHost.innerHTML = `<p class="live-club-sessions-empty">Ближайших дат нет — напишите нам, если хотите забронировать место.</p>`;
        } else {
          sessionsHost.innerHTML = `<h3 class="live-club-sessions-title">Выберите дату</h3>` +
            sessions.map((s) => {
              const d = new Date(s.startsAt);
              const when = d.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' }) +
                ` · ${d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
              const free = s.freeSeats ?? s.free_seats ?? (s.capacity - s.takenSeats ?? '');
              const left = typeof free === 'number' ? (free > 0 ? `осталось ${free} мест` : 'мест нет') : '';
              const disabled = typeof free === 'number' && free <= 0;
              const active = s.id === state.liveClubSessionId;
              return `<button class="live-club-session${active ? ' live-club-session-active' : ''}" type="button" data-live-club-session="${s.id}" ${disabled ? 'disabled' : ''}>
                <span class="live-club-session-when">${esc(when)}</span>
                <span class="live-club-session-free">${esc(left)}</span>
              </button>`;
            }).join('');
        }
        $$('[data-live-club-session]', sessionsHost).forEach((chip) => {
          chip.onclick = () => {
            state.liveClubSessionId = chip.dataset.liveClubSession;
            renderLiveClubSessions();
          };
        });
      }
      if (buyButton) {
        const selected = sessions.find((s) => s.id === state.liveClubSessionId);
        if (sessions.length) {
          buyButton.textContent = selected
            ? `Купить место на ${new Date(selected.startsAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}`
            : 'Выберите дату';
          buyButton.disabled = !selected;
        } else {
          buyButton.textContent = 'Купить место';
          buyButton.disabled = false;
        }
      }
    };
    if (sessionsHost) {
      sessionsHost.innerHTML = `<p class="live-club-sessions-empty">Загружаю ближайшие даты…</p>`;
      API.liveClubSessions()
        .then((data) => {
          const sessions = Array.isArray(data) ? data : data?.sessions;
          state.liveClubSessions = Array.isArray(sessions) ? sessions : [];
          const firstFree = state.liveClubSessions.find((s) => s.freeSeats > 0);
          state.liveClubSessionId = firstFree ? firstFree.id : null;
        })
        .catch(() => { state.liveClubSessions = []; })
        .finally(renderLiveClubSessions);
    }
    $$('[data-live-club-buy]', bar || root).forEach((button) => {
      button.onclick = async () => {
        const url = new URL('https://payform.ru/6lcQgWv/');
        const email = String(state.user?.email || '').trim();
        const phone = String(state.user?.phone || '').replace(/\D/g, '');
        const name = String(state.user?.name || '').trim();
        if (email) url.searchParams.set('customer_email', email);
        if (phone) url.searchParams.set('customer_phone', phone);
        if (name) url.searchParams.set('customer_extra', name);
        const sessionId = state.liveClubSessionId;
        if (sessionId) {
          button.disabled = true;
          try {
            const result = await API.liveClubBook({ sessionId, email: email || undefined, phone: phone || undefined, name: name || undefined });
            const seatId = result?.seat?.id || result?.id;
            if (seatId) url.searchParams.set('urlParams[lc]', seatId);
            const session = (state.liveClubSessions || []).find((s) => s.id === sessionId);
            if (session) {
              try { localStorage.setItem('live-club-booking', JSON.stringify({ sessionId, seatId, startsAt: session.startsAt })); } catch {}
            }
          } catch {
            // без брони всё равно ведём на оплату — привяжем по контакту/времени
          } finally {
            button.disabled = false;
          }
        }
        window.location.assign(url.toString());
      };
    });
  }

  function showLiveClubPaidNotice() {
    document.body.classList.add('paywall-open');
    let bookedLine = '';
    try {
      const booking = JSON.parse(localStorage.getItem('live-club-booking') || 'null');
      if (booking?.startsAt && new Date(booking.startsAt) > new Date()) {
        const d = new Date(booking.startsAt);
        bookedLine = `<p class="live-club-paid-date">Вы записаны на ${d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}, ${d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</p>`;
      }
    } catch {}
    $('#portal').innerHTML = `<div class="modal-backdrop paywall-backdrop live-club-paid-backdrop">
      <section class="paywall-modal glass-panel consent-modal" role="dialog" aria-modal="true" aria-labelledby="live-club-paid-title" onclick="event.stopPropagation()">
        <span class="paywall-kicker">Живой клуб</span>
        <h2 id="live-club-paid-title">Место оплачено</h2>
        ${bookedLine}
        <p>Москва, 3-й Сыромятнический переулок, 3/9, строение 2.</p>
        <div class="club-intro-actions">
          <button type="button" class="primary-button" id="live-club-paid-map">Как пройти</button>
          <button type="button" class="paywall-later" id="live-club-paid-ok">Хорошо</button>
        </div>
      </section>
    </div>`;
    $('#live-club-paid-ok')?.addEventListener('click', () => closePortal());
    $('#live-club-paid-map')?.addEventListener('click', () => {
      closePortal();
      state.tab = 'home';
      state.liveClubOpen = true;
      state.psychologistView = null;
      const shell = $('#page-shell');
      if (shell) shell.scrollTop = 0;
      renderScreen();
    });
  }

  function feedLikeButton(postId, liked, likes) {
    return `<button class="insta-action${liked ? ' insta-liked' : ''}" type="button" data-like="${esc(postId)}">${ic('heart', 24, { fill: liked ? 'currentColor' : 'none' })}<span>${likes}</span></button>`;
  }

  // A second like control at the end of a long post, so a reader can react
  // right where they finished instead of scrolling back up to the top bar.
  function feedReadReaction(postId, liked, likes) {
    return `<div class="insta-post-react">
      <span class="insta-post-react-copy">Откликнулось? Поставьте лайк</span>
      <button class="insta-action insta-like-cta${liked ? ' insta-liked' : ''}" type="button" data-like="${esc(postId)}">${ic('heart', 24, { fill: liked ? 'currentColor' : 'none' })}<span>${likes}</span></button>
    </div>`;
  }

  // Long posts collapse to a snippet with a "show more" toggle (VK-style), so
  // the bottom like stays close to the top of the post and visible. bindFeed
  // hides the toggle for short posts that fit without clamping.
  function feedCaptionBlock(postId, captionBody) {
    const expanded = Boolean(state.feedExpanded[postId]);
    return `<div class="insta-post-caption-body${expanded ? '' : ' is-clamped'}" data-body="${esc(postId)}">${formatFeedCaption(captionBody)}</div>
      <button class="insta-post-more" type="button" data-more="${esc(postId)}" hidden>${expanded ? 'Свернуть' : 'Показать полностью'}</button>`;
  }

  function extractKinescopeUrl(text) {
    if (typeof M.extractKinescopeUrl === 'function') return M.extractKinescopeUrl(text);
    const match = String(text || '').match(/https?:\/\/(?:www\.)?kinescope\.io\/[^\s<>"']+/i);
    return match ? match[0].replace(/[),.;]+$/, '') : '';
  }

  function isDirectImageUrl(url) {
    const value = String(url || '').trim();
    if (!value) return false;
    if (/kinescope\.io/i.test(value)) return false;
    if (/vk\.com\/(photo|wall|video|clip)/i.test(value)) return false;
    if (value.startsWith('data:')) return true;
    if (/\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i.test(value)) return true;
    if (/userapi\.com|vkuservideo\.net|sun\d+-/i.test(value)) return true;
    if (/lozapsy\.help|storage\.yandexcloud\.net|api\.loza-club\.ru\/uploads/i.test(value)) return true;
    return false;
  }

  function apiOrigin() {
    try {
      return new URL(window.__LOZA_API_URL__ || 'https://api.lozapsy.help/api', window.location.href).origin;
    } catch {
      return 'https://api.lozapsy.help';
    }
  }

  function resolveFeedImageUrl(raw) {
    const value = String(raw || '').trim();
    if (!value) return '';
    if (value.startsWith('data:')) return value;
    if (value.startsWith('/uploads/') || /^uploads\//.test(value)) {
      return `${apiOrigin()}/${value.replace(/^\/+/, '')}`;
    }
    return isDirectImageUrl(value) ? value : '';
  }

  function renderFeedSkeleton() {
    const cards = Array.from({ length: 2 }, () => `
      <article class="insta-post insta-post-skeleton" aria-hidden="true">
        <div class="insta-skeleton-head"><span class="insta-skeleton-avatar"></span><span class="insta-skeleton-copy"><i></i><i></i></span></div>
        <div class="insta-skeleton-media"></div>
        <div class="insta-skeleton-actions"><i></i><i></i><i></i></div>
        <div class="insta-skeleton-lines"><i></i><i></i><i></i></div>
      </article>`).join('');
    return `<div class="feed-page"><div class="feed-list insta-feed feed-skeleton" aria-busy="true" aria-label="Загружаем ленту">${cards}</div></div>`;
  }

  const blogNames = { post: 'Лента', video: 'Видео', article: 'Статьи', question: 'Вопросы' };
  const blog = { kind: 'post', items: [], item: null, busy: false, error: '', request: 0, scroll: 0 };

  async function loadBlog(kind, id) {
    const seq = ++blog.request;
    if (id && !blog.item) blog.scroll = $('#page-shell')?.scrollTop || 0;
    Object.assign(blog, { kind, item: null, busy: true, error: '', retryId: id });
    if (state.tab === 'feed') renderScreen();
    try {
      const data = id ? await API.blogItem(id) : await API.blog(kind);
      if (seq !== blog.request) return;
      if (id) Object.assign(blog, { item: data.item, kind: data.item.kind });
      else blog.items = data.items;
    } catch {
      if (seq === blog.request) blog.error = 'Материал недоступен. Попробуйте ещё раз.';
    } finally {
      if (seq === blog.request) {
        blog.busy = false;
        if (state.tab === 'feed') renderScreen();
      }
    }
  }

  function renderBlog() {
    const tabs = `<nav class="blog-tabs" aria-label="Разделы блога">${Object.entries(blogNames).map(([id, title]) =>
      `<button type="button" data-blog-kind="${id}" aria-pressed="${blog.kind === id}">${title}</button>`).join('')}</nav>`;
    if (blog.busy) return tabs + '<p role="status">Загружаем материал…</p>';
    if (blog.error) return tabs + `<p role="status">${esc(blog.error)}</p><button class="secondary-button" data-blog-retry>Повторить</button>`;
    const x = blog.item;
    if (x) {
      const embed = x.videoUrl && M.kinescopeEmbed(x.videoUrl);
      const blocks = (x.blocks || []).map((b) => b.type === 'heading' ? `<h2>${esc(b.text)}</h2>` : `<p>${esc(b.text)}</p>`).join('');
      const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
      const dek = x.summary && x.summary !== x.title && !norm(x.body).startsWith(norm(x.summary.replace(/…$/, ''))) ? x.summary : '';
      const date = x.createdAt ? ` · ${esc(new Date(x.createdAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }))}` : '';
      const chapters = (x.chapters || []).map((c) => {
        const url = new URL(embed);
        url.searchParams.set('t', String(c.seconds));
        return `<a class="blog-chapter" href="${esc(url.href)}" target="loza-blog-player">${M.formatAudioTime(c.seconds)} · ${esc(c.title)}</a>`;
      }).join('');
      return tabs + `<article class="blog-reading"><button type="button" class="secondary-button" data-blog-back>← ${blogNames[x.kind]}</button>
        <p class="blog-meta">${esc(blogNames[x.kind])}${date}</p>
        <h1>${esc(x.title)}</h1>${dek ? `<p class="blog-dek">${esc(dek)}</p>` : ''}
        ${x.kind === 'article' && x.imageUrl ? `<img class="blog-cover" src="${esc(x.imageUrl)}" alt="">` : ''}
        ${embed ? `<div class="blog-player"><iframe name="loza-blog-player" src="${esc(embed)}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen title="${esc(x.title)}"></iframe><button type="button" class="blog-player-shield" data-blog-play data-embed="${esc(embed)}" aria-label="Смотреть видео">${ic('play', 44)}</button></div>` : ''}
        ${blocks || `<p class="blog-body">${esc(x.body || '')}</p>`}
        ${chapters ? `<h2>Главы</h2>${chapters}` : ''}${x.sourceUrl ? `<a class="blog-source" href="${esc(x.sourceUrl)}" target="_blank" rel="noopener noreferrer">Читать оригинал на lozapsy.ru →</a>` : ''}</article>`;
    }
    if (blog.kind === 'post') return tabs + renderFeed();
    if (blog.kind === 'question') return tabs + `<div class="feed-page"><div class="insta-feed">${blog.items.map((p, i) => {
      const qid = `q-${p.id}`;
      const embed = p.videoUrl && M.kinescopeEmbed(p.videoUrl);
      const media = embed
        ? `<iframe name="${esc(qid)}" loading="lazy" src="${esc(embed)}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen title="${esc(p.title)}"></iframe><button type="button" class="blog-player-shield" data-blog-play data-embed="${esc(embed)}" data-frame="${esc(qid)}" aria-label="Смотреть видео">${ic('play', 44)}</button>`
        : `<img loading="lazy" alt="" src="${esc(p.imageUrl || bgImage(i))}">`;
      return `<article class="insta-post blog-q" data-blog-id="${esc(p.id)}">
        <header class="insta-post-head">
          <img class="insta-post-mark" src="${localAsset('assets/webp/new_logo.webp')}" alt="" />
          <div class="insta-post-meta"><strong>Лоза</strong><span>Вопросы</span></div>
        </header>
        <div class="insta-post-media${embed ? ' is-video' : ''}">${media}</div>
        <div class="insta-post-caption"><div class="insta-post-caption-copy">
          <h3 class="insta-post-title">${esc(p.title)}</h3>
          ${p.summary && p.summary !== p.title ? feedCaptionBlock(qid, p.summary) : ''}
        </div></div>
      </article>`;
    }).join('') || '<p>Здесь пока нет публикаций.</p>'}</div></div>`;
    return tabs + `<div class="blog-grid">${blog.items.map((p, i) => `<button class="blog-card" data-blog-id="${esc(p.id)}">
      <img loading="lazy" alt="" src="${esc(p.imageUrl || bgImage(i))}"><strong>${esc(p.title)}</strong>
      ${p.summary !== p.title ? `<span>${esc(p.summary || '')}</span>` : ''}</button>`).join('') || '<p>Здесь пока нет публикаций.</p>'}</div>`;
  }

  function renderFeed() {
    if (!state.feedLoaded) return renderFeedSkeleton();
    if (!state.feedPosts.length) {
      const copy = state.feedError
        ? 'Не удалось загрузить ленту. Проверьте соединение и попробуйте ещё раз.'
        : 'Публикаций пока нет.';
      return `<div class="feed-page"><div class="feed-empty-state"><p>${copy}</p>${state.feedError ? '<button class="secondary-button" type="button" data-feed-retry>Повторить</button>' : ''}</div></div>`;
    }
    const posts = state.feedPosts.map((post, index) => {
      const authorName = 'Лоза';
      const liked = Boolean(state.feedLikes[post.id] || post.liked);
      const likes = Number(post.likes || 0);
      const localOnly = (state.feedComments[post.id] || []).filter((c) => String(c.id).startsWith('l-')).length;
      const comments = (post.comments || 0) + localOnly;
      const rawImage = post.imageUrl || '';
      const kinescopeRaw = post.videoUrl || extractKinescopeUrl(post.body) || extractKinescopeUrl(rawImage);
      const videoUrl = kinescopeRaw && /kinescope\.io/i.test(kinescopeRaw)
        ? M.kinescopeEmbed(kinescopeRaw)
        : '';
      const resolvedImage = resolveFeedImageUrl(rawImage) || (!/^https?:\/\//i.test(rawImage) ? asset(rawImage) : '');
      const fallbackImage = bgImage(index);
      const image = resolvedImage || fallbackImage;
      const media = videoUrl
        ? `<iframe allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen src="${esc(videoUrl)}" title="${esc(post.title || 'Видео')}"></iframe>`
        : `<img alt="" src="${esc(image)}" data-fallback="${esc(fallbackImage)}" loading="lazy" />`;
      const titleHtml = post.title
        ? `<h3 class="insta-post-title">${esc(post.title)}</h3>`
        : '';
      const captionBody = String(post.body || post.text || '')
        .replace(/https?:\/\/(?:www\.)?kinescope\.io\/[^\s<>"']+/gi, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      return `<article class="insta-post" data-post="${esc(post.id)}">
        <header class="insta-post-head">
          <img class="insta-post-mark" src="${localAsset('assets/webp/new_logo.webp')}" alt="" />
          <div class="insta-post-meta"><strong>${esc(authorName)}</strong><span>${esc(post.authorRole || 'клуб Лозы')} · ${formatFeedTime(post.createdAt || post.time)}</span></div>
        </header>
        <div class="insta-post-media${videoUrl ? ' is-video' : ''}">${media}</div>
        <div class="insta-post-actions">
          ${feedLikeButton(post.id, liked, likes)}
          <button class="insta-action" type="button" data-comments="${esc(post.id)}">${ic('messageCircle', 24)}<span>${comments}</span></button>
          <button class="insta-action insta-action-share" type="button" data-share="${esc(post.id)}">${ic('send', 24)}</button>
        </div>
        <div class="insta-post-caption">
          <div class="insta-post-caption-copy">
            ${titleHtml}
            ${captionBody ? feedCaptionBlock(post.id, captionBody) : ''}
            ${captionBody ? feedReadReaction(post.id, liked, likes) : ''}
          </div>
        </div>
      </article>`;
    }).join('');
    return `<div class="feed-page"><div class="feed-list insta-feed">${posts}</div></div>`;
  }

  function isClubHref(href) {
    try {
      const url = new URL(href, window.location.origin);
      return url.origin === window.location.origin
        || /(?:^|\.)lozapsy\.help$/i.test(url.hostname)
        || /(?:^|\.)loza-club\.ru$/i.test(url.hostname);
    } catch {
      return String(href || '').startsWith('/') || String(href || '').startsWith('?');
    }
  }

  function formatFeedCaption(text) {
    let html = esc(text);
    html = html.replace(/https?:\/\/[^\s<]+/gi, (rawUrl) => {
      const trailing = rawUrl.match(/[),.;]+$/)?.[0] || '';
      const url = trailing ? rawUrl.slice(0, -trailing.length) : rawUrl;
      const safe = esc(url);
      const extra = isClubHref(url) ? '' : ' target="_blank" rel="noopener noreferrer"';
      return `<a class="feed-link" href="${safe}"${extra}>${safe}</a>${trailing}`;
    });
    return html.replace(/\n/g, '<br>');
  }

  function openClubHref(href) {
    try {
      const url = new URL(href, window.location.origin);
      const params = new URLSearchParams(url.search);
      const pathMedia = url.pathname.match(/\/m\/([^/]+)/);
      const pathPost = url.pathname.match(/\/p\/([^/]+)/);
      const mediaId = params.get('media') || (pathMedia ? decodeURIComponent(pathMedia[1]) : '');
      const postId = params.get('post') || (pathPost ? decodeURIComponent(pathPost[1]) : '');
      const tab = params.get('tab');
      const room = params.get('room');
      if (mediaId) {
        state.tab = 'media';
        syncPageShell('media');
        renderNav();
        if (state.libraryItems.some((item) => item.id === mediaId)) openItem(mediaId);
        else renderScreen();
        return;
      }
      if (postId || tab === 'feed') {
        state.tab = 'feed';
        syncPageShell('feed');
        renderScreen();
        return;
      }
      if (tab === 'chat' || room) {
        state.tab = 'chat';
        state.chatView = room ? 'thread' : 'rooms';
        if (room && state.chatRooms.some((item) => item.id === room)) {
          state.selectedRoomId = room;
          state.chatView = 'thread';
          prepareChatThreadEntry(room);
        }
        syncPageShell('chat');
        renderScreen();
        return;
      }
      if (tab && D.TAB_TITLES?.[tab]) {
        state.tab = tab;
        syncPageShell(tab);
        renderScreen();
      }
    } catch {
      window.open(href, '_blank', 'noopener,noreferrer');
    }
  }

  function bindFeed(root) {
    $$('[data-blog-kind]', root).forEach((b) => { b.onclick = () => {
      const kind = b.dataset.blogKind;
      if (kind === 'post') {
        ++blog.request;
        Object.assign(blog, { kind, item: null, busy: false, error: '' });
        renderScreen();
      } else loadBlog(kind);
    }; });
    $$('[data-blog-id]', root).forEach((b) => { b.onclick = (e) => {
      if (e.target.closest('a, .insta-post-more, .blog-player-shield')) return;
      loadBlog(blog.kind, b.dataset.blogId);
    }; });
    $('[data-blog-back]', root)?.addEventListener('click', async () => {
      await loadBlog(blog.kind);
      if ($('#page-shell')) $('#page-shell').scrollTop = blog.scroll;
    });
    $('[data-blog-retry]', root)?.addEventListener('click', () => loadBlog(blog.kind, blog.retryId));
    // Mobile: a bare iframe swallows page scroll gestures, so the player stays
    // under a shield until the user explicitly taps play or a chapter.
    const blogAutoplay = (src, frameName) => {
      const frame = frameName
        ? root.querySelector(`iframe[name="${CSS.escape(frameName)}"]`)
        : $('[name="loza-blog-player"]', root);
      if (!frame || !src) return;
      try {
        const url = new URL(src);
        url.searchParams.set('autoplay', '1');
        frame.src = url.href;
      } catch { frame.src = src; }
      frame.parentElement?.querySelector('.blog-player-shield')?.remove();
    };
    $$('[data-blog-play]', root).forEach((b) => {
      b.addEventListener('click', () => blogAutoplay(b.dataset.embed, b.dataset.frame));
    });
    $$('.blog-chapter', root).forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        blogAutoplay(link.href);
      });
    });
    $('[data-feed-retry]', root)?.addEventListener('click', () => {
      state.feedLoaded = false;
      state.feedError = false;
      renderScreen();
      loadFeed().then(() => {
        if (state.tab === 'feed') renderScreen();
      });
    });
    $$('.feed-link', root).forEach((link) => {
      link.addEventListener('click', (event) => {
        const href = link.getAttribute('href') || '';
        if (!isClubHref(href)) return;
        event.preventDefault();
        openClubHref(href);
      });
    });
    $$('.insta-post-media img', root).forEach((img) => {
      img.addEventListener('error', () => {
        const fallback = img.getAttribute('data-fallback') || '';
        if (fallback && img.src !== fallback) img.src = fallback;
      });
    });
    $$('.insta-post-caption-body', root).forEach((body) => {
      const id = body.dataset.body;
      if (!id) return;
      const moreBtn = root.querySelector(`.insta-post-more[data-more="${CSS.escape(id)}"]`);
      if (!moreBtn) return;
      // Keep the toggle only when the text is actually clipped (or already open).
      moreBtn.hidden = !state.feedExpanded[id] && body.scrollHeight - body.clientHeight <= 4;
    });
    $$('.insta-post-more', root).forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.more;
        const expand = !state.feedExpanded[id];
        state.feedExpanded[id] = expand;
        const body = root.querySelector(`.insta-post-caption-body[data-body="${CSS.escape(id)}"]`);
        if (body) body.classList.toggle('is-clamped', !expand);
        btn.textContent = expand ? 'Свернуть' : 'Показать полностью';
      };
    });
    $$('[data-like]', root).forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.like;
        const post = state.feedPosts.find((item) => item.id === id);
        if (!post || !API.getToken()) {
          showAppToast('Войдите, чтобы поставить лайк', { title: 'Лента', tone: 'warn' });
          return;
        }
        const next = !Boolean(state.feedLikes[id] || post.liked);
        const likes = Math.max(0, Number(post.likes || 0) + (next ? 1 : -1));
        state.feedLikes[id] = next;
        post.liked = next;
        post.likes = likes;
        root.querySelectorAll(`[data-like="${CSS.escape(id)}"]`).forEach((btn) => {
          btn.classList.toggle('insta-liked', next);
          btn.innerHTML = `${ic('heart', 24, { fill: next ? 'currentColor' : 'none' })}<span>${likes}</span>`;
        });
        try {
          const result = await API.likePost(id);
          post.liked = Boolean(result.liked);
          post.likes = Number(result.likes ?? likes);
          state.feedLikes[id] = post.liked;
          root.querySelectorAll(`[data-like="${CSS.escape(id)}"]`).forEach((btn) => {
            btn.classList.toggle('insta-liked', post.liked);
            btn.innerHTML = `${ic('heart', 24, { fill: post.liked ? 'currentColor' : 'none' })}<span>${post.likes}</span>`;
          });
        } catch {
          showAppToast('Не удалось сохранить лайк', { title: 'Лента', tone: 'warn' });
        }
      };
    });
    $$('[data-comments]', root).forEach((b) => {
      b.onclick = () => openComments(b.dataset.comments);
    });
    $$('[data-share]', root).forEach((b) => {
      b.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        const post = state.feedPosts.find((p) => p.id === b.dataset.share);
        if (!post) return;
        const index = Math.max(0, state.feedPosts.findIndex((p) => p.id === post.id));
        const authorName = post.authorName || post.author || 'Лоза';
        // No post body on the card/message — only cover + link (Telegram-friendly).
        shareWithPreview({
          title: 'Лоза',
          cardTitle: '',
          eyebrow: authorName === 'Лоза' ? 'Лоза · лента' : `${authorName} · Лоза`,
          url: API.sharePostUrl(post.id),
          imageUrl: resolveShareImageUrl(post.imageUrl || post.image || post.coverUrl, index),
        }).catch(() => {
          showAppToast('Не удалось поделиться', { title: 'Поделиться', tone: 'warn' });
        });
      };
    });
  }

  function commentAuthorName(author, mine) {
    if (mine) return 'Вы';
    if (isTeamRole(author?.role)) return 'Лоза';
    return author?.name || 'Участник клуба';
  }

  function mapFeedComment(c) {
    const authorId = c.author?.id || c.authorId || '';
    const mine = Boolean(state.user?.id && authorId && authorId === state.user.id);
    const parentAuthor = c.parent?.author
      ? commentAuthorName(c.parent.author, c.parent.author.id === state.user?.id)
      : '';
    return {
      id: c.id,
      author: commentAuthorName(c.author || { name: c.author }, mine),
      authorId,
      body: c.body,
      avatarUrl: c.author?.avatarUrl || c.author?.yandexAvatarUrl || '',
      parentId: c.parentId || null,
      rootId: c.parentId || c.id,
      parentAuthor,
      editedAt: c.editedAt || null,
      mine,
    };
  }

  function commentItemHtml(c, isReply) {
    const name = c.author || 'Участник клуба';
    const avatar = c.avatarUrl
      ? `<img src="${esc(c.avatarUrl)}" alt="" loading="lazy"/>`
      : esc((name[0] || '?').toUpperCase());
    const replyTo = isReply && c.parentAuthor ? `<span class="comments-item-replyto">${esc(c.parentAuthor)}</span>` : '';
    const edited = c.editedAt ? '<span class="comments-item-edited">(изменено)</span>' : '';
    return `<li class="comments-item${isReply ? ' comments-item-reply' : ''}"><div class="comments-item-avatar">${avatar}</div><div class="comments-item-copy"><strong>${esc(name)}</strong>${replyTo}${edited}<p>${esc(c.body)}</p><div class="comments-item-actions"><button type="button" data-reply="${esc(c.rootId)}">Ответить</button>${c.mine ? `<button type="button" data-edit="${esc(c.id)}">Изменить</button>` : ''}</div></div></li>`;
  }

  function commentsSkeletonHtml() {
    return `<div class="comments-skeleton" aria-hidden="true">
      <div class="comments-skeleton-row"><i></i><span><b></b><b></b></span></div>
      <div class="comments-skeleton-row"><i></i><span><b></b><b></b></span></div>
      <div class="comments-skeleton-row"><i></i><span><b></b><b></b></span></div>
    </div>`;
  }

  function renderCommentsBody(postId, loading) {
    const all = state.feedComments[postId] || [];
    if (loading) return commentsSkeletonHtml();
    if (all.length) {
      const roots = all.filter((c) => !c.parentId);
      const repliesByRoot = {};
      all.forEach((c) => {
        if (c.parentId) (repliesByRoot[c.parentId] = repliesByRoot[c.parentId] || []).push(c);
      });
      let list = '';
      roots.forEach((root) => {
        list += commentItemHtml(root, false);
        (repliesByRoot[root.id] || []).forEach((reply) => { list += commentItemHtml(reply, true); });
      });
      return `<ul class="comments-list">${list}</ul>`;
    }
    return `<div class="comments-empty">${ic('messageCircle', 40, { strokeWidth: 1.5 })}<p>Пока нет комментариев</p><span>Будьте первым</span></div>`;
  }

  async function loadComments(postId) {
    try {
      const data = await API.feedComments(postId);
      const server = (data.comments || []).map(mapFeedComment);
      const bodies = new Set(server.map((c) => String(c.body || '').trim()));
      const local = (state.feedComments[postId] || []).filter((c) => {
        if (!String(c.id).startsWith('l-')) return false;
        return !bodies.has(String(c.body || '').trim());
      });
      state.feedComments[postId] = [...server, ...local];
    } catch {
      /* keep whatever local comments exist */
    }
  }

  function updateFeedCommentBadge(postId) {
    const post = state.feedPosts.find((item) => item.id === postId);
    if (!post) return;
    const badge = document.querySelector(`[data-comments="${CSS.escape(postId)}"] span`);
    if (badge) badge.textContent = String(post.comments || 0);
  }

  function openComments(postId) {
    const post = state.feedPosts.find((p) => p.id === postId);
    if (!post) return;
    const existing = state.feedComments[postId] || [];
    const loading = existing.length === 0 && (post.comments || 0) > 0;

    $('#portal').innerHTML = `<div class="comments-backdrop" id="modal-close">
      <div class="comments-sheet" onclick="event.stopPropagation()">
        <div class="comments-sheet-handle"></div>
        <div class="comments-sheet-header"><span class="comments-sheet-title">Комментарии</span><button class="comments-sheet-close" type="button" id="modal-x">${ic('x', 20)}</button></div>
        <div class="comments-sheet-body" id="comments-body">${renderCommentsBody(postId, loading)}</div>
        <div class="comments-context" id="comment-context" hidden><span id="comment-context-text"></span><button type="button" id="comment-context-cancel" aria-label="Отменить">${ic('x', 14)}</button></div>
        <form class="comments-sheet-input" id="comment-form"><input placeholder="Написать комментарий…" id="comment-draft" /><button type="submit" aria-label="Отправить комментарий">${ic('arrowUp', 18)}</button></form>
      </div></div>`;
    bindModalClose();

    let replyTo = null;
    let editing = null;
    const findComment = (id) => (state.feedComments[postId] || []).find((c) => c.id === id);
    function clearContext() {
      replyTo = null;
      editing = null;
      const bar = $('#comment-context');
      if (bar) bar.hidden = true;
      const input = $('#comment-draft');
      if (input) input.placeholder = 'Написать комментарий…';
    }
    function setContext(label) {
      const bar = $('#comment-context');
      const text = $('#comment-context-text');
      const input = $('#comment-draft');
      if (bar && text) { text.textContent = label; bar.hidden = false; }
      if (input) input.placeholder = `${label}…`;
    }
    $('#comment-context-cancel').onclick = clearContext;
    $('#comments-body').addEventListener('click', (e) => {
      const replyBtn = e.target.closest('[data-reply]');
      const editBtn = e.target.closest('[data-edit]');
      if (replyBtn) {
        replyTo = replyBtn.dataset.reply;
        editing = null;
        const root = findComment(replyTo);
        setContext(`Ответить ${root ? root.author : ''}`.trim());
        $('#comment-draft')?.focus();
      } else if (editBtn) {
        const target = findComment(editBtn.dataset.edit);
        if (!target) return;
        editing = target.id;
        replyTo = null;
        const input = $('#comment-draft');
        if (input) input.value = target.body;
        setContext('Изменить комментарий');
        input?.focus();
      }
    });

    // Lock sheet height early so the body swap does not jump the modal.
    const sheet = $('.comments-sheet');
    if (sheet) {
      const locked = Math.max(sheet.getBoundingClientRect().height, window.innerHeight * 0.62);
      sheet.style.height = `${Math.min(locked, window.innerHeight * 0.82)}px`;
    }

    function refreshBody() {
      const body = $('#comments-body');
      if (body) body.innerHTML = renderCommentsBody(postId, false);
    }

    loadComments(postId).then(refreshBody);

    $('#comment-form').onsubmit = async (e) => {
      e.preventDefault();
      const input = $('#comment-draft');
      const body = input.value.trim();
      if (!body) return;
      if (!state.feedComments[postId]) state.feedComments[postId] = [];
      if (editing) {
        const target = findComment(editing);
        const editId = editing;
        input.value = '';
        clearContext();
        if (target) { target.body = body; target.editedAt = new Date().toISOString(); }
        refreshBody();
        try {
          const data = await API.editFeedComment(editId, body);
          const real = data.comment ? mapFeedComment(data.comment) : null;
          const idx = (state.feedComments[postId] || []).findIndex((c) => c.id === editId);
          if (real && idx >= 0) state.feedComments[postId][idx] = real;
          refreshBody();
        } catch {
          showAppToast('Комментарий не обновлён', { title: 'Лента', tone: 'warn' });
          loadComments(postId).then(refreshBody);
        }
        return;
      }
      const tempId = `l-${Date.now()}`;
      state.feedComments[postId].push({ id: tempId, author: 'Вы', body, parentId: replyTo, rootId: replyTo || tempId });
      input.value = '';
      const sentParentId = replyTo;
      clearContext();
      refreshBody();
      try {
        const data = await API.addFeedComment(postId, body, sentParentId);
        const real = data.comment ? mapFeedComment(data.comment) : null;
        state.feedComments[postId] = (state.feedComments[postId] || []).filter((c) => c.id !== tempId);
        if (real && !(state.feedComments[postId] || []).some((c) => c.id === real.id)) {
          state.feedComments[postId].push(real);
        }
        const current = state.feedPosts.find((item) => item.id === postId);
        if (current) {
          current.comments = Math.max(
            Number(current.comments || 0) + 1,
            (state.feedComments[postId] || []).filter((c) => !String(c.id).startsWith('l-')).length,
          );
        }
        updateFeedCommentBadge(postId);
        refreshBody();
      } catch {
        state.feedComments[postId] = (state.feedComments[postId] || []).filter((c) => c.id !== tempId);
        refreshBody();
        showAppToast('Комментарий не отправился', { title: 'Лента', tone: 'warn' });
      }
    };
  }

  function shareSnippet(text, max = 96) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    if (clean.length <= max) return clean;
    const cut = clean.slice(0, max - 1);
    const sp = cut.lastIndexOf(' ');
    return `${(sp > 40 ? cut.slice(0, sp) : cut).trim()}…`;
  }

  function resolveShareImageUrl(raw, fallbackIndex = 0) {
    const value = String(raw || '').trim();
    if (!value) return bgImage(fallbackIndex);
    if (/^https?:\/\//i.test(value) || value.startsWith('data:') || value.startsWith('blob:')) return value;
    return asset(value) || bgImage(fallbackIndex);
  }

  function formatShareUrlForCard(url) {
    try {
      const u = new URL(url, window.location.origin);
      const path = `${u.pathname}${u.search}`.replace(/\/$/, '');
      return `${u.host}${path === '/' ? '' : path}`;
    } catch {
      return String(url || 'lozapsy.help').replace(/^https?:\/\//i, '');
    }
  }

  function loadShareImage(src) {
    return new Promise((resolve, reject) => {
      if (!src) {
        reject(new Error('no image'));
        return;
      }
      const img = new Image();
      // blob:/data: never need CORS; same-origin paths are fine without it too.
      if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image load failed'));
      img.src = src;
    });
  }

  async function loadShareImageSafe(src) {
    const url = String(src || '').trim();
    if (!url) throw new Error('no image');
    // Fetch→blob keeps the canvas untainted when the host sends CORS headers.
    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'force-cache' });
      if (!res.ok) throw new Error('fetch failed');
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      try {
        return await loadShareImage(objectUrl);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch {
      return loadShareImage(url);
    }
  }

  function wrapShareCardLines(ctx, text, maxWidth, maxLines) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let line = '';
    for (let i = 0; i < words.length; i += 1) {
      const next = line ? `${line} ${words[i]}` : words[i];
      if (ctx.measureText(next).width > maxWidth && line) {
        lines.push(line);
        line = words[i];
        if (lines.length >= maxLines) {
          line = '';
          // leftover words → ellipsis on last line
          let last = lines[maxLines - 1];
          while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
          lines[maxLines - 1] = `${last.trim()}…`;
          return lines;
        }
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines.slice(0, maxLines);
  }

  /**
   * Branded share card: cover + optional short label + deep link on the image.
   * Telegram/WhatsApp often split file+text into two messages, so we share the
   * file alone and put the URL on the card itself.
   */
  async function buildShareCardFile({
    title = '',
    eyebrow = 'Лоза',
    imageUrl,
    shareUrl = '',
  }) {
    const W = 1080;
    const H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas unsupported');

    ctx.fillStyle = '#1c1724';
    ctx.fillRect(0, 0, W, H);

    const mediaH = Math.round(H * 0.68);
    try {
      const img = await loadShareImageSafe(imageUrl);
      const scale = Math.max(W / img.naturalWidth, mediaH / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (W - dw) / 2, (mediaH - dh) / 2, dw, dh);
    } catch {
      const fallback = ctx.createLinearGradient(0, 0, W, mediaH);
      fallback.addColorStop(0, '#3d2a4a');
      fallback.addColorStop(1, '#1c1724');
      ctx.fillStyle = fallback;
      ctx.fillRect(0, 0, W, mediaH);
    }

    const veil = ctx.createLinearGradient(0, mediaH * 0.4, 0, H);
    veil.addColorStop(0, 'rgba(28, 23, 36, 0)');
    veil.addColorStop(0.5, 'rgba(28, 23, 36, 0.72)');
    veil.addColorStop(1, '#1c1724');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, W, H);

    try {
      await document.fonts?.ready;
    } catch {
      /* keep system fallbacks */
    }

    const pad = 72;
    const hasTitle = Boolean(String(title || '').trim());

    ctx.fillStyle = 'rgba(243, 235, 227, 0.78)';
    ctx.font = '600 34px Onest, Manrope, sans-serif';
    ctx.fillText(shareSnippet(eyebrow, 42).toUpperCase(), pad, hasTitle ? H - 292 : H - 168);

    if (hasTitle) {
      ctx.fillStyle = '#fffaf4';
      ctx.font = '700 52px Unbounded, Onest, sans-serif';
      const titleLines = wrapShareCardLines(ctx, title, W - pad * 2, 2);
      titleLines.forEach((line, i) => {
        ctx.fillText(line, pad, H - 230 + i * 64);
      });
    }

    ctx.fillStyle = 'rgba(255, 250, 244, 0.55)';
    ctx.font = '600 28px Onest, Manrope, sans-serif';
    const linkLines = wrapShareCardLines(ctx, formatShareUrlForCard(shareUrl), W - pad * 2, 2);
    linkLines.forEach((line, i) => {
      ctx.fillText(line, pad, H - 88 + i * 36);
    });

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('toBlob failed'))), 'image/jpeg', 0.92);
    });
    return new File([blob], 'loza-share.jpg', { type: 'image/jpeg' });
  }

  async function shareWithPreview({ title, url }) {
    const shareUrl = url || `${window.location.origin}${window.location.pathname}`;

    if (navigator.share) {
      try {
        await navigator.share({ title: title || 'Лоза', url: shareUrl });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
        try {
          await navigator.share({ title: title || 'Лоза', text: shareUrl });
          return;
        } catch (err2) {
          if (err2?.name === 'AbortError') return;
        }
      }
    }

    try {
      await navigator.clipboard?.writeText(shareUrl);
      showAppToast('Ссылка скопирована', { title: 'Поделиться' });
    } catch {
      showAppToast('Не удалось поделиться', { title: 'Поделиться', tone: 'warn' });
    }
  }

  function filteredMediaItems() {
    return state.libraryItems.filter((item) => {
      const sec = state.mediaSection === 'all' || item.sectionId === state.mediaSection;
      const q = state.mediaQuery.trim().toLowerCase();
      const query = !q || `${item.title} ${item.meta} ${item.description}`.toLowerCase().includes(q);
      return sec && query;
    });
  }

  function mediaCardsHtml(items) {
    return items.map((item, i) => {
      const liked = state.mediaLikes.includes(item.id);
      const kind = item.kind === 'video' ? 'Видео' : item.kind === 'audio' ? 'Аудио' : item.kind === 'movie' ? 'Киноклуб' : 'Текст';
      const lockBadge = item.locked
        ? `<span class="access-badge locked">${item.requiredTier === 'club' ? 'Закрытый клуб' : 'По подписке'}</span>`
        : '<span class="access-badge free">Открыто</span>';
      const ctaLabel = item.locked
        ? 'Открыть доступ'
        : (item.kind === 'video' ? 'Смотреть' : item.kind === 'audio' ? 'Слушать' : item.kind === 'movie' ? 'Открыть' : 'Читать');
      const lockOverlay = item.locked
        ? `<span class="media-lock-overlay" aria-hidden="true">${ic('lock', 22)}<em>${item.requiredTier === 'club' ? 'Материал закрытого клуба' : 'Материал по подписке'}</em></span>`
        : '';
      const isPoster = item.kind === 'movie';
      const cover = item.poster
        ? (isPoster
          ? `<span class="media-feed-poster"><img alt="" src="${esc(asset(item.poster))}" loading="lazy" /></span>`
          : `<img alt="" src="${esc(asset(item.poster))}" loading="lazy" />`)
        : `<img alt="" src="${bgImage(i)}" loading="lazy" />`;
      return `<article class="media-feed-card${item.locked ? ' is-locked' : ''}" data-item="${esc(item.id)}">
        <div class="media-feed-card-head"><img class="media-feed-card-logo" src="${asset('/assets/webp/new_logo.webp')}" alt="" /><span>Лоза · ${esc(sectionTitle(item.sectionId))} · ${kind}</span>${lockBadge}</div>
        <button class="media-feed-card-visual${isPoster ? ' is-poster' : ''}" type="button" data-open-item="${esc(item.id)}">${cover}${lockOverlay}</button>
        <button class="media-feed-card-title" type="button" data-open-item="${esc(item.id)}">${esc(item.title)}</button>
      ${mediaSummaryHtml(item)}
        <div class="media-feed-card-actions">
          <button type="button" class="${item.locked ? 'media-cta-locked' : 'media-cta-open'}" data-open-item="${esc(item.id)}">${item.locked ? ic('lock', 16) : ic('play', 16)}<span>${ctaLabel}</span></button>
          <button class="${liked ? 'media-action-liked' : ''}" type="button" data-like-item="${esc(item.id)}">${ic('heart', 18, { fill: liked ? 'currentColor' : 'none' })}</button>
          <button type="button" data-share-item="${esc(item.id)}">${ic('share2', 18)}</button>
        </div>
      </article>`;
    }).join('');
  }

  function mediaSummaryHtml(item) {
    const text = String(M.getMaterialSummary(item) || '').trim();
    if (!text) return '';
    const limit = 220;
    if (text.length <= limit) {
      return `<p class="media-feed-card-desc">${esc(text).replace(/\n/g, '<br>')}</p>`;
    }
    const snippet = `${text.slice(0, limit).replace(/\s+\S*$/, '')}…`;
    return `<div class="media-desc-fold" data-desc-fold="${esc(item.id)}">
      <p class="media-feed-card-desc is-collapsed">${esc(snippet).replace(/\n/g, '<br>')}</p>
      <p class="media-feed-card-desc is-expanded" hidden>${esc(text).replace(/\n/g, '<br>')}</p>
      <button type="button" class="media-desc-toggle" data-desc-toggle="${esc(item.id)}">Ещё</button>
    </div>`;
  }

  function mediaFeedRoot(node) {
    return node?.closest?.('.media-feed-page') || $('.media-feed-page') || node;
  }

  function bindMediaCardActions(root) {
    $$('[data-like-item]', root).forEach((b) => {
      b.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        const id = String(b.dataset.likeItem || '');
        if (!id) return;
        const liked = state.mediaLikes.includes(id);
        state.mediaLikes = liked
          ? state.mediaLikes.filter((x) => x !== id)
          : [...state.mediaLikes, id];
        try { localStorage.setItem('media-likes', JSON.stringify(state.mediaLikes)); } catch { /* ignore */ }
        b.classList.toggle('media-action-liked', !liked);
        b.innerHTML = ic('heart', 18, { fill: liked ? 'none' : 'currentColor' });
        b.setAttribute('aria-pressed', liked ? 'false' : 'true');
      };
    });
    $$('[data-desc-toggle]', root).forEach((btn) => {
      btn.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        const wrap = btn.closest('.media-desc-fold');
        if (!wrap) return;
        const open = !wrap.classList.contains('is-open');
        wrap.classList.toggle('is-open', open);
        const collapsed = wrap.querySelector('.is-collapsed');
        const expanded = wrap.querySelector('.is-expanded');
        if (collapsed) collapsed.hidden = open;
        if (expanded) expanded.hidden = !open;
        btn.textContent = open ? 'Свернуть' : 'Ещё';
      };
    });
    $$('[data-open-item]', root).forEach((b) => {
      b.onclick = () => openItem(b.dataset.openItem);
    });
    $$('[data-share-item]', root).forEach((b) => {
      b.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        const item = state.libraryItems.find((x) => x.id === b.dataset.shareItem);
        if (!item) return;
        // Use the same local cover the card shows — avoids CORS/tainted-canvas failures.
        const filtered = filteredMediaItems();
        const visualIndex = Math.max(0, filtered.findIndex((x) => x.id === item.id));
        const kindLabel = item.kind === 'video' ? 'Видео' : item.kind === 'audio' ? 'Аудио' : 'Материал';
        const cover = item.poster
          || (item.kind === 'audio' ? audioCoverForItem(item.id) : bgImageForItem(item.id) || bgImage(visualIndex));
        shareWithPreview({
          title: shareSnippet(M.cleanDisplayText?.(item.title) || item.title, 72),
          cardTitle: shareSnippet(M.cleanDisplayText?.(item.title) || item.title, 72),
          eyebrow: `Лоза · ${kindLabel}`,
          url: API.shareMediaUrl(item.id),
          imageUrl: resolveShareImageUrl(cover, visualIndex),
        }).catch(() => {
          showAppToast('Не удалось поделиться', { title: 'Поделиться', tone: 'warn' });
        });
      };
    });
  }

  function refreshMediaResults(root) {
    const page = mediaFeedRoot(root);
    const items = filteredMediaItems();
    const list = $('.media-feed-list', page);
    const noteHost = $('.media-feed-search-note', page);
    const header = $('.media-feed-header', page);
    const clearBtn = $('#media-clear', page);
    if (clearBtn) clearBtn.hidden = !state.mediaQuery;
    if (list) {
      list.innerHTML = mediaCardsHtml(items) || '<div class="media-feed-empty"><p>Ничего не найдено</p></div>';
      bindMediaCardActions(list);
    }
    const noteHtml = state.mediaQuery.trim()
      ? `<p class="media-feed-search-note">Найдено ${items.length} материалов по запросу «${esc(state.mediaQuery.trim())}»</p>`
      : '';
    if (noteHost) {
      if (noteHtml) noteHost.outerHTML = noteHtml;
      else noteHost.remove();
    } else if (noteHtml && header) {
      header.insertAdjacentHTML('beforeend', noteHtml);
    }
    page._mediaControlsRemeasure?.();
  }

  function renderMedia() {
    const cats = Object.entries(D.MEDIA_SECTION_LABELS)
      .filter(([id]) => visibleMediaSectionIds().includes(id))
      .map(([id, label]) => {
        const locked = isMediaSectionLocked(id);
        return `<button type="button" class="${state.mediaSection === id ? 'active' : ''}${locked ? ' is-locked' : ''}" data-cat="${id}">${esc(label)}${locked ? ic('lock', 11) : ''}</button>`;
      }).join('');
    const items = filteredMediaItems();
    const note = state.mediaQuery.trim()
      ? `<p class="media-feed-search-note">Найдено ${items.length} материалов по запросу «${esc(state.mediaQuery.trim())}»</p>`
      : '';
    return `<div class="media-feed-page">
      <div class="media-feed-controls">
        <header class="media-feed-header">
          <label class="media-feed-search media-feed-search-top"><span>${ic('search', 18)}</span><input placeholder="Поиск материалов…" value="${esc(state.mediaQuery)}" id="media-search" autocomplete="off" /><button class="media-feed-search-clear" type="button" id="media-clear" ${state.mediaQuery ? '' : 'hidden'}>${ic('x', 16)}</button></label>
          <nav class="media-feed-categories" aria-label="Разделы медиатеки">${cats}</nav>
          ${note}
        </header>
      </div>
      <div class="media-feed-scroll"><div class="media-feed-list">${mediaCardsHtml(items) || '<div class="media-feed-empty"><p>Ничего не найдено</p></div>'}</div></div>
    </div>`;
  }

  function bindMedia(root) {
    const search = $('#media-search', root);
    if (search) {
      // Soft filter: update list only. Full renderScreen() on every keystroke
      // remounts the input and kicks the keyboard/caret out.
      search.oninput = () => {
        state.mediaQuery = search.value;
        refreshMediaResults(root);
      };
    }
    $('#media-clear', root)?.addEventListener('click', () => {
      state.mediaQuery = '';
      if (search) search.value = '';
      refreshMediaResults(root);
      search?.focus();
    });
    $$('[data-cat]', root).forEach((b) => { b.onclick = () => { state.mediaSection = b.dataset.cat; renderScreen(); }; });
    bindMediaCardActions(root);
    bindMediaControlsAutoHide(root);
  }

  function bindMediaControlsAutoHide(root) {
    const page = $('.media-feed-page', root);
    const controls = $('.media-feed-controls', root);
    const scroller = $('.media-feed-scroll', root);
    if (!page || !controls || !scroller) return;

    // Constant spacer under overlay chrome (Twitter/Instagram pattern):
    // padding equals bar height and NEVER changes on hide/show — so the first
    // card is visible at rest, and collapsing the bar is transform-only (no jump).
    let hidden = false;
    let lastTop = scroller.scrollTop;
    let ticking = false;

    const syncPad = () => {
      const h = Math.ceil(controls.scrollHeight || controls.getBoundingClientRect().height);
      if (!h) return;
      page.style.setProperty('--media-controls-h', `${h}px`);
    };

    const setHidden = (next) => {
      if (next === hidden) return;
      if (next && document.activeElement?.closest?.('.media-feed-controls')) return;
      hidden = next;
      page.classList.toggle('media-controls-hidden', hidden);
    };

    syncPad();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncPad) : null;
    ro?.observe(controls);

    scroller.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const top = scroller.scrollTop;
        const delta = top - lastTop;
        lastTop = top;
        if (top <= 4) {
          setHidden(false);
          return;
        }
        if (delta > 6) setHidden(true);
        else if (delta < -6) setHidden(false);
      });
    }, { passive: true });

    root._mediaControlsRemeasure = syncPad;
  }

  function captureListScroll() {
    state.listScroll = {
      tab: state.tab,
      media: $('.media-feed-scroll')?.scrollTop || 0,
      shell: $('#page-shell')?.scrollTop || 0,
    };
  }

  function restoreListScroll() {
    const saved = state.listScroll;
    if (!saved || saved.tab !== state.tab) return;
    // Double rAF: wait until the rebuilt list is laid out.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const feed = $('.media-feed-scroll');
        if (feed) feed.scrollTop = saved.media;
        const shell = $('#page-shell');
        if (shell) shell.scrollTop = saved.shell;
      });
    });
  }

  function openItem(id) {
    const item = state.libraryItems.find((x) => x.id === id);
    if (!item) return;
    if (item.kind === 'movie' || item.movieId) {
      openMovie(item.movieId || item.id);
      return;
    }
    if (item.locked) {
      const clubOnly = isClubOnlyMediaSection(item.sectionId);
      openPaywall({
        reason: clubOnly ? 'club' : 'library',
        title: clubOnly ? 'Задания и разборы в закрытом клубе' : 'Материал в закрытой медиатеке',
        text: clubOnly
          ? 'Вкладки на месте. Открываются с тарифа «Клуб».'
          : 'Откройте тариф «Медиатека. Теория» или «Клуб», чтобы смотреть и слушать материалы без ограничений.',
        preferPlan: clubOnly ? 'club_30' : 'library_30',
      });
      return;
    }
    captureListScroll();
    state.selectedItemId = id;
    // Don't reset the list scroll — immersive detail opens in #portal on top.
    renderScreen();
  }

  function openPaywall({ reason, title, text, preferPlan } = {}) {
    const plans = (state.plans || []).filter((plan) => {
      if (reason === 'chat' || reason === 'club') {
        return plan.tier === 'club' || plan.tier === 'club_plus';
      }
      if (reason === 'library') {
        return true;
      }
      return true;
    });
    const cards = plans.map((plan) => {
      const featured = plan.code === preferPlan || (preferPlan === 'library_30' && plan.code === 'library_30');
      return planCardHtml(plan, { featured });
    }).join('');

    document.body.classList.add('paywall-open');
    $('#portal').innerHTML = `<div class="modal-backdrop paywall-backdrop" id="modal-close">
      <section class="paywall-modal glass-panel" role="dialog" aria-modal="true" onclick="event.stopPropagation()">
        <button class="paywall-close" type="button" id="modal-x" aria-label="Закрыть">${ic('x', 16)}</button>
        <span class="paywall-kicker">Оплата через Продамус</span>
        <h2>${esc(title || 'Открыть доступ')}</h2>
        <p>${esc(text || 'Выберите тариф по условиям клуба Лоза.')}</p>
        <div class="plan-grid">${cards || '<p class="checkout-note">Тарифы пока недоступны. Обновите страницу.</p>'}</div>
        <p class="checkout-note" id="paywall-status">${esc(paymentCheckoutNote())}</p>
        <button type="button" class="paywall-later" id="paywall-later">Позже</button>
      </section>
    </div>`;
    bindModalClose();
    $('#paywall-later')?.addEventListener('click', closePortal);
    bindPlanBuyActions($('#portal'), $('#paywall-status'));
  }

  function showAppToast(message, { title = 'Лоза', tone = 'ok', onOpen = null, hold = 4200 } = {}) {
    let host = $('#app-toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'app-toast-host';
      document.body.appendChild(host);
    }
    host.innerHTML = `<div class="app-toast app-toast-${esc(tone)}${onOpen ? ' is-clickable' : ''}" role="status">
      <div class="app-toast-copy"${onOpen ? ' id="app-toast-open" role="button" tabindex="0"' : ''}><strong>${esc(title)}</strong><p>${esc(message)}</p></div>
      <button type="button" class="app-toast-close" id="app-toast-close" aria-label="Закрыть">${onOpen ? ic('x', 16) : 'Закрыть'}</button>
    </div>`;
    const close = () => { host.innerHTML = ''; };
    $('#app-toast-close', host)?.addEventListener('click', close);
    if (onOpen) {
      $('#app-toast-open', host)?.addEventListener('click', () => {
        close();
        onOpen();
      });
    }
    window.setTimeout(close, hold);
  }

  function isExternalCheckoutUrl(url) {
    try {
      const parsed = new URL(String(url || ''), window.location.href);
      if (!/^https?:$/i.test(parsed.protocol)) return false;
      return parsed.host !== window.location.host;
    } catch {
      return false;
    }
  }

  async function startCheckout(planCode, statusEl) {
    if (!isAuthorized() || !state.user) {
      if (statusEl) statusEl.textContent = 'Сначала войдите через Яндекс.';
      showAuthScreen('Чтобы оформить доступ, войдите через Яндекс.');
      return;
    }
    if (statusEl) statusEl.textContent = 'Создаём оплату…';
    try {
      const returnUrl = `${window.location.origin}${window.location.pathname}?payment=return`;
      const payment = await API.createPayment(planCode, returnUrl);

      // Real checkout (Prodamus or YooKassa) always leaves the app.
      if (payment.confirmationUrl && isExternalCheckoutUrl(payment.confirmationUrl) && payment.test !== true) {
        if (statusEl) statusEl.textContent = 'Переходим к оплате…';
        window.location.href = payment.confirmationUrl;
        return;
      }

      if (payment.test === true || state.paymentProvider === 'mock') {
        if (statusEl) statusEl.textContent = 'Активируем тестовую подписку…';
        await API.completeMockPayment(payment.paymentId);
        await loadSession();
        await loadContent();
        await loadChatRooms();
        startChatStream();
        closePortal();
        renderScreen();
        showAppToast('Тестовая подписка активирована.', { title: 'Оплата' });
        return;
      }

      if (!payment.confirmationUrl) {
        throw new Error('Нет ссылки на оплату');
      }
      window.location.href = payment.confirmationUrl;
    } catch (error) {
      if (statusEl) {
        const code = error instanceof Error ? error.message : '';
        if (
          code === 'PRODAMUS_NOT_CONFIGURED'
          || code === 'PRODAMUS_DOMAIN is not configured'
          || code === 'YOOKASSA_INVALID_CREDENTIALS'
        ) {
          statusEl.textContent = 'Касса Продамус ещё не подключена на сервере.';
        } else if (code === 'CLUB_ENTRY_CLOSED') {
          statusEl.textContent = 'Вход в клуб для новых участников открыт 1–3 числа.';
        } else {
          statusEl.textContent = code || 'Не удалось создать оплату';
        }
      }
    }
  }

  let liveClubPaidNotice = false;

  async function handlePaymentReturn() {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('liveclub') === 'paid') {
        params.delete('liveclub');
        const search = params.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`);
        liveClubPaidNotice = true;
        return;
      }
      const paymentFlag = params.get('payment');
      const paymentId = params.get('paymentId');
      if (!paymentFlag && !paymentId) return;

      const clean = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', clean || './');

      if (paymentFlag === 'fail') {
        showAppToast('Оплата не прошла. Можно попробовать ещё раз.', { title: 'Оплата', tone: 'warn', hold: 7000 });
        return;
      }

      if (paymentFlag === 'mock' && paymentId) {
        await API.completeMockPayment(paymentId);
      }

      for (let i = 0; i < 6; i += 1) {
        await loadSession();
        if (hasLibraryAccess() || hasClubAccess()) break;
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
      }
      await loadContent();
      await loadChatRooms();
      startChatStream();
      renderScreen();
      if (hasLibraryAccess() || hasClubAccess()) {
        showAppToast('Доступ открыт.', { title: 'Оплата' });
      } else {
        showAppToast('Если деньги списались, доступ откроется через минуту. Обновите приложение.', {
          title: 'Оплата',
          hold: 8000,
        });
      }
    } catch {
      /* ignore return sync errors */
    }
  }

  function closeMaterial() {
    state.selectedItemId = '';
    state.selectedMovieId = '';
    document.body.classList.remove('material-immersive-open');
    $('#portal').innerHTML = '';
    syncPageShell();
    renderScreen();
    restoreListScroll();
  }

  function materialBodyHtml(text) {
    return String(text || '').replace(/\r\n/g, '\n').split('\n').map((line) => {
      if (!line.trim()) return '<p class="material-blank"></p>';
      return `<p>${esc(line.trim())}</p>`;
    }).join('');
  }

  function innerHeader(label) {
    return `<header class="inner-page-header">
      <button class="inner-page-back" type="button" id="material-back" aria-label="Назад">${ic('chevronLeft', 22)}</button>
      ${innerBrand(label)}
      <span class="inner-page-spacer" aria-hidden="true"></span>
    </header>`;
  }

  function renderMaterialMedia(item, immersive) {
    const kinescopeEmbedUrl = item.mediaUrl && item.mediaUrl.includes('kinescope.io')
      ? M.kinescopeEmbed(item.mediaUrl)
      : '';
    const audioUrl = item.kind === 'audio' ? M.resolveAudioUrl(item) : '';
    const frameClass = immersive ? 'video-frame material-video material-video-immersive' : 'video-frame material-video';

    if (kinescopeEmbedUrl) {
      return `<div class="${frameClass}"><iframe allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen src="${esc(kinescopeEmbedUrl)}" title="${esc(M.cleanDisplayText(item.title))}"></iframe></div>`;
    }
    const fileVideo = String(item.mediaUrl || '');
    if (item.kind !== 'audio' && /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(fileVideo) && !/kinescope\.io/i.test(fileVideo)) {
      return `<div class="${frameClass}"><video class="material-video-file" controls playsinline preload="metadata" src="${esc(fileVideo)}" title="${esc(M.cleanDisplayText(item.title))}"></video></div>`;
    }
    if (/zoom\.(?:us|com)\/|telemost\.yandex\./i.test(fileVideo)) {
      return `<a class="primary-button material-meeting-link" href="${esc(fileVideo)}" target="_blank" rel="noopener">Открыть эфир</a>`;
    }
    if (audioUrl) {
      const title = esc(M.cleanDisplayText(item.title));
      const meta = esc(M.cleanDisplayText(item.meta) || 'Аудио клуба');
      return `<button class="music-card" type="button" id="material-audio-open"><div class="music-card-art">${ic('audioLines', 28)}</div><div class="music-card-info"><strong>${title}</strong><span>${meta}</span></div><div class="music-card-play-btn">${ic('play', 18)}</div></button>`;
    }
    const phClass = immersive ? 'media-placeholder media-placeholder-immersive' : 'media-placeholder';
    return `<div class="${phClass}">${ic('play', 28)}<h3>${item.kind === 'audio' ? 'Аудио недоступно' : 'Видео скоро появится'}</h3><p>Текст и описание материала доступны ниже.</p></div>`;
  }

  function materialLessonExtrasHtml(item) {
    if (item.kind !== 'video' && item.kind !== 'audio') return '';
    const duration = M.getMaterialDurationLabel(item);
    const minutes = M.getMaterialDurationMinutes(item);
    const kindLabel = item.kind === 'video' ? 'Видео' : 'Аудио';
    const topics = M.getMaterialTopics(item);
    const takeaways = M.getMaterialTakeaways(item);
    const chips = topics.map((t) => `<span class="material-chip">${esc(t)}</span>`).join('');
    const points = takeaways.map((p) =>
      `<li><span class="material-takeaway-check">${ic('check', 14)}</span><span>${esc(p)}</span></li>`,
    ).join('');
    // Only show minutes when the catalog actually has them — never invent.
    const takeawaysTitle = minutes > 0 ? `За ${minutes} минут вы узнаете` : 'Вы узнаете';
    const metaParts = [
      duration ? `<span>${ic('clock', 18)} ${esc(duration)}</span>` : '',
      `<span>${ic(item.kind === 'audio' ? 'audioLines' : 'play', 18)} ${kindLabel}</span>`,
    ].filter(Boolean).join('');
    return `
      <div class="material-meta-row">${metaParts}</div>
      <div class="material-chips">${chips}</div>
      <section class="material-takeaways" aria-label="Что узнаете">
        <h2>${takeawaysTitle}</h2>
        <ul>${points}</ul>
      </section>`;
  }

  function materialCopyHtml(item) {
    const summary = String(item.description || '').trim();
    const full = String(item.transcript || item.body || '').trim();
    const summaryClean = summary ? M.cleanContentText(summary) : '';
    const fullClean = full && !M.isPlaceholderMediaCopy?.(full) ? M.cleanContentText(full) : '';
    const same = Boolean(
      summaryClean
      && fullClean
      && summaryClean.replace(/\s+/g, ' ') === fullClean.replace(/\s+/g, ' '),
    );

    if (item.locked) {
      return summaryClean ? `<div class="material-article">${materialBodyHtml(summaryClean)}</div>` : '';
    }

    const parts = [];
    if (summaryClean) parts.push(materialBodyHtml(summaryClean));
    if (fullClean && !same) {
      parts.push(`<section class="material-paid-text"><h2>Для участников</h2>${materialBodyHtml(fullClean)}</section>`);
    }
    if (!parts.length && fullClean) parts.push(materialBodyHtml(fullClean));
    return parts.length ? `<div class="material-article">${parts.join('')}</div>` : '';
  }

  function renderMaterialDetail(item) {
    const hasMediaLayout = M.itemHasMediaLayout(item);
    const displayTitle = esc(M.cleanDisplayText(item.title));
    const displayMeta = esc(M.cleanDisplayText(item.meta));
    const kindLabel = item.kind === 'video' ? 'Видео' : item.kind === 'audio' ? 'Аудио' : 'Материал';
    const copy = materialCopyHtml(item);
    const titleClass = M.cleanDisplayText(item.title).length > 70 ? ' is-long' : '';

    if (hasMediaLayout) {
      return `<div class="material-page material-page-immersive">
        ${innerHeader(kindLabel)}
        <div class="material-immersive-media" id="material-player">${renderMaterialMedia(item, true)}</div>
        <div class="material-immersive-body">
          <span class="material-kicker">${displayMeta}</span>
          <h1${titleClass ? ` class="${titleClass.trim()}"` : ''}>${displayTitle}</h1>
          ${materialLessonExtrasHtml(item)}
          ${copy}
        </div>
      </div>`;
    }

    return `<div class="material-page material-page-immersive material-page-text">
      ${innerHeader('Медиатека')}
      <article class="material-immersive-body">
        <span class="material-kicker">${displayMeta}</span>
        <h1${titleClass ? ` class="${titleClass.trim()}"` : ''}>${displayTitle}</h1>
        ${copy}
      </article>
    </div>`;
  }

  function bindMaterialDetail(root, item) {
    $('#material-back', root)?.addEventListener('click', closeMaterial);
    $('#material-audio-open', root)?.addEventListener('click', () => openAudioPlayerModal(item));
  }

  function openAudioPlayerModal(item) {
    const src = M.resolveAudioUrl(item);
    if (!src) return;
    const title = esc(M.cleanDisplayText(item.title));
    const meta = esc(M.cleanDisplayText(item.meta) || 'Аудио клуба');
    const subtitle = item.sectionId === 'podcasts' ? 'Подкаст закрытого клуба' : 'Аудиоответ эксперта';
    const bgImage = bgImageForItem(item.id);
    const coverImage = audioCoverForItem(item.id);

    $('#portal').innerHTML = `<div class="audio-modal-backdrop" id="modal-close">
      <div class="audio-modal" role="dialog" aria-modal="true" aria-label="${title}" onclick="event.stopPropagation()">
        <audio id="audio-player-el" preload="metadata" src="${esc(src)}"></audio>
        <div class="audio-modal-bg" style="background-image:url(${esc(bgImage)})"></div>
        <div class="audio-modal-overlay"></div>
        <div class="audio-modal-content">
          <button class="audio-modal-close" type="button" id="modal-x">${ic('chevronDown', 26)}</button>
          <div class="audio-modal-art"><img src="${esc(coverImage)}" alt="" /></div>
          <div class="audio-modal-info"><span>${meta}</span><h2>${title}</h2><p>${subtitle}</p></div>
          <div class="audio-modal-controls" id="audio-controls">
            <input aria-label="Перемотка" class="audio-modal-seek" id="audio-seek" max="100" min="0" type="range" value="0" />
            <div class="audio-modal-times"><span id="audio-time-current">0:00</span><span id="audio-time-duration">0:00</span></div>
            <button aria-label="Воспроизвести" class="audio-modal-play-btn" id="audio-play" type="button">${ic('play', 34)}</button>
            <div class="audio-modal-speeds" role="group" aria-label="Скорость">${[1, 1.25, 2].map((rate) => {
              const active = rate === readAudioRate();
              const label = rate === 1.25 ? '1.25×' : `${rate}×`;
              return `<button type="button" class="audio-speed${active ? ' is-active' : ''}" data-audio-rate="${rate}" aria-pressed="${active ? 'true' : 'false'}">${label}</button>`;
            }).join('')}</div>
          </div>
        </div>
      </div>
    </div>`;

    bindModalClose();
    bindAudioPlayer(item);
  }

  function bgImageForItem(id) {
    let hash = 0;
    for (let i = 0; i < (id || '').length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    return asset(D.EDITORIAL_BACKGROUNDS[hash % D.EDITORIAL_BACKGROUNDS.length]);
  }

  function audioCoverForItem(id) {
    let hash = 0;
    for (let i = 0; i < (id || '').length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    return localAsset(`assets/webp/audio-cover-${String((hash % 10) + 1).padStart(2, '0')}.webp`);
  }

  function readAudioRate() {
    try {
      const value = Number(localStorage.getItem('loza-audio-rate'));
      if (value === 1 || value === 1.25 || value === 2) return value;
    } catch { /* keep the normal speed */ }
    return 1;
  }

  function bindAudioPlayer(item) {
    const audio = $('#audio-player-el');
    const seek = $('#audio-seek');
    const playBtn = $('#audio-play');
    const timeCurrent = $('#audio-time-current');
    const timeDuration = $('#audio-time-duration');
    const speedButtons = $$('[data-audio-rate]');
    if (!audio || !seek || !playBtn) return;

    let isPlaying = false;
    let isScrubbing = false;

    function applyAudioRate(rate) {
      const next = rate === 1.25 || rate === 2 ? rate : 1;
      audio.playbackRate = next;
      audio.preservesPitch = true;
      try { localStorage.setItem('loza-audio-rate', String(next)); } catch { /* playback still changes */ }
      speedButtons.forEach((button) => {
        const active = Number(button.dataset.audioRate) === next;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }

    function paint() {
      const duration = audio.duration || 0;
      const value = Number(seek.value);
      const pct = duration ? (value / duration) * 100 : 0;
      seek.style.background = `linear-gradient(90deg, #fff ${pct}%, rgba(255,255,255,0.25) ${pct}%)`;
    }

    function syncUi() {
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      const current = audio.currentTime || 0;
      seek.max = String(duration || 0);
      if (!isScrubbing) seek.value = String(current);
      timeCurrent.textContent = M.formatAudioTime(isScrubbing ? Number(seek.value) : current);
      timeDuration.textContent = M.formatAudioTime(duration);
      playBtn.innerHTML = isPlaying ? ic('pause', 34) : ic('play', 34);
      playBtn.setAttribute('aria-label', isPlaying ? 'Пауза' : 'Воспроизвести');
      paint();
    }

    audio.addEventListener('loadedmetadata', () => { applyAudioRate(readAudioRate()); syncUi(); });
    audio.addEventListener('durationchange', syncUi);
    audio.addEventListener('timeupdate', syncUi);
    audio.addEventListener('play', () => {
      audio.playbackRate = readAudioRate();
      isPlaying = true;
      syncUi();
    });
    audio.addEventListener('pause', () => { isPlaying = false; syncUi(); });
    audio.addEventListener('ended', () => { isPlaying = false; audio.currentTime = 0; syncUi(); });

    const startScrub = () => { isScrubbing = true; };
    const endScrub = () => {
      if (!isScrubbing) return;
      audio.currentTime = Number(seek.value);
      isScrubbing = false;
      syncUi();
    };
    seek.addEventListener('pointerdown', startScrub);
    seek.addEventListener('input', () => {
      isScrubbing = true;
      timeCurrent.textContent = M.formatAudioTime(Number(seek.value));
      paint();
    });
    seek.addEventListener('change', endScrub);
    seek.addEventListener('pointerup', endScrub);
    seek.addEventListener('pointercancel', endScrub);

    playBtn.addEventListener('click', () => {
      if (isPlaying) audio.pause();
      else audio.play().catch(() => {});
    });
    speedButtons.forEach((button) => {
      button.addEventListener('click', () => applyAudioRate(Number(button.dataset.audioRate)));
    });

    applyAudioRate(readAudioRate());
    syncUi();
    // Auto-start playback when the player opens (best-effort; browsers may block
    // until the user interacts, in which case the play button stays available).
    audio.play().then(() => { isPlaying = true; syncUi(); }).catch(() => {});
  }

  function chatBgVars(preset) {
    return `--chat-bg-a:${preset.colors[0]};--chat-bg-b:${preset.colors[1]};--chat-bg-c:${preset.colors[2]};--chat-bg-accent:${preset.accent}`;
  }

  function formatBubbleTime(value) {
    const d = new Date(value || Date.now());
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }

  function chatDateLabel(value) {
    const date = new Date(value);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Сегодня';
    if (date.toDateString() === yesterday.toDateString()) return 'Вчера';
    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  }

  function currentChatUserId() {
    return state.user?.id || '';
  }

  function rememberMyChatMessage(messageId) {
    if (!messageId) return;
    state.myChatMessageIds.add(messageId);
    try {
      // Keep the tail bounded so localStorage never grows without limit.
      const ids = [...state.myChatMessageIds].slice(-600);
      state.myChatMessageIds = new Set(ids);
      localStorage.setItem('loza-my-chat-ids', JSON.stringify(ids));
    } catch {
      /* storage full or unavailable — in-memory set still works */
    }
  }

  // If we think we are logged in but the server saved the message under a
  // different (guest) author, the session token was silently rejected. Tell the
  // user once and re-check the session so they can sign back in.
  let guestDegradationWarned = false;
  function maybeWarnGuestDegradation(message) {
    const myId = state.user?.id;
    const authorId = message?.author?.id || message?.authorId;
    if (!myId || !authorId || authorId === myId) return;
    if (guestDegradationWarned) return;
    guestDegradationWarned = true;
    showAppToast('Сессия истекла — сообщение ушло как гость. Войдите заново, чтобы писать под своим именем.', {
      title: 'Вход',
      tone: 'warn',
      hold: 7000,
    });
    loadSession();
  }

  function isMyChatMessage(message) {
    if (!message) return false;
    if (state.myChatMessageIds.has(message.id)) return true;
    if (message.mine) return true;
    const myId = currentChatUserId();
    return Boolean(myId && message.authorId === myId);
  }

  const MEETING_PROVIDERS = [
    {
      id: 'zoom',
      label: 'Zoom',
      pattern: /https?:\/\/(?:[a-z0-9-]+\.)*zoom\.(?:us|com)\/[^\s<]+/gi,
    },
    {
      id: 'telemost',
      label: 'Яндекс Телемост',
      pattern: /https?:\/\/telemost\.yandex\.[a-z]{2,}\/[^\s<]+/gi,
    },
  ];

  const URL_PATTERN = /https?:\/\/[^\s<]+/gi;

  function detectMeetingLinks(text) {
    const source = String(text || '');
    const found = [];
    const seen = new Set();
    for (const provider of MEETING_PROVIDERS) {
      const regex = new RegExp(provider.pattern.source, 'gi');
      let match = regex.exec(source);
      while (match) {
        const url = match[0].replace(/[),.;]+$/, '');
        if (!seen.has(url)) {
          seen.add(url);
          found.push({ id: provider.id, label: provider.label, url });
        }
        match = regex.exec(source);
      }
    }
    return found;
  }

  function meetingGlyph(id) {
    if (id === 'telemost') {
      return '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.5 7.2A2.7 2.7 0 0 1 7.2 4.5h6.1A2.7 2.7 0 0 1 16 7.2v9.6a2.7 2.7 0 0 1-2.7 2.7H7.2A2.7 2.7 0 0 1 4.5 16.8V7.2Z"/><path d="M17.2 9.1 20.3 7a.9.9 0 0 1 1.4.75v8.5a.9.9 0 0 1-1.4.75l-3.1-2.1V9.1Z"/></svg>';
    }
    // Zoom-style camera
    return '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.8 7.4A2.6 2.6 0 0 1 6.4 4.8h7.2A2.6 2.6 0 0 1 16.2 7.4v9.2a2.6 2.6 0 0 1-2.6 2.6H6.4A2.6 2.6 0 0 1 3.8 16.6V7.4Z"/><path d="M17.4 9.3 21 7.05a.85.85 0 0 1 1.3.72v8.46a.85.85 0 0 1-1.3.72l-3.6-2.25V9.3Z"/></svg>';
  }

  function meetingCardHtml(meeting, index = 0) {
    const art = bgImage(meeting.id === 'telemost' ? index + 2 : index + 4);
    const subtitle = meeting.id === 'telemost' ? 'Онлайн-встреча клуба' : 'Видеоконференция клуба';
    return `<a class="chat-meeting-card chat-meeting-${esc(meeting.id)}" href="${esc(meeting.url)}" target="_blank" rel="noopener noreferrer">
      <span class="chat-meeting-art" style="background-image:url(${art})" aria-hidden="true"></span>
      <span class="chat-meeting-veil" aria-hidden="true"></span>
      <span class="chat-meeting-icon" aria-hidden="true">${meetingGlyph(meeting.id)}</span>
      <span class="chat-meeting-footer">
        <span class="chat-meeting-copy">
          <strong>${esc(meeting.label)}</strong>
          <span>${esc(subtitle)}</span>
        </span>
        <span class="chat-meeting-cta">Открыть</span>
      </span>
    </a>`;
  }

  function isIntroMessage(text) {
    return /#знакомств/iu.test(String(text || ''));
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function chatBodyHasMention(body, name) {
    const clean = String(name || '').trim().replace(/\s+/g, ' ');
    const text = String(body || '');
    if (!clean) return false;
    const names = (state.chatMentionMembers || []).map((member) => String(member?.name || '').trim()).filter(Boolean);
    const needle = `@${clean}`;
    let from = 0;
    while (from <= text.length - needle.length) {
      const at = text.indexOf(needle, from);
      if (at < 0) return false;
      const beforeOk = at === 0 || /[\s\n]/.test(text[at - 1]);
      const end = at + needle.length;
      const afterOk = end >= text.length || /[\s\n.,!?:;)]/.test(text[end]);
      if (beforeOk && afterOk) {
        const longer = names.some((other) => {
          if (other.length <= clean.length) return false;
          const token = `@${other}`;
          const otherEnd = at + token.length;
          return text.startsWith(token, at) && (otherEnd >= text.length || /[\s\n.,!?:;)]/.test(text[otherEnd]));
        });
        if (!longer) return true;
      }
      from = at + 1;
    }
    return false;
  }

  function mentionIdsInBody(body, mentions) {
    const seen = new Set();
    const ids = [];
    (mentions || []).forEach((item) => {
      if (!item?.userId || seen.has(item.userId)) return;
      if (!chatBodyHasMention(body, item.name)) return;
      seen.add(item.userId);
      ids.push(item.userId);
    });
    return ids.slice(0, 20);
  }

  function mentionHighlightsFor(message) {
    const body = message?.body || message?.text || '';
    const stored = (message?.mentions || []).filter((item) => item?.name && chatBodyHasMention(body, item.name));
    const known = new Set(stored.map((item) => item.name));
    const extra = (state.chatMentionMembers || []).filter((member) => (
      member?.name && !known.has(member.name) && chatBodyHasMention(body, member.name)
    ));
    return stored.concat(extra);
  }

  function highlightChatSearch(html, query) {
    const q = String(query || '').trim();
    if (q.length < 2) return html;
    const re = new RegExp(escapeRegExp(esc(q)), 'gi');
    return html.replace(re, (match) => `<mark class="chat-search-mark">${match}</mark>`);
  }

  function highlightChatMentions(html, mentions) {
    const names = [...new Set((mentions || []).map((item) => String(item.name || '').trim()).filter(Boolean))]
      .sort((a, b) => b.length - a.length);
    if (!names.length) return html;
    const pattern = names.map((name) => `@${escapeRegExp(esc(name))}`).join('|');
    const re = new RegExp(`(^|[\\s\\n])(${pattern})(?=$|[\\s\\n.,!?:;)])`, 'g');
    return html.replace(re, (_full, lead, name) => `${lead}<span class="chat-mention">${name}</span>`);
  }

  function formatChatBody(text, meetings = [], mentions = []) {
    const meetingUrls = new Set(meetings.map((item) => item.url));
    let html = esc(text);
    if (state.chatSearchOpen) html = highlightChatSearch(html, state.chatSearchQuery);

    html = html.replace(URL_PATTERN, (rawUrl) => {
      const trailing = rawUrl.match(/[),.;]+$/)?.[0] || '';
      const url = trailing ? rawUrl.slice(0, -trailing.length) : rawUrl;
      // Meeting links get their own card below the text.
      if (meetingUrls.has(url)) return trailing;
      return `<a class="chat-link" href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>${trailing}`;
    });

    html = html.replace(/#([\p{L}\p{N}_]{2,40})/gu, (_, tag) => (
      `<button type="button" class="chat-hashtag" data-chat-tag="${esc(tag)}">#${esc(tag)}</button>`
    ));
    html = highlightChatMentions(html, mentions);
    // Keep line breaks from textarea (Telegram-style multi-line messages).
    return html.replace(/\n/g, '<br>');
  }

  function findChatMessage(messageId) {
    for (const room of state.chatRooms) {
      const message = (room.messages || []).find((item) => item.id === messageId);
      if (message) return { room, message };
    }
    return null;
  }

  function clearChatCompose() {
    state.chatCompose = null;
  }

  /** Cancel reply/edit from the compose bar and drop the borrowed draft text. */
  function cancelChatCompose() {
    const wasEdit = state.chatCompose?.mode === 'edit';
    clearChatCompose();
    const draft = $('#chat-draft');
    if (wasEdit && draft) {
      draft.value = '';
      resizeChatDraft(draft);
    }
    renderChatLive();
  }

  const MAX_CHAT_ATTACHMENTS = 4;

  function clearChatAttachments() {
    state.chatAttachments.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
    state.chatAttachments = [];
  }

  function releaseChatAttachmentPreviews(items) {
    // Let the optimistic bubble keep its blob preview until the real one loads.
    // Generous window: on a slow uplink the server copy can take a while, and a
    // revoked blob would blank the sender's own photo mid-flight.
    window.setTimeout(() => {
      (items || []).forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    }, 60000);
  }

  /** Local-only bubble shown while the request is in flight. */
  function addPendingChatMessage(body, attachments, compose, mentions) {
    const room = state.chatRooms.find((item) => item.id === state.selectedRoomId);
    if (!room) return null;
    const message = {
      id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      roomId: room.id,
      body,
      createdAt: new Date().toISOString(),
      authorId: currentChatUserId(),
      authorName: state.user?.name || 'Вы',
      reactions: [],
      attachments: (attachments || []).map((item) => ({
        url: item.previewUrl, mimeType: 'image/*', width: item.width, height: item.height,
      })),
      replyTo: compose?.mode === 'reply'
        ? { id: compose.messageId, authorName: compose.authorName, body: compose.preview }
        : null,
      mentions: mentions || [],
      mine: true,
      pending: true,
    };
    room.messages.push(message);
    return message;
  }

  function removePendingChatMessage(message) {
    if (!message) return;
    const room = state.chatRooms.find((item) => item.id === message.roomId);
    if (!room) return;
    room.messages = room.messages.filter((item) => item.id !== message.id);
  }

  function removeChatAttachment(localId) {
    const item = state.chatAttachments.find((entry) => entry.localId === localId);
    if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
    state.chatAttachments = state.chatAttachments.filter((entry) => entry.localId !== localId);
    renderChatLive();
  }

  async function addChatAttachments(files) {
    const free = MAX_CHAT_ATTACHMENTS - state.chatAttachments.length;
    if (free <= 0) {
      showAppToast(`Можно прикрепить не больше ${MAX_CHAT_ATTACHMENTS} фото`, { title: 'Чат', tone: 'warn' });
      return;
    }
    const picked = [...files].filter((file) => /^image\//i.test(file.type)).slice(0, free);
    if (!picked.length) return;

    // Optimistic previews first, then upload each in the background.
    const pending = picked.map((file) => ({
      localId: `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      previewUrl: URL.createObjectURL(file),
      status: 'uploading',
      file,
    }));
    state.chatAttachments = [...state.chatAttachments, ...pending];
    renderChatLive();

    await Promise.all(pending.map(async (entry) => {
      try {
        // The reverse proxy in front of the API rejects multipart bodies around
        // 1 MB, so phone photos need to be shrunk client-side before upload.
        const { file, width, height } = await shrinkChatImage(entry.file);
        const current = state.chatAttachments.find((item) => item.localId === entry.localId);
        if (current && width && height) {
          current.width = width;
          current.height = height;
          renderChatLive();
        }
        const data = await API.uploadChatImage(file, { width, height });
        const target = state.chatAttachments.find((item) => item.localId === entry.localId);
        if (!target) return;
        target.id = data.attachment?.id;
        target.status = target.id ? 'ready' : 'error';
      } catch (error) {
        const current = state.chatAttachments.find((item) => item.localId === entry.localId);
        if (current) current.status = 'error';
        const code = String(error?.message);
        showAppToast(
          code === 'IMAGE_TOO_LARGE' ? 'Фото больше 6 МБ — выберите другое'
            : code === 'CHAT_RATE_LIMITED' ? 'Слишком много фото подряд. Подождите несколько минут.'
              : 'Не удалось загрузить фото',
          { title: 'Чат', tone: 'warn' },
        );
      }
    }));
    renderChatLive();
  }

  /**
   * Downscale phone photos to chat-friendly dimensions. The backend accepts up
   * to 6 MB, but the proxy in front of it dies at roughly 1 MB, so we target
   * ~700 KB JPEG output at 2048px on the long side.
   */
  async function shrinkChatImage(file) {
    const maxSide = 2048;
    const targetBytes = 700 * 1024;
    let dims = null;
    try {
      const probe = await loadChatImageSource(file);
      dims = { width: probe.width, height: probe.height };
      if (probe.bitmap?.close) probe.bitmap.close();
    } catch { /* dimensions stay unknown */ }

    if (file.size <= targetBytes && !/image\/(heic|heif)/i.test(file.type)) {
      return { file, ...(dims || {}) };
    }

    try {
      const source = await loadChatImageSource(file);
      const { width, height } = source;
      const scale = Math.min(1, maxSide / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(source.bitmap, 0, 0, canvas.width, canvas.height);
      if (source.bitmap.close) source.bitmap.close();

      let quality = 0.92;
      let blob = await canvasToBlob(canvas, quality);
      while (blob.size > targetBytes && quality > 0.5) {
        quality -= 0.1;
        blob = await canvasToBlob(canvas, quality);
      }
      const shrunk = new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
      return { file: shrunk, width, height };
    } catch {
      return { file, ...(dims || {}) };
    }
  }

  async function loadChatImageSource(file) {
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        return { bitmap, width: bitmap.width, height: bitmap.height };
      } catch {
        /* fall back to <img> decoding below (e.g. HEIC on some engines) */
      }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = url;
      });
      return { bitmap: img, width: img.naturalWidth, height: img.naturalHeight };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function canvasToBlob(canvas, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  }

  function renderChatAttachmentTray() {
    if (!state.chatAttachments.length) return '';
    const items = state.chatAttachments.map((item) => `
      <div class="chat-attach-chip${item.status === 'uploading' ? ' is-uploading' : ''}${item.status === 'error' ? ' is-error' : ''}">
        <img src="${esc(item.previewUrl)}" alt="" />
        ${item.status === 'uploading' ? '<span class="chat-attach-spinner" aria-label="Загрузка"></span>' : ''}
        ${item.status === 'error' ? `<span class="chat-attach-error" aria-hidden="true">${ic('x', 16)}</span>` : ''}
        <button type="button" class="chat-attach-remove" data-attach-remove="${esc(item.localId)}" aria-label="Убрать фото">${ic('x', 14)}</button>
      </div>`).join('');
    return `<div class="chat-attach-tray" id="chat-attach-tray">${items}</div>`;
  }

  function chatComposeSlotSignature() {
    const compose = state.chatCompose;
    return shortHash([
      compose ? `${compose.mode}:${compose.messageId}:${compose.preview || ''}` : '',
      state.chatAttachments.map((item) => `${item.localId}:${item.status}`).join(','),
    ].join('\u0001'));
  }

  function chatAttachmentsHtml(message) {
    const images = (message.attachments || []).filter((item) => (
      !item.mimeType || /^image\//i.test(item.mimeType)
    ));
    if (!images.length) return '';
    const single = images.length === 1;
    const tiles = images.map((item) => {
      // Reserve the slot before the photo loads so the thread never jumps.
      const ratio = single && item.width && item.height
        ? ` style="aspect-ratio:${item.width} / ${item.height}"`
        : '';
      return `<button type="button" class="bubble-photo" data-photo="${esc(item.url)}"${ratio}>
        <img src="${esc(item.url)}" alt="${esc(item.fileName || 'Фото')}" loading="lazy" decoding="async" onerror="this.closest('.bubble-photo')?.remove()" />
      </button>`;
    }).join('');
    return `<div class="bubble-photos${images.length > 1 ? ' is-grid' : ''}">${tiles}</div>`;
  }

  function openChatPhoto(url) {
    $('#portal').innerHTML = `<div class="photo-viewer-backdrop" id="modal-close">
      <button type="button" class="photo-viewer-close" id="modal-x" aria-label="Закрыть">${ic('x', 22)}</button>
      <img class="photo-viewer-image" src="${esc(url)}" alt="" onclick="event.stopPropagation()" />
    </div>`;
    bindModalClose();
  }

  function chatMessagePreview(message) {
    const body = String(message?.body || message?.text || '').trim();
    if (body) return body;
    return (message?.attachments || []).length ? 'Фото' : '';
  }

  function persistChatReads() {
    try { localStorage.setItem('loza-chat-reads', JSON.stringify(state.chatReads)); } catch { /* ignore */ }
  }

  let chatReadSyncTimer = 0;
  let chatReadSyncPending = null;

  /** Advance the room's read mark to this message; returns true when it moved. */
  function markChatMessageRead(roomId, message) {
    if (!roomId || !message || message.pending || message.failed) return false;
    const at = new Date(message.createdAt || 0).getTime();
    if (!at) return false;
    const current = state.chatReads[roomId];
    if (current && current.at >= at) return false;
    state.chatReads[roomId] = { id: message.id, at };
    persistChatReads();
    // Debounce the server sync so scroll doesn't spam the API.
    chatReadSyncPending = { roomId, messageId: message.id };
    if (!chatReadSyncTimer) {
      chatReadSyncTimer = window.setTimeout(() => {
        chatReadSyncTimer = 0;
        const job = chatReadSyncPending;
        chatReadSyncPending = null;
        if (!job) return;
        API.markChatRead(job.roomId, job.messageId).catch(() => {});
      }, 450);
    }
    const room = state.chatRooms.find((item) => item.id === roomId);
    if (room && historyCoversReadMark(room, state.chatReads[roomId])) {
      room.serverUnreadCount = loadedUnreadCount(room, state.chatReads[roomId]);
    }
    return true;
  }

  function loadedUnreadCount(room, mark) {
    return (room.messages || []).filter((message) => (
      !message.pending
      && !message.failed
      && !isMyChatMessage(message)
      && new Date(message.createdAt || 0).getTime() > mark.at
    )).length;
  }

  function historyCoversReadMark(room, mark) {
    const oldest = (room.messages || []).find((message) => !message.pending && !message.failed);
    if (!oldest) return false;
    return new Date(oldest.createdAt || 0).getTime() <= mark.at;
  }

  function roomUnreadCount(room) {
    if (!room || room.locked) return 0;
    const server = room.serverUnreadCount || 0;
    const mark = state.chatReads[room.id];
    if (!mark) return server;
    const local = loadedUnreadCount(room, mark);
    // The open page is only the latest 40. Older unread still live in the server count.
    if (!historyCoversReadMark(room, mark)) return Math.max(local, server);
    return local;
  }

  function totalChatUnreadCount() {
    return state.chatRooms.reduce((sum, room) => sum + roomUnreadCount(room), 0);
  }

  const SHELF_SEEN_KEY = { feed: 'loza-seen-feed', media: 'loza-seen-media' };

  function readShelfSeen(kind) {
    try {
      const raw = localStorage.getItem(SHELF_SEEN_KEY[kind]);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return null;
    }
  }

  function writeShelfSeen(kind, ids) {
    try {
      localStorage.setItem(SHELF_SEEN_KEY[kind], JSON.stringify([...ids].slice(-2000)));
    } catch {
      /* the badge is local; a full store must not break the screen */
    }
  }

  function shelfIds(kind) {
    if (kind === 'feed') {
      if (!state.feedLoaded || state.feedError) return [];
      return state.feedPosts.map((post) => post.id).filter(Boolean);
    }
    if (!state.libraryFromApi) return [];
    return state.libraryItems
      .filter((item) => item.id && item.kind !== 'movie')
      .map((item) => item.id);
  }

  function noteShelf(kind) {
    const ids = shelfIds(kind);
    if (!ids.length) return;
    const seen = readShelfSeen(kind);
    if (!seen) {
      // First open on this phone. The old catalog is already known.
      // A feed post from the last two days still counts, so today's post shows.
      const seed = kind === 'feed'
        ? state.feedPosts
          .filter((post) => post.id && new Date(post.createdAt || 0).getTime() <= Date.now() - 48 * 60 * 60 * 1000)
          .map((post) => post.id)
        : ids;
      writeShelfSeen(kind, seed);
    }
    else if (state.tab === kind) {
      ids.forEach((id) => seen.add(id));
      writeShelfSeen(kind, seen);
    }
    syncUnreadBadges();
  }

  function shelfFreshCount(kind) {
    const ids = shelfIds(kind);
    const seen = readShelfSeen(kind);
    if (!ids.length || !seen || state.tab === kind) return 0;
    return ids.filter((id) => !seen.has(id)).length;
  }

  function navCountBadgeHtml(count, noun) {
    if (!count) return '';
    const shown = count > 99 ? '99+' : String(count);
    return `<span class="nav-unread-badge" aria-label="${count} ${noun}">${shown}</span>`;
  }

  function navTabBadgeHtml(tab) {
    if (tab === 'chat') return navCountBadgeHtml(totalChatUnreadCount(), 'непрочитанных');
    if (tab === 'feed') return navCountBadgeHtml(shelfFreshCount('feed'), 'новых постов');
    if (tab === 'media') return navCountBadgeHtml(shelfFreshCount('media'), 'новых материалов');
    return '';
  }

  function placeNavBadge(tab, count, noun) {
    const label = count > 99 ? '99+' : String(count);
    $$(`[data-tab="${tab}"]`).forEach((button) => {
      const badge = button.querySelector('.nav-unread-badge');
      if (!count) badge?.remove();
      else if (badge) {
        if (badge.textContent !== label) badge.textContent = label;
        badge.setAttribute('aria-label', `${count} ${noun}`);
      } else {
        button.insertAdjacentHTML('beforeend', navCountBadgeHtml(count, noun));
      }
    });
  }

  function syncUnreadBadges() {
    const chat = totalChatUnreadCount();
    const feed = shelfFreshCount('feed');
    const media = shelfFreshCount('media');
    placeNavBadge('chat', chat, 'непрочитанных');
    placeNavBadge('feed', feed, 'новых постов');
    placeNavBadge('media', media, 'новых материалов');
    const count = chat + feed + media;

    if ('setAppBadge' in navigator) {
      const update = count
        ? navigator.setAppBadge(count)
        : navigator.clearAppBadge();
      Promise.resolve(update).catch(() => {});
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((registration) => registration.active?.postMessage({
          type: 'loza:set-badge',
          count,
        }))
        .catch(() => {});
    }
  }

  function unreadBadgeHtml(count) {
    if (!count) return '';
    return `<span class="chat-unread-badge">${count > 99 ? '99+' : count}</span>`;
  }

  /** First unread incoming message — the "Новые сообщения" line goes above it. */
  function computeUnreadAnchor(room) {
    if (!room || room.locked) return null;
    const mark = state.chatReads[room.id];
    if (!mark) return null;
    const first = (room.messages || []).find((message) => (
      !message.pending
      && !isMyChatMessage(message)
      && new Date(message.createdAt || 0).getTime() > mark.at
    ));
    return first ? { roomId: room.id, beforeId: first.id } : null;
  }

  let chatReadRaf = 0;

  /** Mark the bottom-most visible message as read; refresh badges when it moves. */
  function updateChatReadFromScroll(scroller) {
    if (!scroller || document.hidden) return;
    // While the opening position is still settling, what is on screen is not
    // what the person has read yet.
    if (chatSettling) return;
    const room = state.chatRooms.find((item) => item.id === state.selectedRoomId);
    if (!room) return;
    const scRect = scroller.getBoundingClientRect();
    if (!scRect.height) return; // thread is hidden (rooms view on mobile)
    let seenId = null;
    $$('.chat-bubble[data-message-id]', scroller).forEach((node) => {
      if (node.dataset.pending) return;
      if (node.getBoundingClientRect().top < scRect.bottom - 6) seenId = node.dataset.messageId;
    });
    if (!seenId) return;
    const message = (room.messages || []).find((item) => item.id === seenId);
    if (message && markChatMessageRead(room.id, message)) {
      patchChatRoomPreviews();
      updateChatJumps(scroller);
    }
  }

  function queueChatReadCheck() {
    if (chatReadRaf) return;
    chatReadRaf = window.requestAnimationFrame(() => {
      chatReadRaf = 0;
      updateChatReadFromScroll($('.telegram-messages'));
    });
  }

  /** Entering a room: remember where the "new" line goes and ask for a resume scroll. */
  function prepareChatThreadEntry(roomId) {
    const room = state.chatRooms.find((item) => item.id === roomId);
    state.chatUnreadAnchor = computeUnreadAnchor(room);
    state.chatScrollPending = true;
    chatEntryTouched = false;
  }

  let chatFloatDateTimer = 0;

  function updateFloatingChatDate(scroller) {
    const chip = $('#chat-float-date');
    if (!chip) return;
    if (!scroller || !chatEntryTouched || state.chatSearchOpen || state.chatTag) {
      chip.classList.remove('is-on');
      return;
    }
    const edge = scroller.getBoundingClientRect().top + 36;
    let current = null;
    scroller.querySelectorAll('.chat-bubble[data-message-id]').forEach((bubble) => {
      if (!current && bubble.getBoundingClientRect().bottom > edge) current = bubble;
    });
    if (!current) {
      chip.classList.remove('is-on');
      return;
    }
    let label = '';
    let node = current.previousElementSibling;
    while (node) {
      if (node.classList.contains('telegram-date-pill') && !node.classList.contains('chat-unread-pill')) {
        label = node.textContent.trim();
        break;
      }
      node = node.previousElementSibling;
    }
    if (!label) {
      chip.classList.remove('is-on');
      return;
    }
    chip.textContent = label;
    chip.classList.add('is-on');
    window.clearTimeout(chatFloatDateTimer);
    chatFloatDateTimer = window.setTimeout(() => chip.classList.remove('is-on'), 900);
  }

  let chatPositionedRoomId = ''; // room whose thread already got its opening position
  let chatSettling = false;      // opening position is still being held (iOS resizes the screen)
  let chatSettleResume = false;
  let chatSettleTimers = [];
  let chatEntryTouched = false;  // the person started scrolling on their own
  let chatBackfillRoom = '';

  function cancelChatSettle() {
    chatSettleTimers.forEach((timer) => window.clearTimeout(timer));
    chatSettleTimers = [];
    chatSettling = false;
  }

  function endChatSettle() {
    const wasSettling = chatSettling;
    cancelChatSettle();
    if (!wasSettling) return;
    chatJumpMessageId = '';
    const list = $('.telegram-messages');
    updateChatReadFromScroll(list);
    updateChatJumps(list);
  }

  function onChatEntryTouch() {
    chatEntryTouched = true;
    endChatSettle();
  }

  function watchChatEntryTouch(scroller) {
    ['touchstart', 'wheel', 'mousedown', 'keydown'].forEach((type) => {
      scroller.addEventListener(type, onChatEntryTouch, { passive: true, once: true });
    });
  }

  let chatJumpMessageId = '';
  let openChatLinkJump = async () => {};

  function placeChatScroll(scroller, resume) {
    if (chatJumpMessageId) {
      const target = scroller.querySelector(`[data-message-id="${chatJumpMessageId}"]`);
      if (target) {
        const scRect = scroller.getBoundingClientRect();
        const elRect = target.getBoundingClientRect();
        scroller.scrollTop += elRect.top - scRect.top - 72;
        target.classList.add('is-flash');
        window.setTimeout(() => target.classList.remove('is-flash'), 1200);
        updateChatJumps(scroller);
        return;
      }
    }
    const anchorEl = resume ? scroller.querySelector('[data-key="unread-divider"]') : null;
    if (anchorEl) {
      const scRect = scroller.getBoundingClientRect();
      const elRect = anchorEl.getBoundingClientRect();
      scroller.scrollTop += elRect.top - scRect.top - 72;
    } else {
      scroller.scrollTop = scroller.scrollHeight;
    }
    updateChatJumps(scroller);
  }

  /**
   * If the person stopped reading further back than the page we loaded,
   * fetch older pages until the first unread message is there.
   */
  async function backfillUnreadHistory(roomId) {
    const room = state.chatRooms.find((item) => item.id === roomId);
    const mark = state.chatReads[roomId];
    if (!room || room.locked || !mark || !room.hasMore || chatBackfillRoom === roomId) return false;
    const firstLoaded = () => (room.messages || []).find((item) => !item.pending && !item.failed);
    const covers = () => {
      const first = firstLoaded();
      return !first || new Date(first.createdAt || 0).getTime() <= mark.at;
    };
    if (covers()) return false;
    chatBackfillRoom = roomId;
    let loaded = false;
    try {
      for (let step = 0; step < 6 && room.hasMore && !covers(); step += 1) {
        const oldest = firstLoaded();
        if (!oldest) break;
        const data = await API.chatRoomMessages(roomId, oldest.id, 80);
        const existing = new Set((room.messages || []).map((item) => item.id));
        const fresh = (data.messages || []).map(normalizeChatMessage).filter((item) => !existing.has(item.id));
        room.hasMore = Boolean(data.hasMore);
        if (!fresh.length) break;
        room.messages = [...fresh, ...room.messages];
        loaded = true;
      }
    } catch {
      /* the thread simply stays on what is already loaded */
    } finally {
      chatBackfillRoom = '';
    }
    return loaded;
  }

  function startUnreadBackfill(roomId) {
    backfillUnreadHistory(roomId).then((loaded) => {
      if (!loaded || state.tab !== 'chat' || state.selectedRoomId !== roomId) return;
      const room = state.chatRooms.find((item) => item.id === roomId);
      const scroller = $('.telegram-messages');
      if (!room || !scroller) return;
      state.chatUnreadAnchor = computeUnreadAnchor(room);
      const prevHeight = scroller.scrollHeight;
      const prevTop = scroller.scrollTop;
      renderChatLive();
      const list = $('.telegram-messages');
      if (!list) return;
      if (chatEntryTouched) {
        // They already started scrolling: keep what they see where it is.
        list.scrollTop = prevTop + (list.scrollHeight - prevHeight);
        updateChatReadFromScroll(list);
      } else {
        placeChatScroll(list, Boolean(state.chatUnreadAnchor));
        if (!chatSettling) updateChatReadFromScroll(list);
      }
    });
  }

  /**
   * Scroll a freshly rendered thread: resume position or bottom for first visits.
   * On phones the screen keeps changing size for a moment after opening (address
   * bar, immersive mode, images), so the opening position is re-applied a few
   * times until the person touches the list.
   */
  function positionChatThread(scroller) {
    if (!scroller) return;
    // Thread is hidden (rooms list on a phone): wait until it is really opened.
    if (!scroller.clientHeight && state.chatView !== 'thread') return;

    const entering = state.chatScrollPending || chatPositionedRoomId !== state.selectedRoomId;
    const resume = state.chatScrollPending
      && state.chatUnreadAnchor?.roomId === state.selectedRoomId;
    state.chatScrollPending = false;

    if (!entering) {
      if (chatSettling) {
        watchChatEntryTouch(scroller);
        placeChatScroll(scroller, chatSettleResume);
        return;
      }
      placeChatScroll(scroller, false);
      updateChatReadFromScroll(scroller);
      return;
    }

    chatPositionedRoomId = state.selectedRoomId;
    chatEntryTouched = false;
    cancelChatSettle();
    chatSettling = true;
    chatSettleResume = resume;
    watchChatEntryTouch(scroller);
    placeChatScroll(scroller, resume);
    const delays = [60, 250, 700];
    delays.forEach((delay, index) => {
      chatSettleTimers.push(window.setTimeout(() => {
        const list = $('.telegram-messages');
        if (!chatSettling || !list || state.selectedRoomId !== chatPositionedRoomId) {
          cancelChatSettle();
          return;
        }
        placeChatScroll(list, chatSettleResume);
        if (index === delays.length - 1) endChatSettle();
      }, delay));
    });
    if (resume) startUnreadBackfill(state.selectedRoomId);
  }

  function messageRepliesToMe(message, room) {
    if (!message?.replyTo || message.pending || isMyChatMessage(message)) return false;
    const me = currentChatUserId();
    if (me && message.replyTo.authorId === me) return true;
    const quoted = (room?.messages || []).find((item) => item.id === message.replyTo.id);
    return Boolean(quoted && isMyChatMessage(quoted));
  }

  const seenReplies = new Set();

  function nextReplyToMe(scroller) {
    const room = state.chatRooms.find((item) => item.id === state.selectedRoomId);
    if (!room || !scroller) return '';
    const markAt = state.chatReads[room.id]?.at || 0;
    const scRect = scroller.getBoundingClientRect();
    let below = '';
    let above = '';
    (room.messages || []).forEach((message) => {
      if (!messageRepliesToMe(message, room)) return;
      const at = new Date(message.createdAt || 0).getTime();
      // Already read: the button is only for a reply the person has not reached.
      if (markAt && at && at <= markAt) return;
      const seenKey = `${room.id}:${message.id}`;
      const node = scroller.querySelector(`[data-message-id="${message.id}"]`);
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const visible = rect.bottom > scRect.top + 28 && rect.top < scRect.bottom - 28;
      if (visible) {
        seenReplies.add(seenKey);
        return;
      }
      if (seenReplies.has(seenKey)) return;
      if (rect.top >= scRect.bottom - 8) below = below || message.id;
      else above = message.id;
    });
    return below || above;
  }

  function placeChatJump() {
    const jump = $('#chat-jump');
    const thread = jump?.closest('.telegram-thread');
    if (!jump || !thread) return;
    const threadBottom = thread.getBoundingClientRect().bottom;
    const tops = ['#chat-compose-slot', '#chat-form', '.chat-readonly-note', '.telegram-composer']
      .map((selector) => $(selector, thread))
      .filter((el) => el && el.getBoundingClientRect().height > 8)
      .map((el) => el.getBoundingClientRect().top);
    const stackTop = tops.length ? Math.min(...tops) : threadBottom;
    jump.style.bottom = `${Math.max(16, Math.round(threadBottom - stackTop + 14))}px`;
  }

  function updateChatJumps(scroller = $('.telegram-messages')) {
    const mention = $('#chat-jump-mention');
    const bottom = $('#chat-jump-bottom');
    if (!mention || !bottom || !scroller) return;
    placeChatJump();
    const gap = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    const target = nextReplyToMe(scroller);
    mention.hidden = !target;
    mention.dataset.target = target || '';
    bottom.hidden = gap < 80;
  }

  function scrollChatToMessage(messageId) {
    const scroller = $('.telegram-messages');
    const target = scroller?.querySelector(`[data-message-id="${messageId}"]`);
    if (!scroller || !target) return;
    const scRect = scroller.getBoundingClientRect();
    const elRect = target.getBoundingClientRect();
    scroller.scrollTop += elRect.top - scRect.top - 72;
    target.classList.add('is-flash');
    window.setTimeout(() => target.classList.remove('is-flash'), 1200);
    updateChatJumps(scroller);
  }

  function setChatReply(message) {
    state.chatCompose = {
      mode: 'reply',
      messageId: message.id,
      preview: chatMessagePreview(message).slice(0, 120),
      authorName: message.authorName || message.author?.name || 'Участник',
    };
    renderChatLive();
    window.setTimeout(() => $('#chat-draft')?.focus(), 30);
  }

  function setChatEdit(message) {
    state.chatCompose = {
      mode: 'edit',
      messageId: message.id,
      preview: String(message.body || '').slice(0, 120),
      authorName: 'Редактирование',
      body: message.body || '',
      mentions: (message.mentions || []).map((item) => ({ userId: item.userId, name: item.name })),
    };
    renderChatLive();
    window.setTimeout(() => {
      const input = $('#chat-draft');
      if (!input) return;
      input.value = message.body || '';
      input.focus();
    }, 30);
  }

  /** Compact ASCII digest: attribute values normalise newlines, raw text cannot. */
  function shortHash(input) {
    let h1 = 0x811c9dc5;
    let h2 = 0x1000193;
    const text = String(input);
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      h1 = ((h1 ^ code) * 0x01000193) >>> 0;
      h2 = ((h2 + code) * 0x85ebca6b) >>> 0;
    }
    return `${h1.toString(36)}${h2.toString(36)}`;
  }

  /** Everything that changes a bubble's markup — used to skip untouched DOM. */
  function chatBubbleSignature(message, mine) {
    return shortHash([
      message.body || message.text || '',
      message.editedAt || '',
      mine ? 'm' : 'i',
      message.authorName || message.author?.name || '',
      message.author?.publicStatus || '',
      message.author?.avatarUrl || '',
      (message.attachments || []).map((item) => `${item.url}:${item.width || 0}x${item.height || 0}`).join(','),
      (message.reactions || []).map((item) => `${item.emoji}${item.count}${item.mine ? '*' : ''}:${(item.people || []).map((person) => person.avatarUrl || person.name).join('.')}`).join(','),
      message.replyTo
        ? `${message.replyTo.id}${message.replyTo.deleted ? 'd' : ''}${message.replyTo.body || ''}`
        : '',
      message.createdAt || '',
      message.pending ? 'p' : '',
      message.failed ? 'f' : '',
      message.seenByOthers ? 's' : '',
      message.isPinned ? 'pin' : '',
      (mentionHighlightsFor(message)).map((item) => `${item.userId || ''}:${item.name}`).join(','),
      message.linkTo ? `${message.linkTo.id}:${message.linkTo.deleted ? 'd' : message.linkTo.body || ''}` : '',
      state.chatSearchOpen ? state.chatSearchQuery.trim().toLocaleLowerCase('ru') : '',
    ].join('\u0001'));
  }

  /** Keyed timeline entries so the thread can be patched instead of rebuilt. */
  function chatTimelineItems(room) {
    const searching = state.chatSearchOpen && state.chatSearchQuery.trim().length >= 1;
    if (searching && state.chatDateJump) {
      const jump = state.chatDateJump;
      return [{
        key: 'date-jump',
        sig: jump.iso,
        html: `<button type="button" class="chat-date-jump" data-key="date-jump" data-sig="${esc(jump.iso)}" data-chat-date="${esc(jump.iso)}">Открыть ${esc(jump.label)}</button>`,
      }];
    }
    const filtering = !searching && Boolean(state.chatTag);
    const messages = searching
      ? (state.chatSearchHits || [])
      : (filtering ? (state.chatTagHits || []) : (room?.messages || []));
    if ((filtering && state.chatTagLoading && !messages.length) || (searching && state.chatSearchLoading && !messages.length)) {
      return [{
        key: 'tag-loading',
        sig: searching ? `search-loading-${state.chatSearchQuery}` : 'loading',
        html: `<div class="empty-chat" data-key="tag-loading" data-sig="${searching ? 'search-loading' : 'loading'}"><p>${searching ? 'Ищем…' : 'Собираем сообщения…'}</p></div>`,
      }];
    }
    if (!messages.length) {
      const text = searching
        ? 'В этом чате такого нет.'
        : filtering
          ? `С тегом #${state.chatTag} в этом чате пока ничего нет.`
          : 'Напишите первое сообщение.';
      const sig = searching ? `empty-search-${state.chatSearchQuery}` : (filtering ? `empty-${state.chatTag}` : 'empty');
      return [{
        key: 'empty',
        sig,
        html: `<div class="empty-chat" data-key="empty" data-sig="${esc(sig)}"><p>${esc(text)}</p></div>`,
      }];
    }

    const items = [];
    if (!filtering && !searching && room?.hasMore) {
      items.push({
        key: 'history-top',
        sig: state.chatHistoryLoading ? 'load' : 'hint',
        html: state.chatHistoryLoading
          ? '<div class="chat-history-hint is-loading" data-key="history-top" data-sig="load"><span class="chat-history-spinner" aria-hidden="true"></span>Загружаем историю…</div>'
          : '<div class="chat-history-hint" data-key="history-top" data-sig="hint">Прокрутите вверх за историей</div>',
      });
    }
    let lastDateKey = '';
    const anchor = !filtering && !searching && state.chatUnreadAnchor?.roomId === room?.id ? state.chatUnreadAnchor : null;
    messages.forEach((message, messageIndex) => {
      if (anchor && anchor.beforeId === message.id) {
        items.push({
          key: 'unread-divider',
          sig: 'unread',
          html: '<div class="telegram-date-pill chat-unread-pill" data-key="unread-divider" data-sig="unread">Новые сообщения</div>',
        });
      }
      const stamp = message.createdAt || Date.now();
      const dateKey = new Date(stamp).toDateString();
      if (dateKey !== lastDateKey) {
        const key = `date-${dateKey}`;
        items.push({
          key,
          sig: dateKey,
          html: `<div class="telegram-date-pill" data-key="${esc(key)}" data-sig="${esc(dateKey)}">${esc(chatDateLabel(stamp))}</div>`,
        });
        lastDateKey = dateKey;
      }
      const mine = isMyChatMessage(message);
      // Как в Telegram: аватарка только у последнего сообщения подряд от одного автора.
      const next = messages[messageIndex + 1];
      const nextSameRun = Boolean(
        next
        && !isMyChatMessage(next)
        && chatAuthorKey(next) === chatAuthorKey(message)
        && new Date(next.createdAt || Date.now()).toDateString() === dateKey,
      );
      const showAvatar = !mine && !nextSameRun;
      const sig = `${chatBubbleSignature(message, mine)}${showAvatar ? 'a' : 'n'}`;
      items.push({
        key: `msg-${message.id}`,
        sig,
        html: renderChatBubble(message, mine, sig, showAvatar),
      });
    });
    return items;
  }

  function chatAuthorKey(message) {
    return String(message.author?.id || message.authorId || message.authorName || '');
  }

  /** Круглая аватарка автора: фото (своё или из Яндекса), под ним буква на цветном фоне. */
  function chatAvatarHtml(message, visible) {
    if (!visible) return '<span class="bubble-avatar is-spacer" aria-hidden="true"></span>';
    const name = String(message.authorName || message.author?.name || 'Участник').trim();
    const letter = esc((name[0] || '?').toUpperCase());
    const seed = chatAuthorKey(message) || name;
    let hue = 0;
    for (let i = 0; i < seed.length; i += 1) hue = (hue * 31 + seed.charCodeAt(i)) % 360;
    const url = String(message.author?.avatarUrl || '').trim();
    const photo = /^https?:\/\//i.test(url)
      ? `<img src="${esc(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()" />`
      : '';
    return `<button type="button" class="bubble-avatar" data-chat-profile="${esc(message.id)}" style="--av-hue:${hue}" aria-label="${esc(name)}"><span>${letter}</span>${photo}</button>`;
  }

  function reactionFaceHtml(person) {
    const name = String(person?.name || 'Участник').trim();
    const letter = esc((name[0] || '?').toUpperCase());
    let hue = 0;
    for (let i = 0; i < name.length; i += 1) hue = (hue * 31 + name.charCodeAt(i)) % 360;
    const url = String(person?.avatarUrl || '').trim();
    const photo = /^https?:\/\//i.test(url)
      ? `<img src="${esc(url)}" alt="" onerror="this.remove()" />`
      : '';
    return `<span class="chat-reaction-face" style="--av-hue:${hue}"><span>${letter}</span>${photo}</span>`;
  }

  function chatReactionChipHtml(message, item) {
    const own = isMyChatMessage(message);
    const faces = item.count <= 3 ? (item.people || []).slice(0, 3) : [];
    const faceHtml = faces.map((person) => reactionFaceHtml(person)).join('');
    const detail = faces.length
      ? `<span class="chat-reaction-faces">${faceHtml}</span>`
      : (item.count > 3 ? `<span class="chat-reaction-count">${item.count}</span>` : '');
    if (!own) {
      return `<button type="button" class="chat-reaction-chip${item.mine ? ' is-mine' : ''}" data-react="${esc(message.id)}" data-emoji="${esc(item.emoji)}">
        <span class="chat-reaction-emoji">${esc(item.emoji)}</span>${detail}
      </button>`;
    }
    const who = detail
      ? `<button type="button" class="chat-reaction-who" data-reaction-list="${esc(message.id)}" data-emoji="${esc(item.emoji)}" aria-label="Кто поставил">${detail}</button>`
      : '';
    return `<span class="chat-reaction-chip${item.mine ? ' is-mine' : ''}">
      <button type="button" class="chat-reaction-emoji" data-react="${esc(message.id)}" data-emoji="${esc(item.emoji)}" aria-label="${esc(item.emoji)}">${esc(item.emoji)}</button>
      ${who}
    </span>`;
  }

  function chatLinkCardHtml(message) {
    const link = message.linkTo;
    if (!link?.id) return '';
    const preview = link.deleted ? 'Сообщение удалено' : (link.body || 'Сообщение');
    const room = link.roomTitle || 'Чат';
    const who = link.authorName || 'Участник';
    return `<button type="button" class="chat-deeplink${link.deleted ? ' is-deleted' : ''}" data-chat-link="${esc(link.id)}" data-chat-link-room="${esc(link.roomId || '')}">
      <span>${esc(room)}</span>
      <strong>${esc(who)}</strong>
      <em>${esc(preview)}</em>
    </button>`;
  }

  function renderChatBubble(message, mine, sig, showAvatar = true) {
    const signature = sig ?? chatBubbleSignature(message, mine);
    const avatarHtml = mine ? '' : chatAvatarHtml(message, showAvatar);
    const authorStatus = String(message.author?.publicStatus || '').trim();
    const author = !mine
      ? `<div class="bubble-author-row"><button type="button" class="bubble-author" data-chat-profile="${esc(message.id)}">${esc(message.authorName || message.author?.name || 'Участник клуба')}</button>${authorStatus ? `<span class="bubble-status">${esc(authorStatus)}</span>` : ''}</div>`
      : '';
    const reply = message.replyTo
      ? `<button type="button" class="bubble-reply" data-scroll-to="${esc(message.replyTo.id)}">
          <strong>${esc(message.replyTo.deleted ? 'Сообщение удалено' : (message.replyTo.authorName || 'Участник'))}</strong>
          <span>${esc(message.replyTo.deleted ? '' : (message.replyTo.body || '').slice(0, 140))}</span>
        </button>`
      : '';
    const linkCard = chatLinkCardHtml(message);
    const reactions = (message.reactions || []).map((item) => chatReactionChipHtml(message, item)).join('');
    const edited = message.editedAt ? '<span class="bubble-edited">изм.</span>' : '';
    // One check = saved on the server; two = at least one other member has read it.
    const check = mine && !message.pending && !message.failed
      ? ic(message.seenByOthers ? 'checkCheck' : 'check', 15)
      : '';
    const sending = message.pending ? '<span class="bubble-sending" aria-label="Отправляется"></span>' : '';
    const failed = message.failed
      ? `<button type="button" class="bubble-retry" data-retry="${esc(message.id)}" aria-label="Повторить отправку">!</button>`
      : '';
    const body = message.body || message.text || '';
    const meetings = detectMeetingLinks(body);
    const meetingCards = meetings.map((meeting, i) => meetingCardHtml(meeting, i)).join('');
    const formattedBody = formatChatBody(body, meetings, mentionHighlightsFor(message)).trim();
    const bodyHtml = formattedBody ? `<p>${formattedBody}</p>` : '';
    const meetingOnly = meetings.length > 0 && !formattedBody;

    const intro = isIntroMessage(body);
    const freshIntro = intro && !state.seenIntroIds.has(message.id);
    if (intro) state.seenIntroIds.add(message.id);
    const introBadge = intro
      ? '<span class="intro-badge" aria-hidden="true">✨ Знакомство</span>'
      : '';
    const introClass = intro ? ` is-intro${freshIntro ? ' is-intro-new' : ''}` : '';
    const meetingClass = meetingOnly ? ' is-meeting-only' : '';

    const photos = chatAttachmentsHtml(message);
    const photoClass = photos ? ' has-photos' : '';

    // Photos and link cards bring their own frame, so the coloured bubble around
    // them is just visual noise. A quote or the intro badge still needs one.
    const photoOnly = Boolean(photos) && !formattedBody && !meetings.length;
    const mediaOnly = (photoOnly || meetingOnly) && !reply && !intro && !linkCard;
    const mediaClass = `${mediaOnly ? ' is-media-only' : ''}${photoOnly && mediaOnly ? ' is-photo-only' : ''}`;

    return `<article class="chat-bubble ${mine ? 'mine' : 'incoming has-avatar'}${introClass}${meetingClass}${photoClass}${mediaClass}${message.pending ? ' is-pending' : ''}${message.failed ? ' is-failed' : ''}" data-message-id="${esc(message.id)}" data-key="msg-${esc(message.id)}" data-sig="${esc(signature)}"${message.pending ? ' data-pending="1"' : ''}${message.failed ? ' data-failed="1"' : ''}>
      ${avatarHtml}
      <div class="bubble-body">
        ${author}${reply}${linkCard}${introBadge}
        ${photos}
        ${bodyHtml}
        ${meetingCards}
        <div class="bubble-meta">${edited}<time>${formatBubbleTime(message.createdAt)}</time>${sending}${failed}${check}</div>
      </div>
      ${reactions ? `<div class="chat-reaction-row">${reactions}</div>` : ''}
    </article>`;
  }

  function renderChatComposeBar() {
    const compose = state.chatCompose;
    if (!compose) return '';
    const title = compose.mode === 'edit' ? 'Редактирование' : `Ответ · ${compose.authorName}`;
    return `<div class="telegram-compose-bar" id="chat-compose-bar">
      <div class="telegram-compose-bar-copy">
        <strong>${esc(title)}</strong>
        <span>${esc(compose.preview || '')}</span>
      </div>
      <button type="button" id="chat-compose-cancel" aria-label="Отменить">${ic('x', 18)}</button>
    </div>`;
  }

  function chatHeaderSubtitle(room) {
    const typing = state.chatTyping;
    if (typing && typing.roomId === room?.id && typing.until > Date.now()) {
      return `${typing.authorName} печатает…`;
    }
    if (state.chatStreamStatus === 'offline') return 'Нет связи · обновляем…';
    if (state.chatStreamStatus === 'connecting') return 'Подключение…';
    return room?.description || 'Живое общение участников';
  }

  function chatPinnedBarHtml(room) {
    const pinned = (room?.pinned || []).filter((item) => item.isPinned !== false);
    if (!pinned.length) return '';
    const top = pinned[0];
    return `<button type="button" class="chat-pinned-bar" data-scroll-to="${esc(top.id)}">
      <span class="chat-pinned-label">Закреплено</span>
      <span class="chat-pinned-text">${esc(chatMessagePreview(top) || 'Сообщение')}</span>
    </button>`;
  }

  function renderChat() {
    const selectedRoom = state.chatRooms.find((r) => r.id === state.selectedRoomId)
      || (hasClubAccess() ? state.chatRooms.find((room) => !room.locked) : null);
    const preset = D.CHAT_BG_PRESETS.find((p) => p.id === state.chatBg) || D.CHAT_BG_PRESETS[0];

    if (selectedRoom && !selectedRoom.locked) ensureMentionNames(selectedRoom.id);
    if (selectedRoom && !selectedRoom.locked && !state.chatScrollPending
      && chatPositionedRoomId !== selectedRoom.id) {
      state.selectedRoomId = selectedRoom.id;
      prepareChatThreadEntry(selectedRoom.id);
    }

    const roomButtons = state.chatRooms.map((room, i) => {
      const last = room.messages?.[room.messages.length - 1];
      const preview = room.locked
        ? 'Доступно в тарифе «Клуб»'
        : (last ? chatMessagePreview(last) : (room.description || 'Пока нет сообщений'));
      const time = !room.locked && last ? `<time>${formatBubbleTime(last.createdAt)}</time>` : '';
      const lock = room.locked ? '<span class="access-badge locked">Клуб</span>' : '';
      const side = room.locked
        ? lock
        : `<span class="telegram-room-side">${time}${unreadBadgeHtml(roomUnreadCount(room))}</span>`;
      return `<button type="button" class="${room.id === selectedRoom?.id ? 'active' : ''}${room.locked ? ' is-locked' : ''}" data-room="${esc(room.id)}" data-locked="${room.locked ? '1' : '0'}">
        <span class="telegram-room-avatar" style="background-image:url(${bgImage(i)})"></span>
        <span class="telegram-room-copy"><strong>${esc(room.title)}</strong><small>${esc(preview)}</small></span>
        ${side}
      </button>`;
    }).join('');

    const timeline = chatTimelineItems(selectedRoom).map((item) => item.html);

    const roomsListInner = roomButtons
      ? `<div class="telegram-room-group">${roomButtons}</div>`
      : (state.chatRoomsLoaded
        ? '<p class="chat-muted">Комнаты пока не созданы в базе.</p>'
        : `<div class="chat-rooms-skeleton" aria-hidden="true">${Array.from({ length: 4 }, () => '<div class="chat-room-skeleton"><span class="chat-room-skeleton-avatar"></span><span class="chat-room-skeleton-lines"><i></i><i></i></span></div>').join('')}</div>`);

    const placeholder = state.chatCompose?.mode === 'edit' ? 'Изменить сообщение' : 'Сообщение';
    const roomDraft = state.chatCompose?.mode === 'edit'
      ? ''
      : (state.chatDrafts[selectedRoom?.id] || '');
    const allowPost = canPostInRoom(selectedRoom);
    const composerHtml = !hasClubAccess()
      ? '<div class="chat-readonly-note" role="status">Чаты открываются после оплаты тарифа «Клуб».</div>'
      : allowPost
      ? `<div id="chat-compose-slot" data-sig="${esc(chatComposeSlotSignature())}">${renderChatComposeBar()}${renderChatAttachmentTray()}</div>
        <div id="chat-mention-sheet" class="chat-mention-sheet" hidden></div>
        <div class="chat-emoji-panel" id="chat-emoji-panel" hidden>
          ${(D.CHAT_QUICK_EMOJIS || []).map((emoji) => `<button type="button" class="chat-compose-emoji" data-compose-emoji="${esc(emoji)}" aria-label="${esc(emoji)}">${emoji}</button>`).join('')}
        </div>
        <form class="telegram-composer" id="chat-form">
          <input type="file" id="chat-file" accept="image/*" multiple hidden />
          <button class="telegram-composer-attach" type="button" id="chat-attach" aria-label="Прикрепить фото">${ic('paperclip', 21)}</button>
          <textarea id="chat-draft" rows="1" placeholder="${esc(placeholder)}" autocomplete="off" enterkeyhint="enter">${esc(roomDraft)}</textarea>
          <button class="telegram-composer-emoji" type="button" id="chat-emoji" aria-label="Эмодзи" aria-expanded="false">${ic('smile', 22)}</button>
          <button class="telegram-composer-send" type="submit" aria-label="Отправить">${ic('arrowUp', 20)}</button>
        </form>`
      : `<div class="chat-readonly-note" role="status">Здесь публикует команда клуба. Участники отвечают в чате для общения.</div>`;

    return `<div class="telegram-chat-layout ${state.chatView === 'rooms' ? 'rooms-open' : 'thread-open'}">
      <aside class="telegram-room-list">
        <div class="telegram-room-list-head"><img class="telegram-room-list-logo" src="${asset('/assets/webp/new_logo.webp')}" alt="" /><h2>Чаты клуба</h2></div>
        ${roomsListInner}
      </aside>
      <section class="telegram-thread chat-background chat-background-${esc(preset.id)}" style="${chatBgVars(preset)}">
        <header class="telegram-header${state.chatSearchOpen ? ' is-searching' : ''}">
          ${state.chatSearchOpen
            ? `<button class="telegram-header-back" type="button" id="chat-search-close" aria-label="Закрыть поиск">${ic('x', 22)}</button>
               <div class="chat-search-field">
                 <input id="chat-search" class="chat-search-input" type="search" placeholder="Сообщение или дата" autocomplete="off" enterkeyhint="search" value="${esc(state.chatSearchQuery)}" />
                 <button class="chat-search-calendar${state.chatCalendarOpen ? ' is-open' : ''}" type="button" id="chat-search-calendar" aria-label="Календарь" aria-pressed="${state.chatCalendarOpen ? 'true' : 'false'}">${ic('calendar', 18)}</button>
               </div>`
            : `<button class="telegram-header-back" type="button" id="chat-back" aria-label="К списку чатов">${ic('chevronLeft', 22)}</button>
               <div class="telegram-header-pill">
                 <strong>${esc(selectedRoom?.title || 'Чат клуба')}</strong>
                 <span>${esc(chatHeaderSubtitle(selectedRoom))}</span>
               </div>
               <button class="telegram-header-search" type="button" id="chat-search-open" aria-label="Найти в этом чате">${ic('search', 20)}</button>
               <button class="telegram-header-settings" type="button" id="chat-settings" aria-label="Настройки фона чата">${ic('settings', 20)}</button>`}
        </header>
        ${state.chatSearchOpen ? '' : chatTagBarHtml()}
        ${state.chatSearchOpen ? '' : chatPinnedBarHtml(selectedRoom)}
        ${state.chatSearchOpen ? renderChatCalendar() : ''}
        <div class="telegram-messages-host">
        <div class="chat-float-date" id="chat-float-date"></div>
        <div class="telegram-messages">
          <div class="telegram-messages-canvas">
            ${timeline.join('')}
          </div>
        </div>
        </div>
        <div class="chat-jump" id="chat-jump">
          <button type="button" class="chat-jump-btn" id="chat-jump-mention" hidden aria-label="К ответу вам">@</button>
          <button type="button" class="chat-jump-btn" id="chat-jump-bottom" hidden aria-label="К последнему сообщению">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
          </button>
        </div>
        ${composerHtml}
      </section>
    </div>`;
  }

  function upsertChatMessageLocal(message, { trustMine = false } = {}) {
    const room = state.chatRooms.find((item) => item.id === (message.roomId || state.selectedRoomId));
    if (!room) return;
    const index = room.messages.findIndex((item) => item.id === message.id);
    const previous = index >= 0 ? room.messages[index] : null;
    const authorId = message.author?.id || message.authorId;
    const mine = Boolean(
      state.myChatMessageIds.has(message.id)
      || (trustMine && message.mine)
      || (currentChatUserId() && authorId === currentChatUserId()),
    );
    if (mine) rememberMyChatMessage(message.id);

    const prevMineEmojis = new Set(
      (previous?.reactions || []).filter((item) => item.mine).map((item) => item.emoji),
    );
    const reactions = (message.reactions || []).map((item) => ({
      ...item,
      mine: trustMine ? Boolean(item.mine) : prevMineEmojis.has(item.emoji),
    }));

    const normalized = {
      ...message,
      authorId,
      authorName: message.author?.name || message.authorName || 'Участник клуба',
      replyTo: message.replyTo || null,
      reactions,
      attachments: message.attachments || previous?.attachments || [],
      seenByOthers: Boolean(message.seenByOthers || previous?.seenByOthers),
      mentions: message.mentions || previous?.mentions || [],
      isPinned: Boolean(message.isPinned),
      mine,
      pending: false,
      failed: false,
    };
    if (index >= 0) {
      room.messages[index] = { ...previous, ...normalized };
      return;
    }
    // The stream can echo our own message before the POST resolves; drop the
    // matching optimistic bubble so it never shows up twice.
    if (mine) {
      const twin = room.messages.findIndex((item) => (
        item.pending
        && (item.body || '') === (normalized.body || '')
        && (item.attachments || []).length === (normalized.attachments || []).length
      ));
      if (twin >= 0) room.messages.splice(twin, 1);
    }

    // Stream events can arrive out of order, so keep the timeline chronological.
    const stamp = new Date(normalized.createdAt || Date.now()).getTime();
    let at = room.messages.length;
    while (at > 0 && new Date(room.messages[at - 1].createdAt || 0).getTime() > stamp) at -= 1;
    room.messages.splice(at, 0, normalized);
  }

  let chatSelectionLock = 0;
  let chatSelectionObserverBound = false;
  let chatSelectionClearTimer = null;

  function clearNativeSelection() {
    try {
      const selection = window.getSelection?.();
      if (selection && selection.rangeCount) selection.removeAllRanges();
    } catch {
      /* ignore */
    }
  }

  function ensureChatSelectionGuard() {
    if (chatSelectionObserverBound) return;
    chatSelectionObserverBound = true;
    document.addEventListener('selectionchange', () => {
      if (!chatSelectionLock) return;
      clearNativeSelection();
    });
    document.addEventListener('selectstart', (event) => {
      if (!chatSelectionLock) return;
      event.preventDefault();
    }, true);
    document.addEventListener('contextmenu', (event) => {
      if (!chatSelectionLock) return;
      if (event.target?.closest?.('.chat-bubble, .chat-msg-menu, .telegram-messages')) {
        event.preventDefault();
      }
    }, true);
  }

  function lockChatSelection() {
    ensureChatSelectionGuard();
    chatSelectionLock += 1;
    document.documentElement.classList.add('chat-no-select');
    document.body.classList.add('chat-no-select');
    clearNativeSelection();
    if (chatSelectionClearTimer) window.clearInterval(chatSelectionClearTimer);
    chatSelectionClearTimer = window.setInterval(clearNativeSelection, 50);
  }

  function unlockChatSelection() {
    chatSelectionLock = Math.max(0, chatSelectionLock - 1);
    if (chatSelectionLock > 0) return;
    document.documentElement.classList.remove('chat-no-select');
    document.body.classList.remove('chat-no-select');
    if (chatSelectionClearTimer) {
      window.clearInterval(chatSelectionClearTimer);
      chatSelectionClearTimer = null;
    }
    clearNativeSelection();
  }

  function openChatMessageMenu(message) {
    if (!chatSelectionLock) lockChatSelection();
    clearNativeSelection();
    const mine = isMyChatMessage(message);
    const staff = ['OWNER', 'ADMIN', 'CURATOR'].includes(state.user?.role);
    const emojis = (D.CHAT_QUICK_EMOJIS || []).map((emoji) =>
      `<button type="button" class="chat-emoji-pick" data-emoji="${esc(emoji)}">${esc(emoji)}</button>`,
    ).join('');
    const ownActions = (mine || staff)
      ? `<button type="button" data-chat-action="edit">${ic('pencil', 18)}<span>Изменить</span></button>
         <button type="button" class="is-danger" data-chat-action="delete">${ic('trash', 18)}<span>Удалить</span></button>`
      : `<button type="button" class="is-danger" data-chat-action="report">${ic('flag', 18)}<span>Пожаловаться</span></button>`;
    const pinAction = staff
      ? `<button type="button" data-chat-action="pin">${ic('pin', 18)}<span>${message.isPinned ? 'Открепить' : 'Закрепить'}</span></button>`
      : '';
    const copyAction = staff
      ? `<button type="button" data-chat-action="copy">${ic('copy', 18)}<span>Копировать</span></button>`
      : '';

    $('#portal').innerHTML = `<div class="chat-msg-menu-backdrop" id="modal-close">
      <section class="chat-msg-menu" role="dialog" aria-modal="true" onclick="event.stopPropagation()">
        <div class="chat-msg-menu-emojis">${emojis}</div>
        <div class="chat-msg-menu-actions">
          <button type="button" data-chat-action="reply">${ic('reply', 18)}<span>Ответить</span></button>
          <button type="button" data-chat-action="link">${ic('link', 18)}<span>Ссылка</span></button>
          ${copyAction}
          ${pinAction}
          ${ownActions}
        </div>
        <button type="button" class="chat-msg-menu-cancel" id="modal-x">Отмена</button>
      </section>
    </div>`;
    clearNativeSelection();
    window.setTimeout(clearNativeSelection, 0);
    window.setTimeout(clearNativeSelection, 120);
    bindModalClose();

    const releaseMenuLock = () => {
      while (chatSelectionLock > 0) unlockChatSelection();
    };
    $('#modal-close')?.addEventListener('click', (event) => {
      if (event.target.id === 'modal-close') releaseMenuLock();
    });
    $('#modal-x')?.addEventListener('click', releaseMenuLock);

    $$('.chat-emoji-pick', $('#portal')).forEach((btn) => {
      btn.onclick = async () => {
        releaseMenuLock();
        closePortal();
        try {
          const data = await API.toggleChatReaction(message.id, btn.dataset.emoji);
          if (data.message) upsertChatMessageLocal(data.message, { trustMine: true });
          renderChatLive();
        } catch {
          window.alert('Не удалось поставить реакцию.');
        }
      };
    });

    $$('[data-chat-action]', $('#portal')).forEach((btn) => {
      btn.onclick = async () => {
        const action = btn.dataset.chatAction;
        releaseMenuLock();
        closePortal();
        if (action === 'reply') {
          setChatReply(message);
          return;
        }
        if (action === 'link') {
          const url = `https://lozapsy.help/m/${message.id}`;
          try {
            await navigator.clipboard.writeText(url);
            showAppToast('Ссылка скопирована. Вставьте её в сообщение.', { title: 'Чат' });
          } catch {
            window.prompt('Скопируйте ссылку', url);
          }
          return;
        }
        if (action === 'edit') {
          setChatEdit(message);
          return;
        }
        if (action === 'copy') {
          const text = String(message.body || '').trim();
          if (!text) {
            showAppToast('В сообщении нет текста', { title: 'Чат' });
            return;
          }
          try {
            await navigator.clipboard.writeText(text);
            showAppToast('Скопировано', { title: 'Чат' });
          } catch {
            window.alert('Не удалось скопировать');
          }
          return;
        }
        if (action === 'report') {
          if (!window.confirm('Отправить жалобу на это сообщение модераторам?')) return;
          try {
            await API.reportChatMessage(message.id, 'user_report');
            showAppToast('Жалоба отправлена', { title: 'Чат' });
          } catch (error) {
            window.alert(String(error?.message) === 'CHAT_RATE_LIMITED'
              ? 'Вы уже отправили много жалоб за этот час. Модераторы их получили.'
              : 'Не удалось отправить жалобу.');
          }
          return;
        }
        if (action === 'pin') {
          try {
            const data = await API.pinChatMessage(message.id, !message.isPinned);
            if (data.message) {
              upsertChatMessageLocal(data.message, { trustMine: true });
              const room = state.chatRooms.find((item) => item.id === (data.message.roomId || state.selectedRoomId));
              if (room) {
                if (data.message.isPinned) {
                  room.pinned = [normalizeChatMessage(data.message), ...(room.pinned || []).filter((item) => item.id !== data.message.id)].slice(0, 3);
                } else {
                  room.pinned = (room.pinned || []).filter((item) => item.id !== data.message.id);
                }
              }
              renderChatLive();
            }
          } catch {
            window.alert('Не удалось изменить закрепление.');
          }
          return;
        }
        if (action === 'delete') {
          if (!window.confirm('Удалить сообщение?')) return;
          try {
            await API.deleteChatMessage(message.id);
            const found = findChatMessage(message.id);
            if (found) {
              found.room.messages = found.room.messages.filter((item) => item.id !== message.id);
              found.room.pinned = (found.room.pinned || []).filter((item) => item.id !== message.id);
            }
            if (state.chatCompose?.messageId === message.id) clearChatCompose();
            renderChatLive();
          } catch {
            window.alert('Не удалось удалить сообщение.');
          }
        }
      };
    });
  }

  function chatTagBarHtml() {
    const tags = ['вопрос', 'знакомство'];
    const chips = tags.map((tag) => (
      `<button type="button" class="chat-tag-chip${state.chatTag === tag ? ' is-active' : ''}" data-chat-tag-pick="${esc(tag)}">#${esc(tag)}</button>`
    )).join('');
    const clear = state.chatTag
      ? '<button type="button" class="chat-tag-clear" data-chat-tag-clear>Все сообщения</button>'
      : '';
    return `<div class="chat-tag-bar" aria-label="Теги чата">${chips}${clear}</div>`;
  }

  function clearChatTag() {
    state.chatTag = '';
    state.chatTagHits = [];
    state.chatTagHasMore = false;
    state.chatTagLoading = false;
    renderScreen();
  }

  async function openChatTag(tag) {
    const roomId = state.selectedRoomId;
    const normalized = String(tag || '').replace(/^#+/, '').trim().toLowerCase();
    if (!roomId || !normalized) return;
    state.chatTag = normalized;
    state.chatTagHits = [];
    state.chatTagHasMore = false;
    state.chatTagLoading = true;
    renderScreen();
    try {
      const data = await API.chatTaggedMessages(roomId, '', normalized);
      if (state.chatTag !== normalized || state.selectedRoomId !== roomId) return;
      state.chatTagHits = (data.messages || []).map(normalizeChatMessage);
      state.chatTagHasMore = Boolean(data.hasMore);
    } catch {
      showAppToast('Не удалось собрать сообщения по тегу', { title: 'Чат', tone: 'warn' });
    } finally {
      state.chatTagLoading = false;
      if (state.tab === 'chat' && state.chatTag === normalized) renderScreen();
    }
  }

  function personCircleHtml(name, avatarUrl, large) {
    const clean = String(name || 'Участник').trim();
    const letter = esc((clean[0] || '?').toUpperCase());
    const url = String(avatarUrl || '').trim();
    const photo = /^https?:\/\//i.test(url)
      ? `<img src="${esc(url)}" alt="" onerror="this.remove()" />`
      : '';
    let hue = 0;
    for (let i = 0; i < clean.length; i += 1) hue = (hue * 31 + clean.charCodeAt(i)) % 360;
    return `<span class="chat-person-avatar${large ? ' is-large' : ''}" style="--av-hue:${hue}"><span>${letter}</span>${photo}</span>`;
  }

  function openChatPerson(message) {
    const name = String(message?.authorName || message?.author?.name || 'Участник').trim();
    const avatarUrl = message?.author?.avatarUrl || '';
    $('#portal').innerHTML = `<div class="chat-person-backdrop is-center" id="modal-close">
      <section class="chat-person-card" role="dialog" aria-modal="true" aria-label="${esc(name)}" onclick="event.stopPropagation()">
        ${personCircleHtml(name, avatarUrl, true)}
        <strong>${esc(name)}</strong>
      </section>
    </div>`;
    bindModalClose();
  }

  function reactionPeopleRows(people) {
    if (!people?.length) return '<p class="chat-person-status">Пока никто не поставил</p>';
    return people.map((person) => `
      <div class="chat-person-row">
        ${personCircleHtml(person.name, person.avatarUrl, false)}
        <span>${esc(person.name || 'Участник')}</span>
      </div>
    `).join('');
  }

  function openReactionPeople(messageId, emoji) {
    const found = findChatMessage(messageId);
    if (!found || !isMyChatMessage(found.message)) return;
    const reaction = (found.message.reactions || []).find((item) => item.emoji === emoji);
    const ready = reaction && reaction.count <= 3 ? (reaction.people || []) : null;
    const paint = (people, status) => {
      $('#portal').innerHTML = `<div class="chat-person-backdrop" id="modal-close">
        <section class="chat-person-sheet" role="dialog" aria-modal="true" aria-label="Кто поставил" onclick="event.stopPropagation()">
          <header><span>${esc(emoji)}</span><strong>Кто поставил</strong></header>
          <div class="chat-person-list">${status ? `<p class="chat-person-status">${esc(status)}</p>` : reactionPeopleRows(people)}</div>
        </section>
      </div>`;
      bindModalClose();
    };
    if (ready) {
      paint(ready);
      return;
    }
    paint(null, 'Загружаем…');
    API.chatReactionPeople(messageId, emoji).then((data) => {
      if (!$('#modal-close')) return;
      paint(data.people || []);
    }).catch(() => {
      if ($('#modal-close')) paint(null, 'Не удалось открыть список');
    });
  }

  function bindChatMessageGestures(root) {
    $$('.chat-bubble[data-message-id]', root).forEach((bubble) => {
      // Optimistic bubbles have no server id yet, so no menu actions for them.
      if (bubble.dataset.pending === '1' || bubble.dataset.gesturesBound === '1') return;
      bubble.dataset.gesturesBound = '1';
      const messageId = bubble.dataset.messageId;
      let pressTimer = null;
      let startX = 0;
      let startY = 0;
      let startAt = 0;
      let moved = false;
      let opened = false;
      let ready = false;
      const holdMs = 340;
      const slop = 24;

      const openHeldMenu = () => {
        if (opened || moved) return;
        opened = true;
        ready = false;
        if (pressTimer) window.clearTimeout(pressTimer);
        pressTimer = null;
        clearNativeSelection();
        const found = findChatMessage(messageId);
        if (found) openChatMessageMenu(found.message);
      };

      bubble.addEventListener('click', (event) => {
        if (!state.chatSearchOpen || state.chatSearchQuery.trim().length < 1) return;
        if (event.target.closest('button, a, .chat-reaction-chip, .bubble-photo')) return;
        jumpToChatSearchHit(messageId);
      });
      bubble.addEventListener('contextmenu', (event) => {
        if (event.target.closest?.('[data-chat-profile], [data-react], [data-reaction-list], button, a')) return;
        event.preventDefault();
        if (startAt || moved || opened) return;
        openHeldMenu();
      });
      if (!window.matchMedia('(pointer: fine)').matches) {
        bubble.addEventListener('selectstart', (event) => event.preventDefault());
        bubble.addEventListener('dragstart', (event) => event.preventDefault());
      }

      bubble.addEventListener('touchstart', (event) => {
        if (event.target.closest?.('[data-chat-profile], [data-react], [data-reaction-list], button, a')) return;
        if (event.touches.length !== 1) return;
        const touch = event.touches[0];
        startX = touch.clientX;
        startY = touch.clientY;
        startAt = Date.now();
        moved = false;
        opened = false;
        ready = false;
        if (pressTimer) window.clearTimeout(pressTimer);
        pressTimer = window.setTimeout(() => { ready = true; }, holdMs);
      }, { passive: true });

      bubble.addEventListener('touchmove', (event) => {
        const touch = event.touches[0];
        if (!touch) return;
        if (Math.abs(touch.clientX - startX) > slop || Math.abs(touch.clientY - startY) > slop) {
          moved = true;
          ready = false;
          if (pressTimer) window.clearTimeout(pressTimer);
          pressTimer = null;
        }
      }, { passive: true });

      const finishTouch = () => {
        const held = startAt ? Date.now() - startAt : 0;
        const ok = !moved && held >= holdMs - 80;
        if (pressTimer) window.clearTimeout(pressTimer);
        pressTimer = null;
        ready = false;
        if (ok) openHeldMenu();
        startAt = 0;
      };
      bubble.addEventListener('touchend', finishTouch);
      bubble.addEventListener('touchcancel', finishTouch);
    });

    $$('[data-chat-tag]', root).forEach((btn) => {
      btn.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        openChatTag(btn.dataset.chatTag);
      };
    });

    $$('[data-react]', root).forEach((chip) => {
      chip.onclick = async (event) => {
        event.stopPropagation();
        try {
          const data = await API.toggleChatReaction(chip.dataset.react, chip.dataset.emoji);
          if (data.message) upsertChatMessageLocal(data.message, { trustMine: true });
          renderChatLive();
        } catch {
          window.alert('Не удалось обновить реакцию.');
        }
      };
    });

    $$('[data-reaction-list]', root).forEach((button) => {
      button.onclick = (event) => {
        event.stopPropagation();
        openReactionPeople(button.dataset.reactionList, button.dataset.emoji);
      };
    });
    $$('[data-chat-profile]', root).forEach((button) => {
      button.onclick = (event) => {
        event.stopPropagation();
        const found = findChatMessage(button.dataset.chatProfile);
        if (found) openChatPerson(found.message);
      };
    });

    $$('[data-scroll-to]', root).forEach((btn) => {
      btn.onclick = (event) => {
        event.stopPropagation();
        const target = root.querySelector(`[data-message-id="${btn.dataset.scrollTo}"]`);
        if (!target) return;
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.add('is-flash');
        window.setTimeout(() => target.classList.remove('is-flash'), 1200);
      };
    });
  }

  /** Handlers that every bubble needs, safe to call again after a patch. */
  function bindChatThreadInteractions(scope) {
    bindChatMessageGestures(scope);
    $$('[data-chat-link]', scope).forEach((button) => {
      button.onclick = (event) => {
        event.stopPropagation();
        openChatLinkJump(button.dataset.chatLinkRoom, button.dataset.chatLink);
      };
    });
    $$('[data-photo]', scope).forEach((b) => {
      b.onclick = (event) => {
        event.stopPropagation();
        openChatPhoto(b.dataset.photo);
      };
    });
    $$('[data-retry]', scope).forEach((b) => {
      b.onclick = (event) => {
        event.stopPropagation();
        retryFailedChatMessage(b.dataset.retry);
      };
    });
  }

  let chatTypingPulseAt = 0;
  function pulseChatTyping() {
    if (!state.selectedRoomId) return;
    if (Date.now() - chatTypingPulseAt < 1600) return;
    chatTypingPulseAt = Date.now();
    API.chatTyping(state.selectedRoomId).catch(() => {});
  }

  let chatSearchTimer = 0;
  let chatSearchSeq = 0;

  function localChatSearch(room, query) {
    const q = String(query || '').trim().toLocaleLowerCase('ru');
    if (!q) return [];
    return (room?.messages || []).filter((message) => {
      if (message.pending || message.failed) return false;
      const body = String(message.body || message.text || '').toLocaleLowerCase('ru');
      const name = String(message.authorName || message.author?.name || '').toLocaleLowerCase('ru');
      return body.includes(q) || name.includes(q);
    });
  }

  const CHAT_MONTHS = [
    ['января', 1], ['январь', 1], ['янв', 1],
    ['февраля', 2], ['февраль', 2], ['фев', 2],
    ['марта', 3], ['март', 3], ['мар', 3],
    ['апреля', 4], ['апрель', 4], ['апр', 4],
    ['мая', 5], ['май', 5],
    ['июня', 6], ['июнь', 6], ['июн', 6],
    ['июля', 7], ['июль', 7], ['июл', 7],
    ['августа', 8], ['август', 8], ['авг', 8],
    ['сентября', 9], ['сентябрь', 9], ['сен', 9],
    ['октября', 10], ['октябрь', 10], ['окт', 10],
    ['ноября', 11], ['ноябрь', 11], ['ноя', 11],
    ['декабря', 12], ['декабрь', 12], ['дек', 12],
  ];

  function chatIsoDate(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function chatDateResult(date) {
    return { iso: chatIsoDate(date), label: chatDateLabel(date) };
  }

  function finishChatDate(day, month, year, today) {
    let chosenYear = year;
    if (!chosenYear) {
      chosenYear = today.getFullYear();
      const candidate = new Date(chosenYear, month - 1, day);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      if (candidate > tomorrow) chosenYear -= 1;
    }
    const date = new Date(chosenYear, month - 1, day);
    if (date.getFullYear() !== chosenYear || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return chatDateResult(date);
  }

  function parseChatDateQuery(raw) {
    const text = String(raw || '').trim().toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ');
    if (!text) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (text === 'сегодня') return chatDateResult(today);
    if (text === 'вчера') {
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      return chatDateResult(yesterday);
    }
    let match = text.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/);
    if (match) {
      let year = match[3] ? Number(match[3]) : null;
      if (year !== null && year < 100) year += 2000;
      return finishChatDate(Number(match[1]), Number(match[2]), year, today);
    }
    match = text.match(/^(\d{1,2})\s+([а-я]+)(?:\s+(\d{4}))?$/);
    if (!match) return null;
    const monthName = match[2];
    const month = CHAT_MONTHS.find(([name]) => monthName === name)?.[1];
    if (!month) return null;
    return finishChatDate(Number(match[1]), month, match[3] ? Number(match[3]) : null, today);
  }

  function renderChatCalendar() {
    if (!state.chatCalendarOpen) return '';
    const now = new Date();
    const monthKey = state.chatCalendarMonth || chatIsoDate(now).slice(0, 7);
    const [year, month] = monthKey.split('-').map(Number);
    const first = new Date(year, month - 1, 1);
    const startPad = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month, 0).getDate();
    const today = chatIsoDate(now);
    const known = new Set(state.chatCalendarDays || []);
    const cells = [];
    for (let i = 0; i < startPad; i += 1) cells.push('<span></span>');
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = chatIsoDate(new Date(year, month - 1, day));
      const classes = ['chat-cal-day'];
      if (known.has(iso)) classes.push('has-messages');
      if (iso === today) classes.push('is-today');
      cells.push(`<button type="button" class="${classes.join(' ')}" data-chat-cal-day="${iso}">${day}</button>`);
    }
    const title = first.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
    const atCurrent = year === now.getFullYear() && month === now.getMonth() + 1;
    return `<div class="chat-calendar" id="chat-calendar">
      <div class="chat-cal-head">
        <button type="button" data-chat-cal-nav="-1" aria-label="Предыдущий месяц">${ic('chevronLeft', 18)}</button>
        <strong>${esc(title)}</strong>
        <button type="button" data-chat-cal-nav="1" aria-label="Следующий месяц"${atCurrent ? ' disabled' : ''}>${ic('chevronRight', 18)}</button>
      </div>
      <div class="chat-cal-week"><span>Пн</span><span>Вт</span><span>Ср</span><span>Чт</span><span>Пт</span><span>Сб</span><span>Вс</span></div>
      <div class="chat-cal-grid">${cells.join('')}</div>
    </div>`;
  }

  let chatCalendarSeq = 0;

  function shiftChatCalendarMonth(delta) {
    const now = new Date();
    const current = state.chatCalendarMonth || chatIsoDate(now).slice(0, 7);
    const [year, month] = current.split('-').map(Number);
    const next = new Date(year, month - 1 + delta, 1);
    if (next > new Date(now.getFullYear(), now.getMonth(), 1)) return;
    state.chatCalendarMonth = chatIsoDate(next).slice(0, 7);
    state.chatCalendarDays = [];
    renderScreen();
    loadChatCalendarDays();
  }

  async function loadChatCalendarDays() {
    const roomId = state.selectedRoomId;
    const month = state.chatCalendarMonth;
    if (!roomId || !month || !state.chatCalendarOpen) return;
    const seq = ++chatCalendarSeq;
    try {
      const data = await API.chatMessageDays(roomId, month);
      if (seq !== chatCalendarSeq || state.chatCalendarMonth !== month || state.selectedRoomId !== roomId) return;
      state.chatCalendarDays = data.days || [];
      if (state.chatCalendarOpen) renderScreen();
    } catch {
      /* the calendar still opens the day, it just won't mark busy ones */
    }
  }

  function toggleChatCalendar() {
    state.chatCalendarOpen = !state.chatCalendarOpen;
    if (state.chatCalendarOpen && !state.chatCalendarMonth) {
      state.chatCalendarMonth = chatIsoDate(new Date()).slice(0, 7);
    }
    renderScreen();
    if (state.chatCalendarOpen) loadChatCalendarDays();
  }

  async function jumpToChatDay(iso) {
    const roomId = state.selectedRoomId;
    const room = state.chatRooms.find((item) => item.id === roomId);
    if (!roomId || !room || !iso) return;
    try {
      const data = await API.chatMessagesOnDay(roomId, iso);
      const incoming = (data.messages || []).map(normalizeChatMessage);
      if (!data.focusId || !incoming.length) {
        showAppToast('В этот день сообщений нет', { title: 'Чат' });
        return;
      }
      const byId = new Map((room.messages || []).map((item) => [item.id, item]));
      incoming.forEach((item) => byId.set(item.id, { ...byId.get(item.id), ...item }));
      room.messages = [...byId.values()].sort(
        (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0),
      );
      closeChatSearch();
      chatJumpMessageId = data.focusId;
      state.chatView = 'thread';
      state.chatScrollPending = true;
      chatPositionedRoomId = '';
      chatEntryTouched = false;
      renderScreen();
      setImmersive();
    } catch {
      showAppToast('Не удалось открыть этот день', { title: 'Чат' });
    }
  }

  function closeChatSearch() {
    clearTimeout(chatSearchTimer);
    chatSearchSeq += 1;
    chatCalendarSeq += 1;
    state.chatSearchOpen = false;
    state.chatSearchQuery = '';
    state.chatSearchHits = [];
    state.chatSearchLoading = false;
    state.chatDateJump = null;
    state.chatCalendarOpen = false;
    state.chatCalendarDays = [];
  }

  function openChatSearch() {
    state.chatTag = '';
    state.chatTagHits = [];
    state.chatTagHasMore = false;
    state.chatTagLoading = false;
    state.chatSearchOpen = true;
    state.chatSearchQuery = '';
    state.chatSearchHits = [];
    state.chatSearchLoading = false;
    state.chatDateJump = null;
    state.chatCalendarOpen = false;
    renderScreen();
    window.setTimeout(() => $('#chat-search')?.focus(), 40);
  }

  function applyChatSearchQuery(value) {
    const roomId = state.selectedRoomId;
    const room = state.chatRooms.find((item) => item.id === roomId);
    state.chatSearchQuery = String(value || '');
    const q = state.chatSearchQuery.trim();
    state.chatDateJump = parseChatDateQuery(q);
    if (state.chatDateJump) {
      clearTimeout(chatSearchTimer);
      chatSearchSeq += 1;
      state.chatSearchLoading = false;
      state.chatSearchHits = [];
      renderChatLive();
      $$('[data-chat-date]').forEach((button) => {
        button.onclick = () => jumpToChatDay(button.dataset.chatDate);
      });
      return;
    }
    if (!room || q.length < 2) {
      clearTimeout(chatSearchTimer);
      chatSearchSeq += 1;
      state.chatSearchLoading = false;
      state.chatSearchHits = q ? localChatSearch(room, q) : [];
      renderChatLive();
      const scroller = $('.telegram-messages');
      if (scroller && q) scroller.scrollTop = scroller.scrollHeight;
      return;
    }
    state.chatSearchHits = localChatSearch(room, q);
    state.chatSearchLoading = true;
    renderChatLive();
    clearTimeout(chatSearchTimer);
    const seq = ++chatSearchSeq;
    chatSearchTimer = window.setTimeout(async () => {
      try {
        const data = await API.chatSearchMessages(roomId, q);
        if (seq !== chatSearchSeq || state.chatSearchQuery.trim() !== q || state.selectedRoomId !== roomId) return;
        state.chatSearchHits = (data.messages || []).map(normalizeChatMessage);
      } catch {
        /* keep the matches already on screen */
      } finally {
        if (seq === chatSearchSeq) {
          state.chatSearchLoading = false;
          renderChatLive();
          const scroller = $('.telegram-messages');
          if (scroller) scroller.scrollTop = scroller.scrollHeight;
        }
      }
    }, 280);
  }

  function jumpToChatSearchHit(messageId) {
    const room = state.chatRooms.find((item) => item.id === state.selectedRoomId);
    const hit = (state.chatSearchHits || []).find((item) => item.id === messageId)
      || (room?.messages || []).find((item) => item.id === messageId);
    closeChatSearch();
    if (room && hit && !(room.messages || []).some((item) => item.id === hit.id)) {
      room.messages = [...(room.messages || []), hit].sort(
        (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0),
      );
    }
    renderChatLive();
    window.setTimeout(() => scrollChatToMessage(messageId), 40);
  }

  function bindChat(root) {
    $$('[data-room]', root).forEach((b) => {
      b.onclick = () => {
        if (b.dataset.locked === '1' && !isStaffUser()) {
          openPaywall({
            reason: 'chat',
            title: 'Закрытый чат клуба',
            text: 'Чаты практики и киноклуба открываются с тарифа «Клуб».',
            preferPlan: 'club_30',
          });
          return;
        }
        captureChatDraft();
        closeChatSearch();
        state.selectedRoomId = b.dataset.room;
        state.chatTag = '';
        state.chatTagHits = [];
        state.chatTagHasMore = false;
        state.chatView = 'thread';
        prepareChatThreadEntry(b.dataset.room);
        clearChatCompose();
        renderScreen();
        setImmersive();
      };
    });
    $('#chat-back', root)?.addEventListener('click', () => {
      captureChatDraft();
      closeChatSearch();
      state.chatView = 'rooms';
      state.chatUnreadAnchor = null;
      chatPositionedRoomId = '';
      cancelChatSettle();
      clearChatCompose();
      renderScreen();
      setImmersive();
    });
    $('#chat-settings', root)?.addEventListener('click', () => openChatBgPicker());
    $('#chat-search-open', root)?.addEventListener('click', () => openChatSearch());
    $('#chat-search-close', root)?.addEventListener('click', () => {
      closeChatSearch();
      renderScreen();
    });
    const searchInput = $('#chat-search', root);
    searchInput?.addEventListener('input', () => applyChatSearchQuery(searchInput.value));
    searchInput?.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || !state.chatDateJump) return;
      event.preventDefault();
      jumpToChatDay(state.chatDateJump.iso);
    });
    $('#chat-search-calendar', root)?.addEventListener('click', () => toggleChatCalendar());
    $$('[data-chat-date]', root).forEach((button) => {
      button.onclick = () => jumpToChatDay(button.dataset.chatDate);
    });
    $$('[data-chat-cal-nav]', root).forEach((button) => {
      button.onclick = () => shiftChatCalendarMonth(Number(button.dataset.chatCalNav));
    });
    $$('[data-chat-cal-day]', root).forEach((button) => {
      button.onclick = () => jumpToChatDay(button.dataset.chatCalDay);
    });
    if (searchInput && state.chatSearchOpen) {
      const end = searchInput.value.length;
      searchInput.focus();
      try { searchInput.setSelectionRange(end, end); } catch { /* ignore */ }
    }
    $$('[data-chat-tag-pick]', root).forEach((btn) => {
      btn.onclick = () => {
        const tag = btn.dataset.chatTagPick;
        if (state.chatTag === tag) clearChatTag();
        else openChatTag(tag);
      };
    });
    $$('[data-chat-tag-clear]', root).forEach((btn) => {
      btn.onclick = () => clearChatTag();
    });
    $('#chat-compose-cancel', root)?.addEventListener('click', () => cancelChatCompose());

    const messages = $('.telegram-messages', root);
    if (messages) {
      positionChatThread(messages);
        messages.addEventListener('scroll', () => {
        queueChatReadCheck();
        updateFloatingChatDate(messages);
        if (messages.scrollTop < 80) {
          if (state.chatTag) loadOlderChatTagMessages();
          else loadOlderChatMessages();
        }
        updateChatJumps(messages);
      }, { passive: true });
      $('#chat-jump-mention')?.addEventListener('click', () => {
        const target = $('#chat-jump-mention')?.dataset.target;
        if (target) scrollChatToMessage(target);
      });
      $('#chat-jump-bottom')?.addEventListener('click', () => {
        messages.scrollTo({ top: messages.scrollHeight, behavior: 'smooth' });
      });
      placeChatJump();
    }
    bindChatThreadInteractions(root);
    $$('[data-scroll-to]', root).forEach((btn) => {
      if (btn.closest('.chat-pinned-bar')) {
        btn.onclick = () => {
          const messageId = btn.dataset.scrollTo;
          if (state.selectedRoomId && messageId) openChatLinkJump(state.selectedRoomId, messageId);
        };
      }
    });

    const draft = $('#chat-draft', root);
    if (state.chatCompose?.mode === 'edit' && state.chatCompose.body) {
      if (draft && !draft.value) draft.value = state.chatCompose.body;
    }
    bindChatDraftAutosize(draft);
    draft?.addEventListener('input', () => {
      pulseChatTyping();
      if (state.chatCompose?.mode === 'edit' || !state.selectedRoomId) return;
      if (draft.value) state.chatDrafts[state.selectedRoomId] = draft.value;
      else delete state.chatDrafts[state.selectedRoomId];
    });

    const fileInput = $('#chat-file', root);
    $('#chat-attach', root)?.addEventListener('click', () => fileInput?.click());
    const emojiPanel = $('#chat-emoji-panel', root);
    const emojiToggle = $('#chat-emoji', root);
    emojiToggle?.addEventListener('click', () => {
      if (!emojiPanel) return;
      const open = emojiPanel.hidden;
      emojiPanel.hidden = !open;
      emojiToggle.classList.toggle('is-open', open);
      emojiToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $$('[data-compose-emoji]', root).forEach((btn) => {
      btn.addEventListener('pointerdown', (event) => event.preventDefault());
      btn.addEventListener('click', () => insertChatEmoji(btn.dataset.composeEmoji || ''));
    });
    fileInput?.addEventListener('change', () => {
      const files = fileInput.files;
      if (files?.length) addChatAttachments(files);
      fileInput.value = '';
    });
    $$('[data-attach-remove]', root).forEach((b) => {
      b.onclick = () => removeChatAttachment(b.dataset.attachRemove);
    });

  function takeChatMessageLink(raw) {
    let id = null;
    const body = String(raw || '').replace(
      /https?:\/\/(?:www\.)?(?:lozapsy\.help|loza-club\.ru)\/m\/([a-z0-9]{10,40})/gi,
      (_full, messageId) => {
        if (!id) id = messageId;
        return ' ';
      },
    ).replace(/[ ]{2,}/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { id, body };
  }

  function findLinkPreview(messageId) {
    for (const room of state.chatRooms) {
      const message = (room.messages || []).find((item) => item.id === messageId);
      if (!message) continue;
      return {
        id: message.id,
        roomId: room.id,
        roomTitle: room.title || 'Чат',
        authorName: message.authorName || message.author?.name || 'Участник',
        body: String(message.body || message.text || '').replace(/\s+/g, ' ').trim().slice(0, 140),
        deleted: false,
      };
    }
    return {
      id: messageId,
      roomId: '',
      roomTitle: 'Чат',
      authorName: '',
      body: 'Открыть сообщение',
      deleted: false,
    };
  }

  openChatLinkJump = async function openLinkedChatMessage(roomId, messageId) {
    const room = state.chatRooms.find((item) => item.id === roomId);
    if (!roomId || !messageId || !room) {
      showAppToast('Не удалось открыть сообщение', { title: 'Чат' });
      return;
    }
    if (room.locked && !isStaffUser()) {
      openPaywall({
        reason: 'chat',
        title: 'Закрытый чат клуба',
        text: 'Этот чат открывается с тарифа «Клуб».',
        preferPlan: 'club_30',
      });
      return;
    }
    closeChatSearch();
    state.chatTag = '';
    state.chatTagHits = [];
    state.chatTagHasMore = false;
    if (!(room.messages || []).some((item) => item.id === messageId)) {
      try {
        const data = await API.chatMessagesAround(roomId, messageId);
        const incoming = (data.messages || []).map(normalizeChatMessage);
        const byId = new Map((room.messages || []).map((item) => [item.id, item]));
        incoming.forEach((item) => byId.set(item.id, { ...byId.get(item.id), ...item }));
        room.messages = [...byId.values()].sort(
          (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0),
        );
      } catch {
        showAppToast('Не удалось открыть сообщение', { title: 'Чат' });
        return;
      }
    }
    if (!(room.messages || []).some((item) => item.id === messageId)) {
      showAppToast('Сообщение уже удалено', { title: 'Чат' });
      return;
    }
    chatJumpMessageId = messageId;
    state.selectedRoomId = roomId;
    state.chatView = 'thread';
    state.chatScrollPending = true;
    chatPositionedRoomId = '';
    renderScreen();
    setImmersive();
  }

  $('#chat-form', root)?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('#chat-draft', root);
      const linked = takeChatMessageLink(input?.value || '');
      const body = linked.body;
      const linkMessageId = linked.id;
      if (!state.selectedRoomId) return;

      const compose = state.chatCompose;
      const editing = compose?.mode === 'edit';
      const attachments = editing ? [] : state.chatAttachments;
      if (attachments.some((item) => item.status === 'uploading')) {
        showAppToast('Фото ещё загружается', { title: 'Чат' });
        return;
      }
      const attachmentIds = attachments.filter((item) => item.id).map((item) => item.id);
      if (!body && !attachmentIds.length && !linkMessageId) return;
      if (body.length > 8000) {
        showAppToast('Слишком длинный текст. Сократите и отправьте ещё раз.', { title: 'Чат', tone: 'warn' });
        return;
      }

      input.value = '';
      resizeChatDraft(input);
      const emojiPanel = $('#chat-emoji-panel', root);
      const emojiToggle = $('#chat-emoji', root);
      if (emojiPanel) emojiPanel.hidden = true;
      emojiToggle?.classList.remove('is-open');
      emojiToggle?.setAttribute('aria-expanded', 'false');
      if (state.selectedRoomId) delete state.chatDrafts[state.selectedRoomId];

      const mentionSource = editing
        ? (compose?.mentions || [])
        : (state.chatDraftMentions[state.selectedRoomId] || []);
      const pickedMentions = mentionSource.filter((item) => chatBodyHasMention(body, item.name));
      const mentionIds = mentionIdsInBody(body, pickedMentions);
      if (!editing && state.selectedRoomId) delete state.chatDraftMentions[state.selectedRoomId];
      hideChatMentionSheet();

      // Show the bubble right away; the server copy replaces it on reply.
      const pending = editing ? null : addPendingChatMessage(body, attachments, compose, pickedMentions);
      if (pending && linkMessageId) pending.linkTo = findLinkPreview(linkMessageId);
      const sentAttachments = editing ? [] : attachments;
      if (!editing) state.chatAttachments = [];
      clearChatCompose();
      renderChatLive();

      try {
        if (editing) {
          const data = await API.editChatMessage(compose.messageId, body, mentionIds);
          if (data.message) {
            rememberMyChatMessage(data.message.id);
            upsertChatMessageLocal(data.message, { trustMine: true });
          }
        } else {
          const data = await API.sendChatMessage(
            state.selectedRoomId,
            body,
            compose?.mode === 'reply' ? compose.messageId : undefined,
            attachmentIds,
            state.pushEndpoint || undefined,
            mentionIds,
            linkMessageId,
          );
          removePendingChatMessage(pending);
          if (data.message) {
            rememberMyChatMessage(data.message.id);
            upsertChatMessageLocal(data.message, { trustMine: true });
            maybeWarnGuestDegradation(data.message);
          }
          releaseChatAttachmentPreviews(sentAttachments);
        }
        renderChatLive();
      } catch (error) {
        if (editing) {
          if (compose) state.chatCompose = compose;
          input.value = body;
          resizeChatDraft(input);
          renderChatLive();
          window.alert('Не удалось изменить сообщение.');
          return;
        }
        const code = String(error?.message || '');
        if (code === 'VALIDATION_ERROR' || code === 'CHAT_READ_ONLY') {
          showAppToast(code === 'CHAT_READ_ONLY'
            ? 'В этом чате пишет только команда клуба'
            : 'Сообщение не прошло проверку. Сократите текст и попробуйте ещё раз.', {
            title: 'Чат',
            tone: 'warn',
          });
        }
        // Keep the bubble as a failed outbox item — tap ! to retry.
        if (pending) {
          pending.pending = false;
          pending.failed = true;
          pending._retry = {
            body,
            attachmentIds,
            replyToId: compose?.mode === 'reply' ? compose.messageId : undefined,
            attachments: sentAttachments,
            mentionIds,
            linkMessageId,
          };
        }
        renderChatLive();
        if (code === 'CHAT_RATE_LIMITED') {
          showAppToast('Слишком много сообщений подряд. Подождите минуту и нажмите !, чтобы отправить.', {
            title: 'Чат',
            tone: 'warn',
          });
        } else if (code !== 'VALIDATION_ERROR' && code !== 'CHAT_READ_ONLY') {
          showAppToast('Не отправилось — нажмите ! чтобы повторить', { title: 'Чат', tone: 'warn' });
        }
      }
    });
  }

  async function retryFailedChatMessage(messageId) {
    const room = state.chatRooms.find((item) => item.id === state.selectedRoomId);
    const message = room?.messages?.find((item) => item.id === messageId);
    if (!message?._retry) return;
    const payload = message._retry;
    message.pending = true;
    message.failed = false;
    renderChatLive();
    try {
      const data = await API.sendChatMessage(
        state.selectedRoomId,
        payload.body,
        payload.replyToId,
        payload.attachmentIds,
        state.pushEndpoint || undefined,
        payload.mentionIds,
        payload.linkMessageId,
      );
      removePendingChatMessage(message);
      if (data.message) {
        rememberMyChatMessage(data.message.id);
        upsertChatMessageLocal(data.message, { trustMine: true });
      }
      releaseChatAttachmentPreviews(payload.attachments || []);
      renderChatLive();
    } catch (error) {
      message.pending = false;
      message.failed = true;
      renderChatLive();
      showAppToast(String(error?.message) === 'CHAT_RATE_LIMITED'
        ? 'Слишком много сообщений подряд. Подождите минуту.'
        : 'Снова не удалось отправить', { title: 'Чат', tone: 'warn' });
    }
  }

  function captureChatDraft() {
    const roomId = state.selectedRoomId;
    const draftEl = $('#chat-draft');
    if (!roomId || !draftEl || state.chatCompose?.mode === 'edit') return;
    if (draftEl.value) state.chatDrafts[roomId] = draftEl.value;
    else delete state.chatDrafts[roomId];
  }

  function insertChatEmoji(emoji) {
    const input = $('#chat-draft');
    if (!input || !emoji) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    input.value = `${input.value.slice(0, start)}${emoji}${input.value.slice(end)}`;
    const caret = start + emoji.length;
    try { input.setSelectionRange(caret, caret); } catch { /* ignore */ }
    input.focus();
    resizeChatDraft(input);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function resizeChatDraft(el) {
    if (!el) return;
    el.style.height = 'auto';
    const max = Math.round(window.innerHeight * 0.34);
    const next = Math.min(Math.max(el.scrollHeight, 42), max);
    el.style.height = `${next}px`;
    el.classList.toggle('is-expanded', next > 48);
  }

  /** Insert a line break at the caret, keeping native undo where possible. */
  function insertNewlineAtCaret(el) {
    const before = el.value;
    let handled = false;
    try {
      handled = document.execCommand('insertText', false, '\n');
    } catch {
      handled = false;
    }
    if (!handled || el.value === before) {
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? start;
      el.value = `${el.value.slice(0, start)}\n${el.value.slice(end)}`;
      const caret = start + 1;
      try { el.setSelectionRange(caret, caret); } catch { /* ignore */ }
    }
    resizeChatDraft(el);
    el.scrollTop = el.scrollHeight;
  }

  let chatMentionVisible = [];
  let chatMentionActive = 0;
  let chatMentionQuery = '';
  let chatMentionHold = '';
  let chatMentionLoad = null;
  let chatMentionCaret = null;

  function chatMentionToken(value, caret) {
    const before = String(value || '').slice(0, caret);
    const match = before.match(/(^|\s)@([^\n@]*)$/);
    if (!match) return null;
    const query = match[2];
    const start = before.length - query.length - 1;
    const typed = before.slice(start);
    const completed = mentionBucket().some((item) => {
      const label = `@${String(item.name || '').trim()}`;
      if (!label || label === '@') return false;
      if (typed === label) return true;
      return typed.startsWith(label) && /^[\s\n]/.test(typed.slice(label.length));
    });
    if (completed) return null;
    return { query, start };
  }

  function mentionBucket() {
    if (state.chatCompose?.mode === 'edit') {
      if (!Array.isArray(state.chatCompose.mentions)) state.chatCompose.mentions = [];
      return state.chatCompose.mentions;
    }
    const roomId = state.selectedRoomId;
    if (!roomId) return [];
    if (!state.chatDraftMentions[roomId]) state.chatDraftMentions[roomId] = [];
    return state.chatDraftMentions[roomId];
  }

  function hideChatMentionSheet() {
    const sheet = $('#chat-mention-sheet');
    if (!sheet) return;
    sheet.hidden = true;
    sheet.innerHTML = '';
    sheet.dataset.query = '';
    chatMentionVisible = [];
  }

  let mentionNamesReadyFor = '';
  let mentionNamesLoadingFor = '';

  function ensureMentionNames(roomId) {
    if (!roomId || roomId === mentionNamesReadyFor || roomId === mentionNamesLoadingFor) return;
    mentionNamesLoadingFor = roomId;
    loadChatMentionMembers(roomId).then((members) => {
      if (mentionNamesLoadingFor === roomId) mentionNamesLoadingFor = '';
      if (!Array.isArray(members)) return;
      mentionNamesReadyFor = roomId;
      if (state.tab === 'chat' && state.selectedRoomId === roomId) renderChatLive();
    });
  }

  function loadChatMentionMembers(roomId) {
    if (!roomId) return Promise.resolve([]);
    const fresh = state.chatMentionRoomId === roomId
      && Array.isArray(state.chatMentionMembers)
      && Date.now() - state.chatMentionLoadedAt < 60000;
    if (fresh) return Promise.resolve(state.chatMentionMembers);
    if (chatMentionLoad && state.chatMentionRoomId === roomId && state.chatMentionMembers == null) {
      return chatMentionLoad;
    }
    state.chatMentionRoomId = roomId;
    state.chatMentionMembers = null;
    chatMentionLoad = API.chatMentionMembers(roomId)
      .then((data) => {
        const members = Array.isArray(data.members) ? data.members : [];
        if (state.chatMentionRoomId === roomId) {
          state.chatMentionMembers = members;
          state.chatMentionLoadedAt = Date.now();
        }
        return state.chatMentionRoomId === roomId ? members : [];
      })
      .catch(() => {
        chatMentionLoad = null;
        return null;
      });
    return chatMentionLoad;
  }

  function filterChatMentions(members, query) {
    const q = String(query || '').trim().toLocaleLowerCase('ru');
    const list = !q
      ? [...members]
      : members.filter((member) => String(member.name || '').toLocaleLowerCase('ru').includes(q));
    if (!q) return list;
    return list.sort((a, b) => {
      const an = String(a.name || '').toLocaleLowerCase('ru');
      const bn = String(b.name || '').toLocaleLowerCase('ru');
      const as = an.startsWith(q) ? 0 : 1;
      const bs = bn.startsWith(q) ? 0 : 1;
      if (as !== bs) return as - bs;
      return an.localeCompare(bn, 'ru');
    });
  }

  function chatMentionRowHtml(member, index) {
    const name = String(member.name || '').trim();
    const letter = esc((name[0] || '?').toUpperCase());
    const seed = String(member.id || name);
    let hue = 0;
    for (let i = 0; i < seed.length; i += 1) hue = (hue * 31 + seed.charCodeAt(i)) % 360;
    const url = String(member.avatarUrl || '').trim();
    const photo = /^https?:\/\//i.test(url)
      ? `<img src="${esc(url)}" alt="" onerror="this.remove()" />`
      : '';
    return `<div class="chat-mention-row${index === chatMentionActive ? ' is-active' : ''}" data-index="${index}" role="option">
      <span class="chat-mention-avatar" style="--av-hue:${hue}"><span>${letter}</span>${photo}</span>
      <strong>${esc(name)}</strong>
    </div>`;
  }

  function markChatMentionActive() {
    const sheet = $('#chat-mention-sheet');
    if (!sheet) return;
    $$('.chat-mention-row', sheet).forEach((row, index) => {
      const on = index === chatMentionActive;
      row.classList.toggle('is-active', on);
      if (on) row.scrollIntoView({ block: 'nearest' });
    });
  }

  function paintChatMentionSheet(members, query, statusText) {
    const sheet = $('#chat-mention-sheet');
    if (!sheet) return;
    const emojiPanel = $('#chat-emoji-panel');
    if (emojiPanel) emojiPanel.hidden = true;
    $('#chat-emoji')?.classList.remove('is-open');
    const filtered = statusText ? [] : filterChatMentions(members || [], query);
    chatMentionVisible = filtered;
    if (chatMentionActive >= filtered.length) chatMentionActive = 0;
    const key = statusText || `${query}:${filtered.map((item) => item.id).join(',')}`;
    if (sheet.dataset.query !== key) {
      sheet.dataset.query = key;
      const emptyText = String(query || '').trim()
        ? 'Никого с таким именем нет'
        : 'В клубе пока некого отметить';
      const rows = statusText
        ? `<p class="chat-mention-status">${esc(statusText)}</p>`
        : (filtered.length
          ? filtered.map((member, index) => chatMentionRowHtml(member, index)).join('')
          : `<p class="chat-mention-status">${emptyText}</p>`);
      sheet.innerHTML = `<div class="chat-mention-head">Участники</div><div class="chat-mention-list" role="listbox">${rows}</div>`;
      bindChatMentionScroll(sheet.querySelector('.chat-mention-list'));
    } else {
      markChatMentionActive();
    }
    sheet.hidden = false;
  }

  function syncChatMentionSheet() {
    const draft = $('#chat-draft');
    const sheet = $('#chat-mention-sheet');
    if (!draft || !sheet) return;
    const caret = draft.selectionStart ?? draft.value.length;
    const token = chatMentionToken(draft.value, caret);
    if (!token) {
      chatMentionHold = '';
      chatMentionQuery = '';
      hideChatMentionSheet();
      return;
    }
    const holdKey = `${token.start}:${token.query}`;
    if (chatMentionHold && chatMentionHold === holdKey) {
      hideChatMentionSheet();
      return;
    }
    chatMentionHold = '';
    if (token.query !== chatMentionQuery) {
      chatMentionQuery = token.query;
      chatMentionActive = 0;
    }
    const roomId = state.selectedRoomId;
    const ready = state.chatMentionRoomId === roomId
      && Array.isArray(state.chatMentionMembers)
      && Date.now() - (state.chatMentionLoadedAt || 0) < 60000;
    if (!ready) {
      paintChatMentionSheet([], token.query, 'Загружаем участников…');
      loadChatMentionMembers(roomId).then((members) => {
        const still = $('#chat-draft');
        if (!still) return;
        const next = chatMentionToken(still.value, still.selectionStart ?? still.value.length);
        if (!next || next.query !== token.query) return;
        if (members == null) {
          paintChatMentionSheet([], next.query, 'Не удалось загрузить участников');
          return;
        }
        paintChatMentionSheet(members, next.query);
      });
      return;
    }
    paintChatMentionSheet(state.chatMentionMembers, token.query);
  }

  function bindChatMentionScroll(list) {
    if (!list) return;
    let startX = 0;
    let startY = 0;
    let startScroll = 0;
    let moved = false;
    let index = -1;
    list.addEventListener('pointerdown', (event) => {
      const row = event.target.closest?.('.chat-mention-row');
      if (!row) return;
      startX = event.clientX;
      startY = event.clientY;
      startScroll = list.scrollTop;
      moved = false;
      index = Number(row.dataset.index);
      const draft = $('#chat-draft');
      chatMentionCaret = draft ? (draft.selectionStart ?? draft.value.length) : null;
    });
    list.addEventListener('pointermove', (event) => {
      if (index < 0 || moved) return;
      if (Math.abs(event.clientX - startX) > 8 || Math.abs(event.clientY - startY) > 8) moved = true;
    });
    list.addEventListener('pointerup', (event) => {
      const picked = index;
      const dragged = moved || Math.abs(list.scrollTop - startScroll) > 3;
      index = -1;
      if (dragged || picked < 0) return;
      const row = event.target.closest?.('.chat-mention-row');
      if (!row || Number(row.dataset.index) !== picked) return;
      const member = chatMentionVisible[picked];
      if (!member) return;
      event.preventDefault();
      insertChatMention(member, chatMentionCaret);
    });
    list.addEventListener('pointercancel', () => {
      index = -1;
      moved = true;
    });
    list.addEventListener('click', (event) => {
      if (event.target.closest?.('.chat-mention-row')) event.preventDefault();
    });
  }

  function insertChatMention(member, caretAt) {
    const draft = $('#chat-draft');
    if (!draft || !member?.name) return;
    const caret = Number.isInteger(caretAt) ? caretAt : (draft.selectionStart ?? draft.value.length);
    const token = chatMentionToken(draft.value, caret);
    if (!token) return;
    const bucket = mentionBucket();
    const exists = bucket.some((item) => item.userId === member.id);
    if (!exists && bucket.length >= 20) {
      showAppToast('В одном сообщении можно отметить не больше 20 человек', { title: 'Чат', tone: 'warn' });
      return;
    }
    const insert = `@${member.name} `;
    const nextValue = `${draft.value.slice(0, token.start)}${insert}${draft.value.slice(caret)}`;
    draft.value = nextValue;
    const nextCaret = token.start + insert.length;
    try { draft.setSelectionRange(nextCaret, nextCaret); } catch { /* ignore */ }
    if (!exists) bucket.push({ userId: member.id, name: member.name });
    chatMentionHold = '';
    chatMentionQuery = '';
    draft.focus();
    resizeChatDraft(draft);
    if (state.chatCompose?.mode !== 'edit' && state.selectedRoomId) {
      if (draft.value) state.chatDrafts[state.selectedRoomId] = draft.value;
      else delete state.chatDrafts[state.selectedRoomId];
    }
    syncChatMentionSheet();
  }

  function bindChatDraftAutosize(el) {
    if (!el) return;
    resizeChatDraft(el);
    el.addEventListener('input', () => {
      resizeChatDraft(el);
      syncChatMentionSheet();
    });
    el.addEventListener('keyup', () => syncChatMentionSheet());
    el.addEventListener('click', () => syncChatMentionSheet());
    // Enter always makes a line break; sending is the arrow button (or Ctrl/⌘+Enter
    // on desktop). Some mobile keyboards fire a submit action on Enter even inside
    // a textarea, so the break is inserted by hand instead of relying on default.
    // While the @ list is open, Enter picks the highlighted person.
    el.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      const sheetOpen = Boolean(chatMentionVisible.length && $('#chat-mention-sheet') && !$('#chat-mention-sheet').hidden);
      if (sheetOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        chatMentionActive = (chatMentionActive + step + chatMentionVisible.length) % chatMentionVisible.length;
        markChatMentionActive();
        return;
      }
      if (sheetOpen && event.key === 'Escape') {
        event.preventDefault();
        const caret = el.selectionStart ?? el.value.length;
        const token = chatMentionToken(el.value, caret);
        chatMentionHold = token ? `${token.start}:${token.query}` : '';
        hideChatMentionSheet();
        return;
      }
      if (event.key !== 'Enter') return;
      event.preventDefault();
      event.stopPropagation();
      if (sheetOpen && !event.ctrlKey && !event.metaKey) {
        insertChatMention(chatMentionVisible[chatMentionActive]);
        return;
      }
      if (event.ctrlKey || event.metaKey) {
        if (el.form?.requestSubmit) el.form.requestSubmit();
        else $('.telegram-composer-send', el.form || document)?.click();
        return;
      }
      insertNewlineAtCaret(el);
      syncChatMentionSheet();
    });
  }

  function openChatBgPicker() {
    const swatches = D.CHAT_BG_PRESETS.map((p) =>
      `<button type="button" class="${state.chatBg === p.id ? 'active' : ''}" data-bg="${p.id}">
        <span class="chat-bg-swatch chat-bg-swatch-${p.id}" style="${chatBgVars(p)}"></span>
        <strong>${esc(p.label)}</strong>
      </button>`,
    ).join('');

    const available = canUseWebPush();
    const enabled = getNotificationSetting();
    const notifyUnsupported = !available
      ? (isPWA()
        ? 'Уведомления не поддерживаются в этом браузере'
        : 'Установите приложение на домашний экран — в браузере push недоступен')
      : null;

    const notifyRow = `
      <div class="chat-settings-row">
        <div class="chat-settings-row-copy">
          <strong>Push-уведомления</strong>
          <span>${notifyUnsupported || (enabled ? 'Сообщения, посты и новые материалы' : 'Включите, чтобы не пропускать клуб')}</span>
        </div>
        <label class="chat-settings-toggle${!available ? ' is-disabled' : ''}">
          <input type="checkbox" id="chat-notify-toggle" ${enabled ? 'checked' : ''} ${!available ? 'disabled' : ''} />
          <span aria-hidden="true"></span>
        </label>
      </div>
      ${(available && enabled) ? `<button type="button" class="chat-settings-test" id="chat-notify-test">${ic('bell', 18)} Протестировать уведомление</button>` : ''}
    `;

    $('#portal').innerHTML = `<div class="chat-bg-picker-backdrop" id="modal-close"><section class="chat-bg-picker" aria-label="Настройки чата" onclick="event.stopPropagation()">
      <div class="chat-bg-picker-handle"></div>
      <header class="chat-bg-picker-head"><div><span>Настройки чата</span><h2>Уведомления и фон</h2></div><button type="button" id="modal-x" aria-label="Закрыть настройки">${ic('x', 20)}</button></header>
      <div class="chat-settings-block">
        <div class="chat-settings-label">Уведомления</div>
        ${notifyRow}
      </div>
      <div class="chat-settings-block">
        <div class="chat-settings-label">Фон</div>
        <div class="chat-bg-grid">${swatches}</div>
      </div>
    </section></div>`;
    bindModalClose();
    $$('[data-bg]', $('#portal')).forEach((b) => {
      b.onclick = () => { state.chatBg = b.dataset.bg; localStorage.setItem('chat-bg', state.chatBg); closePortal(); renderScreen(); };
    });
    const toggle = $('#chat-notify-toggle', $('#portal'));
    toggle?.addEventListener('change', async () => {
      toggle.disabled = true;
      const result = await toggleNotifications(toggle.checked);
      toggle.disabled = false;
      toggle.checked = result;
      closePortal();
      openChatBgPicker();
    });
    $('#chat-notify-test', $('#portal'))?.addEventListener('click', async (event) => {
      const btn = event.currentTarget;
      btn.disabled = true;
      await testPushNotification();
      btn.disabled = false;
    });
  }

  function moviePosterHtml(m) {
    const poster = asset(m.poster || m.posterUrl);
    return poster ? `<img alt="" src="${esc(poster)}" loading="lazy" decoding="async" />` : '<div class="poster-fallback"></div>';
  }

  function movieAsLibraryItem(m) {
    const locked = !hasLibraryAccess() || m.locked === true;
    return {
      id: m.id,
      movieId: m.id,
      sectionId: 'movies',
      title: m.title,
      meta: `${m.year || ''} · Киноклуб`.replace(/^ · /, ''),
      kind: 'movie',
      description: m.theme || m.description || 'Рекомендация киноклуба',
      transcript: locked ? null : m.description,
      poster: m.poster || m.posterUrl || '',
      locked,
      requiredTier: 'library',
    };
  }

  function applyClientLocks() {
    const freeIds = new Set(D.FREE_SLUGS || []);
    state.libraryItems = (state.libraryItems || []).map((item) => {
      if (isStaffUser()) return { ...item, locked: false };
      if (freeIds.has(item.id)) return { ...item, locked: false, requiredTier: 'basic' };
      if (isClubOnlyMediaSection(item.sectionId) && !hasClubAccess()) {
        return { ...item, locked: true, requiredTier: 'club' };
      }
      if (!hasLibraryAccess()) {
        return { ...item, locked: true, requiredTier: item.requiredTier || 'library' };
      }
      return item;
    });
  }

  function mergeMoviesIntoLibrary() {
    const fromApi = state.libraryItems.filter((item) => item.sectionId === 'movies' && item.kind !== 'movie');
    const rest = state.libraryItems.filter((item) => item.sectionId !== 'movies' && item.kind !== 'movie');
    const taken = new Set(fromApi.map((item) => item.id));
    const fromCatalog = (state.movies || [])
      .filter((movie) => !taken.has(movie.id))
      .map(movieAsLibraryItem);
    state.libraryItems = [...rest, ...fromApi, ...fromCatalog];
    if (!state.librarySections.some((s) => s.id === 'movies')) {
      state.librarySections = [
        ...state.librarySections,
        { id: 'movies', title: 'Киноклуб', description: 'Рекомендации фильмов и записи разборов' },
      ];
    }
    applyClientLocks();
  }

  function renderMovies() {
    const cards = state.movies.map((m) => `
      <button class="movie-card${m.locked ? ' is-locked' : ''}" type="button" data-movie="${esc(m.id)}">
        ${moviePosterHtml(m)}
        <div class="movie-info"><span>${esc(m.year || '')}</span><h3>${esc(m.title)}</h3><p>${esc(m.theme || '')}</p></div>
      </button>`).join('');
    return `<section class="section"><header class="section-header"><span>Киноклуб</span><h2>Фильмы для разговоров с подростками</h2><p>Рекомендация фильма и вопросы для рефлексии — в начале месяца. Запись эфира с психологическим разбором — в конце месяца. Входит в «Медиатека. Теория».</p></header><div class="movie-grid">${cards}</div></section>`;
  }

  function bindMovies(root) {
    $$('[data-movie]', root).forEach((b) => {
      b.onclick = () => openMovie(b.dataset.movie);
    });
  }

  function openMovie(id) {
    const movie = state.movies.find((x) => x.id === id);
    if (!movie) return;
    if (movie.locked || !hasLibraryAccess()) {
      openPaywall({
        reason: 'library',
        title: 'Киноклуб в медиатеке',
        text: 'Откройте тариф «Медиатека. Теория» или «Клуб», чтобы смотреть рекомендации фильмов и записи разборов.',
        preferPlan: 'library_30',
      });
      return;
    }
    state.selectedMovieId = id;
    renderScreen();
  }

  function closeMovie() {
    state.selectedMovieId = '';
    document.body.classList.remove('material-immersive-open');
    $('#portal').innerHTML = '';
    state.tab = 'media';
    state.mediaSection = 'movies';
    syncPageShell('media');
    renderScreen();
  }

  function renderMovieDetail(m) {
    const facts = [
      m.director ? `<div class="movie-fact"><span>Режиссёр</span><strong>${esc(m.director)}</strong></div>` : '',
      m.genre ? `<div class="movie-fact"><span>Жанр</span><strong>${esc(m.genre)}</strong></div>` : '',
      m.runtime ? `<div class="movie-fact"><span>Хронометраж</span><strong>${esc(m.runtime)}</strong></div>` : '',
      m.year ? `<div class="movie-fact"><span>Год</span><strong>${esc(m.year)}</strong></div>` : '',
    ].filter(Boolean).join('');
    return `<div class="movie-detail-page">
      <header class="inner-page-header movie-detail-header">
        <button class="inner-page-back" type="button" id="movie-back" aria-label="Назад">${ic('chevronLeft', 22)}</button>
        ${innerBrand('Медиатека · Киноклуб')}
        <span class="inner-page-spacer" aria-hidden="true"></span>
      </header>
      <div class="movie-detail-body">
        <div class="movie-detail-poster">${moviePosterHtml(m)}</div>
        <span class="movie-detail-kicker">${esc(m.year || '')} · ${esc(m.theme || 'Киноклуб')}</span>
        <h1>${esc(m.title)}</h1>
        ${facts ? `<div class="movie-facts">${facts}</div>` : ''}
        <p class="movie-detail-desc">${esc(m.description || '')}</p>
        <div class="prompt movie-modal-prompt"><strong>Вопрос для рефлексии</strong><p>${esc(m.prompt || '')}</p></div>
        <p class="movie-detail-note">Запись эфира с психологическим разбором фильма публикуется в медиатеке в конце месяца.</p>
      </div>
    </div>`;
  }

  function bindMovieDetail(root, _m) {
    $('#movie-back', root)?.addEventListener('click', closeMovie);
  }

  function cleanAiLinkTitle(s) {
    return String(s || '')
      .replace(/^\s*\[[^\]]*\]\s*/, '') // drop a leading "[тип]" copied from the knowledge base
      .replace(/\s*\([^)]*\)\s*$/, '') // drop a trailing "(год, тема)"
      .trim();
  }

  function parseAiContent(raw) {
    const text = String(raw || '');
    const linkRe = /\[\[\s*(?:открыть|open)\s*\|\s*([^|\]]+?)\s*\|\s*([^\]]+?)\s*\]\]/gi;
    const links = [];
    let visible = text.replace(linkRe, (_match, type, title) => {
      const clean = cleanAiLinkTitle(title);
      if (clean) links.push({ type: type.trim().toLowerCase(), title: clean });
      return '';
    });
    // Hide a still-incomplete "[[..." fragment while streaming.
    visible = visible.replace(/\[\[[^\]]*$/, '');
    visible = visible.replace(/\n{3,}/g, '\n\n').trim();
    return { visible, links };
  }

  function aiLinkIcon(type) {
    if (/(кино|фильм|movie)/.test(type)) return ic('movies', 16);
    if (/(чат|chat)/.test(type)) return ic('chat', 16);
    if (/(раздел|section|медиа)/.test(type)) return ic('media', 16);
    return ic('play', 16);
  }

  function aiLinksHtml(links) {
    if (!links.length) return '';
    const chips = links.map((l) =>
      `<button type="button" class="ai-link-chip" data-ai-open data-ai-type="${esc(l.type)}" data-ai-title="${esc(l.title)}">${aiLinkIcon(l.type)}<span>${esc(l.title)}</span>${ic('arrowRight', 15)}</button>`,
    ).join('');
    return `<div class="ai-links">${chips}</div>`;
  }

  function aiMessagesHtml() {
    return state.aiMessages.map((m) => {
      const typing = state.aiSending && m.role === 'assistant' && !m.content;
      if (m.role === 'assistant' && !typing) {
        const { visible, links } = parseAiContent(m.content);
        return `<article class="ai-message assistant">
          <span>Лоза AI</span>
          ${visible ? `<p>${esc(visible)}</p>` : ''}
          ${m.recommendation ? `<button type="button" class="ai-link-chip" data-ai-open data-ai-id="${esc(m.recommendation.id)}" data-ai-type="${esc(m.recommendation.type)}">${esc(m.recommendation.title)}${m.recommendation.locked ? ' · По подписке' : ''}</button>` : aiLinksHtml(links)}
        </article>`;
      }
      return `<article class="ai-message ${m.role}">
        <span>${m.role === 'assistant' ? 'Лоза AI' : 'Вы'}</span>
        ${typing
          ? '<div class="ai-typing" aria-label="Лоза AI печатает"><i></i><i></i><i></i></div>'
          : `<p>${esc(m.content)}</p>`}
      </article>`;
    }).join('');
  }

  async function openBlogByTitle(title) {
    const t = String(title || '').trim();
    setTab('feed');
    try {
      if (!state.blogLinkIndex) {
        const lists = await Promise.all(['video', 'article', 'question'].map((kind) =>
          API.blog(kind).then((d) => (d.items || []).map((p) => ({ id: p.id, kind: p.kind || kind, title: p.title }))).catch(() => [])));
        state.blogLinkIndex = lists.flat();
      }
      const item = state.blogLinkIndex.find((p) => {
        const pt = String(p.title || '').toLowerCase(), tt = t.toLowerCase();
        return pt === tt || pt.includes(tt) || tt.includes(pt);
      });
      if (item) { await loadBlog(item.kind, item.id); return; }
    } catch { /* fall through to the blog root */ }
    if (blog.kind && blog.kind !== 'post') loadBlog(blog.kind).catch(() => {});
    else renderScreen();
  }

  function openAiRecommendation(type, title) {
    const norm = (s) => String(s || '')
      .toLowerCase()
      .replace(/[«»"'`ё]/g, (c) => (c === 'ё' ? 'е' : ''))
      .replace(/[.,!?:;()]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const t = norm(title);
    if (!t) { setTab('media'); return; }
    const findBy = (arr, key) =>
      arr.find((x) => norm(x[key]) === t)
      || arr.find((x) => norm(x[key]) && (norm(x[key]).includes(t) || t.includes(norm(x[key]))));

    if (/(кино|фильм|movie)/.test(type)) {
      const mv = findBy(state.movies, 'title');
      if (mv) { openMovie(mv.id); return; }
      setTab('media');
      state.mediaSection = 'movies';
      renderScreen();
      return;
    }
    if (/(чат|chat)/.test(type)) { setTab('chat'); return; }
    if (/(блог|blog|статья|статьи|видео|вопрос)/.test(type)) {
      openBlogByTitle(title);
      return;
    }
    if (/(раздел|section)/.test(type)) {
      setTab('media');
      const sec = state.librarySections.find(
        (s) => norm(s.title) && (norm(s.title).includes(t) || t.includes(norm(s.title))),
      );
      if (sec) state.mediaSection = sec.id;
      else state.mediaQuery = title;
      renderScreen();
      return;
    }
    // material / audio / video / text
    const item = findBy(state.libraryItems, 'title');
    if (item) { openItem(item.id); return; }
    setTab('media');
    state.mediaQuery = title;
    renderScreen();
  }

  function persistAiMessages() {
    try {
      const rows = state.aiMessages
        .filter((item) => item && String(item.content || '').trim())
        .slice(-40);
      localStorage.setItem('loza-ai-messages', JSON.stringify(rows));
    } catch {
      /* ignore */
    }
  }

  function aiScrollEl(root) {
    return (root || document).querySelector('.ai-coach-scroll');
  }

  function scrollAiToEnd(root) {
    const scroller = aiScrollEl(root);
    if (!scroller) return;
    scroller.scrollTop = scroller.scrollHeight;
  }

  function refreshAiMessages() {
    const windowEl = $('.ai-chat-window');
    if (!windowEl) return;
    windowEl.innerHTML = aiMessagesHtml();
    persistAiMessages();
    scrollAiToEnd();
  }

  function renderAi() {
    const chatting = state.aiMessages.length > 0;
    const limit = state.access?.capabilities?.aiWeeklyLimit;
    const used = state.aiUsage?.used ?? 0;
    const quotaText = !state.user
      ? 'Войдите, чтобы учитывать лимит по тарифу'
      : (limit == null ? 'AI без ограничений на вашем тарифе' : `${used} из ${limit} запросов на этой неделе`);
    const hero = !chatting ? `<div class="ai-coach-hero"><span class="eyebrow">AI-наставник Лозы</span><h1>Разбор семейной ситуации с опорой на материалы клуба</h1><p>Опишите ситуацию с подростком. Я помогу разложить динамику и предложить бережные шаги.</p><p class="ai-quota-line">${esc(quotaText)}</p></div>` : '';
    const starters = !chatting ? `<div class="ai-starters">${D.AI_STARTERS.map((s) => `<button type="button" data-starter="${esc(s)}"><span>Начать разговор</span>${esc(s)}</button>`).join('')}</div>` : '';
    const msgs = chatting ? `<div class="ai-chat-window">${aiMessagesHtml()}</div>` : '';
    return `<section class="ai-coach-page${chatting ? ' is-chatting' : ''}">
      <header class="inner-page-header ai-inner-header"><button class="inner-page-back" type="button" data-tab-link="home" aria-label="Назад">${ic('chevronLeft', 22)}</button>${innerBrand('AI-наставник')}<span class="inner-page-spacer" aria-hidden="true"></span></header>
      <div class="ai-coach-scroll">${hero}${msgs}${starters}</div>
      <form class="ai-composer" id="ai-form"><textarea rows="1" placeholder="Сообщение" id="ai-draft"></textarea><button type="submit">${ic('send', 18)}</button></form>
    </section>`;
  }

  function bindAi(root) {
    $$('[data-tab-link]', root).forEach((b) => { b.onclick = () => setTab(b.dataset.tabLink); });
    $$('[data-starter]', root).forEach((b) => { b.onclick = () => sendAi(b.dataset.starter); });
    $('.ai-coach-scroll', root)?.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-ai-open]');
      if (!chip) return;
      if (chip.dataset.aiId) {
        const id = chip.dataset.aiId;
        if (chip.dataset.aiType === 'blog') { setTab('feed'); loadBlog('post', id); }
        else if (chip.dataset.aiType === 'movie') openMovie(id);
        else openItem(id);
        return;
      }
      openAiRecommendation(chip.dataset.aiType || '', chip.dataset.aiTitle || '');
    });
    const draft = $('#ai-draft', root);
    const growDraft = () => {
      if (!draft) return;
      draft.style.height = 'auto';
      draft.style.height = `${Math.min(draft.scrollHeight, 130)}px`;
    };
    draft?.addEventListener('input', growDraft);
    growDraft();
    $('#ai-form', root)?.addEventListener('submit', (e) => {
      e.preventDefault();
      sendAi(draft?.value);
      if (draft) draft.value = '';
      growDraft();
    });
    requestAnimationFrame(() => scrollAiToEnd(root));
  }

  async function sendAi(text) {
    const body = String(text || '').trim();
    if (!body || state.aiSending) return;
    state.aiMessages.push({ role: 'user', content: body });
    state.aiMessages.push({ role: 'assistant', content: '' });
    state.aiSending = true;
    persistAiMessages();
    renderScreen();

    const setAnswer = (txt) => {
      const answer = state.aiMessages[state.aiMessages.length - 1];
      if (answer && answer.role === 'assistant') answer.content = String(txt || '');
    };
    const payload = state.aiMessages
      .filter((m) => m.content && m.content.trim())
      .slice(-10);
    // Guard against a hung request leaving the chat "frozen" inside in-app
    // browsers (Telegram/webview) — always resolve within the timeout.
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => controller?.abort(), 45000);

    let gotToken = false;
    try {
      // 1) Preferred: token-by-token streaming.
      try {
        await API.askAiStream(payload, (event, data) => {
          const answer = state.aiMessages[state.aiMessages.length - 1];
          if (!answer || answer.role !== 'assistant') return;
          if (event === 'token' && data.token) {
            gotToken = true;
            answer.content += data.token;
            refreshAiMessages();
          }
          if (event === 'done') {
            answer.recommendation = data.recommendation || null;
            refreshAiMessages();
          }
          if (event === 'done' && data.aiUsage) {
            state.aiUsage = data.aiUsage;
          }
          if (event === 'error') {
            const err = new Error(data.error || 'AI_PROVIDER_ERROR');
            err.code = data.error;
            throw err;
          }
        }, controller?.signal);
      } catch (streamError) {
        // If we already streamed something, keep it; otherwise fall through
        // to the non-streaming request below.
        if (gotToken) throw streamError;
      }

      // 2) Fallback: plain request (older webviews without ReadableStream, or
      //    a stream that produced no tokens).
      if (!gotToken) {
        const result = await API.askAiPublic(payload, controller?.signal);
        const answerText = result && (result.answer || result.reply || result.content);
        if (answerText) {
          state.aiMessages[state.aiMessages.length - 1].recommendation = result.recommendation || null;
          setAnswer(answerText);
          refreshAiMessages();
        } else {
          setAnswer('Не удалось получить ответ. Попробуйте переформулировать вопрос.');
        }
      }
    } catch (error) {
      if (!gotToken) {
        if (error?.code === 'AI_QUOTA_EXCEEDED') {
          setAnswer('Лимит AI на этой неделе исчерпан. Откройте тариф «Клуб» для безлимитного доступа.');
          openPaywall({
            reason: 'club',
            title: 'Лимит AI на неделе',
            text: 'На базовом и медиатеке есть недельный лимит. В «Клубе» AI без ограничений.',
            preferPlan: 'club_30',
          });
        } else {
          setAnswer('Не удалось связаться с ИИ-наставником. Попробуйте ещё раз чуть позже.');
        }
      }
    } finally {
      clearTimeout(timer);
      state.aiSending = false;
      persistAiMessages();
      renderScreen();
    }
  }

  function iosRow(icon, label, sub, action) {
    const act = action ? ` data-profile-action="${esc(action)}"` : '';
    return `<button type="button" class="ios-row"${act}>
      <span class="ios-row-icon">${ic(icon, 20)}</span>
      <span class="ios-row-text"><strong>${esc(label)}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}</span>
      ${ic('chevronRight', 18)}
    </button>`;
  }

  function renderProfile() {
    const authed = Boolean(state.user);
    const avatar = userAvatarUrl();
    const name = userDisplayName();
    const email = state.user?.email || '';
    const phone = state.user?.phone || '';
    const avatarHtml = avatar
      ? `<img src="${esc(avatar)}" alt="" />`
      : esc(userInitial());
    const subtitle = authed
      ? [email, phone].filter(Boolean).join(' · ') || 'Участник клуба «Лоза»'
      : 'Психологический клуб «Лоза» · войдите, чтобы сохранить прогресс';
    const until = state.access?.accessUntil && !state.access.accessForever
      ? new Date(state.access.accessUntil).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
      : '';
    const aiLimit = state.access?.capabilities?.aiWeeklyLimit;
    const aiUsed = state.aiUsage?.used ?? 0;
    const aiLine = aiLimit == null
      ? 'AI без ограничений'
      : `AI: ${aiUsed} / ${aiLimit} за неделю`;
    const accessLine = state.access?.accessForever
      ? `${tierLabel(currentTier())} · бессрочно`
      : until
        ? `${tierLabel(currentTier())} · до ${until}`
        : `${tierLabel(currentTier())} · ${aiLine}`;

    const planCards = (state.plans || []).map((plan) => planCardHtml(plan)).join('');
    const avatarFace = `<span class="profile-ios-avatar${avatar ? ' has-photo' : ''}">${avatarHtml}</span>`;
    const avatarBlock = authed
      ? `<button type="button" class="profile-avatar-wrap" id="profile-avatar-pick" aria-label="Поставить своё фото">${avatarFace}<span class="profile-avatar-badge" aria-hidden="true">${ic('imagePlus', 14)}</span></button>`
      : `<div class="profile-avatar-wrap">${avatarFace}</div>`;
    const resetLabel = state.user?.yandexAvatarUrl ? 'Вернуть фото из Яндекса' : 'Убрать своё фото';

    return `<div class="profile-ios">
      <section class="profile-ios-hero">
        <div class="profile-ios-top">
          ${avatarBlock}
          <div class="profile-ios-identity">
            <h1>${esc(name)}</h1>
            ${authed ? '<button type="button" class="profile-avatar-reset" id="profile-name-edit">Изменить имя</button>' : ''}
            ${authed && hasCustomName() ? '<button type="button" class="profile-avatar-reset" data-profile-action="name-reset">Вернуть имя из Яндекса</button>' : ''}
            <p>${esc(subtitle)}</p>
            <p class="profile-access-line">${esc(accessLine)}</p>
            ${authed ? `<p class="profile-avatar-note" id="profile-avatar-status">Нажмите на фото, чтобы поставить своё</p>` : ''}
            ${authed && hasCustomAvatar() ? `<button type="button" class="profile-avatar-reset" data-profile-action="avatar-reset">${esc(resetLabel)}</button>` : ''}
          </div>
        </div>
        ${authed ? `<form class="profile-name-form" id="profile-name-form" hidden>
          <input id="profile-name-input" maxlength="40" value="${esc(name)}" autocomplete="name" enterkeyhint="done" aria-label="Имя в клубе" />
          <button type="submit">Сохранить</button>
          <button type="button" class="profile-name-cancel" id="profile-name-cancel">Отмена</button>
          <p class="profile-avatar-note" id="profile-name-status" hidden></p>
        </form>` : ''}
      </section>
      ${authed ? '<input type="file" id="profile-avatar-file" accept="image/*" hidden />' : ''}

      <div class="profile-ios-aside">
        <div class="ios-group">
          <div class="ios-group-title">Подписка</div>
          <div class="plan-grid profile-plan-grid">${planCards || '<p class="ios-footnote">Тарифы загрузятся после обновления.</p>'}</div>
          <p class="ios-footnote" id="profile-pay-status">${esc(paymentCheckoutNote())}</p>
        </div>
        <div class="ios-group">
          <div class="ios-group-title">Быстрый доступ</div>
          <div class="ios-list">
            ${iosRow('media', 'Медиатека', 'Подкасты, эфиры и киноклуб', 'media')}
            ${iosRow('chat', 'Чаты клуба', 'Общий чат и лента объявлений', 'chat')}
            ${iosRow('ai', 'ИИ-наставник', 'Короткие ориентиры по ситуации', 'ai')}
          </div>
        </div>
      </div>

      <div class="profile-ios-main">
        <div class="ios-group">
          <div class="ios-group-title">О клубе</div>
          <div class="ios-list">
            ${iosRow('shieldCheck', 'О «Лозе»', 'Бережная поддержка родителей подростков', 'about')}
            ${iosRow('feed', 'Лента клуба', 'Заметки и короткие разборы', 'feed')}
            ${iosRow('messageCircle', 'Служба заботы', 'Оплата, срок и отключение подписки', 'care')}
          </div>
        </div>
        ${authed ? `<div class="ios-group">
          <div class="ios-group-title">Аккаунт</div>
          <div class="ios-list">
            ${iosRow('logOut', 'Выйти', 'Завершить сессию на этом устройстве', 'logout')}
            ${iosRow('trash', 'Удалить аккаунт', 'Без возможности восстановления', 'delete-account')}
          </div>
          <p class="ios-footnote">Вы вошли через Яндекс. Удаление аккаунта сбрасывает доступ.</p>
        </div>`
    : `<div class="ios-group">
          <button type="button" class="plan-card-buy" data-profile-action="login">Войти через Яндекс</button>
          <p class="ios-footnote">Чтобы оплатить тариф и сохранить прогресс, войдите через Яндекс.</p>
        </div>`}
      </div>
    </div>`;
  }

  function renderAboutLoza() {
    return `<section class="about-loza-page">
      <header class="inner-page-header">
        <button class="inner-page-back" type="button" data-about-back aria-label="Назад">${ic('chevronLeft', 22)}</button>
        ${innerBrand('О клубе')}
        <span class="inner-page-spacer" aria-hidden="true"></span>
      </header>
      <article class="about-loza-card">
        <img class="about-loza-logo" src="${localAsset('assets/webp/new_logo.webp')}" alt="" />
        <p class="about-loza-kicker">Психологический клуб</p>
        <h1>Лоза</h1>
        <p class="about-loza-lead">Бережная опора для родителей, когда подростковый возраст становится штормом.</p>
        <p>Мы помогаем не срываться в контроль, слышать ребёнка и держать свои границы. Внутри клуба: лекции и разборы психологов, практики, киноклуб, живой чат с родителями и ИИ-наставник.</p>
        <ul class="about-loza-list">
          <li>Медиатека с подкастами, эфирами и разборами</li>
          <li>Чаты клуба и лента коротких заметок</li>
          <li>Киноклуб и общие разговоры после просмотра</li>
          <li>Поддержка команды, когда ситуация запутывается</li>
        </ul>
      </article>
    </section>`;
  }

  function bindAboutLoza(root) {
    $('[data-about-back]', root)?.addEventListener('click', () => {
      state.profileView = '';
      renderScreen();
    });
  }

  function renderCare() {
    return `<section class="about-loza-page">
      <header class="inner-page-header">
        <button class="inner-page-back" type="button" data-care-back aria-label="Назад">${ic('chevronLeft', 22)}</button>
        ${innerBrand('Служба заботы')}
        <span class="inner-page-spacer" aria-hidden="true"></span>
      </header>
      <article class="about-loza-card">
        <p class="about-loza-kicker">Если что-то с оплатой</p>
        <h1>Служба заботы</h1>
        <p class="about-loza-lead">Не успели положить деньги, нужна прежняя скидка, хотите узнать срок подписки или отключить её.</p>
        <div class="care-links">
          <a class="care-link" href="https://vk.com/write-212494761" target="_blank" rel="noopener noreferrer">Написать во ВКонтакте</a>
          <a class="care-link" href="https://t.me/lozapsybot?start=dl-178999411111ca656f77f9" target="_blank" rel="noopener noreferrer">Написать в Telegram</a>
        </div>
      </article>
    </section>`;
  }

  function bindCare(root) {
    $('[data-care-back]', root)?.addEventListener('click', () => {
      state.profileView = '';
      renderScreen();
    });
  }

  async function resetToOnboarding() {
    try {
      API.setToken('');
      localStorage.removeItem('loza_session_token');
      localStorage.removeItem('loza_onboarding_done');
    } catch {
      /* ignore */
    }
    state.user = null;
    state.authDone = false;
    state.onboardingDone = false;
    state.onboardingStep = 0;
    hideAuthScreen(false);
    syncHeaderIdentity();
    renderOnboarding();
    bindOnboarding();
    setTab('home');
  }

  async function handleLogout() {
    try { await API.logout(); } catch { /* ignore */ }
    await resetToOnboarding();
  }

  function openDeleteAccountModal() {
    $('#portal').innerHTML = `<div class="modal-backdrop paywall-backdrop" id="modal-close">
      <section class="paywall-modal glass-panel consent-modal delete-account-modal" role="dialog" aria-modal="true" onclick="event.stopPropagation()">
        <h2>Удаление аккаунта</h2>
        <p>Вы собираетесь удалить свой аккаунт в приложении «Лоза».</p>
        <p>Это действие означает:</p>
        <ul class="delete-account-list">
          <li>Отзыв вашего согласия на обработку персональных данных для целей предоставления доступа к приложению;</li>
          <li>Удаление вашего аккаунта и всех персональных данных, полученных от Яндекса (имя, фамилия, телефон, email, фотография профиля, пол);</li>
          <li>Прекращение доступа ко всем материалам, курсам, чатам и бонусам, включая платные продукты;</li>
          <li>Если у вас есть действующие оплаченные подписки или программы, их исполнение станет невозможным в связи с удалением аккаунта. Доступ к ним будет закрыт без права восстановления. Возврат денежных средств за неоказанные услуги производится в соответствии с условиями договора оферты.</li>
        </ul>
        <p><strong>Восстановление аккаунта после удаления невозможно.</strong></p>
        <p class="checkout-note" id="delete-account-status"></p>
        <div class="delete-account-actions">
          <button type="button" class="secondary-button" id="delete-account-cancel">Отмена</button>
          <button type="button" class="primary-button" id="delete-account-confirm">Удалить аккаунт</button>
        </div>
      </section>
    </div>`;
    document.body.classList.add('paywall-open');
    $('#delete-account-cancel')?.addEventListener('click', closePortal);
    $('#modal-close')?.addEventListener('click', (event) => {
      if (event.target.id === 'modal-close') closePortal();
    });
    $('#delete-account-confirm')?.addEventListener('click', async () => {
      const status = $('#delete-account-status');
      try {
        await API.deleteAccount();
        closePortal();
        await resetToOnboarding();
      } catch (error) {
        if (status) status.textContent = error instanceof Error ? error.message : 'Не удалось удалить аккаунт';
      }
    });
  }

  async function handleDeleteAccount() {
    openDeleteAccountModal();
  }

  function bindPlanBuyActions(root, statusEl) {
    $$('[data-buy-plan]', root).forEach((btn) => {
      btn.onclick = () => startCheckout(btn.dataset.buyPlan, statusEl);
    });
    $$('[data-club-remind]', root).forEach((btn) => {
      btn.onclick = () => requestClubReminder(statusEl);
    });
  }

  async function prepareAvatarJpeg(file) {
    let source;
    try {
      source = await loadChatImageSource(file);
    } catch {
      throw new Error('BAD_IMAGE');
    }
    const side = Math.min(source.width, source.height);
    if (!side) {
      if (source.bitmap?.close) source.bitmap.close();
      throw new Error('BAD_IMAGE');
    }
    const sx = Math.round((source.width - side) / 2);
    const sy = Math.round((source.height - side) / 2);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    canvas.getContext('2d').drawImage(source.bitmap, sx, sy, side, side, 0, 0, 512, 512);
    if (source.bitmap?.close) source.bitmap.close();
    const blob = await canvasToBlob(canvas, 0.86);
    if (!blob) throw new Error('BAD_IMAGE');
    return new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
  }

  function avatarErrorText(error) {
    const code = String(error?.message || '');
    if (code === 'BAD_IMAGE' || code === 'UNSUPPORTED_IMAGE_TYPE') {
      return 'Это фото не открылось. Выберите jpeg или png.';
    }
    if (code === 'IMAGE_TOO_LARGE') return 'Фото слишком большое.';
    if (code === 'AVATAR_RATE_LIMITED') return 'Слишком много смен подряд. Подождите немного.';
    return 'Не удалось сохранить фото';
  }

  function bindProfile(root) {
    bindPlanBuyActions(root, $('#profile-pay-status', root));
    const pick = $('#profile-avatar-pick', root);
    const fileInput = $('#profile-avatar-file', root);
    pick?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      const status = $('#profile-avatar-status', root);
      if (status) status.textContent = 'Сохраняем фото…';
      pick.disabled = true;
      try {
        const jpeg = await prepareAvatarJpeg(file);
        const data = await API.uploadAvatar(jpeg);
        if (data.user) applyOwnAvatar(data.user);
        syncHeaderIdentity();
        renderScreen();
      } catch (error) {
        if (status) status.textContent = avatarErrorText(error);
        pick.disabled = false;
      }
    });
    $('#profile-name-edit', root)?.addEventListener('click', () => {
      const form = $('#profile-name-form', root);
      const edit = $('#profile-name-edit', root);
      if (form) form.hidden = false;
      if (edit) edit.hidden = true;
      const input = $('#profile-name-input', root);
      input?.focus();
      input?.select();
    });
    $('#profile-name-cancel', root)?.addEventListener('click', () => {
      const form = $('#profile-name-form', root);
      const edit = $('#profile-name-edit', root);
      const input = $('#profile-name-input', root);
      const status = $('#profile-name-status', root);
      if (input) input.value = userDisplayName();
      if (status) status.hidden = true;
      if (form) form.hidden = true;
      if (edit) edit.hidden = false;
    });
    $('#profile-name-form', root)?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const input = $('#profile-name-input', root);
      const status = $('#profile-name-status', root);
      if (status) {
        status.hidden = false;
        status.textContent = 'Сохраняем имя…';
      }
      try {
        const data = await API.saveName(input?.value || '');
        if (data.user) applyOwnAvatar(data.user);
        syncHeaderIdentity();
        renderScreen();
      } catch (error) {
        if (status) {
          status.textContent = String(error?.message) === 'NAME_INVALID'
            ? 'Имя: от 2 до 40 букв. Можно пробел и дефис.'
            : 'Не удалось сохранить имя';
        }
      }
    });
    $$('[data-profile-action]', root).forEach((btn) => {
      btn.onclick = () => {
        const action = btn.dataset.profileAction;
        if (action === 'login') {
          showAuthScreen();
          return;
        }
        if (action === 'about') {
          state.profileView = 'about';
          renderScreen();
          return;
        }
        if (action === 'care' || action === 'support') {
          state.profileView = 'care';
          renderScreen();
          return;
        }
        if (action === 'logout') {
          handleLogout();
          return;
        }
        if (action === 'delete-account') {
          handleDeleteAccount();
          return;
        }
        if (action === 'name-reset') {
          const status = $('#profile-name-status', root);
          btn.disabled = true;
          if (status) {
            status.hidden = false;
            status.textContent = 'Возвращаем имя…';
          }
          API.resetName().then((data) => {
            if (data.user) applyOwnAvatar(data.user);
            syncHeaderIdentity();
            renderScreen();
          }).catch(() => {
            if (status) status.textContent = 'Не удалось вернуть имя';
            btn.disabled = false;
          });
          return;
        }
        if (action === 'avatar-reset') {
          const status = $('#profile-avatar-status', root);
          btn.disabled = true;
          if (status) status.textContent = 'Возвращаем фото…';
          API.resetAvatar().then((data) => {
            if (data.user) applyOwnAvatar(data.user);
            syncHeaderIdentity();
            renderScreen();
          }).catch(() => {
            if (status) status.textContent = 'Не удалось вернуть фото';
            btn.disabled = false;
          });
          return;
        }
        if (['home', 'feed', 'media', 'chat', 'movies', 'ai'].includes(action)) {
          setTab(action);
        }
      };
    });
  }

  function closePortal() {
    document.body.classList.remove('paywall-open', 'rules-open');
    document.documentElement.classList.remove('chat-no-select');
    document.body.classList.remove('chat-no-select');
    while (chatSelectionLock > 0) unlockChatSelection();
    $('#portal').innerHTML = '';
  }
  function bindModalClose() {
    $('#modal-close')?.addEventListener('click', (event) => {
      if (event.target.id === 'modal-close') closePortal();
    });
    $('#modal-x')?.addEventListener('click', closePortal);
  }

  async function loadContent() {
    try {
      const data = await API.content();
      const sections = Array.isArray(data.sections)
        ? data.sections
          .filter((section) => section.slug && section.title)
          .map((section) => ({
            id: section.slug,
            title: M.cleanDisplayText(section.title),
            description: M.cleanDisplayText(section.description || ''),
          }))
        : [];
      const apiItems = Array.isArray(data.entries)
        ? data.entries
          .filter((entry) => entry.slug && entry.title)
          .map((entry) => {
            const kind = entry.type === 'VIDEO' ? 'video' : entry.type === 'AUDIO' ? 'audio' : 'text';
            const fallback = LIBRARY.items.find((item) => item.id === entry.slug) || {};
            const meta = entry.questionNumber
              ? `Вопрос ${entry.questionNumber} · ${kind === 'video' ? 'Видео' : kind === 'audio' ? 'Аудио' : 'Текст'}`
              : entry.category || fallback.meta || '';

            // The API supplies the latest text.  The generated React catalog
            // supplies media URLs for legacy entries that the API does not yet have.
            return {
              ...fallback,
              id: entry.slug,
              sectionId: entry.section?.slug || fallback.sectionId || '',
              title: M.cleanDisplayText(entry.title),
              meta,
              kind,
              duration: entry.duration || fallback.duration || meta,
              description: entry.summary || fallback.description || '',
              questionNumber: entry.questionNumber || fallback.questionNumber,
              transcript: entry.transcript || entry.body || fallback.transcript,
              mediaUrl: entry.mediaUrl || fallback.mediaUrl,
              audioAssetPath: entry.audioAssetPath || fallback.audioAssetPath,
              poster: entry.coverUrl || fallback.poster || '',
              locked: Boolean(entry.locked),
              requiredTier: entry.requiredTier || null,
            };
          })
        : [];

      if (data.access) state.access = data.access;
      if (sections.length) {
        state.librarySections = sections.map((section) => ({
          ...section,
          title: SECTION_TITLE_OVERRIDES[section.id] || section.title,
        }));
      }
      if (apiItems.length) {
        state.libraryItems = apiItems;
        state.libraryFromApi = true;
      }
      mergeMoviesIntoLibrary();
      noteShelf('media');
    } catch {
      // The full generated React catalog remains available offline.
      mergeMoviesIntoLibrary();
    }
  }

  function contentFingerprint(items) {
    return (items || []).map((item) => `${item.id}:${item.title}:${item.mediaUrl || ''}:${item.sectionId}:${item.locked ? 1 : 0}`).join('|');
  }

  function ensureMediaPolling() {
    if (state.mediaPollTimer) return;
    state.mediaPollTimer = window.setInterval(() => {
      if (document.hidden) return;
      refreshMediaFromServer();
    }, 8000);
  }

  function refreshMediaFromServer() {
    const before = contentFingerprint(state.libraryItems);
    return loadContent().then(() => {
      if (state.tab === 'media' && contentFingerprint(state.libraryItems) !== before) renderScreen();
    });
  }

  function feedFingerprint(posts) {
    // Only structural changes should trigger a full feed rebuild. Volatile
    // counters (likes/comments) update in place, so they stay out of the
    // fingerprint — otherwise the whole feed re-renders every poll and the
    // images visibly flicker.
    return (posts || []).map((post) => `${post.id}:${post.body}:${post.imageUrl || ''}:${post.videoUrl || ''}`).join('|');
  }

  async function loadFeed() {
    if (state.feedLoadPromise) return state.feedLoadPromise;
    state.feedLoading = true;
    state.feedLoadPromise = (async () => {
      try {
        const data = await API.feed();
        if (!Array.isArray(data.posts)) throw new Error('Feed response is invalid');
        state.feedPosts = data.posts.map((p) => {
          const rawRole = p.author?.role || p.authorRole || '';
          return {
            id: p.id,
            authorName: 'Лоза',
            authorRole: roleLabel(rawRole),
            createdAt: p.createdAt,
            body: p.body || '',
            imageUrl: p.imageUrl,
            videoUrl: p.videoUrl || '',
            title: p.title || '',
            liked: Boolean(p.liked),
            likes: p.likes || p._count?.reactions || 0,
            comments: p.comments || p._count?.comments || 0,
          };
        });
        state.feedPosts.forEach((post) => {
          state.feedLikes[post.id] = Boolean(post.liked);
        });
        state.feedError = false;
        state.feedLoaded = true;
        noteShelf('feed');
      } catch {
        state.feedError = true;
        state.feedLoaded = true;
      } finally {
        state.feedLoading = false;
        state.feedLoadPromise = null;
      }
    })();
    return state.feedLoadPromise;
  }

  function ensureFeedPolling() {
    if (state.feedPollTimer) return;
    state.feedPollTimer = window.setInterval(() => {
      if (document.hidden) return;
      const before = feedFingerprint(state.feedPosts);
      loadFeed().then(() => {
        if (state.tab === 'feed' && feedFingerprint(state.feedPosts) !== before) renderScreen();
      });
    }, 8000);
  }

  function bindVisibilityRefresh() {
    if (state.visibilityBound) return;
    state.visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      refreshMediaFromServer();
      const before = feedFingerprint(state.feedPosts);
      loadFeed().then(() => {
        if (state.tab === 'feed' && feedFingerprint(state.feedPosts) !== before) renderScreen();
      });
    });
  }

  function normalizeChatMessage(message) {
    const authorId = message.author?.id || message.authorId;
    const mine = Boolean(
      message.mine
      || state.myChatMessageIds.has(message.id)
      || (currentChatUserId() && authorId === currentChatUserId()),
    );
    if (mine) rememberMyChatMessage(message.id);
    return {
      ...message,
      authorId,
      authorName: message.author?.name || message.authorName || 'Участник клуба',
      replyTo: message.replyTo || null,
      reactions: message.reactions || [],
      attachments: message.attachments || [],
      seenByOthers: Boolean(message.seenByOthers),
      mentions: message.mentions || [],
      isPinned: Boolean(message.isPinned),
      mine,
    };
  }

  async function loadChatRooms() {
    const pendingByRoom = new Map();
    const olderByRoom = new Map();
    state.chatRooms.forEach((room) => {
      const pending = (room.messages || []).filter((message) => message.pending || message.failed);
      if (pending.length) pendingByRoom.set(room.id, pending);
      olderByRoom.set(room.id, room.messages || []);
    });
    try {
      const data = await API.chatRooms();
      if (data.access) state.access = data.access;
      state.chatRooms = lockChatRoomsForViewer((data.rooms || [])).filter((room) => {
        if (room.slug !== 'posts') return true;
        return Boolean(state.user) || isStaffUser();
      }).map((room) => {
        const incoming = (room.messages || []).map(normalizeChatMessage);
        const prev = olderByRoom.get(room.id) || [];
        const byId = new Map();
        // Keep already-loaded older history across refreshes that only return the tail.
        prev.forEach((message) => {
          if (!message.pending && !message.failed) byId.set(message.id, message);
        });
        incoming.forEach((message) => byId.set(message.id, { ...byId.get(message.id), ...message }));
        if (room.locked) byId.clear();
        const messages = [...byId.values()].sort(
          (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0),
        );

        if (room.lastReadMessageId) {
          // The server remembers where this person stopped, on every device.
          // Prefer its timestamp: the message itself may be older than the page we loaded.
          const readMsg = messages.find((item) => item.id === room.lastReadMessageId)
            || incoming.find((item) => item.id === room.lastReadMessageId);
          const at = room.lastReadAt
            ? new Date(room.lastReadAt).getTime()
            : new Date(readMsg?.createdAt || 0).getTime();
          if (at) {
            const current = state.chatReads[room.id];
            if (!current || current.at < at) {
              state.chatReads[room.id] = { id: room.lastReadMessageId, at };
            }
          }
        }

        return {
          ...room,
          serverUnreadCount: room.unreadCount || 0,
          hasMore: Boolean(room.hasMore),
          pinned: (room.pinned || []).map(normalizeChatMessage),
          messages,
        };
      });
      persistChatReads();
      syncUnreadBadges();
      state.chatRoomsLoaded = true;

      pendingByRoom.forEach((pending, roomId) => {
        const room = state.chatRooms.find((item) => item.id === roomId);
        if (!room || room.locked) return;
        const stillInFlight = pending.filter((p) => !room.messages.some((m) => (
          !m.pending
          && !m.failed
          && isMyChatMessage(m)
          && (m.body || '') === (p.body || '')
          && (m.attachments || []).length === (p.attachments || []).length
          && Math.abs(new Date(m.createdAt || 0) - new Date(p.createdAt || 0)) < 120000
        )));
        room.messages = [...room.messages, ...stillInFlight];
      });
      const selected = state.chatRooms.find((item) => item.id === state.selectedRoomId);
      if (state.selectedRoomId && (!selected || selected.locked)) {
        state.selectedRoomId = '';
        state.chatView = 'rooms';
      }
      if (!state.selectedRoomId) {
        const openRoom = state.chatRooms.find((room) => !room.locked);
        if (openRoom) state.selectedRoomId = openRoom.id;
      }
      if (!state.introSeeded) {
        state.chatRooms.forEach((room) => (room.messages || []).forEach((message) => {
          if (isIntroMessage(message.body)) state.seenIntroIds.add(message.id);
        }));
        state.introSeeded = true;
      }
    } catch (error) {
      // A failed refresh must not blank the thread; keep what we already have.
      // Blocked mid-session: sign out with the same notice a fresh launch shows.
      if (String(error?.message) === 'USER_BLOCKED') loadSession();
    }
  }

  async function loadOlderChatTagMessages() {
    const roomId = state.selectedRoomId;
    if (!state.chatTag || !roomId || !state.chatTagHasMore || state.chatHistoryLoading) return;
    const oldest = (state.chatTagHits || []).find((item) => !item.pending && !item.failed);
    if (!oldest) return;
    state.chatHistoryLoading = true;
    const scroller = $('.telegram-messages');
    const prevHeight = scroller?.scrollHeight || 0;
    try {
      const data = await API.chatTaggedMessages(roomId, oldest.id, state.chatTag);
      if (state.chatTag && state.selectedRoomId === roomId) {
        const existing = new Set((state.chatTagHits || []).map((item) => item.id));
        const fresh = (data.messages || []).map(normalizeChatMessage).filter((item) => !existing.has(item.id));
        if (fresh.length) {
          state.chatTagHits = [...fresh, ...state.chatTagHits];
          renderChatLive();
          if (scroller) scroller.scrollTop = scroller.scrollHeight - prevHeight;
        }
        state.chatTagHasMore = Boolean(data.hasMore);
      }
    } catch {
      showAppToast('Не удалось подгрузить сообщения по тегу', { title: 'Чат', tone: 'warn' });
    } finally {
      state.chatHistoryLoading = false;
    }
  }

  async function loadOlderChatMessages() {
    const room = state.chatRooms.find((item) => item.id === state.selectedRoomId);
    if (!room || room.locked || !room.hasMore || state.chatHistoryLoading) return;
    if (chatBackfillRoom === room.id || chatSettling) return;
    const oldest = (room.messages || []).find((item) => !item.pending && !item.failed);
    if (!oldest) return;

    state.chatHistoryLoading = true;
    const scroller = $('.telegram-messages');
    const prevHeight = scroller?.scrollHeight || 0;
    // Swap the top hint for a spinner in place (same height, no scroll jump).
    renderChatLive();
    try {
      const data = await API.chatRoomMessages(room.id, oldest.id);
      const older = (data.messages || []).map(normalizeChatMessage);
      const existing = new Set((room.messages || []).map((item) => item.id));
      const fresh = older.filter((item) => !existing.has(item.id));
      room.hasMore = Boolean(data.hasMore);
      if (fresh.length) {
        room.messages = [...fresh, ...room.messages];
        state.chatHistoryLoading = false;
        renderChatLive();
        if (scroller) scroller.scrollTop = scroller.scrollHeight - prevHeight;
      } else {
        state.chatHistoryLoading = false;
        renderChatLive();
      }
    } catch {
      state.chatHistoryLoading = false;
      renderChatLive();
      showAppToast('Не удалось подгрузить историю', { title: 'Чат', tone: 'warn' });
    } finally {
      state.chatHistoryLoading = false;
    }
  }

  function chatStateSignature() {
    return state.chatRooms.map((room) => {
      const messages = room.messages || [];
      const tail = messages.map((message) => [
        message.id,
        chatBubbleSignature(message, isMyChatMessage(message)),
      ].join('.')).join('|');
      return `${room.id}#${messages.length}#${tail}`;
    }).join('~');
  }

  /**
   * Patch the open thread in place: only new, changed and removed bubbles touch
   * the DOM, so the composer, keyboard, images and scroll position stay put.
   * Returns false when the thread markup is not on screen yet.
   */
  function patchChatThread() {
    const scroller = $('.telegram-messages');
    const canvas = $('.telegram-messages-canvas');
    if (!scroller || !canvas) return false;

    const room = state.chatRooms.find((item) => item.id === state.selectedRoomId) || state.chatRooms[0];
    const items = chatTimelineItems(room);
    const atBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;

    const stale = new Map();
    [...canvas.children].forEach((node) => {
      const key = node.dataset?.key;
      if (key) stale.set(key, node);
      else node.remove();
    });

    const oven = document.createElement('div');
    const fresh = [];
    let cursor = null;
    let touched = false;

    items.forEach((item) => {
      let node = stale.get(item.key);
      stale.delete(item.key);
      if (node && node.dataset.sig !== item.sig) {
        oven.innerHTML = item.html;
        const next = oven.firstElementChild;
        node.replaceWith(next);
        node = next;
        fresh.push(node);
        touched = true;
      } else if (!node) {
        oven.innerHTML = item.html;
        node = oven.firstElementChild;
        fresh.push(node);
        touched = true;
      }
      const misplaced = cursor ? cursor.nextElementSibling !== node : canvas.firstElementChild !== node;
      if (misplaced) {
        if (cursor) cursor.after(node);
        else canvas.prepend(node);
      }
      cursor = node;
    });

    stale.forEach((node) => node.remove());

    if (touched) bindChatThreadInteractions(canvas);
    if (atBottom && touched) {
      scroller.scrollTop = scroller.scrollHeight;
      // Photos gain their height late; stay pinned while they decode.
      fresh.forEach((node) => $$('img', node).forEach((img) => {
        if (img.complete) return;
        img.addEventListener('load', () => {
          const stillDown = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 300;
          if (stillDown) scroller.scrollTop = scroller.scrollHeight;
        }, { once: true });
      }));
    }
    if (touched) updateChatReadFromScroll(scroller);
    return true;
  }

  function patchChatComposeSlot() {
    const slot = $('#chat-compose-slot');
    if (!slot) return;
    const sig = chatComposeSlotSignature();
    if (slot.dataset.sig === sig) return;
    slot.dataset.sig = sig;
    slot.innerHTML = `${renderChatComposeBar()}${renderChatAttachmentTray()}`;
    $('#chat-compose-cancel', slot)?.addEventListener('click', () => cancelChatCompose());
    $$('[data-attach-remove]', slot).forEach((b) => {
      b.onclick = () => removeChatAttachment(b.dataset.attachRemove);
    });

    const draft = $('#chat-draft');
    if (draft) {
      draft.placeholder = state.chatCompose?.mode === 'edit' ? 'Изменить сообщение' : 'Сообщение';
      if (state.chatCompose?.mode === 'edit' && state.chatCompose.body && !draft.value) {
        draft.value = state.chatCompose.body;
        resizeChatDraft(draft);
      }
    }
  }

  /** Refresh room previews without rebuilding the list buttons. */
  function patchChatRoomPreviews() {
    syncUnreadBadges();
    const list = $('.telegram-room-list');
    if (!list) return;
    $$('[data-room]', list).forEach((button) => {
      const room = state.chatRooms.find((item) => item.id === button.dataset.room);
      if (!room) return;
      const last = room.messages?.[room.messages.length - 1];
      const preview = room.locked
        ? 'Доступно в тарифе «Клуб»'
        : (last ? chatMessagePreview(last) : (room.description || 'Пока нет сообщений'));
      const previewEl = button.querySelector('.telegram-room-copy small');
      if (previewEl && previewEl.textContent !== preview) previewEl.textContent = preview;
      const timeEl = button.querySelector('time');
      const time = !room.locked && last ? formatBubbleTime(last.createdAt) : '';
      if (timeEl && timeEl.textContent !== time) timeEl.textContent = time;

      const side = button.querySelector('.telegram-room-side');
      if (side) {
        const count = roomUnreadCount(room);
        const label = count > 99 ? '99+' : String(count);
        const badge = side.querySelector('.chat-unread-badge');
        if (!count) badge?.remove();
        else if (badge) { if (badge.textContent !== label) badge.textContent = label; }
        else side.insertAdjacentHTML('beforeend', `<span class="chat-unread-badge">${label}</span>`);
      }
    });
  }

  /** Re-render the chat without losing the draft, focus or scroll position. */
  function renderChatLive() {
    if (state.tab !== 'chat') return;
    if (patchChatThread()) {
      patchChatComposeSlot();
      patchChatRoomPreviews();
      updateChatJumps();
      return;
    }
    renderChatFull();
  }

  function renderChatFull() {
    if (state.tab !== 'chat') return;
    const draftEl = $('#chat-draft');
    const draft = draftEl ? draftEl.value : null;
    const hadFocus = Boolean(draftEl && document.activeElement === draftEl);
    const selectionStart = draftEl?.selectionStart ?? null;
    const listEl = $('.telegram-messages');
    const prevScroll = listEl ? listEl.scrollTop : 0;
    const atBottom = listEl
      ? listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 90
      : true;

    renderScreen();

    const nextDraft = $('#chat-draft');
    if (nextDraft && draft !== null) {
      nextDraft.value = draft;
      resizeChatDraft(nextDraft);
      if (hadFocus) {
        nextDraft.focus();
        if (selectionStart !== null) {
          try { nextDraft.setSelectionRange(selectionStart, selectionStart); } catch { /* ignore */ }
        }
      }
    }
    const nextList = $('.telegram-messages');
    if (nextList) nextList.scrollTop = atBottom ? nextList.scrollHeight : prevScroll;
    updateChatJumps(nextList);
    syncChatMentionSheet();
  }

  function applyChatEvent(payload) {
    if (payload.type === 'typing') {
      if (!payload.userId || payload.userId === currentChatUserId()) return false;
      state.chatTyping = {
        roomId: payload.roomId,
        authorName: firstName(payload.authorName || 'Участник'),
        until: Date.now() + 3200,
      };
      patchChatHeaderSubtitle();
      window.setTimeout(() => {
        if (state.chatTyping && state.chatTyping.until <= Date.now()) {
          state.chatTyping = null;
          patchChatHeaderSubtitle();
        }
      }, 3300);
      return false;
    }

    if (payload.type === 'read') {
      const room = state.chatRooms.find((item) => item.id === payload.roomId);
      if (!room || !payload.messageId) return false;
      const stamp = new Date(payload.at || 0).getTime();
      let changed = false;
      (room.messages || []).forEach((message) => {
        if (!isMyChatMessage(message) || message.seenByOthers) return;
        if (payload.userId && payload.userId === message.authorId) return;
        if (stamp && new Date(message.createdAt || 0).getTime() <= stamp) {
          message.seenByOthers = true;
          changed = true;
        } else if (message.id === payload.messageId) {
          message.seenByOthers = true;
          changed = true;
        }
      });
      return changed;
    }

    const room = state.chatRooms.find((item) => item.id === payload.roomId);
    if (!room || room.locked || !hasClubAccess()) return false;
    if (payload.type === 'deleted') {
      const before = room.messages.length;
      room.messages = room.messages.filter((message) => message.id !== payload.messageId);
      if (state.chatCompose?.messageId === payload.messageId) clearChatCompose();
      room.pinned = (room.pinned || []).filter((message) => message.id !== payload.messageId);
      return room.messages.length !== before;
    }
    if (payload.message) {
      upsertChatMessageLocal(payload.message, { trustMine: false });
      if (payload.message.isPinned) {
        room.pinned = [
          normalizeChatMessage(payload.message),
          ...(room.pinned || []).filter((item) => item.id !== payload.message.id),
        ].slice(0, 3);
      } else {
        room.pinned = (room.pinned || []).filter((item) => item.id !== payload.message.id);
      }
      // Incoming message for another room bumps the unread badge immediately.
      if (
        !isMyChatMessage(payload.message)
        && !(state.tab === 'chat' && state.chatView === 'thread' && state.selectedRoomId === room.id)
      ) {
        room.serverUnreadCount = (room.serverUnreadCount || 0) + 1;
      }
      return true;
    }
    return false;
  }

  function firstName(name) {
    return String(name || 'Участник').trim().split(/\s+/)[0] || 'Участник';
  }

  function patchChatHeaderSubtitle() {
    const el = $('.telegram-header-pill span');
    const room = state.chatRooms.find((item) => item.id === state.selectedRoomId);
    if (el) el.textContent = chatHeaderSubtitle(room);
  }

  async function pollChatRooms({ force = false } = {}) {
    if (state.chatPollBusy) return;
    if (!force && state.chatStreamReady) return;
    state.chatPollBusy = true;
    const before = chatStateSignature();
    try {
      await loadChatRooms();
      if (chatStateSignature() !== before) renderChatLive();
    } catch {
      /* keep the previous state, next tick retries */
    } finally {
      state.chatPollBusy = false;
    }
  }

  const CHAT_STREAM_STALE_MS = 50000;

  /**
   * Watchdog + fallback poll on one timer: fast polling while the stream is
   * down, a slow reconcile while it is alive, and a reconnect when the socket
   * goes quiet (mobile proxies often kill SSE without firing an error).
   */
  function ensureChatPolling() {
    if (state.chatPollTimer) return;
    state.chatPollTimer = window.setInterval(() => {
      if (document.hidden) return;
      // Locked rooms carry no messages: nothing to refresh until the club opens.
      if (!hasClubAccess()) return;
      state.chatPollTick += 1;
      if (!state.chatStreamReady) {
        pollChatRooms();
        return;
      }
      if (Date.now() - state.chatStreamSeenAt > CHAT_STREAM_STALE_MS) {
        restartChatStream();
        return;
      }
      if (state.chatPollTick % 8 === 0) pollChatRooms({ force: true });
    }, 4000);
  }

  function restartChatStream() {
    try { state.chatStream?.close(); } catch { /* ignore */ }
    state.chatStream = null;
    state.chatStreamReady = false;
    startChatStream();
  }

  function startChatStream() {
    if (!hasClubAccess()) {
      try { state.chatStream?.close(); } catch { /* ignore */ }
      state.chatStream = null;
      state.chatStreamReady = false;
      ensureChatPolling();
      return;
    }
    if (state.chatStream || !window.EventSource) {
      ensureChatPolling();
      return;
    }
    ensureChatPolling();

    let stream;
    try {
      stream = new EventSource(API.chatStreamUrl(), { withCredentials: true });
    } catch {
      state.chatStreamReady = false;
      return;
    }

    const noteAlive = () => { state.chatStreamSeenAt = Date.now(); };

    state.chatStreamStatus = 'connecting';
    patchChatHeaderSubtitle();

    stream.addEventListener('ready', () => {
      state.chatStreamReady = true;
      state.chatStreamRetry = 0;
      state.chatStreamStatus = 'live';
      noteAlive();
      patchChatHeaderSubtitle();
      // A dropped stream may have missed events while offline.
      pollChatRooms({ force: true });
    });

    stream.addEventListener('ping', noteAlive);
    stream.addEventListener('message', noteAlive);

    stream.addEventListener('chat.message', (event) => {
      noteAlive();
      state.chatStreamStatus = 'live';
      try {
        const payload = JSON.parse(event.data);
        if (applyChatEvent(payload)) renderChatLive();
      } catch {
        // Ignore malformed stream events; polling will recover state.
      }
    });

    stream.onerror = () => {
      stream.close();
      if (state.chatStream === stream) state.chatStream = null;
      state.chatStreamReady = false;
      state.chatStreamStatus = 'offline';
      patchChatHeaderSubtitle();
      state.chatStreamRetry = Math.min((state.chatStreamRetry || 0) + 1, 6);
      window.setTimeout(startChatStream, 1000 * state.chatStreamRetry);
    };

    state.chatStream = stream;
  }

  function bindChatLiveRefresh() {
    const wake = () => {
      if (document.hidden) return;
      pollChatRooms({ force: true });
      if (!state.chatStream) startChatStream();
      else if (Date.now() - state.chatStreamSeenAt > CHAT_STREAM_STALE_MS) restartChatStream();
      if (state.tab === 'feed') {
        const before = feedFingerprint(state.feedPosts);
        loadFeed().then(() => {
          if (state.tab === 'feed' && feedFingerprint(state.feedPosts) !== before) renderScreen();
        });
      }
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    window.addEventListener('pageshow', wake);
  }

  function captureAuthFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token');
      const auth = params.get('auth');
      if (token && API && typeof API.setToken === 'function') {
        API.setToken(token);
      }
      if (token || auth === 'yandex_ok' || auth === 'failed' || auth === 'no_email') {
        const clean = window.location.pathname + window.location.hash;
        window.history.replaceState({}, '', clean || './');
      }
      if (auth === 'failed') return { ok: false, error: 'Не удалось войти через Яндекс. Попробуйте ещё раз.' };
      if (auth === 'no_email') return { ok: false, error: 'У аккаунта Яндекса нет email. Добавьте почту и повторите вход.' };
      if (token || auth === 'yandex_ok') return { ok: true };
    } catch {
      /* ignore */
    }
    return null;
  }

  const SOURCE_CODE_RE = /^[\p{L}\p{N}_-]{2,40}$/u;

  function normalizeSourceCode(value) {
    const code = String(value || '').trim().toLowerCase();
    return SOURCE_CODE_RE.test(code) ? code : '';
  }

  // First tagged visit wins and is kept until the user signs in; the claim
  // call then pins the code to the account server-side (idempotent).
  function captureSourceFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const code = normalizeSourceCode(params.get('src') || params.get('ref'));
      if (!code) return;
      if (!localStorage.getItem('loza_src')) {
        localStorage.setItem('loza_src', code);
        try { sessionStorage.setItem('loza_src_visited', '1'); } catch { /* ignore */ }
        API.trackSourceVisit(code).catch(() => {});
      }
    } catch {
      /* ignore */
    }
  }

  function maybeClaimSource() {
    try {
      const code = localStorage.getItem('loza_src') || '';
      if (!code || !API.getToken()) return;
      if (sessionStorage.getItem('loza_src_claim') === code) return;
      sessionStorage.setItem('loza_src_claim', code);
      API.claimSource(code).catch(() => {
        try { sessionStorage.removeItem('loza_src_claim'); } catch { /* ignore */ }
      });
    } catch {
      /* ignore */
    }
  }

  function captureContentDeepLink() {
    try {
      const params = new URLSearchParams(window.location.search);
      const path = window.location.pathname || '';
      const mediaMatch = path.match(/\/m\/([^/]+)\/?$/);
      const postMatch = path.match(/\/p\/([^/]+)\/?$/);
      const media = params.get('media') || (mediaMatch ? decodeURIComponent(mediaMatch[1]) : '');
      const post = params.get('post') || (postMatch ? decodeURIComponent(postMatch[1]) : '');
      if (media) sessionStorage.setItem('loza-open-media', media);
      if (post) sessionStorage.setItem('loza-open-post', post);
    } catch {
      /* ignore */
    }
  }

  async function consumeContentDeepLink() {
    let media = '';
    let post = '';
    try {
      media = sessionStorage.getItem('loza-open-media') || '';
      post = sessionStorage.getItem('loza-open-post') || '';
      if (media) sessionStorage.removeItem('loza-open-media');
      if (post) sessionStorage.removeItem('loza-open-post');
    } catch {
      /* ignore */
    }
    if (media) {
      if (!state.libraryItems.some((item) => item.id === media)) {
        try {
          const place = await API.chatMessagePlace(media);
          if (place?.roomId && place?.id) {
            state.tab = 'chat';
            state.selectedRoomId = place.roomId;
            state.chatView = 'thread';
            state.profileView = '';
            syncPageShell('chat');
            renderNav();
            setImmersive();
            renderScreen();
            await openChatLinkJump(place.roomId, place.id);
            return;
          }
        } catch {
          /* a library id that is not loaded yet stays on the media tab */
        }
      }
      state.tab = 'media';
      state.profileView = '';
      syncPageShell('media');
      renderNav();
      setImmersive();
      if (state.libraryItems.some((item) => item.id === media)) openItem(media);
      else renderScreen();
      return;
    }
    if (post) {
      state.tab = 'feed';
      syncPageShell('feed');
      if (state.blogEnabled && !state.feedPosts.some((p) => p.id === post)) await loadBlog('post', post);
      else {
        blog.kind = 'post';
        blog.item = null;
        renderScreen();
        requestAnimationFrame(() => document.querySelector(`[data-post="${CSS.escape(post)}"]`)?.scrollIntoView());
      }
    }
  }

  function applyDeepLinkFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      const room = params.get('room');
      const media = params.get('media');
      const post = params.get('post');
      if (!tab && !room && !media && !post) return;
      if (media) state.tab = 'media';
      if (post) state.tab = 'feed';
      if (tab === 'chat' || room) {
        state.tab = 'chat';
        state.chatView = room ? 'thread' : 'rooms';
        if (room && state.chatRooms.some((item) => item.id === room)) {
          state.selectedRoomId = room;
          state.chatView = 'thread';
          prepareChatThreadEntry(room);
        }
      } else if (D.TAB_TITLES?.[tab]) {
        state.tab = tab;
      }
      const clean = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', clean || './');
      syncPageShell();
      setImmersive();
      renderNav();
      renderScreen();
    } catch {
      /* ignore */
    }
  }

  /** Notification tapped while the app is already running: no reload, just jump. */
  async function openChatFromPush(roomId) {
    if (state.tab !== 'chat') setTab('chat');
    if (state.tab !== 'chat') return; // the rules sheet took over

    if (roomId && !state.chatRooms.some((item) => item.id === roomId)) {
      await pollChatRooms({ force: true });
    }
    const room = roomId ? state.chatRooms.find((item) => item.id === roomId) : null;
    if (room && !room.locked) {
      state.selectedRoomId = room.id;
      state.chatView = 'thread';
      prepareChatThreadEntry(room.id);
    } else {
      state.chatView = 'rooms';
    }
    closePortal();
    renderNav();
    renderScreen();
    setImmersive();
    pollChatRooms({ force: true });
  }

  /**
   * A push that arrives while the app is in the foreground: an OS banner would
   * duplicate what the thread already shows, so surface a tappable in-app one.
   */
  function handleForegroundChatPush(data) {
    const roomId = data.roomId || '';
    const reading = state.tab === 'chat'
      && state.chatView === 'thread'
      && state.selectedRoomId === roomId;
    pollChatRooms({ force: true });
    if (reading) return;
    showAppToast(data.body || 'Новое сообщение', {
      title: data.title || 'Чат клуба',
      hold: 6000,
      onOpen: () => openChatFromPush(roomId),
    });
  }

  function pushLink(url) {
    try {
      return new URL(String(url || ''), window.location.origin);
    } catch {
      return null;
    }
  }

  async function openMediaFromPush(mediaId) {
    state.tab = 'media';
    state.profileView = '';
    closePortal();
    try {
      await loadContent();
    } catch {
      /* open the shelf with what is already loaded */
    }
    if (mediaId && state.libraryItems.some((item) => item.id === mediaId)) {
      openItem(mediaId);
      return;
    }
    syncPageShell('media');
    renderNav();
    renderScreen();
    setImmersive();
  }

  function bindPushDeepLinks() {
    if (!navigator.serviceWorker) return;
    navigator.serviceWorker.addEventListener('message', (event) => {
      const data = event.data;
      if (data?.type === 'loza:open-chat') {
        const target = pushLink(data.url);
        const mediaId = target?.searchParams.get('media') || '';
        if (mediaId || target?.searchParams.get('tab') === 'media') {
          openMediaFromPush(mediaId);
          return;
        }
        if (target?.searchParams.get('tab') === 'feed' || String(data.url || '').includes('tab=feed')) {
          setTab('feed');
          return;
        }
        openChatFromPush(data.roomId || '');
        return;
      }
      if (data?.type === 'loza:chat-push') handleForegroundChatPush(data);
      if (data?.tab === 'feed' || String(data?.url || '').includes('tab=feed')) {
        loadFeed().then(() => {
          if (state.tab === 'feed') renderScreen();
        });
        if (state.tab !== 'feed') {
          showAppToast(data.body || 'Новый пост в ленте', {
            title: data.title || 'Лента',
            hold: 6000,
            onOpen: () => setTab('feed'),
          });
        }
      }
    });
  }

  function legalFrameUrl(href) {
    const value = String(href || '');
    if (/consent\.html/i.test(value)) return './consent.html';
    if (/privacy\.html|politika-konfidencialnosti/i.test(value)) return './privacy.html';
    return './terms.html';
  }

  function closeLegalSheet() {
    document.getElementById('legal-sheet')?.remove();
    document.body.classList.remove('legal-open');
  }

  function openLegalSheet(href) {
    closeLegalSheet();
    const sheet = document.createElement('div');
    sheet.id = 'legal-sheet';
    sheet.className = 'legal-sheet';
    sheet.innerHTML = `<div class="legal-sheet-bar"><button type="button" id="legal-sheet-back">← Назад</button></div><iframe class="legal-sheet-frame" src="${legalFrameUrl(href)}" title="Документ"></iframe>`;
    document.body.appendChild(sheet);
    document.body.classList.add('legal-open');
    sheet.querySelector('#legal-sheet-back')?.addEventListener('click', closeLegalSheet);
  }

  function bindLegalLinks() {
    window.addEventListener('message', (event) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'loza:close-legal') closeLegalSheet();
    });
    document.addEventListener('click', (event) => {
      const link = event.target.closest?.('a[href]');
      if (!link) return;
      const href = link.getAttribute('href') || '';
      if (!/terms\.html|consent\.html|privacy\.html|politika-konfidencialnosti/i.test(href)) return;
      event.preventDefault();
      event.stopPropagation();
      openLegalSheet(href);
    }, true);
  }

  function showAuthScreen(errorText) {
    const root = $('#auth-screen');
    if (!root) return;
    root.hidden = false;
    document.body.classList.add('auth-open');
    document.body.classList.remove('onboarding-open');
    const err = $('#auth-screen-error');
    if (err) {
      if (errorText) {
        err.hidden = false;
        err.textContent = errorText;
      } else {
        err.hidden = true;
        err.textContent = '';
      }
    }
  }

  function hideAuthScreen(markDone = true) {
    const root = $('#auth-screen');
    if (root) root.hidden = true;
    document.body.classList.remove('auth-open');
    if (markDone) state.authDone = true;
    syncCompactLayout();
  }

  function syncAuthConsentButton() {
    const btn = $('#auth-yandex-btn');
    const terms = $('#auth-consent-terms');
    const privacy = $('#auth-consent-privacy');
    if (!btn || !terms || !privacy) return;
    if (btn.classList.contains('is-loading')) return;
    const allowed = terms.checked && privacy.checked;
    btn.disabled = !allowed;
    btn.setAttribute('aria-disabled', allowed ? 'false' : 'true');
  }

  function resetAuthButton() {
    const btn = $('#auth-yandex-btn');
    if (!btn) return;
    btn.classList.remove('is-loading');
    const label = btn.querySelector('span:last-child');
    if (label) label.textContent = 'Войти через Яндекс';
    syncAuthConsentButton();
  }

  function bindAuth() {
    const btn = $('#auth-yandex-btn');
    if (!btn) return;
    $('#auth-consent-terms')?.addEventListener('change', syncAuthConsentButton);
    $('#auth-consent-privacy')?.addEventListener('change', syncAuthConsentButton);
    syncAuthConsentButton();
    window.addEventListener('pageshow', resetAuthButton);
    btn.onclick = async () => {
      const terms = $('#auth-consent-terms')?.checked;
      const privacy = $('#auth-consent-privacy')?.checked;
      if (!terms || !privacy) {
        showAuthScreen('Чтобы войти, отметьте оба пункта ниже.');
        syncAuthConsentButton();
        return;
      }
      try {
        sessionStorage.setItem('loza_pending_consents', JSON.stringify({ terms: true, privacy: true }));
      } catch {
        /* ignore */
      }
      btn.classList.add('is-loading');
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
      const label = btn.querySelector('span:last-child');
      if (label) label.textContent = 'Открываем Яндекс…';
      try {
        const data = API && API.yandexAuthorize
          ? await API.yandexAuthorize(`${window.location.origin}/?auth=yandex_ok`)
          : null;
        const target = data?.redirect || (API && API.yandexLoginUrl);
        if (!target) throw new Error('NO_AUTH_URL');
        window.location.href = target;
      } catch {
        resetAuthButton();
        showAuthScreen('Не удалось открыть Яндекс. Проверьте сеть и нажмите ещё раз.');
      }
    };
  }

  async function syncPendingConsents() {
    if (!state.user) return;
    let pending = null;
    try {
      pending = JSON.parse(sessionStorage.getItem('loza_pending_consents') || 'null');
    } catch {
      pending = null;
    }
    if (pending?.terms || pending?.privacy) {
      try {
        const data = await API.acceptConsents({
          terms: Boolean(pending.terms),
          privacy: Boolean(pending.privacy),
        });
        state.user = data.user || state.user;
      } catch {
        /* show gate below */
      }
      try { sessionStorage.removeItem('loza_pending_consents'); } catch { /* ignore */ }
    }
    if (needsLegalConsents()) openLegalConsentsGate();
  }

  function isAuthorized() {
    return Boolean(API && typeof API.getToken === 'function' && API.getToken());
  }

  function renderOnboarding() {
    const root = $('#onboarding');
    const slidesHost = $('#onboarding-slides');
    const dotsHost = $('#onboarding-dots');
    const nextBtn = $('#onboarding-next');
    if (!root || !slidesHost || !dotsHost || !nextBtn) return;

    slidesHost.innerHTML = ONBOARDING_SLIDES.map((slide, i) =>
      `<div class="onboarding-slide${i === state.onboardingStep ? ' is-active' : ''}" data-step="${i}">
        <picture>
          <source media="(min-width: 981px)" srcset="${localAsset(slide.desktop)}" type="image/webp" />
          <img src="${localAsset(slide.mobile)}" alt="" decoding="async" ${i === 0 ? '' : 'loading="lazy"'} />
        </picture>
      </div>`,
    ).join('');

    dotsHost.innerHTML = ONBOARDING_SLIDES.map((_, i) =>
      `<i class="${i === state.onboardingStep ? 'is-active' : ''}"></i>`,
    ).join('');

    const isLast = state.onboardingStep >= ONBOARDING_SLIDES.length - 1;
    nextBtn.textContent = isLast ? 'Начать' : 'Далее';
    root.hidden = false;
    document.body.classList.add('onboarding-open');
  }

  function syncOnboardingStep() {
    const slides = $$('.onboarding-slide');
    const dots = $$('#onboarding-dots i');
    slides.forEach((el, i) => el.classList.toggle('is-active', i === state.onboardingStep));
    dots.forEach((el, i) => el.classList.toggle('is-active', i === state.onboardingStep));
    const nextBtn = $('#onboarding-next');
    if (nextBtn) {
      nextBtn.textContent = state.onboardingStep >= ONBOARDING_SLIDES.length - 1 ? 'Начать' : 'Далее';
    }
  }

  function markOnboardingSeen() {
    try { localStorage.setItem('loza-onboarding-done', '1'); } catch { /* ignore */ }
  }

  function hasSeenOnboarding() {
    try { return localStorage.getItem('loza-onboarding-done') === '1'; } catch { return false; }
  }

  function finishOnboarding() {
    state.onboardingDone = true;
    markOnboardingSeen();
    const root = $('#onboarding');
    if (root) root.hidden = true;
    document.body.classList.remove('onboarding-open');
    if (isAuthorized()) {
      hideAuthScreen();
      return;
    }
    showAuthScreen();
  }

  function bindOnboarding() {
    const nextBtn = $('#onboarding-next');
    if (!nextBtn) return;
    nextBtn.onclick = () => {
      if (state.onboardingStep < ONBOARDING_SLIDES.length - 1) {
        state.onboardingStep += 1;
        syncOnboardingStep();
        return;
      }
      finishOnboarding();
    };
  }

  function shouldShowOnboarding() {
    // Only first-time visitors see the slides. A returning user who got signed
    // out (or arrives via a push deep link) goes straight to the sign-in screen.
    return !isAuthorized() && !hasSeenOnboarding();
  }

  async function loadSession() {
    if (!isAuthorized()) {
      state.user = null;
      state.access = null;
      state.aiUsage = null;
      return null;
    }
    try {
      const data = await API.me();
      state.user = data.user || null;
      state.access = data.access || null;
      state.aiUsage = data.aiUsage || null;
      state.paymentProvider = data.paymentProvider || state.paymentProvider;
      if (!state.user) {
        API.setToken('');
        state.access = null;
        state.aiUsage = null;
      }
      applyMemberCopyLock();
      return state.user;
    } catch (error) {
      const blocked = String(error?.message || '') === 'USER_BLOCKED';
      API.setToken('');
      state.user = null;
      state.access = null;
      state.aiUsage = null;
      if (blocked) showAuthScreen('Этот аккаунт заблокирован. Войти в клуб нельзя.');
      return null;
    }
  }

  async function loadPublicConfig() {
    try {
      const cfg = await API.publicConfig();
      state.blogEnabled = cfg.blogEnabled === true;
      D.NAV.find((n) => n.id === 'feed').label = D.TAB_TITLES.feed = state.blogEnabled ? 'Блог' : 'Лента';
      state.plans = Array.isArray(cfg.plans) && cfg.plans.length ? cfg.plans : FALLBACK_PLANS;
      state.freeTier = cfg.freeTier || null;
      state.paymentProvider = cfg.paymentProvider || state.paymentProvider;
    } catch {
      state.plans = FALLBACK_PLANS;
    }
  }

  function hideSplash() {
    state.booting = false;
    const splash = $('#splash');
    if (!splash) return;
    splash.classList.add('splash-screen-hide');
    window.setTimeout(() => splash.remove(), 400);
  }

  function blockEdgeExit() {
    try {
      const stay = () => history.pushState({ lozaStay: 1 }, '', location.href);
      if (!history.state) stay();
      window.addEventListener('popstate', () => {
        const route = psychologistRouteFromHash();
        if (route || state.psychologistView) {
          state.psychologistView = route;
          state.tab = 'home';
          const shell = $('#page-shell');
          if (shell) shell.scrollTop = 0;
          syncPageShell('home');
          renderNav();
          renderScreen();
          setImmersive();
          return;
        }
        stay();
      });
    } catch {
      /* ignore */
    }
    if (document.querySelector('.edge-swipe-guard')) return;
    ['left', 'right'].forEach((side) => {
      const guard = document.createElement('div');
      guard.className = `edge-swipe-guard is-${side}`;
      guard.setAttribute('aria-hidden', 'true');
      const stop = (event) => event.preventDefault();
      guard.addEventListener('touchstart', stop, { passive: false });
      guard.addEventListener('touchmove', stop, { passive: false });
      document.body.appendChild(guard);
    });
  }

  async function init() {
    bindLegalLinks();
    blockEdgeExit();
    syncCompactLayout();
    window.addEventListener('pageshow', syncCompactLayout);
    window.addEventListener('resize', syncCompactLayout);
    window.addEventListener('orientationchange', syncCompactLayout);
    window.visualViewport?.addEventListener('resize', syncCompactLayout);
    captureContentDeepLink();
    captureSourceFromUrl();
    const authReturn = captureAuthFromUrl();
    bindAuth();
    await Promise.race([
      Promise.all([loadSession(), loadPublicConfig()]),
      new Promise((resolve) => window.setTimeout(resolve, 4000)),
    ]);
    await handlePaymentReturn();
    renderNav();
    setTab('home', { preservePsychologist: true });

    if (isAuthorized() && (state.user || authReturn?.ok)) {
      state.onboardingDone = true;
      state.authDone = true;
      markOnboardingSeen();
      hideAuthScreen();
      const onboarding = $('#onboarding');
      if (onboarding) onboarding.hidden = true;
    } else if (authReturn && authReturn.ok === false) {
      state.onboardingDone = true;
      showAuthScreen(authReturn.error);
    } else if (shouldShowOnboarding()) {
      renderOnboarding();
      bindOnboarding();
    } else {
      showAuthScreen();
    }

    syncHeaderIdentity();
    applyDeepLinkFromUrl();
    hideSplash();
    if (liveClubPaidNotice) {
      liveClubPaidNotice = false;
      showLiveClubPaidNotice();
    }
    if (authReturn) {
      [80, 300, 800].forEach((ms) => window.setTimeout(syncCompactLayout, ms));
    }

    Promise.all([loadContent(), loadFeed(), loadChatRooms()])
      .then(() => {
        startChatStream();
        ensureFeedPolling();
        ensureMediaPolling();
        bindChatLiveRefresh();
        bindVisibilityRefresh();
        bindPushDeepLinks();
        syncPushEndpoint();
        if (isAuthorized() && state.user) {
          syncPendingConsents();
          maybeClaimSource();
        }
        renderScreen();
        consumeContentDeepLink();
      })
      .catch(() => {
        startChatStream();
        ensureFeedPolling();
        ensureMediaPolling();
        bindChatLiveRefresh();
        bindVisibilityRefresh();
        bindPushDeepLinks();
        consumeContentDeepLink();
      });

    if ('serviceWorker' in navigator) {
      const version = window.LOZA_ASSET_VERSION || "141";
      navigator.serviceWorker.register(`./sw.js?v=${version}`, { scope: './', updateViaCache: 'none' })
        .then((reg) => {
          reg.update();
          if (reg.waiting) reg.waiting.postMessage({ type: 'loza:skip-waiting' });
        })
        .catch(() => {});
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type !== 'loza:sw-updated') return;
        const key = `loza-reloaded-${version}`;
        try {
          if (sessionStorage.getItem(key)) return;
          sessionStorage.setItem(key, '1');
        } catch { /* ignore */ }
        location.reload();
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
