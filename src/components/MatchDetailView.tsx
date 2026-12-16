import React, { useState } from 'react';
import type { MatchDetailItem } from '../types/match-stats';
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

/**
 * 单场群车对局深度复盘视图
 * 完整呈现：开局时间 / 胜负方 / 科文粮锤增长曲线 / 全员领袖 + ID + KD 战损比 + 奢侈数 / 启用 Mod 清单
 */
export const MatchDetailView: React.FC<MatchDetailViewProps> = ({
  match,
  isDemoMode,
  onBack,
  onInspectPlayerInBlacklist,
  onDeleteMatch,
}) => {
  const communityMods = filterCommunityMods(match.mods);
  const [modsExpanded, setModsExpanded] = useState(communityMods.length <= 6);

  // 按队伍号分组展示双方阵容
  const teamsMap = new Map<number, typeof match.players>();
  for (const player of match.players) {
    const arr = teamsMap.get(player.team) ?? [];
    arr.push(player);
    teamsMap.set(player.team, arr);
  }
  const sortedTeams = Array.from(teamsMap.entries()).sort((a, b) => a[0] - b[0]);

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
      </div>

      {/* 2D 战术复盘地图（CIVGG 级：单位走位折线 / 玩家与队友真实战争迷雾视角 / 河流村庄城邦 / 领土演变 / PVP 交火热点） */}
      <div className="bl-panel-card">
        <div className="bl-panel-head">
          <div>
            <h3 className="bl-panel-title">
              2D 战术复盘地图（CIVGG 级 · 单位路径 · 视野迷雾 · 交火热点）
            </h3>
            <p className="bl-panel-sub">
              支持逐回合播放全员单位走位路径、滚轮缩放拖拽与全屏复盘，右侧可切换任意玩家及队友的真实战争迷雾视角（反开图侦察）。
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

      {/* 交互式科/文/粮/锤回合增长折线图 */}
      <div className="bl-panel-card">
        <div className="bl-panel-head">
          <div>
            <h3 className="bl-panel-title">科 / 文 / 粮 / 锤 回合增长曲线</h3>
            <p className="bl-panel-sub">
              按游戏采样回合还原全员四维发育走势，直观复盘爆发节点与前后排差距。
            </p>
          </div>
        </div>
        <YieldCurvesChart
          turns={match.turns}
          players={match.players}
          curves={match.curves}
        />
      </div>

      {/* 分队玩家明细表（ID / 领袖 / KD 战损比 / 奢侈 / 终局科文粮锤） */}
      <div className="bl-panel-card">
        <div className="bl-panel-head">
          <div>
            <h3 className="bl-panel-title">全员数据明细（KD 战损 · 奢侈 · 终局四维）</h3>
            <p className="bl-panel-sub">
              战损比优先以 PVP 击杀战力 / 阵亡战力计算；点击 SteamID 可直达 Steam 主页或联动黑名单核验。
            </p>
          </div>
        </div>

        <div className="stats-teams-stack">
          {sortedTeams.map(([teamNum, members]) => {
            const teamWon =
              match.winningTeam !== null && match.winningTeam === teamNum;
            const teamKillStr = members.reduce((s, p) => s + p.killStrength, 0);
            const teamDeathStr = members.reduce((s, p) => s + p.deathStrength, 0);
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
                      {teamWon ? '胜利方' : match.winningTeam === null ? '平局' : '败方'}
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
                        <th>领袖 / 文明</th>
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
                                <span>{p.civName}</span>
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
                              <span className="stats-y-sci">{p.finalScience}</span>
                              {' / '}
                              <span className="stats-y-cul">{p.finalCulture}</span>
                              {' / '}
                              <span className="stats-y-food">{p.finalFood}</span>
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
              {modsExpanded ? '收起列表' : `展开全部 ${communityMods.length} 个`}
            </button>
          )}
        </div>

        {communityMods.length === 0 ? (
          <p className="bl-clean-text">本场战报未检测到社区 Mod（均为官方内容）。</p>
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
    </div>
  );
};

export default MatchDetailView;
