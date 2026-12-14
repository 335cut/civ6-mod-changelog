import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ImportStrategy } from '../hooks/useReleaseStore';
import type { ExportFormat, ReleaseEntry } from '../types/changelog';
import {
  buildExportPayload,
  copyTextToClipboard,
  downloadTextFile,
} from '../utils/export-formats';
import {
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  ResetIcon,
  UploadIcon,
} from './Icons';

interface ImportExportModalProps {
  releases: readonly ReleaseEntry[];
  hasLocalModifications: boolean;
  onImport: (
    jsonText: string,
    strategy: ImportStrategy
  ) => { ok: boolean; count?: number; error?: string };
  onResetBaseline: () => void;
  onNotify: (message: string) => void;
  onClose: () => void;
}

const EXPORT_FORMAT_OPTIONS: ReadonlyArray<{ id: ExportFormat; label: string }> = [
  { id: 'bbcode', label: 'Steam BBCode' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'typescript', label: '源码同步 (TS)' },
  { id: 'json', label: 'JSON 备份' },
];

/**
 * 导入 / 导出与静态部署同步面板
 * NOTE: 通过 React.lazy 按需加载；支持导出 JSON、TS 源码、Markdown 与 Steam BBCode，以及校验后导入。
 */
const ImportExportModal: React.FC<ImportExportModalProps> = ({
  releases,
  hasLocalModifications,
  onImport,
  onResetBaseline,
  onNotify,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'export' | 'import'>('export');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('bbcode');
  const [importText, setImportText] = useState('');
  const [importStrategy, setImportStrategy] = useState<ImportStrategy>('merge');
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const exportPayload = useMemo(
    () => buildExportPayload(releases, exportFormat),
    [exportFormat, releases]
  );

  const handleCopyExport = async () => {
    const ok = await copyTextToClipboard(exportPayload.content);
    if (ok) {
      onNotify(`已复制「${exportPayload.label}」到剪贴板`);
    }
  };

  const handleDownloadExport = () => {
    downloadTextFile(
      exportPayload.content,
      exportPayload.filename,
      exportPayload.mimeType
    );
    onNotify(`已下载 ${exportPayload.filename}`);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setImportText(content);
      setImportError(null);
    };
    reader.onerror = () => {
      setImportError('读取文件失败，请确认文件为 UTF-8 编码的 JSON 文本。');
    };
    reader.readAsText(file, 'utf-8');
    event.target.value = '';
  };

  const handleRunImport = () => {
    setImportError(null);
    const result = onImport(importText, importStrategy);
    if (!result.ok) {
      setImportError(result.error ?? '导入失败。');
      return;
    }
    onNotify(
      `导入成功：已${importStrategy === 'replace' ? '覆盖' : '合并'} ${result.count ?? 0} 个版本记录`
    );
    onClose();
  };

  const handleConfirmReset = () => {
    onResetBaseline();
    setConfirmReset(false);
    onNotify('已恢复为网站内置的初始更新日志基线');
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-export-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-dialog">
        <div className="modal-header">
          <div>
            <h2 id="import-export-title">数据导入 / 导出与发布同步</h2>
            <p>
              一键导出 Steam 创意工坊更新说明、Markdown 文档、JSON 备份，或导出源码文件直接提交部署。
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

        <div className="modal-body">
          <div className="tabs-bar" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'export'}
              className={`tab-btn ${activeTab === 'export' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('export')}
            >
              导出更新日志
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'import'}
              className={`tab-btn ${activeTab === 'import' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('import')}
            >
              导入 JSON / 重置数据
            </button>
          </div>

          {activeTab === 'export' ? (
            <>
              <div className="pill-group" role="group" aria-label="选择导出格式">
                {EXPORT_FORMAT_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={`filter-pill ${exportFormat === option.id ? 'is-active' : ''}`}
                    onClick={() => setExportFormat(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              {exportFormat === 'typescript' && (
                <div
                  className="notice-bar"
                  style={{
                    marginTop: 0,
                    background: 'var(--accent-soft)',
                    borderColor: 'var(--accent-border)',
                    color: 'var(--accent-text)',
                  }}
                >
                  <span>
                    发布给全群查看：下载下方 <strong>initial-releases.ts</strong>{' '}
                    并覆盖项目中的 <code>src/data/initial-releases.ts</code>，提交到 GitHub / Vercel 后即全员同步生效。
                  </span>
                </div>
              )}

              <textarea
                className="code-preview"
                readOnly
                value={exportPayload.content}
                aria-label="导出内容预览"
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn" onClick={handleCopyExport}>
                  <CopyIcon />
                  <span>复制内容</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleDownloadExport}
                >
                  <DownloadIcon />
                  <span>下载 {exportPayload.filename}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              {importError && (
                <div className="error-banner" role="alert">
                  {importError}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                  <label className="checkbox-row">
                    <input
                      type="radio"
                      name="import-strategy"
                      checked={importStrategy === 'merge'}
                      onChange={() => setImportStrategy('merge')}
                    />
                    <span>按版本合并（保留已有其他版本）</span>
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="radio"
                      name="import-strategy"
                      checked={importStrategy === 'replace'}
                      onChange={() => setImportStrategy('replace')}
                    />
                    <span>覆盖全部版本</span>
                  </label>
                </div>

                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={handleFileChange}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <UploadIcon size={13} />
                    <span>选择 JSON 文件</span>
                  </button>
                </div>
              </div>

              <textarea
                className="code-preview"
                value={importText}
                onChange={(event) => {
                  setImportText(event.target.value);
                  setImportError(null);
                }}
                placeholder="在此粘贴通过本工具导出的 JSON 备份内容，或点击右上角选择本地 .json 文件..."
                aria-label="导入 JSON 文本框"
              />

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  {hasLocalModifications &&
                    (confirmReset ? (
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.8rem', color: 'var(--danger)' }}>
                          确定清除本地编辑并还原内置日志？
                        </span>
                        <button
                          type="button"
                          className="btn btn-danger-solid btn-sm"
                          onClick={handleConfirmReset}
                        >
                          确认还原
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setConfirmReset(false)}
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => setConfirmReset(true)}
                      >
                        <ResetIcon size={13} />
                        <span>还原内置初始日志</span>
                      </button>
                    ))}
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!importText.trim()}
                  onClick={handleRunImport}
                >
                  校验并导入
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ImportExportModal;
