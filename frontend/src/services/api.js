const API_BASE_URL = 'http://localhost:5000/api/v1';

let refreshPromise = null;

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = localStorage.getItem('refreshToken');
      if (!refreshToken) return null;

      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });

      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new Error('Token refresh failed');

      const data = await response.json();
      if (!data.accessToken || !data.refreshToken) return null;

      localStorage.setItem('token', data.accessToken);
      localStorage.setItem('refreshToken', data.refreshToken);
      return data.accessToken;
    })().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

function expireSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('accessToken');
  localStorage.removeItem('user');
  window.dispatchEvent(new Event('auth:expired'));
}

export async function apiFetch(url, options = {}) {
  const sendRequest = (token) => {
    const headers = new Headers(options.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(url, { ...options, headers });
  };

  const accessToken = localStorage.getItem('token');
  const response = await sendRequest(accessToken);
  if (response.status !== 403) return response;

  const errorData = await response.clone().json().catch(() => ({}));
  if (!/jeton invalide ou expiré/i.test(errorData.message || '')) return response;

  let newAccessToken;
  try {
    newAccessToken = await refreshAccessToken();
  } catch {
    return response;
  }

  if (!newAccessToken) {
    expireSession();
    return response;
  }

  return sendRequest(newAccessToken);
}