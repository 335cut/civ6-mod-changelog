import { BLACKLIST_TAG_MAP, BLACKLIST_TAGS } from '../data/blacklist';
import type {
  BlacklistEntry,
  BlacklistReportDraft,
  BlacklistSeverity,
  BlacklistTagId,
  PlayerPlatform,
  RoomCheckInputPlayer,
  RoomCheckResultItem,
  RoomCheckSummary,
} from '../types/blacklist';

const STEAM_ID64_REGEX = /^\d{17}$/;
const EPIC_ID_REGEX = /^[0-9a-f]{32}$/i;
const STEAM_PROFILE_URL_REGEX =
  /steamcommunity\.com\/profiles\/(\d{17})(?:\/|\?|#|$)/i;
const VALID_TAG_SET = new Set<string>(BLACKLIST_TAGS.map((tag) => tag.id));
const MAX_ROOM_CHECK_PLAYERS = 32;

const SEVERITY_WEIGHT: Record<BlacklistSeverity, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

/**
 * 获取今日 YYYY-MM-DD 日期字符串
 */
export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 识别玩家网络 ID 所属平台（SteamID64 / Epic 32位十六进制）
 */
export function detectPlayerPlatform(networkId: string): PlayerPlatform {
  const cleaned = networkId.trim();
  if (STEAM_ID64_REGEX.test(cleaned)) {
    return 'steam';
  }
  if (EPIC_ID_REGEX.test(cleaned)) {
    return 'epic';
  }
  return 'unknown';
}

/**
 * 清洗单个输入（支持直接粘贴 17 位 SteamID64、32 位 Epic ID 或 Steam 个人主页链接）
 */
export function normalizeNetworkId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }

  const profileMatch = trimmed.match(STEAM_PROFILE_URL_REGEX);
  if (profileMatch) {
    return profileMatch[1];
  }

  // 去掉首尾常见标点与引号
  const stripped = trimmed.replace(/^[\s"'`[\]()<>]+|[\s"'`[\]()<>]+$/g, '');
  if (STEAM_ID64_REGEX.test(stripped)) {
    return stripped;
  }
  if (EPIC_ID_REGEX.test(stripped)) {
    return stripped.toLowerCase();
  }
  return stripped;
}

/**
 * 判断规范化后的网络 ID 是否合法（Steam 17 位数字或 Epic 32 位十六进制）
 */
export function isValidNetworkId(networkId: string): boolean {
  return detectPlayerPlatform(networkId) !== 'unknown';
}

/**
 * 生成安全的 Steam 个人主页外链（仅限合法 17 位 SteamID64）
 */
export function getSteamProfileUrl(
  networkId: string,
  platform?: PlayerPlatform
): string | null {
  const resolvedPlatform = platform ?? detectPlayerPlatform(networkId);
  if (resolvedPlatform !== 'steam' || !STEAM_ID64_REGEX.test(networkId)) {
    return null;
  }
  return `https://steamcommunity.com/profiles/${networkId}`;
}

/**
 * 计算一组违规标签中的最高风险等级
 */
export function getHighestSeverity(
  tags: readonly BlacklistTagId[]
): BlacklistSeverity {
  let best: BlacklistSeverity = 'low';
  for (const tagId of tags) {
    const meta = BLACKLIST_TAG_MAP[tagId];
    if (meta && SEVERITY_WEIGHT[meta.severity] > SEVERITY_WEIGHT[best]) {
      best = meta.severity;
    }
  }
  return best;
}

/**
 * 清理昵称中的控制字符与多余空白
 */
function sanitizeLobbyName(raw: string | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 36);
  return cleaned || undefined;
}

/**
 * 从页面 URL 查询参数中解析 Mod 一键跳转带入的查房数据
 * 支持两种协议：
 * 1. ?tab=blacklist&p=76561198...|昵称,76561198...|昵称 （推荐，含房间昵称）
 * 2. ?tab=blacklist&check=76561198...,76561198...       （纯 ID 紧凑兜底）
 */
export function parseRoomCheckFromUrl(search: string): {
  isBlacklistRoute: boolean;
  players: RoomCheckInputPlayer[];
} {
  const params = new URLSearchParams(search);
  const tab = (params.get('tab') ?? '').trim().toLowerCase();
  const rawPairs = params.get('p') ?? '';
  const rawCheck = params.get('check') ?? '';

  const players: RoomCheckInputPlayer[] = [];
  const seen = new Set<string>();

  const pushPlayer = (rawId: string, rawName?: string) => {
    if (players.length >= MAX_ROOM_CHECK_PLAYERS) {
      return;
    }
    const id = normalizeNetworkId(rawId);
    if (!isValidNetworkId(id) || seen.has(id)) {
      return;
    }
    seen.add(id);
    players.push({
      networkId: id,
      lobbyName: sanitizeLobbyName(rawName),
      platform: detectPlayerPlatform(id),
    });
  };

  if (rawPairs.trim()) {
    const segments = rawPairs.split(',');
    for (const segment of segments) {
      const trimmed = segment.trim();
      if (!trimmed) {
        continue;
      }
      const sepIndex = trimmed.indexOf('|');
      if (sepIndex >= 0) {
        pushPlayer(trimmed.slice(0, sepIndex), trimmed.slice(sepIndex + 1));
      } else {
        pushPlayer(trimmed);
      }
    }
  }

  if (rawCheck.trim()) {
    const segments = rawCheck.split(/[\s,;]+/);
    for (const segment of segments) {
      if (segment.trim()) {
        pushPlayer(segment);
      }
    }
  }

  const isBlacklistRoute =
    tab === 'blacklist' ||
    tab === 'check' ||
    players.length > 0 ||
    rawPairs.trim().length > 0 ||
    rawCheck.trim().length > 0;

  return { isBlacklistRoute, players };
}

/**
 * 智能解析用户手动粘贴的文本：
 * - 单个或多个 17 位 SteamID64 / 32 位 Epic ID
 * - Steam 主页链接（steamcommunity.com/profiles/7656...）
 * - `ID|昵称`、`昵称 ID` 或工具箱复制的多行玩家表格
 */
export function parseBulkInputText(text: string): RoomCheckInputPlayer[] {
  const players: RoomCheckInputPlayer[] = [];
  const seen = new Set<string>();

  const pushPlayer = (rawId: string, rawName?: string) => {
    if (players.length >= MAX_ROOM_CHECK_PLAYERS) {
      return;
    }
    const id = normalizeNetworkId(rawId);
    if (!isValidNetworkId(id) || seen.has(id)) {
      return;
    }
    seen.add(id);
    players.push({
      networkId: id,
      lobbyName: sanitizeLobbyName(rawName),
      platform: detectPlayerPlatform(id),
    });
  };

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    // 1. 显式支持 `id|昵称` 格式（单行或多个逗号分隔）
    if (line.includes('|')) {
      const chunks = line.split(',');
      let matchedPair = false;
      for (const chunk of chunks) {
        const sep = chunk.indexOf('|');
        if (sep > 0) {
          const left = normalizeNetworkId(chunk.slice(0, sep));
          const right = chunk.slice(sep + 1).trim();
          if (isValidNetworkId(left)) {
            pushPlayer(left, right);
            matchedPair = true;
          }
        }
      }
      if (matchedPair) {
        continue;
      }
    }

    // 2. 在单行内提取所有 17 位 SteamID64（含主页链接中的 ID）与 32 位 Epic ID
    const tokenRegex =
      /(?:https?:\/\/)?steamcommunity\.com\/profiles\/(\d{17})|\b(\d{17})\b|\b([0-9a-fA-F]{32})\b/g;
    const matches = [...line.matchAll(tokenRegex)];

    if (matches.length === 1) {
      const m = matches[0];
      const foundId = m[1] ?? m[2] ?? m[3] ?? '';
      // 若该行只有一个 ID，且移除 ID 与常见分隔符后仍有可读昵称，顺便保留为参考昵称
      const remainder = line
        .replace(m[0], ' ')
        .replace(/https?:\/\/\S+/gi, ' ')
        .replace(/[\t,:：;；|[\]()（）]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const inferredName =
        remainder.length >= 1 && remainder.length <= 28 ? remainder : undefined;
      pushPlayer(foundId, inferredName);
    } else if (matches.length > 1) {
      for (const m of matches) {
        const foundId = m[1] ?? m[2] ?? m[3] ?? '';
        pushPlayer(foundId);
      }
    }
  }

  return players;
}

/**
 * 将房间玩家列表与黑名单库进行高效比对，并按风险程度排序
 */
export function evaluateRoomCheck(
  players: readonly RoomCheckInputPlayer[],
  blacklist: readonly BlacklistEntry[]
): {
  results: RoomCheckResultItem[];
  summary: RoomCheckSummary;
} {
  const lookup = new Map<string, BlacklistEntry>();
  for (const entry of blacklist) {
    lookup.set(entry.networkId.toLowerCase(), entry);
  }

  const results: RoomCheckResultItem[] = players.map((player) => {
    const matchedEntry = lookup.get(player.networkId.toLowerCase()) ?? null;
    const highestSeverity = matchedEntry
      ? getHighestSeverity(matchedEntry.tags)
      : null;
    return {
      ...player,
      matchedEntry,
      highestSeverity,
    };
  });

  // 风险排序：高危 > 中危 > 低危 > 清白，同级别保持房间原顺序
  results.sort((a, b) => {
    const wa = a.highestSeverity ? SEVERITY_WEIGHT[a.highestSeverity] : 0;
    const wb = b.highestSeverity ? SEVERITY_WEIGHT[b.highestSeverity] : 0;
    return wb - wa;
  });

  const summary: RoomCheckSummary = {
    total: results.length,
    flagged: 0,
    highRisk: 0,
    mediumRisk: 0,
    lowRisk: 0,
    clean: 0,
  };

  for (const item of results) {
    if (!item.highestSeverity) {
      summary.clean += 1;
    } else {
      summary.flagged += 1;
      if (item.highestSeverity === 'high') {
        summary.highRisk += 1;
      } else if (item.highestSeverity === 'medium') {
        summary.mediumRisk += 1;
      } else {
        summary.lowRisk += 1;
      }
    }
  }

  return { results, summary };
}

/**
 * 格式化整房体检结果，方便房主一键复制发回游戏公屏或 QQ 群
 */
export function formatRoomReportForChat(
  results: readonly RoomCheckResultItem[],
  summary: RoomCheckSummary
): string {
  if (results.length === 0) {
    return '【New Team PVP 查房结果】暂无待核验玩家。';
  }

  const flaggedList = results.filter((item) => item.matchedEntry !== null);
  if (flaggedList.length === 0) {
    return `【New Team PVP 查房结果】已核验 ${summary.total} 名玩家，全员暂未命中黑名单记录，可安心开局。（maoka.top）`;
  }

  const lines: string[] = [
    `【New Team PVP 查房预警】核验 ${summary.total} 人，命中黑名单 ${summary.flagged} 人（清白 ${summary.clean} 人）：`,
  ];

  for (const item of flaggedList) {
    const entry = item.matchedEntry!;
    const tagText = entry.tags
      .map((tagId) => BLACKLIST_TAG_MAP[tagId]?.shortLabel ?? tagId)
      .join('/');
    const displayName =
      item.lobbyName || entry.aliases[0] || item.networkId.slice(-6);
    const levelPrefix =
      item.highestSeverity === 'high'
        ? '[高危]'
        : item.highestSeverity === 'medium'
          ? '[注意]'
          : '[观察]';
    lines.push(
      `- ${levelPrefix} ${displayName} (${item.networkId}) | 标签：${tagText} | 记录 ${entry.incidentsCount} 次 | ${entry.reason}`
    );
  }

  lines.push('详情核验：https://maoka.top/?tab=blacklist');
  return lines.join('\n');
}

/**
 * 构造可分享的查房直达链接
 */
export function buildShareRoomCheckUrl(
  players: readonly RoomCheckInputPlayer[]
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://maoka.top';
  const basePath =
    typeof window !== 'undefined' && window.location?.pathname
      ? window.location.pathname
      : '/';

  const pairTokens = players.map((p) => {
    const cleanName = p.lobbyName?.replace(/[|,]/g, ' ').trim();
    return cleanName ? `${p.networkId}|${cleanName}` : p.networkId;
  });

  const params = new URLSearchParams();
  params.set('tab', 'blacklist');
  params.set('p', pairTokens.join(','));
  const fullUrl = `${origin}${basePath}?${params.toString()}`;

  // 超长时降级仅保留 ID 列表
  if (fullUrl.length > 1800) {
    const fallbackParams = new URLSearchParams();
    fallbackParams.set('tab', 'blacklist');
    fallbackParams.set('check', players.map((p) => p.networkId).join(','));
    return `${origin}${basePath}?${fallbackParams.toString()}`;
  }

  return fullUrl;
}

/**
 * 校验并清洗单条黑名单记录
 */
export function validateBlacklistEntry(
  candidate: Partial<BlacklistEntry>
): { ok: boolean; data?: BlacklistEntry; error?: string } {
  const networkId = normalizeNetworkId(String(candidate.networkId ?? ''));
  if (!networkId) {
    return { ok: false, error: '请填写目标玩家的 17 位 SteamID64 或 32 位 Epic ID。' };
  }
  const platform = detectPlayerPlatform(networkId);
  if (platform === 'unknown') {
    return {
      ok: false,
      error:
        'ID 格式无效：请输入 17 位纯数字 SteamID64、Steam 个人主页链接，或 32 位十六进制 Epic ID。',
    };
  }

  const rawTags = Array.isArray(candidate.tags) ? candidate.tags : [];
  const tags = Array.from(
    new Set(rawTags.filter((t): t is BlacklistTagId => VALID_TAG_SET.has(String(t))))
  );
  if (tags.length === 0) {
    return { ok: false, error: '请至少选择一个违规标签（如开挂、无故跳车等）。' };
  }

  const reason = String(candidate.reason ?? '').trim();
  if (reason.length < 4) {
    return { ok: false, error: '请填写清晰的收录原因（至少 4 个字符）。' };
  }
  if (reason.length > 300) {
    return { ok: false, error: '收录原因请控制在 300 字以内。' };
  }

  const aliases = Array.from(
    new Set(
      (Array.isArray(candidate.aliases) ? candidate.aliases : [])
        .map((name) => String(name).trim())
        .filter(Boolean)
        .slice(0, 8)
    )
  );

  const rawCount = Number(candidate.incidentsCount ?? 1);
  const incidentsCount = Number.isFinite(rawCount)
    ? Math.max(1, Math.min(99, Math.round(rawCount)))
    : 1;

  const evidenceNote = String(candidate.evidenceNote ?? '').trim().slice(0, 200);
  const today = getTodayIsoDate();
  const createdAt =
    typeof candidate.createdAt === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(candidate.createdAt.trim())
      ? candidate.createdAt.trim()
      : today;
  const updatedAt =
    typeof candidate.updatedAt === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(candidate.updatedAt.trim())
      ? candidate.updatedAt.trim()
      : today;

  const id =
    typeof candidate.id === 'string' && candidate.id.trim()
      ? candidate.id.trim()
      : `bl-${networkId}`;

  return {
    ok: true,
    data: {
      id,
      networkId,
      platform,
      aliases,
      tags,
      incidentsCount,
      reason,
      ...(evidenceNote ? { evidenceNote } : {}),
      createdAt,
      updatedAt,
    },
  };
}

/**
 * 解析管理员导入的黑名单 JSON（支持数组或 { entries: [...] } 包装格式）
 */
export function parseImportedBlacklistJson(jsonText: string): {
  ok: boolean;
  data?: BlacklistEntry[];
  error?: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSON 格式解析失败，请检查括号与逗号是否完整。' };
  }

  const rawList = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { entries?: unknown }).entries)
      ? ((parsed as { entries: unknown[] }).entries)
      : null;

  if (!rawList) {
    return { ok: false, error: 'JSON 根节点应为黑名单数组，或包含 entries 数组字段。' };
  }

  const validEntries: BlacklistEntry[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') {
      return { ok: false, error: `第 ${i + 1} 条记录格式不正确。` };
    }
    const checked = validateBlacklistEntry(item as Partial<BlacklistEntry>);
    if (!checked.ok || !checked.data) {
      return {
        ok: false,
        error: `第 ${i + 1} 条记录校验失败：${checked.error ?? '字段不合法'}`,
      };
    }
    const key = checked.data.networkId.toLowerCase();
    if (!seenIds.has(key)) {
      seenIds.add(key);
      validEntries.push(checked.data);
    }
  }

  return { ok: true, data: validEntries };
}

/**
 * 导出标准 JSON 字符串（管理员备份/同步）
 */
export function formatBlacklistToJson(entries: readonly BlacklistEntry[]): string {
  return JSON.stringify(
    {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      count: entries.length,
      entries,
    },
    null,
    2
  );
}

/**
 * 导出可直接覆盖仓库 src/data/blacklist.ts 中 INITIAL_BLACKLIST 的 TypeScript 片段
 */
export function formatBlacklistToTypeScript(
  entries: readonly BlacklistEntry[]
): string {
  const serialized = JSON.stringify(entries, null, 2);
  return `// 复制下方整段代码，替换 src/data/blacklist.ts 中的 INITIAL_BLACKLIST 后提交 GitHub 即可全网生效\nexport const INITIAL_BLACKLIST: BlacklistEntry[] = ${serialized};\n`;
}

/**
 * 校验玩家提报黑名单表单
 */
export function validateBlacklistReportDraft(
  draft: BlacklistReportDraft
): { ok: boolean; normalizedId?: string; error?: string } {
  const normalizedId = normalizeNetworkId(draft.networkId);
  if (!normalizedId) {
    return { ok: false, error: '请填写被举报玩家的 SteamID64、Steam 主页链接或 Epic ID。' };
  }
  if (!isValidNetworkId(normalizedId)) {
    return {
      ok: false,
      error:
        '账号 ID 格式无效：请填写 17 位纯数字 SteamID64（或完整 Steam 主页链接）或 32 位 Epic ID。',
    };
  }
  if (draft.tags.length === 0) {
    return { ok: false, error: '请至少勾选一项违规标签。' };
  }
  const details = draft.details.trim();
  if (details.length < 8) {
    return {
      ok: false,
      error: '请简要描述具体违规经过（至少 8 个字符），以便管理员核实。',
    };
  }
  if (details.length > 1500) {
    return { ok: false, error: '违规经过说明请控制在 1500 字以内。' };
  }
  return { ok: true, normalizedId };
}

/**
 * 生成黑名单提报正文（提交给现有 Cloudflare Worker -> GitHub Issues 待审队列，同时附管理员快捷 JSON）
 */
export function buildBlacklistReportPayload(
  draft: BlacklistReportDraft,
  normalizedId: string
): {
  rawTitle: string;
  details: string;
  environment: string;
  chatText: string;
} {
  const platform = detectPlayerPlatform(normalizedId);
  const tagLabels = draft.tags
    .map((id) => BLACKLIST_TAG_MAP[id]?.label ?? id)
    .join(' / ');
  const shortTags = draft.tags
    .map((id) => BLACKLIST_TAG_MAP[id]?.shortLabel ?? id)
    .join('+');
  const nickname = draft.nickname.trim() || '未提供昵称';
  const incidentDate = draft.incidentDate.trim() || getTodayIsoDate();
  const evidence = draft.evidenceNote.trim();
  const profileUrl = getSteamProfileUrl(normalizedId, platform);

  const rawTitle = `[黑名单提报][${shortTags}] ${nickname} (${normalizedId})`.slice(
    0,
    80
  );

  const quickJsonEntry: BlacklistEntry = {
    id: `bl-${normalizedId}`,
    networkId: normalizedId,
    platform,
    aliases: draft.nickname.trim() ? [draft.nickname.trim()] : [],
    tags: draft.tags,
    incidentsCount: 1,
    reason: draft.details.trim().slice(0, 140),
    ...(evidence ? { evidenceNote: evidence } : {}),
    createdAt: incidentDate,
    updatedAt: getTodayIsoDate(),
  };

  const detailLines = [
    `目标账号 ID：${normalizedId}（平台：${platform.toUpperCase()}）`,
    `对局昵称：${nickname}`,
    `违规标签：${tagLabels}`,
    `事发日期：${incidentDate}`,
    ...(profileUrl ? [`Steam 主页：${profileUrl}`] : []),
    '',
    '违规经过说明：',
    draft.details.trim(),
    '',
    '管理员核实后可快捷导入的 JSON 片段：',
    '```json',
    JSON.stringify([quickJsonEntry], null, 2),
    '```',
  ];

  const chatLines = [
    `【黑名单提报｜${shortTags}】${nickname}`,
    `ID：${normalizedId}${profileUrl ? ` (${profileUrl})` : ''}`,
    `时间：${incidentDate} ｜ 提报人：${draft.reporter.trim() || '匿名玩家'}`,
    ...(evidence ? [`证据说明：${evidence}`] : []),
    `经过：${draft.details.trim()}`,
  ];

  return {
    rawTitle,
    details: detailLines.join('\n').slice(0, 1980),
    environment: evidence.slice(0, 175),
    chatText: chatLines.join('\n'),
  };
}
