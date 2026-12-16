import React, { useMemo } from 'react';
import { Crown, Star } from 'lucide-react';
import {
  HOME_STRETCH_COORDS,
  OUTER_TRACK,
  STAR_TRACK_INDICES,
  START_TRACK_INDEX,
  YARD_TOKEN_POSITIONS,
  getSeatTokenStyle,
  getSeatVisualColor,
  getTokenBoardPoint,
} from '../constants/board';
import {
  BoardThemeDefinition,
  CaptureBurst,
  PlayerColor,
  PlayerConfig,
  TokenState,
  TokenStyleId,
} from '../types/ludo';
import { LudoToken } from './LudoToken';

interface LudoBoardProps {
  theme: BoardThemeDefinition;
  tokenStyle: TokenStyleId;
  players: PlayerConfig[];
  tokens: Record<PlayerColor, TokenState[]>;
  activeColor: PlayerColor;
  controllingTokenColor: PlayerColor;
  legalTokenIds: number[];
  canSelectToken: boolean;
  hoppingTokenKey: string | null;
  fastAnimations: boolean;
  captureBursts: CaptureBurst[];
  onSelectToken: (tokenId: number) => void;
}

interface CellStyleInfo {
  bg: string;
  isStar: boolean;
  startColor: PlayerColor | null;
  arrowDir: 'right' | 'down' | 'left' | 'up' | null;
}

export const LudoBoard: React.FC<LudoBoardProps> = ({
  theme,
  tokenStyle,
  players,
  tokens,
  activeColor,
  controllingTokenColor,
  legalTokenIds,
  canSelectToken,
  hoppingTokenKey,
  fastAnimations,
  captureBursts,
  onSelectToken,
}) => {
  const activeColorSet = useMemo(
    () => new Set(players.filter((p) => p.active).map((p) => p.color)),
    [players]
  );

  // Build lookup map for all 52 outer cells + 20 home stretch cells
  const cellLookup = useMemo(() => {
    const map = new Map<string, CellStyleInfo>();

    OUTER_TRACK.forEach((coord, idx) => {
      let startColor: PlayerColor | null = null;
      let arrowDir: CellStyleInfo['arrowDir'] = null;
      if (idx === START_TRACK_INDEX.red) {
        startColor = 'red';
        arrowDir = 'right';
      } else if (idx === START_TRACK_INDEX.green) {
        startColor = 'green';
        arrowDir = 'down';
      } else if (idx === START_TRACK_INDEX.yellow) {
        startColor = 'yellow';
        arrowDir = 'left';
      } else if (idx === START_TRACK_INDEX.blue) {
        startColor = 'blue';
        arrowDir = 'up';
      }

      const bg = startColor
        ? theme.colors[getSeatVisualColor(players, startColor)].main
        : idx % 2 === 0
          ? theme.tileBg
          : theme.tileAltBg;

      map.set(`${coord.row},${coord.col}`, {
        bg,
        isStar: STAR_TRACK_INDICES.has(idx),
        startColor,
        arrowDir,
      });
    });

    (['red', 'green', 'yellow', 'blue'] as PlayerColor[]).forEach((color) => {
      const visual = getSeatVisualColor(players, color);
      HOME_STRETCH_COORDS[color].forEach((coord) => {
        map.set(`${coord.row},${coord.col}`, {
          bg: theme.colors[visual].main,
          isStar: false,
          startColor: null,
          arrowDir: null,
        });
      });
    });

    return map;
  }, [players, theme]);

  // Compute all active tokens & group by square key for neat stacking
  const renderedTokens = useMemo(() => {
    const items: Array<{
      token: TokenState;
      x: number;
      y: number;
      key: string;
    }> = [];

    (['red', 'green', 'yellow', 'blue'] as PlayerColor[]).forEach((color) => {
      if (!activeColorSet.has(color)) return;
      tokens[color].forEach((token) => {
        const pt = getTokenBoardPoint(color, token.id, token.step);
        items.push({ token, ...pt });
      });
    });

    const groups = new Map<string, typeof items>();
    items.forEach((item) => {
      const list = groups.get(item.key) ?? [];
      list.push(item);
      groups.set(item.key, list);
    });

    return items.map((item) => {
      const group = groups.get(item.key) ?? [item];
      const stackIndex = group.findIndex(
        (g) => g.token.color === item.token.color && g.token.id === item.token.id
      );
      return {
        ...item,
        stackIndex: Math.max(0, stackIndex),
        stackTotal: group.length,
      };
    });
  }, [activeColorSet, tokens]);

  const renderYard = (
    color: PlayerColor,
    gridAreaClass: string
  ) => {
    const isActivePlayer = activeColorSet.has(color);
    const isTurn = isActivePlayer && activeColor === color;
    const palette = theme.colors[getSeatVisualColor(players, color)];
    const pads = YARD_TOKEN_POSITIONS[color];
    const baseCol = color === 'green' || color === 'yellow' ? 9 : 0;
    const baseRow = color === 'yellow' || color === 'blue' ? 9 : 0;

    return (
      <div
        key={`yard-${color}`}
        className={`${gridAreaClass} relative p-[12%] transition-all duration-300`}
        style={{
          backgroundColor: palette.main,
          opacity: isActivePlayer ? 1 : 0.42,
          boxShadow: isTurn
            ? `inset 0 0 0 3px #FFFFFF, inset 0 0 24px rgba(255,255,255,0.45)`
            : `inset 0 0 0 1px ${theme.boardFrameBorder}`,
        }}
      >
        <div
          className="w-full h-full rounded-xl relative shadow-inner"
          style={{
            backgroundColor: theme.yardInnerBg,
            border: `2px solid ${palette.dark}`,
          }}
        >
          {pads.map((pad, idx) => {
            const relX = ((pad.x - baseCol - 0.72) / 4.56) * 100;
            const relY = ((pad.y - baseRow - 0.72) / 4.56) * 100;
            return (
              <div
                key={idx}
                className="absolute w-[28%] h-[28%] -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{
                  left: `${relX}%`,
                  top: `${relY}%`,
                  backgroundColor: palette.softBg,
                  border: `2px solid ${palette.main}`,
                  boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.12)',
                }}
              />
            );
          })}
          {!isActivePlayer && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span
                className="text-xs font-semibold px-2 py-0.5 rounded"
                style={{
                  backgroundColor: theme.surfaceBg,
                  color: theme.textMuted,
                }}
              >
                —
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  // Track cells outside yards and center 3x3
  const trackCells = useMemo(() => {
    const cells: React.ReactNode[] = [];
    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        const inRed = r < 6 && c < 6;
        const inGreen = r < 6 && c > 8;
        const inBlue = r > 8 && c < 6;
        const inYellow = r > 8 && c > 8;
        const inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;
        if (inRed || inGreen || inBlue || inYellow || inCenter) continue;

        const info = cellLookup.get(`${r},${c}`);
        cells.push(
          <div
            key={`cell-${r}-${c}`}
            style={{
              gridRowStart: r + 1,
              gridColumnStart: c + 1,
              backgroundColor: info?.bg ?? theme.tileBg,
              borderColor: theme.tileBorder,
            }}
            className="border-[0.5px] relative flex items-center justify-center select-none"
          >
            {info?.isStar && (
              <Star
                className="w-[62%] h-[62%]"
                style={{ color: theme.starColor }}
                strokeWidth={2}
                fill={`${theme.starColor}28`}
              />
            )}
            {info?.startColor && (
              <svg viewBox="0 0 24 24" className="w-[62%] h-[62%] text-white/95">
                {info.arrowDir === 'right' && (
                  <path
                    d="M5 12h14m0 0l-5-5m5 5l-5 5"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                )}
                {info.arrowDir === 'down' && (
                  <path
                    d="M12 5v14m0 0l-5-5m5 5l5-5"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                )}
                {info.arrowDir === 'left' && (
                  <path
                    d="M19 12H5m0 0l5-5m-5 5l5 5"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                )}
                {info.arrowDir === 'up' && (
                  <path
                    d="M12 19V5m0 0l-5 5m5-5l5 5"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                )}
              </svg>
            )}
          </div>
        );
      }
    }
    return cells;
  }, [cellLookup, theme]);

  return (
    <div
      className="relative w-full max-w-[640px] aspect-square rounded-2xl p-2 sm:p-3 shadow-2xl select-none mx-auto"
      style={{
        backgroundColor: theme.boardFrameBg,
        border: `3px solid ${theme.boardFrameBorder}`,
        boxShadow: '0 22px 48px -12px rgba(0,0,0,0.42)',
      }}
    >
      {/* 15x15 Grid */}
      <div
        className="relative w-full h-full grid rounded-lg overflow-hidden"
        style={{
          gridTemplateColumns: 'repeat(15, minmax(0, 1fr))',
          gridTemplateRows: 'repeat(15, minmax(0, 1fr))',
          border: `1.5px solid ${theme.tileBorder}`,
        }}
      >
        {/* 4 Home Yards */}
        {renderYard('red', 'col-start-1 col-end-7 row-start-1 row-end-7')}
        {renderYard('green', 'col-start-10 col-end-16 row-start-1 row-end-7')}
        {renderYard('blue', 'col-start-1 col-end-7 row-start-10 row-end-16')}
        {renderYard('yellow', 'col-start-10 col-end-16 row-start-10 row-end-16')}

        {/* 52 Outer Cells + 20 Home Stretch Cells */}
        {trackCells}

        {/* Center 3x3 Finish Hub */}
        <div
          className="col-start-7 col-end-10 row-start-7 row-end-10 relative"
          style={{ backgroundColor: theme.centerHubBg }}
        >
          <svg viewBox="0 0 100 100" className="w-full h-full block">
            {/* Red Seat Left Triangle */}
            <polygon
              points="0,0 50,50 0,100"
              fill={theme.colors[getSeatVisualColor(players, 'red')].main}
              stroke={theme.tileBorder}
              strokeWidth="1.5"
            />
            {/* Green Seat Top Triangle */}
            <polygon
              points="0,0 100,0 50,50"
              fill={theme.colors[getSeatVisualColor(players, 'green')].main}
              stroke={theme.tileBorder}
              strokeWidth="1.5"
            />
            {/* Yellow Seat Right Triangle */}
            <polygon
              points="100,0 100,100 50,50"
              fill={theme.colors[getSeatVisualColor(players, 'yellow')].main}
              stroke={theme.tileBorder}
              strokeWidth="1.5"
            />
            {/* Blue Seat Bottom Triangle */}
            <polygon
              points="0,100 50,50 100,100"
              fill={theme.colors[getSeatVisualColor(players, 'blue')].main}
              stroke={theme.tileBorder}
              strokeWidth="1.5"
            />
            {/* Center Crown Medallion */}
            <circle
              cx="50"
              cy="50"
              r="14"
              fill={theme.centerHubBg}
              stroke={theme.boardFrameBorder}
              strokeWidth="2"
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <Crown
              className="w-[22%] h-[22%]"
              style={{ color: theme.starColor }}
              strokeWidth={2.2}
            />
          </div>
        </div>

        {/* Floating Token Layer */}
        <div className="absolute inset-0 pointer-events-none">
          {renderedTokens.map((item) => {
            const isPlayable =
              canSelectToken &&
              item.token.color === controllingTokenColor &&
              legalTokenIds.includes(item.token.id);

            const keyId = `${item.token.color}-${item.token.id}`;
            return (
              <LudoToken
                key={keyId}
                seatColor={item.token.color}
                visualColor={getSeatVisualColor(players, item.token.color)}
                tokenId={item.token.id}
                x={item.x}
                y={item.y}
                stackIndex={item.stackIndex}
                stackTotal={item.stackTotal}
                isPlayable={isPlayable}
                isHopping={hoppingTokenKey === keyId}
                isFinished={item.token.step === 56}
                tokenStyle={getSeatTokenStyle(players, item.token.color, tokenStyle)}
                theme={theme}
                fastAnimations={fastAnimations}
                onSelect={() => onSelectToken(item.token.id)}
              />
            );
          })}

          {/* Capture Burst Animations */}
          {captureBursts.map((burst) => (
            <div
              key={burst.id}
              style={{
                left: `${(burst.x / 15) * 100}%`,
                top: `${(burst.y / 15) * 100}%`,
                borderColor:
                  theme.colors[getSeatVisualColor(players, burst.color)].main,
              }}
              className="absolute w-10 h-10 rounded-full border-4 animate-capture-ring pointer-events-none z-50"
            />
          ))}
        </div>
      </div>
    </div>
  );
};
