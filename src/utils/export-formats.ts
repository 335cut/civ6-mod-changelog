import {
  BOARD_CATEGORIES,
  CHANGE_TYPE_MAP,
  CHANGE_TYPES,
  MOD_METADATA,
  MODULE_META_MAP,
  normalizeBoardCategory,
} from '../data/mod-metadata';
import type {
  ChangeItem,
  CoreBoardCategory,
  ExportFormat,
  ReleaseEntry,
} from '../types/changelog';

/**
 * 将单个版本的变更条目按四大核心游戏板块分组（文明与基础 / 秘密结社 / 行业垄断 / 竞技地图）
 * NOTE: 避免按「新增/平衡/调整/修复」拆散同一文明或同一玩法板块，阅读更直观。
 */
export function groupChangesByBoard(
  changes: readonly ChangeItem[]
): Array<{ board: CoreBoardCategory; label: string; items: ChangeItem[] }> {
  return BOARD_CATEGORIES.map((meta) => ({
    board: meta.id,
    label: meta.label,
    items: changes.filter(
      (item) => normalizeBoardCategory(item.module) === meta.id
    ),
  })).filter((group) => group.items.length > 0);
}

/**
 * 将单个版本的变更条目按语义类型分组（遵循 CHANGE_TYPES 固定展示顺序）
 */
export function groupChangesByType(
  changes: readonly ChangeItem[]
): Array<{ type: ChangeItem['type']; label: string; items: ChangeItem[] }> {
  return CHANGE_TYPES.map((meta) => ({
    type: meta.id,
    label: meta.label,
    items: changes.filter((item) => item.type === meta.id),
  })).filter((group) => group.items.length > 0);
}

/**
 * 格式化单个版本为标准 Markdown 文本
 * @param release 版本记录
 */
export function formatReleaseToMarkdown(release: ReleaseEntry): string {
  const moduleLabel = MODULE_META_MAP[release.module].label;
  const lines: string[] = [
    `## ${release.version} — ${release.title}`,
    `> 发布日期：${release.date} ｜ 模块：${moduleLabel}`,
    '',
  ];

  if (release.summary) {
    lines.push(release.summary, '');
  }

  const groups = groupChangesByType(release.changes);
  for (const group of groups) {
    lines.push(`### ${group.label}`);
    for (const item of group.items) {
      const subTag =
        item.module !== release.module
          ? `[${MODULE_META_MAP[item.module].shortLabel}] `
          : '';
      const targetPrefix = item.target ? `**${item.target}**：` : '';
      lines.push(`- ${subTag}${targetPrefix}${item.content}`);
    }
    lines.push('');
  }

  if (release.comparisons && release.comparisons.length > 0) {
    lines.push('### 领袖前后对比图');
    for (const cmp of release.comparisons) {
      lines.push(`- **${cmp.title}**${cmp.caption ? `：${cmp.caption}` : ''}`);
      if (!cmp.beforeImage.startsWith('data:')) {
        lines.push(`  - ${cmp.beforeLabel || '改动前'}：\`${cmp.beforeImage}\``);
      }
      if (!cmp.afterImage.startsWith('data:')) {
        lines.push(`  - ${cmp.afterLabel || '改动后'}：\`${cmp.afterImage}\``);
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

/**
 * 格式化全量版本为标准 CHANGELOG.md
 */
export function formatAllReleasesToMarkdown(releases: readonly ReleaseEntry[]): string {
  const header = [
    `# ${MOD_METADATA.name} · 更新日志`,
    '',
    `> GUID: \`${MOD_METADATA.guid}\``,
    `> ${MOD_METADATA.description}`,
    '',
    '---',
    '',
  ].join('\n');

  const body = releases.map((release) => formatReleaseToMarkdown(release)).join('\n\n---\n\n');
  return `${header}${body}\n`;
}

/**
 * 格式化单个版本为 Steam 创意工坊 BBCode 格式
 * NOTE: Steam 讨论与更新说明使用 BBCode，直接复制即可在创意工坊后台粘贴发布。
 */
export function formatReleaseToSteamBBCode(release: ReleaseEntry): string {
  const moduleLabel = MODULE_META_MAP[release.module].label;
  const lines: string[] = [
    `[h2]${release.version} - ${release.title} (${release.date})[/h2]`,
    `[b]所属模块：[/b]${moduleLabel}`,
  ];

  if (release.summary) {
    lines.push(release.summary);
  }

  lines.push('');

  const groups = groupChangesByType(release.changes);
  for (const group of groups) {
    lines.push(`[b]【${group.label}】[/b]`, '[list]');
    for (const item of group.items) {
      const subTag =
        item.module !== release.module
          ? `[${MODULE_META_MAP[item.module].shortLabel}] `
          : '';
      const targetPrefix = item.target ? `[b]${item.target}[/b]：` : '';
      lines.push(`[*] ${subTag}${targetPrefix}${item.content}`);
    }
    lines.push('[/list]', '');
  }

  return lines.join('\n').trim();
}

/**
 * 格式化全量版本为 Steam BBCode
 */
export function formatAllReleasesToSteamBBCode(releases: readonly ReleaseEntry[]): string {
  const header = [
    `[h1]${MOD_METADATA.name} 更新日志[/h1]`,
    `[quote]${MOD_METADATA.installNotice}[/quote]`,
    '',
  ].join('\n');

  const body = releases
    .map((release) => formatReleaseToSteamBBCode(release))
    .join('\n\n[hr][/hr]\n\n');
  return `${header}${body}\n`;
}

/**
 * 格式化全量版本为标准 JSON 备份字符串
 */
export function formatReleasesToJson(releases: readonly ReleaseEntry[]): string {
  const payload = {
    schemaVersion: 1,
    modName: MOD_METADATA.name,
    modGuid: MOD_METADATA.guid,
    exportedAt: new Date().toISOString(),
    releases,
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/**
 * 生成可直接覆盖 src/data/initial-releases.ts 的 TypeScript 源码文件
 * NOTE: 便于纯前端静态部署模式下，作者在浏览器可视化维护后一键导出覆盖源码再推送发布。
 */
export function formatReleasesToTypeScriptSource(releases: readonly ReleaseEntry[]): string {
  const serialized = JSON.stringify(releases, null, 2);
  return [
    "import type { ReleaseEntry } from '../types/changelog';",
    '',
    '/**',
    ' * 网站内置的初始更新日志基线数据',
    ` * 导出时间：${new Date().toISOString()}`,
    ' */',
    `export const INITIAL_RELEASES: ReleaseEntry[] = ${serialized};`,
    '',
  ].join('\n');
}

/**
 * 按指定导出格式生成文本内容与建议下载文件名
 */
export function buildExportPayload(
  releases: readonly ReleaseEntry[],
  format: ExportFormat
): { content: string; filename: string; mimeType: string; label: string } {
  switch (format) {
    case 'json':
      return {
        content: formatReleasesToJson(releases),
        filename: 'teampvp-changelog-backup.json',
        mimeType: 'application/json;charset=utf-8',
        label: 'JSON 备份',
      };
    case 'typescript':
      return {
        content: formatReleasesToTypeScriptSource(releases),
        filename: 'initial-releases.ts',
        mimeType: 'text/typescript;charset=utf-8',
        label: '源码数据 (initial-releases.ts)',
      };
    case 'markdown':
      return {
        content: formatAllReleasesToMarkdown(releases),
        filename: 'CHANGELOG.md',
        mimeType: 'text/markdown;charset=utf-8',
        label: 'Markdown 文档',
      };
    case 'bbcode':
      return {
        content: formatAllReleasesToSteamBBCode(releases),
        filename: 'steam-changelog-bbcode.txt',
        mimeType: 'text/plain;charset=utf-8',
        label: 'Steam 创意工坊 BBCode',
      };
  }
}

/**
 * 复制文本至系统剪贴板（兼容非 HTTPS 环境的降级方案）
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 降级到隐藏 textarea 复制
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * 触发浏览器下载本地文件
 */
export function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * 统计单个版本内各变更类型的条目数量
 */
export function summarizeChangeCounts(
  changes: readonly ChangeItem[]
): Array<{ id: ChangeItem['type']; label: string; count: number }> {
  const counts = new Map<ChangeItem['type'], number>();
  for (const item of changes) {
    counts.set(item.type, (counts.get(item.type) ?? 0) + 1);
  }
  return CHANGE_TYPES.map((meta) => ({
    id: meta.id,
    label: CHANGE_TYPE_MAP[meta.id].shortLabel,
    count: counts.get(meta.id) ?? 0,
  })).filter((entry) => entry.count > 0);
}
