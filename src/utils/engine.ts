import {
  PLAYER_ORDER,
  SAFE_TRACK_INDICES,
  getOuterTrackIndex,
} from '../constants/board';
import {
  GameMode,
  GameRulesConfig,
  MatchState,
  PlayerColor,
  PlayerConfig,
  PlayerStats,
  TeamId,
  TokenState,
} from '../types/ludo';

export function getPlayerTeam(color: PlayerColor): TeamId {
  return color === 'red' || color === 'yellow' ? 'A' : 'B';
}

export function getPartnerColor(color: PlayerColor): PlayerColor {
  switch (color) {
    case 'red':
      return 'yellow';
    case 'yellow':
      return 'red';
    case 'green':
      return 'blue';
    case 'blue':
      return 'green';
  }
}

export function createInitialTokens(): Record<PlayerColor, TokenState[]> {
  return {
    red: [0, 1, 2, 3].map((id) => ({ id, color: 'red', step: -1 })),
    green: [0, 1, 2, 3].map((id) => ({ id, color: 'green', step: -1 })),
    yellow: [0, 1, 2, 3].map((id) => ({ id, color: 'yellow', step: -1 })),
    blue: [0, 1, 2, 3].map((id) => ({ id, color: 'blue', step: -1 })),
  };
}

export function createInitialStats(): Record<PlayerColor, PlayerStats> {
  return {
    red: { captures: 0, sixes: 0, moves: 0 },
    green: { captures: 0, sixes: 0, moves: 0 },
    yellow: { captures: 0, sixes: 0, moves: 0 },
    blue: { captures: 0, sixes: 0, moves: 0 },
  };
}

export function createNewMatch(
  players: PlayerConfig[],
  rules: GameRulesConfig,
  gameMode: GameMode
): MatchState {
  const activeOrder = PLAYER_ORDER.filter((color) =>
    players.some((p) => p.color === color && p.active)
  );
  return {
    gameMode,
    teamMode: gameMode === 'team-2v2',
    players,
    tokens: createInitialTokens(),
    currentTurnIndex: 0,
    activeOrder,
    phase: 'WAIT_ROLL',
    diceValue: null,
    lastDiceByPlayer: {
      red: null,
      green: null,
      yellow: null,
      blue: null,
    },
    consecutiveSixes: 0,
    winners: [],
    winningTeam: null,
    stats: createInitialStats(),
    turnCount: 1,
    lastEventText: '',
    rules,
  };
}

export function hasPlayerFinishedAll(
  tokens: Record<PlayerColor, TokenState[]>,
  color: PlayerColor
): boolean {
  return tokens[color].every((t) => t.step === 56);
}

/**
 * In 2v2 Partner Mode, once a player finishes all 4 of their own tokens,
 * they control their partner's tokens on their turn to help the team win!
 */
export function getControllingTokenColor(
  tokens: Record<PlayerColor, TokenState[]>,
  activeColor: PlayerColor,
  teamMode: boolean
): PlayerColor {
  if (!teamMode) return activeColor;
  if (!hasPlayerFinishedAll(tokens, activeColor)) return activeColor;
  const partner = getPartnerColor(activeColor);
  if (!hasPlayerFinishedAll(tokens, partner)) return partner;
  return activeColor;
}

export function hasTeamFinishedAll(
  tokens: Record<PlayerColor, TokenState[]>,
  team: TeamId
): boolean {
  if (team === 'A') {
    return hasPlayerFinishedAll(tokens, 'red') && hasPlayerFinishedAll(tokens, 'yellow');
  }
  return hasPlayerFinishedAll(tokens, 'green') && hasPlayerFinishedAll(tokens, 'blue');
}

export function getLegalTokenIds(
  tokens: Record<PlayerColor, TokenState[]>,
  color: PlayerColor,
  diceValue: number
): number[] {
  const list = tokens[color];
  const legal: number[] = [];
  for (const t of list) {
    if (t.step === -1) {
      if (diceValue === 6) legal.push(t.id);
    } else if (t.step < 56) {
      if (t.step + diceValue <= 56) legal.push(t.id);
    }
  }
  return legal;
}

export function getDestinationStep(currentStep: number, diceValue: number): number {
  if (currentStep === -1) {
    return diceValue === 6 ? 0 : -1;
  }
  return currentStep + diceValue;
}

export interface CapturedTarget {
  color: PlayerColor;
  tokenId: number;
}

export function findCapturableOpponents(
  tokens: Record<PlayerColor, TokenState[]>,
  moverColor: PlayerColor,
  destStep: number,
  activeOrder: PlayerColor[],
  teamMode: boolean = false
): CapturedTarget[] {
  if (destStep < 0 || destStep > 50) return [];
  const destTrackIdx = getOuterTrackIndex(moverColor, destStep);
  if (destTrackIdx === null || SAFE_TRACK_INDICES.has(destTrackIdx)) return [];

  const moverTeam = getPlayerTeam(moverColor);
  const captured: CapturedTarget[] = [];
  for (const oppColor of activeOrder) {
    if (oppColor === moverColor) continue;
    if (teamMode && getPlayerTeam(oppColor) === moverTeam) continue;

    for (const oppToken of tokens[oppColor]) {
      if (oppToken.step >= 0 && oppToken.step <= 50) {
        const oppTrackIdx = getOuterTrackIndex(oppColor, oppToken.step);
        if (oppTrackIdx === destTrackIdx) {
          captured.push({ color: oppColor, tokenId: oppToken.id });
        }
      }
    }
  }
  return captured;
}

export function getNextActiveTurnIndex(
  activeOrder: PlayerColor[],
  winners: PlayerColor[],
  currentIndex: number,
  teamMode: boolean = false,
  blockedColors: PlayerColor[] = []
): number {
  const blockedSet = new Set(blockedColors);
  const total = activeOrder.length;
  for (let offset = 1; offset <= total; offset++) {
    const candidateIdx = (currentIndex + offset) % total;
    const candidateColor = activeOrder[candidateIdx];
    if (blockedSet.has(candidateColor)) continue;
    // In team mode, players who finished still take turns to help their partner
    if (teamMode || !winners.includes(candidateColor)) {
      return candidateIdx;
    }
  }
  return currentIndex;
}

export function resolveDeclaredWinnerMatch(
  match: MatchState,
  winnerColor: PlayerColor,
  eventText: string
): MatchState {
  const activeWinner = match.activeOrder.includes(winnerColor)
    ? winnerColor
    : match.activeOrder[0];
  if (!activeWinner) return match;

  const winningTeam = match.teamMode ? getPlayerTeam(activeWinner) : null;
  const nextTokens: Record<PlayerColor, TokenState[]> = {
    red: match.tokens.red.map((tk) => ({ ...tk })),
    green: match.tokens.green.map((tk) => ({ ...tk })),
    yellow: match.tokens.yellow.map((tk) => ({ ...tk })),
    blue: match.tokens.blue.map((tk) => ({ ...tk })),
  };

  if (winningTeam) {
    const teamColors = match.activeOrder.filter(
      (c) => getPlayerTeam(c) === winningTeam
    );
    for (const c of teamColors) {
      nextTokens[c] = nextTokens[c].map((tk) => ({ ...tk, step: 56 }));
    }
    const nextWinners = Array.from(
      new Set<PlayerColor>([...teamColors, ...match.winners])
    );
    return {
      ...match,
      tokens: nextTokens,
      winners: nextWinners,
      winningTeam,
      phase: 'GAME_OVER',
      diceValue: null,
      lastEventText: eventText,
    };
  }

  nextTokens[activeWinner] = nextTokens[activeWinner].map((tk) => ({
    ...tk,
    step: 56,
  }));
  const nextWinners = [
    activeWinner,
    ...match.winners.filter((c) => c !== activeWinner),
  ];

  return {
    ...match,
    tokens: nextTokens,
    winners: nextWinners,
    winningTeam: null,
    phase: 'GAME_OVER',
    diceValue: null,
    lastEventText: eventText,
  };
}

