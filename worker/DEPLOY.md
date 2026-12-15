# Cloudflare Worker 免费免登录反馈接口部署指南（约 3 分钟）

完成以下 3 步后，所有群友即可在 `https://maoka.top` 页面里**无需登录任何账号、点击「直接提交反馈」**，反馈会自动写入你仓库的 GitHub Issues，并实时展示在网站的「反馈进度」看板中！

---

## 第 1 步：创建最小权限的 GitHub Token（30 秒）

1. 打开 GitHub：[Fine-grained personal access tokens](https://github.com/settings/personal-access-tokens/new)
2. 填写：
   - **Token name**：`civ6-changelog-feedback`
   - **Expiration**：建议选 `No expiration` 或 `1 year`
   - **Repository access**：选择 **Only select repositories** → 勾选 **`335cut/civ6-mod-changelog`**
   - **Permissions → Repository permissions → Issues**：改为 **Read and write**（其余权限全部保持 `No access`！）
3. 点击底部 **Generate token**，复制生成的 `github_pat_...` 备用。

---

## 第 2 步：部署 Cloudflare Worker（1 分钟，纯网页操作免装工具）

1. 登录免费的 [Cloudflare 控制台](https://dash.cloudflare.com/) → 左侧菜单进入 **Compute (Workers) → Workers & Pages** → 点击 **Create** → 选择 **Start with Hello World!**。
2. Worker 名称填 `civ6-changelog-feedback` → 点击 **Deploy** → 部署后点击 **Edit code**。
3. 将本仓库 `worker/src/index.js` 的全部代码复制粘贴覆盖进去 → 点击右上角 **Deploy** 保存。
4. 回到该 Worker 的 **Settings → Variables and Secrets**，点击 **Add** 添加 1 个密钥：
   - Type 选择 **Secret**
   - Variable name 填：`GITHUB_TOKEN`
   - Value 粘贴第 1 步复制的 `github_pat_...`
   - 点击 **Deploy / Save**。
5. 复制这个 Worker 的公网地址（例如 `https://civ6-changelog-feedback.你的子域.workers.dev`，若国内访问 `workers.dev` 不稳定，强烈建议在 Worker 的 **Settings → Domains & Routes** 顺手绑定一个免费子域名如 `feedback.maoka.top`！）。

> **进阶（CLI 一键部署）**：如果你电脑已登录 Wrangler，也可以直接在 `worker/` 目录执行：
> ```powershell
> npx wrangler secret put GITHUB_TOKEN
> npx wrangler deploy
> ```

---

## 第 3 步：把 Worker 地址填进 GitHub 仓库 Secrets（30 秒）

1. 打开 `https://github.com/335cut/civ6-mod-changelog/settings/secrets/actions`
2. 点击 **New repository secret**：
   - Name：`VITE_FEEDBACK_ENDPOINT`
   - Secret：粘贴第 2 步拿到的 Worker 地址（例如 `https://feedback.maoka.top` 或 `https://civ6-changelog-feedback.xxx.workers.dev`）
3. 前往仓库 **Actions** 页面 → 点击 **部署更新日志至 GitHub Pages** → 点 **Run workflow** 重新构建一次（约 40 秒完成）。

---

## 完成效果

重新构建上线后，打开 `https://maoka.top` → 点击右上角「反馈建议」：
- 群友直接在网页里点 **「直接提交反馈」**（无需登录、不跳 GitHub），服务端自动校验并写入仓库 Issues；
- 提交成功后自动切换并刷新 **「反馈进度」**，群友当场看到自己刚提交的 `#编号` 挂在列表顶部；
- 你在 GitHub Issues 里回复讨论或关闭 Issue 后，网站「反馈进度」自动实时同步状态！
