import type {
  LeaderLeaderboardItem,
  MatchDetailItem,
  MatchModItem,
  MatchPlayerRecord,
  MatchSummaryItem,
  ParsedModMatchPayload,
  PlayerCurveSeries,
  PlayerLeaderboardItem,
  StatsGroup,
  StatsOverviewData,
  VictoryType,
} from '../types/match-stats';
import { getConfiguredFeedbackEndpoint } from './feedback-format';

const PASSCODE_SESSION_KEY = 'ntpvp-stats-passcode-v1';

export function getStatsApiOrigin(): string | null {
  const endpoint = getConfiguredFeedbackEndpoint();
  if (!endpoint) {
    return null;
  }
  try {
    return new URL(endpoint).origin;
  } catch {
    return null;
  }
}

export function loadSavedUploadPasscode(): string {
  try {
    return window.sessionStorage.getItem(PASSCODE_SESSION_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveUploadPasscode(code: string): void {
  try {
    if (code.trim()) {
      window.sessionStorage.setItem(PASSCODE_SESSION_KEY, code.trim());
    } else {
      window.sessionStorage.removeItem(PASSCODE_SESSION_KEY);
    }
  } catch {
    // 忽略隐私模式异常
  }
}

export interface ApiResult<T> {
  ok: boolean;
  code?: string;
  error?: string;
  data?: T;
}

async function requestStatsJson<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'DELETE';
    body?: unknown;
    passcode?: string;
    signal?: AbortSignal;
  }
): Promise<ApiResult<T>> {
  const origin = getStatsApiOrigin();
  if (!origin) {
    return {
      ok: false,
      code: 'NO_WORKER',
      error: '当前站点未配置后端 API 地址。',
    };
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options?.passcode) {
    headers['X-Stats-Passcode'] = options.passcode.trim();
  }

  try {
    const resp = await fetch(`${origin}${path}`, {
      method: options?.method ?? 'GET',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options?.signal,
    });

    if (resp.status === 404 && path.startsWith('/api/stats/')) {
      return {
        ok: false,
        code: 'WORKER_OUTDATED',
        error:
          'Cloudflare Worker 尚未更新至支持群车战绩 D1 的版本，请先更新部署 worker/src/index.js。',
      };
    }

    const payload = (await resp.json().catch(() => null)) as
      | (T & { ok?: boolean; code?: string; error?: string })
      | null;

    if (!resp.ok || !payload?.ok) {
      return {
        ok: false,
        code: payload?.code,
        error:
          payload?.error || `请求战绩服务失败（HTTP ${resp.status}），请稍后重试。`,
      };
    }

    return { ok: true, data: payload };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: '暂无法连接云端战绩服务，请检查网络或先点击「体验模拟群车数据」。',
    };
  }
}

export async function fetchStatsOverview(
  groupId: string,
  signal?: AbortSignal
): Promise<ApiResult<StatsOverviewData>> {
  const query =
    groupId && groupId !== 'all'
      ? `?groupId=${encodeURIComponent(groupId)}`
      : '';
  return requestStatsJson<StatsOverviewData>(`/api/stats/overview${query}`, {
    signal,
  });
}

export async function fetchMatchDetail(
  matchId: string,
  signal?: AbortSignal
): Promise<ApiResult<{ match: MatchDetailItem }>> {
  return requestStatsJson<{ match: MatchDetailItem }>(
    `/api/stats/matches/${encodeURIComponent(matchId)}`,
    { signal }
  );
}

export async function createStatsGroupApi(
  name: string,
  description: string,
  passcode: string
): Promise<ApiResult<{ group: StatsGroup }>> {
  return requestStatsJson<{ group: StatsGroup }>('/api/stats/groups', {
    method: 'POST',
    body: { name, description },
    passcode,
  });
}

export async function uploadMatchReportApi(
  payload: ParsedModMatchPayload & {
    groupId: string;
    uploadedBy: string;
    notes: string;
  },
  passcode: string
): Promise<ApiResult<{ matchId: string; playerCount: number }>> {
  return requestStatsJson<{ matchId: string; playerCount: number }>(
    '/api/stats/matches',
    {
      method: 'POST',
      body: payload,
      passcode,
    }
  );
}

export async function deleteMatchReportApi(
  matchId: string,
  passcode: string
): Promise<ApiResult<{ ok: boolean }>> {
  return requestStatsJson<{ ok: boolean }>(
    `/api/stats/matches/${encodeURIComponent(matchId)}`,
    {
      method: 'DELETE',
      passcode,
    }
  );
}

function safeNum(val: unknown, fallback = 0, digits = 1): number {
  const n = Number(val);
  if (!Number.isFinite(n)) {
    return fallback;
  }
  if (digits === 0) {
    return Math.round(n);
  }
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

/**
 * 解析 Mod 导出的战报码（支持 `TPVP_MATCH_V1:{...}` 前缀或裸 JSON）
 */
export function parseModExportPayload(rawText: string): {
  ok: boolean;
  data?: ParsedModMatchPayload;
  error?: string;
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: '请先粘贴从游戏内 Mod 导出的战报数据。' };
  }

  let jsonStr = trimmed;
  const prefixIdx = trimmed.indexOf('TPVP_MATCH_V1:');
  if (prefixIdx >= 0) {
    jsonStr = trimmed.slice(prefixIdx + 'TPVP_MATCH_V1:'.length).trim();
  }

  let raw: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: '战报 JSON 根节点格式不正确。' };
    }
    raw = parsed as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      error: '战报 JSON 解析失败，请确认已完整复制未截断。',
    };
  }

  const rawPlayers = Array.isArray(raw.players) ? raw.players : [];
  if (rawPlayers.length < 2) {
    return {
      ok: false,
      error: '战报中至少需要包含 2 名玩家记录。',
    };
  }

  const winningTeam =
    raw.winningTeam === null ||
    raw.winningTeam === undefined ||
    raw.winningTeam === '' ||
    Number(raw.winningTeam) < 0
      ? null
      : safeNum(raw.winningTeam, 0, 0);

  const players: MatchPlayerRecord[] = rawPlayers.slice(0, 24).map((item, idx) => {
    const p = (item && typeof item === 'object' ? item : {}) as Record<
      string,
      unknown
    >;
    const slot = safeNum(p.slot ?? idx + 1, idx + 1, 0);
    const playerName =
      String(p.playerName ?? p.name ?? '').trim().slice(0, 48) || `玩家#${slot}`;
    const networkId =
      String(p.networkId ?? p.id ?? '').trim().slice(0, 64) ||
      `LOCAL_${playerName.slice(0, 20)}_${slot}`;
    const team = safeNum(p.team ?? 1, 1, 0);
    const killsCount = safeNum(p.killsCount ?? p.kills ?? 0, 0, 0);
    const deathsCount = safeNum(p.deathsCount ?? p.deaths ?? 0, 0, 0);
    const killStrength = safeNum(p.killStrength ?? p.killStr ?? 0, 0, 0);
    const deathStrength = safeNum(p.deathStrength ?? p.deathStr ?? 0, 0, 0);

    let kdRatio = 0;
    if (killStrength > 0 || deathStrength > 0) {
      kdRatio =
        deathStrength > 0
          ? safeNum(killStrength / deathStrength, 0, 2)
          : safeNum(Math.min(99, killStrength / 40), 0, 2);
    } else if (killsCount > 0 || deathsCount > 0) {
      kdRatio =
        deathsCount > 0 ? safeNum(killsCount / deathsCount, 0, 2) : killsCount;
    }

    return {
      slot,
      networkId,
      playerName,
      team,
      isWinner:
        winningTeam !== null ? team === winningTeam : Boolean(p.isWinner),
      civType: String(p.civType ?? '').trim(),
      civName: String(p.civName ?? '').trim() || '未知文明',
      leaderType: String(p.leaderType ?? '').trim(),
      leaderName: String(p.leaderName ?? '').trim() || '未知领袖',
      killsCount,
      deathsCount,
      killStrength,
      deathStrength,
      kdRatio,
      luxuriesUnique: safeNum(p.luxuriesUnique ?? p.luxU ?? 0, 0, 0),
      luxuriesTotal: safeNum(p.luxuriesTotal ?? p.luxT ?? 0, 0, 0),
      finalScience: safeNum(p.finalScience ?? p.sci ?? 0, 0, 1),
      finalCulture: safeNum(p.finalCulture ?? p.cul ?? 0, 0, 1),
      finalFood: safeNum(p.finalFood ?? p.food ?? 0, 0, 1),
      finalProduction: safeNum(p.finalProduction ?? p.prod ?? 0, 0, 1),
      finalCities: safeNum(p.finalCities ?? p.cities ?? 0, 0, 0),
      finalPopulation: safeNum(p.finalPopulation ?? p.pop ?? 0, 0, 0),
      finalScore: safeNum(p.finalScore ?? p.score ?? 0, 0, 0),
    };
  });

  const rawMods = Array.isArray(raw.mods) ? raw.mods : [];
  const mods: MatchModItem[] = rawMods
    .slice(0, 80)
    .map((m) => {
      const obj = (m && typeof m === 'object' ? m : {}) as Record<
        string,
        unknown
      >;
      return {
        id: String(obj.id ?? '').trim(),
        name: String(obj.name ?? '').trim(),
        version: String(obj.version ?? '').trim() || undefined,
      };
    })
    .filter((m) => m.name);

  const turns = (Array.isArray(raw.turns) ? raw.turns : [])
    .slice(0, 160)
    .map((t) => safeNum(t, 1, 0));

  const curves: Record<string, PlayerCurveSeries> = {};
  if (raw.curves && typeof raw.curves === 'object') {
    const rawCurves = raw.curves as Record<string, unknown>;
    for (const p of players) {
      const src = (rawCurves[String(p.slot)] ?? rawCurves[p.networkId]) as
        | Record<string, unknown>
        | undefined;
      if (src && typeof src === 'object') {
        const readArr = (val: unknown) =>
          Array.isArray(val) ? val.slice(0, 160).map((n) => safeNum(n, 0, 1)) : [];
        curves[String(p.slot)] = {
          sci: readArr(src.sci),
          cul: readArr(src.cul),
          food: readArr(src.food),
          prod: readArr(src.prod),
        };
      }
    }
  }

  const nowIso = new Date().toISOString();
  const startedAt =
    typeof raw.startedAt === 'string' && !Number.isNaN(Date.parse(raw.startedAt))
      ? new Date(raw.startedAt).toISOString()
      : nowIso;
  const endedAt =
    typeof raw.endedAt === 'string' && !Number.isNaN(Date.parse(raw.endedAt))
      ? new Date(raw.endedAt).toISOString()
      : nowIso;
  const totalTurns = safeNum(
    raw.totalTurns ?? turns[turns.length - 1] ?? 1,
    1,
    0
  );

  const rawVictory = String(raw.victoryType ?? 'gg').toLowerCase();
  const validVictories: VictoryType[] = [
    'gg',
    'domination',
    'science',
    'culture',
    'religion',
    'diplomatic',
    'score',
    'draw',
  ];
  const victoryType: VictoryType = validVictories.includes(
    rawVictory as VictoryType
  )
    ? (rawVictory as VictoryType)
    : 'gg';

  const id =
    String(raw.id ?? '')
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '') ||
    `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const mapScript = String(raw.mapScript ?? '').trim();
  const teamSizes = new Map<number, number>();
  for (const p of players) {
    teamSizes.set(p.team, (teamSizes.get(p.team) ?? 0) + 1);
  }
  const formatLabel = Array.from(teamSizes.values()).join('v');
  const title =
    String(raw.title ?? '').trim() ||
    `${formatLabel} ${mapScript || '联机群车'}（T${totalTurns}）`;

  return {
    ok: true,
    data: {
      id,
      title,
      startedAt,
      endedAt,
      durationMinutes: safeNum(raw.durationMinutes ?? 0, 0, 0),
      totalTurns,
      mapScript,
      gameSpeed: String(raw.gameSpeed ?? '').trim(),
      winningTeam,
      victoryType,
      mods,
      turns,
      curves,
      players,
    },
  };
}

/**
 * 在纯前端本地（演示模式 / 离线预览）从对局列表动态聚合与云端 D1 完全一致的统计总览
 */
export function buildOverviewFromLocalMatches(
  groups: readonly StatsGroup[],
  allMatches: readonly MatchDetailItem[],
  selectedGroupId: string
): StatsOverviewData {
  const filtered =
    selectedGroupId && selectedGroupId !== 'all'
      ? allMatches.filter((m) => m.groupId === selectedGroupId)
      : [...allMatches];

  const playerMap = new Map<
    string,
    {
      networkId: string;
      playerName: string;
      matches: number;
      wins: number;
      totalKills: number;
      totalDeaths: number;
      totalKillStrength: number;
      totalDeathStrength: number;
      sumSci: number;
      sumCul: number;
      sumFood: number;
      sumProd: number;
      sumLux: number;
      leaders: Map<string, number>;
    }
  >();

  const leaderMap = new Map<
    string,
    {
      leaderType: string;
      leaderName: string;
      civName: string;
      picks: number;
      wins: number;
      killStr: number;
      deathStr: number;
      sumSci: number;
      sumProd: number;
    }
  >();

  for (const m of filtered) {
    for (const p of m.players) {
      let pa = playerMap.get(p.networkId);
      if (!pa) {
        pa = {
          networkId: p.networkId,
          playerName: p.playerName,
          matches: 0,
          wins: 0,
          totalKills: 0,
          totalDeaths: 0,
          totalKillStrength: 0,
          totalDeathStrength: 0,
          sumSci: 0,
          sumCul: 0,
          sumFood: 0,
          sumProd: 0,
          sumLux: 0,
          leaders: new Map(),
        };
        playerMap.set(p.networkId, pa);
      }
      pa.matches += 1;
      if (p.isWinner) pa.wins += 1;
      pa.totalKills += p.killsCount;
      pa.totalDeaths += p.deathsCount;
      pa.totalKillStrength += p.killStrength;
      pa.totalDeathStrength += p.deathStrength;
      pa.sumSci += p.finalScience;
      pa.sumCul += p.finalCulture;
      pa.sumFood += p.finalFood;
      pa.sumProd += p.finalProduction;
      pa.sumLux += p.luxuriesUnique;
      pa.leaders.set(p.leaderName, (pa.leaders.get(p.leaderName) ?? 0) + 1);

      const lKey = p.leaderType || p.leaderName;
      let la = leaderMap.get(lKey);
      if (!la) {
        la = {
          leaderType: lKey,
          leaderName: p.leaderName,
          civName: p.civName,
          picks: 0,
          wins: 0,
          killStr: 0,
          deathStr: 0,
          sumSci: 0,
          sumProd: 0,
        };
        leaderMap.set(lKey, la);
      }
      la.picks += 1;
      if (p.isWinner) la.wins += 1;
      la.killStr += p.killStrength;
      la.deathStr += p.deathStrength;
      la.sumSci += p.finalScience;
      la.sumProd += p.finalProduction;
    }
  }

  const playerLeaderboard: PlayerLeaderboardItem[] = Array.from(
    playerMap.values()
  )
    .map((pa) => {
      let favoriteLeader = '';
      let maxCnt = 0;
      for (const [ln, cnt] of pa.leaders.entries()) {
        if (cnt > maxCnt) {
          maxCnt = cnt;
          favoriteLeader = ln;
        }
      }
      const kdRatio =
        pa.totalDeathStrength > 0
          ? safeNum(pa.totalKillStrength / pa.totalDeathStrength, 0, 2)
          : pa.totalDeaths > 0
            ? safeNum(pa.totalKills / pa.totalDeaths, 0, 2)
            : pa.totalKills;
      return {
        networkId: pa.networkId,
        playerName: pa.playerName,
        matches: pa.matches,
        wins: pa.wins,
        winRate: Math.round((pa.wins / pa.matches) * 1000) / 10,
        totalKills: pa.totalKills,
        totalDeaths: pa.totalDeaths,
        totalKillStrength: pa.totalKillStrength,
        totalDeathStrength: pa.totalDeathStrength,
        kdRatio,
        avgScience: safeNum(pa.sumSci / pa.matches, 0, 1),
        avgCulture: safeNum(pa.sumCul / pa.matches, 0, 1),
        avgFood: safeNum(pa.sumFood / pa.matches, 0, 1),
        avgProduction: safeNum(pa.sumProd / pa.matches, 0, 1),
        avgLuxuriesUnique: safeNum(pa.sumLux / pa.matches, 0, 1),
        favoriteLeader,
      };
    })
    .sort((a, b) => b.matches - a.matches || b.winRate - a.winRate || b.kdRatio - a.kdRatio);

  const leaderLeaderboard: LeaderLeaderboardItem[] = Array.from(
    leaderMap.values()
  )
    .map((la) => ({
      leaderType: la.leaderType,
      leaderName: la.leaderName,
      civName: la.civName,
      picks: la.picks,
      wins: la.wins,
      winRate: Math.round((la.wins / la.picks) * 1000) / 10,
      avgKdRatio: la.deathStr > 0 ? safeNum(la.killStr / la.deathStr, 0, 2) : 0,
      avgScience: safeNum(la.sumSci / la.picks, 0, 1),
      avgProduction: safeNum(la.sumProd / la.picks, 0, 1),
    }))
    .sort((a, b) => b.picks - a.picks || b.winRate - a.winRate);

  const matches: MatchSummaryItem[] = filtered.map((m) => ({
    ...m,
    modCount: m.mods.length,
  }));

  return {
    groups: [...groups],
    totals: {
      groupCount: groups.length,
      matchCount: matches.length,
      uniquePlayerCount: playerLeaderboard.length,
      totalTurns: matches.reduce((s, item) => s + item.totalTurns, 0),
    },
    matches,
    playerLeaderboard,
    leaderLeaderboard,
  };
}

export function formatMatchDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export const VICTORY_TYPE_LABELS: Record<VictoryType, string> = {
  gg: '公屏 GG 结算',
  domination: '征服胜利',
  science: '科技胜利',
  culture: '文化胜利',
  religion: '宗教胜利',
  diplomatic: '外交胜利',
  score: '分数胜利',
  draw: '平局 / 流局',
};
