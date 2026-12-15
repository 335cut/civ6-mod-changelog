import React from 'react';
import { MOD_METADATA } from '../data/mod-metadata';
import type { ThemeMode } from '../types/changelog';
import {
  BookOpenIcon,
  DownloadIcon,
  ExternalLinkIcon,
  LogOutIcon,
  MessageSquareIcon,
  MoonIcon,
  PlusIcon,
  ShieldIcon,
  SteamIcon,
  SunIcon,
} from './Icons';

interface HeaderBarProps {
  latestVersion: string;
  theme: ThemeMode;
  isAdmin: boolean;
  isDevMode: boolean;
  hasLocalModifications: boolean;
  onToggleTheme: () => void;
  onOpenNewRelease: () => void;
  onOpenImportExport: () => void;
  onOpenHiddenRules: () => void;
  onOpenFeedback: () => void;
  onLogoutAdmin: () => void;
}

/**
 * 顶部粘性极简导航栏
 * NOTE: 普通访客仅展示浏览、隐藏机制速查与主题切换；全部发布与导入导出操作严格仅在管理员模式下渲染。
 */
export const HeaderBar: React.FC<HeaderBarProps> = ({
  latestVersion,
  theme,
  isAdmin,
  isDevMode,
  hasLocalModifications,
  onToggleTheme,
  onOpenNewRelease,
  onOpenImportExport,
  onOpenHiddenRules,
  onOpenFeedback,
  onLogoutAdmin,
}) => {
  return (
    <header className="header-bar">
      <div className="container header-inner">
        <div className="header-brand">
          <span className="brand-mark" aria-hidden="true">
            TP
          </span>
          <span className="brand-title">{MOD_METADATA.name}</span>
          <span className="brand-divider">/</span>
          <span className="brand-subtitle">更新日志</span>
          <span className="version-pill-nav">{latestVersion}</span>
          {isAdmin && (
            <span
              className="admin-mode-badge hide-on-mobile"
              title={
                isDevMode
                  ? '当前为本地开发环境，已自动开启管理员维护权限'
                  : '当前已通过管理员口令验证'
              }
            >
              <ShieldIcon size={12} />
              <span>管理员模式</span>
            </span>
          )}
          {isAdmin && hasLocalModifications && (
            <span
              className="dirty-dot-badge hide-on-mobile"
              title="存在已保存在当前浏览器的本地编辑，可在「导入 / 导出」中导出同步到源码"
            >
              <span className="dirty-dot" />
              本地已修改
            </span>
          )}
        </div>

        <div className="header-actions">
          <a
            href={MOD_METADATA.workshopUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-steam"
            title="前往 Steam 创意工坊订阅本整合包"
          >
            <SteamIcon size={15} />
            <span className="hide-on-mobile">Steam 订阅</span>
            <ExternalLinkIcon size={12} className="hide-on-mobile" />
          </a>

          <button
            type="button"
            className="btn"
            onClick={onOpenFeedback}
            title="提交 Bug 反馈、平衡增强建议或查看处理进度"
          >
            <MessageSquareIcon />
            <span className="hide-on-mobile">反馈建议</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={onOpenHiddenRules}
            title="查看百科外 20 条隐藏机制与建房地图须知"
          >
            <BookOpenIcon />
            <span className="hide-on-mobile">隐藏机制</span>
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                className="btn"
                onClick={onOpenImportExport}
                title="导出 JSON、TS 源码、Markdown 或 Steam BBCode，或导入备份"
              >
                <DownloadIcon />
                <span className="hide-on-mobile">导入 / 导出</span>
              </button>

              <button
                type="button"
                className="btn btn-primary"
                onClick={onOpenNewRelease}
              >
                <PlusIcon />
                <span>发布新版本</span>
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={onLogoutAdmin}
                aria-label="退出管理员模式（切回访客只读视图）"
                title="退出管理员模式（切回访客只读视图）"
              >
                <LogOutIcon />
              </button>
            </>
          )}

          <button
            type="button"
            className="btn btn-icon"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? '切换为深色主题' : '切换为浅色主题'}
            title={theme === 'light' ? '切换为深色主题' : '切换为浅色主题'}
          >
            {theme === 'light' ? <MoonIcon /> : <SunIcon />}
          </button>
        </div>
      </div>
    </header>
  );
};
