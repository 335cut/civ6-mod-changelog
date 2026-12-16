import React, { useEffect, useMemo, useState } from 'react';
import {
  BLACKLIST_TAG_MAP,
  BLACKLIST_TAGS,
  DEMO_PREVIEW_BLACKLIST,
  DEMO_PREVIEW_ROOM_PLAYERS,
  DEMO_PREVIEW_STEAM_PROFILES,
} from '../data/blacklist';
import { useSteamInspect } from '../hooks/useSteamInspect';
import type {
  BlacklistEntry,
  BlacklistTagId,
  RoomCheckInputPlayer,
  RoomNetworkMode,
  SpoofRiskLevel,
} from '../types/blacklist';
import {
  buildShareRoomCheckUrl,
  evaluateRoomCheck,
  formatRoomReportForChat,
  getHighestSeverity,
  getSteamProfileUrl,
  parseBulkInputText,
} from '../utils/blacklist-utils';
import { copyTextToClipboard } from '../utils/export-formats';
import { isPlayingCiv6 } from '../utils/spoof-detector';
import {
  buildOpenIdInviteChatText,
  generateChallengeCode,
  type OpenIdChallengeInvite,
} from '../utils/steam-openid';
import { SteamOpenIdPanel } from './SteamOpenIdPanel';
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  EditIcon,
  ExternalLinkIcon,
  FlagIcon,
  LinkIcon,
  LockIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TrashIcon,
  UsersIcon,
} from './Icons';

interface BlacklistSectionProps {
  entries: readonly BlacklistEntry[];
  roomPlayers: readonly RoomCheckInputPlayer[];
  roomNetworkMode: RoomNetworkMode;
  roomCheckSource: 'url' | 'manual' | null;
  openIdInvite: OpenIdChallengeInvite | null;
  openIdProof: string | null;
  openIdError: string | null;
  isAdmin: boolean;
  hasLocalModifications: boolean;
  onRunManualCheck: (players: RoomCheckInputPlayer[]) => void;
  onClearRoomCheck: () => void;
  onClearOpenIdState: () => void;
  onBackToChangelog: () => void;
  onOpenReport: (prefill?: { networkId: string; nickname?: string }) => void;
  onOpenNewEntry: (prefill?: { networkId: string; nickname?: string }) => void;
  onOpenEditEntry: (entry: BlacklistEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  onOpenSyncModal: () => void;
  onNotify: (message: string) => void;
}

function getSpoofBadgeMeta(risk: SpoofRiskLevel): {
  label: string;
  className: string;
} | null {
  switch (risk) {
    case 'confirmed':
      return { label: '实锤套皮/异常', className: 'is-high' };
    case 'high':
      return { label: '疑似套皮/异常', className: 'is-medium' };
    case 'warn':
      return { label: '建议核对', className: 'is-low' };
    case 'verified':
      return { label: 'Steam 身份吻合', className: 'is-clean' };
    default:
      return null;
  }
}

/**
 * 联机黑名单与 LAN 防套皮五重侦察工作台（完整版）
 */
export const BlacklistSection: React.FC<BlacklistSectionProps> = ({
  entries,
  roomPlayers,
  roomNetworkMode,
  roomCheckSource,
  openIdInvite,
  openIdProof,
  openIdError,
  isAdmin,
  hasLocalModifications,
  onRunManualCheck,
  onClearRoomCheck,
  onClearOpenIdState,
  onBackToChangelog,
  onOpenReport,
  onOpenNewEntry,
  onOpenEditEntry,
  onDeleteEntry,
  onOpenSyncModal,
  onNotify,
}) => {
  const [bulkInput, setBulkInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [isDemoPreview, setIsDemoPreview] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<BlacklistTagId | 'all'>('all');
  // 手机端默认启用无横向滚动的卡片视图，桌面端默认紧凑表格视图
  const [rosterViewMode, setRosterViewMode] = useState<'table' | 'grid'>(() =>
    typeof window !== 'undefined' && window.innerWidth <= 768 ? 'grid' : 'table'
  );
  const [rosterPageSize, setRosterPageSize] = useState<10 | 20>(10);
  const [rosterPage, setRosterPage] = useState<number>(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // 当有真实 URL/手动查房数据时，自动退出模拟预览模式
  const effectiveDemoMode = isDemoPreview && roomPlayers.length === 0;
  const activeCheckPlayers = effectiveDemoMode
    ? DEMO_PREVIEW_ROOM_PLAYERS
    : roomPlayers;
  const activeCheckBlacklist = effectiveDemoMode
    ? DEMO_PREVIEW_BLACKLIST
    : entries;
  const effectiveNetworkMode: RoomNetworkMode = effectiveDemoMode
    ? 'lan'
    : roomNetworkMode;

  // 真实查房时自动向 Cloudflare Worker 发起 Steam 实时真身侦察
  const {
    profilesById: liveSteamProfiles,
    loading: inspectLoading,
    error: inspectError,
    engineMode: inspectEngineMode,
    steamIdCount,
    refreshInspect,
  } = useSteamInspect(roomPlayers, !effectiveDemoMode && roomPlayers.length > 0);

  const activeSteamProfiles = effectiveDemoMode
    ? DEMO_PREVIEW_STEAM_PROFILES
    : liveSteamProfiles;

  const { results: checkResults, summary: checkSummary } = useMemo(
    () =>
      evaluateRoomCheck(
        activeCheckPlayers,
        activeCheckBlacklist,
        activeSteamProfiles,
        effectiveNetworkMode,
        effectiveDemoMode
      ),
    [
      activeCheckBlacklist,
      activeCheckPlayers,
      activeSteamProfiles,
      effectiveDemoMode,
      effectiveNetworkMode,
    ]
  );

  // 名录统计
  const rosterStats = useMemo(() => {
    let high = 0;
    let medium = 0;
    let low = 0;
    for (const item of entries) {
      const sev = getHighestSeverity(item.tags);
      if (sev === 'high') {
        high += 1;
      } else if (sev === 'medium') {
        medium += 1;
      } else {
        low += 1;
      }
    }
    return { total: entries.length, high, medium, low };
  }, [entries]);

  // 各标签条目数
  const tagCounts = useMemo(() => {
    const counts: Record<BlacklistTagId, number> = {
      cheating: 0,
      exploit: 0,
      leaver: 0,
      griefing: 0,
      toxic: 0,
      disconnect: 0,
    };
    for (const entry of entries) {
      for (const tagId of entry.tags) {
        if (tagId in counts) {
          counts[tagId] += 1;
        }
      }
    }
    return counts;
  }, [entries]);

  // 过滤后的正式黑名单列表
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (selectedTag !== 'all' && !entry.tags.includes(selectedTag)) {
        return false;
      }
      if (!q) {
        return true;
      }
      const inId = entry.networkId.toLowerCase().includes(q);
      const inAlias = entry.aliases.some((alias) =>
        alias.toLowerCase().includes(q)
      );
      const inReason = entry.reason.toLowerCase().includes(q);
      const inNote = (entry.evidenceNote ?? '').toLowerCase().includes(q);
      const inTag = entry.tags.some((t) =>
        (BLACKLIST_TAG_MAP[t]?.label ?? '').toLowerCase().includes(q)
      );
      return inId || inAlias || inReason || inNote || inTag;
    });
  }, [entries, searchQuery, selectedTag]);

  // 搜索或切换标签 / 每页条数时自动回到第 1 页
  useEffect(() => {
    setRosterPage(1);
  }, [searchQuery, selectedTag, rosterPageSize]);

  const totalRosterPages = Math.max(
    1,
    Math.ceil(filteredEntries.length / rosterPageSize)
  );
  const safeRosterPage = Math.min(rosterPage, totalRosterPages);
  const pagedRosterEntries = useMemo(() => {
    const start = (safeRosterPage - 1) * rosterPageSize;
    return filteredEntries.slice(start, start + rosterPageSize);
  }, [filteredEntries, rosterPageSize, safeRosterPage]);
  const rosterStartIndex =
    filteredEntries.length === 0 ? 0 : (safeRosterPage - 1) * rosterPageSize + 1;
  const rosterEndIndex = Math.min(
    filteredEntries.length,
    safeRosterPage * rosterPageSize
  );

  const handleSubmitBulkCheck = (event: React.FormEvent) => {
    event.preventDefault();
    setInputError(null);
    const trimmed = bulkInput.trim();
    if (!trimmed) {
      setInputError('请先粘贴 17 位 SteamID64、Steam 主页链接或批量玩家 ID。');
      return;
    }
    const parsed = parseBulkInputText(trimmed);
    if (parsed.length === 0) {
      setInputError(
        '未识别到有效的 17 位 SteamID64 或 32 位 Epic ID，请检查粘贴内容。'
      );
      return;
    }
    setIsDemoPreview(false);
    onRunManualCheck(parsed);
    onNotify(`已启动 ${parsed.length} 名玩家的黑名单与防套皮侦察`);
  };

  const handleCopyText = async (text: string, key: string, message: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(key);
      onNotify(message);
      window.setTimeout(() => setCopiedId(null), 1600);
    } else {
      onNotify('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const handleDeleteWithConfirm = (entry: BlacklistEntry) => {
    const label = entry.aliases[0]
      ? `${entry.aliases[0]} (${entry.networkId})`
      : entry.networkId;
    if (window.confirm(`确定要从黑名单中移除「${label}」吗？`)) {
      onDeleteEntry(entry.id);
      onNotify(`已移除黑名单记录「${label}」`);
    }
  };

  const hasConfirmedSpoof = checkResults.some(
    (item) => item.spoofRisk === 'confirmed'
  );
  const reportToneClass =
    checkSummary.highRisk > 0 || hasConfirmedSpoof
      ? 'is-high'
      : checkSummary.flagged > 0 || checkSummary.spoofAlertCount > 0
        ? 'is-medium'
        : checkSummary.lowRisk > 0
          ? 'is-low'
          : 'is-clean';

  const reportHeadline =
    checkSummary.highRisk > 0 || hasConfirmedSpoof
      ? `整房高危预警：黑名单命中 ${checkSummary.flagged} 人 · 套皮/身份异常 ${checkSummary.spoofAlertCount} 人`
      : checkSummary.flagged > 0 || checkSummary.spoofAlertCount > 0
        ? `整房异常提醒：黑名单命中 ${checkSummary.flagged} 人 · 身份待核实 ${checkSummary.spoofAlertCount} 人`
        : `整房体检通过：${checkSummary.total} 名玩家无黑名单记录且未见明显套皮异常`;

  return (
    <section
      className="blacklist-workspace"
      aria-label="联机黑名单与 LAN 防套皮侦察"
    >
      {/* 顶部工作台概览条 */}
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
                Mod 一键查房 · LAN 五重防套皮侦察
              </span>
            </div>
            <h1 className="bl-hero-title">联机黑名单与防套皮STEAMID</h1>
            <p className="bl-hero-desc">
              支持通过 <strong>New Team PVP Balanced CN</strong>{' '}
              准备房间或局内按钮一键核验全房玩家，自动比对官方黑名单并针对<strong>局域网（LAN）套皮风险</strong>侦察同房撞号、无正版 ID、模拟器默认号以及 Steam 实时真身昵称/正在游玩的游戏状态。
            </p>
          </div>

          <div className="bl-hero-actions">
            <button
              type="button"
              className="btn"
              onClick={() => onOpenReport()}
            >
              <FlagIcon />
              <span>提报黑名单</span>
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  className="btn"
                  onClick={onOpenSyncModal}
                >
                  <DownloadIcon />
                  <span>
                    导出 / 同步源码
                    {hasLocalModifications ? ' *' : ''}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onOpenNewEntry()}
                >
                  <PlusIcon />
                  <span>新增黑名单</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="bl-stats-row">
          <div className="bl-stat-chip">
            <span className="bl-stat-value">{rosterStats.total}</span>
            <span className="bl-stat-label">官方已收录账号</span>
          </div>
          <div className="bl-stat-chip is-high">
            <span className="bl-stat-value">{rosterStats.high}</span>
            <span className="bl-stat-label">严重违规（开挂 / 卡Bug）</span>
          </div>
          <div className="bl-stat-chip is-medium">
            <span className="bl-stat-value">{rosterStats.medium}</span>
            <span className="bl-stat-label">对局不良（跳车 / 挂机 / 辱骂）</span>
          </div>
          <div className="bl-stat-chip is-low">
            <span className="bl-stat-value">{rosterStats.low}</span>
            <span className="bl-stat-label">观察提醒（频繁掉线）</span>
          </div>
        </div>
      </div>

      {/* 当 URL 带入 OpenID 自证邀请或防伪回执时，置顶优先展示 */}
      {(openIdInvite || openIdProof || openIdError) && (
        <SteamOpenIdPanel
          pendingInvite={openIdInvite}
          initialProof={openIdProof}
          callbackError={openIdError}
          onClearOpenIdState={onClearOpenIdState}
          onNotify={onNotify}
        />
      )}

      {/* 整房体检 + 防套皮侦察报告（URL 自动带入 / 手动核验 / 示例预览时置顶显示） */}
      {checkResults.length > 0 && (
        <div className={`bl-report-card ${reportToneClass}`}>
          {effectiveDemoMode && (
            <div className="bl-demo-banner">
              <span>
                <SparklesIcon size={13} /> 当前为「局域网防套皮示例预览」模拟 5
                人房，直观展示套皮大佬、同房撞号、无 ID 匿名者与正常群友的侦察效果（不写入正式黑名单）。
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setIsDemoPreview(false)}
              >
                退出演示
              </button>
            </div>
          )}

          {/* 局域网专属防套皮与防嫁祸警示条 */}
          {effectiveNetworkMode === 'lan' && (
            <div className="bl-lan-warning-banner">
              <AlertCircleIcon size={16} />
              <div>
                <strong>局域网（LAN）防套皮侦察已启用：</strong>
                局域网模式不经 Steam 官方服务器验票，模拟器可伪造任意 17 位 ID。请重点核对下方每人的
                <strong>「同房撞号 / Steam 实时昵称 / 当前游玩游戏 / 头像」</strong>
                ，切勿仅凭局域网 ID 误伤正版群友。
              </div>
            </div>
          )}

          <div className="bl-report-header">
            <div className="bl-report-status">
              <span className={`bl-report-icon ${reportToneClass}`}>
                {checkSummary.flagged > 0 || checkSummary.spoofAlertCount > 0 ? (
                  <ShieldAlertIcon size={20} />
                ) : (
                  <ShieldCheckIcon size={20} />
                )}
              </span>
              <div>
                <div className="bl-report-title-line">
                  <h2 className="bl-report-title">{reportHeadline}</h2>
                  {effectiveNetworkMode !== 'unknown' && (
                    <span
                      className={`bl-net-mode-badge is-${effectiveNetworkMode}`}
                    >
                      {effectiveNetworkMode === 'lan'
                        ? '局域网 LAN'
                        : effectiveNetworkMode === 'inet'
                          ? '互联网联机'
                          : '本地 / 单机'}
                    </span>
                  )}
                </div>
                <p className="bl-report-sub">
                  {effectiveDemoMode
                    ? '数据来源：内置 LAN 五重侦察模拟房'
                    : roomCheckSource === 'url'
                      ? '数据来源：游戏内 Mod 一键解析跳转'
                      : '数据来源：手动粘贴查房核验'}
                  {' · '}共 <strong>{checkSummary.total}</strong> 槽位（黑名单{' '}
                  <strong>{checkSummary.flagged}</strong> · 套皮/异常{' '}
                  <strong>{checkSummary.spoofAlertCount}</strong> · 身份吻合{' '}
                  <strong>{checkSummary.verifiedCount}</strong>）
                  {!effectiveDemoMode && inspectLoading && (
                    <span className="bl-inspect-status-pill is-loading">
                      {' '}
                      · 正在向 Steam 实时侦察真身...
                    </span>
                  )}
                  {!effectiveDemoMode &&
                    !inspectLoading &&
                    inspectEngineMode && (
                      <span className="bl-inspect-status-pill is-ready">
                        {' '}
                        ·{' '}
                        {inspectEngineMode === 'web-api'
                          ? 'Steam 官方 API 已核验'
                          : 'Steam 实时档案已核验'}
                      </span>
                    )}
                </p>
              </div>
            </div>

            <div className="bl-report-actions">
              {!effectiveDemoMode && steamIdCount > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={inspectLoading}
                  onClick={refreshInspect}
                  title="重新从 Steam 官方实时拉取全房头像、昵称与正在游玩的游戏"
                >
                  <RefreshIcon
                    className={inspectLoading ? 'icon-spin' : undefined}
                  />
                  <span>{inspectLoading ? '侦察中...' : '重新侦察 Steam'}</span>
                </button>
              )}

              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void handleCopyText(
                    formatRoomReportForChat(
                      checkResults,
                      checkSummary,
                      effectiveNetworkMode
                    ),
                    'report-chat',
                    '已复制查房与防套皮播报文本，可直接粘贴至房间聊天或群聊'
                  )
                }
              >
                {copiedId === 'report-chat' ? <CheckIcon /> : <CopyIcon />}
                <span>
                  {copiedId === 'report-chat' ? '已复制播报' : '复制查房播报'}
                </span>
              </button>

              {!effectiveDemoMode && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    void handleCopyText(
                      buildShareRoomCheckUrl(
                        activeCheckPlayers,
                        effectiveNetworkMode
                      ),
                      'report-link',
                      '已复制本房查房直达链接'
                    )
                  }
                >
                  {copiedId === 'report-link' ? <CheckIcon /> : <LinkIcon />}
                  <span>
                    {copiedId === 'report-link' ? '已复制链接' : '分享查房链接'}
                  </span>
                </button>
              )}

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setIsDemoPreview(false);
                  onClearRoomCheck();
                }}
              >
                <CloseIcon size={14} />
                <span>清空结果</span>
              </button>
            </div>
          </div>

          {/* Steam 实时侦察代理未就绪或波动提示（绝不误判为套皮） */}
          {!effectiveDemoMode && inspectError && (
            <div className="bl-inspect-notice">
              <AlertCircleIcon size={14} />
              <span>{inspectError}</span>
            </div>
          )}

          <ul className="bl-result-list">
            {checkResults.map((item) => {
              const entry = item.matchedEntry;
              const live = item.steamProfile;
              const profileUrl =
                item.idStatus === 'valid'
                  ? getSteamProfileUrl(item.networkId, item.platform)
                  : null;

              const spoofBadge = getSpoofBadgeMeta(item.spoofRisk);
              const cardSeverityClass =
                item.highestSeverity === 'high' ||
                item.spoofRisk === 'confirmed'
                  ? 'is-high'
                  : item.highestSeverity === 'medium' ||
                      item.spoofRisk === 'high'
                    ? 'is-medium'
                    : item.highestSeverity === 'low' ||
                        item.spoofRisk === 'warn'
                      ? 'is-low'
                      : 'is-clean';

              const liveCiv6 = live ? isPlayingCiv6(live) : false;

              return (
                <li
                  key={item.entryKey}
                  className={`bl-result-item ${cardSeverityClass}`}
                >
                  {/* 左侧 Steam 实时头像或槽位标 */}
                  <div className="bl-avatar-col">
                    {live?.avatarUrl ? (
                      <img
                        src={live.avatarUrl}
                        alt={live.personaName || item.networkId}
                        className="bl-steam-avatar"
                        loading="lazy"
                      />
                    ) : (
                      <div
                        className={`bl-avatar-placeholder ${cardSeverityClass}`}
                        title={
                          item.slotNumber
                            ? `房间槽位 #${item.slotNumber}`
                            : '玩家槽位'
                        }
                      >
                        {item.slotNumber ? `#${item.slotNumber}` : 'ID'}
                      </div>
                    )}
                  </div>

                  <div className="bl-result-main">
                    <div className="bl-result-identity">
                      {item.slotNumber !== undefined && (
                        <span className="bl-slot-chip">#{item.slotNumber}</span>
                      )}

                      <span
                        className={`bl-status-pill ${
                          item.highestSeverity
                            ? `is-${item.highestSeverity}`
                            : 'is-clean'
                        }`}
                      >
                        {item.highestSeverity === 'high'
                          ? '黑名单·高危'
                          : item.highestSeverity === 'medium'
                            ? '黑名单·不良'
                            : item.highestSeverity === 'low'
                              ? '黑名单·观察'
                              : '无黑历史'}
                      </span>

                      {spoofBadge && (
                        <span
                          className={`bl-status-pill ${spoofBadge.className}`}
                        >
                          {spoofBadge.label}
                        </span>
                      )}

                      <span className="bl-player-name">
                        {item.lobbyName ||
                          live?.personaName ||
                          entry?.aliases[0] ||
                          '未附房间昵称'}
                      </span>

                      {item.idStatus === 'valid' ? (
                        <>
                          <span className="bl-platform-tag">
                            {item.platform.toUpperCase()}
                          </span>
                          <code className="bl-id-code">{item.networkId}</code>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm bl-mini-btn"
                            title="复制该玩家 ID"
                            onClick={() =>
                              void handleCopyText(
                                item.networkId,
                                `id-${item.entryKey}`,
                                `已复制账号 ID：${item.networkId}`
                              )
                            }
                          >
                            {copiedId === `id-${item.entryKey}` ? (
                              <CheckIcon size={13} />
                            ) : (
                              <CopyIcon size={13} />
                            )}
                          </button>
                        </>
                      ) : item.idStatus === 'missing' ? (
                        <span className="bl-id-missing-pill">
                          无正版网络 ID
                        </span>
                      ) : (
                        <span className="bl-id-missing-pill">
                          畸形 ID：{item.rawId ?? '未知'}
                        </span>
                      )}

                      {profileUrl && (
                        <a
                          href={profileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bl-steam-link"
                        >
                          <span>Steam 主页</span>
                          <ExternalLinkIcon size={12} />
                        </a>
                      )}
                    </div>

                    {/* Steam 官方实时真身对照条 */}
                    {live && live.exists === true && (
                      <div className="bl-steam-live-bar">
                        <span className="bl-live-field">
                          Steam 实时名：<strong>{live.personaName || '未知'}</strong>
                        </span>
                        <span
                          className={`bl-live-state ${
                            live.onlineState === 'in-game'
                              ? liveCiv6
                                ? 'is-civ6'
                                : 'is-other-game'
                              : live.onlineState === 'online'
                                ? 'is-online'
                                : 'is-offline'
                          }`}
                        >
                          <span className="bl-live-dot" />
                          {live.onlineState === 'in-game'
                            ? `正在游玩：${live.inGameName || live.stateMessage || '游戏中'}`
                            : live.onlineState === 'online'
                              ? 'Steam 在线'
                              : 'Steam 离线 / 隐身'}
                        </span>
                        {live.memberSince && (
                          <span className="bl-live-meta">
                            注册：{live.memberSince}
                          </span>
                        )}
                      </div>
                    )}

                    {/* 五重防套皮侦察依据胶囊 */}
                    {item.spoofFindings.length > 0 && (
                      <div className="bl-findings-list">
                        {item.spoofFindings.map((finding) => (
                          <div
                            key={`${item.entryKey}-${finding.code}`}
                            className={`bl-finding-row is-${finding.level}`}
                          >
                            <span className="bl-finding-badge">
                              {finding.label}
                            </span>
                            <span className="bl-finding-detail">
                              {finding.detail}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 黑名单记录详情 */}
                    {entry ? (
                      <div className="bl-result-detail">
                        <div className="bl-tag-list">
                          {entry.tags.map((tagId) => {
                            const meta = BLACKLIST_TAG_MAP[tagId];
                            if (!meta) {
                              return null;
                            }
                            return (
                              <span
                                key={tagId}
                                className={`bl-tag-badge is-${meta.severity}`}
                              >
                                {meta.label}
                              </span>
                            );
                          })}
                          <span className="bl-meta-chip">
                            核实 {entry.incidentsCount} 次
                          </span>
                          <span className="bl-meta-chip">
                            更新于 {entry.updatedAt}
                          </span>
                        </div>
                        <p className="bl-reason-text">{entry.reason}</p>
                        {(entry.aliases.length > 0 || entry.evidenceNote) && (
                          <div className="bl-extra-meta">
                            {entry.aliases.length > 0 && (
                              <span>曾用名：{entry.aliases.join(' / ')}</span>
                            )}
                            {entry.evidenceNote && (
                              <span>备注：{entry.evidenceNote}</span>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      item.spoofFindings.length === 0 && (
                        <p className="bl-clean-text">
                          暂未在官方黑名单库中检索到该账号的不良记录。
                        </p>
                      )
                    )}
                  </div>

                  {!effectiveDemoMode && item.idStatus === 'valid' && (
                    <div className="bl-result-side-actions">
                      {item.platform === 'steam' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="生成一次性点名挑战链接发给对方，通过 Valve 官方 OpenID 1 秒自证本人（支持隐身与本地改名）"
                          onClick={() => {
                            const invite: OpenIdChallengeInvite = {
                              expectedSteamId: item.networkId,
                              challenge: generateChallengeCode(),
                              lobbyName: item.lobbyName,
                            };
                            void handleCopyText(
                              buildOpenIdInviteChatText(invite),
                              `openid-${item.entryKey}`,
                              `已复制 ${item.lobbyName || item.networkId} 的 OpenID 自证邀请（挑战码 ${invite.challenge}），发给对方点开登录即可验真`
                            );
                          }}
                        >
                          {copiedId === `openid-${item.entryKey}` ? (
                            <CheckIcon size={13} />
                          ) : (
                            <LockIcon size={13} />
                          )}
                          <span>
                            {copiedId === `openid-${item.entryKey}`
                              ? '已复制邀请'
                              : '发起 OpenID 自证'}
                          </span>
                        </button>
                      )}
                      {isAdmin ? (
                        entry ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onOpenEditEntry(entry)}
                          >
                            <EditIcon />
                            <span>编辑</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              onOpenNewEntry({
                                networkId: item.networkId,
                                nickname:
                                  live?.personaName || item.lobbyName,
                              })
                            }
                          >
                            <PlusIcon size={13} />
                            <span>拉黑此人</span>
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            onOpenReport({
                              networkId: item.networkId,
                              nickname:
                                item.lobbyName ||
                                live?.personaName ||
                                entry?.aliases[0],
                            })
                          }
                        >
                          <FlagIcon size={13} />
                          <span>{entry ? '补充举报' : '举报此人'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* 常态下的 Steam 官方 OpenID 自证与回执核验工作区 */}
      {!(openIdInvite || openIdProof || openIdError) && (
        <SteamOpenIdPanel
          pendingInvite={null}
          initialProof={null}
          callbackError={null}
          onClearOpenIdState={onClearOpenIdState}
          onNotify={onNotify}
        />
      )}

      {/* 手动单个 / 批量快速查房卡片 */}
      <div className="bl-panel-card">
        <div className="bl-panel-head">
          <div>
            <h2 className="bl-panel-title">
              <UsersIcon size={16} />
              <span>手动查房 / 批量 SteamID 核验与防套皮侦察</span>
            </h2>
            <p className="bl-panel-sub">
              支持直接粘贴单个或批量 17 位 SteamID64、Steam 个人主页链接、32 位 Epic ID 或{' '}
              <code>ID|房间昵称</code> 列表，系统将自动核验黑名单并反查 Steam 实时真身。
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              onClearRoomCheck();
              setIsDemoPreview(true);
            }}
          >
            <SparklesIcon />
            <span>体验 LAN 防套皮演示</span>
          </button>
        </div>

        <form onSubmit={handleSubmitBulkCheck} className="bl-check-form">
          <textarea
            className="form-textarea form-input-mono"
            rows={3}
            placeholder={
              '粘贴示例：\n76561198000000001|房间显示昵称\nhttps://steamcommunity.com/profiles/76561198000000002'
            }
            value={bulkInput}
            onChange={(e) => {
              setInputError(null);
              setBulkInput(e.target.value);
            }}
          />

          {inputError && (
            <div className="bl-inline-error">
              <AlertCircleIcon size={14} />
              <span>{inputError}</span>
            </div>
          )}

          <div className="bl-check-form-footer">
            <span className="bl-mod-tip">
              游戏内联动：在<strong>联机准备房间右侧海报</strong>或
              <strong>局内左上角 TP 按钮弹窗</strong>点击「一键查房」，即可自动携带联机模式（LAN/互联网）与全房槽位直达本页侦察。
            </span>
            <div className="bl-check-form-btns">
              {bulkInput && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setBulkInput('');
                    setInputError(null);
                  }}
                >
                  清空输入
                </button>
              )}
              <button type="submit" className="btn btn-primary btn-sm">
                <SearchIcon size={14} />
                <span>立即核验侦察</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* 官方已收录黑名单名录 */}
      <div className="bl-panel-card">
        <div className="bl-panel-head">
          <div>
            <h2 className="bl-panel-title">
              <ShieldAlertIcon size={16} />
              <span>官方已收录黑名单名录</span>
              <span className="cmp-count-badge">{filteredEntries.length}</span>
            </h2>
            <p className="bl-panel-sub">
              以永久 SteamID64 / Epic ID 为核验依据，并严格经过人工证据核实，谨防局域网套皮误伤。
            </p>
          </div>

          {filteredEntries.length > 0 && (
            <div className="bl-roster-head-tools">
              <div className="stats-subtabs" role="group" aria-label="切换名录展示方式">
                <button
                  type="button"
                  className={`cmp-mode-btn${rosterViewMode === 'table' ? ' is-active' : ''}`}
                  onClick={() => setRosterViewMode('table')}
                >
                  紧凑表格
                </button>
                <button
                  type="button"
                  className={`cmp-mode-btn${rosterViewMode === 'grid' ? ' is-active' : ''}`}
                  onClick={() => setRosterViewMode('grid')}
                >
                  双列卡片
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="bl-roster-controls">
          <div className="search-input-wrap">
            <span className="search-icon">
              <SearchIcon />
            </span>
            <input
              type="text"
              className="search-input"
              placeholder="搜索 SteamID64、Epic ID、曾用昵称或违规说明..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => setSearchQuery('')}
                aria-label="清空搜索"
              >
                <CloseIcon size={14} />
              </button>
            )}
          </div>

          <div className="pill-group" role="group" aria-label="按违规标签筛选">
            <span className="pill-group-label">标签</span>
            <button
              type="button"
              className={`filter-pill${selectedTag === 'all' ? ' is-active' : ''}`}
              onClick={() => setSelectedTag('all')}
            >
              全部 ({entries.length})
            </button>
            {BLACKLIST_TAGS.map((tag) => (
              <button
                key={tag.id}
                type="button"
                className={`filter-pill${selectedTag === tag.id ? ' is-active' : ''}`}
                onClick={() => setSelectedTag(tag.id)}
                title={tag.description}
              >
                {tag.shortLabel} ({tagCounts[tag.id]})
              </button>
            ))}
          </div>
        </div>

        {entries.length === 0 ? (
          <div className="bl-empty-roster">
            <ShieldCheckIcon size={28} />
            <h3>当前官方黑名单暂未收录违规账号</h3>
            <p>
              为防止局域网套皮嫁祸与误伤，所有黑名单记录均需核实证据后由管理员收录。遇到开挂、恶意跳车或挂机送城玩家，欢迎点击下方按钮提报审核。
            </p>
            <div className="bl-empty-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onOpenReport()}
              >
                <FlagIcon />
                <span>提报黑名单</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClearRoomCheck();
                  setIsDemoPreview(true);
                }}
              >
                <SparklesIcon />
                <span>体验 LAN 防套皮演示</span>
              </button>
              {isAdmin && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onOpenNewEntry()}
                >
                  <PlusIcon />
                  <span>管理员新增首条记录</span>
                </button>
              )}
            </div>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="bl-empty-roster">
            <h3>未找到匹配的黑名单记录</h3>
            <p>尝试更换搜索关键词或重置标签筛选。</p>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setSearchQuery('');
                setSelectedTag('all');
              }}
            >
              重置筛选
            </button>
          </div>
        ) : (
          <>
            {rosterViewMode === 'table' ? (
              <div className="stats-table-wrap bl-roster-table-wrap">
                <table className="stats-table bl-roster-table">
                  <thead>
                    <tr>
                      <th>账号 ID & 曾用名</th>
                      <th>违规标签</th>
                      <th>违规说明与备注</th>
                      <th>核实 / 更新</th>
                      {isAdmin && <th className="col-actions">操作</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {pagedRosterEntries.map((entry) => {
                      const severity = getHighestSeverity(entry.tags);
                      const profileUrl = getSteamProfileUrl(
                        entry.networkId,
                        entry.platform
                      );
                      return (
                        <tr
                          key={entry.id}
                          className={`bl-roster-row is-${severity}`}
                        >
                          <td className="bl-td-identity">
                            <div className="bl-td-id-line">
                              <span className="bl-platform-tag">
                                {entry.platform.toUpperCase()}
                              </span>
                              <code className="bl-id-code">
                                {entry.networkId}
                              </code>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm bl-mini-btn"
                                title="复制账号 ID"
                                onClick={() =>
                                  void handleCopyText(
                                    entry.networkId,
                                    `roster-${entry.id}`,
                                    `已复制账号 ID：${entry.networkId}`
                                  )
                                }
                              >
                                {copiedId === `roster-${entry.id}` ? (
                                  <CheckIcon size={12} />
                                ) : (
                                  <CopyIcon size={12} />
                                )}
                              </button>
                              {profileUrl && (
                                <a
                                  href={profileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="stats-mini-link"
                                  title="打开 Steam 主页"
                                >
                                  <ExternalLinkIcon size={12} />
                                </a>
                              )}
                            </div>
                            {entry.aliases.length > 0 && (
                              <div className="bl-td-alias">
                                曾用名：{entry.aliases.join(' / ')}
                              </div>
                            )}
                          </td>

                          <td className="bl-td-tags">
                            <div className="bl-tag-list">
                              {entry.tags.map((tagId) => {
                                const meta = BLACKLIST_TAG_MAP[tagId];
                                if (!meta) return null;
                                return (
                                  <span
                                    key={tagId}
                                    className={`bl-tag-badge is-${meta.severity}`}
                                  >
                                    {meta.label}
                                  </span>
                                );
                              })}
                            </div>
                          </td>

                          <td className="bl-td-reason">
                            <div className="bl-td-reason-main">
                              {entry.reason}
                            </div>
                            {entry.evidenceNote && (
                              <div className="bl-td-note">
                                备注：{entry.evidenceNote}
                              </div>
                            )}
                          </td>

                          <td className="bl-td-meta stats-mono-cell">
                            <div>核实 {entry.incidentsCount} 次</div>
                            <div className="bl-td-date">{entry.updatedAt}</div>
                          </td>

                          {isAdmin && (
                            <td className="col-actions">
                              <div className="bl-result-side-actions">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => onOpenEditEntry(entry)}
                                  title="编辑此记录"
                                >
                                  <EditIcon />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm btn-danger-ghost"
                                  onClick={() => handleDeleteWithConfirm(entry)}
                                  title="删除此记录"
                                >
                                  <TrashIcon />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <ul className="bl-roster-list bl-roster-grid">
                {pagedRosterEntries.map((entry) => {
                  const severity = getHighestSeverity(entry.tags);
                  const profileUrl = getSteamProfileUrl(
                    entry.networkId,
                    entry.platform
                  );

                  return (
                    <li
                      key={entry.id}
                      className={`bl-roster-item is-${severity}`}
                    >
                      <div className="bl-roster-main">
                        <div className="bl-result-identity">
                          <span className="bl-platform-tag">
                            {entry.platform.toUpperCase()}
                          </span>
                          <code className="bl-id-code">{entry.networkId}</code>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm bl-mini-btn"
                            title="复制账号 ID"
                            onClick={() =>
                              void handleCopyText(
                                entry.networkId,
                                `roster-${entry.id}`,
                                `已复制账号 ID：${entry.networkId}`
                              )
                            }
                          >
                            {copiedId === `roster-${entry.id}` ? (
                              <CheckIcon size={13} />
                            ) : (
                              <CopyIcon size={13} />
                            )}
                          </button>
                          {profileUrl && (
                            <a
                              href={profileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="bl-steam-link"
                            >
                              <span>主页</span>
                              <ExternalLinkIcon size={12} />
                            </a>
                          )}
                        </div>

                        <div className="bl-tag-list">
                          {entry.tags.map((tagId) => {
                            const meta = BLACKLIST_TAG_MAP[tagId];
                            if (!meta) {
                              return null;
                            }
                            return (
                              <span
                                key={tagId}
                                className={`bl-tag-badge is-${meta.severity}`}
                              >
                                {meta.label}
                              </span>
                            );
                          })}
                          <span className="bl-meta-chip">
                            {entry.incidentsCount} 次 · {entry.updatedAt}
                          </span>
                        </div>

                        <p className="bl-reason-text">{entry.reason}</p>
                        {(entry.aliases.length > 0 || entry.evidenceNote) && (
                          <div className="bl-extra-meta">
                            {entry.aliases.length > 0 && (
                              <span>曾用名：{entry.aliases.join(' / ')}</span>
                            )}
                            {entry.evidenceNote && (
                              <span>备注：{entry.evidenceNote}</span>
                            )}
                          </div>
                        )}
                      </div>

                      {isAdmin && (
                        <div className="bl-result-side-actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => onOpenEditEntry(entry)}
                            title="编辑此记录"
                          >
                            <EditIcon />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm btn-danger-ghost"
                            onClick={() => handleDeleteWithConfirm(entry)}
                            title="删除此记录"
                          >
                            <TrashIcon />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {/* 底部分页条：默认每页 10 条，彻底告别长列表无限下拉 */}
            <div className="bl-pagination-bar">
              <div className="bl-pagination-info">
                <span>
                  显示第 <strong>{rosterStartIndex}–{rosterEndIndex}</strong> 条，共{' '}
                  <strong>{filteredEntries.length}</strong> 条
                </span>
                <span className="bl-page-size-group">
                  每页
                  {([10, 20] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className={`bl-page-size-btn${rosterPageSize === sz ? ' is-active' : ''}`}
                      onClick={() => setRosterPageSize(sz)}
                    >
                      {sz}
                    </button>
                  ))}
                  条
                </span>
              </div>

              {totalRosterPages > 1 && (
                <div className="bl-pagination-controls" role="navigation" aria-label="黑名单分页">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={safeRosterPage <= 1}
                    onClick={() => setRosterPage((p) => Math.max(1, p - 1))}
                  >
                    ‹ 上一页
                  </button>
                  <div className="bl-page-nums">
                    {Array.from(
                      { length: totalRosterPages },
                      (_, idx) => idx + 1
                    ).map((pageNum) => (
                      <button
                        key={pageNum}
                        type="button"
                        className={`bl-page-num-btn${safeRosterPage === pageNum ? ' is-active' : ''}`}
                        onClick={() => setRosterPage(pageNum)}
                      >
                        {pageNum}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={safeRosterPage >= totalRosterPages}
                    onClick={() =>
                      setRosterPage((p) => Math.min(totalRosterPages, p + 1))
                    }
                  >
                    下一页 ›
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
};

export default BlacklistSection;
