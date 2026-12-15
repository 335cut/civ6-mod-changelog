import React, { useEffect, useRef } from 'react';
import { BOARD_CATEGORIES } from '../data/mod-metadata';
import type { BoardFilterValue } from '../hooks/useReleaseFilter';
import { CloseIcon, ResetIcon, SearchIcon } from './Icons';

interface FilterBarProps {
  searchQuery: string;
  selectedBoard: BoardFilterValue;
  isFiltering: boolean;
  matchedReleaseCount: number;
  matchedChangeCount: number;
  onSearchChange: (value: string) => void;
  onBoardChange: (value: BoardFilterValue) => void;
  onResetFilters: () => void;
}

/**
 * 极简搜索与四大游戏板块切换栏
 * NOTE: 仅保留玩家高频使用的全局搜索（支持快捷键 /）与四大直白板块切换，移除繁琐的类型拆分按钮。
 */
export const FilterBar: React.FC<FilterBarProps> = ({
  searchQuery,
  selectedBoard,
  isFiltering,
  matchedReleaseCount,
  matchedChangeCount,
  onSearchChange,
  onBoardChange,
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
    <section className="filter-panel" aria-label="搜索与板块切换">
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
            placeholder="搜索文明、领袖、建筑、结社或地图（例如：马其顿、蹴球场、竖向大陆、吸血鬼）"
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

      <div className="board-tabs-scroll" role="tablist" aria-label="按游戏板块查看">
        <button
          type="button"
          role="tab"
          aria-selected={selectedBoard === 'all'}
          className={`board-tab-pill ${selectedBoard === 'all' ? 'is-active' : ''}`}
          onClick={() => onBoardChange('all')}
        >
          全部板块
        </button>

        {BOARD_CATEGORIES.map((board) => (
          <button
            key={board.id}
            type="button"
            role="tab"
            aria-selected={selectedBoard === board.id}
            className={`board-tab-pill ${selectedBoard === board.id ? 'is-active' : ''}`}
            onClick={() => onBoardChange(board.id)}
          >
            {board.label}
          </button>
        ))}
      </div>

      {isFiltering && (
        <div className="filter-status-row">
          <span>
            命中 <strong>{matchedReleaseCount}</strong> 个版本，共{' '}
            <strong>{matchedChangeCount}</strong> 条记录
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onResetFilters}
          >
            <ResetIcon size={13} />
            <span>重置</span>
          </button>
        </div>
      )}
    </section>
  );
};
