/**
 * 用户反馈类别
 * - bug: 游戏内 Bug、数值不生效、联机异常或文本错误
 * - balance: 文明/领袖/建筑/结社/地图的增强或平衡调整建议
 * - feature: 新机制、新地图适配或更新日志站体验改进想法
 */
export type FeedbackKind = 'bug' | 'balance' | 'feature';

/** 反馈涉及的模组模块 */
export type FeedbackModule =
  | 'base'
  | 'secret-societies'
  | 'monopolies'
  | 'map'
  | 'map-vc'
  | 'all-in-one';

/** 反馈类别静态元数据 */
export interface FeedbackKindMeta {
  id: FeedbackKind;
  label: string;
  shortLabel: string;
  description: string;
  githubLabel: string;
  titlePrefix: string;
  detailPlaceholder: string;
}

/** 反馈模块下拉选项 */
export interface FeedbackModuleOption {
  id: FeedbackModule;
  label: string;
}

/** 反馈表单草稿结构 */
export interface FeedbackDraft {
  kind: FeedbackKind;
  module: FeedbackModule;
  version: string;
  title: string;
  details: string;
  environment: string;
  author: string;
}

/** GitHub Issues 公开展示状态过滤 */
export type IssueStateFilter = 'all' | 'open' | 'closed';

/** GitHub Issues 分类过滤 */
export type IssueKindFilter = 'all' | 'bug' | 'enhancement';

/** 从 GitHub 公开 API 归一化后的只读 Issue 条目 */
export interface PublicFeedbackIssue {
  id: number;
  number: number;
  title: string;
  state: 'open' | 'closed';
  htmlUrl: string;
  authorLogin: string;
  comments: number;
  createdAt: string;
  updatedAt: string;
  bodyPreview: string;
  labels: Array<{
    name: string;
    color: string;
  }>;
}

/** 仓库配置：用于公开进度拉取与 GitHub Issue 预填跳转 */
export const FEEDBACK_REPO_CONFIG = {
  owner: '335cut',
  repo: 'civ6-mod-changelog',
  issuesPageUrl: 'https://github.com/335cut/civ6-mod-changelog/issues',
  newIssueBaseUrl: 'https://github.com/335cut/civ6-mod-changelog/issues/new',
} as const;

/** 反馈类型元数据列表 */
export const FEEDBACK_KIND_OPTIONS: readonly FeedbackKindMeta[] = [
  {
    id: 'bug',
    label: 'Bug 反馈',
    shortLabel: 'Bug',
    description: '效果未生效、数值异常、文本错漏或联机同步问题',
    githubLabel: 'bug',
    titlePrefix: '[Bug]',
    detailPlaceholder:
      '请简要描述问题，方便快速定位：\n1. 对局环境（单机 / 多人联机、地图类型）\n2. 触发条件或复现步骤（例如：建造蹴球场后 6 环城市未获得宜居度）\n3. 预期表现 vs 实际表现',
  },
  {
    id: 'balance',
    label: '增强 / 平衡建议',
    shortLabel: '平衡建议',
    description: '文明、领袖、结社、建筑或地图强度与数值调整建议',
    githubLabel: 'enhancement',
    titlePrefix: '[平衡建议]',
    detailPlaceholder:
      '请说明调整思路，便于群内讨论与评估：\n1. 当前痛点或过强/过弱的具体阶段\n2. 建议调整后的数值或机制方案\n3. 组队 PVP 环境下的对局理由',
  },
  {
    id: 'feature',
    label: '新功能 / 体验想法',
    shortLabel: '功能想法',
    description: '希望整合的新地图、新便捷功能或网站优化建议',
    githubLabel: 'enhancement',
    titlePrefix: '[功能想法]',
    detailPlaceholder:
      '请描述你希望新增的功能或优化点，以及它能解决什么实际对局/查阅痛点。',
  },
];

/** 反馈关联模块选项列表 */
export const FEEDBACK_MODULE_OPTIONS: readonly FeedbackModuleOption[] = [
  { id: 'base', label: '基础平衡' },
  { id: 'secret-societies', label: '秘密结社' },
  { id: 'monopolies', label: '垄断行业' },
  { id: 'map', label: '竞技地图' },
  { id: 'map-vc', label: '竖向大陆' },
  { id: 'all-in-one', label: '整合包与网站' },
];
