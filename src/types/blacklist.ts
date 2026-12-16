/**
 * 联机黑名单与整房查房分析 · 核心类型定义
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

/** 待核验的房间玩家输入结构 */
export interface RoomCheckInputPlayer {
  /** 规范化网络 ID */
  networkId: string;
  /** 来自 Mod 或粘贴文本的当前房间昵称 */
  lobbyName?: string;
  /** 自动识别的平台 */
  platform: PlayerPlatform;
}

/** 单名玩家的核验匹配结果 */
export interface RoomCheckResultItem extends RoomCheckInputPlayer {
  /** 命中的黑名单记录，未命中则为 null */
  matchedEntry: BlacklistEntry | null;
  /** 计算后的最高风险等级（未命中为 null） */
  highestSeverity: BlacklistSeverity | null;
}

/** 整房查房汇总统计 */
export interface RoomCheckSummary {
  total: number;
  flagged: number;
  highRisk: number;
  mediumRisk: number;
  lowRisk: number;
  clean: number;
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
