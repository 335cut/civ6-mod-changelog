import type {
  CategoryMeta,
  ChangeType,
  ChangeTypeMeta,
  CoreBoardCategory,
  HiddenRuleItem,
  ModMetadata,
  ModuleCategory,
} from '../types/changelog';

/**
 * Team PVP Balanced 整合包静态元信息
 * NOTE: 内容直接对应本地 TeamPVP_Balanced_AllInOne.modinfo，作为站点头部与侧栏展示基线。
 */
export const MOD_METADATA: ModMetadata = {
  name: 'New Team PVP Balanced CN（4合一整合包）',
  shortName: 'New Team PVP Balanced CN',
  guid: 'c9e4b71a-3d82-4f5c-a610-7b2e94d8f305',
  workshopId: '3856508514',
  workshopUrl: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3856508514',
  authors: 'New Team PVP Balanced CN 维护组（基于红魔族首席魔法师原作整合续更）',
  specialThanks:
    '红魔族首席魔法师 · BBG · BBS · 号码菌 · zpMod · 全体测试与反馈玩家',
  description:
    '复用并严格保序整合 Team PVP Balanced 基础 4.86、结社 3.93、行业 1.01 与地图 4.61 的续更整合版，自动启用秘密结社与垄断模式，全结社四途径 100% 必触发。',
  installNotice:
    '启用本模组时请务必关闭原来的 4 个 Team PVP Balanced 独立分包，切勿同时开启以免数据库重复加载。',
  subMods: [
    {
      id: 'base',
      name: 'Team PVP Balanced mod 基础',
      shortName: '基础模块',
      version: '4.86',
      workshopId: '3475004450',
      summary: '文明、奇观、兵种、万神殿、核心对战机制与联机防漏洞脚本。',
    },
    {
      id: 'secret-societies',
      name: 'Team PVP Balanced mod 结社',
      shortName: '结社模块',
      version: '3.93',
      workshopId: '3475173328',
      summary: '秘密结社数值重平衡、镀金船厂/宝库、吸血鬼城堡机制及默认开启模式。',
    },
    {
      id: 'monopolies',
      name: 'Team PVP Balanced mod 行业',
      shortName: '行业模块',
      version: '1.01',
      workshopId: '2673025199',
      summary: '行业、公司与大亨产品百分比收益平衡，整合包内置自动勾选垄断模式。',
    },
    {
      id: 'map',
      name: 'Team PVP Balanced mod 地图',
      shortName: '地图模块',
      version: '4.61',
      workshopId: '3344571433',
      summary: 'TeamPVP 推荐地图、南北/东西出生分布、战略与地貌保底及海洋均衡。',
    },
  ],
};

/**
 * 将历史遗留的 all-in-one 模块统一归并到「文明与基础」板块，消除玩家理解成本
 */
export function normalizeBoardCategory(
  module: ModuleCategory
): CoreBoardCategory {
  return module === 'all-in-one' ? 'base' : module;
}

/** 面向玩家的四大核心板块配置（驱动顶部板块筛选与卡片内部分组） */
export const BOARD_CATEGORIES: readonly {
  id: CoreBoardCategory;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'base',
    label: '文明与基础',
    shortLabel: '文明与基础',
    description: '文明、领袖、特色建筑、兵种与通用基础改动',
  },
  {
    id: 'secret-societies',
    label: '秘密结社',
    shortLabel: '秘密结社',
    description: '秘密结社触发机制、晋升与特色建筑改动',
  },
  {
    id: 'monopolies',
    label: '行业垄断',
    shortLabel: '行业垄断',
    description: '垄断与公司模式、行业、公司与大亨产品收益',
  },
  {
    id: 'map',
    label: '竞技地图',
    shortLabel: '竞技地图',
    description: '推荐地图、竖向大陆、出生分布与资源保底',
  },
];

/** 四大板块快速索引表 */
export const BOARD_META_MAP: Record<
  CoreBoardCategory,
  { id: CoreBoardCategory; label: string; shortLabel: string; description: string }
> = BOARD_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<
    CoreBoardCategory,
    { id: CoreBoardCategory; label: string; shortLabel: string; description: string }
  >
);

/** 全部模块分类元数据（保留兼容编辑器与导入校验） */
export const MODULE_CATEGORIES: readonly CategoryMeta[] = [
  {
    id: 'all-in-one',
    label: '整合包',
    shortLabel: '整合包',
    description: '四合一架构整合、加载顺序、通用配置与跨模块修复',
  },
  {
    id: 'base',
    label: '基础 4.86',
    shortLabel: '基础',
    description: '文明、奇观、兵种、资源、万神殿与核心基础规则',
  },
  {
    id: 'secret-societies',
    label: '结社 3.93',
    shortLabel: '结社',
    description: '秘密结社晋升、吸血鬼城堡、镀金建筑与科技树界面',
  },
  {
    id: 'monopolies',
    label: '行业 1.01',
    shortLabel: '行业',
    description: '垄断与公司模式、行业/公司及奢侈产品百分比产出',
  },
  {
    id: 'map',
    label: '地图 4.61',
    shortLabel: '地图',
    description: 'TeamPVP 推荐地图生成、出生点关联与资源地形保底',
  },
];

/** 模块 ID 到元数据的快速索引表 */
export const MODULE_META_MAP: Record<ModuleCategory, CategoryMeta> =
  MODULE_CATEGORIES.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<ModuleCategory, CategoryMeta>
  );

/** 全部变更类型元数据（展示与分组排序遵循此顺序） */
export const CHANGE_TYPES: readonly ChangeTypeMeta[] = [
  { id: 'added', label: '新增', shortLabel: '新增' },
  { id: 'balanced', label: '平衡', shortLabel: '平衡' },
  { id: 'changed', label: '调整', shortLabel: '调整' },
  { id: 'fixed', label: '修复', shortLabel: '修复' },
  { id: 'removed', label: '移除', shortLabel: '移除' },
];

/** 变更类型 ID 到元数据的快速索引表 */
export const CHANGE_TYPE_MAP: Record<ChangeType, ChangeTypeMeta> =
  CHANGE_TYPES.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<ChangeType, ChangeTypeMeta>
  );

/**
 * 百科外隐藏机制与建房须知
 * NOTE: 收录自基础 4.86 与地图 4.61 的模组说明，便于玩家在对局准备阶段快速查阅。
 */
export const HIDDEN_RULES: readonly HiddenRuleItem[] = [
  { id: 'base-01', category: 'base-mechanics', indexLabel: '01', content: '时代科技/文化惩罚由 20% 调整为 25%。' },
  { id: 'base-02', category: 'base-mechanics', indexLabel: '02', content: '陆地单位在解锁「港口」科技后即可下海。' },
  { id: 'base-03', category: 'base-mechanics', indexLabel: '03', content: '「零件规格化」前置科技之一由「钢铁」调整为「膛线」。' },
  { id: 'base-04', category: 'base-mechanics', indexLabel: '04', content: '「港口」的前置科技不再要求「占星术」。' },
  { id: 'base-05', category: 'base-mechanics', indexLabel: '05', content: '所有城市初始宜居度为 0，而不是原版的 -1。' },
  { id: 'base-06', category: 'base-mechanics', indexLabel: '06', content: '自然灾害不再杀死平民单位，也不再彻底摧毁改良设施。' },
  { id: 'base-07', category: 'base-mechanics', indexLabel: '07', content: '区域建筑中的专家（公民槽）产出整体提升。' },
  { id: 'base-08', category: 'base-mechanics', indexLabel: '08', content: '无水城市基础住房相较原版额外 +1。' },
  { id: 'base-09', category: 'base-mechanics', indexLabel: '09', content: '解锁「钢铁」科技后不再全图自动赠送城市防御城墙。' },
  { id: 'base-10', category: 'base-mechanics', indexLabel: '10', content: '海洋石油资源支持提前进行开发。' },
  { id: 'base-11', category: 'base-mechanics', indexLabel: '11', content: '间谍的递增生产力成本更低，且逃跑时自动 +2 等级。' },
  { id: 'base-12', category: 'base-mechanics', indexLabel: '12', content: '奇观火山活跃度降低约 20%~30%（但仍不低于普通火山）。' },
  { id: 'base-13', category: 'base-mechanics', indexLabel: '13', content: '投石车类型攻城兵种对抗海军近战单位时 +5 战斗力。' },
  { id: 'base-14', category: 'base-mechanics', indexLabel: '14', content: '黄金时代「自由探索」、「圣地大科」与「造船厂」的相邻加成收益不再享受政策翻倍卡。' },
  { id: 'base-15', category: 'base-mechanics', indexLabel: '15', content: '地热裂缝与礁石为学院提供的相邻加成调整为 +1。' },
  { id: 'base-16', category: 'base-mechanics', indexLabel: '16', content: '大幅度降低风灾造成的损毁几率，小幅度降低洪水造成的损毁几率。' },
  { id: 'base-17', category: 'base-mechanics', indexLabel: '17', content: '踩踏陨石坑不再获取重骑兵单位，改为获取近战单位。' },
  { id: 'base-18', category: 'base-mechanics', indexLabel: '18', content: '中世纪城墙不再免疫破城槌，文艺复兴城墙不再免疫攻城塔（仍免疫破城槌）；格鲁吉亚特色城墙依旧同时免疫两者。' },
  { id: 'base-19', category: 'base-mechanics', indexLabel: '19', content: '测量师、总务官、外交官总督就职时间由 5 回合缩短为 3 回合。' },
  { id: 'base-20', category: 'base-mechanics', indexLabel: '20', content: '宣战后禁止提前议和（300 回合后方可和解）。' },
  { id: 'map-01', category: 'map-notes', indexLabel: 'M1', content: '建房地图推荐选择「TeamPVP推荐地图」（而非原版盘古大陆），其余高级选项亦优先使用标注「推荐」的设置。' },
  { id: 'map-02', category: 'map-notes', indexLabel: 'M2', content: '若冻土或沿海捞鱼文明数量较多且地图偏小，因合规出生地数量有限，部分文明可能无法保证落在对应地形。' },
  { id: 'map-03', category: 'map-notes', indexLabel: 'M3', content: '出生关联不代表强绑定，目前仅沙漠、冻土、山脉文明实行地形强绑定；非泛滥关联文明（马里除外）出生在泛滥平原的倾向已降低。' },
  { id: 'map-04', category: 'map-notes', indexLabel: 'M4', content: '实际对局人数超出所选地图尺寸默认人数时，可能引发出生地分布异常。' },
  { id: 'map-05', category: 'map-notes', indexLabel: 'M5', content: '运行完整整合包需要除凯撒外的全部官方 DLC；单机开局请勿与原 4 个创意工坊分包同时启用。' },
];
