import { useCallback, useMemo, useState } from 'react';
import type { ChangeType, ModuleCategory, ReleaseEntry } from '../types/changelog';

export type ModuleFilterValue = 'all' | ModuleCategory;
export type ChangeTypeFilterValue = 'all' | ChangeType;

/** 经过筛选后的版本展示模型 */
export interface FilteredReleaseView {
  release: ReleaseEntry;
  /** 仅包含命中当前条件的变更条目 */
  matchedChanges: ReleaseEntry['changes'];
  /** 该版本是否被条件部分过滤 */
  isPartiallyFiltered: boolean;
}

/**
 * 管理关键词检索、子模块筛选与变更类型筛选的自定义 Hook
 * @param releases 原始已排序版本列表
 */
export function useReleaseFilter(releases: readonly ReleaseEntry[]) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedModule, setSelectedModule] = useState<ModuleFilterValue>('all');
  const [selectedChangeType, setSelectedChangeType] =
    useState<ChangeTypeFilterValue>('all');

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const isFiltering =
    normalizedQuery.length > 0 ||
    selectedModule !== 'all' ||
    selectedChangeType !== 'all';

  const resetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedModule('all');
    setSelectedChangeType('all');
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
        const moduleMatch =
          selectedModule === 'all' ||
          change.module === selectedModule ||
          release.module === selectedModule;

        const typeMatch =
          selectedChangeType === 'all' || change.type === selectedChangeType;

        if (!moduleMatch || !typeMatch) {
          return false;
        }

        if (!normalizedQuery) {
          return true;
        }

        // 若版本标题/版本号本身命中关键词，则放行该版本下符合模块与类型条件的全部条目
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
  }, [isFiltering, normalizedQuery, releases, selectedChangeType, selectedModule]);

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
    selectedChangeType,
    setSelectedChangeType,
    isFiltering,
    filteredReleases,
    matchedChangeTotal,
    resetFilters,
  };
}
