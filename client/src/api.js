const TOKEN_KEY = 'twiggy_genie_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

const API_BASE = import.meta.env.VITE_API_URL || '';

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

export const api = {
  // Auth
  register: (payload) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  getProfile: () => request('/api/auth/profile'),
  updateProfile: (payload) => request('/api/auth/profile', { method: 'PUT', body: JSON.stringify(payload) }),

  // Commerce
  getRestaurants: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request(`/api/restaurants?${qs.toString()}`);
  },
  getMenu: (restaurantId, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request(`/api/restaurants/${restaurantId}/menu?${qs.toString()}`);
  },
  getCart: () => request('/api/cart'),
  addToCart: (dish_id, quantity = 1, replace_cart = false) =>
    request('/api/cart/items', { method: 'POST', body: JSON.stringify({ dish_id, quantity, replace_cart }) }),
  updateCartItem: (dish_id, quantity) =>
    request(`/api/cart/items/${dish_id}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),
  clearCart: () => request('/api/cart', { method: 'DELETE' }),
  previewOrder: () => request('/api/orders/preview', { method: 'POST' }),
  placeOrder: (confirmation_id, high_value_confirmed = false) =>
    request('/api/orders', { method: 'POST', body: JSON.stringify({ confirmation_id, high_value_confirmed }) }),
  getOrders: () => request('/api/orders'),
  cancelOrder: (orderId, reason) =>
    request(`/api/orders/${orderId}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }),

  // Genie
  getChatHistory: () => request('/api/genie/history'),
  resetChat: () => request('/api/genie/reset', { method: 'POST' }),

  /**
   * Stream Genie chat replies + real-time MCP tool traces over SSE POST.
   */
  async streamGenieChat(message, handlers = {}) {
    const token = getToken();
    const res = await fetch(`${API_BASE}/api/genie/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ message, stream: true }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Chat failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';

      for (const chunk of parts) {
        const lines = chunk.split('\n');
        let event = 'message';
        let dataStr = '';
        for (const line of lines) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
        }
        if (!dataStr) continue;
        try {
          const payload = JSON.parse(dataStr);
          handlers[event]?.(payload);
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
  },

  subscribeOrderStream(onOrderUpdate) {
    const token = getToken();
    if (!token) return () => {};
    const url = `${API_BASE}/api/orders/stream?token=${encodeURIComponent(token)}`;
    const es = new EventSource(url);
    es.addEventListener('order_update', (e) => {
      try {
        onOrderUpdate(JSON.parse(e.data));
      } catch {
        // ignore
      }
    });
    return () => es.close();
  },
};

