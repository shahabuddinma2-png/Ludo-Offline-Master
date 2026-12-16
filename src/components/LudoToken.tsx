import React from 'react';
import {
  BoardThemeDefinition,
  PlayerColor,
  TokenColorId,
  TokenStyleId,
} from '../types/ludo';
import { TokenGraphic } from './TokenGraphic';

interface LudoTokenProps {
  seatColor: PlayerColor;
  visualColor: TokenColorId;
  tokenId: number;
  x: number; // 0..15
  y: number; // 0..15
  stackIndex: number;
  stackTotal: number;
  isPlayable: boolean;
  isHopping: boolean;
  isFinished: boolean;
  tokenStyle: TokenStyleId;
  theme: BoardThemeDefinition;
  fastAnimations: boolean;
  onSelect: () => void;
}

function getStackOffset(index: number, total: number): { dx: number; dy: number; scale: number } {
  if (total <= 1) return { dx: 0, dy: 0, scale: 1 };
  if (total === 2) {
    return index === 0
      ? { dx: -0.17, dy: -0.05, scale: 0.78 }
      : { dx: 0.17, dy: 0.05, scale: 0.78 };
  }
  if (total === 3) {
    const offsets = [
      { dx: 0, dy: -0.16, scale: 0.7 },
      { dx: -0.17, dy: 0.13, scale: 0.7 },
      { dx: 0.17, dy: 0.13, scale: 0.7 },
    ];
    return offsets[index % 3];
  }
  const offsets4 = [
    { dx: -0.17, dy: -0.16, scale: 0.64 },
    { dx: 0.17, dy: -0.16, scale: 0.64 },
    { dx: -0.17, dy: 0.16, scale: 0.64 },
    { dx: 0.17, dy: 0.16, scale: 0.64 },
  ];
  return offsets4[index % 4];
}

export const LudoToken: React.FC<LudoTokenProps> = ({
  seatColor,
  visualColor,
  tokenId,
  x,
  y,
  stackIndex,
  stackTotal,
  isPlayable,
  isHopping,
  isFinished,
  tokenStyle,
  theme,
  fastAnimations,
  onSelect,
}) => {
  const palette = theme.colors[visualColor];
  const { dx, dy, scale } = isFinished
    ? { dx: 0, dy: 0, scale: 0.62 }
    : getStackOffset(stackIndex, stackTotal);

  const leftPct = ((x + dx) / 15) * 100;
  const topPct = ((y + dy) / 15) * 100;
  const durationMs = fastAnimations ? 90 : 145;

  return (
    <button
      type="button"
      onClick={isPlayable ? onSelect : undefined}
      disabled={!isPlayable}
      aria-label={`${visualColor} token ${tokenId + 1}`}
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        width: '5.8%',
        height: '5.8%',
        zIndex: isPlayable ? 35 : isHopping ? 40 : 20 + stackIndex,
        transition: `left ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), top ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
        transform: `translate(-50%, -50%) scale(${isPlayable ? Math.max(scale, 0.9) * 1.12 : scale})`,
      }}
      className={`absolute flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
        isPlayable ? 'cursor-pointer pointer-events-auto' : 'cursor-default pointer-events-none'
      } ${isHopping ? 'animate-token-hop' : ''}`}
    >
      {/* Playable pulsing beacon ring */}
      {isPlayable && (
        <span
          className="absolute -inset-1.5 rounded-full animate-playable-beacon pointer-events-none"
          style={{
            border: `2.5px solid ${theme.isDark ? '#FFFFFF' : '#0F172A'}`,
            boxShadow: `0 0 10px ${palette.main}`,
          }}
        />
      )}

      <TokenGraphic
        styleId={tokenStyle}
        palette={palette}
        uid={`${seatColor}-${tokenId}`}
        tokenIndex={tokenId}
        className="w-full h-full drop-shadow-[0_3px_4px_rgba(0,0,0,0.4)]"
      />

      {/* Keyboard shortcut badge for playable human tokens */}
      {isPlayable && (
        <span
          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full text-[9px] font-mono font-bold flex items-center justify-center shadow"
          style={{
            backgroundColor: '#0F172A',
            color: '#FFFFFF',
            border: '1px solid #FFFFFF',
          }}
        >
          {tokenId + 1}
        </span>
      )}
    </button>
  );
};
