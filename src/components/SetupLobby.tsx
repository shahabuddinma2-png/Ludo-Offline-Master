import React from 'react';
import {
  Bot,
  Check,
  Dices,
  Palette,
  Play,
  RotateCcw,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import {
  BOARD_THEMES,
  COLOR_LABELS,
  DICE_STYLES,
  PLAYER_ORDER,
  TOKEN_COLOR_ORDER,
  TOKEN_STYLES,
  getSeatTokenStyle,
  getSeatVisualColor,
} from '../constants/board';
import {
  BoardThemeDefinition,
  BoardThemeId,
  DiceStyleId,
  GameMode,
  GameRulesConfig,
  Language,
  PlayerColor,
  PlayerConfig,
  SavedLifetimeStats,
  TokenColorId,
  TokenStyleId,
} from '../types/ludo';
import { getPlayerTeam } from '../utils/engine';
import { COPY, formatNum, getDefaultName } from '../utils/i18n';
import { DiceFace } from './Dice3D';
import { TokenGraphic } from './TokenGraphic';

interface SetupLobbyProps {
  gameMode: GameMode;
  players: PlayerConfig[];
  themeId: BoardThemeId;
  tokenStyle: TokenStyleId;
  diceStyle: DiceStyleId;
  rules: GameRulesConfig;
  lang: Language;
  hasSavedMatch: boolean;
  lifetimeStats: SavedLifetimeStats;
  theme: BoardThemeDefinition;
  onChangeGameMode: (mode: GameMode) => void;
  onUpdatePlayer: (color: PlayerColor, patch: Partial<PlayerConfig>) => void;
  onSelectSeatColor: (seatColor: PlayerColor, chosenColor: TokenColorId) => void;
  onChangeTheme: (id: BoardThemeId) => void;
  onChangeTokenStyle: (id: TokenStyleId) => void;
  onChangeDiceStyle: (id: DiceStyleId) => void;
  onChangeRules: (patch: Partial<GameRulesConfig>) => void;
  onStartMatch: () => void;
  onResumeMatch: () => void;
}

export const SetupLobby: React.FC<SetupLobbyProps> = ({
  gameMode,
  players,
  themeId,
  tokenStyle,
  diceStyle,
  rules,
  lang,
  hasSavedMatch,
  lifetimeStats,
  theme,
  onChangeGameMode,
  onUpdatePlayer,
  onSelectSeatColor,
  onChangeTheme,
  onChangeTokenStyle,
  onChangeDiceStyle,
  onChangeRules,
  onStartMatch,
  onResumeMatch,
}) => {
  const t = COPY[lang];
  const isTeamMode = gameMode === 'team-2v2';
  const activePlayers = players.filter((p) => p.active);

  const handleToggleControl = (player: PlayerConfig, idx: number) => {
    const nextControl = player.control === 'human' ? 'ai' : 'human';
    const currentDefaultHuman = getDefaultName(player.color, 'human', idx, lang);
    const currentDefaultAi = getDefaultName(player.color, 'ai', idx, lang);
    const currentDefaultOtherBn = getDefaultName(player.color, player.control, idx, 'bn');
    const currentDefaultOtherEn = getDefaultName(player.color, player.control, idx, 'en');

    const isDefault =
      player.name === currentDefaultHuman ||
      player.name === currentDefaultAi ||
      player.name === currentDefaultOtherBn ||
      player.name === currentDefaultOtherEn ||
      player.name.trim() === '';

    onUpdatePlayer(player.color, {
      control: nextControl,
      name: isDefault ? getDefaultName(player.color, nextControl, idx, lang) : player.name,
    });
  };

  const renderPlayerCard = (player: PlayerConfig, idx: number) => {
    const visualColor = getSeatVisualColor(players, player.color);
    const palette = theme.colors[visualColor];
    const team = getPlayerTeam(player.color);

    return (
      <div
        key={player.color}
        className="rounded-xl p-3.5 space-y-3"
        style={{
          backgroundColor: theme.appBg,
          border: `1px solid ${theme.surfaceBorder}`,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-4 h-4 rounded-full shrink-0"
              style={{ backgroundColor: palette.main }}
            />
            <span
              className="text-xs font-semibold truncate"
              style={{ color: theme.textMuted }}
            >
              {COLOR_LABELS[visualColor][lang]}
              {isTeamMode && (
                <>
                  {' '}
                  · {team === 'A' ? t.teamAShort : t.teamBShort}
                </>
              )}
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleToggleControl(player, idx)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            style={{
              backgroundColor: theme.surfaceBg,
              color: theme.textPrimary,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            {player.control === 'ai' ? (
              <>
                <Bot className="w-3.5 h-3.5" style={{ color: palette.main }} />
                {t.ai}
              </>
            ) : (
              <>
                <User className="w-3.5 h-3.5" style={{ color: palette.main }} />
                {t.human}
              </>
            )}
          </button>
        </div>

        <input
          type="text"
          value={player.name}
          maxLength={18}
          onChange={(e) => onUpdatePlayer(player.color, { name: e.target.value })}
          aria-label={`${COLOR_LABELS[visualColor][lang]} name`}
          className="w-full px-3 py-2 rounded-lg text-sm font-medium focus:outline-none focus:ring-2"
          style={{
            backgroundColor: theme.surfaceBg,
            color: theme.textPrimary,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        />

        {/* 5-Color Swatch Picker */}
        <div className="flex items-center justify-between gap-1.5 pt-0.5">
          {TOKEN_COLOR_ORDER.map((colorOpt) => {
            const swatch = theme.colors[colorOpt];
            const isSelected = visualColor === colorOpt;
            return (
              <button
                key={colorOpt}
                type="button"
                onClick={() => onSelectSeatColor(player.color, colorOpt)}
                title={COLOR_LABELS[colorOpt][lang]}
                aria-label={`${COLOR_LABELS[colorOpt][lang]}`}
                className="w-7 h-7 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer"
                style={{
                  backgroundColor: swatch.main,
                  border: isSelected
                    ? `2.5px solid ${theme.textPrimary}`
                    : '2px solid rgba(255,255,255,0.7)',
                  boxShadow: isSelected ? `0 0 0 2px ${theme.surfaceBg}` : undefined,
                }}
              >
                {isSelected && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
              </button>
            );
          })}
        </div>

        {/* Per-Seat Token / Character Style Selector */}
        {(() => {
          const seatStyle = getSeatTokenStyle(players, player.color, tokenStyle);
          return (
            <div className="flex items-center gap-2 pt-1">
              <TokenGraphic
                styleId={seatStyle}
                palette={palette}
                uid={`card-${player.color}-${seatStyle}`}
                tokenIndex={idx % 4}
                className="w-7 h-7 shrink-0"
              />
              <select
                value={seatStyle}
                onChange={(e) =>
                  onUpdatePlayer(player.color, {
                    tokenStyle: e.target.value as TokenStyleId,
                  })
                }
                aria-label={`${COLOR_LABELS[visualColor][lang]} ${t.tokenStyleTitle}`}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer focus:outline-none focus:ring-2"
                style={{
                  backgroundColor: theme.surfaceBg,
                  color: theme.textPrimary,
                  border: `1px solid ${theme.surfaceBorder}`,
                }}
              >
                {TOKEN_STYLES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {lang === 'bn' ? st.nameBn : st.nameEn}
                  </option>
                ))}
              </select>
            </div>
          );
        })()}
      </div>
    );
  };

  const modeOptions: Array<{ id: GameMode; label: string }> = [
    { id: 'solo-2', label: t.players2 },
    { id: 'solo-3', label: t.players3 },
    { id: 'solo-4', label: t.players4 },
    { id: 'team-2v2', label: t.playersTeam2v2 },
  ];

  const teamAPlayers = activePlayers.filter((p) => getPlayerTeam(p.color) === 'A');
  const teamBPlayers = activePlayers.filter((p) => getPlayerTeam(p.color) === 'B');
  const previewPaletteColors: TokenColorId[] = ['red', 'yellow', 'blue', 'green', 'purple'];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-8">
      {/* Hero Intro + Quick Resume */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight"
            style={{ color: theme.textPrimary }}
          >
            {t.brand}
          </h1>
          <p className="text-base sm:text-lg" style={{ color: theme.textMuted }}>
            {t.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {hasSavedMatch && (
            <button
              type="button"
              onClick={onResumeMatch}
              className="px-4 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-2 transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: theme.surfaceBg,
                color: theme.textPrimary,
                border: `1.5px solid ${theme.surfaceBorder}`,
              }}
            >
              <RotateCcw className="w-4 h-4" />
              {t.resumeGame}
            </button>
          )}
          <button
            type="button"
            onClick={onStartMatch}
            className="px-6 py-3 rounded-xl font-bold text-base flex items-center gap-2 shadow-lg transition-transform hover:scale-[1.02] active:scale-95 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: theme.accentBg,
              color: theme.accentText,
            }}
          >
            <Play className="w-4 h-4 fill-current" />
            {t.startMatch}
          </button>
        </div>
      </div>

      {/* Main Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Board Size + Player Slots */}
        <div
          className="lg:col-span-7 rounded-2xl p-5 sm:p-6 space-y-6"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          {/* Mode & Board Size Selector */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4" style={{ color: theme.textMuted }} />
              <h2
                className="text-base font-bold"
                style={{ color: theme.textPrimary }}
              >
                {t.playerCountTitle}
              </h2>
            </div>

            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1 rounded-xl"
              style={{ backgroundColor: theme.appBg }}
            >
              {modeOptions.map((opt) => {
                const selected = gameMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeGameMode(opt.id)}
                    className="py-2.5 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer truncate"
                    style={{
                      backgroundColor: selected ? theme.surfaceBg : 'transparent',
                      color: selected ? theme.textPrimary : theme.textMuted,
                      boxShadow: selected ? '0 2px 6px rgba(0,0,0,0.08)' : undefined,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {isTeamMode && (
              <p
                className="text-xs leading-relaxed pt-1"
                style={{ color: theme.textMuted }}
              >
                {t.teamModeHint}
              </p>
            )}
          </div>

          {/* Active Player Slots */}
          <div className="space-y-4">
            <h2
              className="text-base font-bold"
              style={{ color: theme.textPrimary }}
            >
              {t.playerSetupTitle}
            </h2>

            {isTeamMode ? (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div
                    className="text-xs font-bold flex items-center gap-2"
                    style={{ color: theme.textPrimary }}
                  >
                    <span>{t.teamA}</span>
                    <span style={{ color: theme.textMuted }}>
                      · {COLOR_LABELS[getSeatVisualColor(players, 'red')][lang]} +{' '}
                      {COLOR_LABELS[getSeatVisualColor(players, 'yellow')][lang]}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {teamAPlayers.map((p, i) => renderPlayerCard(p, i))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div
                    className="text-xs font-bold flex items-center gap-2"
                    style={{ color: theme.textPrimary }}
                  >
                    <span>{t.teamB}</span>
                    <span style={{ color: theme.textMuted }}>
                      · {COLOR_LABELS[getSeatVisualColor(players, 'green')][lang]} +{' '}
                      {COLOR_LABELS[getSeatVisualColor(players, 'blue')][lang]}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {teamBPlayers.map((p, i) => renderPlayerCard(p, i + 2))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activePlayers.map((player, idx) => renderPlayerCard(player, idx))}
              </div>
            )}
          </div>

          {/* Match Rules Toggles */}
          <div
            className="pt-4 space-y-3"
            style={{ borderTop: `1px solid ${theme.surfaceBorder}` }}
          >
            <h2
              className="text-sm font-bold"
              style={{ color: theme.textPrimary }}
            >
              {t.matchOptionsTitle}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  { key: 'threeSixesForfeit', label: t.ruleThreeSixes },
                  { key: 'autoMoveSingle', label: t.ruleAutoMove },
                  { key: 'fastAnimations', label: t.ruleFastAnim },
                ] as const
              ).map((opt) => {
                const enabled = rules[opt.key];
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onChangeRules({ [opt.key]: !enabled })}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-medium text-left transition-colors cursor-pointer"
                    style={{
                      backgroundColor: theme.appBg,
                      color: theme.textPrimary,
                      border: `1px solid ${enabled ? theme.accentBg : theme.surfaceBorder}`,
                    }}
                  >
                    <span>{opt.label}</span>
                    <span
                      className="w-4 h-4 rounded flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: enabled ? theme.accentBg : 'transparent',
                        border: `1.5px solid ${enabled ? theme.accentBg : theme.textMuted}`,
                        color: theme.accentText,
                      }}
                    >
                      {enabled && <Check className="w-3 h-3" strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Theme Gallery & 8 Token Styles */}
        <div
          className="lg:col-span-5 rounded-2xl p-5 sm:p-6 space-y-6"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          {/* Board Themes */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4" style={{ color: theme.textMuted }} />
              <h2
                className="text-base font-bold"
                style={{ color: theme.textPrimary }}
              >
                {t.themeTitle}
              </h2>
            </div>

            <div className="space-y-2">
              {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
                const th = BOARD_THEMES[id];
                const selected = id === themeId;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeTheme(id)}
                    className="w-full p-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer"
                    style={{
                      backgroundColor: selected ? theme.appBg : 'transparent',
                      border: selected
                        ? `2px solid ${theme.accentBg}`
                        : `1px solid ${theme.surfaceBorder}`,
                    }}
                  >
                    <div className="min-w-0">
                      <div
                        className="font-semibold text-sm truncate"
                        style={{ color: theme.textPrimary }}
                      >
                        {lang === 'bn' ? th.nameBn : th.nameEn}
                      </div>
                      <div
                        className="text-xs truncate"
                        style={{ color: theme.textMuted }}
                      >
                        {lang === 'bn' ? th.descBn : th.descEn}
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1 p-1 rounded-lg shrink-0 shadow-sm"
                      style={{
                        backgroundColor: th.boardFrameBg,
                        border: `1px solid ${th.boardFrameBorder}`,
                      }}
                    >
                      {TOKEN_COLOR_ORDER.map((c) => (
                        <span
                          key={c}
                          className="w-3 h-3 rounded-xs"
                          style={{ backgroundColor: th.colors[c].main }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 8 Token Styles Gallery */}
          <div
            className="pt-4 space-y-3"
            style={{ borderTop: `1px solid ${theme.surfaceBorder}` }}
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4" style={{ color: theme.textMuted }} />
              <h2
                className="text-base font-bold"
                style={{ color: theme.textPrimary }}
              >
                {t.tokenStyleTitle}
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TOKEN_STYLES.map((st, idx) => {
                const selected = st.id === tokenStyle;
                const previewColor = previewPaletteColors[idx % previewPaletteColors.length];
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onChangeTokenStyle(st.id)}
                    className="p-2 rounded-xl flex flex-col items-center gap-1.5 text-center transition-all cursor-pointer"
                    style={{
                      backgroundColor: selected ? theme.appBg : 'transparent',
                      border: selected
                        ? `2px solid ${theme.accentBg}`
                        : `1px solid ${theme.surfaceBorder}`,
                    }}
                  >
                    <TokenGraphic
                      styleId={st.id}
                      palette={theme.colors[previewColor]}
                      uid={`preview-${st.id}`}
                      className="w-8 h-8 drop-shadow-xs"
                    />
                    <span
                      className="text-[11px] font-semibold leading-tight"
                      style={{ color: theme.textPrimary }}
                    >
                      {lang === 'bn' ? st.nameBn : st.nameEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6 Dice Styles Gallery */}
          <div
            className="pt-4 space-y-3"
            style={{ borderTop: `1px solid ${theme.surfaceBorder}` }}
          >
            <div className="flex items-center gap-2">
              <Dices className="w-4 h-4" style={{ color: theme.textMuted }} />
              <h2
                className="text-base font-bold"
                style={{ color: theme.textPrimary }}
              >
                {t.diceStyleTitle}
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {DICE_STYLES.map((ds, idx) => {
                const selected = ds.id === diceStyle;
                const previewColor = previewPaletteColors[idx % previewPaletteColors.length];
                return (
                  <button
                    key={ds.id}
                    type="button"
                    onClick={() => onChangeDiceStyle(ds.id)}
                    className="p-2.5 rounded-xl flex flex-col items-center gap-2 text-center transition-all cursor-pointer"
                    style={{
                      backgroundColor: selected ? theme.appBg : 'transparent',
                      border: selected
                        ? `2px solid ${theme.accentBg}`
                        : `1px solid ${theme.surfaceBorder}`,
                    }}
                  >
                    <DiceFace
                      value={6 - (idx % 3)}
                      diceStyle={ds.id}
                      activeColor={previewColor}
                      theme={theme}
                      lang={lang}
                      size="xs"
                    />
                    <span
                      className="text-[11px] font-semibold leading-tight"
                      style={{ color: theme.textPrimary }}
                    >
                      {lang === 'bn' ? ds.nameBn : ds.nameEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Clean Unboxed Lifetime Stats Row */}
      {lifetimeStats.matchesPlayed > 0 && (
        <div
          className="pt-5 flex flex-wrap items-center justify-between gap-4 text-sm tabular-nums"
          style={{
            borderTop: `1px solid ${theme.surfaceBorder}`,
            color: theme.textMuted,
          }}
        >
          <span className="font-semibold" style={{ color: theme.textPrimary }}>
            {t.lifetimeStats}
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <span>
              {t.matchesPlayed}: {formatNum(lifetimeStats.matchesPlayed, lang)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t.humanWins}: {formatNum(lifetimeStats.humanWins, lang)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t.aiWins}: {formatNum(lifetimeStats.aiWins, lang)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t.totalCaptures}: {formatNum(lifetimeStats.totalCaptures, lang)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
