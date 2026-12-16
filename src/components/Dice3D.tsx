import React from 'react';
import {
  BoardThemeDefinition,
  DiceStyleId,
  Language,
  TokenColorId,
} from '../types/ludo';
import { COPY, formatNum } from '../utils/i18n';

interface DiceFaceProps {
  value: number;
  diceStyle: DiceStyleId;
  activeColor: TokenColorId;
  theme: BoardThemeDefinition;
  lang: Language;
  rolling?: boolean;
  canRoll?: boolean;
  isSixGlow?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

const PIP_POSITIONS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export const DiceFace: React.FC<DiceFaceProps> = ({
  value,
  diceStyle,
  activeColor,
  theme,
  lang,
  rolling = false,
  canRoll = false,
  isSixGlow = false,
  size = 'md',
}) => {
  const palette = theme.colors[activeColor];
  const pips = PIP_POSITIONS[value] ?? PIP_POSITIONS[6];

  const boxSize =
    size === 'xs'
      ? 'w-9 h-9 rounded-lg p-1.5'
      : size === 'sm'
        ? 'w-12 h-12 rounded-xl p-2'
        : size === 'md'
          ? 'w-14 h-14 rounded-xl p-2.5'
          : 'w-16 h-16 rounded-2xl p-2.5';

  const pipSize =
    size === 'xs'
      ? 'w-1.5 h-1.5'
      : size === 'sm'
        ? 'w-2 h-2'
        : 'w-2.5 h-2.5';

  const getSurfaceStyle = (): React.CSSProperties => {
    switch (diceStyle) {
      case 'royal-gold':
        return {
          background:
            'linear-gradient(145deg, #FEF3C7 0%, #F59E0B 48%, #B45309 100%)',
          border: `2px solid ${canRoll ? palette.main : '#92400E'}`,
          boxShadow:
            '0 6px 14px -3px rgba(146, 64, 14, 0.45), inset 0 1px 1px rgba(255,255,255,0.75), inset 0 -3px 0 rgba(120, 53, 15, 0.45)',
        };
      case 'obsidian-matte':
        return {
          background: 'linear-gradient(145deg, #334155 0%, #0F172A 70%, #020617 100%)',
          border: `2px solid ${canRoll ? palette.light : '#475569'}`,
          boxShadow:
            '0 8px 18px -4px rgba(0, 0, 0, 0.6), inset 0 1px 1px rgba(255,255,255,0.22), inset 0 -3px 0 rgba(0,0,0,0.65)',
        };
      case 'crystal-glass':
        return {
          background: `linear-gradient(135deg, rgba(255,255,255,0.92) 0%, ${palette.softBg} 52%, rgba(224,242,254,0.92) 100%)`,
          border: `2px solid ${palette.main}`,
          boxShadow: `0 8px 18px -4px ${palette.main}55, inset 0 2px 6px rgba(255,255,255,0.9), inset 0 -2px 4px ${palette.light}55`,
        };
      case 'wooden-craft':
        return {
          background:
            'repeating-linear-gradient(22deg, #9A5B2F 0px, #854B23 4px, #75401C 8px, #8F5329 12px)',
          border: `2px solid ${canRoll ? palette.light : '#4A2511'}`,
          boxShadow:
            '0 6px 14px -3px rgba(74, 37, 17, 0.5), inset 0 1px 1px rgba(255,220,180,0.35), inset 0 -3px 0 rgba(45, 20, 8, 0.55)',
        };
      case 'bengali-numeral':
        return {
          background: isSixGlow
            ? 'linear-gradient(145deg, #FFFBEB 0%, #FEF3C7 100%)'
            : `linear-gradient(145deg, #FFFFFF 0%, ${palette.softBg} 100%)`,
          border: `2px solid ${palette.main}`,
          boxShadow: `0 6px 14px -3px ${palette.main}40, inset 0 -3px 0 ${palette.dark}30`,
        };
      case 'classic-ivory':
      default:
        return {
          background: isSixGlow
            ? 'linear-gradient(145deg, #FFFBEB 0%, #FEF3C7 100%)'
            : 'linear-gradient(145deg, #FFFFFF 0%, #ECE9E2 100%)',
          border: `2px solid ${canRoll ? palette.main : '#CBD5E1'}`,
          boxShadow: canRoll
            ? `0 8px 18px -4px ${palette.main}55, inset 0 -3px 0 rgba(0,0,0,0.12)`
            : '0 4px 10px -2px rgba(0,0,0,0.18), inset 0 -3px 0 rgba(0,0,0,0.1)',
        };
    }
  };

  const getPipColor = (): string => {
    if (diceStyle === 'obsidian-matte') {
      return value === 1 ? '#FB7185' : isSixGlow ? palette.light : '#F8FAFC';
    }
    if (diceStyle === 'royal-gold') {
      return value === 1 ? '#991B1B' : '#291705';
    }
    if (diceStyle === 'crystal-glass') {
      return value === 1 ? '#DC2626' : palette.dark;
    }
    if (diceStyle === 'wooden-craft') {
      return value === 1 ? '#FDE047' : '#FFFBEB';
    }
    return value === 1 ? '#DC2626' : isSixGlow ? palette.dark : '#1E293B';
  };

  if (diceStyle === 'bengali-numeral') {
    const textSize =
      size === 'xs'
        ? 'text-base'
        : size === 'sm'
          ? 'text-xl'
          : size === 'md'
            ? 'text-2xl'
            : 'text-3xl';

    return (
      <div
        className={`${boxSize} relative flex items-center justify-center shadow-lg transition-all duration-150 ${
          rolling ? 'animate-dice-tumble' : ''
        }`}
        style={getSurfaceStyle()}
      >
        <div
          className="w-full h-full rounded-md flex items-center justify-center relative"
          style={{
            border: `1px solid ${palette.main}40`,
          }}
        >
          <span
            className={`${textSize} font-display font-bold leading-none select-none`}
            style={{ color: value === 1 ? '#DC2626' : palette.dark }}
          >
            {formatNum(value, lang)}
          </span>
        </div>
      </div>
    );
  }

  const pipColor = getPipColor();

  return (
    <div
      className={`${boxSize} relative grid grid-cols-3 grid-rows-3 place-items-center shadow-lg transition-all duration-150 ${
        rolling ? 'animate-dice-tumble' : ''
      }`}
      style={getSurfaceStyle()}
    >
      {Array.from({ length: 9 }).map((_, idx) => {
        const active = pips.includes(idx);
        return (
          <span
            key={idx}
            className={`${pipSize} rounded-full transition-transform duration-100 ${
              active ? 'scale-100' : 'scale-0 opacity-0'
            }`}
            style={{
              backgroundColor: pipColor,
              boxShadow:
                active && diceStyle !== 'wooden-craft'
                  ? 'inset 0 1px 1px rgba(0,0,0,0.35)'
                  : undefined,
            }}
          />
        );
      })}
    </div>
  );
};

interface Dice3DProps {
  value: number | null;
  rolling: boolean;
  canRoll: boolean;
  activeColor: TokenColorId;
  diceStyle: DiceStyleId;
  theme: BoardThemeDefinition;
  lang: Language;
  onRoll: () => void;
  size?: 'sm' | 'md' | 'lg';
}

export const Dice3D: React.FC<Dice3DProps> = ({
  value,
  rolling,
  canRoll,
  activeColor,
  diceStyle,
  theme,
  lang,
  onRoll,
  size = 'lg',
}) => {
  const palette = theme.colors[activeColor];
  const displayVal = value ?? 6;
  const t = COPY[lang];

  return (
    <button
      type="button"
      onClick={onRoll}
      disabled={!canRoll}
      aria-label={canRoll ? t.rollDice : rolling ? t.rolling : `${displayVal}`}
      className={`group relative flex items-center justify-center transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
        canRoll
          ? 'cursor-pointer hover:scale-105 active:scale-95'
          : 'cursor-default opacity-90'
      }`}
    >
      {canRoll && !rolling && (
        <span
          className="absolute -inset-1.5 rounded-2xl animate-playable-beacon pointer-events-none"
          style={{
            border: `2px solid ${palette.main}`,
          }}
        />
      )}

      <DiceFace
        value={displayVal}
        diceStyle={diceStyle}
        activeColor={activeColor}
        theme={theme}
        lang={lang}
        rolling={rolling}
        canRoll={canRoll}
        isSixGlow={displayVal === 6 && !rolling && value === 6}
        size={size}
      />

      {value !== null && !rolling && (
        <span className="sr-only" aria-live="polite">
          {formatNum(value, lang)}
        </span>
      )}
    </button>
  );
};
