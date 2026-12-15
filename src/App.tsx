import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { FilterBar } from './components/FilterBar';
import { HeaderBar } from './components/HeaderBar';
import { ModOverviewBanner } from './components/ModOverviewBanner';
import { ReleaseCard } from './components/ReleaseCard';
import { SidebarTimeline } from './components/SidebarTimeline';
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
const FeedbackModal = lazy(
  () => import('./components/FeedbackModal')
);
const AdminLoginModal = lazy(
  () => import('./components/AdminLoginModal')
);

/**
 * New Team PVP Balanced CN 更新日志主应用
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
    totalChangeCount,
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
    selectedModule,
    setSelectedModule,
    selectedChangeType,
    setSelectedChangeType,
    isFiltering,
    filteredReleases,
    matchedChangeTotal,
    resetFilters,
  } = useReleaseFilter(releases);

  const [activeReleaseId, setActiveReleaseId] = useState<string | null>(
    () => releases[0]?.id ?? null
  );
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

  // 监听可视区域内的版本卡片，实时同步左侧时间线高亮节点
  useEffect(() => {
    const visibleIds = filteredReleases.map((item) => item.release.id);
    if (visibleIds.length === 0) {
      setActiveReleaseId(null);
      return;
    }

    setActiveReleaseId((prev) =>
      prev && visibleIds.includes(prev) ? prev : visibleIds[0]
    );

    if (typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntry = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) => a.boundingClientRect.top - b.boundingClientRect.top
          )[0];

        const releaseId = visibleEntry?.target.getAttribute('data-release-id');
        if (releaseId) {
          setActiveReleaseId(releaseId);
        }
      },
      {
        rootMargin: '-96px 0px -65% 0px',
        threshold: 0,
      }
    );

    const nodes = document.querySelectorAll<HTMLElement>('[data-release-id]');
    nodes.forEach((node) => observer.observe(node));

    return () => observer.disconnect();
  }, [filteredReleases]);

  const handleSelectRelease = useCallback((releaseId: string) => {
    setActiveReleaseId(releaseId);
    const target = document.getElementById(`release-${releaseId}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  // 若退出管理员模式，立即关闭所有管理类弹窗
  useEffect(() => {
    if (!isAdmin) {
      setEditorState({ open: false, release: null });
      setImportExportOpen(false);
    }
  }, [isAdmin]);

  // 首次进入页面时若带有版本锚点（#release-...），平滑定位至目标版本
  useEffect(() => {
    const hash = window.location.hash;
    if (hash && hash.startsWith('#release-')) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, []);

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

  const latestReleaseId = releases[0]?.id ?? null;
  const latestVersionLabel = releases[0]?.version ?? 'v1.0.0';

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
        releaseCount={releases.length}
        totalChangeCount={totalChangeCount}
        onNotify={showToast}
      />

      <main className="container main-layout">
        <SidebarTimeline
          releases={filteredReleases.map((item) => item.release)}
          activeReleaseId={activeReleaseId}
          selectedModule={selectedModule}
          onSelectRelease={handleSelectRelease}
          onSelectModule={setSelectedModule}
        />

        <div className="content-column">
          <FilterBar
            searchQuery={searchQuery}
            selectedModule={selectedModule}
            selectedChangeType={selectedChangeType}
            isFiltering={isFiltering}
            matchedReleaseCount={filteredReleases.length}
            matchedChangeCount={matchedChangeTotal}
            onSearchChange={setSearchQuery}
            onModuleChange={setSelectedModule}
            onChangeTypeChange={setSelectedChangeType}
            onResetFilters={resetFilters}
          />

          {filteredReleases.length === 0 ? (
            <div className="empty-state">
              <h3>未找到匹配的更新日志</h3>
              <p>尝试更换关键词，或清空当前的模块与变更类型筛选条件。</p>
              {isFiltering && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={resetFilters}
                >
                  清空全部筛选
                </button>
              )}
            </div>
          ) : (
            <div className="release-list">
              {filteredReleases.map(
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
          )}
        </div>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <span>
            {MOD_METADATA.name} · 致谢：{MOD_METADATA.specialThanks}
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
