import type {
  ChangeItem,
  ChangeType,
  LeaderComparison,
  ModuleCategory,
  ReleaseEntry,
} from '../types/changelog';

const VALID_MODULES: ReadonlySet<ModuleCategory> = new Set([
  'all-in-one',
  'base',
  'secret-societies',
  'monopolies',
  'map',
]);

const VALID_CHANGE_TYPES: ReadonlySet<ChangeType> = new Set([
  'added',
  'balanced',
  'changed',
  'fixed',
  'removed',
]);

/** 单条文本允许的最大长度，防止异常大载荷写入 localStorage */
const MAX_TEXT_LENGTH = 2000;
const MAX_SHORT_LENGTH = 120;
/** 内嵌图片 Data URL 上限（2MB），防止超大未压缩图片撑爆 localStorage */
const MAX_DATA_IMAGE_LENGTH = 2_200_000;

/**
 * 校验并清洗图片地址，仅放行相对静态路径、http(s) URL 与安全位图 data:image/*
 * NOTE: 显式拦截 javascript:、data:text/html 及 data:image/svg+xml，杜绝图片字段 XSS 注入风险。
 */
export function sanitizeImageSrc(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed.length <= MAX_DATA_IMAGE_LENGTH ? trimmed : '';
  }
  if (/^https?:\/\/[^\s<>"]+$/i.test(trimmed)) {
    return trimmed.slice(0, 600);
  }
  if (/^(?:\.\/|\/)?[A-Za-z0-9_\-./]+$/.test(trimmed) && !trimmed.includes('..')) {
    return trimmed.slice(0, 300);
  }
  return '';
}

/**
 * 校验单条领袖前后对比图数据
 */
export function validateLeaderComparison(
  raw: unknown
): ValidationResult<LeaderComparison> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: '对比图项格式无效，必须为对象。' };
  }
  const record = raw as Record<string, unknown>;
  const title = sanitizeText(record.title, 80);
  if (!title) {
    return { ok: false, error: '对比图项必须填写领袖或文明名称。' };
  }

  const beforeImage = sanitizeImageSrc(record.beforeImage);
  const afterImage = sanitizeImageSrc(record.afterImage);
  if (!beforeImage || !afterImage) {
    return {
      ok: false,
      error: `对比图「${title}」需要同时提供合法的改动前与改动后图片（支持 ./images/... 相对路径、http(s) 链接或本地上传图片）。`,
    };
  }

  const caption = sanitizeText(record.caption, 200);
  const beforeLabel = sanitizeText(record.beforeLabel, 24);
  const afterLabel = sanitizeText(record.afterLabel, 24);
  const id = sanitizeText(record.id, 80) || createUniqueId('cmp');

  return {
    ok: true,
    data: {
      id,
      title,
      ...(caption ? { caption } : {}),
      beforeImage,
      afterImage,
      ...(beforeLabel ? { beforeLabel } : {}),
      ...(afterLabel ? { afterLabel } : {}),
    },
  };
}

/**
 * 校验并规范化单行文本
 * @param value 原始值
 * @param maxLength 最大允许字符数
 * @returns 清理首尾空白并截断后的安全字符串
 */
export function sanitizeText(value: unknown, maxLength: number = MAX_TEXT_LENGTH): string {
  if (typeof value !== 'string') {
    return '';
  }
  // NOTE: 仅保留标准换行与可见字符，过滤零宽控制字符以防复制粘贴引入异常符号
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * 判断模块标识是否合法
 */
export function isValidModule(value: unknown): value is ModuleCategory {
  return typeof value === 'string' && VALID_MODULES.has(value as ModuleCategory);
}

/**
 * 判断变更类型标识是否合法
 */
export function isValidChangeType(value: unknown): value is ChangeType {
  return typeof value === 'string' && VALID_CHANGE_TYPES.has(value as ChangeType);
}

/**
 * 生成具备低碰撞率的本地唯一标识
 * @param prefix 标识前缀
 */
export function createUniqueId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${randomPart}`;
}

/**
 * 获取今日的 YYYY-MM-DD 格式日期字符串
 */
export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 校验结果类型 */
export interface ValidationResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

/**
 * 校验单条变更项
 * @param raw 未知结构的输入对象
 * @param fallbackModule 缺省时回退使用的模块分类
 */
export function validateChangeItem(
  raw: unknown,
  fallbackModule: ModuleCategory = 'all-in-one'
): ValidationResult<ChangeItem> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: '变更条目格式无效，必须为对象。' };
  }

  const record = raw as Record<string, unknown>;
  const content = sanitizeText(record.content, MAX_TEXT_LENGTH);
  if (!content) {
    return { ok: false, error: '变更条目内容不能为空。' };
  }

  const type: ChangeType = isValidChangeType(record.type) ? record.type : 'changed';
  const module: ModuleCategory = isValidModule(record.module)
    ? record.module
    : fallbackModule;
  const target = sanitizeText(record.target, 60);
  const id = sanitizeText(record.id, 80) || createUniqueId('chg');

  return {
    ok: true,
    data: {
      id,
      type,
      module,
      ...(target ? { target } : {}),
      content,
    },
  };
}

/**
 * 校验单个版本发布记录
 * @param raw 未知结构的版本对象
 */
export function validateReleaseEntry(raw: unknown): ValidationResult<ReleaseEntry> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: '版本记录格式无效，必须为对象。' };
  }

  const record = raw as Record<string, unknown>;
  const version = sanitizeText(record.version, 40);
  if (!version) {
    return { ok: false, error: '版本号不能为空。' };
  }

  const title = sanitizeText(record.title, MAX_SHORT_LENGTH);
  if (!title) {
    return { ok: false, error: `版本「${version}」的标题不能为空。` };
  }

  const rawDate = sanitizeText(record.date, 20);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getTodayDateString();
  const summary = sanitizeText(record.summary, 400);
  const module: ModuleCategory = isValidModule(record.module)
    ? record.module
    : 'all-in-one';
  const id = sanitizeText(record.id, 80) || createUniqueId('rel');
  const isPinned = Boolean(record.isPinned);
  const isLegacyBaseline = Boolean(record.isLegacyBaseline);

  if (!Array.isArray(record.changes) || record.changes.length === 0) {
    return { ok: false, error: `版本「${version}」至少需要包含 1 条有效变更内容。` };
  }

  const validChanges: ChangeItem[] = [];
  for (let i = 0; i < record.changes.length; i += 1) {
    const result = validateChangeItem(record.changes[i], module);
    if (!result.ok || !result.data) {
      return {
        ok: false,
        error: `版本「${version}」第 ${i + 1} 条变更无效：${result.error ?? '未知错误'}`,
      };
    }
    validChanges.push(result.data);
  }

  const validComparisons: LeaderComparison[] = [];
  if (Array.isArray(record.comparisons)) {
    for (let i = 0; i < record.comparisons.length; i += 1) {
      const cmpResult = validateLeaderComparison(record.comparisons[i]);
      if (!cmpResult.ok || !cmpResult.data) {
        return {
          ok: false,
          error: `版本「${version}」第 ${i + 1} 组对比图无效：${cmpResult.error ?? '格式不正确'}`,
        };
      }
      validComparisons.push(cmpResult.data);
    }
  }

  return {
    ok: true,
    data: {
      id,
      version,
      date,
      title,
      summary,
      module,
      ...(isPinned ? { isPinned: true } : {}),
      ...(isLegacyBaseline ? { isLegacyBaseline: true } : {}),
      changes: validChanges,
      ...(validComparisons.length > 0 ? { comparisons: validComparisons } : {}),
    },
  };
}

/**
 * 解析并严格校验从外部导入的更新日志 JSON 文本
 * 支持直接数组 `[...]` 或带包裹对象的 `{ releases: [...] }` 结构
 * @param jsonText 原始 JSON 字符串
 */
export function parseImportedReleasesJson(
  jsonText: string
): ValidationResult<ReleaseEntry[]> {
  const trimmed = jsonText.trim();
  if (!trimmed) {
    return { ok: false, error: '请输入或选择有效的 JSON 内容。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'JSON 语法解析失败，请检查括号、引号或逗号格式。' };
  }

  let rawList: unknown;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as Record<string, unknown>).releases)
  ) {
    rawList = (parsed as Record<string, unknown>).releases;
  } else {
    return {
      ok: false,
      error: 'JSON 根节点必须为版本数组，或包含 releases 数组字段。',
    };
  }

  if (!Array.isArray(rawList) || rawList.length === 0) {
    return { ok: false, error: '导入的版本列表不能为空。' };
  }

  const validated: ReleaseEntry[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawList.length; i += 1) {
    const result = validateReleaseEntry(rawList[i]);
    if (!result.ok || !result.data) {
      return {
        ok: false,
        error: `第 ${i + 1} 条版本校验失败：${result.error ?? '格式不正确'}`,
      };
    }
    const entry = result.data;
    // NOTE: 避免重复 id 导致 React 列表 key 冲突
    const uniqueId = seenIds.has(entry.id) ? createUniqueId('rel') : entry.id;
    seenIds.add(uniqueId);
    validated.push({ ...entry, id: uniqueId });
  }

  return { ok: true, data: validated };
}

/**
 * 根据中文关键词粗略推断变更类型，辅助作者批量粘贴草稿时自动分类
 */
function inferChangeType(text: string): ChangeType {
  if (/修复|解决|bug|漏洞|错误|失效|崩溃|重载/i.test(text)) {
    return 'fixed';
  }
  if (/新增|加入|添加|上线|启用|整合/.test(text)) {
    return 'added';
  }
  if (/移除|删除|取消|废弃/.test(text)) {
    return 'removed';
  }
  if (/->|》|→|锤|战斗力|生产力|食物|金币|信仰|科技|文化|加速|保底|调整为|提升至|下调/.test(text)) {
    return 'balanced';
  }
  return 'changed';
}

/**
 * 将群聊或 .modinfo 风格的多行草稿文本快速拆分为结构化变更条目
 * 示例输入：
 * 1. 镀金船厂：290锤 -> 250锤
 * 2. 修复西班牙判定海洋为异大陆的 bug
 * @param rawLines 原始多行文本
 * @param defaultModule 默认归属模块
 */
export function parseBatchDraftLines(
  rawLines: string,
  defaultModule: ModuleCategory
): ChangeItem[] {
  const lines = rawLines
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^[-=]{3,}$/.test(line));

  const items: ChangeItem[] = [];

  for (const rawLine of lines) {
    // 清理常见序号前缀：1. / 1、 / - / * / #
    const cleaned = rawLine.replace(/^(?:\d+[.、)）]\s*|[-*•#]+\s*)/, '').trim();
    if (!cleaned) {
      continue;
    }

    // 若文本形如「主体：具体描述」，自动拆分出 target 徽章
    const colonMatch = cleaned.match(/^([^：:]{1,22})[：:]\s*(.+)$/);
    const target = colonMatch ? sanitizeText(colonMatch[1], 40) : undefined;
    const content = sanitizeText(colonMatch ? colonMatch[2] : cleaned, MAX_TEXT_LENGTH);

    if (!content) {
      continue;
    }

    items.push({
      id: createUniqueId('chg'),
      type: inferChangeType(cleaned),
      module: defaultModule,
      ...(target ? { target } : {}),
      content,
    });
  }

  return items;
}
