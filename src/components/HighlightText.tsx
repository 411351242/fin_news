import React from 'react';

interface HighlightTextProps {
  text: string;
  terms: string[];
  className?: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const HighlightText: React.FC<HighlightTextProps> = ({ text, terms, className }) => {
  const uniqueTerms = Array.from(
    new Map(
      terms
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => [t.toLowerCase(), t]),
    ).values(),
  ).sort((a, b) => b.length - a.length);

  if (uniqueTerms.length === 0 || !text) {
    return <span className={className}>{text}</span>;
  }

  const regex = new RegExp(`(${uniqueTerms.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(regex);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        const isMatch = uniqueTerms.some(
          (term) => part.toLowerCase() === term.toLowerCase(),
        );
        if (isMatch) {
          return (
            <mark
              key={idx}
              className="rounded-[3px] px-0.5 font-bold"
              style={{
                backgroundColor: 'var(--secondary-container)',
                color: 'var(--on-secondary-container)',
              }}
            >
              {part}
            </mark>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
};

export function sanitizeExternalHref(rawUrl: string | undefined | null): string {
  if (!rawUrl) return '#';
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}
