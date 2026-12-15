import { useCallback, useMemo, useState } from 'react';
import { normalizeBoardCategory } from '../data/mod-metadata';
import type { CoreBoardCategory, ReleaseEntry } from '../types/changelog';

export type BoardFilterValue = 'all' | CoreBoardCategory;

/** 经过筛选后的版本展示模型 */
export interface FilteredReleaseView {
  release: ReleaseEntry;
  /** 仅包含命中当前条件的变更条目 */
  matchedChanges: ReleaseEntry['changes'];
  /** 该版本是否被条件部分过滤 */
  isPartiallyFiltered: boolean;
}

/**
 * 管理关键词检索与四大游戏板块筛选的自定义 Hook
 * NOTE: 移除了零碎的「新增/平衡/调整/修复/移除」类型筛选与「整合包」抽象分类，
 * 并自动区分「最新续更内容」与「原分包历史基线」，让首屏聚焦最新改动、搜索穿透全量历史。
 */
export function useReleaseFilter(releases: readonly ReleaseEntry[]) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBoard, setSelectedBoard] = useState<BoardFilterValue>('all');

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;
  const isFiltering = isSearching || selectedBoard !== 'all';

  const resetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedBoard('all');
  }, []);

  const filteredReleases = useMemo<FilteredReleaseView[]>(() => {
    if (!isFiltering) {
      return releases.map((release) => ({
        release,
        matchedChanges: release.changes,
        isPartiallyFiltered: false,
      }));
    }

    const results: FilteredReleaseView[] = [];

    for (const release of releases) {
      const releaseHeaderMatchesQuery =
        isSearching &&
        (release.version.toLowerCase().includes(normalizedQuery) ||
          release.title.toLowerCase().includes(normalizedQuery) ||
          release.summary.toLowerCase().includes(normalizedQuery) ||
          release.date.includes(normalizedQuery));

      const matchedChanges = release.changes.filter((change) => {
        const changeBoard = normalizeBoardCategory(change.module);
        const boardMatch =
          selectedBoard === 'all' || changeBoard === selectedBoard;

        if (!boardMatch) {
          return false;
        }

        if (!isSearching) {
          return true;
        }

        if (releaseHeaderMatchesQuery) {
          return true;
        }

        const inTarget = change.target
          ? change.target.toLowerCase().includes(normalizedQuery)
          : false;
        const inContent = change.content.toLowerCase().includes(normalizedQuery);

        return inTarget || inContent;
      });

      if (matchedChanges.length > 0) {
        results.push({
          release,
          matchedChanges,
          isPartiallyFiltered: matchedChanges.length < release.changes.length,
        });
      }
    }

    return results;
  }, [isFiltering, isSearching, normalizedQuery, releases, selectedBoard]);

  // 将展示列表清晰拆分为「最新续更」与「原版历史基线归档」
  const latestViews = useMemo(
    () => filteredReleases.filter((item) => !item.release.isLegacyBaseline),
    [filteredReleases]
  );

  const legacyViews = useMemo(
    () => filteredReleases.filter((item) => Boolean(item.release.isLegacyBaseline)),
    [filteredReleases]
  );

  const matchedChangeTotal = useMemo(
    () =>
      filteredReleases.reduce((sum, item) => sum + item.matchedChanges.length, 0),
    [filteredReleases]
  );

  return {
    searchQuery,
    setSearchQuery,
    selectedBoard,
    setSelectedBoard,
    isSearching,
    isFiltering,
    filteredReleases,
    latestViews,
    legacyViews,
    matchedChangeTotal,
    resetFilters,
  };
}
