import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { FilterBar } from './components/FilterBar';
import { HeaderBar } from './components/HeaderBar';
import { ArrowDownIcon, ArrowUpIcon } from './components/Icons';
import { ModOverviewBanner } from './components/ModOverviewBanner';
import { ReleaseCard } from './components/ReleaseCard';
import { ToastNotice } from './components/ToastNotice';
import { MOD_METADATA } from './data/mod-metadata';
import { useAdminAuth } from './hooks/useAdminAuth';
import { useReleaseFilter } from './hooks/useReleaseFilter';
import { useReleaseStore } from './hooks/useReleaseStore';
import { useTheme } from './hooks/useTheme';
import type { ReleaseEntry } from './types/changelog';

// NOTE: 弹窗与抽屉面板采用懒加载，减小首屏 JS 体积；管理员相关弹窗普通用户全程不会加载
const ReleaseEditorModal = lazy(
  () => import('./components/ReleaseEditorModal')
);
const ImportExportModal = lazy(
  () => import('./components/ImportExportModal')
);
const HiddenRulesDrawer = lazy(
  () => import('./components/HiddenRulesDrawer')
);
const FeedbackModal = lazy(() => import('./components/FeedbackModal'));
const AdminLoginModal = lazy(() => import('./components/AdminLoginModal'));

/**
 * New Team PVP Balanced CN 更新日志主应用
 * NOTE: 居中极简单栏架构，首屏直出最新续更内容与领袖前后对比图；原 4 分包历史基线默认折叠收纳，搜索时自动展开穿透检索。
 */
export function App() {
  const { theme, toggleTheme } = useTheme();
  const {
    isAdmin,
    isDevMode,
    canUnlockOnline,
    loginModalOpen,
    unlockWithPasscode,
    logoutAdmin,
    closeLoginModal,
  } = useAdminAuth();
  const {
    releases,
    hasLocalModifications,
    saveRelease,
    deleteRelease,
    togglePinRelease,
    importFromJson,
    resetToBaseline,
  } = useReleaseStore(isAdmin);

  const {
    searchQuery,
    setSearchQuery,
    selectedBoard,
    setSelectedBoard,
    isSearching,
    isFiltering,
    filteredReleases,
    latestViews,
    legacyViews,
    matchedChangeTotal,
    resetFilters,
  } = useReleaseFilter(releases);

  const [legacyExpanded, setLegacyExpanded] = useState(false);
  const [editorState, setEditorState] = useState<{
    open: boolean;
    release: ReleaseEntry | null;
  }>({ open: false, release: null });
  const [importExportOpen, setImportExportOpen] = useState(false);
  const [hiddenRulesOpen, setHiddenRulesOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // 若退出管理员模式，立即关闭所有管理类弹窗
  useEffect(() => {
    if (!isAdmin) {
      setEditorState({ open: false, release: null });
      setImportExportOpen(false);
    }
  }, [isAdmin]);

  // 首次进入页面时若带有版本锚点（#release-...），若是历史归档版本则自动展开并平滑滚动定位
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || !hash.startsWith('#release-')) {
      return;
    }
    const targetReleaseId = hash.slice('#release-'.length);
    const isTargetingLegacy = releases.some(
      (item) => item.id === targetReleaseId && item.isLegacyBaseline
    );
    if (isTargetingLegacy) {
      setLegacyExpanded(true);
    }
    window.setTimeout(() => {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  }, [releases]);

  const handleOpenNewRelease = useCallback(() => {
    if (!isAdmin) {
      return;
    }
    setEditorState({ open: true, release: null });
  }, [isAdmin]);

  const handleOpenEditRelease = useCallback(
    (release: ReleaseEntry) => {
      if (!isAdmin) {
        return;
      }
      setEditorState({ open: true, release });
    },
    [isAdmin]
  );

  const handleSaveRelease = useCallback(
    (entry: ReleaseEntry) => {
      if (!isAdmin) {
        return { ok: false, error: '当前为只读模式，仅管理员可执行修改。' };
      }
      const result = saveRelease(entry);
      if (result.ok) {
        showToast(
          editorState.release
            ? `已更新版本「${entry.version}」`
            : `已发布新版本「${entry.version}」`
        );
      }
      return result;
    },
    [editorState.release, isAdmin, saveRelease, showToast]
  );

  const handleDeleteRelease = useCallback(
    (releaseId: string) => {
      if (!isAdmin) {
        return;
      }
      const target = releases.find((item) => item.id === releaseId);
      deleteRelease(releaseId);
      showToast(`已删除版本「${target?.version ?? releaseId}」`);
    },
    [deleteRelease, isAdmin, releases, showToast]
  );

  const handleTogglePin = useCallback(
    (releaseId: string) => {
      if (!isAdmin) {
        return;
      }
      const target = releases.find((item) => item.id === releaseId);
      togglePinRelease(releaseId);
      showToast(
        target?.isPinned
          ? `已取消置顶「${target.version}」`
          : `已置顶「${target?.version ?? ''}」`
      );
    },
    [isAdmin, releases, showToast, togglePinRelease]
  );

  const handleUnlockAdmin = useCallback(
    async (passcode: string) => {
      const result = await unlockWithPasscode(passcode);
      if (result.ok) {
        showToast('已进入管理员维护模式');
      }
      return result;
    },
    [showToast, unlockWithPasscode]
  );

  const handleLogoutAdmin = useCallback(() => {
    logoutAdmin();
    showToast('已退出管理员模式，当前为普通访客只读视图');
  }, [logoutAdmin, showToast]);

  const primaryLatestRelease =
    releases.find((item) => !item.isLegacyBaseline) ?? releases[0];
  const latestReleaseId = primaryLatestRelease?.id ?? null;
  const latestVersionLabel = primaryLatestRelease?.version ?? 'v1.0.1';

  // 搜索时若历史归档中有命中，自动展开以便玩家一眼看到历史检索结果
  const shouldShowLegacyList =
    legacyExpanded || (isSearching && legacyViews.length > 0);

  return (
    <div className="app-shell">
      <HeaderBar
        latestVersion={latestVersionLabel}
        theme={theme}
        isAdmin={isAdmin}
        isDevMode={isDevMode}
        hasLocalModifications={hasLocalModifications}
        onToggleTheme={toggleTheme}
        onOpenNewRelease={handleOpenNewRelease}
        onOpenImportExport={() => {
          if (isAdmin) {
            setImportExportOpen(true);
          }
        }}
        onOpenHiddenRules={() => setHiddenRulesOpen(true)}
        onOpenFeedback={() => setFeedbackOpen(true)}
        onLogoutAdmin={handleLogoutAdmin}
      />

      <ModOverviewBanner
        latestVersion={latestVersionLabel}
        onOpenFeedback={() => setFeedbackOpen(true)}
        onOpenHiddenRules={() => setHiddenRulesOpen(true)}
        onNotify={showToast}
      />

      <main className="container container-narrow main-single-column">
        <FilterBar
          searchQuery={searchQuery}
          selectedBoard={selectedBoard}
          isFiltering={isFiltering}
          matchedReleaseCount={filteredReleases.length}
          matchedChangeCount={matchedChangeTotal}
          onSearchChange={setSearchQuery}
          onBoardChange={setSelectedBoard}
          onResetFilters={resetFilters}
        />

        {filteredReleases.length === 0 ? (
          <div className="empty-state">
            <h3>未找到匹配的更新记录</h3>
            <p>尝试换一个关键词，或切回「全部板块」查看最新改动。</p>
            {isFiltering && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={resetFilters}
              >
                清空筛选
              </button>
            )}
          </div>
        ) : (
          <>
            {/* 1. 核心焦点：最新续更内容 */}
            {latestViews.length > 0 && (
              <section className="release-section" aria-label="最新更新内容">
                {latestViews.length > 1 && (
                  <div className="version-jump-bar" aria-label="版本快速跳转">
                    {latestViews.map(({ release }) => (
                      <button
                        key={release.id}
                        type="button"
                        className="version-jump-chip"
                        onClick={() => {
                          document
                            .getElementById(`release-${release.id}`)
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                      >
                        <span>{release.version}</span>
                        <span className="version-jump-date">{release.date}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="release-list">
                  {latestViews.map(
                    ({ release, matchedChanges, isPartiallyFiltered }) => (
                      <ReleaseCard
                        key={release.id}
                        release={release}
                        displayedChanges={matchedChanges}
                        isLatest={release.id === latestReleaseId}
                        isPartiallyFiltered={isPartiallyFiltered}
                        isAdmin={isAdmin}
                        searchQuery={searchQuery}
                        onEdit={handleOpenEditRelease}
                        onDelete={handleDeleteRelease}
                        onTogglePin={handleTogglePin}
                        onNotify={showToast}
                      />
                    )
                  )}
                </div>
              </section>
            )}

            {/* 2. 折叠收纳：原版 4 分包历史基线与早期记录（平时不干扰视线，搜索自动穿透展开） */}
            {legacyViews.length > 0 && (
              <section
                className="legacy-archive-section"
                aria-label="原版分包历史基线归档"
              >
                <button
                  type="button"
                  className="legacy-archive-toggle"
                  aria-expanded={shouldShowLegacyList}
                  onClick={() => setLegacyExpanded((prev) => !prev)}
                >
                  <div className="legacy-archive-toggle-text">
                    <strong>
                      {isSearching
                        ? `历史基线命中 ${legacyViews.length} 个旧版本`
                        : `原分包历史基线归档（${legacyViews.length} 个历史版本）`}
                    </strong>
                    <span>
                      {shouldShowLegacyList
                        ? '点击收起历史基线记录'
                        : '包含基础 4.86、结社 3.93、行业 1.01 与地图 4.61 历史基线，点击展开或直接上方搜索查阅'}
                    </span>
                  </div>
                  <span className="legacy-archive-toggle-icon">
                    {shouldShowLegacyList ? (
                      <>
                        <span>收起</span>
                        <ArrowUpIcon size={14} />
                      </>
                    ) : (
                      <>
                        <span>展开</span>
                        <ArrowDownIcon size={14} />
                      </>
                    )}
                  </span>
                </button>

                {shouldShowLegacyList && (
                  <div className="release-list legacy-release-list">
                    {legacyViews.map(
                      ({ release, matchedChanges, isPartiallyFiltered }) => (
                        <ReleaseCard
                          key={release.id}
                          release={release}
                          displayedChanges={matchedChanges}
                          isLatest={false}
                          isPartiallyFiltered={isPartiallyFiltered}
                          isAdmin={isAdmin}
                          searchQuery={searchQuery}
                          onEdit={handleOpenEditRelease}
                          onDelete={handleDeleteRelease}
                          onTogglePin={handleTogglePin}
                          onNotify={showToast}
                        />
                      )
                    )}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      <footer className="site-footer">
        <div className="container container-narrow footer-inner">
          <span>
            {MOD_METADATA.shortName} · 致谢：{MOD_METADATA.specialThanks}
          </span>
          <span>
            {isAdmin
              ? '管理员维护模式 · 导出 initial-releases.ts 提交至 GitHub 即可全群生效'
              : '官方更新日志文档 · 仅模组管理员可维护发布'}
          </span>
        </div>
      </footer>

      <Suspense fallback={null}>
        {isAdmin && editorState.open && (
          <ReleaseEditorModal
            editingRelease={editorState.release}
            onSave={handleSaveRelease}
            onClose={() => setEditorState({ open: false, release: null })}
          />
        )}

        {isAdmin && importExportOpen && (
          <ImportExportModal
            releases={releases}
            hasLocalModifications={hasLocalModifications}
            onImport={importFromJson}
            onResetBaseline={resetToBaseline}
            onNotify={showToast}
            onClose={() => setImportExportOpen(false)}
          />
        )}

        {hiddenRulesOpen && (
          <HiddenRulesDrawer onClose={() => setHiddenRulesOpen(false)} />
        )}

        {feedbackOpen && (
          <FeedbackModal
            latestVersion={latestVersionLabel}
            onNotify={showToast}
            onClose={() => setFeedbackOpen(false)}
          />
        )}

        {loginModalOpen && !isAdmin && (
          <AdminLoginModal
            canUnlockOnline={canUnlockOnline}
            onUnlock={handleUnlockAdmin}
            onClose={closeLoginModal}
          />
        )}
      </Suspense>

      <ToastNotice message={toastMessage} />
    </div>
  );
}

export default App;
