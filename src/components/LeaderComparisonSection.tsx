import React, { useEffect, useState } from 'react';
import type { LeaderComparison } from '../types/changelog';
import { HighlightText } from './HighlightText';
import {
  ArrowRightIcon,
  CloseIcon,
  ColumnsIcon,
  ImageIcon,
  SlidersIcon,
  ZoomInIcon,
} from './Icons';

type ComparisonViewMode = 'side-by-side' | 'slider';

interface SliderComparisonItemProps {
  comparison: LeaderComparison;
}

/**
 * 交互式滑动拉杆对比视图
 * NOTE: 通过 CSS clip-path 裁切顶层「改动前」截图，配合透明原生 range 滑块兼顾鼠标拖拽、触屏与键盘无障碍操作。
 */
const SliderComparisonItem: React.FC<SliderComparisonItemProps> = ({
  comparison,
}) => {
  const [splitPercent, setSplitPercent] = useState(50);
  const beforeLabel = comparison.beforeLabel || '改动前';
  const afterLabel = comparison.afterLabel || '改动后';

  return (
    <div className="cmp-slider-stage">
      <div className="cmp-slider-frame">
        <img
          src={comparison.afterImage}
          alt={`${comparison.title} - ${afterLabel}`}
          className="cmp-slider-img cmp-slider-base"
          loading="lazy"
        />

        <div
          className="cmp-slider-overlay"
          style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
        >
          <img
            src={comparison.beforeImage}
            alt={`${comparison.title} - ${beforeLabel}`}
            className="cmp-slider-img"
            loading="lazy"
          />
        </div>

        <span className="cmp-float-badge cmp-badge-before">{beforeLabel}</span>
        <span className="cmp-float-badge cmp-badge-after">{afterLabel}</span>

        <div
          className="cmp-slider-divider"
          style={{ left: `${splitPercent}%` }}
          aria-hidden="true"
        >
          <span className="cmp-slider-knob">⇄</span>
        </div>

        <input
          type="range"
          min={0}
          max={100}
          value={splitPercent}
          onChange={(event) => setSplitPercent(Number(event.target.value))}
          className="cmp-slider-range"
          aria-label={`拖动对比 ${comparison.title} 改动前与改动后`}
        />
      </div>
      <div className="cmp-slider-hint">左右拖动中间滑块对比前后文本差异</div>
    </div>
  );
};

interface ComparisonLightboxProps {
  comparison: LeaderComparison;
  onClose: () => void;
}

/**
 * 全屏高清双图对比灯箱
 */
const ComparisonLightbox: React.FC<ComparisonLightboxProps> = ({
  comparison,
  onClose,
}) => {
  const beforeLabel = comparison.beforeLabel || '改动前';
  const afterLabel = comparison.afterLabel || '改动后';

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop cmp-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${comparison.title} 高清对比`}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="cmp-lightbox-dialog">
        <div className="modal-header">
          <div>
            <h2>{comparison.title} · 前后高清对比</h2>
            {comparison.caption && <p>{comparison.caption}</p>}
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="关闭大图对比"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="cmp-lightbox-grid">
          <figure className="cmp-lightbox-figure">
            <figcaption className="cmp-figure-header">
              <span className="cmp-pill cmp-pill-before">{beforeLabel}</span>
            </figcaption>
            <div className="cmp-lightbox-img-wrap">
              <img
                src={comparison.beforeImage}
                alt={`${comparison.title} - ${beforeLabel}`}
              />
            </div>
          </figure>

          <figure className="cmp-lightbox-figure is-after">
            <figcaption className="cmp-figure-header">
              <span className="cmp-pill cmp-pill-after">{afterLabel}</span>
            </figcaption>
            <div className="cmp-lightbox-img-wrap">
              <img
                src={comparison.afterImage}
                alt={`${comparison.title} - ${afterLabel}`}
              />
            </div>
          </figure>
        </div>
      </div>
    </div>
  );
};

interface LeaderComparisonSectionProps {
  comparisons: readonly LeaderComparison[];
  searchQuery: string;
}

/**
 * 版本卡片内的「领袖改动前后对比图」区块
 * 默认采用并排对照模式（最适合文明 6 竖版领袖能力面板逐行阅读），并支持切换滑动对比与点击高清放大。
 */
export const LeaderComparisonSection: React.FC<LeaderComparisonSectionProps> =
  React.memo(({ comparisons, searchQuery }) => {
    const [viewMode, setViewMode] =
      useState<ComparisonViewMode>('side-by-side');
    const [lightboxTarget, setLightboxTarget] =
      useState<LeaderComparison | null>(null);

    if (comparisons.length === 0) {
      return null;
    }

    return (
      <section className="cmp-section" aria-label="领袖改动前后对比图">
        <div className="cmp-section-header">
          <div className="cmp-section-title">
            <ImageIcon size={15} />
            <span>领袖前后对比图</span>
            <span className="cmp-count-badge">{comparisons.length}</span>
          </div>

          <div
            className="cmp-mode-switch"
            role="group"
            aria-label="切换对比显示模式"
          >
            <button
              type="button"
              className={`cmp-mode-btn ${viewMode === 'side-by-side' ? 'is-active' : ''}`}
              onClick={() => setViewMode('side-by-side')}
            >
              <ColumnsIcon size={13} />
              <span>并排对比</span>
            </button>
            <button
              type="button"
              className={`cmp-mode-btn ${viewMode === 'slider' ? 'is-active' : ''}`}
              onClick={() => setViewMode('slider')}
            >
              <SlidersIcon size={13} />
              <span>滑动对比</span>
            </button>
          </div>
        </div>

        <div className="cmp-list">
          {comparisons.map((cmp) => {
            const beforeLabel = cmp.beforeLabel || '改动前';
            const afterLabel = cmp.afterLabel || '改动后';

            return (
              <div key={cmp.id} className="cmp-card">
                <div className="cmp-card-head">
                  <div>
                    <div className="cmp-card-title">
                      <HighlightText text={cmp.title} query={searchQuery} />
                    </div>
                    {cmp.caption && (
                      <div className="cmp-card-caption">
                        <HighlightText text={cmp.caption} query={searchQuery} />
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setLightboxTarget(cmp)}
                    title="弹出高清双图放大对比"
                  >
                    <ZoomInIcon size={13} />
                    <span>高清大图</span>
                  </button>
                </div>

                {viewMode === 'side-by-side' ? (
                  <div className="cmp-pair-grid">
                    <figure className="cmp-figure">
                      <figcaption className="cmp-figure-header">
                        <span className="cmp-pill cmp-pill-before">
                          {beforeLabel}
                        </span>
                      </figcaption>
                      <button
                        type="button"
                        className="cmp-img-trigger"
                        onClick={() => setLightboxTarget(cmp)}
                        title="点击放大查看高清对比图"
                      >
                        <img
                          src={cmp.beforeImage}
                          alt={`${cmp.title} - ${beforeLabel}`}
                          className="cmp-preview-img"
                          loading="lazy"
                        />
                      </button>
                    </figure>

                    <div className="cmp-arrow-col" aria-hidden="true">
                      <span className="cmp-arrow-circle">
                        <ArrowRightIcon size={15} />
                      </span>
                    </div>

                    <figure className="cmp-figure is-after">
                      <figcaption className="cmp-figure-header">
                        <span className="cmp-pill cmp-pill-after">
                          {afterLabel}
                        </span>
                      </figcaption>
                      <button
                        type="button"
                        className="cmp-img-trigger"
                        onClick={() => setLightboxTarget(cmp)}
                        title="点击放大查看高清对比图"
                      >
                        <img
                          src={cmp.afterImage}
                          alt={`${cmp.title} - ${afterLabel}`}
                          className="cmp-preview-img"
                          loading="lazy"
                        />
                      </button>
                    </figure>
                  </div>
                ) : (
                  <SliderComparisonItem comparison={cmp} />
                )}
              </div>
            );
          })}
        </div>

        {lightboxTarget && (
          <ComparisonLightbox
            comparison={lightboxTarget}
            onClose={() => setLightboxTarget(null)}
          />
        )}
      </section>
    );
  });

LeaderComparisonSection.displayName = 'LeaderComparisonSection';

interface InlineLeaderComparisonProps {
  comparison: LeaderComparison;
  searchQuery: string;
}

/**
 * 紧跟在对应文明 / 领袖更新条目正下方的内联前后对比图卡片
 * NOTE: 支持独立切换「并排对比 / 滑动对比」与点击「高清大图」打开灯箱，让玩家看完文字立刻直观对照截图。
 */
export const InlineLeaderComparison: React.FC<InlineLeaderComparisonProps> =
  React.memo(({ comparison, searchQuery }) => {
    const [viewMode, setViewMode] =
      useState<ComparisonViewMode>('side-by-side');
    const [lightboxOpen, setLightboxOpen] = useState(false);

    const beforeLabel = comparison.beforeLabel || '改动前';
    const afterLabel = comparison.afterLabel || '改动后';

    return (
      <div className="inline-cmp-wrap">
        <div className="cmp-card inline-cmp-card">
          <div className="cmp-card-head">
            <div className="inline-cmp-meta">
              <div className="cmp-card-title inline-cmp-title">
                <ImageIcon size={14} />
                <span>
                  <HighlightText text={comparison.title} query={searchQuery} />
                  {' · '}前后对比
                </span>
              </div>
              {comparison.caption && (
                <div className="cmp-card-caption">
                  <HighlightText text={comparison.caption} query={searchQuery} />
                </div>
              )}
            </div>

            <div className="inline-cmp-toolbar">
              <div
                className="cmp-mode-switch"
                role="group"
                aria-label="切换对比显示模式"
              >
                <button
                  type="button"
                  className={`cmp-mode-btn ${viewMode === 'side-by-side' ? 'is-active' : ''}`}
                  onClick={() => setViewMode('side-by-side')}
                >
                  <ColumnsIcon size={12} />
                  <span>并排</span>
                </button>
                <button
                  type="button"
                  className={`cmp-mode-btn ${viewMode === 'slider' ? 'is-active' : ''}`}
                  onClick={() => setViewMode('slider')}
                >
                  <SlidersIcon size={12} />
                  <span>滑动</span>
                </button>
              </div>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setLightboxOpen(true)}
                title="弹出高清双图放大对比"
              >
                <ZoomInIcon size={13} />
                <span>大图</span>
              </button>
            </div>
          </div>

          {viewMode === 'side-by-side' ? (
            <div className="cmp-pair-grid">
              <figure className="cmp-figure">
                <figcaption className="cmp-figure-header">
                  <span className="cmp-pill cmp-pill-before">{beforeLabel}</span>
                </figcaption>
                <button
                  type="button"
                  className="cmp-img-trigger"
                  onClick={() => setLightboxOpen(true)}
                  title="点击放大查看高清对比图"
                >
                  <img
                    src={comparison.beforeImage}
                    alt={`${comparison.title} - ${beforeLabel}`}
                    className="cmp-preview-img"
                    loading="lazy"
                  />
                </button>
              </figure>

              <div className="cmp-arrow-col" aria-hidden="true">
                <span className="cmp-arrow-circle">
                  <ArrowRightIcon size={15} />
                </span>
              </div>

              <figure className="cmp-figure is-after">
                <figcaption className="cmp-figure-header">
                  <span className="cmp-pill cmp-pill-after">{afterLabel}</span>
                </figcaption>
                <button
                  type="button"
                  className="cmp-img-trigger"
                  onClick={() => setLightboxOpen(true)}
                  title="点击放大查看高清对比图"
                >
                  <img
                    src={comparison.afterImage}
                    alt={`${comparison.title} - ${afterLabel}`}
                    className="cmp-preview-img"
                    loading="lazy"
                  />
                </button>
              </figure>
            </div>
          ) : (
            <SliderComparisonItem comparison={comparison} />
          )}
        </div>

        {lightboxOpen && (
          <ComparisonLightbox
            comparison={comparison}
            onClose={() => setLightboxOpen(false)}
          />
        )}
      </div>
    );
  });

InlineLeaderComparison.displayName = 'InlineLeaderComparison';
