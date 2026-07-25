(function() {
  var KEY = 'aibm_';
  var searchEl = document.getElementById('searchInput');
  var listEl = document.getElementById('bookmarkList');
  var sniffBanner = document.getElementById('sniffBanner');
  var statusBar = document.getElementById('statusBar');
  var countLabel = document.getElementById('countLabel');
  var sniffArrow = document.getElementById('sniffArrow');

  function getStore() {
    try {
      var raw = localStorage.getItem(KEY + 'store');
      return raw ? JSON.parse(raw) : null;
    } catch(e) { return null; }
  }

  function saveStore(store) {
    localStorage.setItem(KEY + 'store', JSON.stringify(store));
  }

  function countAll() {
    var store = getStore();
    var n = store && store.bookmarks ? Object.keys(store.bookmarks).length : 0;
    var f = store && store.folders ? Object.keys(store.folders).length : 0;
    countLabel.textContent = '\u4e66\u7b7e: ' + n + '  \u00b7  \u6587\u4ef6\u5939: ' + f;
  }

  function showStatus(msg, type) {
    statusBar.textContent = msg;
    statusBar.className = 'status-bar ' + type;
    setTimeout(function() {
      if (statusBar.textContent === msg) { statusBar.className = 'status-bar'; }
    }, 3000);
  }

  function renderList(filter) {
    var store = getStore();
    var bookmarks = [];
    if (store && store.bookmarks) {
      for (var id in store.bookmarks) {
        var b = store.bookmarks[id];
        var folder = store.folders ? store.folders[b.folderId] : null;
        b._folderName = folder ? folder.name : '';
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
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
      bookmarks = bookmarks.slice(0, 20);
    }

    if (!bookmarks.length) {
      listEl.innerHTML = '<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg><div>' +
        (filter ? 'No matching bookmarks' : 'No bookmarks yet') +
        '</div><div style="font-size:11px;margin-top:4px">' +
        (filter ? '' : 'Click the banner above to import browser bookmarks') +
        '</div></div>';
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
    countAll();
  }

  function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function escHTML(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  function sniffBookmarks() {
    if (!chrome || !chrome.bookmarks) {
      showStatus('\u65e0\u6cd5\u8bbf\u95ee\u6d4f\u89c8\u5668\u4e66\u7b7e API\uff0c\u8bf7\u78ae\u4fdd\u5df2\u6388\u6743', 'err');
      return;
    }

    sniffBanner.style.opacity = '.6';
    sniffBanner.style.pointerEvents = 'none';
    sniffArrow.textContent = '\u25cb';
    showStatus('\u6b63\u5728\u8bfb\u53d6\u6d4f\u89c8\u5668\u4e66\u7b7e...', '');

    chrome.bookmarks.getTree(function(tree) {
      var store = getStore();
      if (!store) {
        store = { folders: {}, bookmarks: {}, aiFolders: {}, nextId: 1 };
      }

      var folderCount = 0;
      var bmCount = 0;
      var skipped = 0;

      function walk(nodes, parentId) {
        if (!nodes) return;
        nodes.forEach(function(node) {
          if (node.url) {
            // bookmark node
            var id = 'bm_' + (store.nextId++);
            store.bookmarks[id] = {
              id: id,
              title: node.title || 'Untitled',
              url: node.url,
              folderId: parentId,
              tags: [],
              createdAt: node.dateAdded || Date.now()
            };
            bmCount++;
          } else if (node.children) {
            // folder node — skip root nodes like "Bookmarks Bar", "Other Bookmarks"
            var isRoot = !node.parentId;
            var fid = isRoot ? '' : ('f_' + (store.nextId++));
            if (!isRoot && fid) {
              store.folders[fid] = { id: fid, name: node.title || 'Folder', parentId: '' };
              folderCount++;
            }
            walk(node.children, fid || parentId || '');
          }
        });
      }

      walk(tree, '');

      saveStore(store);

      sniffBanner.style.opacity = '';
      sniffBanner.style.pointerEvents = '';
      sniffBanner.classList.add('done');
      sniffArrow.textContent = '\u2713';
      sniffBanner.querySelector('.sniff-text').innerHTML =
        '\u5df2\u5bfc\u5165 <strong>' + bmCount + '</strong> \u4e2a\u4e66\u7b7e\u3001<strong>' + folderCount + '</strong> \u4e2a\u6587\u4ef6\u5939';

      showStatus('\u6210\u529f\u5bfc\u5165 ' + bmCount + ' \u4e2a\u4e66\u7b7e\uff0c' + folderCount + ' \u4e2a\u6587\u4ef6\u5939', 'ok');
      renderList(searchEl.value);
    });
  }

  // sniff banner
  sniffBanner.addEventListener('click', sniffBookmarks);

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
      var qsId = null;
      for (var id in store.folders) {
        if (store.folders[id].name === 'Quick Save') { qsId = id; break; }
      }
      if (!qsId) {
        qsId = 'f_qs';
        store.folders[qsId] = { id: qsId, name: 'Quick Save', parentId: '' };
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
      saveStore(store);
      showStatus('\u5df2\u6dfb\u52a0\u5f53\u524d\u9875\u9762', 'ok');
      renderList(searchEl.value);
    });
  });

  document.getElementById('btnImport').addEventListener('click', function() {
    chrome.tabs.create({ url: '/index.html' });
  });

  document.getElementById('btnRefresh').addEventListener('click', function() {
    renderList(searchEl.value);
    showStatus('\u5df2\u5237\u65b0', 'ok');
  });

  // initial
  renderList('');
  countAll();
})();
