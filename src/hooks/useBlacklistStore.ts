import { useCallback, useEffect, useMemo, useState } from 'react';
import { INITIAL_BLACKLIST } from '../data/blacklist';
import type { BlacklistEntry } from '../types/blacklist';
import {
  getHighestSeverity,
  parseImportedBlacklistJson,
  validateBlacklistEntry,
} from '../utils/blacklist-utils';

const BLACKLIST_STORAGE_KEY = 'teampvp-blacklist-v1';

const SEVERITY_ORDER = {
  high: 3,
  medium: 2,
  low: 1,
};

/**
 * 排序规则：最近更新时间倒序，同日按最高风险等级与违规次数降序
 */
function sortBlacklist(list: readonly BlacklistEntry[]): BlacklistEntry[] {
  return [...list].sort((a, b) => {
    if (a.updatedAt !== b.updatedAt) {
      return b.updatedAt.localeCompare(a.updatedAt);
    }
    const sevDiff =
      SEVERITY_ORDER[getHighestSeverity(b.tags)] -
      SEVERITY_ORDER[getHighestSeverity(a.tags)];
    if (sevDiff !== 0) {
      return sevDiff;
    }
    return b.incidentsCount - a.incidentsCount;
  });
}

function loadStoredBlacklist(): BlacklistEntry[] {
  try {
    const raw = window.localStorage.getItem(BLACKLIST_STORAGE_KEY);
    if (!raw) {
      return INITIAL_BLACKLIST;
    }
    const result = parseImportedBlacklistJson(raw);
    if (result.ok && result.data) {
      return result.data;
    }
  } catch {
    // 忽略本地存储读取异常，回退官方基线
  }
  return INITIAL_BLACKLIST;
}

export type BlacklistImportStrategy = 'merge' | 'replace';

/**
 * 管理联机黑名单全量数据、权限隔离与本地草稿持久化的自定义 Hook
 * NOTE: 普通访客模式强制只读仓库静态基线（INITIAL_BLACKLIST），杜绝客户端越权篡改。
 */
export function useBlacklistStore(isAdmin: boolean) {
  const [adminEntries, setAdminEntries] = useState<BlacklistEntry[]>(
    loadStoredBlacklist
  );

  const entries = isAdmin ? adminEntries : INITIAL_BLACKLIST;

  const baselineSignature = useMemo(() => JSON.stringify(INITIAL_BLACKLIST), []);
  const currentSignature = useMemo(
    () => JSON.stringify(adminEntries),
    [adminEntries]
  );
  const hasLocalModifications =
    isAdmin && currentSignature !== baselineSignature;

  useEffect(() => {
    if (!isAdmin) {
      return;
    }
    try {
      if (currentSignature !== baselineSignature) {
        window.localStorage.setItem(BLACKLIST_STORAGE_KEY, currentSignature);
      } else {
        window.localStorage.removeItem(BLACKLIST_STORAGE_KEY);
      }
    } catch {
      // 忽略隐私模式写入异常
    }
  }, [baselineSignature, currentSignature, isAdmin]);

  const sortedEntries = useMemo(() => sortBlacklist(entries), [entries]);

  /**
   * 新增或更新一条黑名单记录（按 networkId 自动去重覆盖）
   */
  const saveEntry = useCallback(
    (candidate: Partial<BlacklistEntry>): { ok: boolean; error?: string } => {
      if (!isAdmin) {
        return { ok: false, error: '当前为只读模式，仅管理员可维护黑名单。' };
      }
      const checked = validateBlacklistEntry(candidate);
      if (!checked.ok || !checked.data) {
        return { ok: false, error: checked.error ?? '黑名单记录校验失败。' };
      }
      const clean = checked.data;

      setAdminEntries((prev) => {
        const idx = prev.findIndex(
          (item) =>
            item.id === clean.id ||
            item.networkId.toLowerCase() === clean.networkId.toLowerCase()
        );
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = {
            ...clean,
            createdAt: prev[idx].createdAt || clean.createdAt,
          };
          return next;
        }
        return [clean, ...prev];
      });

      return { ok: true };
    },
    [isAdmin]
  );

  /**
   * 删除指定黑名单记录
   */
  const deleteEntry = useCallback(
    (entryId: string) => {
      if (!isAdmin) {
        return;
      }
      setAdminEntries((prev) => prev.filter((item) => item.id !== entryId));
    },
    [isAdmin]
  );

  /**
   * 从 JSON 导入黑名单记录（支持按 networkId 合并或整表替换）
   */
  const importFromJson = useCallback(
    (
      jsonText: string,
      strategy: BlacklistImportStrategy
    ): { ok: boolean; count?: number; error?: string } => {
      if (!isAdmin) {
        return { ok: false, error: '当前为只读模式，仅管理员可导入黑名单。' };
      }
      const parsed = parseImportedBlacklistJson(jsonText);
      if (!parsed.ok || !parsed.data) {
        return { ok: false, error: parsed.error ?? '导入数据格式无效。' };
      }

      const incoming = parsed.data;
      if (strategy === 'replace') {
        setAdminEntries(incoming);
        return { ok: true, count: incoming.length };
      }

      setAdminEntries((prev) => {
        const merged = [...prev];
        for (const entry of incoming) {
          const idx = merged.findIndex(
            (existing) =>
              existing.networkId.toLowerCase() === entry.networkId.toLowerCase()
          );
          if (idx >= 0) {
            // 合并策略：保留原有曾用名与标签并集，更新最新原因与日期
            const old = merged[idx];
            merged[idx] = {
              ...entry,
              id: old.id,
              aliases: Array.from(new Set([...old.aliases, ...entry.aliases])),
              tags: Array.from(new Set([...old.tags, ...entry.tags])),
              incidentsCount: Math.max(old.incidentsCount, entry.incidentsCount),
              createdAt: old.createdAt || entry.createdAt,
            };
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
   * 撤销本地编辑，恢复仓库官方基线
   */
  const resetToBaseline = useCallback(() => {
    if (!isAdmin) {
      return;
    }
    setAdminEntries(INITIAL_BLACKLIST);
  }, [isAdmin]);

  return {
    entries: sortedEntries,
    hasLocalModifications,
    saveEntry,
    deleteEntry,
    importFromJson,
    resetToBaseline,
  };
}
