import React from 'react';
import { MOD_METADATA } from '../data/mod-metadata';
import type { ThemeMode } from '../types/changelog';
import {
  BarChartIcon,
  BookOpenIcon,
  DownloadIcon,
  ExternalLinkIcon,
  LogOutIcon,
  MessageSquareIcon,
  MoonIcon,
  PlusIcon,
  ShieldAlertIcon,
  ShieldIcon,
  SteamIcon,
  SunIcon,
} from './Icons';

export type AppSection = 'changelog' | 'blacklist' | 'stats';

interface HeaderBarProps {
  latestVersion: string;
  activeSection: AppSection;
  blacklistCount: number;
  theme: ThemeMode;
  isAdmin: boolean;
  isDevMode: boolean;
  hasLocalModifications: boolean;
  onSelectSection: (section: AppSection) => void;
  onToggleTheme: () => void;
  onOpenNewRelease: () => void;
  onOpenImportExport: () => void;
  onOpenHiddenRules: () => void;
  onOpenFeedback: () => void;
  onLogoutAdmin: () => void;
}

/**
 * 顶部粘性极简导航栏
 * NOTE: 普通访客仅展示浏览、黑名单查房、隐藏机制速查与主题切换；全部发布与导入导出操作严格仅在管理员模式下渲染。
 */
export const HeaderBar: React.FC<HeaderBarProps> = ({
  latestVersion,
  activeSection,
  blacklistCount,
  theme,
  isAdmin,
  isDevMode,
  hasLocalModifications,
  onSelectSection,
  onToggleTheme,
  onOpenNewRelease,
  onOpenImportExport,
  onOpenHiddenRules,
  onOpenFeedback,
  onLogoutAdmin,
}) => {
  const isBlacklistView = activeSection === 'blacklist';
  const isStatsView = activeSection === 'stats';
  const sectionSubtitle = isBlacklistView
    ? '黑名单查房'
    : isStatsView
      ? '群车战绩'
      : '更新日志';

  return (
    <header className="header-bar">
      <div className="container header-inner">
        <div className="header-brand">
          <button
            type="button"
            className="header-brand-btn"
            onClick={() => onSelectSection('changelog')}
            title="返回更新日志首页"
          >
            <span className="brand-mark" aria-hidden="true">
              TP
            </span>
            <span className="brand-title">{MOD_METADATA.name}</span>
          </button>
          <span className="brand-divider">/</span>
          <span className="brand-subtitle">{sectionSubtitle}</span>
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
              title="存在已保存在当前浏览器的本地编辑，请记得导出源码并提交仓库"
            >
              <span className="dirty-dot" />
              本地已修改
            </span>
          )}
          <button
            type="button"
            className="btn btn-icon mobile-theme-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? '切换为深色主题' : '切换为浅色主题'}
            title={theme === 'light' ? '切换为深色主题' : '切换为浅色主题'}
          >
            {theme === 'light' ? <MoonIcon /> : <SunIcon />}
          </button>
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
            <span className="nav-label-short">Steam</span>
            <span className="hide-on-mobile"> 订阅</span>
            <ExternalLinkIcon size={12} className="hide-on-mobile" />
          </a>

          <button
            type="button"
            className={`btn btn-blacklist-nav${isBlacklistView ? ' is-active' : ''}`}
            onClick={() =>
              onSelectSection(isBlacklistView ? 'changelog' : 'blacklist')
            }
            title="打开联机黑名单与整房 SteamID 查房分析工作台"
          >
            <ShieldAlertIcon size={15} />
            <span>
              黑名单<span className="hide-on-mobile">查房</span>
            </span>
            {blacklistCount > 0 && (
              <span className="nav-count-pill">{blacklistCount}</span>
            )}
          </button>

          <button
            type="button"
            className={`btn btn-stats-nav${isStatsView ? ' is-active' : ''}`}
            onClick={() =>
              onSelectSection(isStatsView ? 'changelog' : 'stats')
            }
            title="打开多群群车对局数据统计、KD 战损与科文粮锤曲线工作台"
          >
            <BarChartIcon size={15} />
            <span>
              群车<span className="hide-on-mobile">战绩</span>
            </span>
            <span className="nav-beta-pill hide-on-mobile">试验</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={onOpenFeedback}
            title="提交 Bug 反馈、平衡增强建议或查看处理进度"
          >
            <MessageSquareIcon />
            <span>
              反馈<span className="hide-on-mobile">建议</span>
            </span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={onOpenHiddenRules}
            title="查看百科外 20 条隐藏机制与建房地图须知"
          >
            <BookOpenIcon />
            <span>
              机制<span className="hide-on-mobile">速查</span>
            </span>
          </button>

          {isAdmin && (
            <>
              {activeSection === 'changelog' && (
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
                </>
              )}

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
            className="btn btn-icon desktop-theme-btn"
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
