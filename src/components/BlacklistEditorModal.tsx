import React, { useEffect, useState } from 'react';
import { BLACKLIST_TAGS } from '../data/blacklist';
import type { BlacklistEntry, BlacklistTagId } from '../types/blacklist';
import {
  detectPlayerPlatform,
  getTodayIsoDate,
  normalizeNetworkId,
} from '../utils/blacklist-utils';
import { AlertCircleIcon, CloseIcon, ShieldAlertIcon } from './Icons';

interface BlacklistEditorModalProps {
  /** 编辑既有记录时传入；新增时为 null */
  editingEntry: BlacklistEntry | null;
  /** 从查房报告快速点击「拉黑此人」时自动预填目标账号与房间昵称 */
  prefill?: { networkId: string; nickname?: string } | null;
  onSave: (candidate: Partial<BlacklistEntry>) => { ok: boolean; error?: string };
  onClose: () => void;
}

/**
 * 管理员专用：新增 / 编辑黑名单记录弹窗
 */
export const BlacklistEditorModal: React.FC<BlacklistEditorModalProps> = ({
  editingEntry,
  prefill,
  onSave,
  onClose,
}) => {
  const [networkId, setNetworkId] = useState(
    () => editingEntry?.networkId ?? prefill?.networkId ?? ''
  );
  const [aliasesText, setAliasesText] = useState(() => {
    if (editingEntry) {
      return editingEntry.aliases.join(', ');
    }
    return prefill?.nickname ?? '';
  });
  const [selectedTags, setSelectedTags] = useState<BlacklistTagId[]>(
    () => editingEntry?.tags ?? ['leaver']
  );
  const [incidentsCount, setIncidentsCount] = useState<number>(
    () => editingEntry?.incidentsCount ?? 1
  );
  const [reason, setReason] = useState(() => editingEntry?.reason ?? '');
  const [evidenceNote, setEvidenceNote] = useState(
    () => editingEntry?.evidenceNote ?? ''
  );
  const [updatedAt, setUpdatedAt] = useState(
    () => editingEntry?.updatedAt ?? getTodayIsoDate()
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const normalizedPreview = normalizeNetworkId(networkId);
  const detectedPlatform = detectPlayerPlatform(normalizedPreview);

  const toggleTag = (tagId: BlacklistTagId) => {
    setError(null);
    setSelectedTags((prev) =>
      prev.includes(tagId) ? prev.filter((t) => t !== tagId) : [...prev, tagId]
    );
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const aliases = aliasesText
      .split(/[,，、;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const result = onSave({
      id: editingEntry?.id,
      networkId: normalizedPreview,
      aliases,
      tags: selectedTags,
      incidentsCount,
      reason,
      evidenceNote,
      createdAt: editingEntry?.createdAt ?? getTodayIsoDate(),
      updatedAt,
    });

    if (!result.ok) {
      setError(result.error ?? '保存失败，请检查填写内容。');
      return;
    }
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="blacklist-editor-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-panel blacklist-modal">
        <div className="modal-header">
          <div className="modal-title-group">
            <h2 id="blacklist-editor-title" className="modal-title">
              <ShieldAlertIcon size={17} />
              <span>{editingEntry ? '编辑黑名单记录' : '新增黑名单记录'}</span>
            </h2>
            <p className="modal-subtitle">
              保存后会保存在当前浏览器本地草稿中，完成后请点击「导出 / 同步源码」更新到仓库生效。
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

        <form onSubmit={handleSubmit} className="modal-form">
          <div className="modal-body">
            <div className="form-grid">
              <label className="form-field">
                <span className="form-label">
                  SteamID64 / Epic ID <span className="required-star">*</span>
                </span>
                <input
                  type="text"
                  className="form-input form-input-mono"
                  placeholder="17 位 SteamID64 或粘贴 Steam 主页链接"
                  value={networkId}
                  onChange={(e) => {
                    setError(null);
                    setNetworkId(e.target.value);
                  }}
                  autoFocus
                />
                {networkId.trim() && (
                  <span className="form-hint">
                    {detectedPlatform === 'steam'
                      ? `已识别为 Steam 账号：${normalizedPreview}`
                      : detectedPlatform === 'epic'
                        ? `已识别为 Epic 账号：${normalizedPreview}`
                        : '格式待核对：请输入 17 位纯数字 SteamID64 或 32 位 Epic ID'}
                  </span>
                )}
              </label>

              <label className="form-field">
                <span className="form-label">曾用游戏昵称（多个可用逗号分隔）</span>
                <input
                  type="text"
                  className="form-input"
                  placeholder="例如：张三, ZhangSan"
                  value={aliasesText}
                  onChange={(e) => setAliasesText(e.target.value)}
                />
              </label>
            </div>

            <div className="form-field">
              <span className="form-label">
                违规标签（可多选）<span className="required-star">*</span>
              </span>
              <div className="bl-tag-selector-grid">
                {BLACKLIST_TAGS.map((tag) => {
                  const active = selectedTags.includes(tag.id);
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
                <span className="form-label">核实违规次数</span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  className="form-input form-input-mono"
                  value={incidentsCount}
                  onChange={(e) =>
                    setIncidentsCount(Math.max(1, Number(e.target.value) || 1))
                  }
                />
              </label>

              <label className="form-field">
                <span className="form-label">最近更新日期</span>
                <input
                  type="date"
                  className="form-input form-input-mono"
                  value={updatedAt}
                  onChange={(e) => setUpdatedAt(e.target.value)}
                />
              </label>
            </div>

            <label className="form-field">
              <span className="form-label">
                违规事实简述 <span className="required-star">*</span>
              </span>
              <textarea
                className="form-textarea"
                rows={3}
                maxLength={300}
                placeholder="客观描述违规事实，例如：2026-12-16 4v4 对局 T28 劣势无故强退跳车，拒不重连。"
                value={reason}
                onChange={(e) => {
                  setError(null);
                  setReason(e.target.value);
                }}
              />
            </label>

            <label className="form-field">
              <span className="form-label">证据 / 处理备注（选填）</span>
              <input
                type="text"
                className="form-input"
                maxLength={200}
                placeholder="例如：群内已留档截图 / 录像；或备注观察期说明"
                value={evidenceNote}
                onChange={(e) => setEvidenceNote(e.target.value)}
              />
            </label>
          </div>

          {error && (
            <div className="feedback-footer-error">
              <AlertCircleIcon size={15} />
              <span>{error}</span>
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary">
              {editingEntry ? '保存修改' : '确认加入黑名单'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default BlacklistEditorModal;
