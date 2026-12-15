import { useCallback, useEffect, useState } from 'react';

const ADMIN_SESSION_KEY = 'ntpvp-changelog-admin-session-v1';

/**
 * 从构建环境变量读取管理员口令的 SHA-256 十六进制哈希
 * NOTE: 前端源码绝不硬编码明文口令；若未配置该环境变量，生产环境将完全锁定为纯只读发布站点。
 */
const CONFIGURED_PASSCODE_HASH = (
  import.meta.env.VITE_ADMIN_PASSCODE_HASH ?? ''
)
  .trim()
  .toLowerCase();

/**
 * 使用浏览器原生 Web Crypto API 计算 UTF-8 字符串的 SHA-256 十六进制摘要
 */
async function sha256Hex(plainText: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API is unavailable in this context.');
  }
  const encoded = new TextEncoder().encode(plainText);
  const digestBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digestBuffer);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * 常量时间字符串比对，降低口令校验侧信道差异
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * 检查当前 URL 是否携带显式管理员登录入口参数（?admin=1）
 */
function hasAdminQueryTrigger(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('admin') === '1';
  } catch {
    return false;
  }
}

/**
 * 清理地址栏中的 ?admin=1 参数，避免管理员或访客顺手复制分享出带入口参数的链接
 */
function stripAdminQueryParam(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('admin')) {
      return;
    }
    url.searchParams.delete('admin');
    const cleanRelativeUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, '', cleanRelativeUrl);
  } catch {
    // 忽略异常环境下的 history API 限制
  }
}

/**
 * 从 sessionStorage 恢复当前标签页的管理员登录态
 * NOTE: 仅使用 sessionStorage 而非 localStorage，关闭浏览器标签页后自动失效。
 */
function loadInitialAdminState(): boolean {
  if (import.meta.env.DEV) {
    return true;
  }
  if (!CONFIGURED_PASSCODE_HASH) {
    return false;
  }
  try {
    const savedHash = window.sessionStorage.getItem(ADMIN_SESSION_KEY);
    return Boolean(savedHash && timingSafeEqual(savedHash, CONFIGURED_PASSCODE_HASH));
  } catch {
    return false;
  }
}

/**
 * 管理站点管理员权限状态的自定义 Hook
 * - 普通访客（生产默认）：严格只读，不展示任何发布、编辑、删除、导入或上传控件。
 * - 本地开发模式（npm run dev）：自动赋予管理员维护权限，便于本地可视化编辑后同步源码。
 * - 生产环境管理员：仅当构建时注入了 VITE_ADMIN_PASSCODE_HASH，才可通过 ?admin=1 或 Ctrl+Shift+L 验密解锁。
 */
export function useAdminAuth() {
  const isDevMode = Boolean(import.meta.env.DEV);
  const canUnlockOnline = CONFIGURED_PASSCODE_HASH.length === 64;

  const [isAdmin, setIsAdmin] = useState<boolean>(loadInitialAdminState);
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(
    () => !isDevMode && hasAdminQueryTrigger() && !loadInitialAdminState()
  );

  // 首次通过 ?admin=1 触发入口后立即清理地址栏，避免刷新重复弹窗或误分享入口链接
  useEffect(() => {
    if (hasAdminQueryTrigger()) {
      stripAdminQueryParam();
    }
  }, []);

  // 监听管理员隐蔽快捷键 Ctrl + Shift + L（不在界面暴露普通用户入口）
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === 'l'
      ) {
        event.preventDefault();
        if (!isAdmin) {
          setLoginModalOpen(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAdmin]);

  /**
   * 校验管理员口令并解锁当前会话管理权限
   */
  const unlockWithPasscode = useCallback(
    async (rawPasscode: string): Promise<{ ok: boolean; error?: string }> => {
      if (isDevMode) {
        setIsAdmin(true);
        setLoginModalOpen(false);
        stripAdminQueryParam();
        return { ok: true };
      }

      if (!canUnlockOnline) {
        return {
          ok: false,
          error:
            '当前线上站点已锁定为纯只读发布模式，请管理员在本地开发环境（npm run dev）或通过 GitHub 仓库直接提交更新。',
        };
      }

      const trimmed = rawPasscode.trim();
      if (!trimmed) {
        return { ok: false, error: '请输入管理员口令。' };
      }

      try {
        const hash = await sha256Hex(trimmed);
        if (!timingSafeEqual(hash, CONFIGURED_PASSCODE_HASH)) {
          return { ok: false, error: '管理员口令不正确。' };
        }
        try {
          window.sessionStorage.setItem(ADMIN_SESSION_KEY, hash);
        } catch {
          // 隐私模式无法写入 sessionStorage 时仅保持内存态
        }
        setIsAdmin(true);
        setLoginModalOpen(false);
        stripAdminQueryParam();
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: '当前浏览器环境不支持安全摘要校验，请在 HTTPS 页面下重试。',
        };
      }
    },
    [canUnlockOnline, isDevMode]
  );

  /**
   * 退出管理员模式，立即切回普通访客只读视角
   */
  const logoutAdmin = useCallback(() => {
    try {
      window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // 忽略清理异常
    }
    setIsAdmin(false);
    stripAdminQueryParam();
  }, []);

  const closeLoginModal = useCallback(() => {
    setLoginModalOpen(false);
    stripAdminQueryParam();
  }, []);

  return {
    isAdmin,
    isDevMode,
    canUnlockOnline,
    loginModalOpen,
    unlockWithPasscode,
    logoutAdmin,
    closeLoginModal,
  };
}
