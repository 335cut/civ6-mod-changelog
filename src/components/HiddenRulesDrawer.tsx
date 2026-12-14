import React, { useEffect, useMemo, useState } from 'react';
import { HIDDEN_RULES } from '../data/mod-metadata';
import { HighlightText } from './HighlightText';
import { CloseIcon, SearchIcon } from './Icons';

interface HiddenRulesDrawerProps {
  onClose: () => void;
}

type RuleCategoryFilter = 'all' | 'base-mechanics' | 'map-notes';

/**
 * 百科外隐藏机制与建房须知侧滑抽屉
 * NOTE: 收录文明百科中不会明示的 20 条基础对战规则与 5 条建房/地图注意事项，方便对局前速查。
 */
const HiddenRulesDrawer: React.FC<HiddenRulesDrawerProps> = ({ onClose }) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<RuleCategoryFilter>('all');

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const filteredRules = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return HIDDEN_RULES.filter((rule) => {
      const catMatch = category === 'all' || rule.category === category;
      if (!catMatch) {
        return false;
      }
      if (!normalized) {
        return true;
      }
      return rule.content.toLowerCase().includes(normalized);
    });
  }, [category, query]);

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hidden-rules-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="drawer-panel">
        <div className="modal-header">
          <div>
            <h2 id="hidden-rules-title">隐藏机制与建房须知</h2>
            <p>文明百科未显式标注的核心平衡机制与联机地图提示</p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="关闭抽屉"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="modal-body">
          <div className="search-input-wrap">
            <span className="search-icon">
              <SearchIcon />
            </span>
            <input
              type="search"
              className="search-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="检索规则（如：城墙、总督、港口、宣战、冻土）"
              aria-label="搜索隐藏机制"
            />
          </div>

          <div className="pill-group">
            <button
              type="button"
              className={`filter-pill ${category === 'all' ? 'is-active' : ''}`}
              onClick={() => setCategory('all')}
            >
              全部 ({HIDDEN_RULES.length})
            </button>
            <button
              type="button"
              className={`filter-pill ${category === 'base-mechanics' ? 'is-active' : ''}`}
              onClick={() => setCategory('base-mechanics')}
            >
              基础隐藏机制 (20)
            </button>
            <button
              type="button"
              className={`filter-pill ${category === 'map-notes' ? 'is-active' : ''}`}
              onClick={() => setCategory('map-notes')}
            >
              建房与地图须知 (5)
            </button>
          </div>

          <div className="rule-list">
            {filteredRules.length === 0 ? (
              <div className="empty-state" style={{ padding: '32px 16px' }}>
                <p>没有匹配的机制条目</p>
              </div>
            ) : (
              filteredRules.map((rule) => (
                <div key={rule.id} className="rule-row">
                  <span className="rule-index">{rule.indexLabel}</span>
                  <span>
                    <HighlightText text={rule.content} query={query} />
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default HiddenRulesDrawer;
