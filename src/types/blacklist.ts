/**
 * 联机黑名单与 LAN 防套皮侦察 · 核心类型定义
 */

/** 黑名单违规标签标识 */
export type BlacklistTagId =
  | 'cheating'
  | 'exploit'
  | 'leaver'
  | 'griefing'
  | 'toxic'
  | 'disconnect';

/** 风险严重等级 */
export type BlacklistSeverity = 'high' | 'medium' | 'low';

/** 玩家平台类型 */
export type PlayerPlatform = 'steam' | 'epic' | 'unknown';

/** 查房来源联机模式 */
export type RoomNetworkMode = 'lan' | 'inet' | 'local' | 'unknown';

/** 槽位采集到的网络 ID 完整性状态 */
export type PlayerIdStatus = 'valid' | 'missing' | 'invalid';

/** 套皮侦察单条依据级别 */
export type SpoofFindingLevel = 'critical' | 'warning' | 'info' | 'ok';

/** 套皮综合风险评级 */
export type SpoofRiskLevel =
  | 'confirmed'
  | 'high'
  | 'warn'
  | 'verified'
  | 'unchecked';

/** 实时 Steam 侦察引擎模式 */
export type SteamInspectEngineMode = 'web-api' | 'public-xml' | 'demo';

/** 单个违规标签元数据 */
export interface BlacklistTagMeta {
  id: BlacklistTagId;
  label: string;
  shortLabel: string;
  severity: BlacklistSeverity;
  description: string;
}

/** 单条已审核收录的黑名单记录 */
export interface BlacklistEntry {
  /** 内部唯一键 */
  id: string;
  /** 规范化网络 ID（17 位 SteamID64 或 32 位 Epic ID） */
  networkId: string;
  /** 账号平台 */
  platform: PlayerPlatform;
  /** 曾用游戏昵称列表 */
  aliases: string[];
  /** 违规标签列表（至少 1 项） */
  tags: BlacklistTagId[];
  /** 核实记录次数 */
  incidentsCount: number;
  /** 主要违规情况说明 */
  reason: string;
  /** 可选证据或处理备注（如录像/群记录/观察期限） */
  evidenceNote?: string;
  /** 首次收录日期（YYYY-MM-DD） */
  createdAt: string;
  /** 最近更新日期（YYYY-MM-DD） */
  updatedAt: string;
}

/** 待核验的房间玩家输入结构（按槽位保留，支持同房撞号与缺失 ID 侦察） */
export interface RoomCheckInputPlayer {
  /** 列表渲染唯一键（兼容同房撞号重复 ID） */
  entryKey: string;
  /** 规范化网络 ID（缺失或非法时为空串） */
  networkId: string;
  /** 房间槽位序号（1-based，若有） */
  slotNumber?: number;
  /** 来自 Mod 或粘贴文本的当前房间昵称 */
  lobbyName?: string;
  /** 自动识别的平台 */
  platform: PlayerPlatform;
  /** ID 合法状态（valid / missing / invalid） */
  idStatus: PlayerIdStatus;
  /** 当 idStatus === 'invalid' 时保留原始异常串供展示 */
  rawId?: string;
}

/** Cloudflare Worker 实时拉取的 Steam 官方公开档案 */
export interface SteamLiveProfile {
  steamId64: string;
  /** true=存在，false=Steam 明确查无此号，null=网络波动/限流暂未知 */
  exists: boolean | null;
  personaName: string;
  onlineState: 'in-game' | 'online' | 'offline' | 'unknown';
  stateMessage: string;
  inGameName: string | null;
  inGameAppId: string | null;
  privacyState: 'public' | 'friendsonly' | 'private' | 'unknown';
  avatarUrl: string | null;
  memberSince: string | null;
  vacBanned: boolean;
  gameBansCount: number;
  tradeBanState: string | null;
  isLimitedAccount: boolean;
  fetchError: string | null;
}

/** 单条防套皮侦察依据 */
export interface SpoofFinding {
  code: string;
  level: SpoofFindingLevel;
  label: string;
  detail: string;
}

/** 单名玩家的完整核验 + 防套皮侦察结果 */
export interface RoomCheckResultItem extends RoomCheckInputPlayer {
  /** 命中的黑名单记录，未命中则为 null */
  matchedEntry: BlacklistEntry | null;
  /** 黑名单最高风险等级（未命中为 null） */
  highestSeverity: BlacklistSeverity | null;
  /** 若同房撞号，记录共用该 ID 的全部槽位号 */
  duplicateSlots: number[];
  /** 实时侦察拉取到的 Steam 官方真身数据 */
  steamProfile: SteamLiveProfile | null;
  /** 侦察引擎输出的防套皮综合风险等级 */
  spoofRisk: SpoofRiskLevel;
  /** 侦察依据列表 */
  spoofFindings: SpoofFinding[];
}

/** 整房查房 + 侦察汇总统计 */
export interface RoomCheckSummary {
  total: number;
  flagged: number;
  highRisk: number;
  mediumRisk: number;
  lowRisk: number;
  clean: number;
  /** 存在实锤或高度疑似套皮/异常 ID 的槽位数 */
  spoofAlertCount: number;
  /** 同房撞号涉及的槽位数 */
  duplicateSlotCount: number;
  /** 无正版网络 ID / 非法 ID 槽位数 */
  missingIdCount: number;
  /** 通过实时 Steam 核验且身份吻合的槽位数 */
  verifiedCount: number;
}

/** 玩家免登录提报黑名单草稿 */
export interface BlacklistReportDraft {
  networkId: string;
  nickname: string;
  tags: BlacklistTagId[];
  incidentDate: string;
  details: string;
  evidenceNote: string;
  reporter: string;
}
