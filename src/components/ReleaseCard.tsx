import React, { useMemo, useState } from 'react';
import { MODULE_META_MAP } from '../data/mod-metadata';
import type { ModuleFilterValue } from '../hooks/useReleaseFilter';
import type { ChangeItem, LeaderComparison, ReleaseEntry } from '../types/changelog';
import {
  copyTextToClipboard,
  formatReleaseToMarkdown,
  formatReleaseToSteamBBCode,
  groupChangesByModule,
} from '../utils/export-formats';
import { HighlightText } from './HighlightText';
import { CopyIcon, EditIcon, LinkIcon, PinIcon, TrashIcon } from './Icons';
import {
  InlineLeaderComparison,
  LeaderComparisonSection,
} from './LeaderComparisonSection';

interface ReleaseCardProps {
  release: ReleaseEntry;
  displayedChanges: readonly ChangeItem[];
  activeModuleView: ModuleFilterValue;
  isLatest: boolean;
  isPartiallyFiltered: boolean;
  isAdmin: boolean;
  searchQuery: string;
  onEdit: (release: ReleaseEntry) => void;
  onDelete: (releaseId: string) => void;
  onTogglePin: (releaseId: string) => void;
  onNotify: (message: string) => void;
}

/**
 * 单个版本发布卡片
 * NOTE: 去除新增/平衡/调整等类型标签，直接按模块（基础/结社/行业/地图/整合包）分组；
 * 绑定了 afterChangeId 的领袖对比图直接内嵌紧跟在对应文明/领袖更新条目下方，未绑定的兜底显示在卡片底部。
 */
export const ReleaseCard: React.FC<ReleaseCardProps> = React.memo(
  ({
    release,
    displayedChanges,
    activeModuleView,
    isLatest,
    isPartiallyFiltered,
    isAdmin,
    searchQuery,
    onEdit,
    onDelete,
    onTogglePin,
    onNotify,
  }) => {
    const [confirmingDelete, setConfirmingDelete] = useState(false);

    const groupedByModule = useMemo(
      () => groupChangesByModule(displayedChanges),
      [displayedChanges]
    );

    // 将绑定到具体变更条目的对比图按 afterChangeId 归类，其余未绑定条目的对比图留在卡片底部
    const { inlineComparisonsMap, trailingComparisons } = useMemo(() => {
      const map = new Map<string, LeaderComparison[]>();
      const trailing: LeaderComparison[] = [];
      const displayedIdSet = new Set(displayedChanges.map((item) => item.id));

      for (const cmp of release.comparisons ?? []) {
        if (cmp.afterChangeId && displayedIdSet.has(cmp.afterChangeId)) {
          const list = map.get(cmp.afterChangeId) ?? [];
          list.push(cmp);
          map.set(cmp.afterChangeId, list);
        } else if (!cmp.afterChangeId) {
          trailing.push(cmp);
        }
      }

      return { inlineComparisonsMap: map, trailingComparisons: trailing };
    }, [displayedChanges, release.comparisons]);

    const badgeModule =
      activeModuleView === 'home' ? release.module : activeModuleView;
    const primaryModuleMeta = MODULE_META_MAP[badgeModule];
    const hasSearchText = searchQuery.trim().length > 0;

    const handleCopyPermalink = async () => {
      const url = `${window.location.origin}${window.location.pathname}#release-${release.id}`;
      const ok = await copyTextToClipboard(url);
      if (ok) {
        onNotify(`已复制「${release.version}」版本直达链接`);
      }
    };

    const handleCopyBBCode = async () => {
      const ok = await copyTextToClipboard(formatReleaseToSteamBBCode(release));
      if (ok) {
        onNotify(`已复制「${release.version}」的 Steam BBCode 更新说明`);
      }
    };

    const handleCopyMarkdown = async () => {
      const ok = await copyTextToClipboard(formatReleaseToMarkdown(release));
      if (ok) {
        onNotify(`已复制「${release.version}」的 Markdown 文本`);
      }
    };

    return (
      <article
        id={`release-${release.id}`}
        data-release-id={release.id}
        className={`release-card ${release.isPinned ? 'is-pinned' : ''}`}
      >
        <div className="release-header">
          <div className="release-meta-row">
            <span className="version-tag">
              <HighlightText text={release.version} query={searchQuery} />
            </span>

            {isLatest && <span className="badge badge-latest">最新</span>}

            {release.isPinned && (
              <span className="badge badge-pinned">
                <PinIcon size={11} />
                置顶
              </span>
            )}

            <span className={`badge badge-mod-${badgeModule}`}>
              {activeModuleView === 'home'
                ? primaryModuleMeta.label
                : primaryModuleMeta.shortLabel}
            </span>

            <time className="release-date" dateTime={release.date}>
              {release.date}
            </time>
          </div>

          <div className="release-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleCopyPermalink}
              title="复制此版本的直达分享链接"
            >
              <LinkIcon size={13} />
              <span>复制链接</span>
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleCopyBBCode}
                  title="复制此版本的 Steam 创意工坊 BBCode 格式"
                >
                  <CopyIcon size={13} />
                  <span>Steam</span>
                </button>

                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleCopyMarkdown}
                  title="复制此版本的 Markdown 格式"
                >
                  <CopyIcon size={13} />
                  <span>MD</span>
                </button>

                <button
                  type="button"
                  className="btn btn-ghost btn-icon-sm"
                  onClick={() => onTogglePin(release.id)}
                  title={release.isPinned ? '取消置顶' : '置顶该版本'}
                  aria-label={release.isPinned ? '取消置顶' : '置顶该版本'}
                >
                  <PinIcon size={13} />
                </button>

                <button
                  type="button"
                  className="btn btn-ghost btn-icon-sm"
                  onClick={() => onEdit(release)}
                  title="编辑该版本日志"
                  aria-label="编辑该版本日志"
                >
                  <EditIcon size={13} />
                </button>

                {confirmingDelete ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-danger-solid btn-sm"
                      onClick={() => onDelete(release.id)}
                    >
                      确认删除
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setConfirmingDelete(false)}
                    >
                      取消
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-danger btn-icon-sm"
                    onClick={() => setConfirmingDelete(true)}
                    title="删除该版本日志"
                    aria-label="删除该版本日志"
                  >
                    <TrashIcon size={13} />
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <h3 className="release-title">
          <HighlightText text={release.title} query={searchQuery} />
        </h3>

        {release.summary && (
          <p className="release-summary">
            <HighlightText text={release.summary} query={searchQuery} />
          </p>
        )}

        <hr className="release-divider" />

        <div className="change-groups">
          {groupedByModule.map((group) => (
            <div key={group.module} className="module-change-group">
              <div className={`change-group-header mod-${group.module}`}>
                <span className={`type-dot mod-dot-${group.module}`} />
                <span>{group.label}</span>
              </div>

              <ul className="change-items-list">
                {group.items.map((item) => {
                  const attachedComparisons = inlineComparisonsMap.get(item.id);
                  return (
                    <li key={item.id} className="change-item-entry">
                      <div className="change-item-row">
                        <span
                          className={`change-bullet mod-dot-${group.module}`}
                        />
                        <div className="change-item-body">
                          {item.target && (
                            <span className="change-target-label">
                              <HighlightText
                                text={item.target}
                                query={searchQuery}
                              />
                              ：
                            </span>
                          )}
                          <HighlightText
                            text={item.content}
                            query={searchQuery}
                          />
                        </div>
                      </div>

                      {attachedComparisons &&
                        attachedComparisons.map((cmp) => (
                          <InlineLeaderComparison
                            key={cmp.id}
                            comparison={cmp}
                            searchQuery={searchQuery}
                          />
                        ))}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        {trailingComparisons.length > 0 && (
          <LeaderComparisonSection
            comparisons={trailingComparisons}
            searchQuery={searchQuery}
          />
        )}

        {isPartiallyFiltered && hasSearchText && (
          <div className="release-footer-hint">
            <span>
              当前仅展示命中搜索条件的 {displayedChanges.length} /{' '}
              {release.changes.length} 条记录
            </span>
          </div>
        )}
      </article>
    );
  }
);

ReleaseCard.displayName = 'ReleaseCard';
