import React, { useMemo } from 'react';

interface HighlightTextProps {
  text: string;
  query: string;
}

/** 转义正则特殊字符，避免用户输入括号或加号导致正则报错 */
function escapeRegExp(source: string): string {
  return source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 纯 React 安全关键词高亮组件
 * NOTE: 通过字符串切分渲染 React 节点，绝不使用 dangerouslySetInnerHTML，彻底杜绝 XSS 风险。
 */
export const HighlightText: React.FC<HighlightTextProps> = React.memo(
  ({ text, query }) => {
    const trimmed = query.trim();

    const parts = useMemo(() => {
      if (!trimmed) {
        return null;
      }
      const regex = new RegExp(`(${escapeRegExp(trimmed)})`, 'gi');
      return text.split(regex);
    }, [text, trimmed]);

    if (!parts) {
      return <>{text}</>;
    }

    const lowerQuery = trimmed.toLowerCase();

    return (
      <>
        {parts.map((part, index) =>
          part.toLowerCase() === lowerQuery ? (
            <mark key={`${index}-${part}`} className="search-highlight">
              {part}
            </mark>
          ) : (
            <React.Fragment key={`${index}-${part}`}>{part}</React.Fragment>
          )
        )}
      </>
    );
  }
);

HighlightText.displayName = 'HighlightText';
