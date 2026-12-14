import React from 'react';
import { CheckIcon } from './Icons';

interface ToastNoticeProps {
  message: string | null;
}

/**
 * 轻量悬浮提示条，用于反馈复制、保存与导入导出结果
 */
export const ToastNotice: React.FC<ToastNoticeProps> = ({ message }) => {
  if (!message) {
    return null;
  }

  return (
    <div className="toast-container" role="status" aria-live="polite">
      <CheckIcon size={15} />
      <span>{message}</span>
    </div>
  );
};
