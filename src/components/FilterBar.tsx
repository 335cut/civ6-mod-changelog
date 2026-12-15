import React, { useEffect, useRef } from 'react';
import {
  MODULE_VIEW_TABS,
  type ModuleFilterValue,
} from '../hooks/useReleaseFilter';
import { CloseIcon, ResetIcon, SearchIcon } from './Icons';

interface FilterBarProps {
  searchQuery: string;
  selectedModule: ModuleFilterValue;
  moduleChangeCounts: Record<ModuleFilterValue, number>;
  hasSearchQuery: boolean;
  matchedReleaseCount: number;
  matchedChangeCount: number;
  onSearchChange: (value: string) => void;
  onModuleChange: (value: ModuleFilterValue) => void;
  onResetFilters: () => void;
}

/**
 * 五大板块导航与关键词检索工具栏
 * NOTE: 顶部提供「首页 | 基础 | 结社 | 地图 | 行业」五个独立板块，首页展示完整版本总览，
 * 四个分模块自动从各版本记录中拆出对应内容；绑定快捷键「/」快速聚焦搜索框。
 */
export const FilterBar: React.FC<FilterBarProps> = ({
  searchQuery,
  selectedModule,
  moduleChangeCounts,
  hasSearchQuery,
  matchedReleaseCount,
  matchedChangeCount,
  onSearchChange,
  onModuleChange,
  onResetFilters,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const isEditingField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if (!isEditingField) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const activeTabMeta =
    MODULE_VIEW_TABS.find((tab) => tab.id === selectedModule) ??
    MODULE_VIEW_TABS[0];

  return (
    <section className="filter-panel" aria-label="板块导航与日志搜索">
      <div className="module-tabs-bar" role="tablist" aria-label="更新模块切换">
        {MODULE_VIEW_TABS.map((tab) => {
          const isActive = selectedModule === tab.id;
          const count = moduleChangeCounts[tab.id] ?? 0;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`module-tab-btn ${isActive ? 'is-active' : ''}`}
              onClick={() => onModuleChange(tab.id)}
            >
              <span>{tab.label}</span>
              {tab.id !== 'home' && (
                <span className="module-tab-count">{count}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="search-row">
        <div className="search-input-wrap">
          <span className="search-icon">
            <SearchIcon />
          </span>
          <input
            ref={inputRef}
            type="search"
            className="search-input"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="搜索文明、建筑、地图或版本号（如：马其顿、蹴球场、竖向大陆、结社）"
            aria-label="搜索更新日志"
          />
          {searchQuery ? (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => onSearchChange('')}
              aria-label="清空搜索词"
            >
              <CloseIcon size={13} />
            </button>
          ) : (
            <kbd className="search-kbd" aria-hidden="true">
              /
            </kbd>
          )}
        </div>
      </div>

      {(selectedModule !== 'home' || hasSearchQuery) && (
        <div className="filter-status-row">
          <span>
            {hasSearchQuery ? (
              <>
                当前「{activeTabMeta.label}」板块命中{' '}
                <strong>{matchedReleaseCount}</strong> 个版本，共{' '}
                <strong>{matchedChangeCount}</strong> 条记录
              </>
            ) : (
              <>
                {activeTabMeta.description}（共{' '}
                <strong>{matchedChangeCount}</strong> 条）
              </>
            )}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onResetFilters}
          >
            <ResetIcon size={13} />
            <span>{hasSearchQuery ? '清空筛选' : '返回首页'}</span>
          </button>
        </div>
      )}
    </section>
  );
};
