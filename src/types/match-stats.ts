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
  players: MatchPlayerRecord[];
}
