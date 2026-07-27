var Auth = {
  _STORE_KEY: 'aibm_ext_auth',

  async sha256(msg) {
    var buf = new TextEncoder().encode(msg);
    var hash = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hash)).map(function(b) {
      return b.toString(16).padStart(2, '0');
    }).join('');
  },

  async login(username, password) {
    var key = await this.sha256(username + ':' + password);
    var store = { username: username, key: key, loggedAt: Date.now() };
    // Try API login
    var apiBaseUrl = await this.getApiBaseUrl();
    try {
      var apiToken = await this._apiAuth(apiBaseUrl, username, password);
      if (apiToken) {
        store.apiToken = apiToken.token;
        store.apiUserId = apiToken.user_id;
      }
    } catch(e) {
      console.warn('API login failed, using local only:', e);
    }
    await chrome.storage.local.set({ [this._STORE_KEY]: store });
    return store;
  },

  async _apiAuth(baseUrl, username, password) {
    // Try login first, then register if login fails
    try {
      var res = await fetch(baseUrl + '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username, password: password })
      });
      if (res.ok) return await res.json();
      // Try register
      res = await fetch(baseUrl + '/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username, password: password })
      });
      if (res.ok) return await res.json();
      throw new Error('API auth failed: ' + res.status);
    } catch(e) {
      throw e;
    }
  },

  async getApiBaseUrl() {
    var data = await chrome.storage.local.get('aibm_api_url');
    return data.aibm_api_url || '';
  },

  async setApiBaseUrl(url) {
    await chrome.storage.local.set({ aibm_api_url: (url || '').trim() });
  },

  async getApiToken() {
    var auth = await this.getAuth();
    return auth ? auth.apiToken || null : null;
  },

  async logout() {
    await chrome.storage.local.remove(this._STORE_KEY);
  },

  async getAuth() {
    var data = await chrome.storage.local.get(this._STORE_KEY);
    return data[this._STORE_KEY] || null;
  },

  async isLoggedIn() {
    return !!(await this.getAuth());
  }
};
