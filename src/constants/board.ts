import { BoardThemeId, DiceStyleId, PlayerColor, PlayerConfig, TokenColorId, TokenStyleId } from '../types/ludo';

export interface GridCoord {
  row: number;
  col: number;
}

/**
 * 52-square clockwise perimeter track on a 15x15 Ludo grid (0..14).
 * Index 0 is Red's start square (row 6, col 1).
 */
export const OUTER_TRACK: GridCoord[] = [
  { row: 6, col: 1 }, // 0 - Red Start (Safe)
  { row: 6, col: 2 }, // 1
  { row: 6, col: 3 }, // 2
  { row: 6, col: 4 }, // 3
  { row: 6, col: 5 }, // 4
  { row: 5, col: 6 }, // 5
  { row: 4, col: 6 }, // 6
  { row: 3, col: 6 }, // 7
  { row: 2, col: 6 }, // 8 - Star Safe
  { row: 1, col: 6 }, // 9
  { row: 0, col: 6 }, // 10
  { row: 0, col: 7 }, // 11
  { row: 0, col: 8 }, // 12
  { row: 1, col: 8 }, // 13 - Green Start (Safe)
  { row: 2, col: 8 }, // 14
  { row: 3, col: 8 }, // 15
  { row: 4, col: 8 }, // 16
  { row: 5, col: 8 }, // 17
  { row: 6, col: 9 }, // 18
  { row: 6, col: 10 }, // 19
  { row: 6, col: 11 }, // 20
  { row: 6, col: 12 }, // 21 - Star Safe
  { row: 6, col: 13 }, // 22
  { row: 6, col: 14 }, // 23
  { row: 7, col: 14 }, // 24
  { row: 8, col: 14 }, // 25
  { row: 8, col: 13 }, // 26 - Yellow Start (Safe)
  { row: 8, col: 12 }, // 27
  { row: 8, col: 11 }, // 28
  { row: 8, col: 10 }, // 29
  { row: 8, col: 9 }, // 30
  { row: 9, col: 8 }, // 31
  { row: 10, col: 8 }, // 32
  { row: 11, col: 8 }, // 33
  { row: 12, col: 8 }, // 34 - Star Safe
  { row: 13, col: 8 }, // 35
  { row: 14, col: 8 }, // 36
  { row: 14, col: 7 }, // 37
  { row: 14, col: 6 }, // 38
  { row: 13, col: 6 }, // 39 - Blue Start (Safe)
  { row: 12, col: 6 }, // 40
  { row: 11, col: 6 }, // 41
  { row: 10, col: 6 }, // 42
  { row: 9, col: 6 }, // 43
  { row: 8, col: 5 }, // 44
  { row: 8, col: 4 }, // 45
  { row: 8, col: 3 }, // 46
  { row: 8, col: 2 }, // 47 - Star Safe
  { row: 8, col: 1 }, // 48
  { row: 8, col: 0 }, // 49
  { row: 7, col: 0 }, // 50
  { row: 6, col: 0 }, // 51
];

export const START_TRACK_INDEX: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const SAFE_TRACK_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);
export const STAR_TRACK_INDICES = new Set<number>([8, 21, 34, 47]);

export const HOME_STRETCH_COORDS: Record<PlayerColor, GridCoord[]> = {
  red: [
    { row: 7, col: 1 },
    { row: 7, col: 2 },
    { row: 7, col: 3 },
    { row: 7, col: 4 },
    { row: 7, col: 5 },
  ],
  green: [
    { row: 1, col: 7 },
    { row: 2, col: 7 },
    { row: 3, col: 7 },
    { row: 4, col: 7 },
    { row: 5, col: 7 },
  ],
  yellow: [
    { row: 7, col: 13 },
    { row: 7, col: 12 },
    { row: 7, col: 11 },
    { row: 7, col: 10 },
    { row: 7, col: 9 },
  ],
  blue: [
    { row: 13, col: 7 },
    { row: 12, col: 7 },
    { row: 11, col: 7 },
    { row: 10, col: 7 },
    { row: 9, col: 7 },
  ],
};

/**
 * Center positions in 0..15 board coordinate space for each token inside its Home Yard.
 */
export const YARD_TOKEN_POSITIONS: Record<PlayerColor, Array<{ x: number; y: number }>> = {
  red: [
    { x: 2.0, y: 2.0 },
    { x: 4.0, y: 2.0 },
    { x: 2.0, y: 4.0 },
    { x: 4.0, y: 4.0 },
  ],
  green: [
    { x: 11.0, y: 2.0 },
    { x: 13.0, y: 2.0 },
    { x: 11.0, y: 4.0 },
    { x: 13.0, y: 4.0 },
  ],
  yellow: [
    { x: 11.0, y: 11.0 },
    { x: 13.0, y: 11.0 },
    { x: 11.0, y: 13.0 },
    { x: 13.0, y: 13.0 },
  ],
  blue: [
    { x: 2.0, y: 11.0 },
    { x: 4.0, y: 11.0 },
    { x: 2.0, y: 13.0 },
    { x: 4.0, y: 13.0 },
  ],
};

/**
 * Center positions inside the 3x3 Finish Hub (rows 6..9, cols 6..9).
 */
export const FINISH_TRIANGLE_POSITIONS: Record<PlayerColor, Array<{ x: number; y: number }>> = {
  red: [
    { x: 6.38, y: 7.12 },
    { x: 6.38, y: 7.88 },
    { x: 6.72, y: 7.36 },
    { x: 6.72, y: 7.64 },
  ],
  green: [
    { x: 7.12, y: 6.38 },
    { x: 7.88, y: 6.38 },
    { x: 7.36, y: 6.72 },
    { x: 7.64, y: 6.72 },
  ],
  yellow: [
    { x: 8.62, y: 7.12 },
    { x: 8.62, y: 7.88 },
    { x: 8.28, y: 7.36 },
    { x: 8.28, y: 7.64 },
  ],
  blue: [
    { x: 7.12, y: 8.62 },
    { x: 7.88, y: 8.62 },
    { x: 7.36, y: 8.28 },
    { x: 7.64, y: 8.28 },
  ],
};

export function getOuterTrackIndex(color: PlayerColor, step: number): number | null {
  if (step < 0 || step > 50) return null;
  return (START_TRACK_INDEX[color] + step) % 52;
}

export function getTokenBoardPoint(
  color: PlayerColor,
  tokenId: number,
  step: number
): { x: number; y: number; key: string } {
  if (step === -1) {
    const pos = YARD_TOKEN_POSITIONS[color][tokenId];
    return { x: pos.x, y: pos.y, key: `yard-${color}-${tokenId}` };
  }
  if (step >= 0 && step <= 50) {
    const idx = (START_TRACK_INDEX[color] + step) % 52;
    const cell = OUTER_TRACK[idx];
    return { x: cell.col + 0.5, y: cell.row + 0.5, key: `track-${idx}` };
  }
  if (step >= 51 && step <= 55) {
    const cell = HOME_STRETCH_COORDS[color][step - 51];
    return { x: cell.col + 0.5, y: cell.row + 0.5, key: `home-${color}-${step}` };
  }
  const fin = FINISH_TRIANGLE_POSITIONS[color][tokenId];
  return { x: fin.x, y: fin.y, key: `finish-${color}-${tokenId}` };
}

export type { BoardThemeDefinition, ColorPaletteEntry } from '../types/ludo';
import type { BoardThemeDefinition } from '../types/ludo';

export const BOARD_THEMES: Record<BoardThemeId, BoardThemeDefinition> = {
  'royal-wood': {
    id: 'royal-wood',
    nameBn: 'রয়্যাল কাঠ',
    nameEn: 'Royal Wood',
    descBn: 'হস্তনির্মিত মেহগনি কাঠ ও আইভরি বোর্ড',
    descEn: 'Handcrafted mahogany wood & warm ivory',
    isDark: false,
    appBg: '#F6F1E7',
    surfaceBg: '#FFFDF8',
    surfaceBorder: '#E5DCCB',
    textPrimary: '#241811',
    textMuted: '#6D5B4E',
    accentBg: '#8B3A1E',
    accentText: '#FFFFFF',
    boardFrameBg: '#4E2A17',
    boardFrameBorder: '#351A0D',
    tileBg: '#FFFDF8',
    tileAltBg: '#F5EDE0',
    tileBorder: '#D8C9B4',
    starColor: '#A16207',
    yardInnerBg: '#FFFDF8',
    centerHubBg: '#FFFDF8',
    colors: {
      red: { main: '#C92A2A', dark: '#8F1919', light: '#F06565', softBg: '#FEE2E2', text: '#991B1B', ring: '#FCA5A5' },
      green: { main: '#1B7A43', dark: '#0E522B', light: '#40A86B', softBg: '#DCFCE7', text: '#166534', ring: '#86EFAC' },
      yellow: { main: '#D99100', dark: '#9A6300', light: '#F6BE3D', softBg: '#FEF3C7', text: '#92400E', ring: '#FCD34D' },
      blue: { main: '#1E56B5', dark: '#12387B', light: '#4D84E2', softBg: '#DBEAFE', text: '#1E40AF', ring: '#93C5FD' },
      purple: { main: '#7E22CE', dark: '#581C87', light: '#A855F7', softBg: '#F3E8FF', text: '#6B21A8', ring: '#D8B4FE' },
    },
  },
  'imperial-felt': {
    id: 'imperial-felt',
    nameBn: 'সম্রাট মখমল',
    nameEn: 'Imperial Felt',
    descBn: 'সবুজ ক্লাসিক টেবিল ও সোনালি কারুকাজ',
    descEn: 'Emerald casino felt & antique brass',
    isDark: true,
    appBg: '#0B281E',
    surfaceBg: '#12382B',
    surfaceBorder: '#235946',
    textPrimary: '#F6F3EA',
    textMuted: '#A7C7B9',
    accentBg: '#D4A024',
    accentText: '#1A1304',
    boardFrameBg: '#1E140B',
    boardFrameBorder: '#C7962D',
    tileBg: '#F7F3E9',
    tileAltBg: '#EAE2D0',
    tileBorder: '#CFC3AA',
    starColor: '#B47B0A',
    yardInnerBg: '#FAF7EF',
    centerHubBg: '#FAF7EF',
    colors: {
      red: { main: '#C82333', dark: '#88131E', light: '#EB5764', softBg: '#3D151B', text: '#FCA5A5', ring: '#F87171' },
      green: { main: '#15803D', dark: '#0D5227', light: '#34B465', softBg: '#133C26', text: '#86EFAC', ring: '#4ADE80' },
      yellow: { main: '#D4940A', dark: '#916300', light: '#F2BC3C', softBg: '#3B2C0A', text: '#FDE68A', ring: '#FBBF24' },
      blue: { main: '#1D5FD1', dark: '#123D8B', light: '#538EF0', softBg: '#132B4C', text: '#93C5FD', ring: '#60A5FA' },
      purple: { main: '#8B5CF6', dark: '#5B21B6', light: '#A78BFA', softBg: '#2E1065', text: '#DDD6FE', ring: '#C4B5FD' },
    },
  },
  'nordic-slate': {
    id: 'nordic-slate',
    nameBn: 'আধুনিক স্লেট',
    nameEn: 'Nordic Slate',
    descBn: 'মিনিমাল আর্কিটেকচারাল ও ম্যাট প্যাস্টেল',
    descEn: 'Crisp alabaster & modern matte tones',
    isDark: false,
    appBg: '#F1F4F8',
    surfaceBg: '#FFFFFF',
    surfaceBorder: '#DCE3EC',
    textPrimary: '#0F172A',
    textMuted: '#475569',
    accentBg: '#0F172A',
    accentText: '#FFFFFF',
    boardFrameBg: '#1E293B',
    boardFrameBorder: '#0F172A',
    tileBg: '#FFFFFF',
    tileAltBg: '#F8FAFC',
    tileBorder: '#CBD5E1',
    starColor: '#475569',
    yardInnerBg: '#FFFFFF',
    centerHubBg: '#FFFFFF',
    colors: {
      red: { main: '#E11D48', dark: '#9F1239', light: '#FB7185', softBg: '#FFE4E6', text: '#9F1239', ring: '#FDA4AF' },
      green: { main: '#059669', dark: '#065F46', light: '#34D399', softBg: '#D1FAE5', text: '#065F46', ring: '#6EE7B7' },
      yellow: { main: '#EAB308', dark: '#A16207', light: '#FDE047', softBg: '#FEF9C3', text: '#854D0E', ring: '#FDE047' },
      blue: { main: '#2563EB', dark: '#1E40AF', light: '#60A5FA', softBg: '#DBEAFE', text: '#1E40AF', ring: '#93C5FD' },
      purple: { main: '#7C3AED', dark: '#5B21B6', light: '#A78BFA', softBg: '#EDE9FE', text: '#5B21B6', ring: '#C4B5FD' },
    },
  },
  'midnight-star': {
    id: 'midnight-star',
    nameBn: 'রাতের আসর',
    nameEn: 'Midnight Star',
    descBn: 'গভীর নীল রাত ও উজ্জ্বল রত্ন গুঁটি',
    descEn: 'Deep obsidian night & luminous jewels',
    isDark: true,
    appBg: '#0B1020',
    surfaceBg: '#141B33',
    surfaceBorder: '#283358',
    textPrimary: '#F1F5F9',
    textMuted: '#94A3B8',
    accentBg: '#38BDF8',
    accentText: '#081020',
    boardFrameBg: '#0D1326',
    boardFrameBorder: '#334173',
    tileBg: '#1A2342',
    tileAltBg: '#1E294D',
    tileBorder: '#2E3C6E',
    starColor: '#FBBF24',
    yardInnerBg: '#121932',
    centerHubBg: '#121932',
    colors: {
      red: { main: '#F43F5E', dark: '#BE123C', light: '#FB7185', softBg: '#3A1221', text: '#FDA4AF', ring: '#FDA4AF' },
      green: { main: '#10B981', dark: '#047857', light: '#34D399', softBg: '#0D3329', text: '#6EE7B7', ring: '#6EE7B7' },
      yellow: { main: '#F59E0B', dark: '#B45309', light: '#FCD34D', softBg: '#38250A', text: '#FDE68A', ring: '#FCD34D' },
      blue: { main: '#3B82F6', dark: '#1D4ED8', light: '#60A5FA', softBg: '#13274B', text: '#93C5FD', ring: '#93C5FD' },
      purple: { main: '#A855F7', dark: '#7E22CE', light: '#C084FC', softBg: '#31124B', text: '#E9D5FF', ring: '#D8B4FE' },
    },
  },
  'festive-terracotta': {
    id: 'festive-terracotta',
    nameBn: 'বাংলার উৎসব',
    nameEn: 'Festive Bengal',
    descBn: 'পোড়ামাটি, আলপনা ও উৎসবের রঙ',
    descEn: 'Warm terracotta, alpona cream & festive hues',
    isDark: false,
    appBg: '#F9F2EC',
    surfaceBg: '#FFFFFF',
    surfaceBorder: '#EAD8C8',
    textPrimary: '#2D160E',
    textMuted: '#785545',
    accentBg: '#B93822',
    accentText: '#FFFFFF',
    boardFrameBg: '#7C2D12',
    boardFrameBorder: '#571D0A',
    tileBg: '#FFFBF7',
    tileAltBg: '#FCEEE3',
    tileBorder: '#E6CBB6',
    starColor: '#B45309',
    yardInnerBg: '#FFFBF7',
    centerHubBg: '#FFFBF7',
    colors: {
      red: { main: '#B91C1C', dark: '#7F1D1D', light: '#EF4444', softBg: '#FEE2E2', text: '#991B1B', ring: '#FCA5A5' },
      green: { main: '#0F766E', dark: '#115E59', light: '#2DD4BF', softBg: '#CCFBF1', text: '#115E59', ring: '#5EEAD4' },
      yellow: { main: '#D97706', dark: '#92400E', light: '#FBBF24', softBg: '#FEF3C7', text: '#92400E', ring: '#FCD34D' },
      blue: { main: '#4338CA', dark: '#312E81', light: '#818CF8', softBg: '#E0E7FF', text: '#3730A3', ring: '#A5B4FC' },
      purple: { main: '#9D174D', dark: '#831843', light: '#F472B6', softBg: '#FCE7F3', text: '#831843', ring: '#F9A8D4' },
    },
  },
};

export const TOKEN_STYLES: Array<{
  id: TokenStyleId;
  nameBn: string;
  nameEn: string;
}> = [
  { id: 'car-fleet', nameBn: 'গাড়ি (৪ ধরন)', nameEn: 'Car Fleet' },
  { id: 'family-mix', nameBn: 'মানুষ (৪ ধরন)', nameEn: 'Family (4x)' },
  { id: 'human-man', nameBn: 'পুরুষ', nameEn: 'Man' },
  { id: 'human-woman', nameBn: 'নারী', nameEn: 'Woman' },
  { id: 'human-boy', nameBn: 'বাচ্চা (ছেলে)', nameEn: 'Boy' },
  { id: 'human-girl', nameBn: 'বাচ্চা (মেয়ে)', nameEn: 'Girl' },
  { id: 'classic-pawn', nameBn: 'ক্লাসিক গুঁটি', nameEn: 'Classic Pawn' },
  { id: 'royal-crown', nameBn: 'রাজকীয় মুকুট', nameEn: 'Royal Crown' },
  { id: 'jewel-crest', nameBn: 'রত্ন খচিত', nameEn: 'Jewel Crest' },
  { id: 'star-medallion', nameBn: 'তারকা পদক', nameEn: 'Star Medal' },
  { id: 'lotus-petal', nameBn: 'শাপলা পদ্ম', nameEn: 'Bengal Lotus' },
  { id: 'royal-castle', nameBn: 'রাজকীয় কেল্লা', nameEn: 'Royal Castle' },
  { id: 'warrior-shield', nameBn: 'বীর ঢাল', nameEn: 'Warrior Shield' },
  { id: 'sun-chakra', nameBn: 'সূর্য চক্র', nameEn: 'Sun Chakra' },
];

export const DICE_STYLES: Array<{
  id: DiceStyleId;
  nameBn: string;
  nameEn: string;
}> = [
  { id: 'classic-ivory', nameBn: 'ক্লাসিক আইভরি', nameEn: 'Classic Ivory' },
  { id: 'royal-gold', nameBn: 'রাজকীয় সোনা', nameEn: 'Royal Gold' },
  { id: 'obsidian-matte', nameBn: 'ব্ল্যাক ডায়মন্ড', nameEn: 'Black Diamond' },
  { id: 'crystal-glass', nameBn: 'স্ফটিক কাঁচ', nameEn: 'Crystal Glass' },
  { id: 'wooden-craft', nameBn: 'কাঠের খোদাই', nameEn: 'Carved Wood' },
  { id: 'bengali-numeral', nameBn: 'বাংলা সংখ্যা', nameEn: 'Bengali Digits' },
];

export const PLAYER_ORDER: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

export const TOKEN_COLOR_ORDER: TokenColorId[] = ['red', 'green', 'yellow', 'blue', 'purple'];

export const COLOR_LABELS: Record<TokenColorId, { bn: string; en: string }> = {
  red: { bn: 'লাল', en: 'Red' },
  green: { bn: 'সবুজ', en: 'Green' },
  yellow: { bn: 'হলুদ', en: 'Yellow' },
  blue: { bn: 'নীল', en: 'Blue' },
  purple: { bn: 'বেগুনি', en: 'Purple' },
};

export function getSeatVisualColor(
  players: PlayerConfig[],
  seatColor: PlayerColor
): TokenColorId {
  const found = players.find((p) => p.color === seatColor);
  return found?.tokenColor ?? seatColor;
}

export function getSeatTokenStyle(
  players: PlayerConfig[],
  seatColor: PlayerColor,
  defaultStyle: TokenStyleId
): TokenStyleId {
  const found = players.find((p) => p.color === seatColor);
  return found?.tokenStyle ?? defaultStyle;
}
