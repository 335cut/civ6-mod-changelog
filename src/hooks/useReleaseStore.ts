import { useCallback, useEffect, useMemo, useState } from 'react';
import { INITIAL_RELEASES } from '../data/initial-releases';
import type { ReleaseEntry } from '../types/changelog';
import {
  parseImportedReleasesJson,
  validateReleaseEntry,
} from '../utils/release-validator';

const RELEASES_STORAGE_KEY = 'teampvp-changelog-releases-v1';

/**
 * 排序规则：置顶版本靠前，其次按发布日期倒序，同日期保持既有顺序
 */
function sortReleases(list: readonly ReleaseEntry[]): ReleaseEntry[] {
  return [...list].sort((a, b) => {
    const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
    if (pinDiff !== 0) {
      return pinDiff;
    }
    if (a.date !== b.date) {
      return b.date.localeCompare(a.date);
    }
    return 0;
  });
}

/**
 * 从 localStorage 恢复版本列表；若无缓存或数据损坏则回退到内置基线
 */
function loadStoredReleases(): ReleaseEntry[] {
  try {
    const raw = window.localStorage.getItem(RELEASES_STORAGE_KEY);
    if (!raw) {
      return INITIAL_RELEASES;
    }
    const result = parseImportedReleasesJson(raw);
    if (result.ok && result.data && result.data.length > 0) {
      return result.data;
    }
  } catch {
    // 忽略本地存储读取异常，回退基线数据
  }
  return INITIAL_RELEASES;
}

/** 导入合并策略 */
export type ImportStrategy = 'replace' | 'merge';

/**
 * 管理更新日志全量状态、增删改查、导入导出与本地持久化的自定义 Hook
 * @param isAdmin 是否处于管理员模式；普通访客模式下强制返回内置官方基线数据，屏蔽一切写操作。
 */
export function useReleaseStore(isAdmin: boolean) {
  const [adminReleases, setAdminReleases] = useState<ReleaseEntry[]>(
    loadStoredReleases
  );

  const releases = isAdmin ? adminReleases : INITIAL_RELEASES;

  const baselineSignature = useMemo(() => JSON.stringify(INITIAL_RELEASES), []);
  const currentSignature = useMemo(
    () => JSON.stringify(adminReleases),
    [adminReleases]
  );
  const hasLocalModifications =
    isAdmin && currentSignature !== baselineSignature;

  useEffect(() => {
    if (!isAdmin) {
      return;
    }
    try {
      if (currentSignature !== baselineSignature) {
        window.localStorage.setItem(RELEASES_STORAGE_KEY, currentSignature);
      } else {
        window.localStorage.removeItem(RELEASES_STORAGE_KEY);
      }
    } catch {
      // 存储空间不足或隐私模式时忽略写入错误
    }
  }, [baselineSignature, currentSignature, isAdmin]);

  const sortedReleases = useMemo(() => sortReleases(releases), [releases]);

  const totalChangeCount = useMemo(
    () => releases.reduce((total, release) => total + release.changes.length, 0),
    [releases]
  );

  /**
   * 新增或更新一条版本记录（仅管理员可调用）
   */
  const saveRelease = useCallback(
    (candidate: ReleaseEntry): { ok: boolean; error?: string } => {
      if (!isAdmin) {
        return { ok: false, error: '当前为只读模式，仅管理员可执行修改。' };
      }
      const validated = validateReleaseEntry(candidate);
      if (!validated.ok || !validated.data) {
        return { ok: false, error: validated.error ?? '版本数据校验未通过。' };
      }

      const cleanEntry = validated.data;
      setAdminReleases((prev) => {
        const existingIndex = prev.findIndex((item) => item.id === cleanEntry.id);
        if (existingIndex >= 0) {
          const next = [...prev];
          next[existingIndex] = cleanEntry;
          return next;
        }
        return [cleanEntry, ...prev];
      });

      return { ok: true };
    },
    [isAdmin]
  );

  /**
   * 删除指定版本记录（仅管理员可调用）
   */
  const deleteRelease = useCallback(
    (releaseId: string) => {
      if (!isAdmin) {
        return;
      }
      setAdminReleases((prev) => prev.filter((item) => item.id !== releaseId));
    },
    [isAdmin]
  );

  /**
   * 切换版本置顶状态（仅管理员可调用）
   */
  const togglePinRelease = useCallback(
    (releaseId: string) => {
      if (!isAdmin) {
        return;
      }
      setAdminReleases((prev) =>
        prev.map((item) =>
          item.id === releaseId ? { ...item, isPinned: !item.isPinned } : item
        )
      );
    },
    [isAdmin]
  );

  /**
   * 从 JSON 字符串导入版本记录（仅管理员可调用）
   * @param jsonText 原始 JSON 文本
   * @param strategy replace 覆盖全量；merge 按 id 或版本号合并更新
   */
  const importFromJson = useCallback(
    (
      jsonText: string,
      strategy: ImportStrategy
    ): { ok: boolean; count?: number; error?: string } => {
      if (!isAdmin) {
        return { ok: false, error: '当前为只读模式，仅管理员可导入数据。' };
      }
      const result = parseImportedReleasesJson(jsonText);
      if (!result.ok || !result.data) {
        return { ok: false, error: result.error ?? '导入数据格式无效。' };
      }

      const incoming = result.data;

      if (strategy === 'replace') {
        setAdminReleases(incoming);
        return { ok: true, count: incoming.length };
      }

      setAdminReleases((prev) => {
        const merged = [...prev];
        for (const entry of incoming) {
          const idx = merged.findIndex(
            (existing) => existing.id === entry.id || existing.version === entry.version
          );
          if (idx >= 0) {
            merged[idx] = { ...entry, id: merged[idx].id };
          } else {
            merged.unshift(entry);
          }
        }
        return merged;
      });

      return { ok: true, count: incoming.length };
    },
    [isAdmin]
  );

  /**
   * 重置本地修改，恢复为内置初始日志基线（仅管理员可调用）
   */
  const resetToBaseline = useCallback(() => {
    if (!isAdmin) {
      return;
    }
    setAdminReleases(INITIAL_RELEASES);
  }, [isAdmin]);

  return {
    releases: sortedReleases,
    totalChangeCount,
    hasLocalModifications,
    saveRelease,
    deleteRelease,
    togglePinRelease,
    importFromJson,
    resetToBaseline,
  };
}
