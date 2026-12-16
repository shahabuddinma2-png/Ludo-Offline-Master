export type PlayerColor = 'red' | 'green' | 'yellow' | 'blue';

export type TokenColorId = 'red' | 'green' | 'yellow' | 'blue' | 'purple';

export type PlayerControlType = 'human' | 'ai';

export type BoardThemeId =
  | 'royal-wood'
  | 'imperial-felt'
  | 'nordic-slate'
  | 'midnight-star'
  | 'festive-terracotta';

export type TokenStyleId =
  | 'classic-pawn'
  | 'royal-crown'
  | 'jewel-crest'
  | 'star-medallion'
  | 'lotus-petal'
  | 'royal-castle'
  | 'warrior-shield'
  | 'sun-chakra'
  | 'car-fleet'
  | 'family-mix'
  | 'human-man'
  | 'human-woman'
  | 'human-boy'
  | 'human-girl';

export type DiceStyleId =
  | 'classic-ivory'
  | 'royal-gold'
  | 'obsidian-matte'
  | 'crystal-glass'
  | 'wooden-craft'
  | 'bengali-numeral';

export type Language = 'bn' | 'en';

export type GameMode = 'solo-2' | 'solo-3' | 'solo-4' | 'team-2v2';

export type TeamId = 'A' | 'B';

export type AppScreen = 'LOBBY' | 'PLAYING';

export type TurnPhase = 'WAIT_ROLL' | 'ROLLING' | 'WAIT_MOVE' | 'ANIMATING' | 'GAME_OVER';

export type UserRole = 'player' | 'admin';

export type DevicePlatform = 'mobile' | 'desktop';

export type PaymentMethod = 'bkash' | 'nagad' | 'rocket' | 'other';

export type WithdrawPaymentMethod = 'bkash' | 'nagad' | 'rocket';

export interface TokenState {
  id: number; // 0..3
  color: PlayerColor;
  /**
   * -1 = inside home yard
   * 0..50 = outer 52-cell track offset from player's start square
   * 51..55 = colored home stretch column
   * 56 = finished in center home triangle
   */
  step: number;
}

export interface PlayerConfig {
  color: PlayerColor;
  tokenColor?: TokenColorId;
  tokenStyle?: TokenStyleId;
  name: string;
  control: PlayerControlType;
  active: boolean;
}

export interface PlayerStats {
  captures: number;
  sixes: number;
  moves: number;
}

export interface GameRulesConfig {
  threeSixesForfeit: boolean;
  autoMoveSingle: boolean;
  fastAnimations: boolean;
}

export interface MatchState {
  gameMode: GameMode;
  teamMode: boolean;
  players: PlayerConfig[];
  tokens: Record<PlayerColor, TokenState[]>;
  currentTurnIndex: number; // index into activePlayers
  activeOrder: PlayerColor[];
  phase: TurnPhase;
  diceValue: number | null;
  lastDiceByPlayer: Record<PlayerColor, number | null>;
  consecutiveSixes: number;
  winners: PlayerColor[];
  winningTeam: TeamId | null;
  stats: Record<PlayerColor, PlayerStats>;
  turnCount: number;
  lastEventText: string;
  rules: GameRulesConfig;
}

export interface SavedLifetimeStats {
  matchesPlayed: number;
  humanWins: number;
  aiWins: number;
  totalCaptures: number;
}

export interface CaptureBurst {
  id: string;
  x: number; // 0..15 grid coordinate
  y: number; // 0..15 grid coordinate
  color: PlayerColor;
}

export interface ColorPaletteEntry {
  main: string;
  dark: string;
  light: string;
  softBg: string;
  text: string;
  ring: string;
}

export interface BoardThemeDefinition {
  id: BoardThemeId;
  nameBn: string;
  nameEn: string;
  descBn: string;
  descEn: string;
  isDark: boolean;
  appBg: string;
  surfaceBg: string;
  surfaceBorder: string;
  textPrimary: string;
  textMuted: string;
  accentBg: string;
  accentText: string;
  boardFrameBg: string;
  boardFrameBorder: string;
  tileBg: string;
  tileAltBg: string;
  tileBorder: string;
  starColor: string;
  yardInnerBg: string;
  centerHubBg: string;
  colors: Record<TokenColorId, ColorPaletteEntry>;
}

export interface OnlineSeat {
  uid: string | null;
  name: string;
  tokenColor: TokenColorId;
  tokenStyle: TokenStyleId;
  active: boolean;
}

export interface OnlineMatchPayload {
  activeOrder: PlayerColor[];
  currentTurnIndex: number;
  phase: TurnPhase;
  tokens: Record<PlayerColor, number[]>;
  diceValue: number | null;
  lastDiceByPlayer: Record<PlayerColor, number | null>;
  consecutiveSixes: number;
  winners: PlayerColor[];
  winningTeam: TeamId | null;
  stats: Record<PlayerColor, PlayerStats>;
  turnCount: number;
  lastEventText: string;
  threeSixesForfeit: boolean;
  autoMoveSingle: boolean;
  lastControlSeq?: Partial<Record<PlayerColor, number>>;
}

export interface RoomForcedDiceEntry {
  value: number; // 1..6
  seq: number;
}

export interface RoomAdminControl {
  forcedDice?: Partial<Record<PlayerColor, RoomForcedDiceEntry>>;
  favoredColor?: PlayerColor | null;
  winProbabilityBias?: number; // 0..100
  blockedSixColors?: PlayerColor[];
  boostedSixColors?: PlayerColor[];
}

export interface UserDiceRule {
  nextDice?: number | null;
  nextDiceSeq?: number;
  blockSixes?: boolean;
  boostSixes?: boolean;
  makeWinner?: boolean;
}

export interface OnlineRoomDoc {
  roomCode: string;
  hostUid: string;
  status: 'waiting' | 'playing' | 'finished';
  gameMode: GameMode;
  maxPlayers: number;
  entryFee?: number;
  prizeClaimedUids?: string[];
  memberUids: string[];
  seats: Record<PlayerColor, OnlineSeat>;
  match: OnlineMatchPayload;
  adminControl?: RoomAdminControl;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LiveSessionDoc {
  uid: string;
  displayName: string;
  accountHandle?: string;
  gameType: 'cpu';
  gameMode: GameMode;
  status: 'playing' | 'finished';
  stake?: number;
  seats: Record<PlayerColor, OnlineSeat>;
  match: OnlineMatchPayload;
  updatedAt?: unknown;
}

export interface UserWalletStats {
  uid: string;
  displayName: string;
  accountHandle?: string;
  matchesPlayed: number;
  wins: number;
  coins: number;
  activeStake: number;
  role: UserRole;
  isBlocked: boolean;
  isOnline?: boolean;
  subAdminUntil: number;
  devicePlatform?: DevicePlatform;
  userAgent?: string;
  lastLoginAt?: unknown;
  diceRule?: UserDiceRule;
  consumedDiceSeq?: number;
  updatedAt?: unknown;
}

export interface CoinRequestDoc {
  id: string;
  uid: string;
  userName: string;
  amount: number;
  paymentMethod?: PaymentMethod;
  senderNumber?: string;
  txId?: string;
  screenshotUrl?: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  reviewedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WithdrawRequestDoc {
  id: string;
  uid: string;
  userName: string;
  amount: number;
  bdtAmount: number;
  paymentMethod: WithdrawPaymentMethod;
  accountNumber: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  reviewedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShopConfigDoc {
  packAmounts: number[];
  paymentInstructions: string;
  bkashNumber?: string;
  nagadNumber?: string;
  rocketNumber?: string;
  coinRate?: number;
  updatedAt?: unknown;
}

export interface OfflinePlayerRule {
  blocked?: boolean;
  nextDice?: number | null;
  nextDiceSeq?: number;
  blockSixes?: boolean;
  boostSixes?: boolean;
  makeWinner?: boolean;
}

export interface OfflineRemoteControlState {
  rulesByColor: Partial<Record<PlayerColor, OfflinePlayerRule>>;
  consumedSeqByColor: Partial<Record<PlayerColor, number>>;
  forcedWinnerColor: PlayerColor | null;
  lastCommandText?: string;
  updatedAt: number;
}

export type OfflineRemoteCommand =
  | {
      type: 'FORCE_DICE';
      id: string;
      color: PlayerColor;
      value: number;
      seq: number;
    }
  | {
      type: 'SET_PLAYER_RULE';
      id: string;
      color: PlayerColor;
      patch: {
        blockSixes?: boolean;
        boostSixes?: boolean;
        makeWinner?: boolean;
      };
    }
  | {
      type: 'BLOCK_PLAYER';
      id: string;
      color: PlayerColor;
      blocked: boolean;
    }
  | {
      type: 'DECLARE_WINNER';
      id: string;
      color: PlayerColor;
    }
  | {
      type: 'RESET_RULES';
      id: string;
    }
  | {
      type: 'REQUEST_SYNC';
      id: string;
    };

export type OfflineRemoteHostPacket =
  | {
      type: 'STATE_SNAPSHOT';
      id: string;
      match: MatchState | null;
      control: OfflineRemoteControlState;
      sentAt: number;
    }
  | {
      type: 'COMMAND_ACK';
      id: string;
      commandId: string;
      ok: boolean;
      note?: string;
    };

