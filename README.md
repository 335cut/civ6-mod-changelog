# New Team PVP CN · 更新日志站点

面向《文明 6》**New Team PVP CN**（复用整合自 Team PVP Balanced 基础 4.86 + 结社 3.93 + 行业 1.01 + 地图 4.61）的现代极简文档风更新日志与发布管理站点。

## 核心特性

- **内置真实历史基线**：预置整合包 `v1.0.0` 及四大子模组（基础 4.86、结社 3.93、行业 1.01、地图 4.61）全部近期变更，以及 20 条百科外隐藏机制 + 5 条建房地图须知速查抽屉。
- **高效检索与多维筛选**：支持快捷键 `/` 全局关键词检索与高亮、按子模块筛选、按变更类型（新增 / 平衡 / 调整 / 修复 / 移除）筛选，以及左侧版本时间线快速跳转。
- **可视化发布与批量解析**：点击右上角「发布新版本」即可在线增删改版本日志，支持直接粘贴群聊或 `.modinfo` 文本一键拆分成结构化变更条目，自动持久化至浏览器 `localStorage`。
- **多格式一键导出与发布同步**：
  - **Steam 创意工坊 BBCode**：复制即可直接粘贴到创意工坊更新说明；
  - **Markdown (`CHANGELOG.md`)**：适配 GitHub Releases 与文档归档；
  - **源码同步 (`initial-releases.ts`)**：下载覆盖 `src/data/initial-releases.ts` 后重新构建推送，即可让全群玩家看到最新版本；
  - **JSON 备份与导入**：支持数据校验后的合并或覆盖恢复。
- **浅色 / 深色主题切换**：默认跟随系统偏好，右上角可随时切换并记住选择。

## 本地运行与构建

```powershell
# 安装依赖
npm install

# 启动本地开发服务器
npm run dev

# 类型检查并构建生产静态文件（输出至 dist/）
npm run build

# 本地预览生产构建结果
npm run preview
```

## 免费部署上线（给群友访问）

本项目为纯前端静态站点（`vite.config.ts` 已配置 `base: './'`），可直接免费托管：

1. **Vercel / Cloudflare Pages（最省心）**：
   - 将本目录推送到 GitHub 仓库；
   - 在 Vercel 或 Cloudflare Pages 导入该仓库，构建命令填 `npm run build`，输出目录填 `dist`，等待约 30 秒即可获得公网链接。
2. **GitHub Pages**：
   - 将 `dist/` 目录产物发布至 `gh-pages` 分支，或配置 GitHub Actions 自动构建部署即可。

## 权限与安全说明

- **权限与安全说明**：
  - **线上普通访客（默认只读）**：线上生产构建自动隐藏「发布新版本」「导入 / 导出」「编辑」「置顶」「删除」等一切写操作控件，普通群友仅可浏览更新日志、查看领袖前后对比图、检索隐藏机制、复制版本分享链接，以及通过「反馈建议」窗口提交 Bug / 平衡建议或查看公开进度。
  - **玩家反馈窗口与直传升级**：默认开箱支持「前往 GitHub 预填提交 Issue」+「一键复制规范模板发群/发评论」，并在「反馈进度」标签页只读同步仓库公开 Issues；如后续希望网页内直接无账号提交，在 GitHub 仓库 Secrets 配置 `VITE_FEEDBACK_ENDPOINT`（支持 Formspree / Web3Forms / 自建 FastAPI 后端）即可自动开启「直接在线提交」按钮。
  - **管理员维护方式（二选一）**：
    1. **推荐（本地维护 + GitHub 权限发布）**：本地运行 `npm run dev` 会自动启用管理员工具栏，编辑日志并导出覆盖 `src/data/initial-releases.ts`，提交并推送至 GitHub 仓库后由 GitHub Actions 自动发布；
    2. **可选（线上口令解锁）**：在 GitHub 仓库 `Settings → Secrets and variables → Actions` 新增名为 `VITE_ADMIN_PASSCODE_HASH` 的 Secret（填入自定义管理员口令的 64 位小写 SHA-256 哈希），重新部署后管理员可通过在网址末尾加 `?admin=1` 或按快捷键 `Ctrl + Shift + L` 验密解锁当前会话。

## 日常维护工作流

1. 在本地运行 `npm run dev` 打开管理员模式（或直接联系助手修改并推送）；
2. 点击「发布新版本」录入改动与领袖前后对比图，卡片点「Steam」可一键复制 BBCode 贴至创意工坊；
3. 点「导入 / 导出」→「源码同步 (TS)」下载覆盖 `src/data/initial-releases.ts` 并提交代码，线上网站即自动更新。
