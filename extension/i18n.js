var I18n = {
  _KEY: 'aibm_lang',
  _current: 'zh',

  _dict: {
    zh: {
      appName: 'AI云书签',
      login: '登录',
      username: '用户名',
      password: '密码',
      loginBtn: '登录',
      loginSubText: '登录后书签与Web端保持同步',
      skipLogin: '跳过登录，本地保存',
      loginErrEmpty: '请输入用户名和密码',
      loginErrGeneric: '登录失败，请重试',
      logout: '退出',
      logoutConfirm: '确定要退出登录吗？',
      sniffBanner: '一键嗅探<strong>浏览器全部书签</strong>（含文件夹分组）',
      sniffing: '正在读取浏览器书签...',
      sniffDone: '已导入 <strong>{bm}</strong> 个书签、<strong>{f}</strong> 个文件夹',
      sniffFailed: '无法访问浏览器书签 API，请确保已授权',
      importSuccess: '成功导入 {bm} 个书签，{f} 个文件夹',
      searchPlaceholder: '搜索书签...',
      all: '全部',
      recent: '最近',
      addCurrent: '添加当前页',
      openFull: '打开完整应用',
      refresh: '刷新',
      bookmarks: '书签: {n}',
      folders: '文件夹: {n}',
      empty: '暂无书签',
      emptyHint: '点击上方横幅嗅探浏览器书签',
      noMatch: '无匹配书签',
      switchLang: 'EN',
      syncToWeb: '同步到Web端',
      syncing: '正在同步...',
      syncDone: '已同步到Web端',
      syncUrlLabel: 'Web端地址',
      syncUrlPlaceholder: '自动检测（留空）',
      syncUrlHelp: '设置固定地址后同步始终透传到此地址',
      apiUrlLabel: 'API地址',
      apiUrlPlaceholder: 'http://localhost:3001',
      apiUrlHelp: '后端API地址 (默认3001端口) 和前端Web地址',
      apiSynced: '已通过API同步',
      apiOffline: 'API离线，使用本地同步',
      settings: '设置',
    },
    en: {
      appName: 'AI Cloud Bookmarks',
      login: 'Login',
      username: 'Username',
      password: 'Password',
      loginBtn: 'Log In',
      loginSubText: 'Bookmarks sync with Web after login',
      skipLogin: 'Skip login, save locally',
      loginErrEmpty: 'Please enter username and password',
      loginErrGeneric: 'Login failed, please try again',
      logout: 'Logout',
      logoutConfirm: 'Are you sure you want to logout?',
      sniffBanner: 'One-click sniff <strong>all browser bookmarks</strong> (with folder groups)',
      sniffing: 'Reading browser bookmarks...',
      sniffDone: 'Imported <strong>{bm}</strong> bookmarks, <strong>{f}</strong> folders',
      sniffFailed: 'Cannot access browser bookmarks API. Check permissions.',
      importSuccess: 'Imported {bm} bookmarks, {f} folders',
      searchPlaceholder: 'Search bookmarks...',
      all: 'All',
      recent: 'Recent',
      addCurrent: 'Add Current',
      openFull: 'Open Full App',
      refresh: 'Refresh',
      bookmarks: 'Bookmarks: {n}',
      folders: 'Folders: {n}',
      empty: 'No bookmarks',
      emptyHint: 'Click banner above to sniff browser bookmarks',
      noMatch: 'No matching bookmarks',
      switchLang: '中文',
      syncToWeb: 'Sync to Web',
      syncing: 'Syncing...',
      syncDone: 'Synced to Web',
      syncUrlLabel: 'Web URL',
      syncUrlPlaceholder: 'Auto-detect (leave blank)',
      syncUrlHelp: 'When set, sync always targets this fixed URL',
      apiUrlLabel: 'API URL',
      apiUrlPlaceholder: 'http://localhost:3001',
      apiUrlHelp: 'Backend API URL (default port 3001)',
      apiSynced: 'Synced via API',
      apiOffline: 'API offline, using local sync',
      settings: 'Settings',
    }
  },

  async init() {
    var data = await chrome.storage.local.get(this._KEY);
    if (data[this._KEY]) this._current = data[this._KEY];
  },

  async setLang(lang) {
    this._current = lang;
    await chrome.storage.local.set({ [this._KEY]: lang });
  },

  toggle() {
    var next = this._current === 'zh' ? 'en' : 'zh';
    this.setLang(next);
    return next;
  },

  t(key, params) {
    var s = this._dict[this._current][key] || this._dict.zh[key] || key;
    if (params) {
      for (var k in params) s = s.replace('{' + k + '}', params[k]);
    }
    return s;
  }
};
