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

## 日常维护工作流

1. 打开网站点击「发布新版本」录入本次 Mod 改动（可使用「批量粘贴草稿」提速）；
2. 在版本卡片点击「Steam」一键复制 BBCode 粘贴至 Steam 创意工坊；
3. 点击右上角「导入 / 导出」→ 选择「源码同步 (TS)」→ 下载 `initial-releases.ts` 覆盖 `src/data/initial-releases.ts` 并提交代码，线上网站即自动更新。
