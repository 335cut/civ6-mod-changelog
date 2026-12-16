import type {
  LeaderLeaderboardItem,
  MapReplayCityEvent,
  MapReplayCityState,
  MapReplayCombatEvent,
  MapReplayDistrict,
  MapReplayEmpirePlayerState,
  MapReplayEmpireSnapshot,
  MapReplayGreatPerson,
  MapReplayLuxury,
  MapReplayStrategic,
  MapReplayTerritoryFrame,
  MapReplayUnitTrack,
  MapReplayWonder,
  MatchDetailItem,
  MatchMapReplay,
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

/** 文明 6 全部官方 DLC / 资料片 / 领袖包 / 情景 UUID 集合（统一过滤，仅保留社区模组） */
const OFFICIAL_CIV6_MOD_IDS = new Set<string>([
  '02a8bdde-67ea-4d38-9540-26e685e3156e', // Aztec
  '05698e46-1032-43c7-a40c-fa3d02858d2a', // Vikings Scenario
  '0c0c1169-cc34-44a6-9db9-52ca4499a2cf', // Scout Cat
  '113d9459-0a3b-4fcb-a49c-483f40303575', // Teddy Roosevelt
  '17462e0f-1ee1-4819-aaaa-052b5896b02a', // Tutorial
  '19d1c7ec-54de-11ea-a2e3-2e728ce88125', // Tree Randomizer
  '19ed1a36-d744-4a58-8f8b-0376c2ba86e5', // Barbarian Clans
  '1b28771a-c749-434b-9053-d1380c553de9', // Rise and Fall
  '1b394fe9-23dc-4868-8f0a-5220cb8fb427', // Ethiopia
  '1f367231-a040-4793-bdbb-088816853683', // Indonesia & Khmer
  '249d9276-0832-48e4-b370-14531fa4e33c', // Great Builders
  '258ef3ca-890b-4863-8a52-982822eff7bd', // Rulers of England
  '2f3a65c2-0883-4bf6-8c70-eda688c66f3c', // Alexander Scenario
  '2f6e858a-28ef-46b3-beac-b985e52e9bc1', // Vikings Landmarks
  '3809975f-263f-40a2-a747-8bfb171d821a', // Poland
  '455b6e2d-821d-4d49-9fcd-fc950ac6a521', // Religious Combat Scenario
  '4873eb62-8ccc-4574-b784-dda455e74e68', // Gathering Storm
  '5b0445c9-1376-45ad-9b51-c96a83a8f17d', // War Machine Scenario
  '5e991a08-08fd-4774-968b-a85377ecf60d', // Napoleon Scenario
  '643ea320-8e1a-4cf1-a01c-00d88ddd131a', // Nubia
  '648cd2a8-057a-4eb5-9e41-e1f7d86b5443', // Cold War Scenario
  '7619f77b-baa7-4912-aa6e-45c124e6ecfd', // Nubia Scenario
  '7a66db58-b354-4061-8c80-95b638dd6f6c', // Great Negotiators
  '7d27831b-baa6-4a8b-a39c-94243bad3f47', // Rulers of China
  '82ae6f24-930f-4640-833c-fcdfd4845757', // Rulers of the Sahara
  '8424840c-92ef-4426-a9b4-b4e0cb818049', // Babylon
  '8550ed6c-e370-426c-80cd-ab4b46b201dd', // Indonesia Khmer Scenario
  '9de86512-de1a-400d-8c0a-ab46ebbf76b9', // Gran Colombia & Maya
  '9ed63236-617c-45a6-bb70-8cb6b0be8ed2', // Julius Caesar
  'a1100fc4-70f2-4129-ac27-2a65a685ed08', // Byzantium & Gaul
  'a3f42cd4-6c3e-4f5a-bc81-be29e0c0b87c', // Kublai Khan & Vietnam
  'a55fafb4-9070-4597-9453-b28a99910cda', // Pirates Scenario
  'c1f775d8-59b5-401b-b86d-78faf3446ec7', // Black Death Scenario
  'cd953ad5-2869-4654-91ec-e48d118ef3f3', // Poland Scenario
  'ce5876cd-6900-46d1-9c9c-8dba1f28872e', // Catherine de Medici
  'd70c8f1f-3954-460f-a9d9-09498bf773c9', // Australia Scenario
  'e2749e9a-8056-45cd-901b-c368c8e83deb', // Macedonia & Persia
  'e3f53c61-371c-440b-96ce-077d318b36c0', // Australia
  'f264ee10-f21b-4a9a-bbcd-d534e9843e90', // Red Death Scenario
  'f48213b4-56f5-45dd-92f7-ac78e49bda49', // Great Commanders
  'f653805e-f7c8-44e1-8cbd-fb48d7aabcba', // Ancient Rivals Scenario
  'ffdf4e79-dee2-47bb-919b-f5739106627a', // Portugal
]);

/**
 * 过滤掉文明 6 官方资料片、DLC、领袖包及官方情景，仅保留社区模组
 */
export function filterCommunityMods(
  mods: readonly MatchModItem[]
): MatchModItem[] {
  return mods.filter((mod) => {
    const normalizedId = mod.id.trim().toLowerCase().replace(/[{}]/g, '');
    if (normalizedId && OFFICIAL_CIV6_MOD_IDS.has(normalizedId)) {
      return false;
    }
    return Boolean(mod.name.trim());
  });
}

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

export async function fetchStatsGroups(
  signal?: AbortSignal
): Promise<ApiResult<{ groups: StatsGroup[] }>> {
  return requestStatsJson<{ groups: StatsGroup[] }>('/api/stats/groups', {
    signal,
  });
}

export async function fetchStatsOverview(
  groupId: string,
  signal?: AbortSignal
): Promise<ApiResult<StatsOverviewData>> {
  const query = `?groupId=${encodeURIComponent(groupId)}`;
  return requestStatsJson<StatsOverviewData>(`/api/stats/overview${query}`, {
    signal,
  });
}

export async function fetchMatchDetail(
  matchId: string,
  signal?: AbortSignal
): Promise<ApiResult<{ match: MatchDetailItem }>> {
  const res = await requestStatsJson<{ match: MatchDetailItem }>(
    `/api/stats/matches/${encodeURIComponent(matchId)}`,
    { signal }
  );
  if (res.ok && res.data?.match) {
    const communityMods = filterCommunityMods(res.data.match.mods);
    res.data.match = {
      ...res.data.match,
      mods: communityMods,
      modCount: communityMods.length,
    };
  }
  return res;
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
  const mods: MatchModItem[] = filterCommunityMods(
    rawMods.slice(0, 120).map((m) => {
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
  );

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
        const mil = readArr(src.mil);
        const gold = readArr(src.gold);
        const faith = readArr(src.faith);
        curves[String(p.slot)] = {
          sci: readArr(src.sci),
          cul: readArr(src.cul),
          food: readArr(src.food),
          prod: readArr(src.prod),
          ...(mil.length > 0 ? { mil } : {}),
          ...(gold.length > 0 ? { gold } : {}),
          ...(faith.length > 0 ? { faith } : {}),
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

  // 解析可选的 2D 战术复盘地图数据
  let replay: MatchMapReplay | null = null;
  if (raw.replay && typeof raw.replay === 'object' && !Array.isArray(raw.replay)) {
    const rr = raw.replay as Record<string, unknown>;
    const w = safeNum(rr.w, 0, 0);
    const h = safeNum(rr.h, 0, 0);
    const tStr =
      typeof rr.t === 'string'
        ? rr.t.replace(/[^A-Za-z0-9]/g, '').slice(0, 24_000)
        : '';
    if (w >= 8 && h >= 8 && tStr.length > 0) {
      const maxIdx = w * h - 1;
      const lux: MapReplayLuxury[] = (Array.isArray(rr.lux) ? rr.lux : [])
        .slice(0, 240)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<
            string,
            unknown
          >;
          return {
            x: Math.max(0, Math.min(w - 1, safeNum(obj.x, 0, 0))),
            y: Math.max(0, Math.min(h - 1, safeNum(obj.y, 0, 0))),
            n: String(obj.n ?? '').trim().slice(0, 32) || '奢侈',
          };
        });

      const spawns = (Array.isArray(rr.spawns) ? rr.spawns : [])
        .slice(0, 24)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<
            string,
            unknown
          >;
          return {
            s: Math.max(1, safeNum(obj.s, 1, 0)),
            x: Math.max(0, Math.min(w - 1, safeNum(obj.x, 0, 0))),
            y: Math.max(0, Math.min(h - 1, safeNum(obj.y, 0, 0))),
          };
        });

      const cities: MapReplayCityEvent[] = (
        Array.isArray(rr.cities) ? rr.cities : []
      )
        .slice(0, 360)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<
            string,
            unknown
          >;
          const k: 'f' | 'c' | 'r' =
            obj.k === 'c' || obj.k === 'r' ? obj.k : 'f';
          const out: MapReplayCityEvent = {
            t: Math.max(1, safeNum(obj.t, 1, 0)),
            k,
            s: Math.max(1, safeNum(obj.s, 1, 0)),
            x: Math.max(0, Math.min(w - 1, safeNum(obj.x, 0, 0))),
            y: Math.max(0, Math.min(h - 1, safeNum(obj.y, 0, 0))),
            n: String(obj.n ?? '').trim().slice(0, 40) || '城市',
          };
          if (obj.cap) out.cap = true;
          if (k === 'c' && Number(obj.from) > 0) {
            out.from = Math.max(1, safeNum(obj.from, 1, 0));
          }
          return out;
        });

      const frames: MapReplayTerritoryFrame[] = (
        Array.isArray(rr.frames) ? rr.frames : []
      )
        .slice(0, 80)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<
            string,
            unknown
          >;
          const rawD = Array.isArray(obj.d) ? obj.d : [];
          const d: number[] = [];
          for (let di = 0; di + 1 < rawD.length; di += 2) {
            const idx = Math.max(0, Math.min(maxIdx, safeNum(rawD[di], 0, 0)));
            const owner = Math.max(0, safeNum(rawD[di + 1], 0, 0));
            d.push(idx, owner);
          }
          return {
            t: Math.max(1, safeNum(obj.t, 1, 0)),
            d,
          };
        });

      const combats: MapReplayCombatEvent[] = (
        Array.isArray(rr.combats) ? rr.combats : []
      )
        .slice(0, 600)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<
            string,
            unknown
          >;
          const out: MapReplayCombatEvent = {
            t: Math.max(1, safeNum(obj.t, 1, 0)),
            x: Math.max(0, Math.min(w - 1, safeNum(obj.x, 0, 0))),
            y: Math.max(0, Math.min(h - 1, safeNum(obj.y, 0, 0))),
            a: Math.max(1, safeNum(obj.a, 1, 0)),
            d: Math.max(1, safeNum(obj.d, 1, 0)),
            str: Math.max(0, safeNum(obj.str, 0, 0)),
          };
          if (obj.ax !== undefined && obj.ay !== undefined) {
            out.ax = Math.max(0, Math.min(w - 1, safeNum(obj.ax, 0, 0)));
            out.ay = Math.max(0, Math.min(h - 1, safeNum(obj.ay, 0, 0)));
          }
          if (Number(obj.kill) > 0) {
            out.kill = Math.max(1, safeNum(obj.kill, 1, 0));
          }
          return out;
        });

      // 河流稀疏数组 [plotIndex, mask, ...]
      const rawRiv = Array.isArray(rr.riv) ? rr.riv : [];
      const riv: number[] = [];
      for (let ri = 0; ri + 1 < rawRiv.length && riv.length < 12_000; ri += 2) {
        const idx = Math.max(0, Math.min(maxIdx, safeNum(rawRiv[ri], 0, 0)));
        const mask = safeNum(rawRiv[ri + 1], 0, 0) & 7;
        if (mask > 0) riv.push(idx, mask);
      }

      // 部落村庄 [x, y, clearedTurn][]
      const huts: Array<[number, number, number]> = (
        Array.isArray(rr.huts) ? rr.huts : []
      )
        .slice(0, 120)
        .filter((hItem) => Array.isArray(hItem) && hItem.length >= 2)
        .map((hItem) => {
          const arr = hItem as unknown[];
          return [
            Math.max(0, Math.min(w - 1, safeNum(arr[0], 0, 0))),
            Math.max(0, Math.min(h - 1, safeNum(arr[1], 0, 0))),
            Math.max(0, safeNum(arr[2] ?? 0, 0, 0)),
          ];
        });

      // 城邦坐标
      const cs: MapReplayCityState[] = (Array.isArray(rr.cs) ? rr.cs : [])
        .slice(0, 48)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<
            string,
            unknown
          >;
          return {
            x: Math.max(0, Math.min(w - 1, safeNum(obj.x, 0, 0))),
            y: Math.max(0, Math.min(h - 1, safeNum(obj.y, 0, 0))),
            n: String(obj.n ?? '').trim().slice(0, 32) || '城邦',
          };
        });

      // 单位完整移动轨迹（CIVGG Unit paths）
      const units: MapReplayUnitTrack[] = [];
      let totalSteps = 0;
      for (const rawU of (Array.isArray(rr.units) ? rr.units : []).slice(0, 480)) {
        const obj = (rawU && typeof rawU === 'object' ? rawU : {}) as Record<
          string,
          unknown
        >;
        const rawP = Array.isArray(obj.p) ? obj.p : [];
        const p: number[] = [];
        for (
          let pi = 0;
          pi + 2 < rawP.length && totalSteps < 18_000;
          pi += 3
        ) {
          p.push(
            Math.max(1, safeNum(rawP[pi], 1, 0)),
            Math.max(0, Math.min(w - 1, safeNum(rawP[pi + 1], 0, 0))),
            Math.max(0, Math.min(h - 1, safeNum(rawP[pi + 2], 0, 0)))
          );
          totalSteps += 1;
        }
        if (p.length >= 3) {
          const rawHp = Array.isArray(obj.hp) ? obj.hp : [];
          const hp: number[] = [];
          for (let hi = 0; hi + 1 < rawHp.length && hi < 60; hi += 2) {
            hp.push(
              Math.max(1, safeNum(rawHp[hi], 1, 0)),
              Math.max(0, Math.min(100, safeNum(rawHp[hi + 1], 100, 0)))
            );
          }
          units.push({
            s: Math.max(0, safeNum(obj.s, 0, 0)),
            r: String(obj.r ?? 'O').trim().slice(0, 2) || 'O',
            b: Math.max(1, safeNum(obj.b ?? p[0], 1, 0)),
            e: Math.max(0, safeNum(obj.e ?? 0, 0, 0)),
            p,
            ...(hp.length >= 2 ? { hp } : {}),
          });
        }
      }

      // 战略资源分布
      const strat: MapReplayStrategic[] = (Array.isArray(rr.strat) ? rr.strat : [])
        .slice(0, 260)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            x: Math.max(0, Math.min(w - 1, safeNum(obj.x, 0, 0))),
            y: Math.max(0, Math.min(h - 1, safeNum(obj.y, 0, 0))),
            k: String(obj.k ?? 'Fe').trim().slice(0, 3) || 'Fe',
            n: String(obj.n ?? '').trim().slice(0, 24) || '战略资源',
          };
        });

      // 城墙等级表
      const walls: Record<string, number> = {};
      if (rr.walls && typeof rr.walls === 'object' && !Array.isArray(rr.walls)) {
        for (const [coordKey, lvl] of Object.entries(rr.walls as Record<string, unknown>).slice(0, 260)) {
          const n = Math.max(0, Math.min(3, safeNum(lvl, 0, 0)));
          if (n > 0 && /^\d+,\d+$/.test(coordKey)) {
            walls[coordKey] = n;
          }
        }
      }

      // 区域列表
      const dists: MapReplayDistrict[] = (Array.isArray(rr.dists) ? rr.dists : [])
        .slice(0, 600)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            t: Math.max(1, safeNum(obj.t, 1, 0)),
            s: Math.max(1, safeNum(obj.s, 1, 0)),
            x: Math.max(0, Math.min(w - 1, safeNum(obj.x, 0, 0))),
            y: Math.max(0, Math.min(h - 1, safeNum(obj.y, 0, 0))),
            k: String(obj.k ?? 'O').trim().slice(0, 2) || 'O',
            n: String(obj.n ?? '').trim().slice(0, 32) || '区域',
          };
        });

      // 奇观列表
      const wonders: MapReplayWonder[] = (Array.isArray(rr.wonders) ? rr.wonders : [])
        .slice(0, 120)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const city = String(obj.city ?? '').trim().slice(0, 32);
          return {
            t: Math.max(1, safeNum(obj.t, 1, 0)),
            s: Math.max(1, safeNum(obj.s, 1, 0)),
            x: Math.max(0, Math.min(w - 1, safeNum(obj.x, 0, 0))),
            y: Math.max(0, Math.min(h - 1, safeNum(obj.y, 0, 0))),
            n: String(obj.n ?? '').trim().slice(0, 40) || '奇观',
            ...(city ? { city } : {}),
          };
        });

      // 伟人招募列表
      const gp: MapReplayGreatPerson[] = (Array.isArray(rr.gp) ? rr.gp : [])
        .slice(0, 200)
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            t: Math.max(1, safeNum(obj.t, 1, 0)),
            s: Math.max(1, safeNum(obj.s, 1, 0)),
            cls: String(obj.cls ?? '').trim().slice(0, 24) || '伟人',
            n: String(obj.n ?? '').trim().slice(0, 40) || '未知伟人',
          };
        });

      // 帝国体检快照
      const empires: MapReplayEmpireSnapshot[] = (Array.isArray(rr.empires) ? rr.empires : [])
        .slice(0, 50)
        .map((snap) => {
          const sObj = (snap && typeof snap === 'object' ? snap : {}) as Record<string, unknown>;
          const rawP = Array.isArray(sObj.p) ? sObj.p : [];
          const pList: MapReplayEmpirePlayerState[] = rawP.slice(0, 24).map((ps) => {
            const po = (ps && typeof ps === 'object' ? ps : {}) as Record<string, unknown>;
            const pol = Array.isArray(po.pol)
              ? po.pol.slice(0, 16).map((x) => String(x ?? '').trim().slice(0, 32)).filter(Boolean)
              : undefined;
            const suz = Array.isArray(po.suz)
              ? po.suz.slice(0, 20).map((x) => String(x ?? '').trim().slice(0, 24)).filter(Boolean)
              : undefined;
            const out: MapReplayEmpirePlayerState = {
              s: Math.max(1, safeNum(po.s, 1, 0)),
            };
            if (po.gov) out.gov = String(po.gov).trim().slice(0, 32);
            if (pol && pol.length > 0) out.pol = pol;
            if (po.pan) out.pan = String(po.pan).trim().slice(0, 32);
            if (po.rel) out.rel = String(po.rel).trim().slice(0, 32);
            if (po.ss) out.ss = String(po.ss).trim().slice(0, 32);
            if (suz && suz.length > 0) out.suz = suz;
            if (po.mil !== undefined) out.mil = safeNum(po.mil, 0, 0);
            if (po.gold !== undefined) out.gold = safeNum(po.gold, 0, 1);
            if (po.faith !== undefined) out.faith = safeNum(po.faith, 0, 1);
            return out;
          });
          return {
            t: Math.max(1, safeNum(sObj.t, 1, 0)),
            p: pList,
          };
        })
        .filter((s) => s.p.length > 0);

      // 各玩家逐回合新探索迷雾流
      const vis: Record<string, number[]> = {};
      if (rr.vis && typeof rr.vis === 'object' && !Array.isArray(rr.vis)) {
        const rawVis = rr.vis as Record<string, unknown>;
        for (const [slotKey, stream] of Object.entries(rawVis).slice(0, 24)) {
          if (!Array.isArray(stream)) continue;
          const cleanStream: number[] = [];
          for (let vi = 0; vi < stream.length && vi < 12_000; vi += 1) {
            cleanStream.push(Math.max(0, safeNum(stream[vi], 0, 0)));
          }
          if (cleanStream.length >= 2) {
            vis[slotKey] = cleanStream;
          }
        }
      }

      replay = {
        w,
        h,
        t: tStr,
        riv: riv.length > 0 ? riv : undefined,
        huts: huts.length > 0 ? huts : undefined,
        cs: cs.length > 0 ? cs : undefined,
        lux,
        strat: strat.length > 0 ? strat : undefined,
        spawns,
        cities,
        walls: Object.keys(walls).length > 0 ? walls : undefined,
        dists: dists.length > 0 ? dists : undefined,
        wonders: wonders.length > 0 ? wonders : undefined,
        gp: gp.length > 0 ? gp : undefined,
        frames,
        combats,
        units: units.length > 0 ? units : undefined,
        vis: Object.keys(vis).length > 0 ? vis : undefined,
        empires: empires.length > 0 ? empires : undefined,
      };
    }
  }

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
      replay,
      players,
    },
  };
}

export interface ExtractedLogMatchItem {
  rawPayload: string;
  parsed: ParsedModMatchPayload;
  lineNumber: number;
}

/**
 * 从文明 6 的 Lua.log（或导出的纯文本）中自动提取全部有效 TPVP_MATCH_V1 战报记录（按最新优先排序）
 */
export function extractModExportsFromLogText(
  logText: string
): ExtractedLogMatchItem[] {
  const lines = logText.split(/\r?\n/);
  const found: ExtractedLogMatchItem[] = [];
  const seenKeys = new Map<string, number>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const markerIdx = line.indexOf('TPVP_MATCH_V1:');
    if (markerIdx < 0) {
      continue;
    }
    const rawPayload = line.slice(markerIdx).trim();
    const res = parseModExportPayload(rawPayload);
    if (!res.ok || !res.data) {
      continue;
    }
    const dedupKey = `${res.data.id}::T${res.data.totalTurns}::P${res.data.players.length}`;
    const existingIdx = seenKeys.get(dedupKey);
    const entry: ExtractedLogMatchItem = {
      rawPayload,
      parsed: res.data,
      lineNumber: i + 1,
    };
    if (existingIdx !== undefined) {
      found[existingIdx] = entry;
    } else {
      seenKeys.set(dedupKey, found.length);
      found.push(entry);
    }
  }

  return found.reverse();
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
