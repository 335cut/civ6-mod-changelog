import React, { useMemo, useState } from 'react';
import type {
  MapReplayEmpirePlayerState,
  MatchDetailItem,
  MatchPlayerRecord,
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

type DetailTabKey = 'replay' | 'yields' | 'wonders' | 'overview';

/** 伟人类型语义顺序与色系（让大科、大商、大将等常用 PVP 维度一眼可辨） */
const GP_CLASS_ORDER = [
  '大科学家',
  '大商业家',
  '大商人',
  '大将军',
  '大工程师',
  '大海军统帅',
  '大预言家',
  '大作家',
  '大艺术家',
  '大音乐家',
];

function getGpClassTone(cls: string): string {
  if (cls.includes('科学')) return 'is-sci';
  if (cls.includes('商')) return 'is-gold';
  if (cls.includes('将') || cls.includes('海军')) return 'is-mil';
  if (cls.includes('工程')) return 'is-prod';
  if (cls.includes('预言')) return 'is-faith';
  if (cls.includes('作') || cls.includes('艺') || cls.includes('音')) {
    return 'is-cul';
  }
  return 'is-default';
}

/** 清理历史战报中混入的大小写混合文明 6 富文本标记（如 [Icon_army]、[Icon_Culture]） */
function cleanCivDisplayText(raw: string): string {
  return raw
    .replace(/\[icon_[^\]]+\]/gi, '')
    .replace(/\[color:[^\]]+\]/gi, '')
    .replace(/\[endcolor\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 格式化玩家与领袖展示名（当 AI/本地局玩家名与领袖名一致时自动去重） */
function formatPlayerLabel(player: MatchPlayerRecord | undefined, fallbackSlot: number): {
  primary: string;
  secondary: string | null;
} {
  if (!player) {
    return { primary: `槽位${fallbackSlot}`, secondary: null };
  }
  const pName = cleanCivDisplayText(player.playerName) || `槽位${fallbackSlot}`;
  const lName = cleanCivDisplayText(player.leaderName);
  if (!lName || pName === lName) {
    return { primary: pName, secondary: `T${player.team}` };
  }
  return { primary: pName, secondary: `T${player.team} · ${lName}` };
}

/**
 * 单场群车对局 CIVGG + CivVIReplay 四页签深度复盘工作台
 * 页签：战术回放 / 产出与军力(7维) / 奇观与伟人 / 总览与战损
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

  // 奇观与伟人页签双维度联动筛选：按领袖/玩家 + 按伟人类型（大科/大商/大将等）
  const [wgpPlayerSlot, setWgpPlayerSlot] = useState<number | 'all'>('all');
  const [wgpClassFilter, setWgpClassFilter] = useState<string>('all');

  const playerBySlot = useMemo(() => {
    const map = new Map<number, MatchPlayerRecord>();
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
    const teamsMap = new Map<number, MatchPlayerRecord[]>();
    for (const player of match.players) {
      const arr = teamsMap.get(player.team) ?? [];
      arr.push(player);
      teamsMap.set(player.team, arr);
    }
    return Array.from(teamsMap.entries()).sort((a, b) => a[0] - b[0]);
  }, [match.players]);

  // 全量排序后的奇观与伟人列表
  const allWonders = useMemo(
    () => [...(match.replay?.wonders ?? [])].sort((a, b) => a.t - b.t),
    [match.replay?.wonders]
  );

  const allGreatPeople = useMemo(
    () =>
      [...(match.replay?.gp ?? [])]
        .map((gp) => ({
          ...gp,
          cls: cleanCivDisplayText(gp.cls) || '伟人',
          n: cleanCivDisplayText(gp.n) || gp.n,
        }))
        .sort((a, b) => a.t - b.t),
    [match.replay?.gp]
  );

  // 统计每个玩家的奇观数与伟人数（用于顶部玩家筛选胶囊展示）
  const playerWgpCounts = useMemo(() => {
    const map = new Map<number, { wonders: number; gps: number }>();
    for (const p of match.players) {
      map.set(p.slot, { wonders: 0, gps: 0 });
    }
    for (const w of allWonders) {
      const rec = map.get(w.s) ?? { wonders: 0, gps: 0 };
      rec.wonders += 1;
      map.set(w.s, rec);
    }
    for (const gp of allGreatPeople) {
      const rec = map.get(gp.s) ?? { wonders: 0, gps: 0 };
      rec.gps += 1;
      map.set(gp.s, rec);
    }
    return map;
  }, [allGreatPeople, allWonders, match.players]);

  // 动态提取本局出现的伟人类型及数量（随所选玩家联动计数）
  const gpClassOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const gp of allGreatPeople) {
      if (wgpPlayerSlot !== 'all' && gp.s !== wgpPlayerSlot) continue;
      counts.set(gp.cls, (counts.get(gp.cls) ?? 0) + 1);
    }
    // 保留本局全部类型以便用户切换，即使该玩家某类为 0 也仅列出全盘存在过的类型
    const allClasses = new Set<string>(allGreatPeople.map((g) => g.cls));
    return Array.from(allClasses)
      .map((cls) => ({
        cls,
        count: counts.get(cls) ?? 0,
      }))
      .sort((a, b) => {
        const ia = GP_CLASS_ORDER.indexOf(a.cls);
        const ib = GP_CLASS_ORDER.indexOf(b.cls);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return b.count - a.count;
      });
  }, [allGreatPeople, wgpPlayerSlot]);

  // 过滤后的世界奇观与伟人
  const filteredWonders = useMemo(() => {
    if (wgpPlayerSlot === 'all') return allWonders;
    return allWonders.filter((w) => w.s === wgpPlayerSlot);
  }, [allWonders, wgpPlayerSlot]);

  const filteredGreatPeople = useMemo(() => {
    return allGreatPeople.filter((gp) => {
      if (wgpPlayerSlot !== 'all' && gp.s !== wgpPlayerSlot) return false;
      if (wgpClassFilter !== 'all' && gp.cls !== wgpClassFilter) return false;
      return true;
    });
  }, [allGreatPeople, wgpClassFilter, wgpPlayerSlot]);

  // 世界奇观抢夺动态排行（与右侧伟人排行条对称，一眼看谁抢了最多奇观）
  const wonderDynamicRanking = useMemo(() => {
    const bySlot = new Map<number, number>();
    for (const w of filteredWonders) {
      bySlot.set(w.s, (bySlot.get(w.s) ?? 0) + 1);
    }
    return match.players
      .map((p) => ({ player: p, total: bySlot.get(p.slot) ?? 0 }))
      .filter((item) => item.total > 0)
      .sort((a, b) => b.total - a.total);
  }, [filteredWonders, match.players]);

  // 伟人抢夺实时排行（随所选「大科 / 大商 / 全部」动态排行！）
  const gpDynamicRanking = useMemo(() => {
    const bySlot = new Map<
      number,
      { total: number; classes: Map<string, number> }
    >();
    for (const gp of filteredGreatPeople) {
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
  }, [filteredGreatPeople, match.players]);

  // 终局帝国体制表联动所选玩家
  const empireTablePlayers = useMemo(() => {
    if (wgpPlayerSlot === 'all') return match.players;
    return match.players.filter((p) => p.slot === wgpPlayerSlot);
  }, [match.players, wgpPlayerSlot]);

  const hasWgpFilter = wgpPlayerSlot !== 'all' || wgpClassFilter !== 'all';
  const wondersCount = allWonders.length;
  const gpCount = allGreatPeople.length;

  const tabs: Array<{
    key: DetailTabKey;
    label: string;
    en: string;
    badge?: number;
  }> = [
    { key: 'replay', label: '战术回放', en: 'REPLAY' },
    { key: 'yields', label: '产出与军力', en: 'YIELDS & MIL' },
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

        {/* CIVGG 风格四页签导航条 */}
        <nav
          className="civgg-detail-tabs"
          role="tablist"
          aria-label="对局复盘维度切换"
        >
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

      {/* 页签 3：WONDERS & GP 奇观、伟人双维度筛选与等高定高工作台 */}
      {activeTab === 'wonders' && (
        <div className="stats-wgp-stack">
          {/* 统一筛选栏：支持按领袖/玩家 + 按伟人类型（大科/大商/大将等）任意组合筛选 */}
          <div className="bl-panel-card stats-wgp-filter-card">
            <div className="stats-wgp-filter-top">
              <div>
                <h3 className="bl-panel-title">奇观与伟人精准筛选</h3>
                <p className="bl-panel-sub">
                  可单选某位领袖/玩家查看其全部奇观与伟人，或按「大科学家 / 大商业家 / 大将军」等类型直看归属排行。
                </p>
              </div>
              {hasWgpFilter && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setWgpPlayerSlot('all');
                    setWgpClassFilter('all');
                  }}
                >
                  重置全部筛选
                </button>
              )}
            </div>

            {/* 维度 1：按领袖 / 玩家筛选 */}
            <div className="stats-wgp-filter-group">
              <span className="stats-wgp-filter-label">按玩家 / 领袖</span>
              <div className="stats-wgp-pill-row">
                <button
                  type="button"
                  className={`filter-pill${wgpPlayerSlot === 'all' ? ' is-active' : ''}`}
                  onClick={() => setWgpPlayerSlot('all')}
                >
                  全部玩家（{wondersCount}奇观 · {gpCount}伟人）
                </button>
                {match.players.map((p) => {
                  const counts = playerWgpCounts.get(p.slot) ?? {
                    wonders: 0,
                    gps: 0,
                  };
                  const lbl = formatPlayerLabel(p, p.slot);
                  return (
                    <button
                      key={p.slot}
                      type="button"
                      className={`filter-pill${wgpPlayerSlot === p.slot ? ' is-active' : ''}`}
                      onClick={() =>
                        setWgpPlayerSlot((prev) =>
                          prev === p.slot ? 'all' : p.slot
                        )
                      }
                    >
                      <span>{lbl.primary}</span>
                      {lbl.secondary && (
                        <span className="stats-pill-sub">({lbl.secondary})</span>
                      )}
                      <span className="stats-pill-count">
                        {counts.wonders}奇/{counts.gps}伟
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 维度 2：按伟人类型筛选 */}
            {gpClassOptions.length > 0 && (
              <div className="stats-wgp-filter-group">
                <span className="stats-wgp-filter-label">按伟人类型</span>
                <div className="stats-wgp-pill-row">
                  <button
                    type="button"
                    className={`filter-pill${wgpClassFilter === 'all' ? ' is-active' : ''}`}
                    onClick={() => setWgpClassFilter('all')}
                  >
                    全部类型（
                    {wgpPlayerSlot === 'all'
                      ? gpCount
                      : allGreatPeople.filter((g) => g.s === wgpPlayerSlot)
                          .length}
                    ）
                  </button>
                  {gpClassOptions.map((opt) => (
                    <button
                      key={opt.cls}
                      type="button"
                      className={`filter-pill${wgpClassFilter === opt.cls ? ' is-active' : ''}`}
                      onClick={() =>
                        setWgpClassFilter((prev) =>
                          prev === opt.cls ? 'all' : opt.cls
                        )
                      }
                    >
                      {opt.cls}
                      <span className="stats-pill-count">{opt.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 等高定高双栏主区：固定滚动框高度 + 粘性表头，彻底告别无限拉伸与左侧大留白 */}
          <div className="stats-wgp-grid">
            {/* 左栏：世界奇观落户表 */}
            <div className="bl-panel-card stats-wgp-panel">
              <div className="bl-panel-head">
                <div>
                  <h3 className="bl-panel-title">
                    世界奇观落户表
                    <span className="cmp-count-badge">
                      {filteredWonders.length}
                      {wgpPlayerSlot !== 'all' ? ` / ${wondersCount}` : ''}
                    </span>
                  </h3>
                  <p className="bl-panel-sub">
                    {wgpPlayerSlot === 'all'
                      ? '按落成回合记录全盘世界奇观归属与所在城市。'
                      : `仅展示 ${formatPlayerLabel(playerBySlot.get(wgpPlayerSlot), wgpPlayerSlot).primary} 抢得的世界奇观。`}
                  </p>
                </div>
              </div>

              {filteredWonders.length === 0 ? (
                <div className="stats-wgp-empty">
                  {wondersCount === 0
                    ? '本场战报暂无世界奇观建成记录。'
                    : '该玩家本局未抢得世界奇观。'}
                </div>
              ) : (
                <>
                  {/* 紧凑横向奇观排行条（与右侧伟人榜严格对称，点击即筛选） */}
                  <div className="stats-gp-rank-strip">
                    {wonderDynamicRanking.map((item, rankIdx) => {
                      const lbl = formatPlayerLabel(
                        item.player,
                        item.player.slot
                      );
                      const isActive = wgpPlayerSlot === item.player.slot;
                      return (
                        <button
                          key={item.player.slot}
                          type="button"
                          className={`stats-gp-rank-pill${isActive ? ' is-active' : ''}`}
                          onClick={() =>
                            setWgpPlayerSlot((prev) =>
                              prev === item.player.slot
                                ? 'all'
                                : item.player.slot
                            )
                          }
                        >
                          <span className="stats-gp-rank-num">
                            #{rankIdx + 1}
                          </span>
                          <span className="stats-gp-rank-name">
                            {lbl.primary}
                          </span>
                          <strong className="stats-gp-rank-val">
                            {item.total}
                          </strong>
                        </button>
                      );
                    })}
                  </div>

                  <div className="stats-wgp-scroll-box">
                    <table className="stats-table stats-wgp-table">
                      <thead>
                        <tr>
                          <th className="col-turn">回合</th>
                          <th>世界奇观</th>
                          <th>归属</th>
                          <th>城市</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredWonders.map((w, i) => {
                          const lbl = formatPlayerLabel(
                            playerBySlot.get(w.s),
                            w.s
                          );
                          return (
                            <tr key={`${w.n}-${w.t}-${i}`}>
                              <td className="stats-mono-cell col-turn">
                                <strong>T{w.t}</strong>
                              </td>
                              <td>
                                <span className="stats-wonder-name">
                                  ★ {cleanCivDisplayText(w.n)}
                                </span>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="stats-inline-filter-link"
                                  title="点击筛选查看该玩家的全部奇观与伟人"
                                  onClick={() =>
                                    setWgpPlayerSlot((prev) =>
                                      prev === w.s ? 'all' : w.s
                                    )
                                  }
                                >
                                  <strong>{lbl.primary}</strong>
                                  {lbl.secondary && (
                                    <span className="stats-sub-cell">
                                      {lbl.secondary}
                                    </span>
                                  )}
                                </button>
                              </td>
                              <td className="stats-city-cell">
                                {w.city || `(${w.x}, ${w.y})`}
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

            {/* 右栏：伟人动态排行条 + 定高滚动招募明细 */}
            <div className="bl-panel-card stats-wgp-panel">
              <div className="bl-panel-head">
                <div>
                  <h3 className="bl-panel-title">
                    {wgpClassFilter === 'all'
                      ? '伟人抢夺榜与招募史'
                      : `${wgpClassFilter}归属与明细`}
                    <span className="cmp-count-badge">
                      {filteredGreatPeople.length}
                      {hasWgpFilter ? ` / ${gpCount}` : ''}
                    </span>
                  </h3>
                  <p className="bl-panel-sub">
                    点击下方任意玩家胶囊或伟人类型徽章即可快速联动筛选。
                  </p>
                </div>
              </div>

              {filteredGreatPeople.length === 0 ? (
                <div className="stats-wgp-empty">
                  {gpCount === 0
                    ? '本场战报暂无伟人招募记录。'
                    : '当前筛选条件下暂无伟人招募记录。'}
                </div>
              ) : (
                <>
                  {/* 紧凑横向动态抢夺榜（随当前伟人类型实时重排） */}
                  <div className="stats-gp-rank-strip">
                    {gpDynamicRanking.map((item, rankIdx) => {
                      const lbl = formatPlayerLabel(
                        item.player,
                        item.player.slot
                      );
                      const isActive = wgpPlayerSlot === item.player.slot;
                      return (
                        <button
                          key={item.player.slot}
                          type="button"
                          className={`stats-gp-rank-pill${isActive ? ' is-active' : ''}`}
                          onClick={() =>
                            setWgpPlayerSlot((prev) =>
                              prev === item.player.slot
                                ? 'all'
                                : item.player.slot
                            )
                          }
                          title={item.classes
                            .map(([cls, c]) => `${cls}×${c}`)
                            .join(' / ')}
                        >
                          <span className="stats-gp-rank-num">
                            #{rankIdx + 1}
                          </span>
                          <span className="stats-gp-rank-name">
                            {lbl.primary}
                          </span>
                          <strong className="stats-gp-rank-val">
                            {item.total}
                          </strong>
                        </button>
                      );
                    })}
                  </div>

                  <div className="stats-wgp-scroll-box">
                    <table className="stats-table stats-wgp-table">
                      <thead>
                        <tr>
                          <th className="col-turn">回合</th>
                          <th className="col-gp-cls">类型</th>
                          <th>伟人</th>
                          <th>归属</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredGreatPeople.map((gp, i) => {
                          const lbl = formatPlayerLabel(
                            playerBySlot.get(gp.s),
                            gp.s
                          );
                          return (
                            <tr key={`${gp.n}-${gp.t}-${i}`}>
                              <td className="stats-mono-cell col-turn">
                                <strong>T{gp.t}</strong>
                              </td>
                              <td className="col-gp-cls">
                                <button
                                  type="button"
                                  className={`stats-gp-cls-pill ${getGpClassTone(gp.cls)}`}
                                  title={`只看「${gp.cls}」`}
                                  onClick={() =>
                                    setWgpClassFilter((prev) =>
                                      prev === gp.cls ? 'all' : gp.cls
                                    )
                                  }
                                >
                                  {gp.cls}
                                </button>
                              </td>
                              <td className="stats-gp-name-cell">
                                <strong>{gp.n}</strong>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="stats-inline-filter-link"
                                  title="点击筛选查看该玩家的全部奇观与伟人"
                                  onClick={() =>
                                    setWgpPlayerSlot((prev) =>
                                      prev === gp.s ? 'all' : gp.s
                                    )
                                  }
                                >
                                  <strong>{lbl.primary}</strong>
                                  {lbl.secondary && (
                                    <span className="stats-sub-cell">
                                      {lbl.secondary}
                                    </span>
                                  )}
                                </button>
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

          {/* 全员终局帝国体制总览（政体 / 秘密结社 / 万神殿宗教 / 宗主国，联动所选玩家） */}
          {latestEmpireBySlot.size > 0 && (
            <div className="bl-panel-card">
              <div className="bl-panel-head">
                <div>
                  <h3 className="bl-panel-title">
                    终局帝国体制对照（政体 · 秘密结社 · 万神殿与宗教 · 宗主城邦）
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
                    {empireTablePlayers.map((p) => {
                      const emp = latestEmpireBySlot.get(p.slot);
                      const lbl = formatPlayerLabel(p, p.slot);
                      return (
                        <tr key={p.slot}>
                          <td>
                            <strong>{lbl.primary}</strong>
                            {lbl.secondary && (
                              <div className="stats-sub-cell">
                                {lbl.secondary}
                              </div>
                            )}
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

      {/* 页签 4：OVERVIEW 全员战损数据明细与社区 Mod 清单 */}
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
                                      {cleanCivDisplayText(p.playerName)}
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
