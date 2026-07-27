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
    await chrome.storage.local.set({ [this._STORE_KEY]: store });
    return store;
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
