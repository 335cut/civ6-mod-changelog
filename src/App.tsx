import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FilterBar } from './components/FilterBar';
import { HeaderBar, type AppSection } from './components/HeaderBar';
import { ModOverviewBanner } from './components/ModOverviewBanner';
import { ReleaseCard } from './components/ReleaseCard';
import { SidebarTimeline } from './components/SidebarTimeline';
import { ToastNotice } from './components/ToastNotice';
import { MOD_METADATA } from './data/mod-metadata';
import { useAdminAuth } from './hooks/useAdminAuth';
import { useBlacklistStore } from './hooks/useBlacklistStore';
import { useReleaseFilter } from './hooks/useReleaseFilter';
import { useReleaseStore } from './hooks/useReleaseStore';
import { useTheme } from './hooks/useTheme';
import type {
  BlacklistEntry,
  RoomCheckInputPlayer,
  RoomNetworkMode,
} from './types/blacklist';
import type { ReleaseEntry } from './types/changelog';
import {
  detectPlayerPlatform,
  parseRoomCheckFromUrl,
} from './utils/blacklist-utils';
import {
  parseOpenIdRouteFromUrl,
  type OpenIdChallengeInvite,
} from './utils/steam-openid';

// NOTE: 弹窗、抽屉与黑名单工作台采用懒加载，减小更新日志首屏 JS 体积；管理员相关弹窗普通用户全程不会加载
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
const BlacklistSection = lazy(
  () => import('./components/BlacklistSection')
);
const BlacklistEditorModal = lazy(
  () => import('./components/BlacklistEditorModal')
);
const BlacklistSyncModal = lazy(
  () => import('./components/BlacklistSyncModal')
);
const BlacklistReportModal = lazy(
  () => import('./components/BlacklistReportModal')
);
const MatchStatsSection = lazy(
  () => import('./components/MatchStatsSection')
);

/**
 * 解析 URL 是否直达群车战绩板块（支持 ?tab=stats 与 Mod 一键导出的 ?tab=stats&upload=1）
 */
function parseStatsRouteFromUrl(search: string): {
  isStatsRoute: boolean;
  autoOpenUpload: boolean;
} {
  try {
    const params = new URLSearchParams(search);
    const isStatsRoute = params.get('tab') === 'stats';
    const autoOpenUpload = isStatsRoute && params.get('upload') === '1';
    return { isStatsRoute, autoOpenUpload };
  } catch {
    return { isStatsRoute: false, autoOpenUpload: false };
  }
}

/**
 * 同步更新浏览器地址栏的板块参数，保持前进刷新后状态一致（不覆盖 admin 等其他查询参数）
 */
function syncSectionQueryParam(section: AppSection, clearExtraParams = false) {
  try {
    const url = new URL(window.location.href);
    const clearBlacklistParams = () => {
      url.searchParams.delete('p');
      url.searchParams.delete('check');
      url.searchParams.delete('net');
      url.searchParams.delete('verify_id');
      url.searchParams.delete('ch');
      url.searchParams.delete('vname');
      url.searchParams.delete('proof');
      url.searchParams.delete('openid_err');
    };

    if (section === 'blacklist') {
      url.searchParams.set('tab', 'blacklist');
      url.searchParams.delete('upload');
      url.searchParams.delete('group');
      if (clearExtraParams) {
        clearBlacklistParams();
      }
    } else if (section === 'stats') {
      url.searchParams.set('tab', 'stats');
      clearBlacklistParams();
      if (clearExtraParams) {
        url.searchParams.delete('upload');
      }
    } else {
      url.searchParams.delete('tab');
      url.searchParams.delete('upload');
      url.searchParams.delete('group');
      clearBlacklistParams();
    }
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, '', nextUrl);
  } catch {
    // 忽略特殊历史记录环境异常
  }
}

/**
 * New Team PVP Balanced CN 更新日志 & 联机黑名单主应用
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
    hasLocalModifications: hasReleaseModifications,
    saveRelease,
    deleteRelease,
    togglePinRelease,
    importFromJson,
    resetToBaseline,
  } = useReleaseStore(isAdmin);

  const {
    entries: blacklistEntries,
    hasLocalModifications: hasBlacklistModifications,
    saveEntry: saveBlacklistEntry,
    deleteEntry: deleteBlacklistEntry,
    importFromJson: importBlacklistJson,
    resetToBaseline: resetBlacklistBaseline,
  } = useBlacklistStore(isAdmin);

  const initialBlacklistRoute = useMemo(
    () =>
      parseRoomCheckFromUrl(
        typeof window !== 'undefined' ? window.location.search : ''
      ),
    []
  );
  const initialOpenIdRoute = useMemo(
    () =>
      parseOpenIdRouteFromUrl(
        typeof window !== 'undefined' ? window.location.search : ''
      ),
    []
  );
  const initialStatsRoute = useMemo(
    () =>
      parseStatsRouteFromUrl(
        typeof window !== 'undefined' ? window.location.search : ''
      ),
    []
  );

  const [activeSection, setActiveSection] = useState<AppSection>(() => {
    if (
      initialBlacklistRoute.isBlacklistRoute ||
      initialOpenIdRoute.hasOpenIdParams
    ) {
      return 'blacklist';
    }
    if (initialStatsRoute.isStatsRoute) {
      return 'stats';
    }
    return 'changelog';
  });
  const [autoOpenStatsUpload, setAutoOpenStatsUpload] = useState<boolean>(
    () => initialStatsRoute.autoOpenUpload
  );
  const [roomCheckPlayers, setRoomCheckPlayers] = useState<
    RoomCheckInputPlayer[]
  >(() => initialBlacklistRoute.players);
  const [roomNetworkMode, setRoomNetworkMode] = useState<RoomNetworkMode>(
    () => initialBlacklistRoute.networkMode
  );
  const [roomCheckSource, setRoomCheckSource] = useState<
    'url' | 'manual' | null
  >(() => (initialBlacklistRoute.players.length > 0 ? 'url' : null));
  const [openIdInvite, setOpenIdInvite] =
    useState<OpenIdChallengeInvite | null>(() => initialOpenIdRoute.invite);
  const [openIdProof, setOpenIdProof] = useState<string | null>(
    () => initialOpenIdRoute.proof
  );
  const [openIdError, setOpenIdError] = useState<string | null>(
    () => initialOpenIdRoute.errorMessage
  );

  const {
    searchQuery,
    setSearchQuery,
    selectedModule,
    setSelectedModule,
    hasSearchQuery,
    isFiltering,
    moduleChangeCounts,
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

  // 黑名单专属弹窗状态
  const [blacklistEditorState, setBlacklistEditorState] = useState<{
    open: boolean;
    entry: BlacklistEntry | null;
    prefill: { networkId: string; nickname?: string } | null;
  }>({ open: false, entry: null, prefill: null });
  const [blacklistSyncOpen, setBlacklistSyncOpen] = useState(false);
  const [blacklistReportState, setBlacklistReportState] = useState<{
    open: boolean;
    prefill: { networkId: string; nickname?: string } | null;
  }>({ open: false, prefill: null });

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

  // 监听可视区域内的版本卡片，实时同步左侧时间线高亮节点（仅更新日志视图下生效）
  useEffect(() => {
    if (activeSection !== 'changelog') {
      return;
    }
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
  }, [activeSection, filteredReleases]);

  const handleSelectSection = useCallback((nextSection: AppSection) => {
    setActiveSection(nextSection);
    syncSectionQueryParam(nextSection, false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleRunManualCheck = useCallback((players: RoomCheckInputPlayer[]) => {
    setRoomCheckPlayers(players);
    setRoomNetworkMode('unknown');
    setRoomCheckSource('manual');
  }, []);

  const handleClearRoomCheck = useCallback(() => {
    setRoomCheckPlayers([]);
    setRoomNetworkMode('unknown');
    setRoomCheckSource(null);
    syncSectionQueryParam('blacklist', true);
  }, []);

  const handleConsumeAutoOpenUpload = useCallback(() => {
    setAutoOpenStatsUpload(false);
    syncSectionQueryParam('stats', true);
  }, []);

  const handleInspectPlayerInBlacklist = useCallback(
    (networkId: string, playerName: string) => {
      const cleanedId = networkId.trim();
      const platform = detectPlayerPlatform(cleanedId);
      setRoomCheckPlayers([
        {
          entryKey: `stats-jump-${cleanedId || playerName}`,
          networkId: cleanedId,
          lobbyName: playerName,
          platform,
          idStatus:
            !cleanedId ? 'missing' : platform === 'unknown' ? 'invalid' : 'valid',
          rawId: platform === 'unknown' ? cleanedId : undefined,
        },
      ]);
      setRoomNetworkMode('unknown');
      setRoomCheckSource('manual');
      setActiveSection('blacklist');
      syncSectionQueryParam('blacklist', true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(`已跳转至黑名单查房核验「${playerName}」`);
    },
    [showToast]
  );

  const handleClearOpenIdState = useCallback(() => {
    setOpenIdInvite(null);
    setOpenIdProof(null);
    setOpenIdError(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('verify_id');
      url.searchParams.delete('ch');
      url.searchParams.delete('vname');
      url.searchParams.delete('proof');
      url.searchParams.delete('openid_err');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // 忽略异常
    }
  }, []);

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
      setBlacklistEditorState({ open: false, entry: null, prefill: null });
      setBlacklistSyncOpen(false);
    }
  }, [isAdmin]);

  // 首次进入页面时若带有版本锚点（#release-...），平滑定位至目标版本
  useEffect(() => {
    if (activeSection !== 'changelog') {
      return;
    }
    const hash = window.location.hash;
    if (hash && hash.startsWith('#release-')) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [activeSection]);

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

  const handleSaveBlacklist = useCallback(
    (candidate: Partial<BlacklistEntry>) => {
      if (!isAdmin) {
        return { ok: false, error: '当前为只读模式，仅管理员可维护黑名单。' };
      }
      const result = saveBlacklistEntry(candidate);
      if (result.ok) {
        showToast(
          blacklistEditorState.entry
            ? '已更新黑名单记录（请记得导出同步到源码）'
            : '已加入黑名单本地草稿（请记得导出同步到源码）'
        );
      }
      return result;
    },
    [blacklistEditorState.entry, isAdmin, saveBlacklistEntry, showToast]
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
  const anyLocalModifications =
    hasReleaseModifications || hasBlacklistModifications;

  return (
    <div className="app-shell">
      <HeaderBar
        latestVersion={latestVersionLabel}
        activeSection={activeSection}
        blacklistCount={blacklistEntries.length}
        theme={theme}
        isAdmin={isAdmin}
        isDevMode={isDevMode}
        hasLocalModifications={anyLocalModifications}
        onSelectSection={handleSelectSection}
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

      {activeSection === 'changelog' ? (
        <>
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
                moduleChangeCounts={moduleChangeCounts}
                hasSearchQuery={hasSearchQuery}
                matchedReleaseCount={filteredReleases.length}
                matchedChangeCount={matchedChangeTotal}
                onSearchChange={setSearchQuery}
                onModuleChange={setSelectedModule}
                onResetFilters={resetFilters}
              />

              {filteredReleases.length === 0 ? (
                <div className="empty-state">
                  <h3>未找到匹配的更新日志</h3>
                  <p>尝试更换关键词，或切换回首页查看全部版本更新。</p>
                  {isFiltering && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={resetFilters}
                    >
                      返回首页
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
                        activeModuleView={selectedModule}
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
        </>
      ) : activeSection === 'stats' ? (
        <main className="container blacklist-main-container">
          <Suspense
            fallback={
              <div className="empty-state">
                <h3>正在加载群车数据统计工作台...</h3>
              </div>
            }
          >
            <MatchStatsSection
              autoOpenUpload={autoOpenStatsUpload}
              onConsumeAutoOpenUpload={handleConsumeAutoOpenUpload}
              onBackToChangelog={() => handleSelectSection('changelog')}
              onInspectPlayerInBlacklist={handleInspectPlayerInBlacklist}
              onNotify={showToast}
            />
          </Suspense>
        </main>
      ) : (
        <main className="container blacklist-main-container">
          <Suspense
            fallback={
              <div className="empty-state">
                <h3>正在加载联机黑名单工作台...</h3>
              </div>
            }
          >
            <BlacklistSection
              entries={blacklistEntries}
              roomPlayers={roomCheckPlayers}
              roomNetworkMode={roomNetworkMode}
              roomCheckSource={roomCheckSource}
              openIdInvite={openIdInvite}
              openIdProof={openIdProof}
              openIdError={openIdError}
              isAdmin={isAdmin}
              hasLocalModifications={hasBlacklistModifications}
              onRunManualCheck={handleRunManualCheck}
              onClearRoomCheck={handleClearRoomCheck}
              onClearOpenIdState={handleClearOpenIdState}
              onBackToChangelog={() => handleSelectSection('changelog')}
              onOpenReport={(prefill) =>
                setBlacklistReportState({
                  open: true,
                  prefill: prefill ?? null,
                })
              }
              onOpenNewEntry={(prefill) => {
                if (!isAdmin) {
                  return;
                }
                setBlacklistEditorState({
                  open: true,
                  entry: null,
                  prefill: prefill ?? null,
                });
              }}
              onOpenEditEntry={(entry) => {
                if (!isAdmin) {
                  return;
                }
                setBlacklistEditorState({
                  open: true,
                  entry,
                  prefill: null,
                });
              }}
              onDeleteEntry={deleteBlacklistEntry}
              onOpenSyncModal={() => {
                if (isAdmin) {
                  setBlacklistSyncOpen(true);
                }
              }}
              onNotify={showToast}
            />
          </Suspense>
        </main>
      )}

      <footer className="site-footer">
        <div className="container footer-inner">
          <span>
            {MOD_METADATA.name} · 致谢：{MOD_METADATA.specialThanks}
          </span>
          <span>
            {isAdmin
              ? activeSection === 'blacklist'
                ? '管理员维护模式 · 导出 blacklist.ts 提交至 GitHub 即可全群生效'
                : activeSection === 'stats'
                  ? '群车数据统计（试验） · 多群云端战报与科文粮锤复盘'
                  : '管理员维护模式 · 导出 initial-releases.ts 提交至 GitHub 即可全群生效'
              : activeSection === 'stats'
                ? '群车对局数据统计试验站 · Cloudflare D1 云端归档'
                : '官方更新日志与联机查房站 · 仅模组管理员可维护发布'}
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
            hasLocalModifications={hasReleaseModifications}
            onImport={importFromJson}
            onResetBaseline={resetToBaseline}
            onNotify={showToast}
            onClose={() => setImportExportOpen(false)}
          />
        )}

        {isAdmin && blacklistEditorState.open && (
          <BlacklistEditorModal
            editingEntry={blacklistEditorState.entry}
            prefill={blacklistEditorState.prefill}
            onSave={handleSaveBlacklist}
            onClose={() =>
              setBlacklistEditorState({
                open: false,
                entry: null,
                prefill: null,
              })
            }
          />
        )}

        {isAdmin && blacklistSyncOpen && (
          <BlacklistSyncModal
            entries={blacklistEntries}
            hasLocalModifications={hasBlacklistModifications}
            onImport={importBlacklistJson}
            onResetBaseline={resetBlacklistBaseline}
            onNotify={showToast}
            onClose={() => setBlacklistSyncOpen(false)}
          />
        )}

        {blacklistReportState.open && (
          <BlacklistReportModal
            latestVersion={latestVersionLabel}
            prefill={blacklistReportState.prefill}
            onNotify={showToast}
            onClose={() =>
              setBlacklistReportState({ open: false, prefill: null })
            }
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
