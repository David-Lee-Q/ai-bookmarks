(function() {
  var KEY = 'aibm_';
  var searchEl = document.getElementById('searchInput');
  var listEl = document.getElementById('bookmarkList');

  function getStore() {
    try {
      var raw = localStorage.getItem(KEY + 'store');
      return raw ? JSON.parse(raw) : null;
    } catch(e) { return null; }
  }

  function renderList(filter) {
    var store = getStore();
    var bookmarks = [];
    if (store && store.bookmarks) {
      for (var id in store.bookmarks) {
        var b = store.bookmarks[id];
        var folder = store.folders ? store.folders[b.folderId] : null;
        b._folderName = folder ? folder.name : 'Uncategorized';
        b._id = id;
        bookmarks.push(b);
      }
    }

    if (filter) {
      var q = filter.toLowerCase();
      bookmarks = bookmarks.filter(function(b) {
        return (b.title||'').toLowerCase().indexOf(q) !== -1 ||
               (b.url||'').toLowerCase().indexOf(q) !== -1 ||
               (b._folderName||'').toLowerCase().indexOf(q) !== -1;
      });
    }

    var tab = document.querySelector('.tab.active');
    if (tab && tab.dataset.tab === 'recent') {
      bookmarks.sort(function(a, b) {
        return (b.createdAt || b.addedAt || 0) - (a.createdAt || a.addedAt || 0);
      });
      bookmarks = bookmarks.slice(0, 20);
    }

    if (!bookmarks.length) {
      listEl.innerHTML = '<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg><div>' +
        (filter ? 'No matching bookmarks' : 'No bookmarks yet') +
        '</div><div style="font-size:11px;margin-top:4px">Click "Open Full App" to get started</div></div>';
      return;
    }

    var html = '';
    bookmarks.forEach(function(b) {
      var host = '';
      try { host = new URL(b.url).hostname; } catch(e) { host = b.url; }
      var favicon = 'https://www.google.com/s2/favicons?domain=' + host + '&sz=16';
      html += '<div class="bookmark-item" data-url="' + esc(b.url||'') + '" data-id="' + esc(b._id||'') + '">' +
        '<img src="' + favicon + '" alt="" onerror="this.style.display=\'none\'">' +
        '<div class="bookmark-info">' +
        '<div class="bookmark-title">' + escHTML(b.title || 'Untitled') + '</div>' +
        '<div class="bookmark-url">' + escHTML(host) + '</div>' +
        '<div class="bookmark-folder">' + escHTML(b._folderName||'') + '</div>' +
        '</div></div>';
    });
    listEl.innerHTML = html;
  }

  function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function escHTML(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  // search
  searchEl.addEventListener('input', function() {
    renderList(this.value);
  });

  // tabs
  document.querySelector('.tabs').addEventListener('click', function(e) {
    var tab = e.target.closest('.tab');
    if (!tab) return;
    document.querySelectorAll('.tab').forEach(function(t) { t.classList.remove('active'); });
    tab.classList.add('active');
    renderList(searchEl.value);
  });

  // click bookmark item
  listEl.addEventListener('click', function(e) {
    var item = e.target.closest('.bookmark-item');
    if (!item) return;
    chrome.tabs.create({ url: item.dataset.url });
  });

  // buttons
  document.getElementById('btnOpen').addEventListener('click', function() {
    chrome.tabs.create({ url: '/index.html' });
  });

  document.getElementById('btnAdd').addEventListener('click', function() {
    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
      var tab = tabs[0];
      if (!tab) return;
      var store = getStore();
      if (!store) {
        store = { folders: {}, bookmarks: {}, aiFolders: {}, nextId: 1 };
      }

      // find or create "Quick Save" folder
      var qsId = null;
      for (var id in store.folders) {
        if (store.folders[id].name === 'Quick Save') { qsId = id; break; }
      }
      if (!qsId) {
        qsId = 'f_qs';
        store.folders[qsId] = { id: qsId, name: 'Quick Save', parentId: null };
      }

      store.bookmarks['bm_' + store.nextId] = {
        id: 'bm_' + store.nextId,
        title: tab.title || tab.url,
        url: tab.url,
        folderId: qsId,
        tags: [],
        createdAt: Date.now()
      };
      store.nextId++;
      localStorage.setItem(KEY + 'store', JSON.stringify(store));
      renderList(searchEl.value);
    });
  });

  document.getElementById('btnImport').addEventListener('click', function() {
    chrome.tabs.create({ url: '/index.html' });
  });

  // initial render
  renderList('');
})();
