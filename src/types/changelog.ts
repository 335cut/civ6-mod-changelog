/**
 * 更新日志站点的核心领域类型定义
 */

/** 模组功能子模块分类（all-in-one 仅作历史数据兼容，界面统一归入四大核心板块） */
export type ModuleCategory =
  | 'all-in-one'
  | 'base'
  | 'secret-societies'
  | 'monopolies'
  | 'map';

/** 面向玩家展示的四大核心游戏板块 */
export type CoreBoardCategory =
  | 'base'
  | 'secret-societies'
  | 'monopolies'
  | 'map';

/** 单条更新记录的变更语义类型 */
export type ChangeType = 'added' | 'balanced' | 'changed' | 'fixed' | 'removed';

/** 页面主题模式 */
export type ThemeMode = 'light' | 'dark';

/** 导入/导出支持的格式类型 */
export type ExportFormat = 'json' | 'typescript' | 'markdown' | 'bbcode';

/** 单条变更条目 */
export interface ChangeItem {
  /** 唯一标识，用于稳定列表 key 与编辑定位 */
  id: string;
  /** 变更类型（新增 / 平衡 / 调整 / 修复 / 移除） */
  type: ChangeType;
  /** 所属子模块 */
  module: ModuleCategory;
  /** 可选的影响主体标签，例如文明、建筑或机制名 */
  target?: string;
  /** 变更详细说明 */
  content: string;
}

/** 领袖或文明改动前后截图对比项 */
export interface LeaderComparison {
  /** 唯一标识 */
  id: string;
  /** 对比项标题，例如「亚历山大 · 马其顿」 */
  title: string;
  /** 可选补充说明 */
  caption?: string;
  /** 改动前截图路径（推荐使用相对路径 ./images/... 或 https 图片链接） */
  beforeImage: string;
  /** 改动后截图路径 */
  afterImage: string;
  /** 改动前标签，默认「改动前」 */
  beforeLabel?: string;
  /** 改动后标签，默认「改动后」 */
  afterLabel?: string;
}

/** 单个版本的发布日志 */
export interface ReleaseEntry {
  /** 唯一标识，用于锚点跳转与更新定位 */
  id: string;
  /** 版本号文本，例如 v1.0.0 或 基础 4.86 */
  version: string;
  /** 发布日期，推荐使用 YYYY-MM-DD 格式 */
  date: string;
  /** 版本标题 */
  title: string;
  /** 版本简短摘要 */
  summary: string;
  /** 版本归属主模块 */
  module: ModuleCategory;
  /** 是否在时间线中置顶突出展示 */
  isPinned?: boolean;
  /** 是否属于原分包历史基线或归档记录（默认折叠收纳，搜索时自动展开） */
  isLegacyBaseline?: boolean;
  /** 该版本包含的全部变更条目 */
  changes: ChangeItem[];
  /** 可选的领袖/文明前后对比图列表 */
  comparisons?: LeaderComparison[];
}

/** 整合包收录的原工坊子模组元信息 */
export interface SubModReference {
  id: ModuleCategory;
  name: string;
  shortName: string;
  version: string;
  workshopId: string;
  summary: string;
}

/** 整合包全局元信息 */
export interface ModMetadata {
  name: string;
  shortName: string;
  guid: string;
  workshopId: string;
  workshopUrl: string;
  authors: string;
  specialThanks: string;
  description: string;
  installNotice: string;
  subMods: SubModReference[];
}

/** 百科外隐藏机制与建房须知条目 */
export interface HiddenRuleItem {
  id: string;
  category: 'base-mechanics' | 'map-notes';
  indexLabel: string;
  content: string;
}

/** 模块视觉与文案配置 */
export interface CategoryMeta {
  id: ModuleCategory;
  label: string;
  shortLabel: string;
  description: string;
}

/** 变更类型视觉与文案配置 */
export interface ChangeTypeMeta {
  id: ChangeType;
  label: string;
  shortLabel: string;
}
