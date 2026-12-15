/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 可选：线上管理员口令的 SHA-256 十六进制哈希（由构建环境或 GitHub Secrets 注入） */
  readonly VITE_ADMIN_PASSCODE_HASH?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

