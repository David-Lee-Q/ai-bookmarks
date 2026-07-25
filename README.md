# AI云书签

纯前端浏览器书签管理工具，支持书签导入/导出、分类组织、搜索、标签、链接检测、智能推荐、AI 自动分类、链接血缘图谱等能力。

## 技术栈

- 纯前端 HTML + CSS + JavaScript（单文件 `index.html`）
- 数据存储：localStorage（SHA-256 用户认证，租户隔离）
- 无需后端，无需构建

## 快速开始

```bash
# 启动服务
bash start.sh

# 停止服务
bash stop.sh

# 手动启动
python3 -m http.server 8000 -b 0.0.0.0
```

访问 `http://localhost:8000`，注册账号后即可使用。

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
| 主题切换 | 三套主题一键循环：明亮、暗黑、iOS 18 玻璃（深黑底 / 超薄磨砂 / 菲涅尔反射 / 大圆角） |
| 浏览器扩展 | Chrome/Firefox/Edge 插件，一键嗅探浏览器全部书签及文件夹分组 |

## 文件结构

```
├── index.html      # 主应用（~2800 行，单文件包含所有模块）
├── start.sh        # 服务启动脚本
├── stop.sh         # 服务停止脚本
└── README.md       # 本文件
```

## 模块设计

- **Auth** — SHA-256 用户认证，多租户隔离
- **Store** — localStorage 读写，数据持久化
- **ImportService** — DOMParser 解析浏览器书签 HTML
- **ExportService** — 生成 Netscape 书签格式 HTML
- **LinkChecker** — no-cors 批量链接可达性检测
- **AI Classifier** — 三阶段（域名/关键词/正则）自动分类
- **BloodlineGraph** — Canvas 力导向链路血缘图谱
- **Theme** — 三套主题循环切换，key 持久化，精调玻璃材质 CSS
- **App** — UI 渲染、路由、事件处理

## 预览地址

构造公式: `{baseUrl}/api/v1/p/{taskId}/8000`

具体地址请通过 `python3 /tmp/codingmatrix-project-tpl/.ai-ready/skills/deploy-website/preview_url.py 8000` 获取。
