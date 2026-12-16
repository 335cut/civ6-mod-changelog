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

export type CurveMetricKey =
  | 'sci'
  | 'cul'
  | 'food'
  | 'prod'
  | 'mil'
  | 'gold'
  | 'faith';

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
  /** 军事实力曲线 */
  mil?: number[];
  /** 净回合金曲线 */
  gold?: number[];
  /** 信仰产出曲线 */
  faith?: number[];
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
  /** 可选血量快照对：[turn, hpPercent(0..100), ...]（仅在受损或回血时记录） */
  hp?: number[];
}

/** 2D 战术复盘地图：城邦坐标 */
export interface MapReplayCityState {
  x: number;
  y: number;
  n: string;
}

/** 2D 战术复盘地图：战略资源（铁/马/硝石/煤/油/铝/铀） */
export interface MapReplayStrategic {
  x: number;
  y: number;
  /** 简码：Fe铁 Ho马 Ni硝 Co煤 Oi油 Al铝 Ur铀 */
  k: string;
  n: string;
}

/** 2D 战术复盘地图：已建成区域 */
export interface MapReplayDistrict {
  /** 建成/记录回合 */
  t: number;
  /** 归属玩家 1-based 槽位 */
  s: number;
  x: number;
  y: number;
  /** 区域色码：S学院 C剧院 E军营 G商业 I工业 H圣地 P港口 A娱乐/水上 V市政/外交 O其他 */
  k: string;
  n: string;
}

/** 2D 战术复盘地图：世界奇观 */
export interface MapReplayWonder {
  t: number;
  s: number;
  x: number;
  y: number;
  n: string;
  city?: string;
}

/** 伟人招募历史记录 */
export interface MapReplayGreatPerson {
  t: number;
  s: number;
  /** 伟人类型（如：大将军 / 大科学家 / 大工程师） */
  cls: string;
  /** 伟人名称 */
  n: string;
}

/** 单个玩家在某回合的帝国体检快照（政体 / 政策卡 / 万神殿宗教 / 秘密结社 / 宗主国 / 军力经济） */
export interface MapReplayEmpirePlayerState {
  s: number;
  gov?: string;
  pol?: string[];
  pan?: string;
  rel?: string;
  ss?: string;
  suz?: string[];
  mil?: number;
  gold?: number;
  faith?: number;
}

/** 按回合记录的全员帝国体检快照 */
export interface MapReplayEmpireSnapshot {
  t: number;
  p: MapReplayEmpirePlayerState[];
}

/** 2D 战术复盘地图（CivVIReplay + CIVGG 终极数据模型） */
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
  /** 战略资源分布 */
  strat?: MapReplayStrategic[];
  spawns: Array<{ s: number; x: number; y: number }>;
  cities: MapReplayCityEvent[];
  /** 城墙等级表：{ "x,y": 1|2|3 } */
  walls?: Record<string, number>;
  /** 已建成区域列表（地图色块 + 建造顺序） */
  dists?: MapReplayDistrict[];
  /** 已建成奇观列表（地图奇观标 + 奇观归属） */
  wonders?: MapReplayWonder[];
  /** 伟人招募记录 */
  gp?: MapReplayGreatPerson[];
  frames: MapReplayTerritoryFrame[];
  combats: MapReplayCombatEvent[];
  /** 全员单位移动轨迹（CIVGG Unit paths + 血量） */
  units?: MapReplayUnitTrack[];
  /** 各玩家逐回合新探索战争迷雾流：{ [slot]: [turn, count, plotIdx..., ...] } */
  vis?: Record<string, number[]>;
  /** 按回合采样的帝国体检快照（政体 / 政策 / 结社 / 宗教 / 宗主国） */
  empires?: MapReplayEmpireSnapshot[];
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
