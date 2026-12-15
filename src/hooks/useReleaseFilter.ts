import { useCallback, useMemo, useState } from 'react';
import type { ModuleCategory, ReleaseEntry } from '../types/changelog';

export type ModuleFilterValue = 'all' | ModuleCategory;

/** 经过筛选后的版本展示模型 */
export interface FilteredReleaseView {
  release: ReleaseEntry;
  /** 仅包含命中当前条件的变更条目 */
  matchedChanges: ReleaseEntry['changes'];
  /** 该版本是否被条件部分过滤 */
  isPartiallyFiltered: boolean;
}

/**
 * 管理关键词检索与模块筛选的自定义 Hook
 * NOTE: 移除冗余的新增/平衡/调整/修复类型筛选，保留高频的搜索与按模块筛选。
 */
export function useReleaseFilter(releases: readonly ReleaseEntry[]) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedModule, setSelectedModule] = useState<ModuleFilterValue>('all');

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const isFiltering =
    normalizedQuery.length > 0 || selectedModule !== 'all';

  const resetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedModule('all');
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
        normalizedQuery.length > 0 &&
        (release.version.toLowerCase().includes(normalizedQuery) ||
          release.title.toLowerCase().includes(normalizedQuery) ||
          release.summary.toLowerCase().includes(normalizedQuery) ||
          release.date.includes(normalizedQuery));

      const matchedChanges = release.changes.filter((change) => {
        // 按模块筛选时优先精确匹配变更条目所属模块，确保点击「基础」只看到基础内容、点「结社」只看到结社内容
        const moduleMatch =
          selectedModule === 'all' || change.module === selectedModule;

        if (!moduleMatch) {
          return false;
        }

        if (!normalizedQuery) {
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
  }, [isFiltering, normalizedQuery, releases, selectedModule]);

  const matchedChangeTotal = useMemo(
    () =>
      filteredReleases.reduce((sum, item) => sum + item.matchedChanges.length, 0),
    [filteredReleases]
  );

  return {
    searchQuery,
    setSearchQuery,
    selectedModule,
    setSelectedModule,
    isFiltering,
    filteredReleases,
    matchedChangeTotal,
    resetFilters,
  };
}
