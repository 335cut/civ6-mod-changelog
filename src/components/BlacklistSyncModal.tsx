import React, { useEffect, useMemo, useState } from 'react';
import type { BlacklistImportStrategy } from '../hooks/useBlacklistStore';
import type { BlacklistEntry } from '../types/blacklist';
import {
  formatBlacklistToJson,
  formatBlacklistToTypeScript,
} from '../utils/blacklist-utils';
import { copyTextToClipboard, downloadTextFile } from '../utils/export-formats';
import {
  AlertCircleIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  ResetIcon,
  UploadIcon,
} from './Icons';

interface BlacklistSyncModalProps {
  entries: readonly BlacklistEntry[];
  hasLocalModifications: boolean;
  onImport: (
    jsonText: string,
    strategy: BlacklistImportStrategy
  ) => { ok: boolean; count?: number; error?: string };
  onResetBaseline: () => void;
  onNotify: (message: string) => void;
  onClose: () => void;
}

type SyncTab = 'export-ts' | 'export-json' | 'import';

/**
 * 管理员专用：黑名单源码导出（blacklist.ts）与 JSON 导入/备份同步窗口
 */
export const BlacklistSyncModal: React.FC<BlacklistSyncModalProps> = ({
  entries,
  hasLocalModifications,
  onImport,
  onResetBaseline,
  onNotify,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SyncTab>('export-ts');
  const [importText, setImportText] = useState('');
  const [importStrategy, setImportStrategy] =
    useState<BlacklistImportStrategy>('merge');
  const [importError, setImportError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const tsPreview = useMemo(
    () => formatBlacklistToTypeScript(entries),
    [entries]
  );
  const jsonPreview = useMemo(() => formatBlacklistToJson(entries), [entries]);

  const handleCopy = async (content: string, key: string, label: string) => {
    const ok = await copyTextToClipboard(content);
    if (ok) {
      setCopiedKey(key);
      onNotify(`已复制${label}`);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } else {
      onNotify('复制失败，请手动全选文本框复制');
    }
  };

  const handleImportSubmit = () => {
    setImportError(null);
    if (!importText.trim()) {
      setImportError('请先粘贴要导入的黑名单 JSON 数据（支持举报 Issue 中的 JSON 片段）。');
      return;
    }
    const result = onImport(importText, importStrategy);
    if (!result.ok) {
      setImportError(result.error ?? '导入失败，请检查 JSON 格式。');
      return;
    }
    onNotify(
      importStrategy === 'merge'
        ? `已按账号合并导入 ${result.count ?? 0} 条黑名单记录`
        : `已替换为导入的 ${result.count ?? 0} 条黑名单记录`
    );
    setImportText('');
    setActiveTab('export-ts');
  };

  const handleReset = () => {
    if (
      window.confirm(
        '确定要放弃当前浏览器的本地黑名单改动，恢复为仓库线上基线数据吗？'
      )
    ) {
      onResetBaseline();
      onNotify('已恢复仓库官方黑名单基线');
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="blacklist-sync-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-panel blacklist-modal">
        <div className="modal-header">
          <div className="modal-title-group">
            <h2 id="blacklist-sync-title" className="modal-title">
              黑名单数据同步（方案 A）
            </h2>
            <p className="modal-subtitle">
              当前共 {entries.length} 条记录 · 复制 TS 源码覆盖仓库{' '}
              <code>src/data/blacklist.ts</code> 中的 <code>INITIAL_BLACKLIST</code>{' '}
              并推送即可全网秒级生效。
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

        <div className="modal-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'export-ts'}
            className={`modal-tab-btn${activeTab === 'export-ts' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('export-ts')}
          >
            导出 TS 源码（发布用）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'export-json'}
            className={`modal-tab-btn${activeTab === 'export-json' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('export-json')}
          >
            导出 JSON 备份
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'import'}
            className={`modal-tab-btn${activeTab === 'import' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('import')}
          >
            导入 JSON（审核入库）
          </button>
        </div>

        <div className="modal-body">
          {activeTab === 'export-ts' && (
            <div className="sync-pane">
              <div className="sync-pane-toolbar">
                <span className="form-hint">
                  替换 <code>src/data/blacklist.ts</code> 中的{' '}
                  <code>export const INITIAL_BLACKLIST</code> 片段后提交 GitHub。
                </span>
                <div className="sync-pane-actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() =>
                      void handleCopy(tsPreview, 'ts', 'blacklist.ts 源码片段')
                    }
                  >
                    {copiedKey === 'ts' ? <CheckIcon /> : <CopyIcon />}
                    <span>{copiedKey === 'ts' ? '已复制' : '复制 TS 源码'}</span>
                  </button>
                </div>
              </div>
              <textarea
                className="form-textarea form-input-mono sync-code-area"
                rows={12}
                readOnly
                value={tsPreview}
              />
            </div>
          )}

          {activeTab === 'export-json' && (
            <div className="sync-pane">
              <div className="sync-pane-toolbar">
                <span className="form-hint">标准 JSON 格式，便于存档备份或跨设备同步。</span>
                <div className="sync-pane-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      void handleCopy(jsonPreview, 'json', '黑名单 JSON')
                    }
                  >
                    {copiedKey === 'json' ? <CheckIcon /> : <CopyIcon />}
                    <span>{copiedKey === 'json' ? '已复制' : '复制 JSON'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      downloadTextFile(
                        `teampvp-blacklist-${new Date().toISOString().slice(0, 10)}.json`,
                        jsonPreview,
                        'application/json;charset=utf-8'
                      );
                      onNotify('已下载黑名单 JSON 备份文件');
                    }}
                  >
                    <DownloadIcon />
                    <span>下载文件</span>
                  </button>
                </div>
              </div>
              <textarea
                className="form-textarea form-input-mono sync-code-area"
                rows={12}
                readOnly
                value={jsonPreview}
              />
            </div>
          )}

          {activeTab === 'import' && (
            <div className="sync-pane">
              <div className="form-hint">
                可直接粘贴玩家在 GitHub 举报单中生成的 JSON 片段数组，快速审核入库。
              </div>
              <div className="bl-import-strategy-row">
                <label className="bl-radio-chip">
                  <input
                    type="radio"
                    name="bl-import-strategy"
                    checked={importStrategy === 'merge'}
                    onChange={() => setImportStrategy('merge')}
                  />
                  <span>按账号合并（推荐，保留已有记录并去重合并标签）</span>
                </label>
                <label className="bl-radio-chip">
                  <input
                    type="radio"
                    name="bl-import-strategy"
                    checked={importStrategy === 'replace'}
                    onChange={() => setImportStrategy('replace')}
                  />
                  <span>覆盖全部（完全替换为导入数据）</span>
                </label>
              </div>
              <textarea
                className="form-textarea form-input-mono sync-code-area"
                rows={10}
                placeholder='粘贴 JSON 数组，例如：[{"networkId":"76561198...","tags":["leaver"],"reason":"..."}]'
                value={importText}
                onChange={(e) => {
                  setImportError(null);
                  setImportText(e.target.value);
                }}
              />
              {importError && (
                <div className="bl-inline-error">
                  <AlertCircleIcon size={14} />
                  <span>{importError}</span>
                </div>
              )}
              <div className="sync-pane-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleImportSubmit}
                >
                  <UploadIcon />
                  <span>执行导入</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer modal-footer-between">
          <div>
            {hasLocalModifications && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleReset}
              >
                <ResetIcon />
                <span>放弃本地草稿并恢复线上基线</span>
              </button>
            )}
          </div>
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};

export default BlacklistSyncModal;
