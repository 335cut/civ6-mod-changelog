/**
 * 群车数据统计（试验功能 · 方案 1 Cloudflare D1）核心类型定义
 */

export type VictoryType =
  | 'gg'
  | 'domination'
  | 'science'
  | 'culture'
  | 'religion'
  | 'diplomatic'
  | 'score'
  | 'draw';

export type CurveMetricKey = 'sci' | 'cul' | 'food' | 'prod';

export interface StatsGroup {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  matchCount: number;
  lastMatchAt: string | null;
}

export interface MatchModItem {
  id: string;
  name: string;
  version?: string;
}

export interface PlayerCurveSeries {
  sci: number[];
  cul: number[];
  food: number[];
  prod: number[];
}

/** 2D 战术复盘地图：城市建城/攻占/烧城事件 */
export interface MapReplayCityEvent {
  /** 事件回合 */
  t: number;
  /** f=坐城, c=攻占易主, r=摧毁烧城 */
  k: 'f' | 'c' | 'r';
  /** 归属玩家 1-based 槽位 */
  s: number;
  x: number;
  y: number;
  /** 城市名 */
  n: string;
  /** 是否为首都 */
  cap?: boolean;
  /** 原归属槽位（攻占时） */
  from?: number;
}

/** 2D 战术复盘地图：主要文明间 PVP 战斗与阵亡点 */
export interface MapReplayCombatEvent {
  t: number;
  x: number;
  y: number;
  ax?: number;
  ay?: number;
  /** 进攻方 1-based 槽位 */
  a: number;
  /** 防守方 1-based 槽位 */
  d: number;
  /** 战斗力权重 */
  str: number;
  /** 阵亡方 1-based 槽位（0 或省略表示无阵亡） */
  kill?: number;
}

/** 2D 战术复盘地图：奢侈资源地块坐标 */
export interface MapReplayLuxury {
  x: number;
  y: number;
  n: string;
}

/** 2D 战术复盘地图：领土归属增量帧（仅存变化地块 [plotIndex, ownerSlot, ...]） */
export interface MapReplayTerritoryFrame {
  t: number;
  d: number[];
}

/** 2D 战术复盘地图：单个单位完整移动轨迹（CIVGG Unit paths） */
export interface MapReplayUnitTrack {
  /** 所属玩家 1-based 槽位（0 = 蛮族） */
  s: number;
  /** 兵种简码：S侦察 T开拓者 B建造者 M近战 R远程 C骑兵 G攻城 N海军 A抗骑 E宗教伟人 O其他 */
  r: string;
  /** 首次出现回合 */
  b: number;
  /** 阵亡/消失回合（0 表示终局仍存活） */
  e: number;
  /** 扁平路径三元组：[turn, x, y, turn, x, y, ...] */
  p: number[];
}

/** 2D 战术复盘地图：城邦坐标 */
export interface MapReplayCityState {
  x: number;
  y: number;
  n: string;
}

/** 2D 战术复盘地图（CIVGG 级完整数据：底图 + 河流 + 村庄/城邦 + 奢侈 + 城池 + 领土 + 单位路径 + 战争迷雾视野 + PVP 战斗） */
export interface MatchMapReplay {
  w: number;
  h: number;
  /** RLE 行程压缩地形编码（行优先 y=0..h-1, x=0..w-1） */
  t: string;
  /** 河流边稀疏数组：[plotIndex, mask, ...]（bit1=东边, bit2=东南边, bit4=西南边） */
  riv?: number[];
  /** 部落村庄：[x, y, clearedTurn][]（clearedTurn=0 表示终局仍未被踩） */
  huts?: Array<[number, number, number]>;
  /** 城邦坐标列表 */
  cs?: MapReplayCityState[];
  lux: MapReplayLuxury[];
  spawns: Array<{ s: number; x: number; y: number }>;
  cities: MapReplayCityEvent[];
  frames: MapReplayTerritoryFrame[];
  combats: MapReplayCombatEvent[];
  /** 全员单位移动轨迹（CIVGG Unit paths） */
  units?: MapReplayUnitTrack[];
  /** 各玩家逐回合新探索战争迷雾流：{ [slot]: [turn, count, plotIdx..., ...] } */
  vis?: Record<string, number[]>;
}

export interface MatchPlayerRecord {
  slot: number;
  networkId: string;
  playerName: string;
  team: number;
  isWinner: boolean;
  civType: string;
  civName: string;
  leaderType: string;
  leaderName: string;
  killsCount: number;
  deathsCount: number;
  killStrength: number;
  deathStrength: number;
  kdRatio: number;
  luxuriesUnique: number;
  luxuriesTotal: number;
  finalScience: number;
  finalCulture: number;
  finalFood: number;
  finalProduction: number;
  finalCities: number;
  finalPopulation: number;
  finalScore: number;
}

export interface MatchSummaryItem {
  id: string;
  groupId: string;
  groupName: string;
  title: string;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  totalTurns: number;
  mapScript: string;
  gameSpeed: string;
  winningTeam: number | null;
  victoryType: VictoryType;
  modCount: number;
  mods: MatchModItem[];
  uploadedBy: string;
  notes: string;
  players: MatchPlayerRecord[];
}

export interface MatchDetailItem extends MatchSummaryItem {
  turns: number[];
  curves: Record<string, PlayerCurveSeries>;
  replay?: MatchMapReplay | null;
  createdAt?: string;
}

export interface PlayerLeaderboardItem {
  networkId: string;
  playerName: string;
  matches: number;
  wins: number;
  winRate: number;
  totalKills: number;
  totalDeaths: number;
  totalKillStrength: number;
  totalDeathStrength: number;
  kdRatio: number;
  avgScience: number;
  avgCulture: number;
  avgFood: number;
  avgProduction: number;
  avgLuxuriesUnique: number;
  favoriteLeader: string;
}

export interface LeaderLeaderboardItem {
  leaderType: string;
  leaderName: string;
  civName: string;
  picks: number;
  wins: number;
  winRate: number;
  avgKdRatio: number;
  avgScience: number;
  avgProduction: number;
}

export interface StatsOverviewTotals {
  groupCount: number;
  matchCount: number;
  uniquePlayerCount: number;
  totalTurns: number;
}

export interface StatsOverviewData {
  groups: StatsGroup[];
  totals: StatsOverviewTotals;
  matches: MatchSummaryItem[];
  playerLeaderboard: PlayerLeaderboardItem[];
  leaderLeaderboard: LeaderLeaderboardItem[];
}

/** 从 Mod 导出的原始战报解析后用于预览与上传的结构 */
export interface ParsedModMatchPayload {
  id: string;
  title: string;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  totalTurns: number;
  mapScript: string;
  gameSpeed: string;
  winningTeam: number | null;
  victoryType: VictoryType;
  mods: MatchModItem[];
  turns: number[];
  curves: Record<string, PlayerCurveSeries>;
  replay?: MatchMapReplay | null;
  players: MatchPlayerRecord[];
}
