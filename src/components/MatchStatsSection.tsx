import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DEMO_MATCH_DETAILS, DEMO_STATS_GROUPS } from '../data/demo-matches';
import type {
  MatchDetailItem,
  StatsGroup,
  StatsOverviewData,
} from '../types/match-stats';
import { getSteamProfileUrl } from '../utils/blacklist-utils';
import {
  buildOverviewFromLocalMatches,
  createStatsGroupApi,
  deleteMatchReportApi,
  fetchMatchDetail,
  fetchStatsGroups,
  fetchStatsOverview,
  formatMatchDateTime,
  loadSavedUploadPasscode,
  saveUploadPasscode,
  VICTORY_TYPE_LABELS,
} from '../utils/match-stats-api';
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  BarChartIcon,
  CloseIcon,
  CopyIcon,
  ExternalLinkIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  ShieldAlertIcon,
  SparklesIcon,
  TrophyIcon,
  UploadIcon,
} from './Icons';
import { MatchDetailView } from './MatchDetailView';
import { MatchUploadModal } from './MatchUploadModal';

interface MatchStatsSectionProps {
  autoOpenUpload?: boolean;
  onConsumeAutoOpenUpload?: () => void;
  onBackToChangelog: () => void;
  onInspectPlayerInBlacklist: (networkId: string, playerName: string) => void;
  onNotify: (message: string) => void;
}

type StatsSubTab = 'matches' | 'players' | 'leaders';
type PlayerSortKey = 'matches' | 'winRate' | 'kdRatio' | 'avgProduction';

function readGroupIdFromUrl(): string | null {
  try {
    const raw = new URLSearchParams(window.location.search).get('group');
    const trimmed = raw?.trim() ?? '';
    return trimmed && trimmed !== 'all' ? trimmed : null;
  } catch {
    return null;
  }
}

function syncGroupIdInUrl(groupId: string | null): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', 'stats');
    if (groupId) {
      url.searchParams.set('group', groupId);
    } else {
      url.searchParams.delete('group');
    }
    window.history.replaceState(
      null,
      '',
      `${url.pathname}${url.search}${url.hash}`
    );
  } catch {
    // 忽略特殊历史记录环境异常
  }
}

/**
 * 群车数据统计工作台（独立群分馆制：每个车队群拥有完全独立的对局战报、群友排行榜与领袖胜率榜，各群数据互不共享）
 */
export const MatchStatsSection: React.FC<MatchStatsSectionProps> = ({
  autoOpenUpload = false,
  onConsumeAutoOpenUpload,
  onBackToChangelog,
  onInspectPlayerInBlacklist,
  onNotify,
}) => {
  // null 表示处于「车队群大厅」；选中某个 groupId 后进入该群独立数据空间
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(() =>
    readGroupIdFromUrl()
  );
  const [subTab, setSubTab] = useState<StatsSubTab>('matches');
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [cloudGroups, setCloudGroups] = useState<StatsGroup[]>([]);
  const [cloudGroupOverview, setCloudGroupOverview] =
    useState<StatsOverviewData | null>(null);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupDataLoading, setGroupDataLoading] = useState(false);
  const [cloudError, setCloudError] = useState<{
    code?: string;
    message: string;
  } | null>(null);

  // 单局详情状态（云端拉取、演示查看或本地离线粘贴预览）
  const [activeMatchDetail, setActiveMatchDetail] =
    useState<MatchDetailItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // 弹窗与快捷建群状态
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [newGroupBoxOpen, setNewGroupBoxOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [groupPasscode, setGroupPasscode] = useState(() =>
    loadSavedUploadPasscode()
  );
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  // 群内排行榜搜索与排序
  const [playerSearch, setPlayerSearch] = useState('');
  const [playerSort, setPlayerSort] = useState<PlayerSortKey>('matches');

  const cloudReady = !cloudError;

  // 同步地址栏中的 ?group=<id>（仅真实云端群写入 URL，便于分享群专属链接）
  useEffect(() => {
    if (!isDemoMode) {
      syncGroupIdInUrl(selectedGroupId);
    }
  }, [isDemoMode, selectedGroupId]);

  const loadCloudGroupsList = useCallback(async () => {
    setGroupsLoading(true);
    setCloudError(null);
    try {
      const res = await fetchStatsGroups();
      if (!res.ok || !res.data) {
        setCloudGroups([]);
        setCloudError({
          code: res.code,
          message: res.error ?? '暂时无法读取云端车队群列表。',
        });
        return;
      }
      setCloudGroups(res.data.groups ?? []);
    } finally {
      setGroupsLoading(false);
    }
  }, []);

  const loadCloudSingleGroup = useCallback(async (groupId: string) => {
    setGroupDataLoading(true);
    setCloudError(null);
    try {
      const res = await fetchStatsOverview(groupId);
      if (!res.ok || !res.data) {
        setCloudGroupOverview(null);
        setCloudError({
          code: res.code,
          message: res.error ?? '暂时无法读取该群的统计数据。',
        });
        return;
      }
      setCloudGroupOverview(res.data);
      if (Array.isArray(res.data.groups)) {
        setCloudGroups(res.data.groups);
      }
    } finally {
      setGroupDataLoading(false);
    }
  }, []);

  // 根据当前视图按需请求：大厅只拉群目录，进群只拉该群独立统计（绝不拉取跨群汇总数据）
  useEffect(() => {
    if (isDemoMode) {
      return;
    }
    if (!selectedGroupId) {
      setCloudGroupOverview(null);
      void loadCloudGroupsList();
    } else {
      void loadCloudSingleGroup(selectedGroupId);
    }
  }, [
    isDemoMode,
    loadCloudGroupsList,
    loadCloudSingleGroup,
    selectedGroupId,
  ]);

  useEffect(() => {
    if (autoOpenUpload) {
      setUploadModalOpen(true);
      onConsumeAutoOpenUpload?.();
    }
  }, [autoOpenUpload, onConsumeAutoOpenUpload]);

  const availableGroups: StatsGroup[] = isDemoMode
    ? DEMO_STATS_GROUPS
    : cloudGroups;

  // 若 URL 指定的 groupId 已不存在，温和退回群大厅
  useEffect(() => {
    if (!selectedGroupId || groupsLoading || groupDataLoading) {
      return;
    }
    if (
      availableGroups.length > 0 &&
      !availableGroups.some((g) => g.id === selectedGroupId)
    ) {
      setSelectedGroupId(null);
    }
  }, [availableGroups, groupDataLoading, groupsLoading, selectedGroupId]);

  const activeGroup: StatsGroup | null = useMemo(() => {
    if (!selectedGroupId) return null;
    return availableGroups.find((g) => g.id === selectedGroupId) ?? null;
  }, [availableGroups, selectedGroupId]);

  // 演示模式下也严格只计算当前所选单群数据（绝不混算跨群）
  const demoGroupOverview = useMemo(() => {
    if (!isDemoMode || !selectedGroupId) {
      return null;
    }
    return buildOverviewFromLocalMatches(
      DEMO_STATS_GROUPS,
      DEMO_MATCH_DETAILS,
      selectedGroupId
    );
  }, [isDemoMode, selectedGroupId]);

  const groupOverview: StatsOverviewData = useMemo(() => {
    const empty: StatsOverviewData = {
      groups: availableGroups,
      totals: {
        groupCount: availableGroups.length,
        matchCount: 0,
        uniquePlayerCount: 0,
        totalTurns: 0,
      },
      matches: [],
      playerLeaderboard: [],
      leaderLeaderboard: [],
    };
    if (!selectedGroupId) return empty;
    return isDemoMode
      ? (demoGroupOverview ?? empty)
      : (cloudGroupOverview ?? empty);
  }, [
    availableGroups,
    cloudGroupOverview,
    demoGroupOverview,
    isDemoMode,
    selectedGroupId,
  ]);

  const sortedPlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    const list = groupOverview.playerLeaderboard.filter((item) => {
      if (!q) return true;
      return (
        item.playerName.toLowerCase().includes(q) ||
        item.networkId.toLowerCase().includes(q) ||
        item.favoriteLeader.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (playerSort === 'winRate') {
        return b.winRate - a.winRate || b.matches - a.matches;
      }
      if (playerSort === 'kdRatio') {
        return b.kdRatio - a.kdRatio || b.matches - a.matches;
      }
      if (playerSort === 'avgProduction') {
        return b.avgProduction - a.avgProduction;
      }
      return b.matches - a.matches || b.winRate - a.winRate;
    });
  }, [groupOverview.playerLeaderboard, playerSearch, playerSort]);

  const enterGroup = (groupId: string) => {
    setSelectedGroupId(groupId);
    setSubTab('matches');
    setPlayerSearch('');
    setPlayerSort('matches');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const leaveGroupToLobby = () => {
    setSelectedGroupId(null);
    setActiveMatchDetail(null);
    setPlayerSearch('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopyGroupShareLink = async () => {
    if (!selectedGroupId || isDemoMode) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'stats');
      url.searchParams.set('group', selectedGroupId);
      url.searchParams.delete('upload');
      await navigator.clipboard.writeText(url.toString());
      onNotify(
        `已复制「${activeGroup?.name ?? '本群'}」专属战绩链接，可直接发给群友打开本群空间`
      );
    } catch {
      onNotify('复制链接失败，请手动复制浏览器地址栏链接');
    }
  };

  const handleOpenMatchDetail = async (matchId: string) => {
    if (isDemoMode) {
      const found = DEMO_MATCH_DETAILS.find((m) => m.id === matchId) ?? null;
      setActiveMatchDetail(found);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setDetailLoading(true);
    try {
      const res = await fetchMatchDetail(matchId);
      if (!res.ok || !res.data?.match) {
        onNotify(res.error ?? '读取该场战报详情失败');
        return;
      }
      setActiveMatchDetail(res.data.match);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDeleteMatch = async (matchId: string) => {
    const saved = loadSavedUploadPasscode();
    const input = window.prompt(
      '删除该场对局记录需要输入「群管上传口令」：',
      saved
    );
    if (!input || !input.trim()) {
      return;
    }
    const res = await deleteMatchReportApi(matchId, input.trim());
    if (!res.ok) {
      onNotify(res.error ?? '删除失败，请检查上传口令');
      return;
    }
    saveUploadPasscode(input.trim());
    setActiveMatchDetail(null);
    onNotify('已删除该场对局记录并刷新本群排行榜');
    if (selectedGroupId) {
      void loadCloudSingleGroup(selectedGroupId);
    } else {
      void loadCloudGroupsList();
    }
  };

  const handleCreateGroup = async (event: React.FormEvent) => {
    event.preventDefault();
    setGroupError(null);
    if (!newGroupName.trim()) {
      setGroupError('请填写群名称（例如：一裙 4v4 车队）。');
      return;
    }
    if (!groupPasscode.trim()) {
      setGroupError('请填写群管上传口令。');
      return;
    }
    setCreatingGroup(true);
    try {
      const res = await createStatsGroupApi(
        newGroupName.trim(),
        newGroupDesc.trim(),
        groupPasscode.trim()
      );
      if (!res.ok || !res.data?.group) {
        setGroupError(res.error ?? '新建群分馆失败。');
        return;
      }
      saveUploadPasscode(groupPasscode.trim());
      const created = res.data.group;
      setCloudGroups((prev) => [...prev, created]);
      setNewGroupName('');
      setNewGroupDesc('');
      setNewGroupBoxOpen(false);
      setIsDemoMode(false);
      enterGroup(created.id);
      onNotify(`已新建独立群分馆「${created.name}」`);
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleGroupCreatedFromModal = (group: StatsGroup) => {
    setCloudGroups((prev) =>
      prev.some((g) => g.id === group.id) ? prev : [...prev, group]
    );
  };

  const totalMatchesAcrossGroups = useMemo(
    () => availableGroups.reduce((sum, g) => sum + g.matchCount, 0),
    [availableGroups]
  );

  // =========================================================================
  // 视图 A：单局深度复盘视图
  // =========================================================================
  if (activeMatchDetail) {
    return (
      <section className="blacklist-workspace" aria-label="单局战报复盘">
        <MatchDetailView
          match={activeMatchDetail}
          isDemoMode={
            isDemoMode || activeMatchDetail.groupId === 'local-preview'
          }
          onBack={() => setActiveMatchDetail(null)}
          onInspectPlayerInBlacklist={onInspectPlayerInBlacklist}
          onDeleteMatch={
            !isDemoMode && activeMatchDetail.groupId !== 'local-preview'
              ? (id) => void handleDeleteMatch(id)
              : undefined
          }
        />
      </section>
    );
  }

  // =========================================================================
  // 视图 B：车队群大厅（群分馆入口卡片墙，各群完全隔离、无跨群合并统计）
  // =========================================================================
  if (!selectedGroupId) {
    return (
      <section className="blacklist-workspace" aria-label="车队群大厅">
        <div className="bl-hero-card">
          <div className="bl-hero-top">
            <div className="bl-hero-heading">
              <div className="bl-hero-title-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onBackToChangelog}
                >
                  <ArrowLeftIcon size={14} />
                  <span>返回更新日志</span>
                </button>
                <span className="bl-hero-kicker">
                  独立群分馆 · 各群数据完全隔离不共享
                </span>
              </div>
              <h1 className="bl-hero-title">群车对局数据统计中心</h1>
              <p className="bl-hero-desc">
                每个车队群拥有专属独立的 <strong>对局战报</strong>、
                <strong>群友排行榜</strong> 与 <strong>领袖胜率榜</strong>
                ，不同群之间的战绩互不串台、互不合并。请点击下方所属车队群进入本群统计空间。
              </p>
            </div>

            <div className="bl-hero-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setSelectedGroupId(null);
                  setIsDemoMode((prev) => !prev);
                }}
              >
                <SparklesIcon />
                <span>{isDemoMode ? '退出演示模式' : '体验模拟群车数据'}</span>
              </button>

              {cloudReady && !isDemoMode && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => setNewGroupBoxOpen((prev) => !prev)}
                >
                  <PlusIcon />
                  <span>新建群分馆</span>
                </button>
              )}

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setUploadModalOpen(true)}
              >
                <UploadIcon />
                <span>上传本局战报</span>
              </button>
            </div>
          </div>

          <div className="bl-stats-row stats-lobby-metrics">
            <div className="bl-stat-chip">
              <span className="bl-stat-value">{availableGroups.length}</span>
              <span className="bl-stat-label">已入驻独立车队群</span>
            </div>
            <div className="bl-stat-chip is-low">
              <span className="bl-stat-value">{totalMatchesAcrossGroups}</span>
              <span className="bl-stat-label">各群已归档战报总数</span>
            </div>
          </div>
        </div>

        {/* 演示模式提示条 */}
        {isDemoMode && (
          <div className="bl-demo-banner">
            <span>
              <SparklesIcon size={13} /> 当前为「多群模拟战绩体验模式」（内置 2
              个相互隔离的模拟群），请点击下方任意群卡片进入查看该群专属战报与排行榜。
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSelectedGroupId(null);
                setIsDemoMode(false);
              }}
            >
              切回云端实时库
            </button>
          </div>
        )}

        {/* 云端 D1 未就绪引导 */}
        {!isDemoMode && cloudError && (
          <div className="bl-panel-card stats-setup-notice">
            <div className="stats-setup-row">
              <AlertCircleIcon size={18} />
              <div>
                <strong>云端战绩数据库尚未就绪：</strong>
                {cloudError.message}
                <p className="stats-setup-sub">
                  可先点右侧按钮体验模拟群车数据，或使用离线战报解析预览。
                </p>
              </div>
            </div>
            <div className="stats-setup-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setSelectedGroupId(null);
                  setIsDemoMode(true);
                }}
              >
                <SparklesIcon />
                <span>立即体验模拟群车数据</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void loadCloudGroupsList()}
              >
                <RefreshIcon />
                <span>重新检测云端连接</span>
              </button>
            </div>
          </div>
        )}

        {/* 内联新建群分馆表单 */}
        {newGroupBoxOpen && cloudReady && !isDemoMode && (
          <form
            onSubmit={(e) => void handleCreateGroup(e)}
            className="bl-panel-card"
          >
            <div className="bl-panel-head">
              <h3 className="bl-panel-title">新建独立车队群分馆</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setNewGroupBoxOpen(false)}
              >
                <CloseIcon size={14} />
              </button>
            </div>
            <div className="form-grid">
              <input
                type="text"
                className="form-input"
                maxLength={40}
                placeholder="群名称（例如：主群 4v4 平衡车）"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
              />
              <input
                type="text"
                className="form-input"
                maxLength={120}
                placeholder="群简介（选填，例如：每晚 8 点发车）"
                value={newGroupDesc}
                onChange={(e) => setNewGroupDesc(e.target.value)}
              />
            </div>
            <div className="bl-openid-input-row">
              <input
                type="password"
                className="form-input form-input-mono"
                placeholder="输入群管上传口令（STATS_UPLOAD_PASSCODE）"
                value={groupPasscode}
                onChange={(e) => setGroupPasscode(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={creatingGroup}
              >
                {creatingGroup ? '创建中...' : '确认创建群'}
              </button>
            </div>
            {groupError && (
              <div className="bl-inline-error">
                <AlertCircleIcon size={14} />
                <span>{groupError}</span>
              </div>
            )}
          </form>
        )}

        {/* 独立车队群分馆列表 */}
        <div className="bl-panel-card">
          <div className="bl-panel-head">
            <div>
              <h2 className="bl-panel-title">
                选择车队群进入专属战绩馆
                <span className="cmp-count-badge">{availableGroups.length}</span>
              </h2>
              <p className="bl-panel-sub">
                每个群的对局战报、群友排行榜与领袖胜率榜完全独立统计，不与其它群共享。
              </p>
            </div>
          </div>

          {!isDemoMode && groupsLoading ? (
            <div className="bl-empty-roster">
              <RefreshIcon className="icon-spin" size={24} />
              <h3>正在加载车队群列表...</h3>
            </div>
          ) : availableGroups.length === 0 ? (
            <div className="bl-empty-roster">
              <TrophyIcon size={28} />
              <h3>尚未创建任何车队群分馆</h3>
              <p>
                点击「新建群分馆」为你的车队群创建专属独立空间，即可开始归档战报并自动生成本群排行榜。
              </p>
              <div className="bl-empty-actions">
                {cloudReady && !isDemoMode && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setNewGroupBoxOpen(true)}
                  >
                    <PlusIcon />
                    <span>新建首个车队群</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setIsDemoMode(true)}
                >
                  <SparklesIcon />
                  <span>体验模拟车队群</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="stats-groups-grid">
              {availableGroups.map((group) => (
                <article
                  key={group.id}
                  className="stats-group-card"
                  onClick={() => enterGroup(group.id)}
                >
                  <div className="stats-group-card-top">
                    <span className="bl-hero-kicker">独立数据分馆</span>
                    <span className="stats-group-count-pill">
                      {group.matchCount} 场战报
                    </span>
                  </div>
                  <h3 className="stats-group-card-title">{group.name}</h3>
                  <p className="stats-group-card-desc">
                    {group.description ||
                      '本群专属对局战报、群友生涯榜与领袖胜率统计空间。'}
                  </p>
                  <div className="stats-group-card-foot">
                    <span className="stats-group-last-time">
                      {group.lastMatchAt
                        ? `最近发车：${formatMatchDateTime(group.lastMatchAt)}`
                        : '暂无已上传对局'}
                    </span>
                    <span className="stats-enter-detail-link">
                      进入本群 →
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        {uploadModalOpen && (
          <MatchUploadModal
            groups={availableGroups}
            defaultGroupId={availableGroups[0]?.id ?? ''}
            cloudReady={cloudReady && !isDemoMode}
            onGroupCreated={handleGroupCreatedFromModal}
            onUploaded={(_matchId, groupId) => {
              setIsDemoMode(false);
              enterGroup(groupId);
              void loadCloudSingleGroup(groupId);
            }}
            onPreviewOffline={(detail) => setActiveMatchDetail(detail)}
            onNotify={onNotify}
            onClose={() => setUploadModalOpen(false)}
          />
        )}
      </section>
    );
  }

  // =========================================================================
  // 视图 C：指定车队群专属数据空间（仅本群对局战报 / 本群群友榜 / 本群领袖榜）
  // =========================================================================
  return (
    <section
      className="blacklist-workspace"
      aria-label={`${activeGroup?.name ?? '车队群'}专属战绩空间`}
    >
      {/* 本群专属顶部横幅 */}
      <div className="bl-hero-card">
        <div className="bl-hero-top">
          <div className="bl-hero-heading">
            <div className="bl-hero-title-row">
              <button
                type="button"
                className="btn btn-sm"
                onClick={leaveGroupToLobby}
              >
                <ArrowLeftIcon size={14} />
                <span>返回车队群列表</span>
              </button>
              <span className="bl-hero-kicker">
                独立群分馆 · 本群数据不跨群共享
              </span>
              {!isDemoMode && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void handleCopyGroupShareLink()}
                  title="复制直达本群的专属网页链接发给群友"
                >
                  <CopyIcon size={13} />
                  <span>复制本群链接</span>
                </button>
              )}
            </div>
            <h1 className="bl-hero-title">
              {activeGroup?.name ?? '车队群战绩馆'}
            </h1>
            <p className="bl-hero-desc">
              {activeGroup?.description ||
                '本页面所有对局战报、群友排行榜与领袖胜率榜均仅统计当前群内场次，与其它车队群完全隔离。'}
            </p>
          </div>

          <div className="bl-hero-actions">
            {isDemoMode && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setSelectedGroupId(null);
                  setIsDemoMode(false);
                }}
              >
                <SparklesIcon />
                <span>退出演示模式</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setUploadModalOpen(true)}
            >
              <UploadIcon />
              <span>上传战报至本群</span>
            </button>
          </div>
        </div>

        <div className="bl-stats-row stats-group-metrics">
          <div className="bl-stat-chip">
            <span className="bl-stat-value">
              {groupOverview.totals.matchCount}
            </span>
            <span className="bl-stat-label">本群累计场次</span>
          </div>
          <div className="bl-stat-chip is-low">
            <span className="bl-stat-value">
              {groupOverview.totals.uniquePlayerCount}
            </span>
            <span className="bl-stat-label">本群活跃玩家（按 ID）</span>
          </div>
          <div className="bl-stat-chip is-medium">
            <span className="bl-stat-value">
              {groupOverview.totals.totalTurns}
            </span>
            <span className="bl-stat-label">本群累计对局总回合</span>
          </div>
        </div>
      </div>

      {isDemoMode && (
        <div className="bl-demo-banner">
          <span>
            <SparklesIcon size={13} /> 当前正在预览模拟群「
            <strong>{activeGroup?.name}</strong>
            」的独立数据，不包含其它模拟群的战报与排名。
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={leaveGroupToLobby}
          >
            切换其他模拟群
          </button>
        </div>
      )}

      {/* 群内专属三大板块：对局战报 / 群友排行榜 / 领袖胜率榜 */}
      <div className="bl-panel-card">
        <div className="stats-nav-bar stats-group-inner-nav">
          <div className="stats-subtabs" role="tablist" aria-label="本群统计板块">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'matches'}
              className={`cmp-mode-btn${subTab === 'matches' ? ' is-active' : ''}`}
              onClick={() => setSubTab('matches')}
            >
              <BarChartIcon size={13} />
              <span>对局战报 ({groupOverview.matches.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'players'}
              className={`cmp-mode-btn${subTab === 'players' ? ' is-active' : ''}`}
              onClick={() => setSubTab('players')}
            >
              <TrophyIcon size={13} />
              <span>群友排行榜 ({groupOverview.playerLeaderboard.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'leaders'}
              className={`cmp-mode-btn${subTab === 'leaders' ? ' is-active' : ''}`}
              onClick={() => setSubTab('leaders')}
            >
              <span>领袖胜率榜 ({groupOverview.leaderLeaderboard.length})</span>
            </button>
          </div>

          <span className="stats-isolation-hint">
            仅统计「{activeGroup?.name ?? '本群'}」内部场次
          </span>
        </div>

        {/* 群内板块 1：本群对局战报列表 */}
        {subTab === 'matches' && (
          <>
            {!isDemoMode && groupDataLoading ? (
              <div className="bl-empty-roster">
                <RefreshIcon className="icon-spin" size={24} />
                <h3>正在加载本群对局战报...</h3>
              </div>
            ) : groupOverview.matches.length === 0 ? (
              <div className="bl-empty-roster">
                <BarChartIcon size={28} />
                <h3>「{activeGroup?.name ?? '本群'}」暂未上传对局战报</h3>
                <p>
                  对局结束后，在游戏内按 <strong>Ctrl+Shift+T</strong> 或点左上角{' '}
                  <strong>TP</strong> 按钮导出本局战报，点击下方按钮即可录入本群并自动生成专属排行榜。
                </p>
                <div className="bl-empty-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setUploadModalOpen(true)}
                  >
                    <UploadIcon />
                    <span>上传本群首场战报</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="stats-match-list">
                {groupOverview.matches.map((match) => {
                  const teams = new Map<number, typeof match.players>();
                  for (const p of match.players) {
                    const arr = teams.get(p.team) ?? [];
                    arr.push(p);
                    teams.set(p.team, arr);
                  }
                  const mvp = [...match.players].sort(
                    (a, b) =>
                      Number(b.isWinner) - Number(a.isWinner) ||
                      b.kdRatio - a.kdRatio
                  )[0];

                  return (
                    <article
                      key={match.id}
                      className="stats-match-card"
                      onClick={() => void handleOpenMatchDetail(match.id)}
                    >
                      <div className="stats-match-card-head">
                        <div className="stats-match-badges">
                          <span
                            className={`bl-status-pill ${
                              match.winningTeam !== null ? 'is-clean' : 'is-low'
                            }`}
                          >
                            {match.winningTeam !== null
                              ? `队伍 ${match.winningTeam} 胜`
                              : '平局 / 流局'}
                          </span>
                          <span className="bl-meta-chip">
                            T{match.totalTurns}
                          </span>
                          <span className="bl-meta-chip">
                            {VICTORY_TYPE_LABELS[match.victoryType]}
                          </span>
                          {match.modCount > 0 && (
                            <span className="bl-meta-chip">
                              {match.modCount} 个社区 Mod
                            </span>
                          )}
                        </div>
                        <span className="release-date">
                          {formatMatchDateTime(match.startedAt)}
                        </span>
                      </div>

                      <h3 className="stats-match-title">{match.title}</h3>

                      <div className="stats-match-teams-preview">
                        {Array.from(teams.entries())
                          .sort((a, b) => a[0] - b[0])
                          .map(([teamNum, members]) => {
                            const won = match.winningTeam === teamNum;
                            return (
                              <div
                                key={teamNum}
                                className={`stats-team-preview-col${
                                  won ? ' is-win' : ''
                                }`}
                              >
                                <div className="stats-team-preview-head">
                                  <strong>队伍 {teamNum}</strong>
                                  <span>
                                    {won
                                      ? '胜'
                                      : match.winningTeam === null
                                        ? '平'
                                        : '负'}
                                  </span>
                                </div>
                                <div className="stats-team-preview-members">
                                  {members.map((p) => (
                                    <span
                                      key={p.slot}
                                      className="stats-member-chip"
                                    >
                                      <span className="stats-member-name">
                                        {p.playerName}
                                      </span>
                                      <span className="stats-member-leader">
                                        {p.leaderName}
                                      </span>
                                      <span className="stats-member-kd">
                                        KD {p.kdRatio.toFixed(2)}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                      </div>

                      <div className="stats-match-card-foot">
                        <span>
                          {match.mapScript ? `地图：${match.mapScript} · ` : ''}
                          {mvp
                            ? `全场战损 MVP：${mvp.playerName}（${mvp.leaderName} · KD ${mvp.kdRatio.toFixed(2)}）`
                            : ''}
                        </span>
                        <span className="stats-enter-detail-link">
                          {detailLoading
                            ? '读取中...'
                            : '进入 2D 回放与 7 维曲线复盘 →'}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* 群内板块 2：本群专属群友排行榜 */}
        {subTab === 'players' && (
          <div className="stats-board-wrap">
            <div className="stats-board-toolbar">
              <div className="search-input-wrap stats-board-search">
                <span className="search-icon">
                  <SearchIcon />
                </span>
                <input
                  type="text"
                  className="search-input"
                  placeholder="搜索本群玩家昵称、SteamID 或常用领袖..."
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                />
              </div>

              <div className="pill-group">
                <span className="pill-group-label">排序</span>
                {(
                  [
                    ['matches', '场次'],
                    ['winRate', '胜率'],
                    ['kdRatio', 'KD 战损'],
                    ['avgProduction', '场均锤'],
                  ] as Array<[PlayerSortKey, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`filter-pill${playerSort === key ? ' is-active' : ''}`}
                    onClick={() => setPlayerSort(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {!isDemoMode && groupDataLoading ? (
              <div className="bl-empty-roster">
                <RefreshIcon className="icon-spin" size={24} />
                <h3>正在加载本群群友排行榜...</h3>
              </div>
            ) : sortedPlayers.length === 0 ? (
              <div className="bl-empty-roster">
                <h3>本群暂无可统计的群友生涯记录</h3>
                <p>上传本群对局战报后，将自动按 SteamID 汇总本群独立胜率与战损榜。</p>
              </div>
            ) : (
              <div className="stats-table-wrap">
                <table className="stats-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>玩家 & SteamID</th>
                      <th>场次（胜 / 负）</th>
                      <th>胜率</th>
                      <th>综合 KD 战损比</th>
                      <th>场均 科 / 文 / 粮 / 锤</th>
                      <th>场均奢侈</th>
                      <th>最常用领袖</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedPlayers.map((p, idx) => {
                      const isSteam = /^\d{17}$/.test(p.networkId);
                      const profileUrl = isSteam
                        ? getSteamProfileUrl(p.networkId, 'steam')
                        : null;
                      return (
                        <tr key={p.networkId}>
                          <td className="stats-mono-cell">{idx + 1}</td>
                          <td>
                            <div className="stats-player-cell">
                              <span className="stats-player-name">
                                {p.playerName}
                              </span>
                              <div className="stats-player-id-row">
                                <code className="stats-id-mini">
                                  {p.networkId}
                                </code>
                                {profileUrl && (
                                  <a
                                    href={profileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="stats-mini-link"
                                    title="Steam 主页"
                                  >
                                    <ExternalLinkIcon size={11} />
                                  </a>
                                )}
                                {isSteam && (
                                  <button
                                    type="button"
                                    className="stats-mini-link-btn"
                                    title="跳转黑名单板块核验该账号"
                                    onClick={() =>
                                      onInspectPlayerInBlacklist(
                                        p.networkId,
                                        p.playerName
                                      )
                                    }
                                  >
                                    <ShieldAlertIcon size={11} />
                                  </button>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="stats-mono-cell">
                            <strong>{p.matches}</strong>（{p.wins}胜{' '}
                            {p.matches - p.wins}负）
                          </td>
                          <td>
                            <div className="stats-winrate-cell">
                              <span className="stats-mono-cell">
                                {p.winRate.toFixed(1)}%
                              </span>
                              <div className="stats-winrate-bar">
                                <div
                                  className="stats-winrate-fill"
                                  style={{
                                    width: `${Math.min(100, p.winRate)}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </td>
                          <td>
                            <span
                              className={`stats-kd-pill ${
                                p.kdRatio >= 1.5
                                  ? 'is-high'
                                  : p.kdRatio >= 1
                                    ? 'is-mid'
                                    : 'is-low'
                              }`}
                            >
                              {p.kdRatio.toFixed(2)}
                            </span>
                          </td>
                          <td className="stats-mono-cell">
                            <span className="stats-y-sci">{p.avgScience}</span>
                            {' / '}
                            <span className="stats-y-cul">{p.avgCulture}</span>
                            {' / '}
                            <span className="stats-y-food">{p.avgFood}</span>
                            {' / '}
                            <span className="stats-y-prod">
                              {p.avgProduction}
                            </span>
                          </td>
                          <td className="stats-mono-cell">
                            {p.avgLuxuriesUnique} 种
                          </td>
                          <td>{p.favoriteLeader || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 群内板块 3：本群专属领袖胜率榜 */}
        {subTab === 'leaders' && (
          <div className="stats-board-wrap">
            {!isDemoMode && groupDataLoading ? (
              <div className="bl-empty-roster">
                <RefreshIcon className="icon-spin" size={24} />
                <h3>正在加载本群领袖胜率榜...</h3>
              </div>
            ) : groupOverview.leaderLeaderboard.length === 0 ? (
              <div className="bl-empty-roster">
                <h3>本群暂无领袖胜率统计数据</h3>
                <p>随着本群战报积累，这里会自动呈现本群内各领袖的真实出场率与胜率。</p>
              </div>
            ) : (
              <div className="stats-table-wrap">
                <table className="stats-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>领袖 / 文明</th>
                      <th>出场数</th>
                      <th>胜场</th>
                      <th>胜率</th>
                      <th>场均 KD 战损比</th>
                      <th>场均终局科</th>
                      <th>场均终局锤</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupOverview.leaderLeaderboard.map((l, idx) => (
                      <tr key={l.leaderType}>
                        <td className="stats-mono-cell">{idx + 1}</td>
                        <td>
                          <div className="stats-leader-cell">
                            <strong>{l.leaderName}</strong>
                            <span>{l.civName}</span>
                          </div>
                        </td>
                        <td className="stats-mono-cell">{l.picks}</td>
                        <td className="stats-mono-cell">{l.wins}</td>
                        <td>
                          <div className="stats-winrate-cell">
                            <span className="stats-mono-cell">
                              {l.winRate.toFixed(1)}%
                            </span>
                            <div className="stats-winrate-bar">
                              <div
                                className="stats-winrate-fill"
                                style={{ width: `${Math.min(100, l.winRate)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="stats-mono-cell">
                          {l.avgKdRatio.toFixed(2)}
                        </td>
                        <td className="stats-mono-cell stats-y-sci">
                          {l.avgScience}
                        </td>
                        <td className="stats-mono-cell stats-y-prod">
                          {l.avgProduction}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {uploadModalOpen && (
        <MatchUploadModal
          groups={availableGroups}
          defaultGroupId={selectedGroupId}
          cloudReady={cloudReady && !isDemoMode}
          onGroupCreated={handleGroupCreatedFromModal}
          onUploaded={(_matchId, groupId) => {
            setIsDemoMode(false);
            enterGroup(groupId);
            void loadCloudSingleGroup(groupId);
          }}
          onPreviewOffline={(detail) => setActiveMatchDetail(detail)}
          onNotify={onNotify}
          onClose={() => setUploadModalOpen(false)}
        />
      )}
    </section>
  );
};

export default MatchStatsSection;
