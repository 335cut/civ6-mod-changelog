import React, { useMemo, useState } from 'react';
import type {
  MapReplayEmpirePlayerState,
  MatchDetailItem,
} from '../types/match-stats';
import { getSteamProfileUrl } from '../utils/blacklist-utils';
import {
  filterCommunityMods,
  formatMatchDateTime,
  VICTORY_TYPE_LABELS,
} from '../utils/match-stats-api';
import {
  ArrowLeftIcon,
  ExternalLinkIcon,
  ShieldAlertIcon,
  TrashIcon,
} from './Icons';
import { TacticalMapReplay } from './TacticalMapReplay';
import { YieldCurvesChart } from './YieldCurvesChart';

interface MatchDetailViewProps {
  match: MatchDetailItem;
  isDemoMode: boolean;
  onBack: () => void;
  onInspectPlayerInBlacklist: (networkId: string, playerName: string) => void;
  onDeleteMatch?: (matchId: string) => void;
}

type DetailTabKey = 'replay' | 'yields' | 'build' | 'wonders' | 'overview';

interface BuildOrderEvent {
  turn: number;
  slot: number;
  kind: 'city' | 'capture' | 'raze' | 'district' | 'wonder' | 'gp';
  badge: string;
  title: string;
  detail?: string;
}

const TEAM_ACCENT_COLORS = [
  '#3b82f6',
  '#ef4444',
  '#10b981',
  '#f59e0b',
  '#a855f7',
];

/**
 * 单场群车对局 CIVGG + CivVIReplay 级五页签深度复盘工作台
 * 页签：战术回放 / 产出与军力(7维) / 建造顺序 / 奇观与伟人 / 总览与战损
 */
export const MatchDetailView: React.FC<MatchDetailViewProps> = ({
  match,
  isDemoMode,
  onBack,
  onInspectPlayerInBlacklist,
  onDeleteMatch,
}) => {
  const communityMods = filterCommunityMods(match.mods);
  const [activeTab, setActiveTab] = useState<DetailTabKey>(
    match.replay ? 'replay' : 'overview'
  );
  const [modsExpanded, setModsExpanded] = useState(communityMods.length <= 6);
  const [buildFilterSlot, setBuildFilterSlot] = useState<number | 'all'>('all');

  const playerBySlot = useMemo(() => {
    const map = new Map<number, (typeof match.players)[number]>();
    for (const p of match.players) {
      map.set(p.slot, p);
    }
    return map;
  }, [match.players]);

  // 提取终局帝国快照（供总览与奇观伟人页签展示秘密结社 / 政体 / 宗教 / 宗主国）
  const latestEmpireBySlot = useMemo(() => {
    const map = new Map<number, MapReplayEmpirePlayerState>();
    const empires = match.replay?.empires;
    if (!empires || empires.length === 0) return map;
    const latest = empires[empires.length - 1];
    for (const st of latest.p) {
      map.set(st.s, st);
    }
    return map;
  }, [match.replay?.empires]);

  // 按队伍号分组展示双方阵容
  const sortedTeams = useMemo(() => {
    const teamsMap = new Map<number, typeof match.players>();
    for (const player of match.players) {
      const arr = teamsMap.get(player.team) ?? [];
      arr.push(player);
      teamsMap.set(player.team, arr);
    }
    return Array.from(teamsMap.entries()).sort((a, b) => a[0] - b[0]);
  }, [match.players]);

  // 聚合建造顺序时间轴（坐城 / 攻占 / 烧城 / 拍区域 / 抢奇观 / 招伟人）
  const buildOrderEvents = useMemo<BuildOrderEvent[]>(() => {
    const replay = match.replay;
    if (!replay) return [];
    const list: BuildOrderEvent[] = [];

    for (const c of replay.cities) {
      if (c.k === 'f') {
        list.push({
          turn: c.t,
          slot: c.s,
          kind: 'city',
          badge: c.cap ? '首都' : '坐城',
          title: c.cap ? `建立首都「${c.n}」` : `建立分城「${c.n}」`,
          detail: `(${c.x}, ${c.y})`,
        });
      } else if (c.k === 'c') {
        const fromName = c.from
          ? playerBySlot.get(c.from)?.playerName
          : undefined;
        list.push({
          turn: c.t,
          slot: c.s,
          kind: 'capture',
          badge: '破城',
          title: `攻占「${c.n}」`,
          detail: fromName ? `原属 ${fromName}` : `(${c.x}, ${c.y})`,
        });
      } else if (c.k === 'r') {
        list.push({
          turn: c.t,
          slot: c.s,
          kind: 'raze',
          badge: '烧城',
          title: `摧毁「${c.n}」`,
          detail: `(${c.x}, ${c.y})`,
        });
      }
    }

    for (const d of replay.dists ?? []) {
      list.push({
        turn: d.t,
        slot: d.s,
        kind: 'district',
        badge: '区域',
        title: `建成「${d.n}」`,
        detail: `(${d.x}, ${d.y})`,
      });
    }

    for (const w of replay.wonders ?? []) {
      list.push({
        turn: w.t,
        slot: w.s,
        kind: 'wonder',
        badge: '奇观',
        title: `抢得世界奇观「${w.n}」`,
        detail: w.city ? `于 ${w.city}` : `(${w.x}, ${w.y})`,
      });
    }

    for (const gp of replay.gp ?? []) {
      list.push({
        turn: gp.t,
        slot: gp.s,
        kind: 'gp',
        badge: gp.cls,
        title: `招募「${gp.n}」`,
      });
    }

    const rank: Record<BuildOrderEvent['kind'], number> = {
      city: 0,
      district: 1,
      wonder: 2,
      gp: 3,
      capture: 4,
      raze: 5,
    };
    list.sort((a, b) => a.turn - b.turn || rank[a.kind] - rank[b.kind]);
    return list;
  }, [match.replay, playerBySlot]);

  const filteredBuildEvents = useMemo(() => {
    if (buildFilterSlot === 'all') return buildOrderEvents;
    return buildOrderEvents.filter((ev) => ev.slot === buildFilterSlot);
  }, [buildFilterSlot, buildOrderEvents]);

  // 伟人抢夺榜统计（按玩家统计总伟人数量及主要类型分布）
  const gpRanking = useMemo(() => {
    const gps = match.replay?.gp ?? [];
    const bySlot = new Map<
      number,
      { total: number; classes: Map<string, number> }
    >();
    for (const gp of gps) {
      const entry = bySlot.get(gp.s) ?? { total: 0, classes: new Map() };
      entry.total += 1;
      entry.classes.set(gp.cls, (entry.classes.get(gp.cls) ?? 0) + 1);
      bySlot.set(gp.s, entry);
    }
    return match.players
      .map((p) => {
        const rec = bySlot.get(p.slot);
        return {
          player: p,
          total: rec?.total ?? 0,
          classes: rec
            ? Array.from(rec.classes.entries()).sort((a, b) => b[1] - a[1])
            : [],
        };
      })
      .filter((item) => item.total > 0)
      .sort((a, b) => b.total - a.total);
  }, [match.players, match.replay?.gp]);

  const wondersCount = match.replay?.wonders?.length ?? 0;
  const gpCount = match.replay?.gp?.length ?? 0;

  const tabs: Array<{
    key: DetailTabKey;
    label: string;
    en: string;
    badge?: number;
  }> = [
    { key: 'replay', label: '战术回放', en: 'REPLAY' },
    { key: 'yields', label: '产出与军力', en: 'YIELDS & MIL' },
    {
      key: 'build',
      label: '建造顺序',
      en: 'BUILD ORDER',
      badge: buildOrderEvents.length > 0 ? buildOrderEvents.length : undefined,
    },
    {
      key: 'wonders',
      label: '奇观与伟人',
      en: 'WONDERS & GP',
      badge: wondersCount + gpCount > 0 ? wondersCount + gpCount : undefined,
    },
    { key: 'overview', label: '总览与战损', en: 'OVERVIEW' },
  ];

  return (
    <div className="stats-detail-view">
      {/* 顶部返回与局况卡片 */}
      <div className="bl-panel-card">
        <div className="stats-detail-top">
          <div className="stats-detail-head-left">
            <div className="bl-hero-title-row">
              <button type="button" className="btn btn-sm" onClick={onBack}>
                <ArrowLeftIcon size={14} />
                <span>返回对局列表</span>
              </button>
              <span className="bl-hero-kicker">{match.groupName}</span>
              <span
                className={`bl-status-pill ${
                  match.winningTeam !== null ? 'is-clean' : 'is-low'
                }`}
              >
                {match.winningTeam !== null
                  ? `队伍 ${match.winningTeam} 获胜 · ${VICTORY_TYPE_LABELS[match.victoryType]}`
                  : VICTORY_TYPE_LABELS[match.victoryType]}
              </span>
            </div>
            <h2 className="stats-detail-title">{match.title}</h2>
            <div className="stats-detail-meta-row">
              <span>开局：{formatMatchDateTime(match.startedAt)}</span>
              {match.durationMinutes > 0 && (
                <span>耗时：{match.durationMinutes} 分钟</span>
              )}
              <span>总回合：T{match.totalTurns}</span>
              {match.mapScript && <span>地图：{match.mapScript}</span>}
              {match.gameSpeed && <span>速度：{match.gameSpeed}</span>}
              {match.uploadedBy && <span>记录员：{match.uploadedBy}</span>}
            </div>
            {match.notes && <p className="stats-detail-notes">{match.notes}</p>}
          </div>

          {!isDemoMode && onDeleteMatch && (
            <button
              type="button"
              className="btn btn-ghost btn-sm btn-danger-ghost"
              onClick={() => onDeleteMatch(match.id)}
              title="凭群管上传口令删除该场误传记录"
            >
              <TrashIcon />
              <span>删除对局</span>
            </button>
          )}
        </div>

        {/* CIVGG 风格五页签导航条 */}
        <nav className="civgg-detail-tabs" role="tablist" aria-label="对局复盘维度切换">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              className={`civgg-detail-tab${activeTab === tab.key ? ' is-active' : ''}`}
              onClick={() => setActiveTab(tab.key)}
            >
              <span className="civgg-tab-zh">{tab.label}</span>
              <span className="civgg-tab-en">{tab.en}</span>
              {tab.badge !== undefined && (
                <span className="civgg-tab-badge">{tab.badge}</span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* 页签 1：REPLAY 战术回放地图 */}
      {activeTab === 'replay' && (
        <div className="bl-panel-card">
          <div className="bl-panel-head">
            <div>
              <h3 className="bl-panel-title">
                2D 战术复盘地图（战略资源 · 区域奇观 · 单位走位与血条 · 视野迷雾 · 帝国体检）
              </h3>
              <p className="bl-panel-sub">
                滚轮缩放拖拽与全屏复盘；点击右侧任意玩家可切换其真实战争迷雾视角，并实时检视该回合的政体、秘密结社、政策卡与宗主城邦。
              </p>
            </div>
          </div>
          {match.replay ? (
            <TacticalMapReplay
              replay={match.replay}
              players={match.players}
              totalTurns={match.totalTurns}
            />
          ) : (
            <div className="stats-chart-empty">
              本场历史战报未附带地图回放数据；使用新版整合包（按 Ctrl+Shift+T 导出或拖入 Lua.log）即可自动生成完整 2D 战术复盘地图。
            </div>
          )}
        </div>
      )}

      {/* 页签 2：YIELDS & MIL 7 维增长曲线 */}
      {activeTab === 'yields' && (
        <div className="bl-panel-card">
          <div className="bl-panel-head">
            <div>
              <h3 className="bl-panel-title">
                7 维发育与军力曲线（科 / 文 / 粮 / 锤 / 军力 / 净回合金 / 信仰）
              </h3>
              <p className="bl-panel-sub">
                按采样回合全面还原科技、文化、粮食、生产力、军事实力、净回合金（支持欠费负值）与信仰走势，精准定位爆兵与发育拐点。
              </p>
            </div>
          </div>
          <YieldCurvesChart
            turns={match.turns}
            players={match.players}
            curves={match.curves}
          />
        </div>
      )}

      {/* 页签 3：BUILD ORDER 建造顺序时间轴 */}
      {activeTab === 'build' && (
        <div className="bl-panel-card">
          <div className="bl-panel-head">
            <div>
              <h3 className="bl-panel-title">
                建造顺序时间轴（BUILD ORDER · 坐城 / 拍区域 / 抢奇观 / 招伟人 / 破城）
              </h3>
              <p className="bl-panel-sub">
                按回合完整复现全员开局坐城节奏、区域拍下节点、世界奇观落成与关键伟人招募时机，可切换单人细看运营路线。
              </p>
            </div>
          </div>

          {buildOrderEvents.length === 0 ? (
            <div className="stats-chart-empty">
              本场历史战报暂未包含建造顺序事件；使用最新版整合包记录对局后将自动生成完整建造时间轴。
            </div>
          ) : (
            <>
              <div className="stats-bo-filter-bar">
                <button
                  type="button"
                  className={`filter-pill${buildFilterSlot === 'all' ? ' is-active' : ''}`}
                  onClick={() => setBuildFilterSlot('all')}
                >
                  全部玩家（{buildOrderEvents.length}）
                </button>
                {match.players.map((p) => {
                  const cnt = buildOrderEvents.filter(
                    (ev) => ev.slot === p.slot
                  ).length;
                  return (
                    <button
                      key={p.slot}
                      type="button"
                      className={`filter-pill${buildFilterSlot === p.slot ? ' is-active' : ''}`}
                      onClick={() => setBuildFilterSlot(p.slot)}
                    >
                      T{p.team} · {p.playerName}（{p.leaderName} · {cnt}）
                    </button>
                  );
                })}
              </div>

              <div className="stats-bo-timeline">
                {filteredBuildEvents.map((ev, idx) => {
                  const p = playerBySlot.get(ev.slot);
                  const teamColor =
                    TEAM_ACCENT_COLORS[
                      Math.max(0, (p?.team ?? 1) - 1) % TEAM_ACCENT_COLORS.length
                    ];
                  return (
                    <div
                      key={`${ev.turn}-${ev.slot}-${ev.kind}-${idx}`}
                      className={`stats-bo-item is-${ev.kind}`}
                    >
                      <span className="stats-bo-turn">T{ev.turn}</span>
                      <span className={`stats-bo-badge is-${ev.kind}`}>
                        {ev.badge}
                      </span>
                      <span
                        className="stats-bo-player"
                        style={{ borderLeftColor: teamColor }}
                      >
                        <strong>{p?.playerName ?? `槽位${ev.slot}`}</strong>
                        {p?.leaderName && <em>（{p.leaderName}）</em>}
                      </span>
                      <span className="stats-bo-title">{ev.title}</span>
                      {ev.detail && (
                        <span className="stats-bo-detail">{ev.detail}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* 页签 4：WONDERS & GP 奇观、伟人与终局帝国体制总览 */}
      {activeTab === 'wonders' && (
        <div className="stats-wgp-stack">
          <div className="stats-wgp-grid">
            {/* 世界奇观落户表 */}
            <div className="bl-panel-card">
              <div className="bl-panel-head">
                <div>
                  <h3 className="bl-panel-title">
                    世界奇观落户表
                    <span className="cmp-count-badge">{wondersCount}</span>
                  </h3>
                  <p className="bl-panel-sub">
                    按落成回合记录本局所有世界奇观归属与所在城市。
                  </p>
                </div>
              </div>
              {wondersCount === 0 ? (
                <p className="bl-clean-text">本场战报暂无世界奇观建成记录。</p>
              ) : (
                <div className="stats-table-wrap">
                  <table className="stats-table">
                    <thead>
                      <tr>
                        <th>回合</th>
                        <th>世界奇观</th>
                        <th>归属玩家</th>
                        <th>所在城市</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...(match.replay?.wonders ?? [])]
                        .sort((a, b) => a.t - b.t)
                        .map((w, i) => {
                          const p = playerBySlot.get(w.s);
                          return (
                            <tr key={`${w.n}-${w.t}-${i}`}>
                              <td className="stats-mono-cell">
                                <strong>T{w.t}</strong>
                              </td>
                              <td>
                                <span className="stats-wonder-name">
                                  ★ {w.n}
                                </span>
                              </td>
                              <td>
                                <strong>{p?.playerName ?? `槽位${w.s}`}</strong>
                                {p && (
                                  <span className="stats-sub-cell">
                                    （T{p.team} · {p.leaderName}）
                                  </span>
                                )}
                              </td>
                              <td>{w.city || `(${w.x}, ${w.y})`}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 伟人抢夺榜 */}
            <div className="bl-panel-card">
              <div className="bl-panel-head">
                <div>
                  <h3 className="bl-panel-title">
                    伟人抢夺榜与招募史
                    <span className="cmp-count-badge">{gpCount}</span>
                  </h3>
                  <p className="bl-panel-sub">
                    直接读取引擎伟人历史时间线（跨读档完整保留）。
                  </p>
                </div>
              </div>
              {gpCount === 0 ? (
                <p className="bl-clean-text">本场战报暂无伟人招募记录。</p>
              ) : (
                <>
                  <div className="stats-gp-rank-chips">
                    {gpRanking.map((item) => (
                      <div key={item.player.slot} className="stats-gp-rank-card">
                        <div className="stats-gp-rank-top">
                          <strong>{item.player.playerName}</strong>
                          <span className="stats-gp-total">
                            {item.total} 位
                          </span>
                        </div>
                        <div className="stats-gp-rank-sub">
                          {item.classes
                            .map(([cls, c]) => `${cls}×${c}`)
                            .join(' · ')}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="stats-table-wrap">
                    <table className="stats-table">
                      <thead>
                        <tr>
                          <th>回合</th>
                          <th>类型</th>
                          <th>伟人</th>
                          <th>招募玩家</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...(match.replay?.gp ?? [])]
                          .sort((a, b) => a.t - b.t)
                          .map((gp, i) => {
                            const p = playerBySlot.get(gp.s);
                            return (
                              <tr key={`${gp.n}-${gp.t}-${i}`}>
                                <td className="stats-mono-cell">
                                  <strong>T{gp.t}</strong>
                                </td>
                                <td>
                                  <span className="stats-gp-cls-pill">
                                    {gp.cls}
                                  </span>
                                </td>
                                <td>
                                  <strong>{gp.n}</strong>
                                </td>
                                <td>
                                  {p?.playerName ?? `槽位${gp.s}`}
                                  {p && (
                                    <span className="stats-sub-cell">
                                      （{p.leaderName}）
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* 全员终局帝国体制总览（政体 / 秘密结社 / 万神殿宗教 / 宗主国） */}
          {latestEmpireBySlot.size > 0 && (
            <div className="bl-panel-card">
              <div className="bl-panel-head">
                <div>
                  <h3 className="bl-panel-title">
                    全员终局帝国体制对照（政体 · 秘密结社 · 万神殿与宗教 · 宗主城邦）
                  </h3>
                  <p className="bl-panel-sub">
                    如需查看任意中间回合的实时挂卡与政体变更，可切回「战术回放」并在右侧选择对应玩家拖动回合条。
                  </p>
                </div>
              </div>
              <div className="stats-table-wrap">
                <table className="stats-table">
                  <thead>
                    <tr>
                      <th>玩家 / 领袖</th>
                      <th>政体</th>
                      <th>秘密结社</th>
                      <th>万神殿 / 宗教</th>
                      <th>终局挂卡</th>
                      <th>宗主城邦</th>
                    </tr>
                  </thead>
                  <tbody>
                    {match.players.map((p) => {
                      const emp = latestEmpireBySlot.get(p.slot);
                      return (
                        <tr key={p.slot}>
                          <td>
                            <strong>{p.playerName}</strong>
                            <div className="stats-sub-cell">
                              T{p.team} · {p.leaderName}
                            </div>
                          </td>
                          <td>{emp?.gov || '—'}</td>
                          <td>
                            {emp?.ss ? (
                              <span className="stats-ss-pill">{emp.ss}</span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            <div>{emp?.pan || '—'}</div>
                            {emp?.rel && (
                              <div className="stats-sub-cell">
                                宗教：{emp.rel}
                              </div>
                            )}
                          </td>
                          <td>
                            {emp?.pol && emp.pol.length > 0 ? (
                              <div className="stats-inline-pills">
                                {emp.pol.map((card, i) => (
                                  <span
                                    key={`${card}-${i}`}
                                    className="stats-mini-chip"
                                  >
                                    {card}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            {emp?.suz && emp.suz.length > 0 ? (
                              <div className="stats-inline-pills">
                                {emp.suz.map((cs, i) => (
                                  <span
                                    key={`${cs}-${i}`}
                                    className="stats-mini-chip is-suz"
                                  >
                                    {cs}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 页签 5：OVERVIEW 全员战损数据明细与社区 Mod 清单 */}
      {activeTab === 'overview' && (
        <>
          <div className="bl-panel-card">
            <div className="bl-panel-head">
              <div>
                <h3 className="bl-panel-title">
                  全员数据明细（KD 战损 · 奢侈 · 终局四维 · 政体结社）
                </h3>
                <p className="bl-panel-sub">
                  战损比优先以 PVP 击杀战力 / 阵亡战力计算；点击 SteamID 可直达 Steam 主页或联动黑名单核验。
                </p>
              </div>
            </div>

            <div className="stats-teams-stack">
              {sortedTeams.map(([teamNum, members]) => {
                const teamWon =
                  match.winningTeam !== null && match.winningTeam === teamNum;
                const teamKillStr = members.reduce(
                  (s, p) => s + p.killStrength,
                  0
                );
                const teamDeathStr = members.reduce(
                  (s, p) => s + p.deathStrength,
                  0
                );
                const teamKd =
                  teamDeathStr > 0
                    ? (teamKillStr / teamDeathStr).toFixed(2)
                    : teamKillStr > 0
                      ? '∞'
                      : '0.00';

                return (
                  <div
                    key={teamNum}
                    className={`stats-team-block${teamWon ? ' is-winner' : ''}`}
                  >
                    <div className="stats-team-bar">
                      <div className="stats-team-bar-left">
                        <span className="stats-team-name">队伍 {teamNum}</span>
                        <span
                          className={`bl-status-pill ${teamWon ? 'is-clean' : 'is-low'}`}
                        >
                          {teamWon
                            ? '胜利方'
                            : match.winningTeam === null
                              ? '平局'
                              : '败方'}
                        </span>
                      </div>
                      <span className="stats-team-kd-summary">
                        全队战力杀/损：{teamKillStr} / {teamDeathStr}（总战损比{' '}
                        <strong>{teamKd}</strong>）
                      </span>
                    </div>

                    <div className="stats-table-wrap">
                      <table className="stats-table">
                        <thead>
                          <tr>
                            <th>玩家 & ID</th>
                            <th>领袖 / 结社</th>
                            <th>KD 战损比</th>
                            <th>战力杀 / 损（单位）</th>
                            <th>奢侈（种 / 份）</th>
                            <th>终局 科 / 文 / 粮 / 锤</th>
                            <th>城 / 人</th>
                          </tr>
                        </thead>
                        <tbody>
                          {members.map((p) => {
                            const isSteam = /^\d{17}$/.test(p.networkId);
                            const profileUrl = isSteam
                              ? getSteamProfileUrl(p.networkId, 'steam')
                              : null;
                            const emp = latestEmpireBySlot.get(p.slot);
                            return (
                              <tr key={`${p.slot}-${p.networkId}`}>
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
                                          title="打开 Steam 主页"
                                        >
                                          <ExternalLinkIcon size={11} />
                                        </a>
                                      )}
                                      {isSteam && (
                                        <button
                                          type="button"
                                          className="stats-mini-link-btn"
                                          title="在黑名单板块核验该 SteamID"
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
                                <td>
                                  <div className="stats-leader-cell">
                                    <strong>{p.leaderName}</strong>
                                    <span>
                                      {p.civName}
                                      {emp?.ss ? ` · ${emp.ss}` : ''}
                                    </span>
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
                                  {p.killStrength} / {p.deathStrength}
                                  <span className="stats-sub-cell">
                                    （{p.killsCount}杀 {p.deathsCount}亡）
                                  </span>
                                </td>
                                <td className="stats-mono-cell">
                                  <strong>{p.luxuriesUnique}</strong> 种 /{' '}
                                  {p.luxuriesTotal} 份
                                </td>
                                <td className="stats-mono-cell">
                                  <span className="stats-y-sci">
                                    {p.finalScience}
                                  </span>
                                  {' / '}
                                  <span className="stats-y-cul">
                                    {p.finalCulture}
                                  </span>
                                  {' / '}
                                  <span className="stats-y-food">
                                    {p.finalFood}
                                  </span>
                                  {' / '}
                                  <span className="stats-y-prod">
                                    {p.finalProduction}
                                  </span>
                                </td>
                                <td className="stats-mono-cell">
                                  {p.finalCities}城 / {p.finalPopulation}人
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 本局启用社区 Mod 清单 */}
          <div className="bl-panel-card">
            <div className="bl-panel-head">
              <div>
                <h3 className="bl-panel-title">
                  本局启用社区 Mod 清单
                  <span className="cmp-count-badge">{communityMods.length}</span>
                </h3>
                <p className="bl-panel-sub">
                  仅展示社区模组（已自动过滤文明 6 官方资料片与 DLC 包），便于回溯版本环境与排查冲突 Mod。
                </p>
              </div>
              {communityMods.length > 6 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setModsExpanded((prev) => !prev)}
                >
                  {modsExpanded
                    ? '收起列表'
                    : `展开全部 ${communityMods.length} 个`}
                </button>
              )}
            </div>

            {communityMods.length === 0 ? (
              <p className="bl-clean-text">
                本场战报未检测到社区 Mod（均为官方内容）。
              </p>
            ) : (
              <div className="stats-mods-grid">
                {(modsExpanded ? communityMods : communityMods.slice(0, 6)).map(
                  (mod, idx) => (
                    <div key={`${mod.id}-${idx}`} className="stats-mod-chip">
                      <span className="stats-mod-name">{mod.name}</span>
                      <span className="stats-mod-meta">
                        {mod.version ? `v${mod.version}` : ''}
                        {mod.id ? ` · ${mod.id}` : ''}
                      </span>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default MatchDetailView;
