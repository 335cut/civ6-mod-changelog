import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BLACKLIST_TAGS } from '../data/blacklist';
import type { BlacklistReportDraft, BlacklistTagId } from '../types/blacklist';
import { FEEDBACK_REPO_CONFIG } from '../types/feedback';
import {
  buildBlacklistReportPayload,
  detectPlayerPlatform,
  getTodayIsoDate,
  normalizeNetworkId,
  validateBlacklistReportDraft,
} from '../utils/blacklist-utils';
import { copyTextToClipboard } from '../utils/export-formats';
import {
  getConfiguredFeedbackEndpoint,
  submitFeedbackToEndpoint,
} from '../utils/feedback-format';
import {
  AlertCircleIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  ExternalLinkIcon,
  FlagIcon,
  SendIcon,
} from './Icons';

interface BlacklistReportModalProps {
  latestVersion: string;
  prefill?: { networkId: string; nickname?: string } | null;
  onNotify: (message: string) => void;
  onClose: () => void;
}

const REPORT_COOLDOWN_MS = 15_000;

/**
 * 面向全体玩家的黑名单免登录提报弹窗
 * NOTE: 复用已上线的 Cloudflare Worker 提报接口写入 GitHub Issues 待审队列（绝不允许游客未经审核直接写入正式黑名单）。
 */
export const BlacklistReportModal: React.FC<BlacklistReportModalProps> = ({
  latestVersion,
  prefill,
  onNotify,
  onClose,
}) => {
  const [draft, setDraft] = useState<BlacklistReportDraft>(() => ({
    networkId: prefill?.networkId ?? '',
    nickname: prefill?.nickname ?? '',
    tags: ['leaver'],
    incidentDate: getTodayIsoDate(),
    details: '',
    evidenceNote: '',
    reporter: '',
  }));
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedJustNow, setCopiedJustNow] = useState(false);

  const lastSubmitRef = useRef<number>(0);
  const directEndpoint = useMemo(() => getConfiguredFeedbackEndpoint(), []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const normalizedPreview = normalizeNetworkId(draft.networkId);
  const detectedPlatform = detectPlayerPlatform(normalizedPreview);

  const toggleTag = (tagId: BlacklistTagId) => {
    setError(null);
    setDraft((prev) => ({
      ...prev,
      tags: prev.tags.includes(tagId)
        ? prev.tags.filter((item) => item !== tagId)
        : [...prev.tags, tagId],
    }));
  };

  const handleCopyForGroup = async () => {
    const checked = validateBlacklistReportDraft(draft);
    if (!checked.ok || !checked.normalizedId) {
      setError(checked.error ?? '请完整填写提报内容。');
      return;
    }
    const payload = buildBlacklistReportPayload(draft, checked.normalizedId);
    const copied = await copyTextToClipboard(payload.chatText);
    if (copied) {
      setCopiedJustNow(true);
      onNotify('已复制黑名单提报模板，可直接粘贴发给群管理审核');
      window.setTimeout(() => setCopiedJustNow(false), 1800);
    } else {
      onNotify('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const handleDirectSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const checked = validateBlacklistReportDraft(draft);
    if (!checked.ok || !checked.normalizedId) {
      setError(checked.error ?? '请完整填写提报信息。');
      return;
    }

    const payload = buildBlacklistReportPayload(draft, checked.normalizedId);

    // 若未配置直传 Worker，自动平滑回退为打开预填好的 GitHub Issue 页面
    if (!directEndpoint) {
      const params = new URLSearchParams({
        title: `[Bug][整合包与网站] ${payload.rawTitle}`,
        labels: 'bug',
        body: payload.details,
      });
      window.open(
        `${FEEDBACK_REPO_CONFIG.newIssueBaseUrl}?${params.toString()}`,
        '_blank',
        'noopener,noreferrer'
      );
      onNotify('已打开 GitHub 提报页，提交后将进入管理员待审队列');
      onClose();
      return;
    }

    const now = Date.now();
    if (now - lastSubmitRef.current < REPORT_COOLDOWN_MS) {
      setError('提交过于频繁，请稍等 15 秒后再试。');
      return;
    }

    setSubmitting(true);
    try {
      // NOTE: 复用线上 Worker 允许的 kind='bug' + module='all-in-one'，无需重部署后端即可直接建单待审
      const result = await submitFeedbackToEndpoint(
        directEndpoint,
        {
          kind: 'bug',
          module: 'all-in-one',
          version: latestVersion,
          title: payload.rawTitle,
          details: payload.details,
          environment: payload.environment,
          author: draft.reporter.trim() || '匿名玩家',
        },
        honeypot
      );

      if (!result.ok) {
        setError(
          result.error ??
            '在线提交暂不可用，请点击左侧「复制提报模板」直接发群审核。'
        );
        return;
      }

      lastSubmitRef.current = Date.now();
      onNotify(
        result.issueNumber
          ? `提报成功（#${result.issueNumber}），管理员核实后将加入黑名单`
          : '提报已提交至待审队列，管理员核实后生效'
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="blacklist-report-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-panel blacklist-modal">
        <div className="modal-header">
          <div className="modal-title-group">
            <h2 id="blacklist-report-title" className="modal-title">
              <FlagIcon size={16} />
              <span>提报联机黑名单（人工审核入库）</span>
            </h2>
            <p className="modal-subtitle">
              为防止恶意报复与误伤，所有提报均先进入管理员待审队列，核实证据后才会公开展示。
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="关闭弹窗"
          >
            <CloseIcon />
          </button>
        </div>

        <form onSubmit={(e) => void handleDirectSubmit(e)} className="modal-form">
          <div className="modal-body">
            {/* 隐藏蜜罐字段防脚本灌水 */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              className="sr-only-honeypot"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              aria-hidden="true"
            />

            <div className="form-grid">
              <label className="form-field">
                <span className="form-label">
                  目标 SteamID64 / 主页链接 <span className="required-star">*</span>
                </span>
                <input
                  type="text"
                  className="form-input form-input-mono"
                  placeholder="76561198... 或粘贴 Steam 个人主页 URL"
                  value={draft.networkId}
                  onChange={(e) => {
                    setError(null);
                    setDraft((prev) => ({ ...prev, networkId: e.target.value }));
                  }}
                  autoFocus
                />
                {draft.networkId.trim() && (
                  <span className="form-hint">
                    {detectedPlatform === 'steam'
                      ? `已提取 SteamID64：${normalizedPreview}`
                      : detectedPlatform === 'epic'
                        ? `已识别 Epic ID：${normalizedPreview}`
                        : '请输入 17 位纯数字 SteamID64、Steam 个人主页链接或 32 位 Epic ID'}
                  </span>
                )}
              </label>

              <label className="form-field">
                <span className="form-label">对方当时游戏昵称</span>
                <input
                  type="text"
                  className="form-input"
                  maxLength={36}
                  placeholder="方便其他房主对照识别"
                  value={draft.nickname}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, nickname: e.target.value }))
                  }
                />
              </label>
            </div>

            <div className="form-field">
              <span className="form-label">
                违规类型（可多选）<span className="required-star">*</span>
              </span>
              <div className="bl-tag-selector-grid">
                {BLACKLIST_TAGS.map((tag) => {
                  const active = draft.tags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      className={`bl-tag-option is-${tag.severity}${active ? ' is-selected' : ''}`}
                      onClick={() => toggleTag(tag.id)}
                      title={tag.description}
                    >
                      <span className="bl-tag-option-dot" />
                      <span>{tag.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="form-grid">
              <label className="form-field">
                <span className="form-label">事发日期</span>
                <input
                  type="date"
                  className="form-input form-input-mono"
                  value={draft.incidentDate}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, incidentDate: e.target.value }))
                  }
                />
              </label>

              <label className="form-field">
                <span className="form-label">提报人署名（选填）</span>
                <input
                  type="text"
                  className="form-input"
                  maxLength={40}
                  placeholder="群昵称或游戏 ID"
                  value={draft.reporter}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, reporter: e.target.value }))
                  }
                />
              </label>
            </div>

            <label className="form-field">
              <span className="form-label">
                违规经过说明 <span className="required-star">*</span>
              </span>
              <textarea
                className="form-textarea"
                rows={4}
                maxLength={1500}
                placeholder="请尽量写清回合数、房间模式与具体行为（例如：4v4 联机房 T25 丢城后无故强退，拒绝回归重连）"
                value={draft.details}
                onChange={(e) => {
                  setError(null);
                  setDraft((prev) => ({ ...prev, details: e.target.value }));
                }}
              />
            </label>

            <label className="form-field">
              <span className="form-label">证据说明（强烈建议填写）</span>
              <input
                type="text"
                className="form-input"
                maxLength={175}
                placeholder="例如：有游戏内公屏/结算截图，可发群联系管理员核实"
                value={draft.evidenceNote}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, evidenceNote: e.target.value }))
                }
              />
            </label>
          </div>

          {error && (
            <div className="feedback-footer-error">
              <AlertCircleIcon size={15} />
              <span>{error}</span>
            </div>
          )}

          <div className="modal-footer modal-footer-between">
            <button
              type="button"
              className="btn"
              onClick={() => void handleCopyForGroup()}
            >
              {copiedJustNow ? <CheckIcon /> : <CopyIcon />}
              <span>{copiedJustNow ? '已复制模板' : '复制提报模板发群'}</span>
            </button>

            <div className="feedback-footer-actions">
              <button type="button" className="btn" onClick={onClose}>
                取消
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
              >
                {directEndpoint ? <SendIcon /> : <ExternalLinkIcon />}
                <span>
                  {submitting
                    ? '正在提交...'
                    : directEndpoint
                      ? '直接提交待审'
                      : '前往 GitHub 提交'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default BlacklistReportModal;
