/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 可选：线上管理员口令的 SHA-256 十六进制哈希（由构建环境或 GitHub Secrets 注入） */
  readonly VITE_ADMIN_PASSCODE_HASH?: string;
  /** 可选：用户反馈在线直传接口 URL（如 Formspree / Web3Forms / 自建 FastAPI 后端） */
  readonly VITE_FEEDBACK_ENDPOINT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

