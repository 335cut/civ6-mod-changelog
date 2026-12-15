import React, { useState } from 'react';
import { MOD_METADATA } from '../data/mod-metadata';
import { copyTextToClipboard } from '../utils/export-formats';
import {
  AlertCircleIcon,
  BookOpenIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  MessageSquareIcon,
  SteamIcon,
} from './Icons';

interface ModOverviewBannerProps {
  latestVersion: string;
  onOpenFeedback: () => void;
  onOpenHiddenRules: () => void;
  onNotify: (message: string) => void;
}

/**
 * 首屏极简蓝金封面横幅
 * NOTE: 融合文明 6 蓝金视觉门面与高频核心入口（Steam 订阅 / 反馈建议 / 隐藏机制），去除冗余数字卡片。
 */
export const ModOverviewBanner: React.FC<ModOverviewBannerProps> = ({
  latestVersion,
  onOpenFeedback,
  onOpenHiddenRules,
  onNotify,
}) => {
  const [guidCopied, setGuidCopied] = useState(false);

  const handleCopyGuid = async () => {
    const ok = await copyTextToClipboard(MOD_METADATA.guid);
    if (ok) {
      setGuidCopied(true);
      onNotify('已复制整合包 Mod GUID');
      window.setTimeout(() => setGuidCopied(false), 1800);
    }
  };

  return (
    <section className="hero-cover-section" aria-label="模组封面与快捷入口">
      <div className="container container-narrow">
        <div
          className="hero-cover-card"
          style={{ backgroundImage: "url('./images/hero-banner.jpg')" }}
        >
          <div className="hero-cover-content">
            <div className="hero-cover-kicker-row">
              <span className="hero-cover-kicker">
                CIVILIZATION VI · TEAM PVP
              </span>
              <span className="hero-cover-version">{latestVersion}</span>
            </div>

            <h1 className="hero-cover-title">{MOD_METADATA.shortName}</h1>

            <p className="hero-cover-desc">
              中文多人组队 PVP 平衡整合续更包 — 涵盖文明与基础、秘密结社、行业垄断与竞技地图（含竖向大陆），默认自动开启结社与垄断模式。
            </p>

            <div className="hero-cover-actions">
              <a
                href={MOD_METADATA.workshopUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hero-btn hero-btn-gold"
              >
                <SteamIcon size={15} />
                <span>Steam 订阅</span>
                <ExternalLinkIcon size={12} />
              </a>

              <button
                type="button"
                className="hero-btn hero-btn-glass"
                onClick={onOpenFeedback}
              >
                <MessageSquareIcon size={14} />
                <span>反馈建议</span>
              </button>

              <button
                type="button"
                className="hero-btn hero-btn-glass"
                onClick={onOpenHiddenRules}
              >
                <BookOpenIcon size={14} />
                <span>20 条隐藏机制</span>
              </button>

              <button
                type="button"
                className="hero-btn hero-btn-subtle"
                onClick={handleCopyGuid}
                title="点击复制整合包独立 Mod GUID"
              >
                {guidCopied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
                <span>{guidCopied ? '已复制 GUID' : 'GUID'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="notice-bar" role="note">
          <AlertCircleIcon size={15} />
          <span>
            启用本整合包时请务必关闭原独立分包（含单独的竖向大陆模组），切勿同时开启。
          </span>
        </div>
      </div>
    </section>
  );
};
