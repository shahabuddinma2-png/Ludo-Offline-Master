import React from 'react';
import { Bot, Handshake, Trophy, User } from 'lucide-react';
import {
  BoardThemeDefinition,
  DiceStyleId,
  Language,
  PlayerConfig,
  PlayerStats,
  TokenState,
} from '../types/ludo';
import { getPlayerTeam } from '../utils/engine';
import { COPY, formatNum } from '../utils/i18n';
import { Dice3D } from './Dice3D';

interface PlayerPanelProps {
  player: PlayerConfig;
  tokens: TokenState[];
  stats: PlayerStats;
  isCurrentTurn: boolean;
  isHelpingPartner: boolean;
  teamMode: boolean;
  winnerRank: number | null; // 1-based rank if finished in solo mode
  theme: BoardThemeDefinition;
  lang: Language;
  turnStatusLabel: string;
  diceStyle: DiceStyleId;
  activeDiceValue: number | null;
  lastPlayerDice: number | null;
  isRolling: boolean;
  canRoll: boolean;
  onRollDice: () => void;
  className?: string;
}

export const PlayerPanel: React.FC<PlayerPanelProps> = ({
  player,
  tokens,
  stats,
  isCurrentTurn,
  isHelpingPartner,
  teamMode,
  winnerRank,
  theme,
  lang,
  turnStatusLabel,
  diceStyle,
  activeDiceValue,
  lastPlayerDice,
  isRolling,
  canRoll,
  onRollDice,
  className = '',
}) => {
  const visualColor = player.tokenColor ?? player.color;
  const palette = theme.colors[visualColor];
  const t = COPY[lang];
  const finishedCount = tokens.filter((tk) => tk.step === 56).length;
  const team = getPlayerTeam(player.color);

  const shownDiceValue = isCurrentTurn
    ? activeDiceValue ?? lastPlayerDice
    : lastPlayerDice;

  return (
    <div
      className={`rounded-xl p-2.5 sm:p-3.5 transition-all duration-200 ${className}`}
      style={{
        backgroundColor: theme.surfaceBg,
        border: isCurrentTurn
          ? `2px solid ${palette.main}`
          : `1px solid ${theme.surfaceBorder}`,
        boxShadow: isCurrentTurn
          ? `0 10px 24px -8px ${palette.main}45`
          : '0 2px 6px rgba(0,0,0,0.04)',
        opacity: !player.active ? 0.45 : winnerRank !== null && !teamMode ? 0.88 : 1,
      }}
    >
      {/* Top Row: Player Info (Name + Team) + Dedicated Dice beside it */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <div
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center shrink-0 text-white shadow-sm"
            style={{ backgroundColor: palette.main }}
          >
            {player.control === 'ai' ? (
              <Bot className="w-4 h-4 sm:w-5 sm:h-5" />
            ) : (
              <User className="w-4 h-4 sm:w-5 sm:h-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div
              className="font-semibold text-xs sm:text-sm truncate"
              style={{ color: theme.textPrimary }}
            >
              {player.name}
            </div>
            <div
              className="text-[11px] sm:text-xs flex items-center gap-1 flex-wrap leading-tight mt-0.5"
              style={{ color: isCurrentTurn ? palette.main : theme.textMuted }}
            >
              <span>{player.control === 'ai' ? t.ai : t.human}</span>
              {teamMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold">
                    {team === 'A' ? t.teamAShort : t.teamBShort}
                  </span>
                </>
              )}
              {!teamMode && winnerRank !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 font-semibold">
                    <Trophy className="w-3 h-3" />
                    #{formatNum(winnerRank, lang)}
                  </span>
                </>
              )}
            </div>

            {isCurrentTurn && (isHelpingPartner || winnerRank === null) && (
              <div className="mt-1">
                {canRoll ? (
                  <button
                    type="button"
                    onClick={onRollDice}
                    className="px-2 py-0.5 rounded-md text-[11px] font-bold text-white cursor-pointer transition-transform active:scale-95"
                    style={{ backgroundColor: palette.main }}
                  >
                    {t.rollDice}
                  </button>
                ) : (
                  <span
                    className="text-[11px] font-semibold inline-flex items-center gap-1 truncate max-w-full"
                    style={{ color: palette.main }}
                  >
                    {isHelpingPartner ? (
                      <>
                        <Handshake className="w-3 h-3 shrink-0" />
                        <span className="truncate">{t.helpingPartner}</span>
                      </>
                    ) : (
                      <span className="truncate">{turnStatusLabel}</span>
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Dedicated Player Dice right beside player info */}
        <div
          className={`shrink-0 transition-opacity duration-200 ${
            isCurrentTurn ? 'opacity-100' : 'opacity-65'
          }`}
        >
          <Dice3D
            value={shownDiceValue}
            rolling={isCurrentTurn && isRolling}
            canRoll={isCurrentTurn && canRoll}
            activeColor={visualColor}
            diceStyle={diceStyle}
            theme={theme}
            lang={lang}
            onRoll={onRollDice}
            size="sm"
          />
        </div>
      </div>

      {/* Bottom Row: 4 Token Progress Pips + Tabular Stats */}
      <div
        className="mt-2 sm:mt-2.5 pt-2 flex items-center justify-between gap-2 text-[11px] sm:text-xs tabular-nums"
        style={{
          borderTop: `1px solid ${theme.surfaceBorder}`,
          color: theme.textMuted,
        }}
      >
        <div
          className="flex items-center gap-1 sm:gap-1.5 shrink-0"
          aria-label={`${finishedCount}/4`}
        >
          {tokens.map((tk) => {
            const isHome = tk.step === 56;
            const isOut = tk.step >= 0 && tk.step < 56;
            return (
              <span
                key={tk.id}
                className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full transition-transform duration-200"
                style={{
                  backgroundColor: isHome
                    ? palette.main
                    : isOut
                      ? palette.light
                      : 'transparent',
                  border: `2px solid ${palette.main}`,
                  transform: isHome ? 'scale(1.12)' : 'scale(1)',
                }}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 truncate">
          <span>
            {formatNum(finishedCount, lang)}/{formatNum(4, lang)}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t.capturesLabel}: {formatNum(stats.captures, lang)}
          </span>
          <span className="hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline">
            {t.sixesLabel}: {formatNum(stats.sixes, lang)}
          </span>
        </div>
      </div>
    </div>
  );
};
