import React, { useMemo, useState } from 'react';
import {
  BLACKLIST_TAG_MAP,
  BLACKLIST_TAGS,
  DEMO_PREVIEW_BLACKLIST,
  DEMO_PREVIEW_ROOM_PLAYERS,
} from '../data/blacklist';
import type {
  BlacklistEntry,
  BlacklistTagId,
  RoomCheckInputPlayer,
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
  PlusIcon,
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
  roomCheckSource: 'url' | 'manual' | null;
  isAdmin: boolean;
  hasLocalModifications: boolean;
  onRunManualCheck: (players: RoomCheckInputPlayer[]) => void;
  onClearRoomCheck: () => void;
  onBackToChangelog: () => void;
  onOpenReport: (prefill?: { networkId: string; nickname?: string }) => void;
  onOpenNewEntry: (prefill?: { networkId: string; nickname?: string }) => void;
  onOpenEditEntry: (entry: BlacklistEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  onOpenSyncModal: () => void;
  onNotify: (message: string) => void;
}

/**
 * 联机黑名单与整房查房分析工作台（方案 A）
 */
export const BlacklistSection: React.FC<BlacklistSectionProps> = ({
  entries,
  roomPlayers,
  roomCheckSource,
  isAdmin,
  hasLocalModifications,
  onRunManualCheck,
  onClearRoomCheck,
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
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // 当有真实 URL/手动查房数据时，自动退出模拟预览模式
  const effectiveDemoMode = isDemoPreview && roomPlayers.length === 0;
  const activeCheckPlayers = effectiveDemoMode
    ? DEMO_PREVIEW_ROOM_PLAYERS
    : roomPlayers;
  const activeCheckBlacklist = effectiveDemoMode
    ? DEMO_PREVIEW_BLACKLIST
    : entries;

  const { results: checkResults, summary: checkSummary } = useMemo(
    () => evaluateRoomCheck(activeCheckPlayers, activeCheckBlacklist),
    [activeCheckBlacklist, activeCheckPlayers]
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
    onNotify(`已完成 ${parsed.length} 名玩家的黑名单核验`);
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

  const reportToneClass =
    checkSummary.highRisk > 0
      ? 'is-high'
      : checkSummary.mediumRisk > 0
        ? 'is-medium'
        : checkSummary.lowRisk > 0
          ? 'is-low'
          : 'is-clean';

  return (
    <section className="blacklist-workspace" aria-label="联机黑名单与查房分析">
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
                Mod 一键查房联动 · 官方核实黑名单
              </span>
            </div>
            <h1 className="bl-hero-title">联机黑名单与整房体检</h1>
            <p className="bl-hero-desc">
              支持通过 <strong>New Team PVP Balanced CN</strong>{' '}
              准备房间或局内按钮一键解析全房真人 SteamID / Epic ID
              并直达本页核验，识别开挂、跳车等不良记录。所有条目均由管理员人工核实后收录。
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

      {/* 整房体检报告（URL 自动带入 / 手动核验 / 示例预览时置顶显示） */}
      {checkResults.length > 0 && (
        <div className={`bl-report-card ${reportToneClass}`}>
          {effectiveDemoMode && (
            <div className="bl-demo-banner">
              <span>
                <SparklesIcon size={13} /> 当前为「示例查房预览」模拟数据，仅演示命中告警与清白放行效果，绝不写入正式黑名单库。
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

          <div className="bl-report-header">
            <div className="bl-report-status">
              <span className={`bl-report-icon ${reportToneClass}`}>
                {checkSummary.flagged > 0 ? (
                  <ShieldAlertIcon size={20} />
                ) : (
                  <ShieldCheckIcon size={20} />
                )}
              </span>
              <div>
                <h2 className="bl-report-title">
                  {checkSummary.highRisk > 0
                    ? `整房体检高危预警：命中 ${checkSummary.flagged} 名黑名单玩家`
                    : checkSummary.flagged > 0
                      ? `整房体检提醒：命中 ${checkSummary.flagged} 名不良记录玩家`
                      : `整房体检通过：${checkSummary.total} 名玩家均无不良记录`}
                </h2>
                <p className="bl-report-sub">
                  {effectiveDemoMode
                    ? '数据来源：内置模拟演示房间'
                    : roomCheckSource === 'url'
                      ? '数据来源：游戏内 Mod 一键解析跳转'
                      : '数据来源：手动粘贴查房核验'}
                  {' · '}共核验 <strong>{checkSummary.total}</strong> 人（命中{' '}
                  <strong>{checkSummary.flagged}</strong> 人，清白{' '}
                  <strong>{checkSummary.clean}</strong> 人）
                </p>
              </div>
            </div>

            <div className="bl-report-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void handleCopyText(
                    formatRoomReportForChat(checkResults, checkSummary),
                    'report-chat',
                    '已复制查房播报文本，可直接粘贴至房间聊天或群聊'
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
                      buildShareRoomCheckUrl(activeCheckPlayers),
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

          <ul className="bl-result-list">
            {checkResults.map((item) => {
              const entry = item.matchedEntry;
              const profileUrl = getSteamProfileUrl(
                item.networkId,
                item.platform
              );
              const severityClass = item.highestSeverity
                ? `is-${item.highestSeverity}`
                : 'is-clean';

              return (
                <li
                  key={item.networkId}
                  className={`bl-result-item ${severityClass}`}
                >
                  <div className="bl-result-main">
                    <div className="bl-result-identity">
                      <span className={`bl-status-pill ${severityClass}`}>
                        {item.highestSeverity === 'high'
                          ? '高危命中'
                          : item.highestSeverity === 'medium'
                            ? '不良记录'
                            : item.highestSeverity === 'low'
                              ? '观察提醒'
                              : '清白通过'}
                      </span>

                      <span className="bl-player-name">
                        {item.lobbyName ||
                          entry?.aliases[0] ||
                          '未附房间昵称'}
                      </span>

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
                            `id-${item.networkId}`,
                            `已复制账号 ID：${item.networkId}`
                          )
                        }
                      >
                        {copiedId === `id-${item.networkId}` ? (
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
                          <span>Steam 主页</span>
                          <ExternalLinkIcon size={12} />
                        </a>
                      )}
                    </div>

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
                      <p className="bl-clean-text">
                        暂未在官方黑名单库中检索到该账号的不良记录。
                      </p>
                    )}
                  </div>

                  {!effectiveDemoMode && (
                    <div className="bl-result-side-actions">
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
                                nickname: item.lobbyName,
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
                              nickname: item.lobbyName || entry?.aliases[0],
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

      {/* 手动单个 / 批量快速查房卡片 */}
      <div className="bl-panel-card">
        <div className="bl-panel-head">
          <div>
            <h2 className="bl-panel-title">
              <UsersIcon size={16} />
              <span>手动查房 / 批量 SteamID 核验</span>
            </h2>
            <p className="bl-panel-sub">
              支持直接粘贴单个或批量 17 位 SteamID64、Steam
              个人主页链接、32 位 Epic ID，或工具箱复制的整房列表（自动提取并去重）。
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
            <span>体验示例查房效果</span>
          </button>
        </div>

        <form onSubmit={handleSubmitBulkCheck} className="bl-check-form">
          <textarea
            className="form-textarea form-input-mono"
            rows={3}
            placeholder={
              '粘贴示例：\n76561198000000001\nhttps://steamcommunity.com/profiles/76561198000000002\n76561198000000003|某位玩家'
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
              <strong>局内左上角 TP 按钮弹窗</strong>点击「一键查房」，即可免粘贴直接核验全房真人。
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
                <span>立即核验</span>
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
              以永久 SteamID64 / Epic ID 为唯一核验依据，防止对方改名逃避记录。
            </p>
          </div>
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
              为确保名单公信力、避免误伤，所有黑名单记录均需核实证据后由管理员收录。遇到开挂、恶意跳车或挂机送城玩家，欢迎点击下方按钮提报审核。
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
                <span>查看示例查房效果</span>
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
          <ul className="bl-roster-list">
            {filteredEntries.map((entry) => {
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
                          <span>Steam 主页</span>
                          <ExternalLinkIcon size={12} />
                        </a>
                      )}
                      {entry.aliases.length > 0 && (
                        <span className="bl-alias-inline">
                          曾用名：{entry.aliases.join(' / ')}
                        </span>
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
                        核实 {entry.incidentsCount} 次
                      </span>
                      <span className="bl-meta-chip">
                        更新于 {entry.updatedAt}
                      </span>
                    </div>

                    <p className="bl-reason-text">{entry.reason}</p>
                    {entry.evidenceNote && (
                      <div className="bl-extra-meta">
                        <span>备注：{entry.evidenceNote}</span>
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
      </div>
    </section>
  );
};

export default BlacklistSection;
