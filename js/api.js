/* global window */
(function () {
  const TOKEN_KEY = 'loza_session_token';
  const GUEST_KEY = 'loza_chat_guest_id';

  function normalizeApiUrl(raw) {
    let url = String(raw || '').trim();
    if (!url) return '';
    if (!/^https?:\/\//i.test(url)) url = `https://${url.replace(/^\/+/, '')}`;
    url = url.replace(/\/+$/, '');
    if (!/\/api$/i.test(url)) url = `${url}/api`;
    return url;
  }

  const API_URL = normalizeApiUrl(window.__LOZA_API_URL__) || 'https://api.lozapsy.help/api';
  const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch {
      return '';
    }
  }

  function setToken(token) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  }

  function getGuestId() {
    try {
      let value = localStorage.getItem(GUEST_KEY);
      if (!value) {
        value = globalThis.crypto?.randomUUID?.()
          || `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        localStorage.setItem(GUEST_KEY, value);
      }
      return value;
    } catch {
      return `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
  }

  async function request(path, init) {
    const ctrl = new AbortController();
    const timeoutMs = Number(init && init.timeout) || 12000;
    const fetchInit = { ...(init || {}) };
    delete fetchInit.timeout;
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const response = await fetch(`${API_URL}${path}`, {
        cache: 'no-store',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          Pragma: 'no-cache',
          ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
          ...(fetchInit.headers || {}),
        },
        ...fetchInit,
        signal: fetchInit.signal || ctrl.signal,
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || `API ${response.status}`);
      }
      return response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  window.LOZA_API = {
    API_URL,
    API_ORIGIN,
    shareMediaUrl: (id) => `${window.location.origin}/m/${encodeURIComponent(id)}/?t=2`,
    sharePostUrl: (id) => `${window.location.origin}/p/${encodeURIComponent(id)}/?t=2`,
    yandexLoginUrl: `${API_ORIGIN}/api/auth/yandex?returnTo=${encodeURIComponent(`${window.location.origin}/?auth=yandex_ok`)}`,
    yandexAuthorize: (returnTo) => {
      const back = returnTo || `${window.location.origin}/?auth=yandex_ok`;
      return request(`/auth/yandex?format=json&returnTo=${encodeURIComponent(back)}`);
    },
    getToken,
    setToken,
    getGuestId,
    me: () => request('/me'),
    uploadAvatar: async (file) => {
      const form = new FormData();
      form.append('file', file);
      const response = await fetch(`${API_URL}/me/avatar`, {
        method: 'POST',
        cache: 'no-store',
        credentials: 'include',
        headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {},
        body: form,
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || `API ${response.status}`);
      }
      return response.json();
    },
    resetAvatar: () => request('/me/avatar', { method: 'DELETE' }),
    saveName: (name) => request('/me/name', { method: 'PATCH', body: JSON.stringify({ name }) }),
    resetName: () => request('/me/name', { method: 'DELETE' }),
    acceptConsents: (payload) =>
      request('/me/consents', { method: 'PATCH', body: JSON.stringify(payload) }),
    logout: () => request('/auth/logout', { method: 'POST', body: '{}' }),
    deleteAccount: () => request('/me', { method: 'DELETE' }),
    trackSourceVisit: (code) => request('/source/visit', { method: 'POST', body: JSON.stringify({ code }) }),
    claimSource: (code) => request('/source/claim', { method: 'POST', body: JSON.stringify({ code }) }),
    publicConfig: () => request('/config/public'),
    content: () => request('/content', { timeout: 30000 }),
    feedComments: (postId) => request(`/feed/${postId}/comments`),
    liveClubSessions: () => request('/live-club/sessions'),
    liveClubBook: (data) =>
      request('/live-club/book', { method: 'POST', body: JSON.stringify(data) }),
    feed: () => request('/feed'),
    blog: (kind) => request(`/blog?kind=${encodeURIComponent(kind)}`),
    blogItem: (id) => request(`/blog/${encodeURIComponent(id)}`),
    likePost: (postId) =>
      request(`/feed/${postId}/like`, { method: 'POST', body: '{}' }),
    addFeedComment: (postId, body, parentId) =>
      request(`/feed/${postId}/comments`, { method: 'POST', body: JSON.stringify({ body, ...(parentId ? { parentId } : {}) }) }),
    editFeedComment: (commentId, body) =>
      request(`/feed/comments/${encodeURIComponent(commentId)}`, { method: 'PATCH', body: JSON.stringify({ body }) }),
    chatRooms: () => request(`/chat/rooms?guestId=${encodeURIComponent(getGuestId())}`),
    chatRoomMessages: (roomId, before, limit) => {
      const params = new URLSearchParams({ guestId: getGuestId() });
      if (before) params.set('before', before);
      if (limit) params.set('limit', String(limit));
      return request(`/chat/rooms/${roomId}/messages?${params.toString()}`);
    },
    chatTaggedMessages: (roomId, before, tag) => {
      const params = new URLSearchParams({ guestId: getGuestId(), tag: String(tag || ''), limit: '80' });
      if (before) params.set('before', before);
      return request(`/chat/rooms/${roomId}/messages?${params.toString()}`);
    },
    chatSearchMessages: (roomId, query) => {
      const params = new URLSearchParams({
        guestId: getGuestId(),
        q: String(query || ''),
        limit: '80',
      });
      return request(`/chat/rooms/${roomId}/messages?${params.toString()}`);
    },
    chatMessagesAround: (roomId, messageId) => {
      const params = new URLSearchParams({
        guestId: getGuestId(),
        around: String(messageId || ''),
      });
      return request(`/chat/rooms/${roomId}/messages?${params.toString()}`);
    },
    chatMessagePlace: (messageId) => {
      const params = new URLSearchParams({ guestId: getGuestId() });
      return request(`/chat/messages/${encodeURIComponent(messageId)}/place?${params.toString()}`);
    },
    chatMessagesOnDay: (roomId, day) => {
      const params = new URLSearchParams({
        guestId: getGuestId(),
        on: String(day || ''),
        offset: String(new Date().getTimezoneOffset()),
      });
      return request(`/chat/rooms/${roomId}/messages?${params.toString()}`);
    },
    chatMessageDays: (roomId, month) => {
      const params = new URLSearchParams({
        guestId: getGuestId(),
        days: String(month || ''),
        offset: String(new Date().getTimezoneOffset()),
      });
      return request(`/chat/rooms/${roomId}/messages?${params.toString()}`);
    },
    markChatRead: (roomId, messageId) =>
      request(`/chat/rooms/${roomId}/read`, {
        method: 'POST',
        body: JSON.stringify({ messageId, guestId: getGuestId() }),
      }),
    chatTyping: (roomId) =>
      request(`/chat/rooms/${roomId}/typing`, {
        method: 'POST',
        body: JSON.stringify({ guestId: getGuestId() }),
      }),
    chatMentionMembers: (roomId) =>
      request(`/chat/rooms/${roomId}/members?guestId=${encodeURIComponent(getGuestId())}`),
    sendChatMessage: (roomId, body, replyToId, attachmentIds, senderEndpoint, mentionIds, linkMessageId) =>
      request(`/chat/rooms/${roomId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: body || '',
          replyToId: replyToId || undefined,
          attachmentIds: attachmentIds?.length ? attachmentIds : undefined,
          mentions: mentionIds?.length ? mentionIds : undefined,
          linkMessageId: linkMessageId || undefined,
          senderEndpoint: senderEndpoint || undefined,
          guestId: getGuestId(),
        }),
      }),
    uploadChatImage: async (file, dimensions) => {
      // FormData sets its own multipart boundary — never send a JSON content type.
      const form = new FormData();
      form.append('file', file);
      form.append('guestId', getGuestId());
      if (dimensions?.width && dimensions?.height) {
        form.append('width', String(dimensions.width));
        form.append('height', String(dimensions.height));
      }
      const response = await fetch(`${API_URL}/chat/upload`, {
        method: 'POST',
        cache: 'no-store',
        credentials: 'include',
        headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {},
        body: form,
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || `API ${response.status}`);
      }
      return response.json();
    },
    editChatMessage: (messageId, body, mentionIds) =>
      request(`/chat/messages/${messageId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          body,
          mentions: Array.isArray(mentionIds) ? mentionIds : undefined,
          guestId: getGuestId(),
        }),
      }),
    deleteChatMessage: (messageId) =>
      request(`/chat/messages/${messageId}`, {
        method: 'DELETE',
        body: JSON.stringify({ guestId: getGuestId() }),
      }),
    toggleChatReaction: (messageId, emoji) =>
      request(`/chat/messages/${messageId}/reactions`, {
        method: 'POST',
        body: JSON.stringify({ emoji, guestId: getGuestId() }),
      }),
    chatReactionPeople: (messageId, emoji) =>
      request(`/chat/messages/${messageId}/reactions?emoji=${encodeURIComponent(emoji)}&guestId=${encodeURIComponent(getGuestId())}`),
    reportChatMessage: (messageId, reason) =>
      request(`/chat/messages/${messageId}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason || 'spam', guestId: getGuestId() }),
      }),
    pinChatMessage: (messageId, pinned = true) =>
      request(`/chat/messages/${messageId}/pin`, {
        method: 'POST',
        body: JSON.stringify({ pinned, guestId: getGuestId() }),
      }),
    chatStreamUrl: () => {
      const params = new URLSearchParams({ guestId: getGuestId() });
      // EventSource cannot send headers, and Safari blocks third-party cookies.
      if (getToken()) params.set('access_token', getToken());
      return `${API_URL}/chat/stream?${params.toString()}`;
    },
    pushVapidKey: () => request('/push/vapid-public-key'),
    pushSubscribe: (subscription) =>
      request('/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: subscription.endpoint,
          keys: subscription.keys,
          guestId: getGuestId(),
        }),
      }),
    pushUnsubscribe: (endpoint) =>
      request('/push/subscribe', {
        method: 'DELETE',
        body: JSON.stringify({ endpoint, guestId: getGuestId() }),
      }),
    pushTest: () =>
      request('/push/test', {
        method: 'POST',
        body: JSON.stringify({ guestId: getGuestId() }),
      }),
    remindClubOpen: () =>
      request('/club/remind', { method: 'POST', body: '{}' }),
    createPayment: (planCode, returnUrl) =>
      request('/payments/create', {
        method: 'POST',
        body: JSON.stringify({ planCode, returnUrl }),
      }),
    paymentStatus: (paymentId) => request(`/payments/${paymentId}/status`),
    completeMockPayment: (paymentId) =>
      request(`/payments/yookassa/mock-complete/${paymentId}`, {
        method: 'POST',
        body: '{}',
      }),
    askAiPublic: (messages, signal) =>
      fetch(`${API_ORIGIN}/api/ai/chat${getToken() ? '' : '/public'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
        body: JSON.stringify({ messages }),
        signal,
      }).then(async (r) => {
        if (!r.ok) {
          const p = await r.json().catch(() => ({}));
          throw new Error(p.error || 'AI_ERROR');
        }
        return r.json();
      }),
    async askAiStream(messages, onEvent, signal) {
      const authed = Boolean(getToken());
      const path = authed ? '/ai/chat/stream' : '/ai/chat/public/stream';
      const response = await fetch(`${API_ORIGIN}/api${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          'Cache-Control': 'no-cache',
          ...(authed ? { Authorization: `Bearer ${getToken()}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ messages }),
        signal,
      });
      if (!response.ok || !response.body) {
        const payload = await response.json().catch(() => ({}));
        const err = new Error(payload.error || 'AI_STREAM_ERROR');
        err.code = payload.error;
        err.meta = payload;
        throw err;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let eventName = 'message';

      const emit = (block) => {
        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          if (!line.startsWith('data:')) continue;
          const payload = JSON.parse(line.slice(5).trim());
          onEvent(eventName, payload);
          eventName = 'message';
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop();
        blocks.filter(Boolean).forEach(emit);
        if (done) break;
      }
      if (buffer.trim()) emit(buffer);
    },
    askAiPublicStream(messages, onEvent, signal) {
      return this.askAiStream(messages, onEvent, signal);
    },
  };
})();
