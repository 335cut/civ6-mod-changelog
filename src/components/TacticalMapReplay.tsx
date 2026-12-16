import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  MapReplayCityEvent,
  MapReplayCombatEvent,
  MapReplayLuxury,
  MatchMapReplay,
  MatchPlayerRecord,
} from '../types/match-stats';

interface TacticalMapReplayProps {
  replay: MatchMapReplay;
  players: readonly MatchPlayerRecord[];
  totalTurns: number;
}

type CombatLayerMode = 'window' | 'heatmap' | 'off';

const PLAYER_COLORS = [
  '#3b82f6', // 钴蓝
  '#10b981', // 翠绿
  '#f59e0b', // 琥珀
  '#a855f7', // 紫罗兰
  '#ef4444', // 猩红
  '#06b6d4', // 青蓝
  '#ec4899', // 玫红
  '#84cc16', // 嫩绿
  '#f97316', // 橙色
  '#14b8a6', // 蓝绿
  '#6366f1', // 靛蓝
  '#eab308', // 金黄
];

const TEAM_COLORS = ['#2563eb', '#e11d48', '#059669', '#d97706', '#7c3aed'];

const TERRAIN_INFO: Record<string, { fill: string; label: string }> = {
  O: { fill: '#152c4a', label: '海洋' },
  C: { fill: '#224c75', label: '海岸' },
  I: { fill: '#a9c7dc', label: '浮冰' },
  G: { fill: '#6c9c43', label: '草原' },
  g: { fill: '#5b8637', label: '草原丘陵' },
  P: { fill: '#9c9b49', label: '平原' },
  p: { fill: '#85843c', label: '平原丘陵' },
  D: { fill: '#d1b97a', label: '沙漠' },
  d: { fill: '#baa264', label: '沙漠丘陵' },
  T: { fill: '#8a9594', label: '冻土' },
  t: { fill: '#717d7c', label: '冻土丘陵' },
  S: { fill: '#d6e0e7', label: '雪地' },
  s: { fill: '#bcc8d1', label: '雪地丘陵' },
  F: { fill: '#3d6f30', label: '森林' },
  J: { fill: '#285e2c', label: '雨林' },
  Z: { fill: '#577b59', label: '沼泽' },
  M: { fill: '#474f57', label: '山脉' },
  W: { fill: '#d9a426', label: '自然奇观' },
};

/**
 * 解码 RLE 行程压缩的地形编码串（如 "O12C2G3..."）
 */
function decodeTerrainRle(rle: string, totalPlots: number): string[] {
  const result = new Array<string>(totalPlots).fill('O');
  let cursor = 0;
  let i = 0;
  const len = rle.length;
  while (i < len && cursor < totalPlots) {
    const ch = rle[i];
    i += 1;
    let numStr = '';
    while (i < len && rle[i] >= '0' && rle[i] <= '9') {
      numStr += rle[i];
      i += 1;
    }
    const count = numStr ? Math.min(totalPlots - cursor, Number(numStr)) : 1;
    for (let k = 0; k < count; k += 1) {
      result[cursor] = ch;
      cursor += 1;
    }
  }
  return result;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * 文明 6 奇数行右偏（odd-r, pointy-top）六边形相邻 6 方向偏移
 * 对应六边形 6 条边（顺时针：东北、东、东南、西南、西、西北）
 */
const EVEN_ROW_DIRS: ReadonlyArray<[number, number]> = [
  [0, 1], // NE (y+1, x)
  [1, 0], // E  (y, x+1)
  [0, -1], // SE (y-1, x)
  [-1, -1], // SW (y-1, x-1)
  [-1, 0], // W  (y, x-1)
  [-1, 1], // NW (y+1, x-1)
];

const ODD_ROW_DIRS: ReadonlyArray<[number, number]> = [
  [1, 1], // NE (y+1, x+1)
  [1, 0], // E  (y, x+1)
  [1, -1], // SE (y-1, x+1)
  [0, -1], // SW (y-1, x)
  [-1, 0], // W  (y, x-1)
  [0, 1], // NW (y+1, x)
];

const SQRT3 = Math.sqrt(3);

/**
 * 2D 六边形战术复盘地图（一期）
 * 支持：高清地形底图 / 出生点与奢侈分布 / 领土扩张时间轴回放 / 坐城与攻城路线 / PVP 战斗与阵亡热点图
 */
export const TacticalMapReplay: React.FC<TacticalMapReplayProps> = ({
  replay,
  players,
  totalTurns,
}) => {
  const maxTurn = useMemo(() => {
    let m = Math.max(1, totalTurns);
    for (const f of replay.frames) if (f.t > m) m = f.t;
    for (const c of replay.cities) if (c.t > m) m = c.t;
    for (const cb of replay.combats) if (cb.t > m) m = cb.t;
    return m;
  }, [replay.cities, replay.combats, replay.frames, totalTurns]);

  const [activeTurn, setActiveTurn] = useState<number>(maxTurn);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState<1 | 2 | 4>(2);
  const [colorByTeam, setColorByTeam] = useState(false);
  const [showTerritory, setShowTerritory] = useState(true);
  const [showCityRoutes, setShowCityRoutes] = useState(true);
  const [showLuxuries, setShowLuxuries] = useState(true);
  const [combatMode, setCombatMode] = useState<CombatLayerMode>('heatmap');
  const [hoverHex, setHoverHex] = useState<{ x: number; y: number } | null>(
    null
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // 切换对局时重置到终局回合
  useEffect(() => {
    setActiveTurn(maxTurn);
    setIsPlaying(false);
  }, [maxTurn, replay]);

  // 自动播放时间轴定时器
  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    const intervalMs = Math.max(90, Math.round(320 / playSpeed));
    const timer = window.setInterval(() => {
      setActiveTurn((prev) => {
        if (prev >= maxTurn) {
          setIsPlaying(false);
          return maxTurn;
        }
        const step = maxTurn > 120 ? 3 : maxTurn > 60 ? 2 : 1;
        return Math.min(maxTurn, prev + step);
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, maxTurn, playSpeed]);

  // 玩家颜色与资料查表（按 1-based slot）
  const playerMap = useMemo(() => {
    const map = new Map<
      number,
      { player: MatchPlayerRecord; color: string; teamColor: string }
    >();
    players.forEach((p, idx) => {
      map.set(p.slot, {
        player: p,
        color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
        teamColor: TEAM_COLORS[Math.max(0, p.team - 1) % TEAM_COLORS.length],
      });
    });
    return map;
  }, [players]);

  const getSlotColor = (slot: number) => {
    const entry = playerMap.get(slot);
    if (!entry) return '#94a3b8';
    return colorByTeam ? entry.teamColor : entry.color;
  };

  // 解码静态地形
  const terrainGrid = useMemo(
    () => decodeTerrainRle(replay.t, replay.w * replay.h),
    [replay.h, replay.t, replay.w]
  );

  // 奢侈按坐标查表（供悬停读数）
  const luxuryByCoord = useMemo(() => {
    const map = new Map<string, MapReplayLuxury>();
    for (const item of replay.lux) {
      map.set(`${item.x},${item.y}`, item);
    }
    return map;
  }, [replay.lux]);

  // 按当前回合重建领土网格与各玩家占格统计
  const { ownerGrid, tileCountBySlot } = useMemo(() => {
    const grid = new Uint8Array(replay.w * replay.h);
    for (const frame of replay.frames) {
      if (frame.t > activeTurn) {
        break;
      }
      const d = frame.d;
      for (let i = 0; i + 1 < d.length; i += 2) {
        const idx = d[i];
        if (idx >= 0 && idx < grid.length) {
          grid[idx] = d[i + 1];
        }
      }
    }
    const counts = new Map<number, number>();
    for (let i = 0; i < grid.length; i += 1) {
      const s = grid[i];
      if (s > 0) {
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }
    return { ownerGrid: grid, tileCountBySlot: counts };
  }, [activeTurn, replay.frames, replay.h, replay.w]);

  // 按当前回合推导各座城市存活/易主/摧毁状态 + 各玩家坐城顺序路线
  const { activeCities, cityEventsByCoord, foundingRoutes, cityCountBySlot } =
    useMemo(() => {
      const live = new Map<
        string,
        {
          x: number;
          y: number;
          ownerSlot: number;
          name: string;
          cap: boolean;
          foundedTurn: number;
          capturedTurn: number | null;
          razedTurn: number | null;
          fromSlot?: number;
        }
      >();
      const evByCoord = new Map<string, MapReplayCityEvent[]>();
      const routes = new Map<number, Array<{ x: number; y: number; t: number }>>();

      for (const ev of replay.cities) {
        if (ev.t > activeTurn) {
          continue;
        }
        const key = `${ev.x},${ev.y}`;
        const list = evByCoord.get(key) ?? [];
        list.push(ev);
        evByCoord.set(key, list);

        if (ev.k === 'f') {
          live.set(key, {
            x: ev.x,
            y: ev.y,
            ownerSlot: ev.s,
            name: ev.n,
            cap: Boolean(ev.cap),
            foundedTurn: ev.t,
            capturedTurn: null,
            razedTurn: null,
          });
          const r = routes.get(ev.s) ?? [];
          r.push({ x: ev.x, y: ev.y, t: ev.t });
          routes.set(ev.s, r);
        } else if (ev.k === 'c') {
          const prev = live.get(key);
          live.set(key, {
            x: ev.x,
            y: ev.y,
            ownerSlot: ev.s,
            name: ev.n || prev?.name || '城市',
            cap: prev?.cap ?? false,
            foundedTurn: prev?.foundedTurn ?? ev.t,
            capturedTurn: ev.t,
            razedTurn: null,
            fromSlot: ev.from ?? prev?.ownerSlot,
          });
        } else if (ev.k === 'r') {
          const prev = live.get(key);
          if (prev) {
            live.set(key, { ...prev, razedTurn: ev.t });
          } else {
            live.set(key, {
              x: ev.x,
              y: ev.y,
              ownerSlot: ev.s,
              name: ev.n,
              cap: false,
              foundedTurn: ev.t,
              capturedTurn: null,
              razedTurn: ev.t,
            });
          }
        }
      }

      const cityCounts = new Map<number, number>();
      for (const c of live.values()) {
        if (c.razedTurn === null) {
          cityCounts.set(c.ownerSlot, (cityCounts.get(c.ownerSlot) ?? 0) + 1);
        }
      }

      return {
        activeCities: Array.from(live.values()),
        cityEventsByCoord: evByCoord,
        foundingRoutes: routes,
        cityCountBySlot: cityCounts,
      };
    }, [activeTurn, replay.cities]);

  // 关键战局快进节点（开局、首战、首次破城、最大战损回合、终局）
  const milestones = useMemo(() => {
    const out: Array<{ label: string; turn: number }> = [
      { label: '开局 T1', turn: 1 },
    ];
    const firstCombat = replay.combats[0];
    if (firstCombat && firstCombat.t > 1) {
      out.push({ label: `首战 T${firstCombat.t}`, turn: firstCombat.t });
    }
    const firstCapture = replay.cities.find((c) => c.k === 'c');
    if (firstCapture) {
      out.push({
        label: `破城(${firstCapture.n}) T${firstCapture.t}`,
        turn: firstCapture.t,
      });
    }
    // 找交火最激烈的 5 回合区间
    if (replay.combats.length >= 4) {
      const byTurn = new Map<number, number>();
      for (const cb of replay.combats) {
        const bucket = Math.round(cb.t / 5) * 5 || 1;
        byTurn.set(bucket, (byTurn.get(bucket) ?? 0) + 1);
      }
      let peakTurn = 0;
      let peakCount = 0;
      for (const [t, cnt] of byTurn.entries()) {
        if (cnt > peakCount) {
          peakCount = cnt;
          peakTurn = t;
        }
      }
      if (
        peakTurn > 1 &&
        peakTurn < maxTurn &&
        !out.some((m) => Math.abs(m.turn - peakTurn) <= 3)
      ) {
        out.push({ label: `决战高峰 T${peakTurn}`, turn: peakTurn });
      }
    }
    if (maxTurn > 1) {
      out.push({ label: `终局 T${maxTurn}`, turn: maxTurn });
    }
    return out;
  }, [maxTurn, replay.cities, replay.combats]);

  // 计算画布逻辑尺寸（自适应地图宽高比，支持高分屏清晰渲染）
  const layout = useMemo(() => {
    const targetW = 920;
    const pad = 16;
    const rByW = (targetW - pad * 2) / ((replay.w + 0.5) * SQRT3);
    const maxH = 560;
    const rByH = (maxH - pad * 2) / (replay.h * 1.5 + 0.5);
    const R = Math.max(4.5, Math.min(13, rByW, rByH));
    const hexW = SQRT3 * R;
    const rowH = 1.5 * R;
    const width = Math.ceil(pad * 2 + (replay.w + 0.5) * hexW);
    const height = Math.ceil(pad * 2 + replay.h * rowH + 0.5 * R);
    return { R, hexW, rowH, pad, width, height };
  }, [replay.h, replay.w]);

  const hexCenter = (x: number, y: number) => ({
    cx: layout.pad + (x + (y % 2 === 1 ? 0.5 : 0)) * layout.hexW + layout.hexW / 2,
    cy: layout.pad + (replay.h - 1 - y) * layout.rowH + layout.R,
  });

  // Canvas 主渲染管线
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(layout.width * dpr);
    canvas.height = Math.round(layout.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { R, hexW, rowH, pad } = layout;

    // 1. 深海背景
    ctx.fillStyle = '#0c1a2e';
    ctx.fillRect(0, 0, layout.width, layout.height);

    // 预计算六边形 6 个顶点相对偏移（pointy-top，从顶角顺时针：-90°, -30°, 30°, 90°, 150°, 210°）
    const vx: number[] = [];
    const vy: number[] = [];
    for (let k = 0; k < 6; k += 1) {
      const ang = (Math.PI / 180) * (60 * k - 90);
      vx.push(Math.cos(ang) * (R + 0.35));
      vy.push(Math.sin(ang) * (R + 0.35));
    }

    // 2. 绘制基础六边形地形与地貌
    for (let y = 0; y < replay.h; y += 1) {
      const oddOffset = y % 2 === 1 ? 0.5 : 0;
      const cy = pad + (replay.h - 1 - y) * rowH + R;
      for (let x = 0; x < replay.w; x += 1) {
        const idx = y * replay.w + x;
        const code = terrainGrid[idx] || 'O';
        const info = TERRAIN_INFO[code] ?? TERRAIN_INFO.G;
        const cx = pad + (x + oddOffset) * hexW + hexW / 2;

        ctx.beginPath();
        ctx.moveTo(cx + vx[0], cy + vy[0]);
        for (let k = 1; k < 6; k += 1) {
          ctx.lineTo(cx + vx[k], cy + vy[k]);
        }
        ctx.closePath();
        ctx.fillStyle = info.fill;
        ctx.fill();

        // 细微陆地六边形纹理线
        if (code !== 'O' && code !== 'C') {
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }

        // 丘陵高光弧
        if (
          code === 'g' ||
          code === 'p' ||
          code === 'd' ||
          code === 't' ||
          code === 's'
        ) {
          ctx.beginPath();
          ctx.arc(cx, cy + R * 0.15, R * 0.42, Math.PI * 1.15, Math.PI * 1.85);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // 山脉雪顶三角
        if (code === 'M') {
          ctx.beginPath();
          ctx.moveTo(cx, cy - R * 0.58);
          ctx.lineTo(cx + R * 0.52, cy + R * 0.42);
          ctx.lineTo(cx - R * 0.52, cy + R * 0.42);
          ctx.closePath();
          ctx.fillStyle = '#2d343c';
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(cx, cy - R * 0.58);
          ctx.lineTo(cx + R * 0.2, cy - R * 0.18);
          ctx.lineTo(cx - R * 0.2, cy - R * 0.18);
          ctx.closePath();
          ctx.fillStyle = '#e2e8f0';
          ctx.fill();
        }

        // 森林/雨林小树冠点
        if (code === 'F' || code === 'J') {
          ctx.fillStyle =
            code === 'J' ? 'rgba(12, 46, 20, 0.55)' : 'rgba(20, 58, 22, 0.48)';
          ctx.beginPath();
          ctx.arc(cx - R * 0.22, cy - R * 0.08, R * 0.24, 0, Math.PI * 2);
          ctx.arc(cx + R * 0.22, cy + R * 0.12, R * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }

        // 自然奇观金芒
        if (code === 'W') {
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }
    }

    // 3. 领土版图填色 + 锐利政治国界线
    if (showTerritory) {
      for (let y = 0; y < replay.h; y += 1) {
        const oddOffset = y % 2 === 1 ? 0.5 : 0;
        const dirs = y % 2 === 1 ? ODD_ROW_DIRS : EVEN_ROW_DIRS;
        const cy = pad + (replay.h - 1 - y) * rowH + R;
        for (let x = 0; x < replay.w; x += 1) {
          const idx = y * replay.w + x;
          const owner = ownerGrid[idx];
          if (owner === 0) continue;

          const baseColor = getSlotColor(owner);
          const cx = pad + (x + oddOffset) * hexW + hexW / 2;

          ctx.beginPath();
          ctx.moveTo(cx + vx[0], cy + vy[0]);
          for (let k = 1; k < 6; k += 1) {
            ctx.lineTo(cx + vx[k], cy + vy[k]);
          }
          ctx.closePath();
          ctx.fillStyle = hexToRgba(baseColor, 0.4);
          ctx.fill();

          // 仅在外边界描粗边，呈现清晰文明版图轮廓
          ctx.strokeStyle = baseColor;
          ctx.lineWidth = Math.max(1.4, R * 0.22);
          ctx.lineCap = 'round';
          for (let k = 0; k < 6; k += 1) {
            const nx = x + dirs[k][0];
            const ny = y + dirs[k][1];
            const neighborOwner =
              nx >= 0 && nx < replay.w && ny >= 0 && ny < replay.h
                ? ownerGrid[ny * replay.w + nx]
                : 0;
            if (neighborOwner !== owner) {
              const nextK = (k + 1) % 6;
              ctx.beginPath();
              ctx.moveTo(cx + vx[k], cy + vy[k]);
              ctx.lineTo(cx + vx[nextK], cy + vy[nextK]);
              ctx.stroke();
            }
          }
        }
      }
    }

    // 4. 奢侈资源宝石菱形图标
    if (showLuxuries && replay.lux.length > 0) {
      const sz = Math.max(2.6, R * 0.36);
      for (const item of replay.lux) {
        const { cx, cy } = hexCenter(item.x, item.y);
        ctx.beginPath();
        ctx.moveTo(cx, cy - sz);
        ctx.lineTo(cx + sz, cy);
        ctx.lineTo(cx, cy + sz);
        ctx.lineTo(cx - sz, cy);
        ctx.closePath();
        ctx.fillStyle = '#e879f9';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
    }

    // 5. 出生点底圈
    for (const sp of replay.spawns) {
      const { cx, cy } = hexCenter(sp.x, sp.y);
      const col = getSlotColor(sp.s);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(5.5, R * 0.8), 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba(col, 0.65);
      ctx.setLineDash([2.5, 2.5]);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 6. 坐城开拓连线（1城 → 2城 → 3城）+ 城池/攻占/烧城标记
    if (showCityRoutes) {
      for (const [slot, pts] of foundingRoutes.entries()) {
        if (pts.length < 2) continue;
        const col = getSlotColor(slot);
        ctx.beginPath();
        const first = hexCenter(pts[0].x, pts[0].y);
        ctx.moveTo(first.cx, first.cy);
        for (let i = 1; i < pts.length; i += 1) {
          const next = hexCenter(pts[i].x, pts[i].y);
          ctx.lineTo(next.cx, next.cy);
        }
        ctx.strokeStyle = hexToRgba(col, 0.85);
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      for (const city of activeCities) {
        const { cx, cy } = hexCenter(city.x, city.y);
        const col = getSlotColor(city.ownerSlot);
        const radius = city.cap ? Math.max(5.4, R * 0.68) : Math.max(3.8, R * 0.48);

        if (city.razedTurn !== null) {
          // 烧城废墟红叉
          ctx.strokeStyle = '#f87171';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx - radius, cy - radius);
          ctx.lineTo(cx + radius, cy + radius);
          ctx.moveTo(cx + radius, cy - radius);
          ctx.lineTo(cx - radius, cy + radius);
          ctx.stroke();
          continue;
        }

        // 攻占易主脉冲环
        if (city.capturedTurn !== null) {
          ctx.beginPath();
          ctx.arc(cx, cy, radius + 3.2, 0, Math.PI * 2);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.strokeStyle = city.cap ? '#fde047' : '#ffffff';
        ctx.lineWidth = city.cap ? 2.1 : 1.4;
        ctx.stroke();

        // 首都实心小金点
        if (city.cap) {
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(1.8, radius * 0.36), 0, Math.PI * 2);
          ctx.fillStyle = '#fef08a';
          ctx.fill();
        }
      }
    }

    // 7. PVP 战斗与阵亡热点图 + 进攻箭头
    if (combatMode !== 'off' && replay.combats.length > 0) {
      const visibleCombats = replay.combats.filter((cb) => {
        if (cb.t > activeTurn) return false;
        if (combatMode === 'window') {
          return activeTurn - cb.t <= 6;
        }
        return true;
      });

      // 热力光晕层
      for (const cb of visibleCombats) {
        const { cx, cy } = hexCenter(cb.x, cb.y);
        const heatRadius = Math.max(11, R * 1.9);
        const isKill = Boolean(cb.kill && cb.kill > 0);
        const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, heatRadius);
        grad.addColorStop(
          0,
          isKill ? 'rgba(239, 68, 68, 0.56)' : 'rgba(249, 115, 22, 0.34)'
        );
        grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, heatRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 进攻方向箭头 & 阵亡星标
      for (const cb of visibleCombats) {
        const target = hexCenter(cb.x, cb.y);
        const isKill = Boolean(cb.kill && cb.kill > 0);

        if (
          cb.ax !== undefined &&
          cb.ay !== undefined &&
          (cb.ax !== cb.x || cb.ay !== cb.y)
        ) {
          const origin = hexCenter(cb.ax, cb.ay);
          const dx = target.cx - origin.cx;
          const dy = target.cy - origin.cy;
          const dist = Math.hypot(dx, dy);
          if (dist > 3) {
            const angle = Math.atan2(dy, dx);
            ctx.strokeStyle = isKill
              ? 'rgba(254, 202, 202, 0.9)'
              : 'rgba(253, 186, 116, 0.72)';
            ctx.lineWidth = isKill ? 1.8 : 1.25;
            ctx.beginPath();
            ctx.moveTo(origin.cx, origin.cy);
            ctx.lineTo(target.cx, target.cy);
            ctx.stroke();

            // 箭头尖端
            const headLen = Math.min(6, dist * 0.45);
            ctx.beginPath();
            ctx.moveTo(target.cx, target.cy);
            ctx.lineTo(
              target.cx - headLen * Math.cos(angle - Math.PI / 6),
              target.cy - headLen * Math.sin(angle - Math.PI / 6)
            );
            ctx.moveTo(target.cx, target.cy);
            ctx.lineTo(
              target.cx - headLen * Math.cos(angle + Math.PI / 6),
              target.cy - headLen * Math.sin(angle + Math.PI / 6)
            );
            ctx.stroke();
          }
        }

        if (isKill) {
          ctx.beginPath();
          ctx.arc(target.cx, target.cy, Math.max(3, R * 0.36), 0, Math.PI * 2);
          ctx.fillStyle = '#ef4444';
          ctx.fill();
          ctx.strokeStyle = '#fef2f2';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }
    }

    // 8. 鼠标悬停地块高亮框
    if (hoverHex) {
      const { cx, cy } = hexCenter(hoverHex.x, hoverHex.y);
      ctx.beginPath();
      ctx.moveTo(cx + vx[0], cy + vy[0]);
      for (let k = 1; k < 6; k += 1) {
        ctx.lineTo(cx + vx[k], cy + vy[k]);
      }
      ctx.closePath();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }, [
    activeCities,
    activeTurn,
    colorByTeam,
    combatMode,
    foundingRoutes,
    hoverHex,
    layout,
    ownerGrid,
    playerMap,
    replay.combats,
    replay.h,
    replay.lux,
    replay.spawns,
    replay.w,
    showCityRoutes,
    showLuxuries,
    showTerritory,
    terrainGrid,
  ]);

  // 鼠标位置反查最近六边形坐标
  const handlePointerMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * layout.width;
    const my = ((e.clientY - rect.top) / rect.height) * layout.height;

    const estRowFromTop = Math.round((my - layout.pad - layout.R) / layout.rowH);
    const estY = replay.h - 1 - estRowFromTop;
    let best: { x: number; y: number } | null = null;
    let bestDist = layout.R * 1.15;

    for (let dy = -1; dy <= 1; dy += 1) {
      const y = estY + dy;
      if (y < 0 || y >= replay.h) continue;
      const oddOffset = y % 2 === 1 ? 0.5 : 0;
      const estX = Math.round(
        (mx - layout.pad - layout.hexW / 2) / layout.hexW - oddOffset
      );
      for (let dx = -1; dx <= 1; dx += 1) {
        const x = estX + dx;
        if (x < 0 || x >= replay.w) continue;
        const c = hexCenter(x, y);
        const dist = Math.hypot(mx - c.cx, my - c.cy);
        if (dist < bestDist) {
          bestDist = dist;
          best = { x, y };
        }
      }
    }
    setHoverHex(best);
  };

  // 悬停地块详情汇总
  const hoverDetails = useMemo(() => {
    if (!hoverHex) return null;
    const idx = hoverHex.y * replay.w + hoverHex.x;
    const code = terrainGrid[idx] || 'O';
    const terrainLabel = TERRAIN_INFO[code]?.label ?? '未知地块';
    const ownerSlot = ownerGrid[idx];
    const ownerEntry = ownerSlot > 0 ? playerMap.get(ownerSlot) : null;
    const lux = luxuryByCoord.get(`${hoverHex.x},${hoverHex.y}`) ?? null;
    const cityEvents =
      cityEventsByCoord.get(`${hoverHex.x},${hoverHex.y}`) ?? [];
    const hexCombats: MapReplayCombatEvent[] = replay.combats.filter(
      (cb) =>
        cb.t <= activeTurn && cb.x === hoverHex.x && cb.y === hoverHex.y
    );
    return {
      x: hoverHex.x,
      y: hoverHex.y,
      terrainLabel,
      ownerName: ownerEntry
        ? `${ownerEntry.player.playerName}（${ownerEntry.player.leaderName}）`
        : '无主地块',
      lux,
      cityEvents,
      hexCombats,
    };
  }, [
    activeTurn,
    cityEventsByCoord,
    hoverHex,
    luxuryByCoord,
    ownerGrid,
    playerMap,
    replay.combats,
    replay.w,
    terrainGrid,
  ]);

  const combatsUpToTurn = useMemo(
    () => replay.combats.filter((cb) => cb.t <= activeTurn),
    [activeTurn, replay.combats]
  );
  const killsUpToTurn = useMemo(
    () => combatsUpToTurn.filter((cb) => cb.kill && cb.kill > 0).length,
    [combatsUpToTurn]
  );

  return (
    <div className="stats-map-wrap">
      {/* 顶部图层控制栏 */}
      <div className="stats-map-toolbar">
        <div className="stats-map-toggles">
          <label className="stats-mini-toggle">
            <input
              type="checkbox"
              checked={showTerritory}
              onChange={(e) => setShowTerritory(e.target.checked)}
            />
            <span>领土扩张</span>
          </label>
          <label className="stats-mini-toggle">
            <input
              type="checkbox"
              checked={showCityRoutes}
              onChange={(e) => setShowCityRoutes(e.target.checked)}
            />
            <span>坐城/攻城路线</span>
          </label>
          <label className="stats-mini-toggle">
            <input
              type="checkbox"
              checked={showLuxuries}
              onChange={(e) => setShowLuxuries(e.target.checked)}
            />
            <span>奢侈分布 ({replay.lux.length})</span>
          </label>
          <label className="stats-mini-toggle">
            <input
              type="checkbox"
              checked={colorByTeam}
              onChange={(e) => setColorByTeam(e.target.checked)}
            />
            <span>按队伍着色</span>
          </label>
        </div>

        <div className="pill-group" role="group" aria-label="PVP 交火热点显示模式">
          <span className="pill-group-label">PVP 交火</span>
          {(
            [
              ['heatmap', `全盘热力 (${combatsUpToTurn.length})`],
              ['window', '当前回合动态'],
              ['off', '隐藏'],
            ] as Array<[CombatLayerMode, string]>
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={`filter-pill${combatMode === mode ? ' is-active' : ''}`}
              onClick={() => setCombatMode(mode)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Canvas 高清六边形战略地图画布 */}
      <div className="stats-map-stage">
        <canvas
          ref={canvasRef}
          className="stats-map-canvas"
          style={{ aspectRatio: `${layout.width} / ${layout.height}` }}
          onMouseMove={handlePointerMove}
          onMouseLeave={() => setHoverHex(null)}
        />

        {/* 回合时间轴播放条 */}
        <div className="stats-map-timeline">
          <div className="stats-map-play-controls">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                if (activeTurn >= maxTurn) {
                  setActiveTurn(1);
                }
                setIsPlaying((prev) => !prev);
              }}
            >
              {isPlaying ? '暂停回放' : activeTurn >= maxTurn ? '重播全盘' : '播放演变'}
            </button>

            <div className="stats-speed-group">
              {([1, 2, 4] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  className={`filter-pill${playSpeed === spd ? ' is-active' : ''}`}
                  onClick={() => setPlaySpeed(spd)}
                >
                  {spd}x
                </button>
              ))}
            </div>

            <span className="stats-map-turn-readout">
              当前：<strong>T{activeTurn}</strong> / T{maxTurn} · 累计交火{' '}
              <strong>{combatsUpToTurn.length}</strong> 次（击杀{' '}
              <strong>{killsUpToTurn}</strong>）
            </span>
          </div>

          <input
            type="range"
            min={1}
            max={maxTurn}
            value={activeTurn}
            aria-label="拖动回放回合进度"
            className="stats-map-slider"
            onChange={(e) => {
              setIsPlaying(false);
              setActiveTurn(Number(e.target.value));
            }}
          />

          <div className="stats-map-milestones">
            {milestones.map((m) => (
              <button
                key={`${m.label}-${m.turn}`}
                type="button"
                className={`filter-pill${activeTurn === m.turn ? ' is-active' : ''}`}
                onClick={() => {
                  setIsPlaying(false);
                  setActiveTurn(m.turn);
                }}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* 地块悬停侦察信息条 */}
        <div className="stats-map-inspector">
          {hoverDetails ? (
            <>
              <span className="stats-mono-cell">
                ({hoverDetails.x}, {hoverDetails.y}) · {hoverDetails.terrainLabel}
              </span>
              <span>归属：{hoverDetails.ownerName}</span>
              {hoverDetails.lux && (
                <span className="stats-map-lux-tag">
                  ◆ 奢侈：{hoverDetails.lux.n}
                </span>
              )}
              {hoverDetails.cityEvents.length > 0 && (
                <span className="stats-map-city-tag">
                  城市：
                  {hoverDetails.cityEvents
                    .map((ev) => {
                      const p = playerMap.get(ev.s)?.player.playerName ?? `槽位${ev.s}`;
                      if (ev.k === 'f') return `T${ev.t} ${p} 建立「${ev.n}」`;
                      if (ev.k === 'c') return `T${ev.t} ${p} 攻占「${ev.n}」`;
                      return `T${ev.t} 「${ev.n}」被摧毁`;
                    })
                    .join(' → ')}
                </span>
              )}
              {hoverDetails.hexCombats.length > 0 && (
                <span className="stats-map-combat-tag">
                  ⚔ 本格爆发 {hoverDetails.hexCombats.length} 次 PVP 战斗（最高战力{' '}
                  {Math.max(...hoverDetails.hexCombats.map((c) => c.str))}）
                </span>
              )}
            </>
          ) : (
            <span className="stats-hover-tip">
              鼠标移过地图任意地块可查看地形、归属、奢侈、建城/破城记录及 PVP 战况；◆=奢侈、金边圆=首都、黄环=易主城、红点/箭头=PVP 交火与击杀
            </span>
          )}
        </div>
      </div>

      {/* 实时疆域版图与城市数图例 */}
      <div className="stats-legend-bar">
        {players.map((p) => {
          const col = getSlotColor(p.slot);
          const tiles = tileCountBySlot.get(p.slot) ?? 0;
          const cities = cityCountBySlot.get(p.slot) ?? 0;
          return (
            <span key={p.slot} className="stats-readout-chip">
              <span
                className="stats-legend-dot"
                style={{ backgroundColor: col }}
              />
              <span className="stats-readout-name">
                T{p.team} · {p.playerName}（{p.leaderName}）
              </span>
              <span className="stats-readout-val">
                {cities}城 / {tiles}格
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
};

export default TacticalMapReplay;
