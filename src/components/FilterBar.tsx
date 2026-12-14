import React, { useEffect, useRef } from 'react';
import { CHANGE_TYPES, MODULE_CATEGORIES } from '../data/mod-metadata';
import type {
  ChangeTypeFilterValue,
  ModuleFilterValue,
} from '../hooks/useReleaseFilter';
import { CloseIcon, ResetIcon, SearchIcon } from './Icons';

interface FilterBarProps {
  searchQuery: string;
  selectedModule: ModuleFilterValue;
  selectedChangeType: ChangeTypeFilterValue;
  isFiltering: boolean;
  matchedReleaseCount: number;
  matchedChangeCount: number;
  onSearchChange: (value: string) => void;
  onModuleChange: (value: ModuleFilterValue) => void;
  onChangeTypeChange: (value: ChangeTypeFilterValue) => void;
  onResetFilters: () => void;
}

/**
 * 检索与多维筛选工具栏
 * NOTE: 绑定快捷键「/」快速聚焦搜索框，提升玩家查阅特定文明或建筑改动时的效率。
 */
export const FilterBar: React.FC<FilterBarProps> = ({
  searchQuery,
  selectedModule,
  selectedChangeType,
  isFiltering,
  matchedReleaseCount,
  matchedChangeCount,
  onSearchChange,
  onModuleChange,
  onChangeTypeChange,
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
    <section className="filter-panel" aria-label="日志搜索与筛选">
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
            placeholder="搜索文明、建筑、机制或版本号（如：吸血鬼城堡、造船厂、瑞典、西班牙、垄断）"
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

        <div className="pill-group" role="group" aria-label="按变更类型筛选">
          <span className="pill-group-label">类型</span>
          <button
            type="button"
            className={`filter-pill ${selectedChangeType === 'all' ? 'is-active' : ''}`}
            onClick={() => onChangeTypeChange('all')}
          >
            全部
          </button>
          {CHANGE_TYPES.map((typeMeta) => (
            <button
              key={typeMeta.id}
              type="button"
              className={`filter-pill ${selectedChangeType === typeMeta.id ? 'is-active' : ''}`}
              onClick={() => onChangeTypeChange(typeMeta.id)}
            >
              {typeMeta.shortLabel}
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
