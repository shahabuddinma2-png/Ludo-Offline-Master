import { SAFE_TRACK_INDICES, getOuterTrackIndex } from '../constants/board';
import { MatchState, PlayerColor } from '../types/ludo';
import {
  findCapturableOpponents,
  getDestinationStep,
  getLegalTokenIds,
  getPlayerTeam,
} from './engine';

/**
 * Evaluates all legal moves for a Computer AI player (moving its own or partner's tokens in 2v2 mode).
 */
export function chooseBestAiToken(
  state: MatchState,
  tokenColor: PlayerColor,
  diceValue: number,
  options?: { avoidWinningAgainstColor?: PlayerColor | null }
): number | null {
  const legalIds = getLegalTokenIds(state.tokens, tokenColor, diceValue);
  if (legalIds.length === 0) return null;
  if (legalIds.length === 1) return legalIds[0];

  const avoidWinnerColor = options?.avoidWinningAgainstColor ?? null;
  const moverTeam = getPlayerTeam(tokenColor);
  const shouldThrowAgainstWinner = Boolean(
    avoidWinnerColor &&
      avoidWinnerColor !== tokenColor &&
      (!state.teamMode || getPlayerTeam(avoidWinnerColor) !== moverTeam)
  );

  let bestId = legalIds[0];
  let bestScore = -Infinity;

  const targetTokens = state.tokens[tokenColor];
  const activeOpponents = state.activeOrder.filter((c) => {
    if (c === tokenColor) return false;
    if (state.teamMode && getPlayerTeam(c) === moverTeam) return false;
    return !state.winners.includes(c);
  });

  const isTrackSquareDangerous = (
    trackIdx: number,
    onlyColor?: PlayerColor
  ): boolean => {
    if (SAFE_TRACK_INDICES.has(trackIdx)) return false;
    const colorsToCheck = onlyColor ? [onlyColor] : activeOpponents;
    for (const oppColor of colorsToCheck) {
      for (const oppToken of state.tokens[oppColor]) {
        if (oppToken.step >= 0 && oppToken.step <= 50) {
          const oppIdx = getOuterTrackIndex(oppColor, oppToken.step);
          if (oppIdx === null) continue;
          const dist = (trackIdx - oppIdx + 52) % 52;
          if (dist >= 1 && dist <= 6 && oppToken.step + dist <= 50) {
            return true;
          }
        }
      }
    }
    return false;
  };

  for (const tokenId of legalIds) {
    const token = targetTokens.find((t) => t.id === tokenId)!;
    const destStep = getDestinationStep(token.step, diceValue);
    let score = 0;

    const captures = findCapturableOpponents(
      state.tokens,
      tokenColor,
      destStep,
      state.activeOrder,
      state.teamMode
    );
    const destTrackIdx = getOuterTrackIndex(tokenColor, destStep);
    const currTrackIdx = getOuterTrackIndex(tokenColor, token.step);

    if (shouldThrowAgainstWinner && avoidWinnerColor) {
      // Winner-locked mode: AI avoids capturing the designated winner and avoids rushing home
      const hitsFavored = captures.some(
        (cap) =>
          cap.color === avoidWinnerColor ||
          (state.teamMode &&
            getPlayerTeam(cap.color) === getPlayerTeam(avoidWinnerColor))
      );
      if (hitsFavored) {
        score -= 500;
      } else if (captures.length > 0) {
        score -= 120;
      }

      if (destStep === 56) {
        score -= 220;
      } else if (token.step <= 50 && destStep >= 51 && destStep < 56) {
        score -= 90;
      }

      if (destTrackIdx !== null) {
        if (SAFE_TRACK_INDICES.has(destTrackIdx)) {
          score -= 70;
        }
        // Stepping where the favored winner can capture this AI token helps the winner
        if (isTrackSquareDangerous(destTrackIdx, avoidWinnerColor)) {
          score += 90;
        }
      }

      if (currTrackIdx !== null && SAFE_TRACK_INDICES.has(currTrackIdx)) {
        score += 55;
      }

      // Move lagging tokens slowly rather than advancing near finish
      score -= destStep * 0.75;
      score += Math.random() * 2;
    } else {
      // 1. Reaching exact Home Finish triangle
      if (destStep === 56) {
        score += 180;
      }

      // 2. Capturing an opponent token (respecting teamMode)
      if (captures.length > 0) {
        const oppProgressBonus = captures.reduce((sum, cap) => {
          const capTok = state.tokens[cap.color].find((t) => t.id === cap.tokenId);
          return sum + (capTok ? capTok.step * 1.4 : 20);
        }, 0);
        score += 220 + oppProgressBonus;
      }

      // 3. Bringing a token out of Yard on a 6
      if (token.step === -1 && destStep === 0) {
        const tokensOut = targetTokens.filter((t) => t.step >= 0 && t.step < 56).length;
        score += tokensOut === 0 ? 190 : tokensOut === 1 ? 120 : 80;
      }

      // 4. Entering colored Home Stretch (completely safe from capture)
      if (token.step <= 50 && destStep >= 51 && destStep < 56) {
        score += 130;
      }

      // 5. Landing on a Safe Square
      if (destTrackIdx !== null && SAFE_TRACK_INDICES.has(destTrackIdx)) {
        score += 65;
      }

      // 6. Danger assessment: escaping danger vs walking into danger
      if (currTrackIdx !== null) {
        if (SAFE_TRACK_INDICES.has(currTrackIdx)) {
          score -= 18;
        } else if (isTrackSquareDangerous(currTrackIdx)) {
          score += 55 + token.step * 0.6;
        }
      }

      if (destTrackIdx !== null && isTrackSquareDangerous(destTrackIdx)) {
        score -= 48 + destStep * 0.5;
      }

      // 7. Prefer advancing further tokens gently, plus tiny tie-breaker noise
      score += destStep * 0.45 + Math.random() * 4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = tokenId;
    }
  }

  return bestId;
}
