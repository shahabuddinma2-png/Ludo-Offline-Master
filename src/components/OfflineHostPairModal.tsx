import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Radio,
  RotateCcw,
  Wifi,
  X,
} from 'lucide-react';
import { BoardThemeDefinition, Language } from '../types/ludo';
import { COPY } from '../utils/i18n';
import { QrCodeBox } from './QrCodeBox';

interface OfflineHostPairModalProps {
  open: boolean;
  theme: BoardThemeDefinition;
  lang: Language;
  rtcStatus: 'idle' | 'waiting' | 'connected' | 'closed';
  offerCode: string;
  pairError: string;
  onGenerateOffer: () => Promise<void>;
  onAcceptAnswer: (answerCode: string) => Promise<void>;
  onOpenRemoteTab: () => void;
  onResetRules: () => void;
  onClose: () => void;
}

export const OfflineHostPairModal: React.FC<OfflineHostPairModalProps> = ({
  open,
  theme,
  lang,
  rtcStatus,
  offerCode,
  pairError,
  onGenerateOffer,
  onAcceptAnswer,
  onOpenRemoteTab,
  onResetRules,
  onClose,
}) => {
  const t = COPY[lang];
  const [answerInput, setAnswerInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedOffer, setCopiedOffer] = useState(false);

  if (!open) return null;

  const handleCopyOffer = async () => {
    if (!offerCode) return;
    try {
      await navigator.clipboard.writeText(offerCode);
      setCopiedOffer(true);
      window.setTimeout(() => setCopiedOffer(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleGenerate = async () => {
    setBusy(true);
    try {
      await onGenerateOffer();
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async () => {
    const trimmed = answerInput.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await onAcceptAnswer(trimmed);
      setAnswerInput('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
        style={{
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Radio className="w-5 h-5 text-emerald-500 shrink-0" />
            <div>
              <h3 className="text-base font-extrabold">{t.pairRemoteHostTitle}</h3>
              <p className="text-xs mt-0.5" style={{ color: theme.textMuted }}>
                {t.pairRemoteHostHint}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg cursor-pointer"
            style={{ backgroundColor: theme.appBg }}
            aria-label={t.closeModalBtn}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
              rtcStatus === 'connected'
                ? 'bg-emerald-500/15 text-emerald-600'
                : 'bg-sky-500/15 text-sky-600'
            }`}
          >
            <Wifi className="w-3.5 h-3.5" />
            {rtcStatus === 'connected'
              ? t.peerConnectedBadge
              : t.localChannelConnectedBadge}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetRules}
              className="px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: theme.appBg,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.resetFairPlayBtn}
            </button>
            <button
              type="button"
              onClick={onOpenRemoteTab}
              className="px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: theme.accentBg,
                color: theme.accentText,
              }}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t.openRemoteControllerTab}
            </button>
          </div>
        </div>

        {/* Cross-Device WebRTC P2P Pairing */}
        <div
          className="rounded-xl p-4 space-y-3"
          style={{
            backgroundColor: theme.appBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGenerate()}
            className="w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: theme.accentBg,
              color: theme.accentText,
            }}
          >
            <Link2 className="w-3.5 h-3.5" />
            {t.createHostPairCodeBtn}
          </button>

          {offerCode && (
            <div className="space-y-3 pt-1">
              <label className="text-xs font-bold block">
                {t.hostOfferCodeLabel}
              </label>
              <div className="flex flex-col sm:flex-row gap-3 items-start">
                <QrCodeBox value={offerCode} size={140} />
                <div className="flex-1 w-full space-y-2">
                  <textarea
                    readOnly
                    rows={3}
                    value={offerCode}
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono outline-none"
                    style={{
                      backgroundColor: theme.surfaceBg,
                      color: theme.textPrimary,
                      border: `1px solid ${theme.surfaceBorder}`,
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyOffer()}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: theme.surfaceBg,
                      border: `1px solid ${theme.surfaceBorder}`,
                    }}
                  >
                    {copiedOffer ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedOffer ? t.copied : t.copyCode}
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t" style={{ borderColor: theme.surfaceBorder }}>
                <label className="text-xs font-bold block">
                  {t.pasteAnswerCodeLabel}
                </label>
                <textarea
                  rows={3}
                  value={answerInput}
                  onChange={(e) => setAnswerInput(e.target.value)}
                  placeholder="LM1:..."
                  className="w-full px-3 py-2 rounded-xl text-xs font-mono outline-none"
                  style={{
                    backgroundColor: theme.surfaceBg,
                    color: theme.textPrimary,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                />
                <button
                  type="button"
                  disabled={busy || !answerInput.trim()}
                  onClick={() => void handleAccept()}
                  className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 bg-emerald-600 text-white"
                >
                  {t.connectPeerBtn}
                </button>
              </div>
            </div>
          )}

          {pairError && (
            <div className="rounded-xl p-2.5 text-xs font-semibold bg-red-500/10 text-red-500 border border-red-500/30">
              {pairError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
