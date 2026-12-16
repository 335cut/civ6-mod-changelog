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

/**
 * 群车数据统计试验工作台（Cloudflare D1 云端多群分馆 + 单局科文粮锤复盘 + 玩家/领袖胜率榜）
 */
export const MatchStatsSection: React.FC<MatchStatsSectionProps> = ({
  autoOpenUpload = false,
  onConsumeAutoOpenUpload,
  onBackToChangelog,
  onInspectPlayerInBlacklist,
  onNotify,
}) => {
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [subTab, setSubTab] = useState<StatsSubTab>('matches');
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [cloudOverview, setCloudOverview] = useState<StatsOverviewData | null>(
    null
  );
  const [loading, setLoading] = useState(true);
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

  // 排行榜搜索与排序
  const [playerSearch, setPlayerSearch] = useState('');
  const [playerSort, setPlayerSort] = useState<PlayerSortKey>('matches');

  const cloudReady = !cloudError;

  const loadCloudData = useCallback(async (groupId: string) => {
    setLoading(true);
    setCloudError(null);
    try {
      const res = await fetchStatsOverview(groupId);
      if (!res.ok || !res.data) {
        setCloudOverview(null);
        setCloudError({
          code: res.code,
          message: res.error ?? '暂时无法读取云端群车统计数据。',
        });
        return;
      }
      setCloudOverview(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isDemoMode) {
      void loadCloudData(selectedGroupId);
    }
  }, [isDemoMode, loadCloudData, selectedGroupId]);

  useEffect(() => {
    if (autoOpenUpload) {
      setUploadModalOpen(true);
      onConsumeAutoOpenUpload?.();
    }
  }, [autoOpenUpload, onConsumeAutoOpenUpload]);

  const demoOverview = useMemo(
    () =>
      buildOverviewFromLocalMatches(
        DEMO_STATS_GROUPS,
        DEMO_MATCH_DETAILS,
        selectedGroupId
      ),
    [selectedGroupId]
  );

  const overview: StatsOverviewData = isDemoMode
    ? demoOverview
    : (cloudOverview ?? {
        groups: [],
        totals: {
          groupCount: 0,
          matchCount: 0,
          uniquePlayerCount: 0,
          totalTurns: 0,
        },
        matches: [],
        playerLeaderboard: [],
        leaderLeaderboard: [],
      });

  const sortedPlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    const list = overview.playerLeaderboard.filter((item) => {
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
  }, [overview.playerLeaderboard, playerSearch, playerSort]);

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
    onNotify('已删除该场对局记录并刷新排行榜');
    void loadCloudData(selectedGroupId);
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
      setNewGroupName('');
      setNewGroupDesc('');
      setNewGroupBoxOpen(false);
      setIsDemoMode(false);
      setSelectedGroupId(res.data.group.id);
      onNotify(`已新建群分馆「${res.data.group.name}」`);
      void loadCloudData(res.data.group.id);
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleGroupCreatedFromModal = (group: StatsGroup) => {
    setCloudOverview((prev) =>
      prev
        ? {
            ...prev,
            groups: [...prev.groups, group],
            totals: { ...prev.totals, groupCount: prev.groups.length + 1 },
          }
        : prev
    );
  };

  // 单局深度复盘视图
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

  return (
    <section className="blacklist-workspace" aria-label="群车数据统计工作台">
      {/* 顶部工作台横幅 */}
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
                试验功能 · 多群分馆 · Cloudflare D1 云端统计
              </span>
            </div>
            <h1 className="bl-hero-title">群车对局数据统计中心</h1>
            <p className="bl-hero-desc">
              联动 <strong>New Team PVP Balanced CN</strong>{' '}
              局内静默记账与结算一键导出，按不同车队群独立归档每场对局的开局时间、胜负阵营、玩家 SteamID 与领袖、<strong>KD 战损比</strong>、<strong>奢侈资源</strong>、启用 Mod 清单及{' '}
              <strong>科 / 文 / 粮 / 锤</strong> 全程增长折线图。
            </p>
          </div>

          <div className="bl-hero-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSelectedGroupId('all');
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

        <div className="bl-stats-row">
          <div className="bl-stat-chip">
            <span className="bl-stat-value">{overview.totals.matchCount}</span>
            <span className="bl-stat-label">
              {selectedGroupId === 'all' ? '全群累计场次' : '本群累计场次'}
            </span>
          </div>
          <div className="bl-stat-chip is-low">
            <span className="bl-stat-value">
              {overview.totals.uniquePlayerCount}
            </span>
            <span className="bl-stat-label">参战活跃玩家（按 ID）</span>
          </div>
          <div className="bl-stat-chip is-medium">
            <span className="bl-stat-value">{overview.totals.totalTurns}</span>
            <span className="bl-stat-label">累计对局总回合</span>
          </div>
          <div className="bl-stat-chip">
            <span className="bl-stat-value">{overview.totals.groupCount}</span>
            <span className="bl-stat-label">已入驻车队群数</span>
          </div>
        </div>
      </div>

      {/* 演示模式提示条 */}
      {isDemoMode && (
        <div className="bl-demo-banner">
          <span>
            <SparklesIcon size={13} /> 当前为「多群模拟战绩体验模式」（内置 2
            个模拟群与 2 场完整战报），点击任意对局即可体验交互式科/文/粮/锤增长折线图与 KD 复盘。
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setSelectedGroupId('all');
              setIsDemoMode(false);
            }}
          >
            切回云端实时库
          </button>
        </div>
      )}

      {/* 云端 D1 未绑定 / Worker 未更新时的温和引导卡片 */}
      {!isDemoMode && cloudError && (
        <div className="bl-panel-card stats-setup-notice">
          <div className="stats-setup-row">
            <AlertCircleIcon size={18} />
            <div>
              <strong>云端战绩数据库尚未就绪：</strong>
              {cloudError.message}
              <p className="stats-setup-sub">
                在 Cloudflare Worker 绑定一个免费 D1 数据库（变量名{' '}
                <code>STATS_DB</code>）并设置上传口令{' '}
                <code>STATS_UPLOAD_PASSCODE</code>{' '}
                即可立刻启用全群实时入库；现在也可以先点右侧按钮体验模拟战绩或离线粘贴战报预览。
              </p>
            </div>
          </div>
          <div className="stats-setup-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setSelectedGroupId('all');
                setIsDemoMode(true);
              }}
            >
              <SparklesIcon />
              <span>立即体验模拟群车数据</span>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void loadCloudData(selectedGroupId)}
            >
              <RefreshIcon />
              <span>重新检测云端连接</span>
            </button>
          </div>
        </div>
      )}

      {/* 内联新建群分馆表单 */}
      {newGroupBoxOpen && cloudReady && !isDemoMode && (
        <form onSubmit={(e) => void handleCreateGroup(e)} className="bl-panel-card">
          <div className="bl-panel-head">
            <h3 className="bl-panel-title">新建车队群分馆</h3>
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

      {/* 多群分馆切换条 + 三大统计视图 Tab */}
      <div className="bl-panel-card">
        <div className="stats-nav-bar">
          <div className="pill-group" role="group" aria-label="选择车队群分馆">
            <span className="pill-group-label">车队群</span>
            <button
              type="button"
              className={`filter-pill${selectedGroupId === 'all' ? ' is-active' : ''}`}
              onClick={() => setSelectedGroupId('all')}
            >
              全部群 ({overview.groups.reduce((s, g) => s + g.matchCount, 0)})
            </button>
            {overview.groups.map((group) => (
              <button
                key={group.id}
                type="button"
                className={`filter-pill${
                  selectedGroupId === group.id ? ' is-active' : ''
                }`}
                onClick={() => setSelectedGroupId(group.id)}
                title={group.description || group.name}
              >
                {group.name} ({group.matchCount})
              </button>
            ))}
          </div>

          <div className="stats-subtabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'matches'}
              className={`cmp-mode-btn${subTab === 'matches' ? ' is-active' : ''}`}
              onClick={() => setSubTab('matches')}
            >
              <BarChartIcon size={13} />
              <span>对局战报 ({overview.matches.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'players'}
              className={`cmp-mode-btn${subTab === 'players' ? ' is-active' : ''}`}
              onClick={() => setSubTab('players')}
            >
              <TrophyIcon size={13} />
              <span>群友排行榜 ({overview.playerLeaderboard.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'leaders'}
              className={`cmp-mode-btn${subTab === 'leaders' ? ' is-active' : ''}`}
              onClick={() => setSubTab('leaders')}
            >
              <span>领袖胜率榜 ({overview.leaderLeaderboard.length})</span>
            </button>
          </div>
        </div>

        {/* 视图 1：对局战报列表 */}
        {subTab === 'matches' && (
          <>
            {!isDemoMode && loading ? (
              <div className="bl-empty-roster">
                <RefreshIcon className="icon-spin" size={24} />
                <h3>正在加载云端群车战报...</h3>
              </div>
            ) : overview.matches.length === 0 ? (
              <div className="bl-empty-roster">
                <BarChartIcon size={28} />
                <h3>当前群暂未上传对局战报</h3>
                <p>
                  对局结束后，在游戏内左上角 <strong>TP</strong> 按钮弹窗点击「导出本局战报」，再回到这里点「上传本局战报」粘贴即可自动生成科/文/粮/锤曲线与全员战损统计。
                </p>
                <div className="bl-empty-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setUploadModalOpen(true)}
                  >
                    <UploadIcon />
                    <span>上传首场战报</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setIsDemoMode(true)}
                  >
                    <SparklesIcon />
                    <span>体验模拟群车战报</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="stats-match-list">
                {overview.matches.map((match) => {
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
                          <span className="bl-hero-kicker">
                            {match.groupName}
                          </span>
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
                              {match.modCount} 个 Mod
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
                                  <span>{won ? '胜' : match.winningTeam === null ? '平' : '负'}</span>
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
                          {detailLoading ? '读取中...' : '查看科文粮锤曲线与详情 →'}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* 视图 2：群友生涯排行榜 */}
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
                  placeholder="搜索玩家昵称、SteamID 或常用领袖..."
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

            {sortedPlayers.length === 0 ? (
              <div className="bl-empty-roster">
                <h3>暂无可统计的群友生涯记录</h3>
                <p>上传对局战报或开启模拟演示后，将自动按 SteamID 汇总胜率与战损榜。</p>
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
                                  style={{ width: `${Math.min(100, p.winRate)}%` }}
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

        {/* 视图 3：领袖胜率与热门榜 */}
        {subTab === 'leaders' && (
          <div className="stats-board-wrap">
            {overview.leaderLeaderboard.length === 0 ? (
              <div className="bl-empty-roster">
                <h3>暂无领袖胜率统计数据</h3>
                <p>随着群车战报积累，这里会自动呈现各领袖的真实出场率与胜率，辅助平衡迭代。</p>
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
                    {overview.leaderLeaderboard.map((l, idx) => (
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
          groups={isDemoMode ? DEMO_STATS_GROUPS : overview.groups}
          defaultGroupId={selectedGroupId}
          cloudReady={cloudReady && !isDemoMode}
          onGroupCreated={handleGroupCreatedFromModal}
          onUploaded={(_matchId, groupId) => {
            setIsDemoMode(false);
            setSelectedGroupId(groupId);
            void loadCloudData(groupId);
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
