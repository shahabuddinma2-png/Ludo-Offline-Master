import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  Copy,
  Crown,
  Dices,
  Link2,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
  Wifi,
} from 'lucide-react';
import { COLOR_LABELS } from '../constants/board';
import {
  BoardThemeDefinition,
  Language,
  MatchState,
  OfflineRemoteCommand,
  OfflineRemoteControlState,
  OfflineRemoteHostPacket,
  PlayerColor,
  TokenStyleId,
} from '../types/ludo';
import { getControllingTokenColor, getLegalTokenIds } from '../utils/engine';
import { COPY, formatNum } from '../utils/i18n';
import {
  OFFLINE_REMOTE_CHANNEL_NAME,
  RemoteRtcSession,
  createEmptyOfflineRemoteControl,
  joinHostRtcSession,
} from '../utils/offlineRemote';
import { LudoBoard } from './LudoBoard';
import { QrCodeBox } from './QrCodeBox';

interface OfflineRemotePanelProps {
  theme: BoardThemeDefinition;
  tokenStyle: TokenStyleId;
  lang: Language;
  onExitRemote: () => void;
}

function formatStepLabel(step: number, lang: Language): string {
  const t = COPY[lang];
  if (step < 0) return t.tokenStepHomeYard;
  if (step >= 56) return t.tokenStepHomeFinish;
  return `${t.tokenStepTrack} ${formatNum(step, lang)}`;
}

export const OfflineRemotePanel: React.FC<OfflineRemotePanelProps> = ({
  theme,
  tokenStyle,
  lang,
  onExitRemote,
}) => {
  const t = COPY[lang];

  const [remoteMatch, setRemoteMatch] = useState<MatchState | null>(null);
  const [controlState, setControlState] = useState<OfflineRemoteControlState>(() =>
    createEmptyOfflineRemoteControl()
  );
  const [localLinked, setLocalLinked] = useState(false);
  const [rtcStatus, setRtcStatus] = useState<'idle' | 'connecting' | 'connected' | 'closed'>('idle');
  const [offerInput, setOfferInput] = useState('');
  const [answerCode, setAnswerCode] = useState('');
  const [pairBusy, setPairBusy] = useState(false);
  const [pairError, setPairError] = useState('');
  const [copiedAnswer, setCopiedAnswer] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [showPairing, setShowPairing] = useState(true);

  const bcRef = useRef<BroadcastChannel | null>(null);
  const rtcSessionRef = useRef<RemoteRtcSession | null>(null);
  const seqCounterRef = useRef<number>(Date.now());

  const flashFeedback = useCallback((msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 2000);
  }, []);

  const handleIncomingPacket = useCallback((packet: OfflineRemoteHostPacket) => {
    if (packet.type === 'STATE_SNAPSHOT') {
      setRemoteMatch(packet.match);
      setControlState(packet.control);
    } else if (packet.type === 'COMMAND_ACK' && packet.note) {
      flashFeedback(packet.note);
    }
  }, [flashFeedback]);

  const sendCommand = useCallback(
    (cmd: OfflineRemoteCommand) => {
      let sent = false;
      if (rtcSessionRef.current && rtcSessionRef.current.sendCommand(cmd)) {
        sent = true;
      }
      if (bcRef.current) {
        try {
          bcRef.current.postMessage(cmd);
          sent = true;
        } catch {
          // ignore
        }
      }
      if (!sent) {
        setPairError(t.waitingPeerBadge);
      }
    },
    [t.waitingPeerBadge]
  );

  // Local BroadcastChannel auto-link (same browser / second tab)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(OFFLINE_REMOTE_CHANNEL_NAME);
    bcRef.current = ch;

    ch.onmessage = (ev: MessageEvent<OfflineRemoteHostPacket>) => {
      const pkt = ev.data;
      if (!pkt || typeof pkt.type !== 'string') return;
      if (pkt.type === 'STATE_SNAPSHOT' || pkt.type === 'COMMAND_ACK') {
        setLocalLinked(true);
        handleIncomingPacket(pkt);
      }
    };

    try {
      ch.postMessage({
        type: 'REQUEST_SYNC',
        id: `sync_${Date.now()}`,
      } satisfies OfflineRemoteCommand);
    } catch {
      // ignore
    }

    return () => {
      ch.close();
      if (bcRef.current === ch) {
        bcRef.current = null;
      }
    };
  }, [handleIncomingPacket]);

  useEffect(() => {
    return () => {
      rtcSessionRef.current?.close();
      rtcSessionRef.current = null;
    };
  }, []);

  const handleGenerateAnswer = async () => {
    const trimmed = offerInput.trim();
    if (!trimmed) return;
    setPairError('');
    setPairBusy(true);
    try {
      rtcSessionRef.current?.close();
      const session = await joinHostRtcSession(trimmed, {
        onPacket: (pkt) => {
          handleIncomingPacket(pkt);
        },
        onStatusChange: (status) => {
          setRtcStatus(status);
          if (status === 'connected') {
            setShowPairing(false);
            session.sendCommand({
              type: 'REQUEST_SYNC',
              id: `sync_${Date.now()}`,
            });
          }
        },
      });
      rtcSessionRef.current = session;
      setAnswerCode(session.answerCode);
      setRtcStatus('connecting');
    } catch (err) {
      setPairError(
        `${t.pairingErrorPrefix} ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setPairBusy(false);
    }
  };

  const handleCopyAnswer = async () => {
    if (!answerCode) return;
    try {
      await navigator.clipboard.writeText(answerCode);
      setCopiedAnswer(true);
      window.setTimeout(() => setCopiedAnswer(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const nextCommandId = () => `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const handleForceDice = (color: PlayerColor, value: number) => {
    seqCounterRef.current += 1;
    sendCommand({
      type: 'FORCE_DICE',
      id: nextCommandId(),
      color,
      value,
      seq: seqCounterRef.current,
    });
    flashFeedback(`${COLOR_LABELS[color][lang]} → 🎲 ${formatNum(value, lang)}`);
  };

  const handleToggleRule = (
    color: PlayerColor,
    patch: { blockSixes?: boolean; boostSixes?: boolean; makeWinner?: boolean }
  ) => {
    sendCommand({
      type: 'SET_PLAYER_RULE',
      id: nextCommandId(),
      color,
      patch,
    });
    flashFeedback(t.controlSavedMsg);
  };

  const handleToggleBlock = (color: PlayerColor, blocked: boolean) => {
    sendCommand({
      type: 'BLOCK_PLAYER',
      id: nextCommandId(),
      color,
      blocked,
    });
    flashFeedback(
      `${COLOR_LABELS[color][lang]} ${blocked ? t.playerBlockedBadge : t.unblockPlayerMatchBtn}`
    );
  };

  const handleDeclareWinner = (color: PlayerColor) => {
    sendCommand({
      type: 'DECLARE_WINNER',
      id: nextCommandId(),
      color,
    });
    flashFeedback(`${COLOR_LABELS[color][lang]} 🏆`);
  };

  const handleResetRules = () => {
    sendCommand({
      type: 'RESET_RULES',
      id: nextCommandId(),
    });
    flashFeedback(t.resetFairPlayBtn);
  };

  const isConnected = rtcStatus === 'connected' || localLinked;

  // Compute synchronized board helpers via the exact shared Ludo engine
  const activeColor = remoteMatch
    ? remoteMatch.activeOrder[remoteMatch.currentTurnIndex] ?? null
    : null;
  const controllingTokenColor =
    remoteMatch && activeColor
      ? getControllingTokenColor(remoteMatch.tokens, activeColor, remoteMatch.teamMode)
      : null;
  const legalTokenIds = useMemo(() => {
    if (!remoteMatch || !controllingTokenColor || remoteMatch.diceValue === null) {
      return [];
    }
    if (remoteMatch.phase !== 'WAIT_MOVE') return [];
    return getLegalTokenIds(
      remoteMatch.tokens,
      controllingTokenColor,
      remoteMatch.diceValue
    );
  }, [remoteMatch, controllingTokenColor]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Header Banner */}
      <div
        className="rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3"
        style={{
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
        }}
      >
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={onExitRemote}
            className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            style={{
              backgroundColor: theme.appBg,
              color: theme.textPrimary,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.backToMainGameBtn}
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Radio className="w-4 h-4 text-emerald-500 shrink-0" />
              <h2 className="text-base sm:text-lg font-extrabold" style={{ color: theme.textPrimary }}>
                {t.offlineRemoteTitle}
              </h2>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold inline-flex items-center gap-1 ${
                  isConnected
                    ? 'bg-emerald-500/15 text-emerald-600'
                    : 'bg-amber-500/15 text-amber-600'
                }`}
              >
                <Wifi className="w-3 h-3" />
                {rtcStatus === 'connected'
                  ? t.peerConnectedBadge
                  : localLinked
                    ? t.localChannelConnectedBadge
                    : t.waitingPeerBadge}
              </span>
            </div>
            <p className="text-xs mt-1" style={{ color: theme.textMuted }}>
              {t.offlineRemoteSubtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {feedback && (
            <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500/15 text-emerald-600">
              {feedback}
            </span>
          )}
          <button
            type="button"
            onClick={() =>
              sendCommand({ type: 'REQUEST_SYNC', id: nextCommandId() })
            }
            className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: theme.appBg,
              color: theme.textPrimary,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t.syncNowBtn}
          </button>
          <button
            type="button"
            onClick={() => setShowPairing((v) => !v)}
            className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: theme.accentBg,
              color: theme.accentText,
            }}
          >
            <Link2 className="w-3.5 h-3.5" />
            P2P
          </button>
        </div>
      </div>

      {/* P2P Pairing Card */}
      {showPairing && (
        <div
          className="rounded-2xl p-4 sm:p-5 space-y-4"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <div
            className="text-xs px-3 py-2 rounded-xl font-medium"
            style={{
              backgroundColor: theme.appBg,
              color: theme.textMuted,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            {t.localConnectHint}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label
                className="text-xs font-bold block"
                style={{ color: theme.textPrimary }}
              >
                {t.remoteOfferInputLabel}
              </label>
              <textarea
                rows={3}
                value={offerInput}
                onChange={(e) => setOfferInput(e.target.value)}
                placeholder="LM1:..."
                className="w-full px-3 py-2 rounded-xl text-xs font-mono outline-none"
                style={{
                  backgroundColor: theme.appBg,
                  color: theme.textPrimary,
                  border: `1px solid ${theme.surfaceBorder}`,
                }}
              />
              <button
                type="button"
                disabled={pairBusy || !offerInput.trim()}
                onClick={() => void handleGenerateAnswer()}
                className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: theme.accentBg,
                  color: theme.accentText,
                }}
              >
                {t.generateResponseBtn}
              </button>
            </div>

            {answerCode && (
              <div className="space-y-2">
                <label
                  className="text-xs font-bold block"
                  style={{ color: theme.textPrimary }}
                >
                  {t.remoteResponseCodeLabel}
                </label>
                <div className="flex flex-col sm:flex-row gap-3 items-start">
                  <QrCodeBox value={answerCode} size={140} />
                  <div className="flex-1 w-full space-y-2">
                    <textarea
                      readOnly
                      rows={3}
                      value={answerCode}
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono outline-none"
                      style={{
                        backgroundColor: theme.appBg,
                        color: theme.textPrimary,
                        border: `1px solid ${theme.surfaceBorder}`,
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyAnswer()}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      style={{
                        backgroundColor: theme.appBg,
                        color: theme.textPrimary,
                        border: `1px solid ${theme.surfaceBorder}`,
                      }}
                    >
                      {copiedAnswer ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedAnswer ? t.copied : t.copyCode}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {pairError && (
            <div className="rounded-xl p-2.5 text-xs font-semibold bg-red-500/10 text-red-500 border border-red-500/30">
              {pairError}
            </div>
          )}
        </div>
      )}

      {/* Synchronized Board & Actionable Controls */}
      {!remoteMatch ? (
        <div
          className="rounded-2xl p-8 text-center space-y-2"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <Dices className="w-8 h-8 mx-auto opacity-60" style={{ color: theme.textMuted }} />
          <p className="text-sm font-semibold" style={{ color: theme.textMuted }}>
            {t.noOfflineMatchActive}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,440px)_1fr] gap-5 items-start">
          {/* Synchronized Board Preview */}
          <div
            className="rounded-2xl p-4 space-y-3"
            style={{
              backgroundColor: theme.surfaceBg,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
              <span className="font-bold inline-flex items-center gap-1.5" style={{ color: theme.textPrimary }}>
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                {t.liveBoardPreviewTitle}
              </span>
              {activeColor && (
                <span
                  className="px-2 py-0.5 rounded-md font-bold"
                  style={{
                    backgroundColor: theme.colors[activeColor].softBg,
                    color: theme.colors[activeColor].main,
                  }}
                >
                  {t.activeTurnBadge}: {COLOR_LABELS[activeColor][lang]}
                </span>
              )}
            </div>

            <div className="max-w-[400px] mx-auto">
              <LudoBoard
                theme={theme}
                tokenStyle={tokenStyle}
                players={remoteMatch.players}
                tokens={remoteMatch.tokens}
                activeColor={activeColor ?? remoteMatch.activeOrder[0] ?? 'red'}
                controllingTokenColor={
                  controllingTokenColor ??
                  activeColor ??
                  remoteMatch.activeOrder[0] ??
                  'red'
                }
                legalTokenIds={legalTokenIds}
                canSelectToken={false}
                hoppingTokenKey={null}
                fastAnimations
                captureBursts={[]}
                onSelectToken={() => {}}
              />
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-2 rounded-xl"
              style={{
                backgroundColor: theme.appBg,
                color: theme.textMuted,
              }}
            >
              <span>
                {t.turnsLabel}: <strong style={{ color: theme.textPrimary }}>{formatNum(remoteMatch.turnCount, lang)}</strong>
              </span>
              <span>
                {t.lastDiceRolledLabel}:{' '}
                <strong style={{ color: theme.textPrimary }}>
                  {remoteMatch.diceValue ? formatNum(remoteMatch.diceValue, lang) : '—'}
                </strong>
              </span>
              {remoteMatch.lastEventText && (
                <span className="font-semibold" style={{ color: theme.textPrimary }}>
                  {remoteMatch.lastEventText}
                </span>
              )}
            </div>
          </div>

          {/* Actionable State Manipulation Deck */}
          <div
            className="rounded-2xl p-4 sm:p-5 space-y-4"
            style={{
              backgroundColor: theme.surfaceBg,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Dices className="w-5 h-5 text-sky-500" />
                <h3 className="text-base font-extrabold" style={{ color: theme.textPrimary }}>
                  {t.remoteControlTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleResetRules}
                className="px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: theme.appBg,
                  color: theme.textPrimary,
                  border: `1px solid ${theme.surfaceBorder}`,
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t.resetFairPlayBtn}
              </button>
            </div>

            <div className="space-y-3">
              {remoteMatch.activeOrder.map((color) => {
                const player = remoteMatch.players.find((p) => p.color === color);
                const visualColor = player?.tokenColor ?? color;
                const palette = theme.colors[visualColor];
                const rule = controlState.rulesByColor[color] ?? {};
                const consumedSeq = controlState.consumedSeqByColor[color] ?? 0;
                const hasPendingForced =
                  typeof rule.nextDice === 'number' &&
                  (rule.nextDiceSeq ?? 0) > consumedSeq;
                const isBlocked = rule.blocked === true;
                const isMakeWinner = rule.makeWinner === true;
                const isWinnerAlready = remoteMatch.winners.includes(color);

                return (
                  <div
                    key={color}
                    className="rounded-xl p-3.5 space-y-3"
                    style={{
                      backgroundColor: theme.appBg,
                      border: `1px solid ${
                        isBlocked
                          ? 'rgba(239,68,68,0.45)'
                          : isMakeWinner
                            ? 'rgba(245,158,11,0.5)'
                            : theme.surfaceBorder
                      }`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: palette.main }}
                        />
                        <span className="font-bold text-sm truncate" style={{ color: theme.textPrimary }}>
                          {player?.name || COLOR_LABELS[color][lang]}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase"
                          style={{
                            backgroundColor: theme.surfaceBg,
                            color: theme.textMuted,
                          }}
                        >
                          {player?.control === 'ai' ? 'AI' : 'Human'}
                        </span>
                        {isBlocked && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-red-500/15 text-red-500">
                            {t.playerBlockedBadge}
                          </span>
                        )}
                        {isMakeWinner && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-600 inline-flex items-center gap-1">
                            <Crown className="w-3 h-3" />
                            {t.winnerLockedBadge}
                          </span>
                        )}
                        {isWinnerAlready && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-600">
                            🏆
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {remoteMatch.tokens[color].map((tk) => (
                          <span
                            key={tk.id}
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                            style={{
                              backgroundColor: theme.surfaceBg,
                              color: theme.textMuted,
                            }}
                          >
                            #{formatNum(tk.id + 1, lang)}: {formatStepLabel(tk.step, lang)}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Force Next Dice (1-6) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold" style={{ color: theme.textMuted }}>
                          {t.presetNextDiceLabel}
                        </span>
                        {hasPendingForced && (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-sky-500/15 text-sky-600">
                            🎲 {formatNum(rule.nextDice!, lang)}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-6 gap-1.5">
                        {[1, 2, 3, 4, 5, 6].map((face) => {
                          const active = hasPendingForced && rule.nextDice === face;
                          return (
                            <button
                              key={face}
                              type="button"
                              onClick={() => handleForceDice(color, face)}
                              className="py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-all"
                              style={{
                                backgroundColor: active ? theme.accentBg : theme.surfaceBg,
                                color: active ? theme.accentText : theme.textPrimary,
                                border: `1px solid ${theme.surfaceBorder}`,
                              }}
                            >
                              {formatNum(face, lang)}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Sixes Rules + Block Player + Winner Override */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleRule(color, {
                            blockSixes: false,
                            boostSixes: false,
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer"
                        style={{
                          backgroundColor:
                            !rule.blockSixes && !rule.boostSixes
                              ? theme.accentBg
                              : theme.surfaceBg,
                          color:
                            !rule.blockSixes && !rule.boostSixes
                              ? theme.accentText
                              : theme.textPrimary,
                          border: `1px solid ${theme.surfaceBorder}`,
                        }}
                      >
                        {t.sixNormalLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleRule(color, {
                            boostSixes: true,
                            blockSixes: false,
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                          rule.boostSixes
                            ? 'bg-emerald-600 text-white'
                            : 'bg-emerald-500/10 text-emerald-600'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        {t.sixBoostLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleRule(color, {
                            blockSixes: true,
                            boostSixes: false,
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                          rule.blockSixes
                            ? 'bg-rose-600 text-white'
                            : 'bg-rose-500/10 text-rose-500'
                        }`}
                      >
                        <Ban className="w-3 h-3" />
                        {t.sixBlockLabel}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleToggleRule(color, { makeWinner: !isMakeWinner })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                          isMakeWinner
                            ? 'bg-amber-500 text-white'
                            : 'bg-amber-500/15 text-amber-600'
                        }`}
                      >
                        <Crown className="w-3 h-3" />
                        {t.makeWinnerBtn}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleBlock(color, !isBlocked)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                          isBlocked
                            ? 'bg-red-600 text-white'
                            : 'bg-red-500/10 text-red-500'
                        }`}
                      >
                        <Ban className="w-3 h-3" />
                        {isBlocked ? t.unblockPlayerMatchBtn : t.blockPlayerMatchBtn}
                      </button>

                      <button
                        type="button"
                        disabled={remoteMatch.phase === 'GAME_OVER'}
                        onClick={() => handleDeclareWinner(color)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50 bg-indigo-600 text-white inline-flex items-center gap-1 ml-auto"
                      >
                        <Trophy className="w-3 h-3" />
                        {t.declareWinnerNowBtn}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
