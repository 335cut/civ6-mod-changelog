import { useCallback, useMemo, useState } from 'react';
import type { ReleaseEntry } from '../types/changelog';

/** 四个独立拆分的业务模块标识 */
export type DedicatedModuleId = 'base' | 'secret-societies' | 'map' | 'monopolies';

/** 顶部五大板块视图：首页（完整版本总览） + 四个独立拆分模块 */
export type ModuleFilterValue = 'home' | DedicatedModuleId;

export interface ModuleViewTab {
  id: ModuleFilterValue;
  label: string;
  description: string;
}

/** 站点五大板块元数据（顺序决定顶部导航栏与展示顺序） */
export const MODULE_VIEW_TABS: readonly ModuleViewTab[] = [
  {
    id: 'home',
    label: '首页',
    description: '按版本完整总览每次发布的全部更新内容',
  },
  {
    id: 'base',
    label: '基础',
    description: '已自动拆出各版本中属于「基础」模块的文明、领袖与建筑更新',
  },
  {
    id: 'secret-societies',
    label: '结社',
    description: '已自动拆出各版本中属于「结社」模块的秘密结社机制与修复',
  },
  {
    id: 'map',
    label: '地图',
    description: '已自动拆出各版本中属于「地图」模块的地图融合与建房选项更新',
  },
  {
    id: 'monopolies',
    label: '行业',
    description: '已自动拆出各版本中属于「行业」模块的垄断与公司模式更新',
  },
];

/** 经过板块拆分与关键词检索后的版本展示模型 */
export interface FilteredReleaseView {
  release: ReleaseEntry;
  /** 仅包含命中当前板块与搜索条件的变更条目 */
  matchedChanges: ReleaseEntry['changes'];
  /** 该版本是否被条件部分过滤 */
  isPartiallyFiltered: boolean;
}

/**
 * 管理「首页 + 四大独立模块自动拆分」与关键词检索的自定义 Hook
 * NOTE: 在首页展示完整版本更新；切入基础/结社/地图/行业时，自动将各版本里对应模块的条目拆分展示。
 */
export function useReleaseFilter(releases: readonly ReleaseEntry[]) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedModule, setSelectedModule] = useState<ModuleFilterValue>('home');

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const hasSearchQuery = normalizedQuery.length > 0;
  const isFiltering = hasSearchQuery || selectedModule !== 'home';

  const resetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedModule('home');
  }, []);

  /** 统计首页总条目数及四个独立模块各拆出的条目数，供顶部板块徽标展示 */
  const moduleChangeCounts = useMemo<Record<ModuleFilterValue, number>>(() => {
    const counts: Record<ModuleFilterValue, number> = {
      home: 0,
      base: 0,
      'secret-societies': 0,
      map: 0,
      monopolies: 0,
    };

    for (const release of releases) {
      counts.home += release.changes.length;
      for (const change of release.changes) {
        if (
          change.module === 'base' ||
          change.module === 'secret-societies' ||
          change.module === 'map' ||
          change.module === 'monopolies'
        ) {
          counts[change.module] += 1;
        }
      }
    }

    return counts;
  }, [releases]);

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
        hasSearchQuery &&
        (release.version.toLowerCase().includes(normalizedQuery) ||
          release.title.toLowerCase().includes(normalizedQuery) ||
          release.summary.toLowerCase().includes(normalizedQuery) ||
          release.date.includes(normalizedQuery));

      const matchedChanges = release.changes.filter((change) => {
        const moduleMatch =
          selectedModule === 'home' || change.module === selectedModule;

        if (!moduleMatch) {
          return false;
        }

        if (!hasSearchQuery) {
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
  }, [hasSearchQuery, isFiltering, normalizedQuery, releases, selectedModule]);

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
    hasSearchQuery,
    isFiltering,
    moduleChangeCounts,
    filteredReleases,
    matchedChangeTotal,
    resetFilters,
  };
}
