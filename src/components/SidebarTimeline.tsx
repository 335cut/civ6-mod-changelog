import React from 'react';
import { MOD_METADATA } from '../data/mod-metadata';
import type {
  DedicatedModuleId,
  ModuleFilterValue,
} from '../hooks/useReleaseFilter';
import type { ReleaseEntry } from '../types/changelog';

interface SidebarTimelineProps {
  releases: readonly ReleaseEntry[];
  activeReleaseId: string | null;
  selectedModule: ModuleFilterValue;
  onSelectRelease: (releaseId: string) => void;
  onSelectModule: (module: ModuleFilterValue) => void;
}

/**
 * 左侧粘性目录栏：上方展示整合包版本时间线，下方展示包含的全部子模块与地图基线速览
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
          <p className="timeline-label">当前板块暂无匹配版本</p>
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
          {selectedModule !== 'home' && (
            <button
              type="button"
              className="btn-ghost"
              style={{
                border: 'none',
                fontSize: '0.72rem',
                padding: '0 4px',
                color: 'var(--accent-text)',
              }}
              onClick={() => onSelectModule('home')}
            >
              返回首页
            </button>
          )}
        </h2>

        <div className="submod-card">
          {MOD_METADATA.subMods.map((sub) => {
            const targetModule = sub.id as DedicatedModuleId;
            const isSelected = selectedModule === targetModule;
            return (
              <button
                key={sub.key}
                type="button"
                className={`submod-item ${isSelected ? 'is-selected' : ''}`}
                onClick={() =>
                  onSelectModule(isSelected ? 'home' : targetModule)
                }
                title={`${sub.summary}（点击切入该模块更新）`}
              >
                <div className="submod-info">
                  <div className="submod-name">{sub.shortName}</div>
                  <div className="submod-id">
                    ID: {sub.workshopId}
                    {sub.author ? ` · ${sub.author}` : ''}
                  </div>
                </div>
                <span className="submod-version">{sub.version}</span>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
