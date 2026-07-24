# 书签管理工具 - 技术设计

Feature Name: bookmark-manager
Updated: 2026-07-23

## Description

纯前端书签管理 SPA，单个 HTML 文件包含完整功能。基于 localStorage 持久化，零依赖，可直接通过浏览器打开或部署到任意静态服务器。支持书签 CRUD、浏览器书签 HTML 导入/导出、文件夹树层级管理、标签系统、全文搜索、链接有效性检测和常用推荐。

## Architecture

```mermaid
graph TD
    A["index.html"] --> B["App Controller"]
    B --> C["View Layer"]
    B --> D["Data Store (localStorage)"]
    B --> E["Service Modules"]
    C --> C1["Folder Tree Panel"]
    C --> C2["Bookmark Card Grid"]
    C --> C3["Search Bar"]
    C --> C4["Tag Panel"]
    C --> C5["Modal Forms"]
    E --> E1["ImportService"]
    E --> E2["ExportService"]
    E --> E3["LinkChecker"]
    E --> E4["RecommendEngine"]
    D --> F["bookmarks[]"]
    D --> G["folders[]"]
```

## Components and Interfaces

### 1. App Controller (`app.js`)
核心控制器，管理全局状态和应用生命周期。

**职责**: 初始化数据、协调各模块、响应用户交互、渲染视图

**接口**:
```
App.init()              - 初始化应用，加载数据，渲染界面
App.state               - 全局状态对象 { bookmarks, folders, currentFolder, searchQuery, activeTag }
App.render()            - 全量重渲染
App.notify(msg, type)   - 显示通知消息
```

### 2. Data Store (`store.js`)
localStorage 读写封装，提供数据持久化和查询接口。

**接口**:
```
Store.getBookmarks()           - 获取全部书签
Store.getFolders()             - 获取全部文件夹
Store.addBookmark(bookmark)    - 添加书签
Store.updateBookmark(id, data) - 更新书签
Store.deleteBookmark(id)       - 删除书签
Store.addFolder(folder)        - 添加文件夹
Store.updateFolder(id, data)   - 更新文件夹
Store.deleteFolder(id)         - 删除文件夹（级联处理子书签）
Store.incrementClick(id)       - 增加点击计数
Store.exportAll()              - 导出全部数据
Store.importData(data)         - 批量导入数据
```

### 3. Import Service (`import.js`)
解析浏览器导出的 Netscape Bookmark HTML 文件。

**支持的格式**: Chrome/Firefox/Edge/Safari 标准书签导出 HTML

**接口**:
```
ImportService.parseHTML(htmlString) -> { bookmarks: [], folders: [], stats: { totalBookmarks, totalFolders } }
ImportService.mergeData(parsed, existing) -> { merged, duplicates }
```

**解析逻辑**: 遍历 `<DT><A>` 标签提取 URL/标题/图标，遍历 `<DT><H3>` 标签构建文件夹树结构。

### 4. Export Service (`export.js`)
生成 Netscape Bookmark 格式 HTML 文件供下载。

**接口**:
```
ExportService.generateHTML(bookmarks, folders) -> htmlString
ExportService.download(htmlString, filename)
```

### 5. Link Checker (`checker.js`)
通过 fetch HEAD 请求检测链接有效性。

**接口**:
```
LinkChecker.checkAll(bookmarks, onProgress, onComplete)
LinkChecker.checkSingle(bookmark) -> { isAlive, statusCode }
```

**注意**: 由于浏览器 CORS 限制，大部分跨域链接只能通过 no-cors 模式检测，无法获取真实 HTTP 状态码。实现策略：
- 同源链接：标准 HEAD 请求，精确获取状态码
- 跨域链接：no-cors fetch + 超时判断，标记为 unknown（提示用户手动验证）
- 使用 `navigator.onLine` 前置检测网络状态

### 6. Recommend Engine (`recommend.js`)
基于点击次数排序推荐常用书签。

**接口**:
```
RecommendEngine.getTop(bookmarks, limit) -> Bookmark[]
```

### 7. View Components

**FolderTree**: 递归渲染文件夹树，支持展开/折叠、拖拽移动书签

**BookmarkGrid**: 卡片网格布局，CSS Grid 响应式适配，卡片显示 favicon、标题、URL 摘要、标签、状态指示

**SearchBar**: 带防抖的实时搜索框，300ms 防抖延迟

**TagCloud**: 标签云展示，点击筛选，标签大小按关联书签数量缩放

**Modal**: 通用弹窗组件，用于添加/编辑书签、确认删除、导入预览

**Toast**: 轻量通知组件，操作反馈（成功/错误/警告）

## Data Models

```javascript
// 书签
Bookmark {
  id: string,           // crypto.randomUUID()
  url: string,          // 完整 URL
  title: string,        // 页面标题
  description: string,  // 备注（可选）
  tags: string[],       // 标签列表
  folderId: string|null, // 所属文件夹 ID，null 表示根目录
  favicon: string,      // favicon URL
  clickCount: number,   // 累计点击次数
  isAlive: boolean|null, // 链接状态：null=未检测, true=有效, false=失效
  lastChecked: number|null, // 最后检测时间戳
  createdAt: number,    // 创建时间戳
  updatedAt: number     // 最后修改时间戳
}

// 文件夹
Folder {
  id: string,           // crypto.randomUUID()
  name: string,         // 文件夹名称
  parentId: string|null, // 父文件夹 ID，null 表示根级
  createdAt: number
}
```

## Correctness Properties

- **URL 去重**: 同一 URL 在导入时不重复添加（同 URL 视为已存在）
- **文件夹级联删除**: 删除文件夹时子文件夹上移至父级，子书签移至根目录
- **数据完整性**: 每次写操作后验证 JSON 序列化成功再写入 localStorage
- **并发安全**: 所有状态变更通过单一 Store 入口，避免竞态
- **存储上限**: 监控 localStorage 使用量，超过 4MB 时警告用户

## Error Handling

| Scenario | Handling |
|----------|----------|
| localStorage 不可用（隐私模式） | 检测并提示用户关闭隐私模式或使用普通窗口 |
| 导入文件格式错误 | 显示具体错误信息，不崩溃 |
| localStorage 配额超限 | 提示导出备份后清理旧数据 |
| 链接检测网络错误 | 标记为 unknown，区分网络错误和服务端错误 |
| URL 格式非法 | 前端实时校验，阻止提交 |
| 空文件夹删除 | 直接删除，无需确认 |

## Test Strategy

- 手动功能测试为主（纯前端应用，无自动化测试框架依赖）
- 关键路径验证：导入 -> 搜索 -> 编辑 -> 导出 完整流程
- 边界测试：空数据、大数据量（1000+ 书签）、特殊字符 URL
- 浏览器兼容：Chrome、Firefox、Edge 最新版本
- 响应式验证：1920px、1024px、768px、375px 四个断点

## Tech Stack

- **Runtime**: 纯浏览器端，无需 Node.js 运行时
- **Language**: HTML5 + CSS3 + Vanilla JavaScript (ES2022+)
- **Storage**: localStorage
- **No external dependencies**: 零 npm 包依赖
- **Serving**: 任意静态文件服务器或直接双击打开 HTML

## Directory Structure

```
bookmark-manager/
├── index.html          # 主页面（包含内联 CSS + JS，或引用外部文件）
├── favicon.svg         # 站点图标
└── start.sh            # 可选：开发服务器启动脚本
```

项目采用单文件架构：`index.html` 中通过 `<style>` 和 `<script type="module">` 组织代码。如需拆分，按上述 Service 模块拆分为独立 JS 文件，通过 ES Module import 引用。
