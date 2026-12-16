import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  MapReplayCityEvent,
  MapReplayCombatEvent,
  MapReplayDistrict,
  MapReplayEmpirePlayerState,
  MapReplayLuxury,
  MapReplayStrategic,
  MapReplayUnitTrack,
  MapReplayWonder,
  MatchMapReplay,
  MatchPlayerRecord,
} from '../types/match-stats';

interface TacticalMapReplayProps {
  replay: MatchMapReplay;
  players: readonly MatchPlayerRecord[];
  totalTurns: number;
}

const PLAYER_COLORS = [
  '#22c55e', // 翠绿
  '#facc15', // 明黄
  '#3b82f6', // 皇家蓝
  '#ef4444', // 猩红
  '#f97316', // 活力橙
  '#a855f7', // 紫罗兰
  '#06b6d4', // 青蓝
  '#ec4899', // 玫红
  '#a3e635', // 柠檬绿
  '#fbbf24', // 琥珀
  '#6366f1', // 靛蓝
  '#fda4af', // 浅桃
];

const TEAM_COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#a855f7'];

const UNIT_ROLE_LABELS: Record<string, string> = {
  S: '侦察兵',
  T: '开拓者',
  B: '建造者',
  M: '近战单位',
  R: '远程单位',
  C: '骑兵单位',
  A: '抗骑兵',
  G: '攻城单位',
  N: '海军单位',
  E: '宗教/伟人',
  O: '其他单位',
};

const STRATEGIC_STYLE: Record<
  string,
  { fill: string; stroke: string; glyph: string }
> = {
  Fe: { fill: '#475569', stroke: '#cbd5e1', glyph: '铁' },
  Ho: { fill: '#92400e', stroke: '#fbbf24', glyph: '马' },
  Ni: { fill: '#7f1d1d', stroke: '#fca5a5', glyph: '硝' },
  Co: { fill: '#1e293b', stroke: '#94a3b8', glyph: '煤' },
  Oi: { fill: '#09090b', stroke: '#d4d4d8', glyph: '油' },
  Al: { fill: '#0c4a6e', stroke: '#7dd3fc', glyph: '铝' },
  Ur: { fill: '#1a2e05', stroke: '#a3e635', glyph: '铀' },
};

const DISTRICT_STYLE: Record<
  string,
  { fill: string; text: string; glyph: string; label: string }
> = {
  S: { fill: '#2563eb', text: '#ffffff', glyph: '科', label: '学院' },
  C: { fill: '#9333ea', text: '#ffffff', glyph: '文', label: '剧院' },
  E: { fill: '#dc2626', text: '#ffffff', glyph: '军', label: '军营' },
  G: { fill: '#eab308', text: '#111827', glyph: '商', label: '商业' },
  I: { fill: '#ea580c', text: '#ffffff', glyph: '工', label: '工业' },
  H: { fill: '#f1f5f9', text: '#0f172a', glyph: '圣', label: '圣地' },
  P: { fill: '#0891b2', text: '#ffffff', glyph: '港', label: '港口' },
  A: { fill: '#ec4899', text: '#ffffff', glyph: '乐', label: '娱乐' },
  V: { fill: '#f59e0b', text: '#111827', glyph: '政', label: '市政' },
  O: { fill: '#64748b', text: '#ffffff', glyph: '区', label: '区域' },
};

const WALL_LEVEL_LABELS: Record<number, string> = {
  1: '远古城墙',
  2: '中世纪城墙',
  3: '文艺复兴城墙',
};

const TERRAIN_INFO: Record<string, { fill: string; label: string }> = {
  O: { fill: '#123254', label: '海洋' },
  C: { fill: '#1c5382', label: '海岸' },
  I: { fill: '#d7e8f5', label: '冰川' },
  G: { fill: '#6c9d3f', label: '草原' },
  g: { fill: '#5b8933', label: '草原丘陵' },
  P: { fill: '#9f9b47', label: '平原' },
  p: { fill: '#89853b', label: '平原丘陵' },
  D: { fill: '#d7be7d', label: '沙漠' },
  d: { fill: '#bfa666', label: '沙漠丘陵' },
  T: { fill: '#8e9c9a', label: '冻土' },
  t: { fill: '#758482', label: '冻土丘陵' },
  S: { fill: '#dce6ee', label: '雪地' },
  s: { fill: '#c1cfd9', label: '雪地丘陵' },
  F: { fill: '#396f2d', label: '森林' },
  J: { fill: '#225e28', label: '雨林' },
  Z: { fill: '#547b59', label: '沼泽' },
  M: { fill: '#4c545c', label: '山脉' },
  W: { fill: '#e0a928', label: '自然奇观' },
};

const SQRT3 = Math.sqrt(3);

// 文明 6 奇偶行相邻 6 方向（顺时针：NE, E, SE, SW, W, NW）
const EVEN_DIRS: ReadonlyArray<[number, number]> = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, -1],
  [-1, 0],
  [-1, 1],
];
const ODD_DIRS: ReadonlyArray<[number, number]> = [
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [0, 1],
];

function decodeTerrainRle(rle: string, totalPlots: number): string[] {
  const result = new Array<string>(totalPlots).fill('O');
  let cursor = 0;
  let i = 0;
  while (i < rle.length && cursor < totalPlots) {
    const ch = rle[i];
    i += 1;
    let numStr = '';
    while (i < rle.length && rle[i] >= '0' && rle[i] <= '9') {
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

/** 标记六边形半径内的地块（供实时视野与缺省迷雾推导使用） */
function markHexRadius(
  target: Uint8Array,
  cx: number,
  cy: number,
  radius: number,
  w: number,
  h: number
) {
  const q: Array<[number, number, number]> = [[cx, cy, 0]];
  const visited = new Set<number>([cy * w + cx]);
  target[cy * w + cx] = 1;
  while (q.length > 0) {
    const [x, y, dist] = q.shift()!;
    if (dist >= radius) continue;
    const dirs = y % 2 === 1 ? ODD_DIRS : EVEN_DIRS;
    for (let k = 0; k < 6; k += 1) {
      const nx = x + dirs[k][0];
      const ny = y + dirs[k][1];
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const idx = ny * w + nx;
      if (visited.has(idx)) continue;
      visited.add(idx);
      target[idx] = 1;
      q.push([nx, ny, dist + 1]);
    }
  }
}

/** 在单位方块内绘制高辨识度矢量兵种图标 */
function drawUnitGlyph(
  ctx: CanvasRenderingContext2D,
  role: string,
  cx: number,
  cy: number,
  half: number,
  strokeColor: string
) {
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = Math.max(1.2, half * 0.28);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const r = half * 0.62;
  if (role === 'T') {
    // 开拓者：实心旗帜/五角星
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.45, cy + r * 0.7);
    ctx.lineTo(cx - r * 0.45, cy - r * 0.7);
    ctx.lineTo(cx + r * 0.65, cy - r * 0.2);
    ctx.lineTo(cx - r * 0.45, cy + r * 0.25);
    ctx.fill();
    ctx.stroke();
  } else if (role === 'S') {
    // 侦察兵：尖羽箭/眼形
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.78);
    ctx.lineTo(cx + r * 0.58, cy + r * 0.55);
    ctx.lineTo(cx, cy + r * 0.15);
    ctx.lineTo(cx - r * 0.58, cy + r * 0.55);
    ctx.closePath();
    ctx.fill();
  } else if (role === 'B') {
    // 建造者：锤子 T 形
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.65, cy - r * 0.45);
    ctx.lineTo(cx + r * 0.65, cy - r * 0.45);
    ctx.moveTo(cx, cy - r * 0.45);
    ctx.lineTo(cx, cy + r * 0.7);
    ctx.stroke();
  } else if (role === 'R') {
    // 远程：弓弧
    ctx.beginPath();
    ctx.arc(cx - r * 0.15, cy, r * 0.65, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.45, cy);
    ctx.lineTo(cx + r * 0.72, cy);
    ctx.stroke();
  } else if (role === 'C') {
    // 骑兵：闪电冲锋折线
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.45, cy - r * 0.7);
    ctx.lineTo(cx - r * 0.3, cy + r * 0.05);
    ctx.lineTo(cx + r * 0.25, cy + r * 0.05);
    ctx.lineTo(cx - r * 0.45, cy + r * 0.72);
    ctx.stroke();
  } else if (role === 'G') {
    // 攻城：炮轮圆点
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (role === 'N') {
    // 海军：船锚/波浪
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.65);
    ctx.lineTo(cx, cy + r * 0.65);
    ctx.moveTo(cx - r * 0.55, cy + r * 0.25);
    ctx.quadraticCurveTo(cx, cy + r * 0.85, cx + r * 0.55, cy + r * 0.25);
    ctx.stroke();
  } else {
    // 近战/抗骑/默认：斜剑
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.6, cy + r * 0.6);
    ctx.lineTo(cx + r * 0.6, cy - r * 0.6);
    ctx.moveTo(cx - r * 0.15, cy + r * 0.55);
    ctx.lineTo(cx - r * 0.55, cy + r * 0.15);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * CIVGG 风格 2D 战略复盘地图（含单位完整路径、右侧视野切换与队友共享视野反开图侦察、河流、村庄、城邦与滚轮缩放拖拽）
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
    if (replay.units) {
      for (const u of replay.units) {
        if (u.b > m) m = u.b;
        if (u.e > m) m = u.e;
        if (u.p.length >= 3 && u.p[u.p.length - 3] > m) {
          m = u.p[u.p.length - 3];
        }
      }
    }
    return m;
  }, [replay.cities, replay.combats, replay.frames, replay.units, totalTurns]);

  // 默认落在早期活跃节点或终局（有单位路径时默认展示中后期精彩局面或终局）
  const [activeTurn, setActiveTurn] = useState<number>(maxTurn);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState<1 | 2 | 4 | 8>(4);

  // 图层开关
  const [showUnitPaths, setShowUnitPaths] = useState(true);
  const [showDistricts, setShowDistricts] = useState(true);
  const [showStrategics, setShowStrategics] = useState(true);
  const [showCombats, setShowCombats] = useState(true);
  const [showLuxuries, setShowLuxuries] = useState(true);
  const [colorByTeam, setColorByTeam] = useState(false);

  // CIVGG 标志性右侧 VISION（全图上帝视角 vs 指定玩家战争迷雾 + 队友视野）
  const [visionSlot, setVisionSlot] = useState<number | 'all'>('all');
  const [includeTeammates, setIncludeTeammates] = useState(true);

  // 缩放、拖拽平移与全屏
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const dragStartRef = useRef<{ mx: number; my: number; px: number; py: number } | null>(null);
  const [hoverHex, setHoverHex] = useState<{ x: number; y: number } | null>(null);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setActiveTurn(maxTurn);
    setIsPlaying(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setVisionSlot('all');
  }, [maxTurn, replay]);

  // 监听全屏状态变化
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === shellRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // 自动播放（逐回合推进，观感最贴近 CIVGG）
  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = Math.max(60, Math.round(480 / playSpeed));
    const timer = window.setInterval(() => {
      setActiveTurn((prev) => {
        if (prev >= maxTurn) {
          setIsPlaying(false);
          return maxTurn;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, maxTurn, playSpeed]);

  // 玩家颜色与信息查表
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
    if (slot === 0) return '#18181b';
    const entry = playerMap.get(slot);
    if (!entry) return '#94a3b8';
    return colorByTeam ? entry.teamColor : entry.color;
  };

  // 当前视野观察的槽位集合（全图模式为 null）
  const watchedSlots = useMemo<Set<number> | null>(() => {
    if (visionSlot === 'all') return null;
    const set = new Set<number>([visionSlot]);
    if (includeTeammates) {
      const target = playerMap.get(visionSlot)?.player;
      if (target) {
        for (const p of players) {
          if (p.team === target.team) {
            set.add(p.slot);
          }
        }
      }
    }
    return set;
  }, [includeTeammates, playerMap, players, visionSlot]);

  // 解码地形底图
  const terrainGrid = useMemo(
    () => decodeTerrainRle(replay.t, replay.w * replay.h),
    [replay.h, replay.t, replay.w]
  );

  const luxuryByCoord = useMemo(() => {
    const map = new Map<string, MapReplayLuxury>();
    for (const item of replay.lux) {
      map.set(`${item.x},${item.y}`, item);
    }
    return map;
  }, [replay.lux]);

  const strategicByCoord = useMemo(() => {
    const map = new Map<string, MapReplayStrategic>();
    for (const item of replay.strat ?? []) {
      map.set(`${item.x},${item.y}`, item);
    }
    return map;
  }, [replay.strat]);

  // 当前回合已建成的区域与世界奇观
  const activeDistricts = useMemo(() => {
    return (replay.dists ?? []).filter((d) => d.t <= activeTurn);
  }, [activeTurn, replay.dists]);

  const districtByCoord = useMemo(() => {
    const map = new Map<string, MapReplayDistrict>();
    for (const d of activeDistricts) {
      map.set(`${d.x},${d.y}`, d);
    }
    return map;
  }, [activeDistricts]);

  const activeWonders = useMemo(() => {
    return (replay.wonders ?? []).filter((w) => w.t <= activeTurn);
  }, [activeTurn, replay.wonders]);

  const wonderByCoord = useMemo(() => {
    const map = new Map<string, MapReplayWonder>();
    for (const w of activeWonders) {
      map.set(`${w.x},${w.y}`, w);
    }
    return map;
  }, [activeWonders]);

  // 当前选中玩家在 activeTurn 时刻的帝国体检快照
  const activeEmpireSnapshot = useMemo<{
    turn: number;
    state: MapReplayEmpirePlayerState;
  } | null>(() => {
    if (visionSlot === 'all' || !replay.empires || replay.empires.length === 0) {
      return null;
    }
    let chosen = replay.empires[0];
    for (const snap of replay.empires) {
      if (snap.t <= activeTurn) {
        chosen = snap;
      } else {
        break;
      }
    }
    const found = chosen.p.find((item) => item.s === visionSlot);
    if (!found) return null;
    return { turn: chosen.t, state: found };
  }, [activeTurn, replay.empires, visionSlot]);

  // 领土网格重建
  const { ownerGrid, tileCountBySlot } = useMemo(() => {
    const grid = new Uint8Array(replay.w * replay.h);
    for (const frame of replay.frames) {
      if (frame.t > activeTurn) break;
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
      if (s > 0) counts.set(s, (counts.get(s) ?? 0) + 1);
    }
    return { ownerGrid: grid, tileCountBySlot: counts };
  }, [activeTurn, replay.frames, replay.h, replay.w]);

  // 城市状态与建城历史
  const { activeCities, cityEventsByCoord, cityCountBySlot } = useMemo(() => {
    const live = new Map<
      string,
      {
        x: number;
        y: number;
        ownerSlot: number;
        name: string;
        cap: boolean;
        capturedTurn: number | null;
        razedTurn: number | null;
      }
    >();
    const evByCoord = new Map<string, MapReplayCityEvent[]>();

    for (const ev of replay.cities) {
      if (ev.t > activeTurn) continue;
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
          capturedTurn: null,
          razedTurn: null,
        });
      } else if (ev.k === 'c') {
        const prev = live.get(key);
        live.set(key, {
          x: ev.x,
          y: ev.y,
          ownerSlot: ev.s,
          name: ev.n || prev?.name || '城市',
          cap: prev?.cap ?? false,
          capturedTurn: ev.t,
          razedTurn: null,
        });
      } else if (ev.k === 'r') {
        const prev = live.get(key);
        live.set(key, {
          x: ev.x,
          y: ev.y,
          ownerSlot: prev?.ownerSlot ?? ev.s,
          name: prev?.name ?? ev.n,
          cap: false,
          capturedTurn: null,
          razedTurn: ev.t,
        });
      }
    }

    const counts = new Map<number, number>();
    for (const c of live.values()) {
      if (c.razedTurn === null) {
        counts.set(c.ownerSlot, (counts.get(c.ownerSlot) ?? 0) + 1);
      }
    }
    return {
      activeCities: Array.from(live.values()),
      cityEventsByCoord: evByCoord,
      cityCountBySlot: counts,
    };
  }, [activeTurn, replay.cities]);

  // 当前回合存活单位及其截止 activeTurn 的走位折线与实时血量
  const activeUnitStates = useMemo(() => {
    const out: Array<{
      track: MapReplayUnitTrack;
      x: number;
      y: number;
      hp: number;
      trail: Array<[number, number]>;
    }> = [];
    for (const tr of replay.units ?? []) {
      if (tr.b > activeTurn) continue;
      if (tr.e > 0 && tr.e < activeTurn) continue;
      const trail: Array<[number, number]> = [];
      for (let i = 0; i + 2 < tr.p.length; i += 3) {
        const pt = tr.p[i];
        if (pt > activeTurn) break;
        trail.push([tr.p[i + 1], tr.p[i + 2]]);
      }
      if (trail.length === 0) continue;
      let hp = 100;
      if (tr.hp && tr.hp.length >= 2) {
        for (let j = 0; j + 1 < tr.hp.length; j += 2) {
          if (tr.hp[j] <= activeTurn) {
            hp = tr.hp[j + 1];
          } else {
            break;
          }
        }
      }
      const last = trail[trail.length - 1];
      out.push({ track: tr, x: last[0], y: last[1], hp, trail });
    }
    return out;
  }, [activeTurn, replay.units]);

  // 计算 CIVGG 战争迷雾（revealedGrid: 已探索, liveVisibleGrid: 当前视野可见）
  const { revealedGrid, liveVisibleGrid } = useMemo(() => {
    if (!watchedSlots) {
      return { revealedGrid: null, liveVisibleGrid: null };
    }
    const total = replay.w * replay.h;
    const rev = new Uint8Array(total);
    const live = new Uint8Array(total);

    // 1. 优先灌入游戏原声 PlayersVisibility[pid]:IsRevealed 真实迷雾流
    if (replay.vis) {
      for (const slot of watchedSlots) {
        const stream: readonly number[] | undefined = replay.vis[String(slot)];
        if (!stream) continue;
        let ptr = 0;
        while (ptr + 1 < stream.length) {
          const t = stream[ptr];
          const cnt = stream[ptr + 1];
          ptr += 2;
          if (t <= activeTurn) {
            for (let k = 0; k < cnt && ptr + k < stream.length; k += 1) {
              const idx = stream[ptr + k];
              if (idx >= 0 && idx < total) rev[idx] = 1;
            }
          }
          ptr += cnt;
        }
      }
    }

    // 2. 结合观察方全部领土 (+1 环) 与单位历史/实时位置补全实时视野与探索范围
    for (let y = 0; y < replay.h; y += 1) {
      for (let x = 0; x < replay.w; x += 1) {
        const idx = y * replay.w + x;
        if (watchedSlots.has(ownerGrid[idx])) {
          markHexRadius(live, x, y, 1, replay.w, replay.h);
          markHexRadius(rev, x, y, 1, replay.w, replay.h);
        }
      }
    }

    // 历史所有单位走过的地方均属于已探索；当前存活单位半径 2（侦察兵 3）为实时可见
    for (const tr of replay.units ?? []) {
      if (!watchedSlots.has(tr.s) || tr.b > activeTurn) continue;
      const sight = tr.r === 'S' ? 3 : 2;
      let lastX = -1;
      let lastY = -1;
      for (let i = 0; i + 2 < tr.p.length; i += 3) {
        if (tr.p[i] > activeTurn) break;
        lastX = tr.p[i + 1];
        lastY = tr.p[i + 2];
        markHexRadius(rev, lastX, lastY, sight, replay.w, replay.h);
      }
      const isAlive = tr.e === 0 || tr.e >= activeTurn;
      if (isAlive && lastX >= 0 && lastY >= 0) {
        markHexRadius(live, lastX, lastY, sight, replay.w, replay.h);
      }
    }

    // 出生点与城池初始视野兜底
    for (const sp of replay.spawns) {
      if (watchedSlots.has(sp.s)) {
        markHexRadius(rev, sp.x, sp.y, 2, replay.w, replay.h);
      }
    }

    return { revealedGrid: rev, liveVisibleGrid: live };
  }, [
    activeTurn,
    ownerGrid,
    replay.h,
    replay.spawns,
    replay.units,
    replay.vis,
    replay.w,
    watchedSlots,
  ]);

  // 画布基础逻辑尺寸
  const layout = useMemo(() => {
    const targetW = 960;
    const pad = 12;
    const rByW = (targetW - pad * 2) / ((replay.w + 0.5) * SQRT3);
    const maxH = 600;
    const rByH = (maxH - pad * 2) / (replay.h * 1.5 + 0.5);
    const R = Math.max(5, Math.min(14, rByW, rByH));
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

  // Canvas 主渲染管线（CIVGG 高清矢量风格）
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(layout.width * dpr);
    canvas.height = Math.round(layout.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 清空背景并应用平移与缩放变换
    ctx.fillStyle = '#091423';
    ctx.fillRect(0, 0, layout.width, layout.height);

    ctx.save();
    ctx.translate(layout.width / 2 + pan.x, layout.height / 2 + pan.y);
    ctx.scale(zoom, zoom);
    ctx.translate(-layout.width / 2, -layout.height / 2);

    const { R, hexW, rowH, pad } = layout;
    const vx: number[] = [];
    const vy: number[] = [];
    for (let k = 0; k < 6; k += 1) {
      const ang = (Math.PI / 180) * (60 * k - 90);
      vx.push(Math.cos(ang) * (R + 0.35));
      vy.push(Math.sin(ang) * (R + 0.35));
    }

    // 1. 基础六边形地形底图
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
        for (let k = 1; k < 6; k += 1) ctx.lineTo(cx + vx[k], cy + vy[k]);
        ctx.closePath();
        ctx.fillStyle = info.fill;
        ctx.fill();

        if (code !== 'O' && code !== 'C') {
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
          ctx.lineWidth = 0.45;
          ctx.stroke();
        }

        if (code === 'g' || code === 'p' || code === 'd' || code === 't' || code === 's') {
          ctx.beginPath();
          ctx.arc(cx, cy + R * 0.15, R * 0.42, Math.PI * 1.15, Math.PI * 1.85);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        } else if (code === 'M') {
          ctx.beginPath();
          ctx.moveTo(cx, cy - R * 0.56);
          ctx.lineTo(cx + R * 0.5, cy + R * 0.42);
          ctx.lineTo(cx - R * 0.5, cy + R * 0.42);
          ctx.closePath();
          ctx.fillStyle = '#2d363e';
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(cx, cy - R * 0.56);
          ctx.lineTo(cx + R * 0.2, cy - R * 0.18);
          ctx.lineTo(cx - R * 0.2, cy - R * 0.18);
          ctx.closePath();
          ctx.fillStyle = '#edf2f7';
          ctx.fill();
        } else if (code === 'F' || code === 'J') {
          ctx.fillStyle = code === 'J' ? 'rgba(10, 44, 18, 0.55)' : 'rgba(18, 56, 20, 0.46)';
          ctx.beginPath();
          ctx.arc(cx - R * 0.2, cy - R * 0.08, R * 0.22, 0, Math.PI * 2);
          ctx.arc(cx + R * 0.2, cy + R * 0.12, R * 0.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (code === 'W') {
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 1.3;
          ctx.stroke();
        }
      }
    }

    // 2. 河流（精确沿六边形 E / SE / SW 三边绘制）
    if (replay.riv && replay.riv.length >= 2) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(1.4, R * 0.24);
      ctx.lineCap = 'round';
      for (let i = 0; i + 1 < replay.riv.length; i += 2) {
        const idx = replay.riv[i];
        const mask = replay.riv[i + 1];
        const y = Math.floor(idx / replay.w);
        const x = idx - y * replay.w;
        const { cx, cy } = hexCenter(x, y);
        // bit1=东边(v1->v2), bit2=东南边(v2->v3), bit4=西南边(v3->v4)
        if (mask & 1) {
          ctx.beginPath();
          ctx.moveTo(cx + vx[1], cy + vy[1]);
          ctx.lineTo(cx + vx[2], cy + vy[2]);
          ctx.stroke();
        }
        if (mask & 2) {
          ctx.beginPath();
          ctx.moveTo(cx + vx[2], cy + vy[2]);
          ctx.lineTo(cx + vx[3], cy + vy[3]);
          ctx.stroke();
        }
        if (mask & 4) {
          ctx.beginPath();
          ctx.moveTo(cx + vx[3], cy + vy[3]);
          ctx.lineTo(cx + vx[4], cy + vy[4]);
          ctx.stroke();
        }
      }
    }

    // 3. 领土版图填色与外边界描边（视野模式下未探索地块不泄露敌方边界）
    for (let y = 0; y < replay.h; y += 1) {
      const oddOffset = y % 2 === 1 ? 0.5 : 0;
      const dirs = y % 2 === 1 ? ODD_DIRS : EVEN_DIRS;
      const cy = pad + (replay.h - 1 - y) * rowH + R;
      for (let x = 0; x < replay.w; x += 1) {
        const idx = y * replay.w + x;
        const owner = ownerGrid[idx];
        if (owner === 0) continue;
        if (revealedGrid && !revealedGrid[idx]) continue;

        const baseColor = getSlotColor(owner);
        const cx = pad + (x + oddOffset) * hexW + hexW / 2;

        ctx.beginPath();
        ctx.moveTo(cx + vx[0], cy + vy[0]);
        for (let k = 1; k < 6; k += 1) ctx.lineTo(cx + vx[k], cy + vy[k]);
        ctx.closePath();
        ctx.fillStyle = hexToRgba(baseColor, 0.36);
        ctx.fill();

        ctx.strokeStyle = baseColor;
        ctx.lineWidth = Math.max(1.3, R * 0.22);
        for (let k = 0; k < 6; k += 1) {
          const nx = x + dirs[k][0];
          const ny = y + dirs[k][1];
          const nIdx = ny * replay.w + nx;
          const neighborOwner =
            nx >= 0 && nx < replay.w && ny >= 0 && ny < replay.h && (!revealedGrid || revealedGrid[nIdx])
              ? ownerGrid[nIdx]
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

    // 4. 奢侈资源（紫粉宝石菱形）与战略资源（金属色徽章：铁/马/硝/煤/油/铝/铀）
    if (showLuxuries) {
      const sz = Math.max(2.2, R * 0.3);
      for (const item of replay.lux) {
        const idx = item.y * replay.w + item.x;
        if (revealedGrid && !revealedGrid[idx]) continue;
        const { cx, cy } = hexCenter(item.x, item.y);
        ctx.beginPath();
        ctx.moveTo(cx, cy - sz);
        ctx.lineTo(cx + sz, cy);
        ctx.lineTo(cx, cy + sz);
        ctx.lineTo(cx - sz, cy);
        ctx.closePath();
        ctx.fillStyle = '#e879f9';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }

    if (showStrategics && replay.strat && replay.strat.length > 0) {
      const sr = Math.max(3.6, R * 0.42);
      for (const item of replay.strat) {
        const idx = item.y * replay.w + item.x;
        if (revealedGrid && !revealedGrid[idx]) continue;
        const st = STRATEGIC_STYLE[item.k] ?? STRATEGIC_STYLE.Fe;
        const { cx, cy } = hexCenter(item.x, item.y);
        ctx.beginPath();
        ctx.arc(cx, cy, sr, 0, Math.PI * 2);
        ctx.fillStyle = st.fill;
        ctx.fill();
        ctx.strokeStyle = st.stroke;
        ctx.lineWidth = 1.05;
        ctx.stroke();
        if (R * zoom >= 6.5) {
          ctx.fillStyle = '#f8fafc';
          ctx.font = `700 ${Math.max(5.5, sr * 1.15)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(st.glyph, cx, cy + 0.3);
        }
      }
    }

    // 4b. 已建成区域色块与世界奇观金星徽章（按建成回合动态浮现）
    if (showDistricts && activeDistricts.length > 0) {
      const dh = Math.max(3.6, R * 0.48);
      for (const dist of activeDistricts) {
        const idx = dist.y * replay.w + dist.x;
        if (revealedGrid && !revealedGrid[idx]) continue;
        const ds = DISTRICT_STYLE[dist.k] ?? DISTRICT_STYLE.O;
        const { cx, cy } = hexCenter(dist.x, dist.y);
        ctx.fillStyle = ds.fill;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.rect(cx - dh, cy - dh, dh * 2, dh * 2);
        ctx.fill();
        ctx.stroke();
        if (R * zoom >= 6.2) {
          ctx.fillStyle = ds.text;
          ctx.font = `700 ${Math.max(5.5, dh * 1.18)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ds.glyph, cx, cy + 0.4);
        }
      }
    }

    if (showDistricts && activeWonders.length > 0) {
      const wr = Math.max(4.8, R * 0.62);
      for (const wonder of activeWonders) {
        const idx = wonder.y * replay.w + wonder.x;
        if (revealedGrid && !revealedGrid[idx]) continue;
        const { cx, cy } = hexCenter(wonder.x, wonder.y);
        // 八角/菱星金色奇观徽章
        ctx.beginPath();
        for (let p = 0; p < 8; p += 1) {
          const rad = p % 2 === 0 ? wr : wr * 0.48;
          const ang = (Math.PI / 4) * p - Math.PI / 2;
          const px = cx + Math.cos(ang) * rad;
          const py = cy + Math.sin(ang) * rad;
          if (p === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = '#f59e0b';
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    // 5. 部落村庄（CIVGG 标志性明黄光环，未踩前显示，踩后消失）
    for (const [hx, hy, clearedTurn] of replay.huts ?? []) {
      if (clearedTurn > 0 && activeTurn >= clearedTurn) continue;
      const idx = hy * replay.w + hx;
      if (revealedGrid && !revealedGrid[idx]) continue;
      const { cx, cy } = hexCenter(hx, hy);
      const hr = Math.max(4.5, R * 0.62);
      ctx.beginPath();
      ctx.arc(cx, cy, hr, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // 小屋顶三角
      ctx.beginPath();
      ctx.moveTo(cx, cy - hr * 0.48);
      ctx.lineTo(cx + hr * 0.45, cy + hr * 0.35);
      ctx.lineTo(cx - hr * 0.45, cy + hr * 0.35);
      ctx.closePath();
      ctx.fillStyle = '#fef08a';
      ctx.fill();
    }

    // 6. 城邦（深灰圆环 + 白色星徽）
    for (const cs of replay.cs ?? []) {
      const idx = cs.y * replay.w + cs.x;
      if (revealedGrid && !revealedGrid[idx]) continue;
      const { cx, cy } = hexCenter(cs.x, cs.y);
      const cr = Math.max(4.6, R * 0.56);
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.fillStyle = '#1f2937';
      ctx.fill();
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, cr * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
    }

    // 7. 城市标志（玩家色六边形/圆环 + 首都金星 + 易主金环）
    for (const city of activeCities) {
      const idx = city.y * replay.w + city.x;
      if (revealedGrid && !revealedGrid[idx]) continue;
      const { cx, cy } = hexCenter(city.x, city.y);
      const col = getSlotColor(city.ownerSlot);
      const rad = city.cap ? Math.max(5.5, R * 0.72) : Math.max(4.2, R * 0.54);

      if (city.razedTurn !== null) {
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - rad, cy - rad);
        ctx.lineTo(cx + rad, cy + rad);
        ctx.moveTo(cx + rad, cy - rad);
        ctx.lineTo(cx - rad, cy + rad);
        ctx.stroke();
        continue;
      }

      if (city.capturedTurn !== null) {
        ctx.beginPath();
        ctx.arc(cx, cy, rad + 3, 0, Math.PI * 2);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.9;
        ctx.stroke();
      }

      // 城墙等级护盾外环（1远古灰 / 2中世纪银白 / 3文艺复兴亮金双环）
      const wallLv = replay.walls?.[`${city.x},${city.y}`] ?? 0;
      if (wallLv > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, rad + 2.2, 0, Math.PI * 2);
        ctx.strokeStyle =
          wallLv >= 3 ? '#fde047' : wallLv === 2 ? '#e2e8f0' : '#94a3b8';
        ctx.lineWidth = wallLv >= 2 ? 1.8 : 1.25;
        ctx.setLineDash(wallLv === 1 ? [2.4, 1.4] : []);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = city.cap ? '#fde047' : '#ffffff';
      ctx.lineWidth = city.cap ? 2 : 1.4;
      ctx.stroke();

      if (city.cap) {
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(1.8, rad * 0.35), 0, Math.PI * 2);
        ctx.fillStyle = '#fef08a';
        ctx.fill();
      }
    }

    // 8. 战争迷雾压暗层（在玩家视野模式下，先把未探索与战争迷雾压暗，再在顶层画可见单位与路径）
    if (revealedGrid && liveVisibleGrid) {
      for (let y = 0; y < replay.h; y += 1) {
        const oddOffset = y % 2 === 1 ? 0.5 : 0;
        const cy = pad + (replay.h - 1 - y) * rowH + R;
        for (let x = 0; x < replay.w; x += 1) {
          const idx = y * replay.w + x;
          if (liveVisibleGrid[idx]) continue;
          const cx = pad + (x + oddOffset) * hexW + hexW / 2;
          ctx.beginPath();
          ctx.moveTo(cx + vx[0], cy + vy[0]);
          for (let k = 1; k < 6; k += 1) ctx.lineTo(cx + vx[k], cy + vy[k]);
          ctx.closePath();
          ctx.fillStyle = revealedGrid[idx]
            ? 'rgba(5, 11, 22, 0.42)'
            : 'rgba(4, 9, 18, 0.8)';
          ctx.fill();
        }
      }
    }

    // 9. CIVGG 标志性单位完整走位折线（Unit paths）
    if (showUnitPaths && activeUnitStates.length > 0) {
      for (const u of activeUnitStates) {
        if (u.trail.length < 2) continue;
        // 视野模式下：己方/队友显示全段轨迹；敌军仅在当前可见且仅绘制已探索区域内的轨迹段，不泄露黑雾出处
        const isFriendly = !watchedSlots || watchedSlots.has(u.track.s);
        const curIdx = u.y * replay.w + u.x;
        if (!isFriendly && liveVisibleGrid && !liveVisibleGrid[curIdx]) {
          continue;
        }

        const col = u.track.s === 0 ? '#e5e7eb' : getSlotColor(u.track.s);
        const drawPathPass = (strokeStyle: string, lineWidth: number) => {
          ctx.beginPath();
          let penDown = false;
          for (let i = 0; i < u.trail.length; i += 1) {
            const [tx, ty] = u.trail[i];
            const visibleStep =
              isFriendly || !revealedGrid || Boolean(revealedGrid[ty * replay.w + tx]);
            if (!visibleStep) {
              penDown = false;
              continue;
            }
            const pt = hexCenter(tx, ty);
            if (!penDown) {
              ctx.moveTo(pt.cx, pt.cy);
              penDown = true;
            } else {
              ctx.lineTo(pt.cx, pt.cy);
            }
          }
          ctx.strokeStyle = strokeStyle;
          ctx.lineWidth = lineWidth;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.stroke();
        };

        drawPathPass('rgba(0, 0, 0, 0.55)', Math.max(2.6, R * 0.34));
        drawPathPass(col, Math.max(1.5, R * 0.2));
      }
    }

    // 10. CIVGG 单位彩色方块徽章 + 兵种矢量图标
    const sqHalf = Math.max(4.4, R * 0.58);
    for (const u of activeUnitStates) {
      const curIdx = u.y * replay.w + u.x;
      const isFriendly = !watchedSlots || watchedSlots.has(u.track.s);
      if (!isFriendly && liveVisibleGrid && !liveVisibleGrid[curIdx]) {
        continue;
      }

      const { cx, cy } = hexCenter(u.x, u.y);
      const isBarb = u.track.s === 0;
      const fill = isBarb ? '#f8fafc' : getSlotColor(u.track.s);
      const border = isBarb ? '#111827' : '#0b1120';
      const glyphColor = isBarb ? '#111827' : '#ffffff';

      ctx.fillStyle = fill;
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.rect(cx - sqHalf, cy - sqHalf, sqHalf * 2, sqHalf * 2);
      ctx.fill();
      ctx.stroke();

      drawUnitGlyph(ctx, u.track.r, cx, cy, sqHalf, glyphColor);

      // 单位实时受损血条（满血不绘制保持清爽，残血立即亮出绿/黄/红进度条）
      if (u.hp < 100) {
        const barW = sqHalf * 2.25;
        const barH = Math.max(2.2, R * 0.24);
        const bx = cx - barW / 2;
        const by = cy + sqHalf + 1.4;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
        ctx.fillRect(bx - 0.5, by - 0.5, barW + 1, barH + 1);
        ctx.fillStyle =
          u.hp >= 65 ? '#22c55e' : u.hp >= 35 ? '#facc15' : '#ef4444';
        ctx.fillRect(bx, by, Math.max(1, (barW * u.hp) / 100), barH);
      }
    }

    // 11. PVP 交火热点与进攻箭头
    if (showCombats && replay.combats.length > 0) {
      const visibleCombats = replay.combats.filter((cb) => {
        if (cb.t > activeTurn || activeTurn - cb.t > 8) return false;
        const idx = cb.y * replay.w + cb.x;
        if (revealedGrid && !revealedGrid[idx]) return false;
        return true;
      });
      for (const cb of visibleCombats) {
        const target = hexCenter(cb.x, cb.y);
        const isKill = Boolean(cb.kill && cb.kill > 0);
        const heatR = Math.max(10, R * 1.7);
        const grad = ctx.createRadialGradient(
          target.cx,
          target.cy,
          1,
          target.cx,
          target.cy,
          heatR
        );
        grad.addColorStop(
          0,
          isKill ? 'rgba(239, 68, 68, 0.58)' : 'rgba(249, 115, 22, 0.34)'
        );
        grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(target.cx, target.cy, heatR, 0, Math.PI * 2);
        ctx.fill();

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
            const ang = Math.atan2(dy, dx);
            ctx.strokeStyle = isKill ? '#fecaca' : '#fdba74';
            ctx.lineWidth = isKill ? 1.8 : 1.25;
            ctx.beginPath();
            ctx.moveTo(origin.cx, origin.cy);
            ctx.lineTo(target.cx, target.cy);
            ctx.stroke();
            const hLen = Math.min(6, dist * 0.45);
            ctx.beginPath();
            ctx.moveTo(target.cx, target.cy);
            ctx.lineTo(
              target.cx - hLen * Math.cos(ang - Math.PI / 6),
              target.cy - hLen * Math.sin(ang - Math.PI / 6)
            );
            ctx.moveTo(target.cx, target.cy);
            ctx.lineTo(
              target.cx - hLen * Math.cos(ang + Math.PI / 6),
              target.cy - hLen * Math.sin(ang + Math.PI / 6)
            );
            ctx.stroke();
          }
        }
      }
    }

    // 12. 悬停高亮框
    if (hoverHex) {
      const { cx, cy } = hexCenter(hoverHex.x, hoverHex.y);
      ctx.beginPath();
      ctx.moveTo(cx + vx[0], cy + vy[0]);
      for (let k = 1; k < 6; k += 1) ctx.lineTo(cx + vx[k], cy + vy[k]);
      ctx.closePath();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8 / Math.sqrt(zoom);
      ctx.stroke();
    }

    ctx.restore();
  }, [
    activeCities,
    activeDistricts,
    activeTurn,
    activeUnitStates,
    activeWonders,
    colorByTeam,
    hoverHex,
    layout,
    liveVisibleGrid,
    ownerGrid,
    pan.x,
    pan.y,
    playerMap,
    replay.combats,
    replay.cs,
    replay.h,
    replay.huts,
    replay.lux,
    replay.riv,
    replay.strat,
    replay.w,
    replay.walls,
    revealedGrid,
    showCombats,
    showDistricts,
    showLuxuries,
    showStrategics,
    showUnitPaths,
    terrainGrid,
    watchedSlots,
    zoom,
  ]);

  // 屏幕坐标反算六边形（兼容缩放和平移）
  const resolveHexAtPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const rawX = ((clientX - rect.left) / rect.width) * layout.width;
    const rawY = ((clientY - rect.top) / rect.height) * layout.height;
    // 逆变换平移与缩放
    const mx = (rawX - layout.width / 2 - pan.x) / zoom + layout.width / 2;
    const my = (rawY - layout.height / 2 - pan.y) / zoom + layout.height / 2;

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
    return best;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    setZoom((prev) => {
      const next = Math.max(1, Math.min(3.8, Number((prev * factor).toFixed(2))));
      if (next <= 1.02) {
        setPan({ x: 0, y: 0 });
        return 1;
      }
      return next;
    });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || zoom <= 1) return;
    setIsDragging(true);
    dragStartRef.current = {
      mx: e.clientX,
      my: e.clientY,
      px: pan.x,
      py: pan.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isDragging && dragStartRef.current && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const scaleX = layout.width / rect.width;
      const scaleY = layout.height / rect.height;
      const dx = (e.clientX - dragStartRef.current.mx) * scaleX;
      const dy = (e.clientY - dragStartRef.current.my) * scaleY;
      const maxPanX = (layout.width * (zoom - 1)) / 2;
      const maxPanY = (layout.height * (zoom - 1)) / 2;
      setPan({
        x: Math.max(-maxPanX, Math.min(maxPanX, dragStartRef.current.px + dx)),
        y: Math.max(-maxPanY, Math.min(maxPanY, dragStartRef.current.py + dy)),
      });
      return;
    }
    setHoverHex(resolveHexAtPointer(e.clientX, e.clientY));
  };

  const stopDragging = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  // 移动端单指触摸交互：支持点选查看六边形侦察详情，放大后支持单指拖动平移地图
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    setHoverHex(resolveHexAtPointer(touch.clientX, touch.clientY));
    if (zoom > 1) {
      setIsDragging(true);
      dragStartRef.current = {
        mx: touch.clientX,
        my: touch.clientY,
        px: pan.x,
        py: pan.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    if (isDragging && dragStartRef.current && canvasRef.current) {
      e.preventDefault();
      const rect = canvasRef.current.getBoundingClientRect();
      const scaleX = layout.width / rect.width;
      const scaleY = layout.height / rect.height;
      const dx = (touch.clientX - dragStartRef.current.mx) * scaleX;
      const dy = (touch.clientY - dragStartRef.current.my) * scaleY;
      const maxPanX = (layout.width * (zoom - 1)) / 2;
      const maxPanY = (layout.height * (zoom - 1)) / 2;
      setPan({
        x: Math.max(-maxPanX, Math.min(maxPanX, dragStartRef.current.px + dx)),
        y: Math.max(-maxPanY, Math.min(maxPanY, dragStartRef.current.py + dy)),
      });
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement === shellRef.current) {
        await document.exitFullscreen();
      } else if (shellRef.current?.requestFullscreen) {
        await shellRef.current.requestFullscreen();
      }
    } catch {
      // 忽略浏览器全屏限制
    }
  };

  // 悬停地块侦察详情
  const hoverDetails = useMemo(() => {
    if (!hoverHex) return null;
    const idx = hoverHex.y * replay.w + hoverHex.x;
    const code = terrainGrid[idx] || 'O';
    const terrainLabel = TERRAIN_INFO[code]?.label ?? '未知地块';
    const ownerSlot = ownerGrid[idx];
    const ownerEntry = ownerSlot > 0 ? playerMap.get(ownerSlot) : null;
    const coordKey = `${hoverHex.x},${hoverHex.y}`;
    const lux = luxuryByCoord.get(coordKey) ?? null;
    const strat = strategicByCoord.get(coordKey) ?? null;
    const distHere = districtByCoord.get(coordKey) ?? null;
    const wonderHere = wonderByCoord.get(coordKey) ?? null;
    const wallLv = replay.walls?.[coordKey] ?? 0;
    const cityEvents = cityEventsByCoord.get(coordKey) ?? [];
    const unitsHere = activeUnitStates.filter(
      (u) => u.x === hoverHex.x && u.y === hoverHex.y
    );
    const hexCombats: MapReplayCombatEvent[] = replay.combats.filter(
      (cb) => cb.t <= activeTurn && cb.x === hoverHex.x && cb.y === hoverHex.y
    );
    const isRevealed = !revealedGrid || Boolean(revealedGrid[idx]);
    const visLabel =
      !revealedGrid || !liveVisibleGrid
        ? null
        : liveVisibleGrid[idx]
          ? '实时可见'
          : revealedGrid[idx]
            ? '战争迷雾（已探索）'
            : '未探索黑雾';

    return {
      x: hoverHex.x,
      y: hoverHex.y,
      terrainLabel,
      visLabel,
      ownerName:
        ownerEntry && isRevealed
          ? `${ownerEntry.player.playerName}（${ownerEntry.player.leaderName}）`
          : '无主地块',
      lux: isRevealed ? lux : null,
      strat: isRevealed ? strat : null,
      distHere: isRevealed ? distHere : null,
      wonderHere: isRevealed ? wonderHere : null,
      wallLv: isRevealed ? wallLv : 0,
      cityEvents: isRevealed ? cityEvents : [],
      unitsHere: unitsHere.filter(
        (u) =>
          !watchedSlots ||
          watchedSlots.has(u.track.s) ||
          (liveVisibleGrid && liveVisibleGrid[idx])
      ),
      hexCombats: isRevealed ? hexCombats : [],
    };
  }, [
    activeTurn,
    activeUnitStates,
    cityEventsByCoord,
    districtByCoord,
    hoverHex,
    liveVisibleGrid,
    luxuryByCoord,
    ownerGrid,
    playerMap,
    replay.combats,
    replay.w,
    replay.walls,
    revealedGrid,
    strategicByCoord,
    terrainGrid,
    watchedSlots,
    wonderByCoord,
  ]);

  const unitTrackCount = replay.units?.length ?? 0;

  return (
    <div
      ref={shellRef}
      className={`civgg-replay-shell${isFullscreen ? ' is-fullscreen' : ''}`}
    >
      {/* 顶部 CIVGG 风格回放控制栏 */}
      <div className="civgg-topbar">
        <div className="civgg-playback-group">
          <button
            type="button"
            className="civgg-icon-btn"
            aria-label="上一回合"
            title="退后 1 回合"
            disabled={activeTurn <= 1}
            onClick={() => {
              setIsPlaying(false);
              setActiveTurn((t) => Math.max(1, t - 1));
            }}
          >
            ‹
          </button>
          <button
            type="button"
            className="civgg-icon-btn is-primary"
            aria-label={isPlaying ? '暂停' : '播放'}
            title={isPlaying ? '暂停回放' : '播放逐回合回放'}
            onClick={() => {
              if (activeTurn >= maxTurn) setActiveTurn(1);
              setIsPlaying((p) => !p);
            }}
          >
            {isPlaying ? '❚❚' : '▶'}
          </button>
          <button
            type="button"
            className="civgg-icon-btn"
            aria-label="下一回合"
            title="前进 1 回合"
            disabled={activeTurn >= maxTurn}
            onClick={() => {
              setIsPlaying(false);
              setActiveTurn((t) => Math.min(maxTurn, t + 1));
            }}
          >
            ›
          </button>

          <span className="civgg-turn-badge">
            Turn <strong>{activeTurn}</strong>
            <span className="civgg-turn-max">/{maxTurn}</span>
          </span>

          <input
            type="range"
            min={1}
            max={maxTurn}
            value={activeTurn}
            aria-label="拖动回放回合"
            className="civgg-turn-slider"
            onChange={(e) => {
              setIsPlaying(false);
              setActiveTurn(Number(e.target.value));
            }}
          />

          <label className="civgg-speed-select-wrap">
            <span>Speed</span>
            <select
              className="civgg-speed-select"
              value={String(playSpeed)}
              onChange={(e) =>
                setPlaySpeed(Number(e.target.value) as 1 | 2 | 4 | 8)
              }
            >
              <option value="1">×1</option>
              <option value="2">×2</option>
              <option value="4">×4</option>
              <option value="8">×8</option>
            </select>
          </label>
        </div>

        <div className="civgg-tools-group">
          <label className="civgg-check-pill">
            <input
              type="checkbox"
              checked={showUnitPaths}
              onChange={(e) => setShowUnitPaths(e.target.checked)}
            />
            <span>Unit paths（{unitTrackCount}）</span>
          </label>

          <label className="civgg-check-pill">
            <input
              type="checkbox"
              checked={showDistricts}
              onChange={(e) => setShowDistricts(e.target.checked)}
            />
            <span>区域/奇观</span>
          </label>

          <label className="civgg-check-pill">
            <input
              type="checkbox"
              checked={showStrategics}
              onChange={(e) => setShowStrategics(e.target.checked)}
            />
            <span>战略</span>
          </label>

          <label className="civgg-check-pill">
            <input
              type="checkbox"
              checked={showCombats}
              onChange={(e) => setShowCombats(e.target.checked)}
            />
            <span>交火</span>
          </label>

          <label className="civgg-check-pill">
            <input
              type="checkbox"
              checked={showLuxuries}
              onChange={(e) => setShowLuxuries(e.target.checked)}
            />
            <span>奢侈</span>
          </label>

          <label className="civgg-check-pill">
            <input
              type="checkbox"
              checked={colorByTeam}
              onChange={(e) => setColorByTeam(e.target.checked)}
            />
            <span>队色</span>
          </label>

          <div className="civgg-zoom-group">
            <button
              type="button"
              className="civgg-icon-btn"
              title="缩小地图"
              disabled={zoom <= 1}
              onClick={() => {
                setZoom((z) => {
                  const next = Math.max(1, Number((z - 0.35).toFixed(2)));
                  if (next <= 1.02) setPan({ x: 0, y: 0 });
                  return next;
                });
              }}
            >
              −
            </button>
            <button
              type="button"
              className="civgg-icon-btn"
              title="放大地图（也可在地图上滚动滚轮缩放）"
              disabled={zoom >= 3.8}
              onClick={() =>
                setZoom((z) => Math.min(3.8, Number((z + 0.35).toFixed(2))))
              }
            >
              +
            </button>
            {zoom > 1 && (
              <button
                type="button"
                className="civgg-icon-btn civgg-reset-btn"
                title="重置缩放与居中"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
              >
                1:1
              </button>
            )}
            <button
              type="button"
              className="civgg-icon-btn"
              title={isFullscreen ? '退出全屏' : '全屏复盘地图'}
              onClick={() => void toggleFullscreen()}
            >
              {isFullscreen ? '⤢' : '⛶'}
            </button>
          </div>
        </div>
      </div>

      {/* 主分栏：左侧地图画布 + 右侧 CIVGG VISION 视野面板 */}
      <div className="civgg-main-grid">
        <div className="civgg-canvas-col">
          <canvas
            ref={canvasRef}
            className={`civgg-canvas${zoom > 1 ? (isDragging ? ' is-grabbing' : ' is-grabbable') : ''}`}
            style={{ aspectRatio: `${layout.width} / ${layout.height}` }}
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={stopDragging}
            onMouseLeave={() => {
              stopDragging();
              setHoverHex(null);
            }}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={stopDragging}
          />

          {/* 底部悬停地块侦察条 */}
          <div className="civgg-inspector-bar">
            {hoverDetails ? (
              <>
                <span className="stats-mono-cell">
                  ({hoverDetails.x}, {hoverDetails.y}) · {hoverDetails.terrainLabel}
                </span>
                {hoverDetails.visLabel && (
                  <span className="civgg-vis-pill">{hoverDetails.visLabel}</span>
                )}
                <span>归属：{hoverDetails.ownerName}</span>
                {hoverDetails.unitsHere.length > 0 && (
                  <span className="civgg-unit-tag">
                    单位：
                    {hoverDetails.unitsHere
                      .map((u) => {
                        const who =
                          u.track.s === 0
                            ? '蛮族'
                            : (playerMap.get(u.track.s)?.player.playerName ??
                              `槽位${u.track.s}`);
                        const hpSuffix = u.hp < 100 ? `(${u.hp}%HP)` : '';
                        return `${who}·${UNIT_ROLE_LABELS[u.track.r] ?? '单位'}${hpSuffix}`;
                      })
                      .join(' / ')}
                  </span>
                )}
                {hoverDetails.wonderHere && (
                  <span className="civgg-wonder-tag">
                    ★ 奇观：{hoverDetails.wonderHere.n}（T{hoverDetails.wonderHere.t}）
                  </span>
                )}
                {hoverDetails.distHere && (
                  <span className="civgg-dist-tag">
                    ■ 区域：{hoverDetails.distHere.n}（T{hoverDetails.distHere.t}）
                  </span>
                )}
                {hoverDetails.strat && (
                  <span className="civgg-strat-tag">
                    ● 战略：{hoverDetails.strat.n}
                  </span>
                )}
                {hoverDetails.lux && (
                  <span className="stats-map-lux-tag">
                    ◆ 奢侈：{hoverDetails.lux.n}
                  </span>
                )}
                {hoverDetails.wallLv > 0 && (
                  <span className="civgg-wall-tag">
                    🛡 {WALL_LEVEL_LABELS[hoverDetails.wallLv] ?? '城墙'}
                  </span>
                )}
                {hoverDetails.cityEvents.length > 0 && (
                  <span className="stats-map-city-tag">
                    城市：
                    {hoverDetails.cityEvents
                      .map((ev) => {
                        const p =
                          playerMap.get(ev.s)?.player.playerName ?? `槽位${ev.s}`;
                        if (ev.k === 'f') return `T${ev.t} ${p}建「${ev.n}」`;
                        if (ev.k === 'c') return `T${ev.t} ${p}占「${ev.n}」`;
                        return `T${ev.t}「${ev.n}」毁`;
                      })
                      .join(' → ')}
                  </span>
                )}
                {hoverDetails.hexCombats.length > 0 && (
                  <span className="stats-map-combat-tag">
                    ⚔ {hoverDetails.hexCombats.length}次交火
                  </span>
                )}
              </>
            ) : (
              <span className="civgg-inspector-tip">
                滚轮或 +/− 缩放 · 放大后拖拽平移 · 点击玩家切换战争迷雾与帝国体检
              </span>
            )}
          </div>
        </div>

        {/* 右侧 CIVGG VISION 视角切换与图例侧边栏 */}
        <aside className="civgg-vision-sidebar" aria-label="视野视角与图例">
          <div className="civgg-sidebar-title">VISION · 视野视角</div>

          <button
            type="button"
            className={`civgg-vision-row${visionSlot === 'all' ? ' is-active' : ''}`}
            onClick={() => setVisionSlot('all')}
          >
            <span className="civgg-vision-swatch is-whole" />
            <span className="civgg-vision-name">Whole map（上帝全图）</span>
          </button>

          <div className="civgg-vision-list">
            {players.map((p) => {
              const col = getSlotColor(p.slot);
              const isSelected = visionSlot === p.slot;
              const cities = cityCountBySlot.get(p.slot) ?? 0;
              const tiles = tileCountBySlot.get(p.slot) ?? 0;
              return (
                <button
                  key={p.slot}
                  type="button"
                  className={`civgg-vision-row${isSelected ? ' is-active' : ''}`}
                  onClick={() => setVisionSlot(p.slot)}
                  title={`切换至 ${p.playerName}（${p.leaderName}）在 T${activeTurn} 的战争迷雾视角`}
                >
                  <span
                    className="civgg-vision-swatch"
                    style={{ backgroundColor: col }}
                  />
                  <span className="civgg-vision-meta">
                    <span className="civgg-vision-name">{p.playerName}</span>
                    <span className="civgg-vision-sub">
                      {p.leaderName} · {cities}城/{tiles}格
                    </span>
                  </span>
                  <span
                    className="civgg-vision-team"
                    style={{
                      color:
                        TEAM_COLORS[
                          Math.max(0, p.team - 1) % TEAM_COLORS.length
                        ],
                    }}
                  >
                    T{p.team}
                  </span>
                </button>
              );
            })}
          </div>

          <label
            className={`civgg-teammate-toggle${visionSlot === 'all' ? ' is-disabled' : ''}`}
          >
            <input
              type="checkbox"
              checked={includeTeammates}
              disabled={visionSlot === 'all'}
              onChange={(e) => setIncludeTeammates(e.target.checked)}
            />
            <span>包含队友共享视野</span>
          </label>

          {/* CivVIReplay 级实时帝国体检快照（选中玩家时随回合动态更新政体/结社/宗教/政策卡/宗主国） */}
          {activeEmpireSnapshot && (
            <div className="civgg-empire-card">
              <div className="civgg-empire-head">
                <span className="civgg-sidebar-title">
                  EMPIRE · T{activeEmpireSnapshot.turn} 帝国体检
                </span>
              </div>

              <div className="civgg-empire-stats-row">
                {activeEmpireSnapshot.state.mil !== undefined && (
                  <span className="civgg-emp-stat is-mil">
                    ⚔ 军力 <strong>{activeEmpireSnapshot.state.mil}</strong>
                  </span>
                )}
                {activeEmpireSnapshot.state.gold !== undefined && (
                  <span className="civgg-emp-stat is-gold">
                    💰{' '}
                    <strong>
                      {activeEmpireSnapshot.state.gold >= 0
                        ? `+${activeEmpireSnapshot.state.gold}`
                        : activeEmpireSnapshot.state.gold}
                    </strong>
                  </span>
                )}
                {activeEmpireSnapshot.state.faith !== undefined && (
                  <span className="civgg-emp-stat is-faith">
                    ✦ <strong>{activeEmpireSnapshot.state.faith}</strong>
                  </span>
                )}
              </div>

              <div className="civgg-empire-kv-list">
                {activeEmpireSnapshot.state.gov && (
                  <div className="civgg-emp-kv">
                    <span>政体</span>
                    <strong>{activeEmpireSnapshot.state.gov}</strong>
                  </div>
                )}
                {activeEmpireSnapshot.state.ss && (
                  <div className="civgg-emp-kv">
                    <span>结社</span>
                    <strong className="is-ss">
                      {activeEmpireSnapshot.state.ss}
                    </strong>
                  </div>
                )}
                {activeEmpireSnapshot.state.pan && (
                  <div className="civgg-emp-kv">
                    <span>万神殿</span>
                    <strong>{activeEmpireSnapshot.state.pan}</strong>
                  </div>
                )}
                {activeEmpireSnapshot.state.rel && (
                  <div className="civgg-emp-kv">
                    <span>宗教</span>
                    <strong>{activeEmpireSnapshot.state.rel}</strong>
                  </div>
                )}
              </div>

              {activeEmpireSnapshot.state.pol &&
                activeEmpireSnapshot.state.pol.length > 0 && (
                  <div className="civgg-emp-section">
                    <div className="civgg-emp-label">当前挂卡</div>
                    <div className="civgg-emp-pills">
                      {activeEmpireSnapshot.state.pol.map((card, i) => (
                        <span key={`${card}-${i}`} className="civgg-emp-pill">
                          {card}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

              {activeEmpireSnapshot.state.suz &&
                activeEmpireSnapshot.state.suz.length > 0 && (
                  <div className="civgg-emp-section">
                    <div className="civgg-emp-label">宗主城邦</div>
                    <div className="civgg-emp-pills">
                      {activeEmpireSnapshot.state.suz.map((cs, i) => (
                        <span
                          key={`${cs}-${i}`}
                          className="civgg-emp-pill is-suz"
                        >
                          {cs}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          )}

          {/* 紧凑图例 */}
          <div className="civgg-map-key">
            <div className="civgg-sidebar-title">MAP KEY · 图例</div>
            <div className="civgg-key-grid">
              <span>
                <i className="civgg-key-dot is-city" /> 城市 / 首都 / 城墙环
              </span>
              <span>
                <i className="civgg-key-sq" /> 单位徽章 & 残血条
              </span>
              <span>
                <i className="civgg-key-line" /> 单位走位路径
              </span>
              <span>
                <i className="civgg-key-sq is-dist" /> 区域色块（科/文/军/商/工）
              </span>
              <span>
                <i className="civgg-key-dot is-wonder" /> 世界奇观（金星）
              </span>
              <span>
                <i className="civgg-key-dot is-strat" /> 战略资源（铁/马/硝…）
              </span>
              <span>
                <i className="civgg-key-dot is-hut" /> 部落村庄
              </span>
              <span>
                <i className="civgg-key-dot is-lux" /> 城邦 / 奢侈资源
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default TacticalMapReplay;
