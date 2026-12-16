import type {
  RoomCheckInputPlayer,
  RoomNetworkMode,
  SpoofFinding,
  SpoofRiskLevel,
  SteamLiveProfile,
} from '../types/blacklist';

/**
 * 常见 Steam 模拟器 / 破解版默认固定账号字典（Goldberg / CODEX / SmartSteamEmu / RUNE 等）
 * NOTE: 仅在检测出这些著名默认占位 ID 时发出高危模拟器提醒。
 */
const KNOWN_EMU_DEFAULT_STEAM_IDS = new Set<string>([
  '76561197960265728', // SteamID64 基准 0 号位
  '76561197960265729',
  '76561197960271872', // SmartSteamEmu 常见默认值
  '76561197960287930', // 极常被教程拿来抄写的公开测试号
  '76561198000000000',
  '76561198001234567',
  '76561198123456789',
  '76561198888888888',
  '76561198999999999',
]);

const CIV6_STEAM_APP_ID = '289070';
const NEW_ACCOUNT_DAYS_THRESHOLD = 45;

/**
 * 规范化游戏昵称用于宽松比对（去零宽字符、压缩空白、转小写）
 */
function normalizeNameForCompare(name: string): string {
  return name
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * 判断房间采集昵称与 Steam 官方实时昵称是否一致
 * NOTE: Mod 端会对超长 UTF-8 昵称安全截断至 24 字节，因此若一方是另一方的前缀也视为吻合，避免误报。
 */
export function isNicknameConsistent(
  lobbyName: string | undefined,
  steamPersonaName: string | undefined
): boolean | null {
  if (!lobbyName || !steamPersonaName) {
    return null;
  }
  const a = normalizeNameForCompare(lobbyName);
  const b = normalizeNameForCompare(steamPersonaName);
  if (!a || !b) {
    return null;
  }
  if (a === b) {
    return true;
  }
  if (a.length >= 3 && b.startsWith(a)) {
    return true;
  }
  if (b.length >= 3 && a.startsWith(b)) {
    return true;
  }
  return false;
}

/**
 * 判断 Steam 当前正在运行的游戏是否为《文明 VI》
 */
export function isPlayingCiv6(profile: SteamLiveProfile): boolean {
  if (profile.inGameAppId === CIV6_STEAM_APP_ID) {
    return true;
  }
  const game = (profile.inGameName || profile.stateMessage || '').toLowerCase();
  if (!game) {
    return false;
  }
  return (
    game.includes('civilization vi') ||
    game.includes('civilization 6') ||
    game.includes('文明')
  );
}

/**
 * 判断 17 位 SteamID64 是否命中已知模拟器默认值或异常规律假号
 */
export function isSuspectedEmulatorId(
  networkId: string,
  ignoreDemoPlaceholders = false
): boolean {
  if (!/^\d{17}$/.test(networkId)) {
    return false;
  }
  if (KNOWN_EMU_DEFAULT_STEAM_IDS.has(networkId)) {
    return true;
  }
  if (
    ignoreDemoPlaceholders &&
    /^7656119800000000[1-9]$/.test(networkId)
  ) {
    return false;
  }
  // 常见 SteamID64 合法起点为 76561197960265728（7656119796... 以上）
  if (networkId < '76561197960265728') {
    return true;
  }
  // 末尾 8 位完全相同（如 00000000 / 11111111）
  if (/(\d)\1{7}$/.test(networkId)) {
    return true;
  }
  return false;
}

/**
 * 解析 Steam 注册日期并返回建号天数（支持 YYYY-MM-DD 与 Steam 英文日期如 "December 12, 2025"）
 */
function parseAccountAgeDays(memberSince: string | null): number | null {
  if (!memberSince) {
    return null;
  }
  const parsed = Date.parse(memberSince);
  if (Number.isNaN(parsed)) {
    return null;
  }
  const diffDays = Math.floor((Date.now() - parsed) / 86_400_000);
  return diffDays >= 0 ? diffDays : null;
}

/**
 * 对单个房间槽位执行「五重防套皮侦察」规则引擎
 */
export function evaluateSpoofRiskForPlayer(params: {
  player: RoomCheckInputPlayer;
  duplicateSlots: number[];
  liveProfile: SteamLiveProfile | null;
  networkMode: RoomNetworkMode;
  isDemoMode?: boolean;
}): {
  spoofRisk: SpoofRiskLevel;
  spoofFindings: SpoofFinding[];
} {
  const { player, duplicateSlots, liveProfile, networkMode, isDemoMode } = params;
  const findings: SpoofFinding[] = [];
  let hasConfirmed = false;
  let hasHigh = false;
  let hasWarn = false;

  // 第一重-1：同房撞号实锤
  if (duplicateSlots.length > 1) {
    hasConfirmed = true;
    const otherSlots = duplicateSlots
      .filter((s) => s !== player.slotNumber)
      .map((s) => `#${s}`)
      .join('、');
    findings.push({
      code: 'duplicate-id',
      level: 'critical',
      label: '实锤同房撞号',
      detail: otherSlots
        ? `与房间槽位 ${otherSlots} 报出了完全相同的网络 ID，必然存在局域网套皮或共享模拟器配置。`
        : '同房间内多个真人槽位共用了同一个网络 ID，必然存在套皮。',
    });
  }

  // 第一重-2：空 ID / 畸形 ID 槽位
  if (player.idStatus === 'missing') {
    hasHigh = true;
    findings.push({
      code: 'missing-id',
      level: 'warning',
      label: '无正版网络 ID',
      detail:
        '该真人槽位未提供有效的 SteamID64 或 Epic ID，极可能为学习版、纯离线局域网或屏蔽了平台接口。',
    });
    return { spoofRisk: 'high', spoofFindings: findings };
  }

  if (player.idStatus === 'invalid') {
    hasConfirmed = true;
    findings.push({
      code: 'invalid-id',
      level: 'critical',
      label: '畸形 / 伪造 ID 格式',
      detail: `采集到的网络标识「${player.rawId ?? '未知'}」不符合 Steam 17 位数字或 Epic 32 位格式。`,
    });
    return { spoofRisk: 'confirmed', spoofFindings: findings };
  }

  // 第一重-3：常见 Steam 模拟器默认/规律假号
  if (
    player.platform === 'steam' &&
    isSuspectedEmulatorId(player.networkId, Boolean(isDemoMode))
  ) {
    hasConfirmed = true;
    findings.push({
      code: 'emulator-id',
      level: 'critical',
      label: '疑似模拟器默认 ID',
      detail:
        '该 SteamID64 命中常见 Steam 模拟器默认占位号或非法号段，高度疑似非正版/套皮配置。',
    });
  }

  // Epic 账号说明（无法查 Steam 档案，仅依赖房间结构与黑名单）
  if (player.platform === 'epic') {
    if (networkMode === 'lan') {
      findings.push({
        code: 'epic-lan',
        level: 'info',
        label: 'Epic 账号（LAN）',
        detail: 'Epic 平台不支持 Steam 公开状态反查，请结合黑名单与群内语音确认身份。',
      });
    }
    return {
      spoofRisk: hasConfirmed ? 'confirmed' : hasHigh ? 'high' : 'unchecked',
      spoofFindings: findings,
    };
  }

  // 以下为第二重 & 第三重：Steam 官方实时照妖镜反查
  if (!liveProfile || liveProfile.fetchError) {
    if (liveProfile?.fetchError) {
      findings.push({
        code: 'inspect-unavailable',
        level: 'info',
        label: 'Steam 实时状态暂不可用',
        detail: liveProfile.fetchError,
      });
    }
    return {
      spoofRisk: hasConfirmed
        ? 'confirmed'
        : hasHigh
          ? 'high'
          : hasWarn
            ? 'warn'
            : 'unchecked',
      spoofFindings: findings,
    };
  }

  // 第二重-1：Steam 明确查无此号
  if (liveProfile.exists === false) {
    hasConfirmed = true;
    findings.push({
      code: 'steam-not-found',
      level: 'critical',
      label: 'Steam 查无此号',
      detail:
        '向 Steam 官方服务器实时查询未找到该 17 位账号，实锤为模拟器随意填写的虚假 SteamID64。',
    });
    return { spoofRisk: 'confirmed', spoofFindings: findings };
  }

  // 第二重-2：真主此刻正在玩别的 Steam 游戏（最铁的套皮实锤！）
  const playingCiv6 = isPlayingCiv6(liveProfile);
  if (liveProfile.onlineState === 'in-game' && !playingCiv6) {
    hasConfirmed = true;
    const otherGame = liveProfile.inGameName || '其他 Steam 游戏';
    findings.push({
      code: 'playing-other-game',
      level: 'critical',
      label: `真主正玩《${otherGame}》`,
      detail: `该 Steam 账号真主此刻正在游玩《${otherGame}》而非《文明 VI》，几乎可实锤房内此人套用了他人 SteamID！`,
    });
  }

  // 第二重-3：房间昵称 vs Steam 官方实时昵称不一致
  const nameMatch = isNicknameConsistent(
    player.lobbyName,
    liveProfile.personaName
  );
  if (nameMatch === false) {
    hasHigh = true;
    findings.push({
      code: 'nickname-mismatch',
      level: 'warning',
      label: '房间名与 Steam 实时名不符',
      detail: `房间内显示「${player.lobbyName}」，Steam 官方实时昵称为「${liveProfile.personaName}」${
        networkMode === 'lan'
          ? '（可能是对方在游戏设置「本地网络玩家名称」中改了名，也可能是 LAN 套皮；建议点击右侧「发起 OpenID 自证」1 秒核实）'
          : '（可能是刚改名或自定义本地名，建议通过右侧「发起 OpenID 自证」确认）'
      }。`,
    });
  }

  // 第三重-1：受限小号
  if (liveProfile.isLimitedAccount) {
    hasWarn = true;
    findings.push({
      code: 'limited-account',
      level: 'warning',
      label: '受限小号',
      detail: '该 Steam 账号属于未消费满 $5 的受限账号，常见于批量小号/黑号。',
    });
  }

  // 第三重-2：新注册小号
  const ageDays = parseAccountAgeDays(liveProfile.memberSince);
  if (ageDays !== null && ageDays <= NEW_ACCOUNT_DAYS_THRESHOLD) {
    hasWarn = true;
    findings.push({
      code: 'new-account',
      level: 'warning',
      label: `新注册小号（${ageDays} 天）`,
      detail: `Steam 账号注册于 ${liveProfile.memberSince}（不足 ${NEW_ACCOUNT_DAYS_THRESHOLD} 天），建议留意小号风险。`,
    });
  }

  // 第三重-3：Steam VAC / 游戏 / 交易封禁前科
  if (
    liveProfile.vacBanned ||
    liveProfile.gameBansCount > 0 ||
    liveProfile.tradeBanState
  ) {
    hasWarn = true;
    const banParts: string[] = [];
    if (liveProfile.vacBanned) {
      banParts.push('VAC 封禁');
    }
    if (liveProfile.gameBansCount > 0) {
      banParts.push(`${liveProfile.gameBansCount} 次游戏封禁`);
    }
    if (liveProfile.tradeBanState) {
      banParts.push(`交易封禁（${liveProfile.tradeBanState}）`);
    }
    findings.push({
      code: 'steam-bans',
      level: 'warning',
      label: '有 Steam 封禁前科',
      detail: `Steam 官方记录该账号存在：${banParts.join('、')}。`,
    });
  }

  // 第二重-4：真主离线 / 隐身温和提醒（不直接定罪，因为正版玩家也会开隐身）
  if (liveProfile.onlineState === 'offline') {
    findings.push({
      code: 'steam-offline',
      level: 'info',
      label: 'Steam 离线或隐身',
      detail:
        '该账号 Steam 状态显示离线（可能是本人开隐身，也可能是 LAN 套皮了不在线的他人 ID；点击右侧「发起 OpenID 自证」无需取消隐身即可 1 秒验明真身）。',
    });
  }

  // 正向验证通过
  if (!hasConfirmed && !hasHigh && !hasWarn) {
    if (liveProfile.onlineState === 'in-game' && playingCiv6) {
      findings.push({
        code: 'verified-civ6',
        level: 'ok',
        label: 'Steam 实时在玩《文明 VI》',
        detail:
          nameMatch === true
            ? '真主在线运行《文明 VI》且 Steam 实时昵称与房间吻合，身份可信度高。'
            : '真主当前在线运行《文明 VI》。',
      });
      return { spoofRisk: 'verified', spoofFindings: findings };
    }

    if (liveProfile.onlineState === 'online' && nameMatch === true) {
      findings.push({
        code: 'verified-online',
        level: 'ok',
        label: 'Steam 昵称吻合且在线',
        detail: 'Steam 存在该账号、当前在线且实时昵称与房间显示一致。',
      });
      return { spoofRisk: 'verified', spoofFindings: findings };
    }

    if (nameMatch === true && liveProfile.onlineState === 'offline') {
      return { spoofRisk: 'warn', spoofFindings: findings };
    }
  }

  const spoofRisk: SpoofRiskLevel = hasConfirmed
    ? 'confirmed'
    : hasHigh
      ? 'high'
      : hasWarn
        ? 'warn'
        : 'unchecked';

  return { spoofRisk, spoofFindings: findings };
}
