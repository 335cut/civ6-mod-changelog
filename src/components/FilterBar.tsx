import React, { useEffect, useRef } from 'react';
import { MODULE_CATEGORIES } from '../data/mod-metadata';
import type { ModuleFilterValue } from '../hooks/useReleaseFilter';
import { CloseIcon, ResetIcon, SearchIcon } from './Icons';

interface FilterBarProps {
  searchQuery: string;
  selectedModule: ModuleFilterValue;
  isFiltering: boolean;
  matchedReleaseCount: number;
  matchedChangeCount: number;
  onSearchChange: (value: string) => void;
  onModuleChange: (value: ModuleFilterValue) => void;
  onResetFilters: () => void;
}

/**
 * 检索与模块筛选工具栏
 * NOTE: 绑定快捷键「/」快速聚焦搜索框，仅保留「模块」筛选，去除冗余的变更类型按钮。
 */
export const FilterBar: React.FC<FilterBarProps> = ({
  searchQuery,
  selectedModule,
  isFiltering,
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

  return (
    <section className="filter-panel" aria-label="日志搜索与模块筛选">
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
            placeholder="搜索文明、建筑、机制或版本号（如：马其顿、蹴球场、吸血鬼城堡、造船厂）"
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

      <div className="filter-groups">
        <div className="pill-group" role="group" aria-label="按模块筛选">
          <span className="pill-group-label">模块</span>
          <button
            type="button"
            className={`filter-pill ${selectedModule === 'all' ? 'is-active' : ''}`}
            onClick={() => onModuleChange('all')}
          >
            全部
          </button>
          {MODULE_CATEGORIES.map((category) => (
            <button
              key={category.id}
              type="button"
              className={`filter-pill ${selectedModule === category.id ? 'is-active' : ''}`}
              onClick={() => onModuleChange(category.id)}
            >
              {category.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {isFiltering && (
        <div className="filter-status-row">
          <span>
            命中 <strong>{matchedReleaseCount}</strong> 个版本，共{' '}
            <strong>{matchedChangeCount}</strong> 条变更记录
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onResetFilters}
          >
            <ResetIcon size={13} />
            <span>清空筛选</span>
          </button>
        </div>
      )}
    </section>
  );
};
