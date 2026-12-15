import React, { useEffect, useState } from 'react';
import { CHANGE_TYPES, MODULE_CATEGORIES } from '../data/mod-metadata';
import type {
  ChangeItem,
  ChangeType,
  LeaderComparison,
  ModuleCategory,
  ReleaseEntry,
} from '../types/changelog';
import {
  createUniqueId,
  getTodayDateString,
  parseBatchDraftLines,
} from '../utils/release-validator';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CloseIcon,
  ImageIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
  UploadIcon,
} from './Icons';

interface ReleaseEditorModalProps {
  /** 传入则进入编辑模式，为 null 时进入新建发布模式 */
  editingRelease: ReleaseEntry | null;
  onSave: (entry: ReleaseEntry) => { ok: boolean; error?: string };
  onClose: () => void;
}

/** 创建一条空白的变更条目草稿 */
function createBlankChangeItem(defaultModule: ModuleCategory): ChangeItem {
  return {
    id: createUniqueId('chg'),
    type: 'balanced',
    module: defaultModule,
    target: '',
    content: '',
  };
}

/** 创建一条空白的领袖对比图草稿 */
function createBlankComparison(): LeaderComparison {
  return {
    id: createUniqueId('cmp'),
    title: '',
    caption: '',
    beforeImage: '',
    afterImage: '',
    beforeLabel: '改动前',
    afterLabel: '改动后',
  };
}

/** 单张本地上传对比图大小限制（1.5MB，避免撑爆浏览器 localStorage） */
const MAX_UPLOAD_IMAGE_BYTES = 1_500_000;

/**
 * 可视化更新日志发布与编辑弹窗
 * NOTE: 通过 React.lazy 按需加载，避免首屏携带表单编辑逻辑。
 */
const ReleaseEditorModal: React.FC<ReleaseEditorModalProps> = ({
  editingRelease,
  onSave,
  onClose,
}) => {
  const isEditing = Boolean(editingRelease);

  const [version, setVersion] = useState(() => editingRelease?.version ?? '');
  const [date, setDate] = useState(
    () => editingRelease?.date ?? getTodayDateString()
  );
  const [module, setModule] = useState<ModuleCategory>(
    () => editingRelease?.module ?? 'all-in-one'
  );
  const [title, setTitle] = useState(() => editingRelease?.title ?? '');
  const [summary, setSummary] = useState(() => editingRelease?.summary ?? '');
  const [isPinned, setIsPinned] = useState(
    () => Boolean(editingRelease?.isPinned)
  );
  const [changes, setChanges] = useState<ChangeItem[]>(() =>
    editingRelease && editingRelease.changes.length > 0
      ? editingRelease.changes.map((item) => ({ ...item }))
      : [createBlankChangeItem('all-in-one')]
  );
  const [comparisons, setComparisons] = useState<LeaderComparison[]>(() =>
    editingRelease?.comparisons
      ? editingRelease.comparisons.map((item) => ({ ...item }))
      : []
  );

  const [showBatchParser, setShowBatchParser] = useState(false);
  const [batchDraft, setBatchDraft] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleUpdateChange = <K extends keyof ChangeItem>(
    itemId: string,
    field: K,
    value: ChangeItem[K]
  ) => {
    setChanges((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, [field]: value } : item))
    );
  };

  const handleAddChange = () => {
    setChanges((prev) => [...prev, createBlankChangeItem(module)]);
  };

  const handleRemoveChange = (itemId: string) => {
    setChanges((prev) => {
      if (prev.length <= 1) {
        return prev;
      }
      return prev.filter((item) => item.id !== itemId);
    });
  };

  const handleMoveChange = (index: number, direction: -1 | 1) => {
    setChanges((prev) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  };

  const handleApplyBatchParse = () => {
    const parsed = parseBatchDraftLines(batchDraft, module);
    if (parsed.length === 0) {
      setErrorMessage('未解析出有效变更行，请检查粘贴内容。');
      return;
    }

    setChanges((prev) => {
      // 若当前仅有一条尚未填写内容的空行，则直接替换之，避免留下多余空白项
      const hasOnlyBlankRow =
        prev.length === 1 && !prev[0].content.trim() && !prev[0].target?.trim();
      return hasOnlyBlankRow ? parsed : [...prev, ...parsed];
    });
    setBatchDraft('');
    setShowBatchParser(false);
    setErrorMessage(null);
  };

  const handleAddComparison = () => {
    setComparisons((prev) => [...prev, createBlankComparison()]);
  };

  const handleUpdateComparison = <K extends keyof LeaderComparison>(
    cmpId: string,
    field: K,
    value: LeaderComparison[K]
  ) => {
    setComparisons((prev) =>
      prev.map((item) => (item.id === cmpId ? { ...item, [field]: value } : item))
    );
  };

  const handleRemoveComparison = (cmpId: string) => {
    setComparisons((prev) => prev.filter((item) => item.id !== cmpId));
  };

  const handleUploadComparisonImage = (
    cmpId: string,
    field: 'beforeImage' | 'afterImage',
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setErrorMessage('仅支持上传 PNG / JPG / WebP / GIF 格式的图片截图。');
      return;
    }
    if (file.size > MAX_UPLOAD_IMAGE_BYTES) {
      setErrorMessage(
        '图片大于 1.5MB，建议先压缩，或直接将图片放入项目 public/images/ 目录后填写 ./images/... 路径。'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleUpdateComparison(cmpId, field, reader.result);
        setErrorMessage(null);
      }
    };
    reader.onerror = () => {
      setErrorMessage('读取本地图片失败，请重试。');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const candidate: ReleaseEntry = {
      id: editingRelease?.id ?? createUniqueId('rel'),
      version,
      date,
      title,
      summary,
      module,
      isPinned,
      changes,
      ...(comparisons.length > 0 ? { comparisons } : {}),
    };

    const result = onSave(candidate);
    if (!result.ok) {
      setErrorMessage(result.error ?? '保存失败，请检查表单字段。');
      return;
    }

    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="release-editor-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <form className="modal-dialog" onSubmit={handleSubmit}>
        <div className="modal-header">
          <div>
            <h2 id="release-editor-title">
              {isEditing ? `编辑版本 · ${editingRelease?.version}` : '发布新版本日志'}
            </h2>
            <p>
              保存后会立即更新页面并缓存至本机浏览器；需要同步给群友时可在「导入 / 导出」导出源码数据。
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
          {errorMessage && (
            <div className="error-banner" role="alert">
              {errorMessage}
            </div>
          )}

          <div className="form-grid">
            <label className="form-field">
              <span className="form-label">版本号 *</span>
              <input
                type="text"
                className="form-input"
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                placeholder="例如：v1.0.1 或 基础 4.87"
                required
              />
            </label>

            <label className="form-field">
              <span className="form-label">发布日期 *</span>
              <input
                type="date"
                className="form-input"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                required
              />
            </label>

            <label className="form-field">
              <span className="form-label">主要模块</span>
              <select
                className="form-select"
                value={module}
                onChange={(event) =>
                  setModule(event.target.value as ModuleCategory)
                }
              >
                {MODULE_CATEGORIES.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="form-field" style={{ justifyContent: 'flex-end' }}>
              <label className="checkbox-row" style={{ height: '36px' }}>
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(event) => setIsPinned(event.target.checked)}
                />
                <span>置顶此版本（优先展示在时间线最上方）</span>
              </label>
            </div>

            <label className="form-field is-full">
              <span className="form-label">版本标题 *</span>
              <input
                type="text"
                className="form-input"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="例如：结社数值热修与地图战略保底优化"
                required
              />
            </label>

            <label className="form-field is-full">
              <span className="form-label">版本摘要（可选）</span>
              <textarea
                className="form-textarea"
                style={{ minHeight: '64px' }}
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                placeholder="一句话概括本次更新重点，便于群友快速扫读"
              />
            </label>
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '10px',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <span className="form-label">变更明细（{changes.length} 条）*</span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowBatchParser((prev) => !prev)}
                >
                  <SparklesIcon size={13} />
                  <span>{showBatchParser ? '收起批量解析' : '批量粘贴草稿'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleAddChange}
                >
                  <PlusIcon size={13} />
                  <span>新增条目</span>
                </button>
              </div>
            </div>

            {showBatchParser && (
              <div className="batch-box" style={{ marginBottom: '12px' }}>
                <span className="form-label">
                  每行一条，支持直接粘贴群聊 / .modinfo 文本（例如「1. 镀金船厂：造价 250锤 -&gt; 230锤」），将自动拆分主体并推断类型
                </span>
                <textarea
                  className="form-textarea"
                  value={batchDraft}
                  onChange={(event) => setBatchDraft(event.target.value)}
                  placeholder={'1. 镀金船厂：基础生产力 +1 -> +2\n2. 修复某文明特色改良描述错字'}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setShowBatchParser(false)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleApplyBatchParse}
                  >
                    一键解析并追加
                  </button>
                </div>
              </div>
            )}

            <div className="editor-changes-list">
              {changes.map((item, index) => (
                <div key={item.id} className="editor-change-card">
                  <div className="editor-change-top">
                    <select
                      className="form-select"
                      value={item.type}
                      aria-label={`第 ${index + 1} 条变更类型`}
                      onChange={(event) =>
                        handleUpdateChange(
                          item.id,
                          'type',
                          event.target.value as ChangeType
                        )
                      }
                    >
                      {CHANGE_TYPES.map((typeMeta) => (
                        <option key={typeMeta.id} value={typeMeta.id}>
                          {typeMeta.label}
                        </option>
                      ))}
                    </select>

                    <select
                      className="form-select"
                      value={item.module}
                      aria-label={`第 ${index + 1} 条所属模块`}
                      onChange={(event) =>
                        handleUpdateChange(
                          item.id,
                          'module',
                          event.target.value as ModuleCategory
                        )
                      }
                    >
                      {MODULE_CATEGORIES.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.shortLabel}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      className="form-input"
                      value={item.target ?? ''}
                      onChange={(event) =>
                        handleUpdateChange(item.id, 'target', event.target.value)
                      }
                      placeholder="影响主体（可选，如：吸血鬼城堡 / 瑞典）"
                    />

                    <div style={{ display: 'flex', gap: '2px' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon-sm"
                        disabled={index === 0}
                        onClick={() => handleMoveChange(index, -1)}
                        title="上移"
                        aria-label="上移此条"
                      >
                        <ArrowUpIcon />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon-sm"
                        disabled={index === changes.length - 1}
                        onClick={() => handleMoveChange(index, 1)}
                        title="下移"
                        aria-label="下移此条"
                      >
                        <ArrowDownIcon />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-icon-sm"
                        disabled={changes.length <= 1}
                        onClick={() => handleRemoveChange(item.id)}
                        title="删除此条"
                        aria-label="删除此条"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </div>

                  <textarea
                    className="form-textarea"
                    style={{ minHeight: '58px' }}
                    value={item.content}
                    onChange={(event) =>
                      handleUpdateChange(item.id, 'content', event.target.value)
                    }
                    placeholder="详细描述改动数值、机制调整或修复现象 *"
                    required
                  />
                </div>
              ))}
            </div>
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '10px',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <span className="form-label">
                领袖前后对比图（可选，当前 {comparisons.length} 组）
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleAddComparison}
              >
                <ImageIcon size={13} />
                <span>添加领袖对比图</span>
              </button>
            </div>

            {comparisons.length > 0 && (
              <div className="editor-changes-list">
                {comparisons.map((cmp, idx) => (
                  <div key={cmp.id} className="editor-change-card">
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.3fr) auto',
                        gap: '8px',
                        alignItems: 'center',
                      }}
                    >
                      <input
                        type="text"
                        className="form-input"
                        value={cmp.title}
                        onChange={(event) =>
                          handleUpdateComparison(cmp.id, 'title', event.target.value)
                        }
                        placeholder={`第 ${idx + 1} 组领袖名（如：亚历山大 · 马其顿）*`}
                        required
                      />
                      <input
                        type="text"
                        className="form-input"
                        value={cmp.caption ?? ''}
                        onChange={(event) =>
                          handleUpdateComparison(cmp.id, 'caption', event.target.value)
                        }
                        placeholder="简要对比说明（可选）"
                      />
                      <button
                        type="button"
                        className="btn btn-danger btn-icon-sm"
                        onClick={() => handleRemoveComparison(cmp.id)}
                        title="删除此组对比图"
                        aria-label="删除此组对比图"
                      >
                        <TrashIcon />
                      </button>
                    </div>

                    <label className="form-field">
                      <span className="editor-cmp-slot-label">
                        展示位置（紧跟在对应文明/领袖更新条目下方）
                      </span>
                      <select
                        className="form-select"
                        value={cmp.afterChangeId ?? ''}
                        onChange={(event) =>
                          handleUpdateComparison(
                            cmp.id,
                            'afterChangeId',
                            event.target.value
                          )
                        }
                      >
                        <option value="">版本卡片底部统一展示（默认）</option>
                        {changes.map((chg, chgIdx) => (
                          <option key={chg.id} value={chg.id}>
                            跟在第 {chgIdx + 1} 条后：
                            {chg.target
                              ? `${chg.target}`
                              : chg.content.slice(0, 24) || '未填写条目'}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="editor-cmp-img-grid">
                      <div className="editor-cmp-slot">
                        <span className="editor-cmp-slot-label">改动前截图 *</span>
                        <div className="editor-cmp-input-row">
                          <input
                            type="text"
                            className="form-input"
                            value={
                              cmp.beforeImage.startsWith('data:')
                                ? '已选择本地截图（Data URL）'
                                : cmp.beforeImage
                            }
                            onChange={(event) =>
                              handleUpdateComparison(
                                cmp.id,
                                'beforeImage',
                                event.target.value
                              )
                            }
                            placeholder="./images/v1.0.2/xxx-before.jpg"
                            required
                          />
                          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                            <UploadIcon size={13} />
                            <span>选图</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              style={{ display: 'none' }}
                              onChange={(event) =>
                                handleUploadComparisonImage(cmp.id, 'beforeImage', event)
                              }
                            />
                          </label>
                        </div>
                        {cmp.beforeImage && (
                          <img
                            src={cmp.beforeImage}
                            alt="改动前预览"
                            className="editor-cmp-thumb"
                          />
                        )}
                      </div>

                      <div className="editor-cmp-slot">
                        <span className="editor-cmp-slot-label">改动后截图 *</span>
                        <div className="editor-cmp-input-row">
                          <input
                            type="text"
                            className="form-input"
                            value={
                              cmp.afterImage.startsWith('data:')
                                ? '已选择本地截图（Data URL）'
                                : cmp.afterImage
                            }
                            onChange={(event) =>
                              handleUpdateComparison(
                                cmp.id,
                                'afterImage',
                                event.target.value
                              )
                            }
                            placeholder="./images/v1.0.2/xxx-after.jpg"
                            required
                          />
                          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                            <UploadIcon size={13} />
                            <span>选图</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              style={{ display: 'none' }}
                              onChange={(event) =>
                                handleUploadComparisonImage(cmp.id, 'afterImage', event)
                              }
                            />
                          </label>
                        </div>
                        {cmp.afterImage && (
                          <img
                            src={cmp.afterImage}
                            alt="改动后预览"
                            className="editor-cmp-thumb"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <span style={{ fontSize: '0.78rem', color: 'var(--text-faint)' }}>
            按 Esc 可快速关闭窗口
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary">
              {isEditing ? '保存修改' : '发布到日志'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

export default ReleaseEditorModal;
