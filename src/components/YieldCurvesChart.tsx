import React, { useEffect, useMemo, useState } from 'react';
import type {
  CurveMetricKey,
  MatchPlayerRecord,
  PlayerCurveSeries,
} from '../types/match-stats';

interface YieldCurvesChartProps {
  turns: readonly number[];
  players: readonly MatchPlayerRecord[];
  curves: Record<string, PlayerCurveSeries>;
  initialMetric?: CurveMetricKey;
}

const METRIC_META: Array<{
  key: CurveMetricKey;
  label: string;
  shortLabel: string;
  unit: string;
  signed?: boolean;
}> = [
  { key: 'sci', label: '科技值（科）', shortLabel: '科', unit: '科/回合' },
  { key: 'cul', label: '文化值（文）', shortLabel: '文', unit: '文/回合' },
  { key: 'food', label: '总粮食（粮）', shortLabel: '粮', unit: '粮/回合' },
  { key: 'prod', label: '总生产力（锤）', shortLabel: '锤', unit: '锤/回合' },
  { key: 'mil', label: '军事实力（军）', shortLabel: '军', unit: '军力' },
  {
    key: 'gold',
    label: '净回合金（金）',
    shortLabel: '金',
    unit: '金/回合',
    signed: true,
  },
  { key: 'faith', label: '信仰产出（信）', shortLabel: '信', unit: '信/回合' },
];

const PLAYER_PALETTE = [
  '#3b82f6', // 钴蓝
  '#10b981', // 翠绿
  '#f59e0b', // 琥珀
  '#8b5cf6', // 紫罗兰
  '#ef4444', // 猩红
  '#06b6d4', // 青色
  '#ec4899', // 玫红
  '#84cc16', // 嫩绿
  '#f97316', // 橙色
  '#14b8a6', // 蓝绿
  '#6366f1', // 靛蓝
  '#eab308', // 金黄
];

const TEAM_PALETTE = ['#2563eb', '#e11d48', '#059669', '#d97706', '#7c3aed'];

/**
 * 原生 SVG 交互式 7 维增长折线图（科 / 文 / 粮 / 锤 / 军力 / 净回合金 / 信仰）
 * NOTE: 零重型第三方图表依赖，兼容历史 4 维旧战报，并支持负值回合金零基准线与按队伍着色。
 */
export const YieldCurvesChart: React.FC<YieldCurvesChartProps> = ({
  turns,
  players,
  curves,
  initialMetric = 'sci',
}) => {
  const [metric, setMetric] = useState<CurveMetricKey>(initialMetric);
  const [colorByTeam, setColorByTeam] = useState(false);
  const [hiddenSlots, setHiddenSlots] = useState<Set<number>>(() => new Set());
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  // 仅展示当前对局实际包含采样数据的指标（兼容旧 4 维战报）
  const availableMetrics = useMemo(() => {
    const filtered = METRIC_META.filter((m) =>
      players.some((player) => {
        const series =
          curves[String(player.slot)] ?? curves[player.networkId] ?? null;
        const arr = series?.[m.key];
        return Array.isArray(arr) && arr.length > 0;
      })
    );
    return filtered.length > 0 ? filtered : METRIC_META.slice(0, 4);
  }, [curves, players]);

  useEffect(() => {
    if (!availableMetrics.some((m) => m.key === metric)) {
      setMetric(availableMetrics[0]?.key ?? 'sci');
    }
  }, [availableMetrics, metric]);

  const activeMetric =
    availableMetrics.find((m) => m.key === metric) ?? availableMetrics[0];

  const seriesList = useMemo(() => {
    return players
      .map((player, idx) => {
        const series =
          curves[String(player.slot)] ?? curves[player.networkId] ?? null;
        const values = series?.[metric] ?? [];
        const color = colorByTeam
          ? TEAM_PALETTE[Math.max(0, player.team - 1) % TEAM_PALETTE.length]
          : PLAYER_PALETTE[idx % PLAYER_PALETTE.length];
        return {
          player,
          values,
          color,
          hasData: values.length > 0,
        };
      })
      .filter((item) => item.hasData);
  }, [colorByTeam, curves, metric, players]);

  const visibleSeries = useMemo(
    () => seriesList.filter((item) => !hiddenSlots.has(item.player.slot)),
    [hiddenSlots, seriesList]
  );

  const chartBounds = useMemo(() => {
    let maxVal = 10;
    let minVal = 0;
    for (const s of visibleSeries) {
      for (const v of s.values) {
        if (v > maxVal) maxVal = v;
        if (v < minVal) minVal = v;
      }
    }
    const span = Math.max(10, maxVal - minVal);
    const step =
      span <= 50
        ? 10
        : span <= 200
          ? 25
          : span <= 500
            ? 50
            : span <= 1200
              ? 100
              : 200;
    const yMax = Math.max(step, Math.ceil((maxVal * 1.08) / step) * step);
    const yMin =
      minVal < 0 ? Math.floor((minVal * 1.12) / step) * step : 0;
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) =>
      Math.round(yMin + (yMax - yMin) * r)
    );
    return { yMin, yMax, yTicks };
  }, [visibleSeries]);

  const toggleSlot = (slot: number) => {
    setHiddenSlots((prev) => {
      const next = new Set(prev);
      if (next.has(slot)) {
        next.delete(slot);
      } else if (seriesList.length - next.size > 1) {
        next.add(slot);
      }
      return next;
    });
  };

  if (turns.length === 0 || seriesList.length === 0) {
    return (
      <div className="stats-chart-empty">
        本场对局暂未附带回合采样曲线数据（使用整合包新版结算导出时会自动记录 T1~终局的科/文/粮/锤增长线）。
      </div>
    );
  }

  const W = 820;
  const H = 300;
  const PAD_L = 50;
  const PAD_R = 20;
  const PAD_T = 18;
  const PAD_B = 34;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const xAt = (index: number) => {
    if (turns.length <= 1) {
      return PAD_L + plotW / 2;
    }
    return PAD_L + (index / (turns.length - 1)) * plotW;
  };
  const yAt = (value: number) => {
    const clamped = Math.max(
      chartBounds.yMin,
      Math.min(value, chartBounds.yMax)
    );
    const range = Math.max(1, chartBounds.yMax - chartBounds.yMin);
    return PAD_T + plotH - ((clamped - chartBounds.yMin) / range) * plotH;
  };

  const activeHoverIdx =
    hoverIndex !== null && hoverIndex >= 0 && hoverIndex < turns.length
      ? hoverIndex
      : turns.length - 1;
  const hoveredRows = visibleSeries
    .map((s) => ({
      player: s.player,
      color: s.color,
      value: s.values[activeHoverIdx] ?? 0,
    }))
    .sort((a, b) => b.value - a.value);

  return (
    <div className="stats-chart-box">
      <div className="stats-chart-toolbar">
        <div className="pill-group" role="tablist" aria-label="切换产出曲线指标">
          {availableMetrics.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={metric === item.key}
              className={`filter-pill${metric === item.key ? ' is-active' : ''}`}
              onClick={() => setMetric(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="stats-chart-controls">
          <label className="stats-mini-toggle">
            <input
              type="checkbox"
              checked={colorByTeam}
              onChange={(e) => setColorByTeam(e.target.checked)}
            />
            <span>按队伍着色</span>
          </label>
          {hiddenSlots.size > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setHiddenSlots(new Set())}
            >
              显示全部玩家
            </button>
          )}
        </div>
      </div>

      <div className="stats-chart-stage">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="stats-svg-chart"
          role="img"
          aria-label={`对局${activeMetric.label}增长折线图`}
          onMouseLeave={() => setHoverIndex(null)}
        >
          {/* Y 轴网格线与刻度 */}
          {chartBounds.yTicks.map((tick) => {
            const y = yAt(tick);
            return (
              <g key={tick}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={W - PAD_R}
                  y2={y}
                  className="stats-grid-line"
                />
                <text
                  x={PAD_L - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="stats-axis-text"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* 负值回合金场景下的零基准线 */}
          {chartBounds.yMin < 0 && (
            <line
              x1={PAD_L}
              y1={yAt(0)}
              x2={W - PAD_R}
              y2={yAt(0)}
              stroke="var(--text-muted)"
              strokeWidth={1.2}
              strokeDasharray="4 3"
            />
          )}

          {/* X 轴回合刻度 */}
          {turns.map((turn, idx) => {
            const step = turns.length > 14 ? Math.ceil(turns.length / 10) : 1;
            const showLabel =
              idx === 0 || idx === turns.length - 1 || idx % step === 0;
            if (!showLabel) {
              return null;
            }
            return (
              <text
                key={`${turn}-${idx}`}
                x={xAt(idx)}
                y={H - 10}
                textAnchor="middle"
                className="stats-axis-text"
              >
                T{turn}
              </text>
            );
          })}

          {/* 悬停竖向参考线 */}
          <line
            x1={xAt(activeHoverIdx)}
            y1={PAD_T}
            x2={xAt(activeHoverIdx)}
            y2={H - PAD_B}
            className="stats-hover-guide"
          />

          {/* 玩家折线 */}
          {visibleSeries.map((s) => {
            const points = s.values
              .slice(0, turns.length)
              .map((v, idx) => `${xAt(idx).toFixed(1)},${yAt(v).toFixed(1)}`)
              .join(' ');
            const dotVal = s.values[activeHoverIdx] ?? 0;
            return (
              <g key={s.player.slot}>
                <polyline
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2.2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={points}
                />
                <circle
                  cx={xAt(activeHoverIdx)}
                  cy={yAt(dotVal)}
                  r={4}
                  fill={s.color}
                  stroke="var(--bg-surface)"
                  strokeWidth={1.6}
                />
              </g>
            );
          })}

          {/* 隐形鼠标与移动端触控捕捉列（支持悬停与手机点击查看任意回合全员数值） */}
          {turns.map((turn, idx) => {
            const colW = plotW / Math.max(1, turns.length);
            const rx = Math.max(PAD_L, xAt(idx) - colW / 2);
            return (
              <rect
                key={`hit-${turn}-${idx}`}
                x={rx}
                y={PAD_T}
                width={colW}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIndex(idx)}
                onClick={() => setHoverIndex(idx)}
                onTouchStart={() => setHoverIndex(idx)}
              />
            );
          })}
        </svg>

        {/* 悬停回合明细快照条 */}
        <div className="stats-hover-readout">
          <div className="stats-hover-head">
            <span>
              <strong>T{turns[activeHoverIdx]}</strong> 回合 · {activeMetric.label}
              （{activeMetric.unit}）
            </span>
            <span className="stats-hover-tip">
              鼠标移过折线可查看任意回合，点击下方图例可单独筛选玩家
            </span>
          </div>
          <div className="stats-hover-chips">
            {hoveredRows.map((row) => (
              <span key={row.player.slot} className="stats-readout-chip">
                <span
                  className="stats-legend-dot"
                  style={{ backgroundColor: row.color }}
                />
                <span className="stats-readout-name">
                  {row.player.playerName}
                </span>
                <span className="stats-readout-val">
                  {activeMetric.signed && row.value > 0
                    ? `+${row.value}`
                    : row.value}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 可点击图例 */}
      <div className="stats-legend-bar">
        {seriesList.map((s) => {
          const isHidden = hiddenSlots.has(s.player.slot);
          return (
            <button
              key={s.player.slot}
              type="button"
              className={`stats-legend-btn${isHidden ? ' is-muted' : ''}`}
              onClick={() => toggleSlot(s.player.slot)}
              title="点击显示或隐藏该玩家曲线"
            >
              <span
                className="stats-legend-dot"
                style={{ backgroundColor: s.color }}
              />
              <span>
                T{s.player.team} · {s.player.playerName}（{s.player.leaderName}）
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default YieldCurvesChart;
