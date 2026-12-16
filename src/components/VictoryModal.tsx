import React from 'react';
import { Award, Play, RotateCcw, Trophy } from 'lucide-react';
import { getSeatVisualColor } from '../constants/board';
import { BoardThemeDefinition, Language, MatchState } from '../types/ludo';
import { getPlayerTeam } from '../utils/engine';
import { COPY, formatNum } from '../utils/i18n';

interface VictoryModalProps {
  open: boolean;
  match: MatchState;
  theme: BoardThemeDefinition;
  lang: Language;
  canContinueForPlaces: boolean;
  onContinueMatch: () => void;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
}

const CONFETTI_COLORS = ['#EF4444', '#10B981', '#F59E0B', '#3B82F6', '#EC4899'];

export const VictoryModal: React.FC<VictoryModalProps> = ({
  open,
  match,
  theme,
  lang,
  canContinueForPlaces,
  onContinueMatch,
  onPlayAgain,
  onBackToLobby,
}) => {
  if (!open || (match.winners.length === 0 && !match.winningTeam)) return null;
  const t = COPY[lang];

  const isTeamWin = match.teamMode && match.winningTeam !== null;
  const winningTeamPlayers = isTeamWin
    ? match.players.filter((p) => p.active && getPlayerTeam(p.color) === match.winningTeam)
    : [];

  const championColor = isTeamWin
    ? winningTeamPlayers[0]?.color ?? match.activeOrder[0]
    : match.winners[0];
  const championPlayer = match.players.find((p) => p.color === championColor)!;
  const championPalette = theme.colors[getSeatVisualColor(match.players, championColor)];

  const remainingColors = match.activeOrder.filter(
    (c) => !match.winners.includes(c)
  );
  const fullRanking = [...match.winners, ...remainingColors];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-modal-title"
    >
      {/* Celebratory Confetti */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {Array.from({ length: 24 }).map((_, i) => (
          <span
            key={i}
            className="absolute top-0 w-2.5 h-4 rounded-xs animate-confetti-fall"
            style={{
              left: `${(i * 4.2 + 2) % 98}%`,
              backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i % 7) * 0.28}s`,
            }}
          />
        ))}
      </div>

      <div
        className="relative w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-5"
        style={{
          backgroundColor: theme.surfaceBg,
          border: `2px solid ${championPalette.main}`,
          color: theme.textPrimary,
        }}
      >
        <div className="text-center space-y-2">
          <div
            className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center shadow-lg text-white"
            style={{ backgroundColor: championPalette.main }}
          >
            <Trophy className="w-9 h-9" />
          </div>
          <div
            className="text-xs font-semibold tracking-wide"
            style={{ color: championPalette.main }}
          >
            {isTeamWin ? t.winningTeamLabel : t.championLabel}
          </div>
          <h2 id="victory-modal-title" className="text-2xl font-bold">
            {isTeamWin
              ? `${match.winningTeam === 'A' ? t.teamA : t.teamB} — ${t.teamVictoryHeading}`
              : `${championPlayer.name} — ${t.winnerHeading}`}
          </h2>
          {isTeamWin && winningTeamPlayers.length === 2 && (
            <p className="text-sm" style={{ color: theme.textMuted }}>
              {winningTeamPlayers[0].name} + {winningTeamPlayers[1].name}
            </p>
          )}
        </div>

        {/* Standings */}
        <div
          className="rounded-xl p-4 space-y-2.5"
          style={{
            backgroundColor: theme.appBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <div
            className="text-xs font-semibold"
            style={{ color: theme.textMuted }}
          >
            {t.standingsTitle}
          </div>
          {fullRanking.map((color, rankIdx) => {
            const pl = match.players.find((p) => p.color === color)!;
            const st = match.stats[color];
            const finishedCount = match.tokens[color].filter((tk) => tk.step === 56).length;
            const pal = theme.colors[getSeatVisualColor(match.players, color)];
            const team = getPlayerTeam(color);
            return (
              <div
                key={color}
                className="flex items-center justify-between gap-2 text-sm tabular-nums"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold text-white shrink-0"
                    style={{ backgroundColor: pal.main }}
                  >
                    {rankIdx === 0 ? (
                      <Award className="w-3.5 h-3.5" />
                    ) : (
                      formatNum(rankIdx + 1, lang)
                    )}
                  </span>
                  <span className="font-semibold truncate">
                    {pl.name}
                    {match.teamMode && (
                      <span
                        className="text-xs font-normal ml-1.5"
                        style={{ color: theme.textMuted }}
                      >
                        ({team === 'A' ? t.teamAShort : t.teamBShort})
                      </span>
                    )}
                  </span>
                </div>
                <div
                  className="text-xs shrink-0"
                  style={{ color: theme.textMuted }}
                >
                  {formatNum(finishedCount, lang)}/{formatNum(4, lang)} ·{' '}
                  {t.capturesLabel} {formatNum(st.captures, lang)}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          {canContinueForPlaces && !match.teamMode && (
            <button
              type="button"
              onClick={onContinueMatch}
              className="flex-1 px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              style={{
                backgroundColor: theme.appBg,
                color: theme.textPrimary,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <Play className="w-4 h-4" />
              {t.continueMatch}
            </button>
          )}
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            style={{
              backgroundColor: theme.accentBg,
              color: theme.accentText,
            }}
          >
            <RotateCcw className="w-4 h-4" />
            {t.playAgain}
          </button>
          <button
            type="button"
            onClick={onBackToLobby}
            className="flex-1 px-4 py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
            style={{
              backgroundColor: theme.appBg,
              color: theme.textPrimary,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            {t.backToLobby}
          </button>
        </div>
      </div>
    </div>
  );
};
