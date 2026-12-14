import { useCallback, useEffect, useState } from 'react';
import type { ThemeMode } from '../types/changelog';

const THEME_STORAGE_KEY = 'teampvp-changelog-theme';

/**
 * 读取初始化主题：优先使用本地持久化记录，其次跟随操作系统深浅色偏好
 */
function resolveInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // 隐私模式或禁用存储时静默回退
  }

  if (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }

  return 'light';
}

/**
 * 管理站点深色 / 浅色主题的自定义 Hook
 */
export function useTheme() {
  const [theme, setTheme] = useState<ThemeMode>(resolveInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // 忽略写入异常
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  return {
    theme,
    setTheme,
    toggleTheme,
  };
}
