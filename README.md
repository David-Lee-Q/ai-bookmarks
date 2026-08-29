# AI云书签

浏览器书签管理工具，支持书签导入/导出、分类组织、搜索、标签、链接检测、智能推荐、AI 自动分类、链接血缘图谱、**多设备云端同步**等能力。

## 技术栈

- 前端：纯 HTML + CSS + JavaScript（单文件 `index.html`）
- 后端：FastAPI + SQLite + JWT（`backend/main.py`）
- 同步：增量同步 + 软删除，last-write-wins 策略，服务端时间戳统一裁决
- 数据存储：localStorage + 云端 SQLite（增量 upsert，跨设备同步）

## 快速开始

```bash
# 启动服务
bash start.sh

# 停止服务
bash stop.sh

# 后台守护（自动重启）
bash daemon.sh
```

访问 `http://localhost:3001`，注册账号后即可使用。

## 功能概览

| 功能 | 说明 |
|------|------|
| 浏览器书签导入 | 解析 Chrome/Firefox/Edge 导出的 HTML 书签文件 |
| 书签导出 | 导出为浏览器兼容 HTML 格式 |
| 文件夹管理 | 多级文件夹树，支持新建/重命名/删除/多选操作 |
| AI 自动分类 | 三阶段分类引擎（域名匹配→关键词匹配→正则模式），覆盖率 >94% |
| 原始/AI 分组切换 | 同份书签数据，两种分组视角自由切换 |
| 全文搜索 | 搜索标题、URL、描述、标签 |
| 标签系统 | 支持多标签筛选 |
| 链接检测 | 批量检测链接可达性 |
| 智能推荐 | 基于访问频率和新鲜度的推荐算法 |
| 链接血缘图谱 | Canvas 力导向图，展示域名/路径/标签关联 |
| 卡片悬停预览 | 16:9 iframe 弹出预览，支持触摸设备降级 |
| 拖拽排序 | 文件夹和书签卡片拖拽 |
| 多选批量操作 | 书签卡片多选删除，文件夹多选删除 |
| 响应式布局 | 640px / 768px / 1024px 断点适配 |
| 主题切换 | 三套主题一键循环：明亮、暗黑、iOS 18 玻璃 |
| 浏览器扩展 | Chrome/Firefox/Edge 插件，一键嗅探浏览器全部书签及文件夹分组 |
| 多设备云端同步 | 云端备份/同步按钮，增量 upsert + 软删除，跨设备数据一致 |

## 文件结构

```
├── backend/
│   └── main.py          # FastAPI 后端（认证 + 同步 + 静态文件服务）
├── extension/
│   ├── index.html        # 插件内置前端（与主站同步）
│   ├── popup.js          # 插件弹出窗口逻辑
│   └── install.html      # 插件安装引导页
├── data/
│   └── aibm.db           # SQLite 数据库（gitignored）
├── index.html            # 主应用前端（~3600 行，单文件）
├── USER_MANUAL.html      # 用户操作手册（HTML 版）
├── manual.css            # 手册样式
├── start.sh              # 服务启动脚本（端口 3001）
├── stop.sh               # 服务停止脚本
└── daemon.sh             # 后台守护进程（端口监控 + 自动重启）
```

## 同步机制

- **增量同步**：只上传有变化的书签/文件夹，不主动删除云端数据
- **软删除**：`deleted_at` 字段标记删除，其他设备同步后才真正隐藏
- **冲突裁决**：服务端时间戳覆盖客户端时间戳，避免时钟不同步导致覆盖
- **恢复能力**：同步记录到云端可恢复软删除的数据

## 模块设计

- **Auth** — SHA-256 用户认证，JWT token，多租户隔离
- **Store** — localStorage 读写 + 删除 ID 追踪，数据持久化
- **ApiService** — RESTful API 调用（注册/登录/同步/拉取）
- **ImportService** — DOMParser 解析浏览器书签 HTML
- **ExportService** — 生成 Netscape 书签格式 HTML
- **LinkChecker** — no-cors 批量链接可达性检测
- **AI Classifier** — 三阶段（域名/关键词/正则）自动分类
- **BloodlineGraph** — Canvas 力导向链路血缘图谱
- **Theme** — 三套主题循环切换，key 持久化，精调玻璃材质 CSS
- **App** — UI 渲染、路由、事件处理、云端同步编排

## 预览地址

端口 3001，通过 `python3 /tmp/codingmatrix-project-tpl/.ai-ready/skills/deploy-website/preview_url.py 3001` 获取。
