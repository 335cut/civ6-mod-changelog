import React from 'react';
import { MOD_METADATA } from '../data/mod-metadata';
import type { ModuleFilterValue } from '../hooks/useReleaseFilter';
import type { ReleaseEntry } from '../types/changelog';

interface SidebarTimelineProps {
  releases: readonly ReleaseEntry[];
  activeReleaseId: string | null;
  selectedModule: ModuleFilterValue;
  onSelectRelease: (releaseId: string) => void;
  onSelectModule: (module: ModuleFilterValue) => void;
}

/**
 * 左侧粘性目录栏：上方展示版本时间线导航，下方展示内置 4 子模组基线速览
 */
export const SidebarTimeline: React.FC<SidebarTimelineProps> = ({
  releases,
  activeReleaseId,
  selectedModule,
  onSelectRelease,
  onSelectModule,
}) => {
  return (
    <aside className="sidebar" aria-label="版本目录与子模块导航">
      <div>
        <h2 className="sidebar-block-title">
          <span>版本时间线</span>
          <span>{releases.length}</span>
        </h2>

        {releases.length === 0 ? (
          <p className="timeline-label">当前筛选条件下暂无版本</p>
        ) : (
          <nav className="timeline-nav" aria-label="快速跳转至版本">
            {releases.map((release) => {
              const isActive = release.id === activeReleaseId;
              return (
                <button
                  key={release.id}
                  type="button"
                  className={`timeline-item ${isActive ? 'is-active' : ''}`}
                  onClick={() => onSelectRelease(release.id)}
                >
                  <span className="timeline-item-row">
                    <span className="timeline-version">{release.version}</span>
                    <span className="timeline-date">{release.date}</span>
                  </span>
                  <span className="timeline-label">{release.title}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      <div>
        <h2 className="sidebar-block-title">
          <span>包含子模块基线</span>
          {selectedModule !== 'all' && (
            <button
              type="button"
              className="btn-ghost"
              style={{
                border: 'none',
                fontSize: '0.72rem',
                padding: '0 4px',
                color: 'var(--accent-text)',
              }}
              onClick={() => onSelectModule('all')}
            >
              查看全部
            </button>
          )}
        </h2>

        <div className="submod-card">
          {MOD_METADATA.subMods.map((sub) => {
            const isSelected = selectedModule === sub.id;
            return (
              <button
                key={sub.id}
                type="button"
                className={`submod-item ${isSelected ? 'is-selected' : ''}`}
                onClick={() => onSelectModule(isSelected ? 'all' : sub.id)}
                title={`${sub.summary}（点击按该模块筛选）`}
              >
                <div>
                  <div className="submod-name">{sub.shortName}</div>
                  <div className="submod-id">ID: {sub.workshopId}</div>
                </div>
                <span className="submod-version">v{sub.version}</span>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
