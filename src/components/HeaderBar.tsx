import React from 'react';
import { MOD_METADATA } from '../data/mod-metadata';
import type { ThemeMode } from '../types/changelog';
import {
  BookOpenIcon,
  DownloadIcon,
  MoonIcon,
  PlusIcon,
  SunIcon,
} from './Icons';

interface HeaderBarProps {
  latestVersion: string;
  theme: ThemeMode;
  hasLocalModifications: boolean;
  onToggleTheme: () => void;
  onOpenNewRelease: () => void;
  onOpenImportExport: () => void;
  onOpenHiddenRules: () => void;
}

/**
 * 顶部粘性极简导航栏
 */
export const HeaderBar: React.FC<HeaderBarProps> = ({
  latestVersion,
  theme,
  hasLocalModifications,
  onToggleTheme,
  onOpenNewRelease,
  onOpenImportExport,
  onOpenHiddenRules,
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
          {hasLocalModifications && (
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
          <button
            type="button"
            className="btn"
            onClick={onOpenHiddenRules}
            title="查看百科外 20 条隐藏机制与建房地图须知"
          >
            <BookOpenIcon />
            <span className="hide-on-mobile">隐藏机制</span>
          </button>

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
