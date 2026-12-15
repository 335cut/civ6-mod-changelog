import React, { useEffect, useState } from 'react';
import { CloseIcon, LockIcon, ShieldIcon } from './Icons';

interface AdminLoginModalProps {
  canUnlockOnline: boolean;
  onUnlock: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

/**
 * 管理员权限验证弹窗（通过 React.lazy 按需加载）
 * NOTE: 仅在管理员触发 ?admin=1 或快捷键 Ctrl+Shift+L 时呈现，普通用户界面完全不可见。
 */
const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  canUnlockOnline,
  onUnlock,
  onClose,
}) => {
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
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

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    const result = await onUnlock(passcode);
    setSubmitting(false);
    if (!result.ok) {
      setErrorMessage(result.error ?? '验证失败。');
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-dialog" style={{ maxWidth: '460px' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldIcon size={17} />
            <div>
              <h2 id="admin-login-title">管理员维护入口</h2>
              <p>仅模组维护者可解锁日志编辑、上传对比图与导出同步权限</p>
            </div>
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

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {errorMessage && (
              <div className="error-banner" role="alert">
                {errorMessage}
              </div>
            )}

            {canUnlockOnline ? (
              <>
                <label className="form-field">
                  <span className="form-label">管理员口令</span>
                  <input
                    type="password"
                    className="form-input"
                    value={passcode}
                    onChange={(event) => setPasscode(event.target.value)}
                    placeholder="请输入管理员口令"
                    autoFocus
                    autoComplete="current-password"
                    required
                  />
                </label>
                <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  提示：口令仅在浏览器本地做 SHA-256 摘要比对，当前会话关闭标签页后自动退出；正式面向全群更新仍需通过 GitHub 仓库提交部署。
                </p>
              </>
            ) : (
              <div
                className="notice-bar"
                style={{
                  marginTop: 0,
                  background: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-secondary)',
                }}
              >
                <LockIcon />
                <span>
                  当前线上站点已严格锁定为<strong>只读发布模式</strong>。管理员请在本地运行 <code>npm run dev</code> 维护后推送 GitHub，或在仓库 Secrets 配置 <code>VITE_ADMIN_PASSCODE_HASH</code> 启用线上口令解锁。
                </span>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <span style={{ fontSize: '0.76rem', color: 'var(--text-faint)' }}>
              按 Esc 关闭
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="btn" onClick={onClose}>
                关闭
              </button>
              {canUnlockOnline && (
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting || !passcode.trim()}
                >
                  {submitting ? '校验中...' : '解锁管理员模式'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AdminLoginModal;
