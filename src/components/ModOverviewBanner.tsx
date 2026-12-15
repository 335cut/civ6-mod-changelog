import React, { useState } from 'react';
import { MOD_METADATA } from '../data/mod-metadata';
import { copyTextToClipboard } from '../utils/export-formats';
import {
  AlertCircleIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  SteamIcon,
} from './Icons';

interface ModOverviewBannerProps {
  releaseCount: number;
  totalChangeCount: number;
  onNotify: (message: string) => void;
}

/**
 * 顶部极简文档概览区
 * 展示整合包定位、总版本/条目统计、可一键复制的 Mod GUID 与启用注意事项
 */
export const ModOverviewBanner: React.FC<ModOverviewBannerProps> = ({
  releaseCount,
  totalChangeCount,
  onNotify,
}) => {
  const [guidCopied, setGuidCopied] = useState(false);

  const handleCopyGuid = async () => {
    const ok = await copyTextToClipboard(MOD_METADATA.guid);
    if (ok) {
      setGuidCopied(true);
      onNotify('已复制整合包 GUID');
      window.setTimeout(() => setGuidCopied(false), 1800);
    }
  };

  return (
    <section className="overview-section" aria-label="模组概览">
      <div className="container">
        <div className="overview-top">
          <div>
            <div className="overview-kicker">
              Civilization VI · New Team PVP CN
            </div>
            <h1 className="overview-title">版本更新日志</h1>
            <p className="overview-desc">{MOD_METADATA.description}</p>
          </div>

          <div className="overview-stats">
            <a
              href={MOD_METADATA.workshopUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="steam-overview-link"
              title={`前往 Steam 创意工坊查看并订阅（ID: ${MOD_METADATA.workshopId}）`}
            >
              <SteamIcon size={14} />
              <span>Steam 创意工坊</span>
              <ExternalLinkIcon size={12} />
            </a>
            <span className="stat-chip">
              记录版本 <strong>{releaseCount}</strong>
            </span>
            <span className="stat-chip">
              变更条目 <strong>{totalChangeCount}</strong>
            </span>
            <button
              type="button"
              className="guid-button"
              onClick={handleCopyGuid}
              title="点击复制整合包独立 Mod GUID"
            >
              <span>GUID: {MOD_METADATA.guid.slice(0, 8)}...</span>
              {guidCopied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
            </button>
          </div>
        </div>

        <div className="notice-bar" role="note">
          <AlertCircleIcon />
          <span>{MOD_METADATA.installNotice}</span>
        </div>
      </div>
    </section>
  );
};
