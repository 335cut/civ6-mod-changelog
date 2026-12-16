import type {
  BlacklistEntry,
  BlacklistTagId,
  BlacklistTagMeta,
  RoomCheckInputPlayer,
  SteamLiveProfile,
} from '../types/blacklist';

/**
 * 黑名单违规标签体系（按严重程度分级）
 * NOTE: 所有标签均面向联机房主与玩家快速决策，避免主观情绪化描述。
 */
export const BLACKLIST_TAGS: readonly BlacklistTagMeta[] = [
  {
    id: 'cheating',
    label: '开挂 / 修改器',
    shortLabel: '开挂',
    severity: 'high',
    description: '经核实使用外挂、内存修改器、全图视野或非法作弊工具。',
  },
  {
    id: 'exploit',
    label: '恶意卡 Bug',
    shortLabel: '卡Bug',
    severity: 'high',
    description: '故意利用已知恶性漏洞破坏联机公平性或导致房间崩坏。',
  },
  {
    id: 'leaver',
    label: '无故跳车',
    shortLabel: '跳车',
    severity: 'medium',
    description: '开局劣势或无正当理由强退逃跑，严重影响同队与整局体验。',
  },
  {
    id: 'griefing',
    label: '恶意挂机 / 送城',
    shortLabel: '挂机/送城',
    severity: 'medium',
    description: '故意烧绳挂机、恶意送城或破坏队友正常对局秩序。',
  },
  {
    id: 'toxic',
    label: '恶意辱骂',
    shortLabel: '辱骂',
    severity: 'medium',
    description: '公屏持续人身攻击、恶意挑衅或严重骚扰其他玩家。',
  },
  {
    id: 'disconnect',
    label: '频繁掉线',
    shortLabel: '掉线',
    severity: 'low',
    description: '网络环境或设备反复掉线导致频繁重载，建议开局前确认线路。',
  },
];

export const BLACKLIST_TAG_MAP: Record<BlacklistTagId, BlacklistTagMeta> =
  BLACKLIST_TAGS.reduce(
    (acc, tag) => {
      acc[tag.id] = tag;
      return acc;
    },
    {} as Record<BlacklistTagId, BlacklistTagMeta>
  );

/**
 * 官方已审核生效的黑名单基线（方案 A：静态仓库数据，全球 CDN 秒开）
 * NOTE: 管理员在网页「黑名单查房」面板中维护后，点击「导出 / 同步源码」一键覆盖本文件并提交 GitHub 即可全网生效。
 */
export const INITIAL_BLACKLIST: BlacklistEntry[] = [];

/**
 * 演示预览用模拟数据（仅当用户手动点击「体验示例查房效果」时在内存中短暂展示，绝不混入正式名单）
 * NOTE: 完整模拟一次 LAN 局域网 5 人房：包含黑名单+套皮大佬、同房撞号、无正版 ID 匿名者与身份吻合群友。
 */
export const DEMO_PREVIEW_BLACKLIST: BlacklistEntry[] = [
  {
    id: 'demo-entry-1',
    networkId: '76561198000000001',
    platform: 'steam',
    aliases: ['示例惯犯A', 'DemoCheater'],
    tags: ['cheating', 'leaver'],
    incidentsCount: 2,
    reason: '【演示数据】对局异常数据与强退示例，用于预览黑名单命中与套皮侦察叠加预警。',
    evidenceNote: '演示占位记录，非真实玩家',
    createdAt: '2026-12-15',
    updatedAt: '2026-12-16',
  },
  {
    id: 'demo-entry-2',
    networkId: '76561198000000002',
    platform: 'steam',
    aliases: ['示例跳车账号B'],
    tags: ['leaver'],
    incidentsCount: 3,
    reason: '【演示数据】前 30 回合连续无故跳车示例，且模拟同房撞号实锤场景。',
    evidenceNote: '演示占位记录，非真实玩家',
    createdAt: '2026-12-12',
    updatedAt: '2026-12-16',
  },
];

export const DEMO_PREVIEW_ROOM_PLAYERS: RoomCheckInputPlayer[] = [
  {
    entryKey: 'demo-slot-1',
    networkId: '76561198000000001',
    slotNumber: 1,
    lobbyName: '套皮装萌新_甲',
    platform: 'steam',
    idStatus: 'valid',
  },
  {
    entryKey: 'demo-slot-2',
    networkId: '76561198000000002',
    slotNumber: 2,
    lobbyName: '撞号房客_一号',
    platform: 'steam',
    idStatus: 'valid',
  },
  {
    entryKey: 'demo-slot-3',
    networkId: '76561198000000002',
    slotNumber: 3,
    lobbyName: '撞号房客_二号',
    platform: 'steam',
    idStatus: 'valid',
  },
  {
    entryKey: 'demo-slot-4',
    networkId: '',
    slotNumber: 4,
    lobbyName: '局域网无ID路人',
    platform: 'unknown',
    idStatus: 'missing',
  },
  {
    entryKey: 'demo-slot-5',
    networkId: '76561198000000003',
    slotNumber: 5,
    lobbyName: '正常群友_老王',
    platform: 'steam',
    idStatus: 'valid',
  },
];

export const DEMO_PREVIEW_STEAM_PROFILES: Record<string, SteamLiveProfile> = {
  '76561198000000001': {
    steamId64: '76561198000000001',
    exists: true,
    personaName: 'RealVeteran_CS2',
    onlineState: 'in-game',
    stateMessage: '正在游玩：Counter-Strike 2',
    inGameName: 'Counter-Strike 2',
    inGameAppId: '730',
    privacyState: 'public',
    avatarUrl: null,
    memberSince: '2018-06-12',
    vacBanned: false,
    gameBansCount: 0,
    tradeBanState: null,
    isLimitedAccount: false,
    fetchError: null,
  },
  '76561198000000002': {
    steamId64: '76561198000000002',
    exists: true,
    personaName: '撞号房客_一号',
    onlineState: 'offline',
    stateMessage: '离线或隐身',
    inGameName: null,
    inGameAppId: null,
    privacyState: 'friendsonly',
    avatarUrl: null,
    memberSince: '2026-12-08',
    vacBanned: false,
    gameBansCount: 0,
    tradeBanState: null,
    isLimitedAccount: true,
    fetchError: null,
  },
  '76561198000000003': {
    steamId64: '76561198000000003',
    exists: true,
    personaName: '正常群友_老王',
    onlineState: 'in-game',
    stateMessage: "正在游玩：Sid Meier's Civilization VI",
    inGameName: "Sid Meier's Civilization VI",
    inGameAppId: '289070',
    privacyState: 'public',
    avatarUrl: null,
    memberSince: '2019-03-20',
    vacBanned: false,
    gameBansCount: 0,
    tradeBanState: null,
    isLimitedAccount: false,
    fetchError: null,
  },
};
