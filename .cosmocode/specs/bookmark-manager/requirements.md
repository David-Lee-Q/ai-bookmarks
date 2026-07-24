# Requirements Document - 书签管理工具

## Introduction

一个纯前端书签管理工具，基于 localStorage 实现数据持久化。支持浏览器书签 HTML 文件导入、全文搜索、标签管理、链接有效性检测、书签导出和常用书签推荐。界面采用简洁卡片式布局。

## Glossary

- **书签 (Bookmark)**: 一条包含 URL、标题、描述、标签、文件夹的页面收藏记录
- **文件夹 (Folder)**: 用于组织书签的层级容器，支持嵌套
- **标签 (Tag)**: 用户自定义的平铺式分类标记，一个书签可有多个标签
- **书签源文件**: 浏览器导出的 HTML 格式书签文件（Netscape Bookmark File Format）
- **本地存储 (localStorage)**: 浏览器提供的键值对持久化存储

## Requirements

### Requirement 1: 书签基础 CRUD

**User Story:** AS 用户, I want 添加、编辑、删除、查看书签, so that 管理我的收藏页面

#### Acceptance Criteria

1. WHEN 用户点击"添加书签"按钮, the 系统 SHALL 弹出表单包含 URL、标题、描述、标签、所属文件夹字段
2. WHEN 用户提交新增表单, the 系统 SHALL 验证 URL 格式合法并将书签存入 localStorage
3. WHEN 用户点击书签卡片的编辑按钮, the 系统 SHALL 弹出预填表单供用户修改
4. WHEN 用户点击书签卡片的删除按钮, the 系统 SHALL 要求二次确认后再删除
5. WHEN 用户点击书签卡片, the 系统 SHALL 在新标签页打开对应 URL
6. WHILE 书签列表为空, the 系统 SHALL 显示引导提示"还没有书签，导入或添加一个吧"

### Requirement 2: 浏览器书签导入

**User Story:** AS 用户, I want 导入浏览器导出的 HTML 书签文件, so that 快速迁移所有收藏

#### Acceptance Criteria

1. WHEN 用户点击"导入书签"按钮, the 系统 SHALL 弹出文件选择器仅接受 .html 文件
2. WHEN 用户选择有效的书签 HTML 文件, the 系统 SHALL 解析其中的 URL、标题、文件夹结构
3. WHEN 解析完成, the 系统 SHALL 显示导入预览（书签数量、文件夹数量）
4. WHEN 用户确认导入, the 系统 SHALL 将解析结果合并到现有书签中（去重：同名同URL不重复添加）
5. IF 文件格式不符合 Netscape Bookmark 规范, the 系统 SHALL 显示错误提示"无效的书签文件"

### Requirement 3: 文件夹层级管理

**User Story:** AS 用户, I want 通过文件夹层级组织书签, so that 保持书签结构清晰

#### Acceptance Criteria

1. WHEN 用户点击"新建文件夹", the 系统 SHALL 允许创建文件夹并指定父文件夹
2. WHILE 用户浏览书签, the 系统 SHALL 在左侧显示文件夹树状结构
3. WHEN 用户点击某个文件夹, the 系统 SHALL 仅显示该文件夹及其子文件夹内的书签
4. WHEN 用户在文件夹间拖拽书签, the 系统 SHALL 更新书签所属文件夹

### Requirement 4: 全文搜索

**User Story:** AS 用户, I want 快速搜索书签, so that 在海量收藏中找到目标页面

#### Acceptance Criteria

1. WHEN 用户在搜索框输入关键词, the 系统 SHALL 在 300ms 内实时过滤显示匹配结果
2. WHEN 执行搜索, the 系统 SHALL 匹配书签的标题、URL、描述、标签字段
3. WHEN 搜索无结果, the 系统 SHALL 显示"未找到匹配的书签"
4. WHEN 用户清空搜索框, the 系统 SHALL 恢复显示全部书签

### Requirement 5: 标签系统

**User Story:** AS 用户, I want 为书签打标签, so that 通过多维度分类快速筛选

#### Acceptance Criteria

1. WHEN 用户添加或编辑书签, the 系统 SHALL 支持输入多个标签（逗号或回车分隔）
2. WHILE 书签列表展示, the 系统 SHALL 在卡片上显示该书签的标签
3. WHEN 用户点击某个标签, the 系统 SHALL 筛选出所有包含该标签的书签
4. WHEN 用户在标签管理面板操作, the 系统 SHALL 支持重命名和删除标签

### Requirement 6: 链接有效性检测

**User Story:** AS 用户, I want 检测书签链接是否有效, so that 清理死链保持书签质量

#### Acceptance Criteria

1. WHEN 用户点击"检测链接"按钮, the 系统 SHALL 逐个检测所有书签的 HTTP 状态
2. WHILE 检测进行中, the 系统 SHALL 显示进度条和当前检测的书签
3. WHEN 检测完成, the 系统 SHALL 标记失效链接（HTTP 4xx/5xx 或网络错误）
4. WHEN 检测完成, the 系统 SHALL 提供"批量删除失效链接"选项
5. IF 书签数量超过 100 条, the 系统 SHALL 以每批 10 条并发检测避免浏览器限制

### Requirement 7: 书签导出

**User Story:** AS 用户, I want 导出书签为 HTML 文件, so that 备份数据或导入其他浏览器

#### Acceptance Criteria

1. WHEN 用户点击"导出书签", the 系统 SHALL 生成符合 Netscape Bookmark 格式的 HTML 文件
2. WHEN 导出, the 系统 SHALL 保留文件夹层级结构和所有标签（作为文件夹标注）
3. WHEN 导出, the 系统 SHALL 触发浏览器下载 .html 文件

### Requirement 8: 常用书签推荐

**User Story:** AS 用户, I want 看到最常访问的书签推荐, so that 快速找到常用页面

#### Acceptance Criteria

1. WHEN 用户打开书签管理页面, the 系统 SHALL 在顶部展示"常用推荐"区域
2. WHEN 用户点击某书签打开链接, the 系统 SHALL 记录点击次数
3. WHILE 推荐区域展示, the 系统 SHALL 按点击次数降序排列前 12 个书签
4. IF 书签总数少于 12 个, the 系统 SHALL 展示全部书签

### Requirement 9: 响应式界面

**User Story:** AS 用户, I want 在手机和电脑上都能使用书签管理工具, so that 随时随地管理书签

#### Acceptance Criteria

1. WHILE 视口宽度 >= 1024px, the 系统 SHALL 展示左侧文件夹树 + 右侧卡片网格双栏布局
2. WHILE 视口宽度 < 1024px, the 系统 SHALL 折叠文件夹树为抽屉式侧边栏
3. WHILE 视口宽度 < 640px, the 系统 SHALL 切换为单列卡片布局

### Requirement 10: 数据安全

**User Story:** AS 用户, I want 书签数据安全可靠, so that 不会丢失辛苦整理的收藏

#### Acceptance Criteria

1. WHEN 书签数据发生变更, the 系统 SHALL 自动保存到 localStorage
2. WHEN 用户首次使用导出功能, the 系统 SHALL 提示用户定期导出备份
3. IF localStorage 存储空间不足, the 系统 SHALL 显示警告提示
