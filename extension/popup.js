(function(){
  'use strict';

  var auth = null;
  var lang = 'zh';
  var tab = 'all';
  var bookmarks = [];
  var allBm = [];

  /* ---- elements ---- */
  var $ = function(id){ return document.getElementById(id); };
  var loginView = $('loginView');
  var mainView  = $('mainView');
  var loginUser = $('loginUser');
  var loginPass = $('loginPass');
  var loginErr  = $('loginErr');
  var btnLogin  = $('btnLogin');
  var btnLoginSkip = $('btnLoginSkip');
  var btnLang   = $('btnLang');
  var headerMeta = $('headerMeta');
  var sniffBanner = $('sniffBanner');
  var sniffText  = $('sniffText');
  var sniffArrow = $('sniffArrow');
  var statusBar  = $('statusBar');
  var countLabel = $('countLabel');
  var searchInput = $('searchInput');
  var bookmarkList = $('bookmarkList');
  var footerUser  = $('footerUser');
  var btnLogoutFoot = $('btnLogoutFoot');
  var btnRefresh = $('btnRefresh');

  /* ---- storage key ---- */
  function storeKey() { return 'aibm_bookmarks' + (auth ? '_' + auth.key : '_guest'); }

  function loadBookmarks() {
    try { return JSON.parse(localStorage.getItem(storeKey())) || []; }
    catch(e){ return []; }
  }

  function saveBookmarks(list) {
    localStorage.setItem(storeKey(), JSON.stringify(list));
    if (auth && auth.key !== 'guest') {
      chrome.storage.local.set({ ['aibm_bm_' + auth.key]: list });
    }
  }

  function mergeBookmarks(local, remote) {
    var map = {};
    // Remote wins — keeps latest folder info from sniff
    [].concat(local, remote).forEach(function(b){
      map[b.url] = b;
    });
    var merged = [];
    for (var k in map) {
      if (map.hasOwnProperty(k)) merged.push(map[k]);
    }
    return merged;
  }

  /* ---- API helpers ---- */
  async function apiBaseUrl() {
    var data = await chrome.storage.local.get('aibm_api_url');
    return data.aibm_api_url || '';
  }

  async function apiFetch(path, options) {
    var base = await apiBaseUrl();
    // If no base configured, API is unreachable (extension has no same-origin)
    if (!base) throw new Error('API URL not configured');
    var token = await Auth.getApiToken();
    var headers = options.headers || {};
    headers['Content-Type'] = 'application/json';
    if (token) headers['Authorization'] = 'Bearer ' + token;
    var res = await fetch(base + path, Object.assign({}, options, { headers: headers }));
    if (!res.ok) {
      var err = await res.json().catch(function(){ return {}; });
      throw new Error(err.detail || 'API ' + res.status);
    }
    return await res.json();
  }

  async function pullFromApi() {
    var data = await apiFetch('/api/data');
    var fdNameMap = {};
    (data.folders || []).forEach(function(f) { fdNameMap[f.id] = f.name; });
    var bookmarks = (data.bookmarks || []).map(function(b) {
      var nb = { id: b.id, title: b.title, url: b.url, addedAt: b.added_at || Date.now() };
      if (b.folder_id && fdNameMap[b.folder_id]) nb.folder = fdNameMap[b.folder_id];
      return nb;
    });
    return {ok: true, bookmarks: bookmarks, folders: data.folders || [], viaApi: true};
  }

  async function pushToApi() {
    var foldersOut = buildFoldersFromBm();
    var bms = allBm.map(function(b) {
      var fullPath = b.folder || '';
      var leaf = fullPath.indexOf('/') >= 0 ? fullPath.split('/').pop().trim() : fullPath;
      return { id: b.id, url: b.url, title: b.title || '', folder: leaf, folder_id: null, click_count: b.clickCount || 0, added_at: b.addedAt || Date.now() };
    });
    var result = await apiFetch('/api/sync', { method: 'POST', body: JSON.stringify({ bookmarks: bms, folders: foldersOut }) });
    return {ok: true, count: result.bookmarks ? result.bookmarks.length : 0, viaApi: true};
  }

  function genUUID() {
    return crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) { var r = Math.random()*16|0, v = c==='x'?r:(r&0x3|0x8); return v.toString(16); });
  }

  function buildFoldersFromBm() {
    var fmap = {};
    allBm.forEach(function(b) {
      var name = b.folder;
      if (!name) return;
      var parts = name.split('/');
      var parentId = null;
      for (var i = 0; i < parts.length; i++) {
        var part = parts[i].trim();
        if (!part) continue;
        var key = (parentId || '') + '/' + part;
        if (!fmap[key]) {
          fmap[key] = { id: genUUID(), name: part, parent_id: parentId, created_at: Date.now() };
          parentId = fmap[key].id;
        } else {
          parentId = fmap[key].id;
        }
      }
    });
    return Object.values(fmap);
  }

  async function tryApiSync() {
    var token = await Auth.getApiToken();
    if (!token) return null;
    try {
      await apiFetch('/api/health');
    } catch(e) {
      return null;
    }
    return true;
  }

  /* ---- translation runner ---- */
  function applyTranslations() {
    var t = I18n.t.bind(I18n);

    document.title = t('appName');
    document.querySelector('.header-title').textContent = t('appName');
    btnLang.textContent = t('switchLang');

    if (auth) {
      var tag = headerMeta.querySelector('.user-tag');
      if (tag) tag.textContent = auth.username || t('login');
      footerUser.textContent = auth.username || t('login');
    }

    if (searchInput) searchInput.placeholder = t('searchPlaceholder');
    var sniffDone = sniffBanner.classList.contains('done');
    if (!sniffDone) {
      sniffText.innerHTML = t('sniffBanner');
    }
    countLabel.textContent = t('bookmarks', {n: bookmarks.length});

    $('loginTitle').textContent = t('login');
    $('loginSub').textContent = t('loginSubText');
    $('lblUser').textContent = t('username');
    $('lblPass').textContent = t('password');
    btnLogin.textContent = t('loginBtn');
    btnLoginSkip.textContent = t('skipLogin');

    var tabAll = document.querySelector('.tab[data-tab="all"]');
    var tabRecent = document.querySelector('.tab[data-tab="recent"]');
    if (tabAll) tabAll.textContent = t('all');
    if (tabRecent) tabRecent.textContent = t('recent');
    btnRefresh.textContent = '\u21bb ' + t('refresh');
    var syncLabel = $('syncLabel');
    if (syncLabel) syncLabel.textContent = t('syncToWeb');
    var settingsLabel = $('settingsLabel');
    if (settingsLabel) settingsLabel.textContent = t('settings');
    var syncUrlLabelText = $('syncUrlLabelText');
    if (syncUrlLabelText) syncUrlLabelText.textContent = t('syncUrlLabel');
    var syncUrlInput = $('syncUrlInput');
    if (syncUrlInput) syncUrlInput.placeholder = t('syncUrlPlaceholder');
    var syncUrlHelpText = $('syncUrlHelpText');
    if (syncUrlHelpText) syncUrlHelpText.textContent = t('syncUrlHelp');
    var apiUrlLabelText = $('apiUrlLabelText');
    if (apiUrlLabelText) apiUrlLabelText.textContent = t('apiUrlLabel');
    var apiUrlInput = $('apiUrlInput');
    if (apiUrlInput) apiUrlInput.placeholder = t('apiUrlPlaceholder');
    btnLogoutFoot.textContent = t('logout');
  }

  /* ---- active tab ---- */
  function activeTab(name) {
    tab = name;
    document.querySelectorAll('.tab').forEach(function(el){
      el.classList.toggle('active', el.dataset.tab === name);
    });
  }

  /* ---- render booklet ---- */
  function renderBookmarks(list) {
    bookmarkList.innerHTML = '';
    if (!list.length) {
      bookmarkList.innerHTML =
        '<div class="empty-state">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>' +
        '<div>' + I18n.t('empty') + '</div>' +
        '<div style="font-size:11px;margin-top:4px">' + I18n.t('emptyHint') + '</div>' +
        '</div>';
      return;
    }

    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var div = document.createElement('div');
      div.className = 'bookmark-item';
      div.title = b.url;

      var host = '';
      try { host = new URL(b.url).hostname.replace('www.', ''); } catch(e){}
      var favicon = 'https://www.google.com/s2/favicons?domain=' + host + '&sz=32';

      var folderHtml = b.folder ? '<div class="bookmark-folder">' + esc(b.folder) + '</div>' : '';

      div.innerHTML =
        '<img src="' + esc(favicon) + '" onerror="this.style.display=\'none\'">' +
        '<div class="bookmark-info">' +
        '<div class="bookmark-title">' + esc(b.title || b.url) + '</div>' +
        '<div class="bookmark-url">' + esc(b.url) + '</div>' +
        folderHtml +
        '</div>';

      div.addEventListener('click', (function(url){
        return function(){ chrome.tabs.create({url: url}); };
      })(b.url));

      bookmarkList.appendChild(div);
    }
  }

  function renderGrouped(list) {
    var groups = {};
    var ungrouped = [];

    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var folder = b.folder || '';
      if (folder) {
        if (!groups[folder]) groups[folder] = [];
        groups[folder].push(b);
      } else {
        ungrouped.push(b);
      }
    }

    bookmarkList.innerHTML = '';

    if (!list.length) {
      bookmarkList.innerHTML =
        '<div class="empty-state">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>' +
        '<div>' + I18n.t('empty') + '</div>' +
        '<div style="font-size:11px;margin-top:4px">' + I18n.t('emptyHint') + '</div>' +
        '</div>';
      return;
    }

    var folderNames = Object.keys(groups).sort();
    var totalFolders = folderNames.length + (ungrouped.length ? 1 : 0);

    for (var fi = 0; fi < folderNames.length; fi++) {
      var name = folderNames[fi];
      var items = groups[name];

      var header = document.createElement('div');
      header.style.cssText = 'padding:6px 14px;font-size:11px;font-weight:600;color:var(--primary);background:var(--bg);border-bottom:1px solid var(--border);display:flex;align-items:center;gap:6px;cursor:pointer';
      header.innerHTML =
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;transition:transform .15s"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" fill="rgba(79,70,229,.15)"/></svg>' +
        esc(name) +
        '<span style="margin-left:auto;font-weight:400;color:var(--text-secondary);font-size:10px">' + items.length + '</span>';

      var body = document.createElement('div');
      body.className = 'group-body';

      for (var j = 0; j < items.length; j++) {
        body.appendChild(createBookmarkItem(items[j]));
      }

      header.addEventListener('click', function(groupBody) {
        return function() {
          groupBody.style.display = groupBody.style.display === 'none' ? '' : 'none';
        };
      }(body));

      bookmarkList.appendChild(header);
      bookmarkList.appendChild(body);
    }

    if (ungrouped.length) {
      var uheader = document.createElement('div');
      uheader.style.cssText = 'padding:6px 14px;font-size:11px;font-weight:600;color:var(--text-secondary);background:var(--bg);border-bottom:1px solid var(--border);display:flex;align-items:center;gap:6px';
      uheader.innerHTML =
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" fill="rgba(107,114,128,.1)"/></svg>' +
        (I18n._current === 'zh' ? '未分组' : 'Ungrouped') +
        '<span style="margin-left:auto;font-weight:400;color:var(--text-secondary);font-size:10px">' + ungrouped.length + '</span>';

      var ubody = document.createElement('div');
      for (var k = 0; k < ungrouped.length; k++) {
        ubody.appendChild(createBookmarkItem(ungrouped[k]));
      }
      bookmarkList.appendChild(uheader);
      bookmarkList.appendChild(ubody);
    }

    // Update folder count
    var fdCount = folderNames.length + (ungrouped.length ? 1 : 0);
    // Store for status bar usage
    bookmarkList._folderCount = folderNames.length;
  }

  function createBookmarkItem(b) {
    var div = document.createElement('div');
    div.className = 'bookmark-item';
    div.title = b.url;

    var host = '';
    try { host = new URL(b.url).hostname.replace('www.', ''); } catch(e){}
    var favicon = 'https://www.google.com/s2/favicons?domain=' + host + '&sz=32';

    div.innerHTML =
      '<img src="' + esc(favicon) + '" onerror="this.style.display=\'none\'">' +
      '<div class="bookmark-info">' +
      '<div class="bookmark-title">' + esc(b.title || b.url) + '</div>' +
      '<div class="bookmark-url">' + esc(b.url) + '</div>' +
      '</div>';

    div.addEventListener('click', (function(url){
      return function(){ chrome.tabs.create({url: url}); };
    })(b.url));

    return div;
  }

  function esc(s) {
    if (!s) return '';
    var d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  function updateView() {
    var q = searchInput.value.toLowerCase().trim();

    var filtered;
    if (tab === 'recent') {
      filtered = allBm.slice().sort(function(a,b){ return (b.addedAt||0) - (a.addedAt||0); });
    } else {
      filtered = allBm.slice();
    }

    if (q) {
      filtered = filtered.filter(function(b){
        return (b.title||'').toLowerCase().indexOf(q) >= 0 || b.url.toLowerCase().indexOf(q) >= 0;
      });
    }

    bookmarks = filtered;
    if (tab === 'all' && !q) {
      renderGrouped(filtered);
    } else {
      renderBookmarks(filtered);
    }
    countLabel.textContent = I18n.t('bookmarks', {n: allBm.length});
  }

  function status(text, isErr) {
    statusBar.textContent = text;
    statusBar.className = 'status-bar ' + (isErr ? 'err' : 'ok');
    if (!isErr) setTimeout(function(){ statusBar.className = 'status-bar'; }, 3000);
  }

  /* ---- sniff ---- */
  function sniffBookmarks() {
    if (sniffBanner.classList.contains('done')) {
      status(I18n.t('sniffDone', {bm: allBm.length, f: 0}), false);
      return;
    }

    if (!chrome.bookmarks) {
      status(I18n.t('sniffFailed'), true);
      return;
    }

    sniffText.textContent = I18n.t('sniffing');
    statusBar.className = 'status-bar';
    sniffBanner.classList.add('sniffing');

    chrome.bookmarks.getTree(function(tree){
      var bmList = [];
      walkTree(tree, bmList);

      var folderMap = {};
      buildFolderMap(tree, folderMap);
      for (var i = 0; i < bmList.length; i++) {
        var bm = bmList[i];
        bm.folder = folderMap[bm.parentId] || '';
      }

      allBm = mergeBookmarks(allBm, bmList);
      saveBookmarks(allBm);

      var folderCount = countFolders(tree);
      sniffText.innerHTML = I18n.t('sniffDone', {bm: allBm.length, f: folderCount});
      sniffArrow.textContent = '\u2714';
      sniffArrow.style.color = '#065f46';
      sniffBanner.classList.remove('sniffing');
      sniffBanner.classList.add('done');
      updateView();
    });
  }

  function countFolders(tree) {
    var n = 0;
    if (!tree) return 0;
    for (var i = 0; i < tree.length; i++) {
      var node = tree[i];
      if (node.children) {
        if (node.title && node.title !== 'root' && node.title !== '') n++;
        n += countFolders(node.children);
      }
    }
    return n;
  }

  function buildFolderMap(tree, map, prefix) {
    if (!prefix) prefix = '';
    if (!tree) return;
    for (var i = 0; i < tree.length; i++) {
      var node = tree[i];
      if (node.id && node.title && node.title !== 'root' && node.title !== '') {
        var fullPath = prefix ? prefix + '/' + node.title : node.title;
        map[node.id] = fullPath;
      }
      if (node.children) {
        var childPath = (node.title && node.title !== 'root') ? (prefix ? prefix + '/' + node.title : node.title) : prefix;
        buildFolderMap(node.children, map, childPath);
      }
    }
  }

  function walkTree(tree, out) {
    if (!tree) return;
    for (var i = 0; i < tree.length; i++) {
      var node = tree[i];
      if (node.url) {
        out.push({
          id: out.length + 1 + '',
          title: node.title || node.url,
          url: node.url,
          addedAt: node.dateAdded || Date.now(),
          parentId: node.parentId || ''
        });
      }
      if (node.children) walkTree(node.children, out);
    }
  }

  /* ---- settings ---- */
  var btnSettings = $('btnSettings');
  var settingsRow = $('settingsRow');
  if (btnSettings && settingsRow) {
    btnSettings.addEventListener('click', function() {
      settingsRow.style.display = settingsRow.style.display === 'none' ? '' : 'none';
    });
  }

  var btnSyncUrlSave = $('btnSyncUrlSave');
  var syncUrlInput = $('syncUrlInput');
  if (btnSyncUrlSave && syncUrlInput) {
    getSyncTarget().then(function(url) { syncUrlInput.value = url || ''; });
    btnSyncUrlSave.addEventListener('click', async function() {
      var url = syncUrlInput.value.trim();
      await setSyncTarget(url);
      status(url ? url + ' saved' : 'Auto-detect mode', false);
    });
  }

  var btnApiUrlSave = $('btnApiUrlSave');
  var apiUrlInput = $('apiUrlInput');
  if (btnApiUrlSave && apiUrlInput) {
    Auth.getApiBaseUrl().then(function(url) { apiUrlInput.value = url || ''; });
    btnApiUrlSave.addEventListener('click', async function() {
      var url = apiUrlInput.value.trim();
      await Auth.setApiBaseUrl(url);
      localStorage.setItem('bm_api_url', url);
      status('API: ' + (url || '同源自动'), false);
    });
  }

  /* ---- find web app tab ---- */
  async function getSyncTarget() {
    var data = await chrome.storage.local.get('aibm_sync_url');
    return data.aibm_sync_url || '';
  }

  async function setSyncTarget(url) {
    await chrome.storage.local.set({ aibm_sync_url: url.trim() });
  }

  function findWebTabs() {
    return new Promise(async function(resolve) {
      var fixedUrl = await getSyncTarget();
      if (fixedUrl) {
        // Find or open tab at the fixed URL
        chrome.tabs.query({}, function(tabs) {
          for (var i = 0; i < tabs.length; i++) {
            if (tabs[i].url && tabs[i].url.indexOf(fixedUrl) >= 0) {
              resolve([tabs[i]]);
              return;
            }
          }
          // No tab at that URL — open one
          chrome.tabs.create({ url: fixedUrl, active: false }, function(tab) {
            // Wait briefly for page to load, then resolve
            setTimeout(function() {
              resolve([tab]);
            }, 2000);
          });
        });
        return;
      }
      // Auto-detect: scan all tabs
      chrome.tabs.query({}, function(tabs) {
        var matches = [];
        for (var i = 0; i < tabs.length; i++) {
          var u = (tabs[i].url || '').toLowerCase();
          if (u.indexOf('localhost') >= 0 || u.indexOf('cosmoplat') >= 0 || u.indexOf('127.0.0.1') >= 0) {
            matches.push(tabs[i]);
          }
        }
        resolve(matches);
      });
    });
  }

  /* ---- try injection on a tab ---- */
  function injectCheck(tabId, func, args) {
    return new Promise(function(resolve, reject) {
      chrome.scripting.executeScript({
        target: {tabId: tabId},
        func: func,
        args: args
      }, function(results) {
        if (chrome.runtime.lastError) return reject(chrome.runtime.lastError.message);
        var r = results && results[0] ? results[0].result : null;
        resolve(r);
      });
    });
  }

  /* ---- pull from web app ---- */
  function pullFromWeb() {
    return new Promise(function(resolve, reject) {
      findWebTabs().then(async function(tabs) {
        if (!tabs.length) return reject('web_tab_not_found');

        var username = auth ? auth.username : '';
        var lastError = '';

        for (var i = 0; i < tabs.length; i++) {
          try {
            var r = await injectCheck(tabs[i].id, function(username) {
              try {
                var session = JSON.parse(localStorage.getItem('bm_session') || 'null');
                if (session && session.userId) {
                  var bmKey = 'bm_data_' + session.userId + '_bookmarks';
                  var fdKey = 'bm_data_' + session.userId + '_folders';
                  var bookmarks = JSON.parse(localStorage.getItem(bmKey) || '[]');
                  var folders  = JSON.parse(localStorage.getItem(fdKey) || '[]');

                  // Map folderId -> name for extension format
                  var fdNameMap = {};
                  folders.forEach(function(f) { fdNameMap[f.id] = f.name; });

                  // Convert to extension format: add "folder" field from folderId
                  bookmarks = bookmarks.map(function(b) {
                    var nb = { id: b.id, title: b.title, url: b.url, addedAt: b.addedAt || Date.now() };
                    if (b.folderId && fdNameMap[b.folderId]) {
                      nb.folder = fdNameMap[b.folderId];
                    }
                    return nb;
                  });

                  return {ok: true, bookmarks: bookmarks, folders: folders, userId: session.userId, username: session.username, tabUrl: location.href};
                }
                var users = JSON.parse(localStorage.getItem('bm_users') || '[]');
                var user = users.find(function(u) { return u.username === username; });
                if (user) {
                  session = { userId: user.id, username: user.username, loginTime: Date.now() };
                  localStorage.setItem('bm_session', JSON.stringify(session));
                  var bmKey = 'bm_data_' + user.id + '_bookmarks';
                  var fdKey = 'bm_data_' + user.id + '_folders';
                  var bookmarks = JSON.parse(localStorage.getItem(bmKey) || '[]');
                  var folders  = JSON.parse(localStorage.getItem(fdKey) || '[]');

                  var fdNameMap = {};
                  folders.forEach(function(f) { fdNameMap[f.id] = f.name; });

                  bookmarks = bookmarks.map(function(b) {
                    var nb = { id: b.id, title: b.title, url: b.url, addedAt: b.addedAt || Date.now() };
                    if (b.folderId && fdNameMap[b.folderId]) {
                      nb.folder = fdNameMap[b.folderId];
                    }
                    return nb;
                  });

                  return {ok: true, bookmarks: bookmarks, folders: folders, userId: user.id, username: user.username, tabUrl: location.href};
                }
                var existingUsers = users.map(function(u) { return u.username; });
                return {ok: false, reason: 'no_user', users: existingUsers, tabUrl: location.href};
              } catch(e) { return {ok: false, reason: e.message, tabUrl: location.href}; }
            }, [username]);

            if (r && r.ok) return resolve(r);
            if (r && !r.ok) lastError = r;
          } catch(e) {
            lastError = {reason: String(e)};
          }
        }

        if (lastError && lastError.users && lastError.users.length) {
          return reject('no_user:' + lastError.users.join(','));
        }
        if (lastError && lastError.reason === 'no_user') {
          return reject('no_user');
        }
        reject('no_session');
      }).catch(reject);
    });
  }

  /* ---- push to web app ---- */
  function pushToWeb() {
    return new Promise(function(resolve, reject) {
      findWebTabs().then(async function(tabs) {
        if (!tabs.length) return reject('web_tab_not_found');

        var username = auth ? auth.username : '';
        var bm = allBm;
        var lastError = '';

        for (var i = 0; i < tabs.length; i++) {
          try {
            var r = await injectCheck(tabs[i].id, function(bookmarks, username) {
              try {
                var session = JSON.parse(localStorage.getItem('bm_session') || 'null');
                if (!session || !session.userId) {
                  var users = JSON.parse(localStorage.getItem('bm_users') || '[]');
                  var user = users.find(function(u) { return u.username === username; });
                  if (user) {
                    session = { userId: user.id, username: user.username, loginTime: Date.now() };
                    localStorage.setItem('bm_session', JSON.stringify(session));
                  } else {
                    var existingUsers = users.map(function(u) { return u.username; });
                    return {ok: false, reason: 'no_user', users: existingUsers};
                  }
                }

                var bmKey = 'bm_data_' + session.userId + '_bookmarks';
                var fdKey = 'bm_data_' + session.userId + '_folders';

                // Load existing data
                var existing = JSON.parse(localStorage.getItem(bmKey) || '[]');
                var existingFolders = JSON.parse(localStorage.getItem(fdKey) || '[]');

                // Build folder name -> ID map from existing folders
                var folderMap = {};
                existingFolders.forEach(function(f) { folderMap[f.name] = f.id; });

                // Generate IDs
                function genId() { return crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) { var r = Math.random()*16|0, v = c==='x'?r:(r&0x3|0x8); return v.toString(16); }); }

                var urlMap = {};
                existing.forEach(function(b, idx) { urlMap[b.url] = idx; });

                var folderAdded = 0;
                var bmAdded = 0;
                var bmUpdated = 0;

                for (var j = 0; j < bookmarks.length; j++) {
                  var b = bookmarks[j];
                  var folderPath = b.folder || '';
                  var folderId = null;
                  if (folderPath) {
                    var parts = folderPath.split('/');
                    var parentId = null;
                    for (var k = 0; k < parts.length; k++) {
                      var part = parts[k].trim();
                      if (!part) continue;
                      var mapKey = (parentId || '') + '/' + part;
                      if (!folderMap[mapKey]) {
                        var newFolder = { id: genId(), name: part, parentId: parentId, createdAt: Date.now() };
                        existingFolders.push(newFolder);
                        folderMap[mapKey] = newFolder.id;
                        folderAdded++;
                      }
                      parentId = folderMap[mapKey];
                      folderId = parentId;
                    }
                  }

                  var existIdx = urlMap[b.url];
                  if (existIdx !== undefined) {
                    // Update existing bookmark's folderId if it was missing
                    if (folderId && !existing[existIdx].folderId) {
                      existing[existIdx].folderId = folderId;
                      bmUpdated++;
                    }
                    continue;
                  }

                  // Add new bookmark
                  existing.push({
                    id: b.id || genId(),
                    url: b.url,
                    title: b.title || b.url,
                    folderId: folderId,
                    clickCount: 0,
                    addedAt: b.addedAt || Date.now()
                  });
                  urlMap[b.url] = existing.length - 1;
                  bmAdded++;
                }

                localStorage.setItem(fdKey, JSON.stringify(existingFolders));
                localStorage.setItem(bmKey, JSON.stringify(existing));
                return {ok: true, count: existing.length, added: bmAdded, updated: bmUpdated, foldersAdded: folderAdded};
              } catch(e) { return {ok: false, reason: e.message}; }
            }, [bm, username]);

            if (r && r.ok) return resolve(r);
            if (r && !r.ok) lastError = r;
          } catch(e) {
            lastError = {reason: String(e)};
          }
        }

        if (lastError && lastError.users && lastError.users.length) {
          return reject('no_user:' + lastError.users.join(','));
        }
        if (lastError && lastError.reason === 'no_user') {
          return reject('no_user');
        }
        reject('no_session');
      }).catch(reject);
    });
  }

  /* ---- add current tab ---- */
  function addCurrentTab() {
    chrome.tabs.query({active: true, currentWindow: true}, function(tabs){
      if (!tabs.length) return;

      var t = tabs[0];
      var entry = {
        id: Date.now(),
        title: t.title,
        url: t.url,
        addedAt: Date.now(),
        folder: ''
      };

      var exists = allBm.some(function(b){ return b.url === t.url; });
      if (exists) {
        status('Already saved', false);
        return;
      }

      allBm.unshift(entry);
      saveBookmarks(allBm);
      updateView();
      status('Added', false);
    });
  }

  /* ---- show main view ---- */
  async function showMainView() {
    loginView.style.display = 'none';
    mainView.style.display = '';
    mainView.classList.add('visible');

    headerMeta.innerHTML = '';
    headerMeta.appendChild(btnLang);
    var userTag = document.createElement('span');
    userTag.className = 'user-tag';
    userTag.textContent = auth ? auth.username : I18n.t('login');
    headerMeta.insertBefore(userTag, btnLang);

    allBm = loadBookmarks();

    // Auto-pull from API if logged in
    if (auth && auth.key !== 'guest') {
      var apiOk = false;
      try {
        var apiPull = await pullFromApi();
        if (apiPull && apiPull.bookmarks) {
          allBm = mergeBookmarks(allBm, apiPull.bookmarks);
          saveBookmarks(allBm);
          status(I18n.t('apiSynced'), false);
          apiOk = true;
        }
      } catch(e) { /* API offline, fall through */ }

      if (!apiOk) {
        // Fallback: legacy localStorage injection
        try {
          var web = await pullFromWeb();
          if (web && web.bookmarks && web.bookmarks.length) {
            allBm = mergeBookmarks(allBm, web.bookmarks);
            saveBookmarks(allBm);
            status(I18n.t('syncDone'), false);
          }
        } catch(e) {
          var msg = String(e);
          if (msg === 'web_tab_not_found') {
            // Silent
          } else if (msg.indexOf('no_user:') === 0) {
            var existing = msg.split(':')[1];
            status('Web端已有用户 [' + existing + '] — 请用相同用户名登录', false);
          }
        }
      }
    }

    updateView();
    applyTranslations();
  }

  /* ---- show login view ---- */
  function showLoginView() {
    mainView.style.display = 'none';
    mainView.classList.remove('visible');
    loginView.style.display = '';
    headerMeta.innerHTML = '';
    headerMeta.appendChild(btnLang);
    applyTranslations();
  }

  /* ---- init ---- */
  async function init() {
    await I18n.init();
    lang = I18n._current;
    btnLang.textContent = I18n.t('switchLang');

    auth = await Auth.getAuth();

    if (auth) {
      showMainView();
    } else {
      showLoginView();
    }
  }

  /* ---- events ---- */

  btnLang.addEventListener('click', function(){
    I18n.toggle();
    applyTranslations();
  });

  btnLogin.addEventListener('click', async function(){
    var u = loginUser.value.trim();
    var p = loginPass.value;
    if (!u || !p) {
      loginErr.textContent = I18n.t('loginErrEmpty');
      return;
    }
    auth = await Auth.login(u, p);
    loginErr.textContent = '';
    showMainView();
  });

  loginPass.addEventListener('keydown', function(e){
    if (e.key === 'Enter') btnLogin.click();
  });

  var pwdToggle = $('pwdToggle');
  var eyeOff = document.getElementById('eyeOff');
  var eyeOn = document.getElementById('eyeOn');
  var pwdVisible = false;
  pwdToggle.addEventListener('click', function(){
    pwdVisible = !pwdVisible;
    loginPass.type = pwdVisible ? 'text' : 'password';
    eyeOff.style.display = pwdVisible ? 'none' : '';
    eyeOn.style.display = pwdVisible ? '' : 'none';
  });

  btnLoginSkip.addEventListener('click', async function(){
    auth = {username: 'guest', key: 'guest'};
    await chrome.storage.local.set({aibm_ext_auth: auth});
    showMainView();
  });

  sniffBanner.addEventListener('click', sniffBookmarks);

  searchInput.addEventListener('input', updateView);

  document.querySelectorAll('.tab').forEach(function(el){
    el.addEventListener('click', function(){
      activeTab(el.dataset.tab);
      updateView();
    });
  });

  btnRefresh.addEventListener('click', function(){
    allBm = loadBookmarks();
    updateView();
    status(I18n.t('refresh'), false);
  });

  btnLogoutFoot.addEventListener('click', async function(){
    if (!confirm(I18n.t ? I18n.t('logoutConfirm') : 'Sure to logout?')) return;
    await Auth.logout();
    auth = null;
    allBm = [];
    bookmarks = [];
    showLoginView();
  });

  /* ---- sync handler ---- */
  var btnSync = $('btnSync');
  if (btnSync) {
    btnSync.addEventListener('click', async function(){
      if (!auth || auth.key === 'guest') {
        status('Login first to sync', true);
        return;
      }
      status(I18n.t('syncing'), false);
      var apiOk = false;
      try {
        // API sync: pull + push in one call
        var foldersOut = buildFoldersFromBm();
        var bms = allBm.map(function(b) {
          var fullPath = b.folder || '';
          var leaf = fullPath.indexOf('/') >= 0 ? fullPath.split('/').pop().trim() : fullPath;
          return { id: b.id, url: b.url, title: b.title || '', folder: leaf, folder_id: null, click_count: b.clickCount || 0, added_at: b.addedAt || Date.now() };
        });
        var result = await apiFetch('/api/sync', { method: 'POST', body: JSON.stringify({ bookmarks: bms, folders: foldersOut }) });
        if (result && result.bookmarks) {
          var fdNameMap = {};
          (result.folders || []).forEach(function(f) { fdNameMap[f.id] = f.name; });
          allBm = result.bookmarks.map(function(b) {
            var nb = { id: b.id, title: b.title, url: b.url, addedAt: b.added_at || Date.now() };
            if (b.folder_id && fdNameMap[b.folder_id]) nb.folder = fdNameMap[b.folder_id];
            return nb;
          });
          saveBookmarks(allBm);
          updateView();
          status(I18n.t('apiSynced'), false);
          apiOk = true;
        }
      } catch(e) {
        console.warn('API sync failed:', e.message);
      }

      if (!apiOk) {
        // Fallback: legacy localStorage injection
        try {
          var web = await pullFromWeb();
          if (web && web.bookmarks) {
            allBm = mergeBookmarks(allBm, web.bookmarks);
            saveBookmarks(allBm);
          }
          var pushR = await pushToWeb();
          updateView();
          status(I18n.t('syncDone'), false);
        } catch(e) {
          var msg = String(e);
          if (msg === 'web_tab_not_found') {
            status('请先在浏览器中打开Web应用页面', true);
          } else if (msg.indexOf('no_user:') === 0) {
            var existing = msg.split(':')[1];
            status('Web端已有用户 [' + existing + ']，请用相同用户名 [' + (auth ? auth.username : '') + '] 在Web端登录一次', true);
          } else if (msg === 'no_user') {
            status('请在Web端用 [' + (auth ? auth.username : '') + '] 先注册/登录一次', true);
          } else {
            status('Sync failed: ' + msg, true);
          }
        }
      }
    });
  }

  /* ---- message listener for sync from content script ---- */
  chrome.runtime.onMessage.addListener(function(msg, sender, sendResponse){
    if (msg.type === 'request_sync') {
      sendResponse({bookmarks: allBm, auth: auth});
    }
    if (msg.type === 'receive_sync') {
      var remote = msg.bookmarks || [];
      allBm = mergeBookmarks(allBm, remote);
      saveBookmarks(allBm);
      updateView();
      status(I18n.t('syncDone'), false);
    }
  });

  init();
})();
