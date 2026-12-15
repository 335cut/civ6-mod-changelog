import React, { useMemo, useState } from 'react';
import type { ChangeItem, ReleaseEntry } from '../types/changelog';
import {
  copyTextToClipboard,
  formatReleaseToMarkdown,
  formatReleaseToSteamBBCode,
  groupChangesByBoard,
} from '../utils/export-formats';
import { HighlightText } from './HighlightText';
import { CopyIcon, EditIcon, LinkIcon, PinIcon, TrashIcon } from './Icons';
import { LeaderComparisonSection } from './LeaderComparisonSection';

interface ReleaseCardProps {
  release: ReleaseEntry;
  displayedChanges: readonly ChangeItem[];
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
 * NOTE: 改为直接按「文明与基础 / 秘密结社 / 行业垄断 / 竞技地图」四大板块直观分组，
 * 不再按新增/平衡/调整/修复强行拆散同一文明或同一玩法内容。
 */
export const ReleaseCard: React.FC<ReleaseCardProps> = React.memo(
  ({
    release,
    displayedChanges,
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

    const groupedByBoard = useMemo(
      () => groupChangesByBoard(displayedChanges),
      [displayedChanges]
    );

    // 仅当卡片内包含多个板块时展示板块小标题；单一板块的老基线卡片直接干净列出条目
    const showBoardHeadings = groupedByBoard.length > 1 || !release.isLegacyBaseline;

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
        className={`release-card ${release.isPinned ? 'is-pinned' : ''} ${
          release.isLegacyBaseline ? 'is-legacy-card' : ''
        }`}
      >
        <div className="release-header">
          <div className="release-meta-row">
            <span className="version-tag">
              <HighlightText text={release.version} query={searchQuery} />
            </span>

            {isLatest && !release.isLegacyBaseline && (
              <span className="badge badge-latest">最新更新</span>
            )}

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

        <div className="board-sections-stack">
          {groupedByBoard.map((group) => (
            <div key={group.board} className="board-section-block">
              {showBoardHeadings && (
                <div className={`board-section-heading board-${group.board}`}>
                  <span className={`board-accent-bar board-bar-${group.board}`} />
                  <span>{group.label}</span>
                  <span className="board-section-count">{group.items.length}</span>
                </div>
              )}

              <ul className="change-items-list">
                {group.items.map((item) => (
                  <li key={item.id} className="change-item-row">
                    <span className={`change-bullet board-dot-${group.board}`} />
                    <div className="change-item-body">
                      {item.target && (
                        <span className="change-target-label">
                          <HighlightText text={item.target} query={searchQuery} />：
                        </span>
                      )}
                      <HighlightText text={item.content} query={searchQuery} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {release.comparisons && release.comparisons.length > 0 && (
          <LeaderComparisonSection
            comparisons={release.comparisons}
            searchQuery={searchQuery}
          />
        )}

        {isPartiallyFiltered && (
          <div className="release-footer-hint">
            <span>
              当前板块展示 {displayedChanges.length} / {release.changes.length} 条更新
            </span>
          </div>
        )}
      </article>
    );
  }
);

ReleaseCard.displayName = 'ReleaseCard';
