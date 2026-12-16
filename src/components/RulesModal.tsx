import React from 'react';
import { BookOpen, X } from 'lucide-react';
import { BoardThemeDefinition, Language } from '../types/ludo';
import { COPY, formatNum } from '../utils/i18n';

interface RulesModalProps {
  open: boolean;
  theme: BoardThemeDefinition;
  lang: Language;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({
  open,
  theme,
  lang,
  onClose,
}) => {
  if (!open) return null;
  const t = COPY[lang];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
    >
      <div
        className="w-full max-w-lg rounded-2xl p-6 shadow-2xl space-y-5"
        style={{
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5" style={{ color: theme.accentBg }} />
            <h2 id="rules-modal-title" className="text-xl font-bold">
              {t.rulesTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="p-2 rounded-lg transition-colors cursor-pointer"
            style={{ color: theme.textMuted }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <ol className="space-y-3 text-sm leading-relaxed">
          {t.rulesList.map((rule, idx) => (
            <li key={idx} className="flex items-start gap-3">
              <span
                className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 tabular-nums"
                style={{
                  backgroundColor: theme.appBg,
                  color: theme.textPrimary,
                  border: `1px solid ${theme.surfaceBorder}`,
                }}
              >
                {formatNum(idx + 1, lang)}
              </span>
              <span style={{ color: theme.textPrimary }}>{rule}</span>
            </li>
          ))}
        </ol>

        <div
          className="pt-3 text-xs"
          style={{
            borderTop: `1px solid ${theme.surfaceBorder}`,
            color: theme.textMuted,
          }}
        >
          {t.keyboardTip}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
            style={{
              backgroundColor: theme.accentBg,
              color: theme.accentText,
            }}
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
};
