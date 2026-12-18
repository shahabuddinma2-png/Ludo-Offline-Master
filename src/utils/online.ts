import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import {
  PLAYER_ORDER,
  SAFE_TRACK_INDICES,
  getOuterTrackIndex,
} from '../constants/board';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  storage,
} from '../firebase';
import {
  CoinRequestDoc,
  DevicePlatform,
  GameMode,
  GameRulesConfig,
  LiveSessionDoc,
  MatchState,
  OnlineMatchPayload,
  OnlineRoomDoc,
  OnlineSeat,
  PaymentMethod,
  PlayerColor,
  PlayerConfig,
  RoomAdminControl,
  ShopConfigDoc,
  TokenColorId,
  TokenState,
  TokenStyleId,
  UserDiceRule,
  UserRole,
  UserWalletStats,
  WithdrawPaymentMethod,
  WithdrawRequestDoc,
} from '../types/ludo';
import {
  findCapturableOpponents,
  getControllingTokenColor,
  getDestinationStep,
  getLegalTokenIds,
  getPlayerTeam,
} from './engine';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const DEFAULT_SHOP_CONFIG: ShopConfigDoc = {
  packAmounts: [100, 500, 1000, 5000, 10000],
  paymentInstructions: '',
  bkashNumber: '',
  nagadNumber: '',
  rocketNumber: '',
  coinRate: 1,
};

export function getModeSeatOrder(mode: GameMode): PlayerColor[] {
  if (mode === 'solo-2') return ['red', 'yellow'];
  if (mode === 'solo-3') return ['red', 'green', 'yellow'];
  return ['red', 'green', 'yellow', 'blue'];
}

export function getModeMaxPlayers(mode: GameMode): number {
  if (mode === 'solo-2') return 2;
  if (mode === 'solo-3') return 3;
  return 4;
}

const VALID_TOKEN_COLORS: ReadonlySet<TokenColorId> = new Set([
  'red',
  'green',
  'yellow',
  'blue',
  'purple',
]);

const VALID_TOKEN_STYLES: ReadonlySet<TokenStyleId> = new Set([
  'classic-pawn',
  'royal-crown',
  'jewel-crest',
  'star-medallion',
  'lotus-petal',
  'royal-castle',
  'warrior-shield',
  'sun-chakra',
  'car-fleet',
  'family-mix',
  'human-man',
  'human-woman',
  'human-boy',
  'human-girl',
]);

function normalizeTokenColor(
  color: TokenColorId | undefined,
  fallback: PlayerColor
): TokenColorId {
  return color && VALID_TOKEN_COLORS.has(color) ? color : fallback;
}

function normalizeTokenStyle(style: TokenStyleId | undefined): TokenStyleId {
  return style && VALID_TOKEN_STYLES.has(style) ? style : 'classic-pawn';
}

export function sanitizeDisplayName(
  raw: string | null | undefined,
  fallback: string
): string {
  const cleaned = Array.from((raw ?? '').trim()).slice(0, 40).join('').trim();
  if (cleaned.length > 0) return cleaned;
  const safeFallback = Array.from((fallback || '').trim()).slice(0, 40).join('').trim();
  return safeFallback.length > 0 ? safeFallback : 'Player';
}

export function detectDevicePlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)
  ) {
    return 'mobile';
  }
  if (
    typeof window !== 'undefined' &&
    navigator.maxTouchPoints > 1 &&
    window.innerWidth < 1024
  ) {
    return 'mobile';
  }
  return 'desktop';
}

export function getSafeUserAgent(): string {
  if (typeof navigator === 'undefined') return '';
  return Array.from(navigator.userAgent || '').slice(0, 240).join('');
}

export function deriveAccountHandle(user: User): string {
  const email = user.email ?? '';
  const phoneMatch = /^m(\d+)@phone\.ludomahal\.app$/i.exec(email);
  const raw = phoneMatch ? phoneMatch[1] : email;
  return Array.from(raw.trim()).slice(0, 80).join('');
}

export function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return out;
}

function buildEmptyMatchPayload(
  activeOrder: PlayerColor[],
  rules: GameRulesConfig
): OnlineMatchPayload {
  return {
    activeOrder,
    currentTurnIndex: 0,
    phase: 'WAIT_ROLL',
    tokens: {
      red: [-1, -1, -1, -1],
      green: [-1, -1, -1, -1],
      yellow: [-1, -1, -1, -1],
      blue: [-1, -1, -1, -1],
    },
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
    stats: {
      red: { captures: 0, sixes: 0, moves: 0 },
      green: { captures: 0, sixes: 0, moves: 0 },
      yellow: { captures: 0, sixes: 0, moves: 0 },
      blue: { captures: 0, sixes: 0, moves: 0 },
    },
    turnCount: 1,
    lastEventText: '',
    threeSixesForfeit: Boolean(rules?.threeSixesForfeit),
    autoMoveSingle: Boolean(rules?.autoMoveSingle),
  };
}

function parseUserDiceRule(raw: unknown): UserDiceRule | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const rule: UserDiceRule = {};
  if (
    typeof r.nextDice === 'number' &&
    Number.isInteger(r.nextDice) &&
    r.nextDice >= 1 &&
    r.nextDice <= 6
  ) {
    rule.nextDice = r.nextDice;
  } else if (r.nextDice === null) {
    rule.nextDice = null;
  }
  if (
    typeof r.nextDiceSeq === 'number' &&
    Number.isInteger(r.nextDiceSeq) &&
    r.nextDiceSeq >= 0
  ) {
    rule.nextDiceSeq = r.nextDiceSeq;
  }
  if (typeof r.blockSixes === 'boolean') rule.blockSixes = r.blockSixes;
  if (typeof r.boostSixes === 'boolean') rule.boostSixes = r.boostSixes;
  if (typeof r.makeWinner === 'boolean') rule.makeWinner = r.makeWinner;
  return Object.keys(rule).length > 0 ? rule : undefined;
}

function parseUserWallet(
  uid: string,
  data: Record<string, unknown>
): UserWalletStats {
  return {
    uid,
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Player',
    accountHandle:
      typeof data.accountHandle === 'string' ? data.accountHandle : '',
    matchesPlayed:
      typeof data.matchesPlayed === 'number' && data.matchesPlayed >= 0
        ? data.matchesPlayed
        : 0,
    wins: typeof data.wins === 'number' && data.wins >= 0 ? data.wins : 0,
    coins: typeof data.coins === 'number' && data.coins >= 0 ? data.coins : 0,
    activeStake:
      typeof data.activeStake === 'number' && data.activeStake >= 0
        ? data.activeStake
        : 0,
    role: data.role === 'admin' ? 'admin' : 'player',
    isBlocked: data.isBlocked === true,
    isOnline: data.isOnline === true,
    subAdminUntil:
      typeof data.subAdminUntil === 'number' && data.subAdminUntil >= 0
        ? data.subAdminUntil
        : 0,
    devicePlatform:
      data.devicePlatform === 'mobile' || data.devicePlatform === 'desktop'
        ? data.devicePlatform
        : undefined,
    userAgent: typeof data.userAgent === 'string' ? data.userAgent : undefined,
    lastLoginAt: data.lastLoginAt,
    diceRule: parseUserDiceRule(data.diceRule),
    consumedDiceSeq:
      typeof data.consumedDiceSeq === 'number' && data.consumedDiceSeq >= 0
        ? data.consumedDiceSeq
        : 0,
    updatedAt: data.updatedAt,
  };
}

const ALLOWED_USER_PROFILE_KEYS = new Set([
  'uid',
  'displayName',
  'accountHandle',
  'matchesPlayed',
  'wins',
  'coins',
  'activeStake',
  'role',
  'isBlocked',
  'isOnline',
  'subAdminUntil',
  'devicePlatform',
  'userAgent',
  'lastLoginAt',
  'diceRule',
  'consumedDiceSeq',
  'updatedAt',
]);

function isNonNegativeInt(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0;
}

function isActiveAuthUser(uid: string | null | undefined): boolean {
  return Boolean(uid && auth.currentUser && auth.currentUser.uid === uid);
}

const syncUserProfileQueue = new Map<string, Promise<void>>();

async function runSyncUserProfile(user: User): Promise<void> {
  if (!isActiveAuthUser(user.uid)) return;
  const activeUser = auth.currentUser?.uid === user.uid ? auth.currentUser : user;
  const path = `users/${activeUser.uid}`;
  const userRef = doc(db, 'users', activeUser.uid);
  const fallbackName = activeUser.email ? activeUser.email.split('@')[0] : 'Player';
  const safeName = sanitizeDisplayName(activeUser.displayName, fallbackName);
  const accountHandle = deriveAccountHandle(activeUser);
  const devicePlatform = detectDevicePlatform();
  const userAgent = getSafeUserAgent();

  try {
    const snap = await getDoc(userRef);
    if (!isActiveAuthUser(activeUser.uid)) return;
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: activeUser.uid,
        displayName: safeName,
        accountHandle,
        matchesPlayed: 0,
        wins: 0,
        coins: 0,
        activeStake: 0,
        role: 'player',
        isBlocked: false,
        isOnline: true,
        subAdminUntil: 0,
        devicePlatform,
        userAgent,
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data() as Record<string, unknown>;
      if (data.isBlocked === true) {
        return;
      }

      const parsedDiceRule = parseUserDiceRule(data.diceRule);
      const hasLegacyOrInvalidFields =
        data.uid !== activeUser.uid ||
        typeof data.displayName !== 'string' ||
        data.displayName.length < 1 ||
        data.displayName.length > 40 ||
        ('accountHandle' in data &&
          (typeof data.accountHandle !== 'string' || data.accountHandle.length > 80)) ||
        !isNonNegativeInt(data.matchesPlayed) ||
        !isNonNegativeInt(data.wins) ||
        ('coins' in data && (!isNonNegativeInt(data.coins) || data.coins > 2000000000)) ||
        ('activeStake' in data && (!isNonNegativeInt(data.activeStake) || data.activeStake > 2000000000)) ||
        ('role' in data && data.role !== 'player' && data.role !== 'admin') ||
        ('isBlocked' in data && typeof data.isBlocked !== 'boolean') ||
        ('subAdminUntil' in data && !isNonNegativeInt(data.subAdminUntil)) ||
        ('devicePlatform' in data &&
          data.devicePlatform !== 'mobile' &&
          data.devicePlatform !== 'desktop') ||
        ('userAgent' in data &&
          (typeof data.userAgent !== 'string' || data.userAgent.length > 240)) ||
        ('consumedDiceSeq' in data &&
          (!isNonNegativeInt(data.consumedDiceSeq) || data.consumedDiceSeq > 9999999999999)) ||
        Object.keys(data).some((key) => !ALLOWED_USER_PROFILE_KEYS.has(key));

      if (!isActiveAuthUser(activeUser.uid)) return;

      if (hasLegacyOrInvalidFields) {
        const cleanDoc: Record<string, unknown> = {
          uid: activeUser.uid,
          displayName: safeName,
          accountHandle,
          matchesPlayed: isNonNegativeInt(data.matchesPlayed) ? data.matchesPlayed : 0,
          wins: isNonNegativeInt(data.wins) ? data.wins : 0,
          coins: isNonNegativeInt(data.coins) ? Math.min(data.coins, 2000000000) : 0,
          activeStake: isNonNegativeInt(data.activeStake) ? Math.min(data.activeStake, 2000000000) : 0,
          isOnline: true,
          devicePlatform,
          userAgent,
          lastLoginAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (data.role === 'admin' || data.role === 'player') {
          cleanDoc.role = data.role;
        }
        if (typeof data.isBlocked === 'boolean') {
          cleanDoc.isBlocked = data.isBlocked;
        }
        if (isNonNegativeInt(data.subAdminUntil)) {
          cleanDoc.subAdminUntil = data.subAdminUntil;
        }
        if (parsedDiceRule) {
          cleanDoc.diceRule = parsedDiceRule;
        }
        if (isNonNegativeInt(data.consumedDiceSeq)) {
          cleanDoc.consumedDiceSeq = Math.min(data.consumedDiceSeq, 1000000000);
        }
        await setDoc(userRef, cleanDoc);
      } else {
        await updateDoc(userRef, {
          ...(data.displayName !== safeName ? { displayName: safeName } : {}),
          accountHandle,
          isOnline: true,
          devicePlatform,
          userAgent,
          lastLoginAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    if (!isActiveAuthUser(activeUser.uid)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function syncUserProfile(user: User): Promise<void> {
  if (!isActiveAuthUser(user.uid)) {
    return Promise.resolve();
  }
  const prev = syncUserProfileQueue.get(user.uid) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(() => runSyncUserProfile(user))
    .finally(() => {
      if (syncUserProfileQueue.get(user.uid) === next) {
        syncUserProfileQueue.delete(user.uid);
      }
    });
  syncUserProfileQueue.set(user.uid, next);
  return next;
}

export async function setUserOnlinePresence(
  uid: string,
  isOnline: boolean
): Promise<void> {
  if (!isActiveAuthUser(uid)) return;
  try {
    await updateDoc(doc(db, 'users', uid), {
      isOnline,
      ...(isOnline ? { lastLoginAt: serverTimestamp() } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Presence update failure is non-fatal (e.g. profile missing or offline)
  }
}

export function subscribeToUserProfile(
  uid: string,
  onData: (wallet: UserWalletStats) => void
): () => void {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData({
          uid,
          displayName: 'Player',
          accountHandle: '',
          matchesPlayed: 0,
          wins: 0,
          coins: 0,
          activeStake: 0,
          role: 'player',
          isBlocked: false,
          subAdminUntil: 0,
        });
        return;
      }
      onData(parseUserWallet(uid, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (!isActiveAuthUser(uid)) return;
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function checkIsUserAdmin(
  user: User,
  wallet?: UserWalletStats | null
): Promise<boolean> {
  if (
    user.email &&
    user.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()
  ) {
    return true;
  }
  if (wallet) {
    return wallet.role === 'admin' && !wallet.isBlocked;
  }
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (!snap.exists()) return false;
    const data = snap.data() as Record<string, unknown>;
    return data.role === 'admin' && data.isBlocked !== true;
  } catch {
    return false;
  }
}

export async function fetchShopConfig(): Promise<ShopConfigDoc> {
  try {
    const snap = await getDoc(doc(db, 'shopConfig', 'default'));
    if (!snap.exists()) return DEFAULT_SHOP_CONFIG;
    const data = snap.data();
    const rawPacks = Array.isArray(data.packAmounts)
      ? data.packAmounts.filter(
          (n): n is number =>
            typeof n === 'number' && Number.isInteger(n) && n >= 1
        )
      : [];
    return {
      packAmounts:
        rawPacks.length > 0
          ? rawPacks.slice(0, 10)
          : DEFAULT_SHOP_CONFIG.packAmounts,
      paymentInstructions:
        typeof data.paymentInstructions === 'string'
          ? data.paymentInstructions
          : '',
      bkashNumber:
        typeof data.bkashNumber === 'string' ? data.bkashNumber : '',
      nagadNumber:
        typeof data.nagadNumber === 'string' ? data.nagadNumber : '',
      rocketNumber:
        typeof data.rocketNumber === 'string' ? data.rocketNumber : '',
      coinRate:
        typeof data.coinRate === 'number' && data.coinRate >= 0
          ? data.coinRate
          : 1,
    };
  } catch {
    return DEFAULT_SHOP_CONFIG;
  }
}

export async function saveShopConfig(
  config: Pick<
    ShopConfigDoc,
    | 'packAmounts'
    | 'paymentInstructions'
    | 'bkashNumber'
    | 'nagadNumber'
    | 'rocketNumber'
    | 'coinRate'
  >
): Promise<void> {
  const path = 'shopConfig/default';
  const cleanPacks = config.packAmounts
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 1000000000)
    .slice(0, 10);
  const safePacks =
    cleanPacks.length > 0 ? cleanPacks : DEFAULT_SHOP_CONFIG.packAmounts;
  const safeInstr = Array.from((config.paymentInstructions ?? '').trim())
    .slice(0, 300)
    .join('');
  const safeBkash = Array.from((config.bkashNumber ?? '').trim())
    .slice(0, 30)
    .join('');
  const safeNagad = Array.from((config.nagadNumber ?? '').trim())
    .slice(0, 30)
    .join('');
  const safeRocket = Array.from((config.rocketNumber ?? '').trim())
    .slice(0, 30)
    .join('');
  const rawRate = Number(config.coinRate ?? 1);
  const safeRate =
    Number.isFinite(rawRate) && rawRate >= 0 && rawRate <= 1000000
      ? Number(rawRate.toFixed(4))
      : 1;

  try {
    await setDoc(doc(db, 'shopConfig', 'default'), {
      packAmounts: safePacks,
      paymentInstructions: safeInstr,
      bkashNumber: safeBkash,
      nagadNumber: safeNagad,
      rocketNumber: safeRocket,
      coinRate: safeRate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function compressImageFile(file: File): Promise<Blob> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file'));
    el.src = dataUrl;
  });

  const maxDim = 1024;
  let w = img.width;
  let h = img.height;
  if (w > maxDim || h > maxDim) {
    const scale = Math.min(maxDim / w, maxDim / h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(img, 0, 0, w, h);

  return new Promise<Blob>((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob || file),
      'image/jpeg',
      0.78
    );
  });
}

export async function uploadDepositScreenshot(
  uid: string,
  file: File
): Promise<string> {
  const compressed = await compressImageFile(file);
  const filePath = `receipts/${uid}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
  const ref = storageRef(storage, filePath);
  await uploadBytes(ref, compressed, { contentType: 'image/jpeg' });
  const url = await getDownloadURL(ref);
  return Array.from(url).slice(0, 500).join('');
}

export async function submitCoinRequest(
  user: User,
  amount: number,
  opts: {
    paymentMethod?: PaymentMethod;
    senderNumber?: string;
    txId?: string;
    screenshotUrl?: string;
    note?: string;
  }
): Promise<void> {
  const cleanAmount = Math.floor(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1 || cleanAmount > 1000000000) {
    throw new Error('Invalid coin amount');
  }
  const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `coinRequests/${reqId}`;
  const safeName = sanitizeDisplayName(user.displayName, 'Player');
  const safeMethod: PaymentMethod =
    opts.paymentMethod &&
    ['bkash', 'nagad', 'rocket', 'other'].includes(opts.paymentMethod)
      ? opts.paymentMethod
      : 'bkash';
  const safeSender = Array.from((opts.senderNumber ?? '').trim())
    .slice(0, 30)
    .join('');
  const safeTxId = Array.from((opts.txId ?? '').trim()).slice(0, 60).join('');
  const safeScreenshot = Array.from((opts.screenshotUrl ?? '').trim())
    .slice(0, 500)
    .join('');
  const safeNote = Array.from((opts.note ?? '').trim()).slice(0, 120).join('');

  try {
    await setDoc(doc(db, 'coinRequests', reqId), {
      id: reqId,
      uid: user.uid,
      userName: safeName,
      amount: cleanAmount,
      paymentMethod: safeMethod,
      senderNumber: safeSender,
      txId: safeTxId,
      screenshotUrl: safeScreenshot,
      note: safeNote,
      status: 'pending',
      adminNote: '',
      reviewedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitWithdrawRequest(
  user: User,
  amount: number,
  coinRate: number,
  paymentMethod: WithdrawPaymentMethod,
  accountNumber: string
): Promise<void> {
  const cleanAmount = Math.floor(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1 || cleanAmount > 1000000000) {
    throw new Error('INVALID_AMOUNT');
  }
  const cleanAcc = Array.from(accountNumber.trim()).slice(0, 30).join('');
  if (cleanAcc.length < 6) {
    throw new Error('INVALID_ACCOUNT');
  }
  const rate = Number.isFinite(coinRate) && coinRate >= 0 ? coinRate : 1;
  const bdtAmount = Number((cleanAmount * rate).toFixed(2));
  const reqId = `wd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `withdrawRequests/${reqId}`;
  const reqRef = doc(db, 'withdrawRequests', reqId);
  const userRef = doc(db, 'users', user.uid);
  const safeName = sanitizeDisplayName(user.displayName, 'Player');

  try {
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('INSUFFICIENT_COINS');
      const uData = userSnap.data() as Record<string, unknown>;
      if (uData.isBlocked === true) throw new Error('ACCOUNT_BLOCKED');
      const currCoins =
        typeof uData.coins === 'number' && uData.coins >= 0 ? uData.coins : 0;
      if (currCoins < cleanAmount) {
        throw new Error('INSUFFICIENT_COINS');
      }

      tx.update(userRef, {
        coins: currCoins - cleanAmount,
        updatedAt: serverTimestamp(),
      });

      tx.set(reqRef, {
        id: reqId,
        uid: user.uid,
        userName: safeName,
        amount: cleanAmount,
        bdtAmount,
        paymentMethod,
        accountNumber: cleanAcc,
        status: 'pending',
        adminNote: '',
        reviewedBy: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      ['INSUFFICIENT_COINS', 'ACCOUNT_BLOCKED', 'INVALID_ACCOUNT', 'INVALID_AMOUNT'].includes(
        error.message
      )
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function getTimestampMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'object') {
    const obj = val as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof obj.toMillis === 'function') {
      return obj.toMillis();
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      const nanos = typeof obj.nanoseconds === 'number' && Number.isFinite(obj.nanoseconds) ? obj.nanoseconds : 0;
      return Math.floor(obj.seconds * 1000 + nanos / 1_000_000);
    }
  }
  return 0;
}

export function subscribeToMyCoinRequests(
  uid: string,
  onData: (list: CoinRequestDoc[]) => void
): () => void {
  const path = 'coinRequests';
  const q = query(
    collection(db, path),
    where('uid', '==', uid),
    limit(25)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as CoinRequestDoc)
        .sort(
          (a, b) =>
            getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
        );
      onData(list);
    },
    (error) => {
      if (!isActiveAuthUser(uid)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToAllCoinRequests(
  onData: (list: CoinRequestDoc[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'coinRequests';
  const pendingMap = new Map<string, CoinRequestDoc>();
  const recentMap = new Map<string, CoinRequestDoc>();

  const emitMerged = () => {
    const merged = new Map<string, CoinRequestDoc>(recentMap);
    for (const [id, item] of pendingMap) {
      merged.set(id, item);
    }
    const list = Array.from(merged.values()).sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
    });
    onData(list);
  };

  const handleErr = (error: unknown) => {
    if (onError) {
      onError(error);
      return;
    }
    handleFirestoreError(error, OperationType.LIST, path);
  };

  const pendingQ = query(
    collection(db, path),
    where('status', '==', 'pending'),
    limit(100)
  );
  const recentQ = query(
    collection(db, path),
    orderBy('createdAt', 'desc'),
    limit(100)
  );

  const unsubPending = onSnapshot(
    pendingQ,
    (snap) => {
      pendingMap.clear();
      for (const d of snap.docs) {
        pendingMap.set(d.id, d.data() as CoinRequestDoc);
      }
      emitMerged();
    },
    handleErr
  );

  const unsubRecent = onSnapshot(
    recentQ,
    (snap) => {
      recentMap.clear();
      for (const d of snap.docs) {
        recentMap.set(d.id, d.data() as CoinRequestDoc);
      }
      emitMerged();
    },
    handleErr
  );

  return () => {
    unsubPending();
    unsubRecent();
  };
}

export function subscribeToMyWithdrawRequests(
  uid: string,
  onData: (list: WithdrawRequestDoc[]) => void
): () => void {
  const path = 'withdrawRequests';
  const q = query(collection(db, path), where('uid', '==', uid), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as WithdrawRequestDoc)
        .sort(
          (a, b) =>
            getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
        );
      onData(list);
    },
    (error) => {
      if (!isActiveAuthUser(uid)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToAllWithdrawRequests(
  onData: (list: WithdrawRequestDoc[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'withdrawRequests';
  const pendingMap = new Map<string, WithdrawRequestDoc>();
  const recentMap = new Map<string, WithdrawRequestDoc>();

  const emitMerged = () => {
    const merged = new Map<string, WithdrawRequestDoc>(recentMap);
    for (const [id, item] of pendingMap) {
      merged.set(id, item);
    }
    const list = Array.from(merged.values()).sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
    });
    onData(list);
  };

  const handleErr = (error: unknown) => {
    if (onError) {
      onError(error);
      return;
    }
    handleFirestoreError(error, OperationType.LIST, path);
  };

  const pendingQ = query(
    collection(db, path),
    where('status', '==', 'pending'),
    limit(100)
  );
  const recentQ = query(
    collection(db, path),
    orderBy('createdAt', 'desc'),
    limit(100)
  );

  const unsubPending = onSnapshot(
    pendingQ,
    (snap) => {
      pendingMap.clear();
      for (const d of snap.docs) {
        pendingMap.set(d.id, d.data() as WithdrawRequestDoc);
      }
      emitMerged();
    },
    handleErr
  );

  const unsubRecent = onSnapshot(
    recentQ,
    (snap) => {
      recentMap.clear();
      for (const d of snap.docs) {
        recentMap.set(d.id, d.data() as WithdrawRequestDoc);
      }
      emitMerged();
    },
    handleErr
  );

  return () => {
    unsubPending();
    unsubRecent();
  };
}

export async function fetchAllUsersForAdmin(): Promise<UserWalletStats[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs
      .map((d) => parseUserWallet(d.id, d.data() as Record<string, unknown>))
      .sort(
        (a, b) =>
          getTimestampMillis(b.lastLoginAt ?? b.updatedAt) -
          getTimestampMillis(a.lastLoginAt ?? a.updatedAt)
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeToAllUsersForAdmin(
  onData: (users: UserWalletStats[]) => void
): () => void {
  const path = 'users';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => parseUserWallet(d.id, d.data() as Record<string, unknown>))
        .sort(
          (a, b) =>
            getTimestampMillis(b.lastLoginAt ?? b.updatedAt) -
            getTimestampMillis(a.lastLoginAt ?? a.updatedAt)
        );
      onData(list);
    },
    (error) => {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function reviewCoinRequest(
  adminUser: User,
  req: CoinRequestDoc,
  decision: 'approved' | 'rejected',
  adminNote = ''
): Promise<void> {
  const path = `coinRequests/${req.id}`;
  const reqRef = doc(db, 'coinRequests', req.id);
  const userRef = doc(db, 'users', req.uid);
  const safeAdminNote = Array.from(adminNote.trim()).slice(0, 120).join('');

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) return;
      const latestReq = reqSnap.data() as CoinRequestDoc;
      if (latestReq.status !== 'pending') return;

      if (decision === 'approved') {
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists()) {
          throw new Error('Player profile not found');
        }
        const uData = userSnap.data() as Record<string, unknown>;
        const currCoins =
          typeof uData.coins === 'number' && uData.coins >= 0 ? uData.coins : 0;
        const userPatch: Record<string, unknown> = {
          coins: Math.min(2000000000, currCoins + latestReq.amount),
          updatedAt: serverTimestamp(),
        };
        if (uData.uid !== req.uid) {
          userPatch.uid = req.uid;
        }
        if (
          typeof uData.displayName !== 'string' ||
          uData.displayName.length < 1 ||
          uData.displayName.length > 40
        ) {
          userPatch.displayName = sanitizeDisplayName(latestReq.userName, 'Player');
        }
        if (!isNonNegativeInt(uData.matchesPlayed)) {
          userPatch.matchesPlayed = 0;
        }
        if (!isNonNegativeInt(uData.wins)) {
          userPatch.wins = 0;
        }
        tx.update(userRef, userPatch);
      }

      tx.update(reqRef, {
        status: decision,
        adminNote: safeAdminNote,
        reviewedBy: adminUser.uid,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reviewWithdrawRequest(
  adminUser: User,
  req: WithdrawRequestDoc,
  decision: 'approved' | 'rejected',
  adminNote = ''
): Promise<void> {
  const path = `withdrawRequests/${req.id}`;
  const reqRef = doc(db, 'withdrawRequests', req.id);
  const userRef = doc(db, 'users', req.uid);
  const safeAdminNote = Array.from(adminNote.trim()).slice(0, 120).join('');

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) return;
      const latestReq = reqSnap.data() as WithdrawRequestDoc;
      if (latestReq.status !== 'pending') return;

      if (decision === 'rejected') {
        const userSnap = await tx.get(userRef);
        if (userSnap.exists()) {
          const uData = userSnap.data() as Record<string, unknown>;
          const currCoins =
            typeof uData.coins === 'number' && uData.coins >= 0
              ? uData.coins
              : 0;
          tx.update(userRef, {
            coins: Math.min(2000000000, currCoins + latestReq.amount),
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(reqRef, {
        status: decision,
        adminNote: safeAdminNote,
        reviewedBy: adminUser.uid,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminGrantCoinsToUser(
  targetUid: string,
  addCoins: number
): Promise<void> {
  const cleanAdd = Math.floor(addCoins);
  if (!Number.isFinite(cleanAdd) || cleanAdd === 0) return;
  const path = `users/${targetUid}`;
  const userRef = doc(db, 'users', targetUid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) throw new Error('User not found');
      const uData = snap.data() as Record<string, unknown>;
      const currCoins =
        typeof uData.coins === 'number' && uData.coins >= 0 ? uData.coins : 0;
      const nextCoins = Math.max(0, Math.min(2000000000, currCoins + cleanAdd));
      tx.update(userRef, {
        coins: nextCoins,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSetUserBlocked(
  targetUid: string,
  isBlocked: boolean
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      isBlocked,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSetUserRole(
  targetUid: string,
  role: UserRole
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSetSubAdminDays(
  targetUid: string,
  days: 0 | 1 | 7 | 30 | 90
): Promise<number> {
  const path = `users/${targetUid}`;
  const until = days > 0 ? Date.now() + days * 24 * 60 * 60 * 1000 : 0;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      subAdminUntil: until,
      updatedAt: serverTimestamp(),
    });
    return until;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteUserProfile(targetUid: string): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'users', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminUpdateUserDiceRule(
  targetUid: string,
  rule: UserDiceRule
): Promise<void> {
  const path = `users/${targetUid}`;
  const cleanRule: UserDiceRule = {
    nextDice:
      typeof rule.nextDice === 'number' &&
      Number.isInteger(rule.nextDice) &&
      rule.nextDice >= 1 &&
      rule.nextDice <= 6
        ? rule.nextDice
        : null,
    nextDiceSeq:
      typeof rule.nextDiceSeq === 'number' &&
      Number.isInteger(rule.nextDiceSeq) &&
      rule.nextDiceSeq >= 0
        ? Math.min(1000000000, rule.nextDiceSeq)
        : 0,
    blockSixes: Boolean(rule.blockSixes),
    boostSixes: Boolean(rule.boostSixes),
    makeWinner: Boolean(rule.makeWinner),
  };

  try {
    await updateDoc(doc(db, 'users', targetUid), {
      diceRule: cleanRule,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markUserConsumedDiceSeq(
  uid: string,
  seq: number
): Promise<void> {
  if (!isActiveAuthUser(uid)) return;
  const cleanSeq = Math.max(0, Math.min(1000000000, Math.floor(seq)));
  try {
    await updateDoc(doc(db, 'users', uid), {
      consumedDiceSeq: cleanSeq,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if profile doc does not exist or offline
  }
}

export function subscribeToAllRoomsForAdmin(
  onData: (rooms: OnlineRoomDoc[]) => void
): () => void {
  const path = 'rooms';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const rank: Record<OnlineRoomDoc['status'], number> = {
        playing: 0,
        waiting: 1,
        finished: 2,
      };
      const list = snap.docs
        .map((d) => d.data() as OnlineRoomDoc)
        .sort((a, b) => {
          const rDiff = rank[a.status] - rank[b.status];
          if (rDiff !== 0) return rDiff;
          return getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt);
        });
      onData(list);
    },
    (error) => {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToHostRoomsForSubAdmin(
  hostUid: string,
  onData: (rooms: OnlineRoomDoc[]) => void
): () => void {
  const path = 'rooms';
  const q = query(
    collection(db, path),
    where('hostUid', '==', hostUid),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rank: Record<OnlineRoomDoc['status'], number> = {
        playing: 0,
        waiting: 1,
        finished: 2,
      };
      const list = snap.docs
        .map((d) => d.data() as OnlineRoomDoc)
        .sort((a, b) => {
          const rDiff = rank[a.status] - rank[b.status];
          if (rDiff !== 0) return rDiff;
          return getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt);
        });
      onData(list);
    },
    (error) => {
      if (!isActiveAuthUser(hostUid)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function updateRoomAdminControl(
  roomCode: string,
  adminControl: RoomAdminControl
): Promise<void> {
  const path = `rooms/${roomCode}`;
  const cleanForced: Partial<Record<PlayerColor, { value: number; seq: number }>> = {};
  if (adminControl.forcedDice) {
    for (const color of PLAYER_ORDER) {
      const entry = adminControl.forcedDice[color];
      if (
        entry &&
        Number.isInteger(entry.value) &&
        entry.value >= 1 &&
        entry.value <= 6 &&
        Number.isInteger(entry.seq) &&
        entry.seq >= 1
      ) {
        cleanForced[color] = { value: entry.value, seq: entry.seq };
      }
    }
  }
  const cleanBlocked = Array.isArray(adminControl.blockedSixColors)
    ? Array.from(new Set(adminControl.blockedSixColors))
        .filter((c): c is PlayerColor => PLAYER_ORDER.includes(c))
        .slice(0, 4)
    : [];
  const cleanBoosted = Array.isArray(adminControl.boostedSixColors)
    ? Array.from(new Set(adminControl.boostedSixColors))
        .filter((c): c is PlayerColor => PLAYER_ORDER.includes(c))
        .slice(0, 4)
    : [];
  const cleanBias = Math.max(
    0,
    Math.min(100, Math.round(Number(adminControl.winProbabilityBias ?? 0)))
  );
  const payload: RoomAdminControl = {
    forcedDice: cleanForced,
    favoredColor: adminControl.favoredColor ?? null,
    winProbabilityBias: cleanBias,
    blockedSixColors: cleanBlocked,
    boostedSixColors: cleanBoosted,
  };

  try {
    await updateDoc(doc(db, 'rooms', roomCode), {
      adminControl: payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToAllLiveSessionsForAdmin(
  onData: (sessions: LiveSessionDoc[]) => void
): () => void {
  const path = 'liveSessions';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as LiveSessionDoc)
        .filter((s) => s.status === 'playing')
        .sort(
          (a, b) =>
            getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt)
        );
      onData(list);
    },
    (error) => {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertMyLiveSession(
  user: User,
  m: MatchState,
  stake: number
): Promise<void> {
  if (!isActiveAuthUser(user.uid)) return;
  const seats: Record<PlayerColor, OnlineSeat> = {
    red: { uid: null, name: 'RED', tokenColor: 'red', tokenStyle: 'classic-pawn', active: false },
    green: { uid: null, name: 'GREEN', tokenColor: 'green', tokenStyle: 'classic-pawn', active: false },
    yellow: { uid: null, name: 'YELLOW', tokenColor: 'yellow', tokenStyle: 'classic-pawn', active: false },
    blue: { uid: null, name: 'BLUE', tokenColor: 'blue', tokenStyle: 'classic-pawn', active: false },
  };
  for (const p of m.players) {
    seats[p.color] = {
      uid: p.control === 'human' ? user.uid : null,
      name: sanitizeDisplayName(p.name, p.color.toUpperCase()),
      tokenColor: normalizeTokenColor(p.tokenColor, p.color),
      tokenStyle: normalizeTokenStyle(p.tokenStyle),
      active: p.active,
    };
  }
  const docPayload: LiveSessionDoc = {
    uid: user.uid,
    displayName: sanitizeDisplayName(user.displayName, 'Player'),
    accountHandle: deriveAccountHandle(user),
    gameType: 'cpu',
    gameMode: m.gameMode,
    status: m.phase === 'GAME_OVER' ? 'finished' : 'playing',
    stake: Math.max(0, Math.floor(stake)),
    seats,
    match: matchStateToOnlinePayload(m),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'liveSessions', user.uid), docPayload);
  } catch {
    // Keep gameplay uninterrupted if network drops or blocked
  }
}

export async function clearMyLiveSession(uid: string): Promise<void> {
  if (!isActiveAuthUser(uid)) return;
  try {
    await deleteDoc(doc(db, 'liveSessions', uid));
  } catch {
    // Non-fatal
  }
}

export async function lockCpuMatchStake(
  user: User,
  stake: number
): Promise<boolean> {
  const cleanStake = Math.floor(stake);
  if (cleanStake <= 0) return true;
  if (!isActiveAuthUser(user.uid)) return false;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return false;
      const data = snap.data() as Record<string, unknown>;
      if (data.isBlocked === true) return false;
      const currCoins =
        typeof data.coins === 'number' && data.coins >= 0 ? data.coins : 0;
      const currStake =
        typeof data.activeStake === 'number' && data.activeStake >= 0
          ? data.activeStake
          : 0;
      if (currCoins < cleanStake) return false;
      tx.update(ref, {
        coins: currCoins - cleanStake,
        activeStake: currStake + cleanStake,
        updatedAt: serverTimestamp(),
      });
      return true;
    });
  } catch (error) {
    if (!isActiveAuthUser(user.uid)) return false;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function settleCpuMatchResult(
  user: User,
  stake: number,
  totalPlayers: number,
  won: boolean
): Promise<void> {
  if (!isActiveAuthUser(user.uid)) return;
  const cleanStake = Math.max(0, Math.floor(stake));
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeName = sanitizeDisplayName(user.displayName, 'Player');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          uid: user.uid,
          displayName: safeName,
          matchesPlayed: 1,
          wins: won ? 1 : 0,
          coins: 0,
          activeStake: 0,
          role: 'player',
          isBlocked: false,
          subAdminUntil: 0,
          updatedAt: serverTimestamp(),
        });
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      if (data.isBlocked === true) return;
      const currCoins =
        typeof data.coins === 'number' && data.coins >= 0 ? data.coins : 0;
      const currStake =
        typeof data.activeStake === 'number' && data.activeStake >= 0
          ? data.activeStake
          : 0;
      const released = Math.min(currStake, cleanStake);
      const payout = won ? released * Math.max(2, totalPlayers) : 0;
      tx.update(ref, {
        matchesPlayed: increment(1),
        ...(won ? { wins: increment(1) } : {}),
        coins: Math.min(2000000000, currCoins + payout),
        activeStake: Math.max(0, currStake - released),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isActiveAuthUser(user.uid)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function refundStuckRoomStake(
  user: User,
  entryFee: number
): Promise<void> {
  const cleanFee = Math.max(0, Math.floor(entryFee));
  if (cleanFee <= 0 || !isActiveAuthUser(user.uid)) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      if (data.isBlocked === true) return;
      const currCoins =
        typeof data.coins === 'number' && data.coins >= 0 ? data.coins : 0;
      const currStake =
        typeof data.activeStake === 'number' && data.activeStake >= 0
          ? data.activeStake
          : 0;
      const refund = Math.min(currStake, cleanFee);
      if (refund <= 0) return;
      tx.update(ref, {
        coins: currCoins + refund,
        activeStake: Math.max(0, currStake - refund),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isActiveAuthUser(user.uid)) return;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordUserMatchResult(
  user: User,
  won: boolean
): Promise<void> {
  if (!isActiveAuthUser(user.uid)) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeName = sanitizeDisplayName(user.displayName, 'Player');
  try {
    const snap = await getDoc(ref);
    if (!isActiveAuthUser(user.uid)) return;
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: safeName,
        matchesPlayed: 1,
        wins: won ? 1 : 0,
        coins: 0,
        activeStake: 0,
        role: 'player',
        isBlocked: false,
        subAdminUntil: 0,
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data() as Record<string, unknown>;
      if (data.isBlocked === true) return;
      await updateDoc(ref, {
        matchesPlayed: increment(1),
        ...(won ? { wins: increment(1) } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (!isActiveAuthUser(user.uid)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createOnlineRoom(
  user: User,
  gameMode: GameMode,
  preferredColor: TokenColorId,
  preferredTokenStyle: TokenStyleId,
  rules: GameRulesConfig,
  entryFee = 0
): Promise<string> {
  const cleanEntryFee = Math.max(
    0,
    Math.min(1000000000, Math.floor(Number.isFinite(entryFee) ? entryFee : 0))
  );
  let code = generateRoomCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const checkRef = doc(db, 'rooms', code);
    try {
      const existing = await getDoc(checkRef);
      if (!existing.exists()) break;
      code = generateRoomCode();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `rooms/${code}`);
    }
  }

  const validModes: ReadonlySet<GameMode> = new Set([
    'solo-2',
    'solo-3',
    'solo-4',
    'team-2v2',
  ]);
  const safeGameMode: GameMode = validModes.has(gameMode) ? gameMode : 'solo-4';
  const seatOrder = getModeSeatOrder(safeGameMode);
  const maxPlayers = getModeMaxPlayers(safeGameMode);
  const hostSeatColor: PlayerColor = seatOrder[0]; // 'red'
  const safeHostColor = normalizeTokenColor(preferredColor, hostSeatColor);
  const safeHostStyle = normalizeTokenStyle(preferredTokenStyle);
  const usedColors = new Set<TokenColorId>([safeHostColor]);
  const fallbackPool: TokenColorId[] = [
    'red',
    'green',
    'yellow',
    'blue',
    'purple',
  ];

  const makeSeat = (seatColor: PlayerColor): OnlineSeat => {
    if (seatColor === hostSeatColor) {
      return {
        uid: user.uid,
        name: sanitizeDisplayName(user.displayName, 'Host'),
        tokenColor: safeHostColor,
        tokenStyle: safeHostStyle,
        active: true,
      };
    }
    let assigned: TokenColorId = seatColor;
    if (usedColors.has(assigned)) {
      assigned = fallbackPool.find((c) => !usedColors.has(c)) ?? seatColor;
    }
    usedColors.add(assigned);
    return {
      uid: null,
      name: seatColor.toUpperCase(),
      tokenColor: assigned,
      tokenStyle: 'classic-pawn',
      active: seatOrder.includes(seatColor),
    };
  };

  const seats: Record<PlayerColor, OnlineSeat> = {
    red: makeSeat('red'),
    green: makeSeat('green'),
    yellow: makeSeat('yellow'),
    blue: makeSeat('blue'),
  };

  const roomDoc: OnlineRoomDoc = {
    roomCode: code,
    hostUid: user.uid,
    status: 'waiting',
    gameMode: safeGameMode,
    maxPlayers,
    entryFee: cleanEntryFee,
    prizeClaimedUids: [],
    memberUids: [user.uid],
    seats,
    match: buildEmptyMatchPayload(seatOrder, rules),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const path = `rooms/${code}`;
  const roomRef = doc(db, 'rooms', code);
  const userRef = doc(db, 'users', user.uid);

  // Ensure user profile is valid & not blocked before creating a room
  await syncUserProfile(user).catch(() => {});

  try {
    if (cleanEntryFee > 0) {
      await runTransaction(db, async (tx) => {
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists()) throw new Error('INSUFFICIENT_COINS');
        const uData = userSnap.data() as Record<string, unknown>;
        if (uData.isBlocked === true) throw new Error('ACCOUNT_BLOCKED');
        const currCoins =
          typeof uData.coins === 'number' && Number.isFinite(uData.coins) && uData.coins >= 0
            ? Math.floor(uData.coins)
            : 0;
        const currStake =
          typeof uData.activeStake === 'number' &&
          Number.isFinite(uData.activeStake) &&
          uData.activeStake >= 0
            ? Math.floor(uData.activeStake)
            : 0;
        if (currCoins < cleanEntryFee) {
          throw new Error('INSUFFICIENT_COINS');
        }
        const userPatch: Record<string, unknown> = {
          coins: Math.max(0, Math.min(2000000000, currCoins - cleanEntryFee)),
          activeStake: Math.max(0, Math.min(2000000000, currStake + cleanEntryFee)),
          updatedAt: serverTimestamp(),
        };
        if (uData.uid !== user.uid) {
          userPatch.uid = user.uid;
        }
        if (
          typeof uData.displayName !== 'string' ||
          uData.displayName.length < 1 ||
          uData.displayName.length > 40
        ) {
          userPatch.displayName = sanitizeDisplayName(user.displayName, 'Host');
        }
        if (
          'accountHandle' in uData &&
          (typeof uData.accountHandle !== 'string' || uData.accountHandle.length > 80)
        ) {
          userPatch.accountHandle = deriveAccountHandle(user);
        }
        if (
          'devicePlatform' in uData &&
          uData.devicePlatform !== 'mobile' &&
          uData.devicePlatform !== 'desktop'
        ) {
          userPatch.devicePlatform = detectDevicePlatform();
        }
        if (
          'userAgent' in uData &&
          (typeof uData.userAgent !== 'string' || uData.userAgent.length > 240)
        ) {
          userPatch.userAgent = getSafeUserAgent();
        }
        if (!isNonNegativeInt(uData.matchesPlayed)) {
          userPatch.matchesPlayed = 0;
        }
        if (!isNonNegativeInt(uData.wins)) {
          userPatch.wins = 0;
        }
        tx.update(userRef, userPatch);
        tx.set(roomRef, roomDoc);
      });
    } else {
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        const uData = userSnap.data() as Record<string, unknown>;
        if (uData.isBlocked === true) throw new Error('ACCOUNT_BLOCKED');
      }
      await setDoc(roomRef, roomDoc);
    }
    return code;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'INSUFFICIENT_COINS' ||
        error.message === 'ACCOUNT_BLOCKED')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinOnlineRoom(
  user: User,
  rawCode: string,
  preferredTokenStyle: TokenStyleId
): Promise<{
  status: 'joined' | 'not_found' | 'unavailable' | 'insufficient_coins';
  code: string;
  entryFee?: number;
}> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    return { status: 'not_found', code };
  }

  const path = `rooms/${code}`;
  const ref = doc(db, 'rooms', code);
  const userRef = doc(db, 'users', user.uid);

  await syncUserProfile(user).catch(() => {});

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        return { status: 'not_found' as const, code };
      }

      const room = snap.data() as OnlineRoomDoc;
      if (room.memberUids.includes(user.uid)) {
        return { status: 'joined' as const, code };
      }

      if (room.status !== 'waiting' || room.memberUids.length >= room.maxPlayers) {
        return { status: 'unavailable' as const, code };
      }

      const seatOrder = getModeSeatOrder(room.gameMode);
      const openSeatColor = seatOrder.find((c) => room.seats[c].uid === null);
      if (!openSeatColor) {
        return { status: 'unavailable' as const, code };
      }

      const entryFee =
        typeof room.entryFee === 'number' && Number.isFinite(room.entryFee) && room.entryFee > 0
          ? Math.floor(room.entryFee)
          : 0;
      const userSnap = await tx.get(userRef);
      if (userSnap.exists()) {
        const uCheck = userSnap.data() as Record<string, unknown>;
        if (uCheck.isBlocked === true) throw new Error('ACCOUNT_BLOCKED');
      }

      if (entryFee > 0) {
        if (!userSnap.exists()) {
          return { status: 'insufficient_coins' as const, code, entryFee };
        }
        const uData = userSnap.data() as Record<string, unknown>;
        const currCoins =
          typeof uData.coins === 'number' && Number.isFinite(uData.coins) && uData.coins >= 0
            ? Math.floor(uData.coins)
            : 0;
        const currStake =
          typeof uData.activeStake === 'number' &&
          Number.isFinite(uData.activeStake) &&
          uData.activeStake >= 0
            ? Math.floor(uData.activeStake)
            : 0;
        if (currCoins < entryFee) {
          return { status: 'insufficient_coins' as const, code, entryFee };
        }
        const userPatch: Record<string, unknown> = {
          coins: Math.max(0, Math.min(2000000000, currCoins - entryFee)),
          activeStake: Math.max(0, Math.min(2000000000, currStake + entryFee)),
          updatedAt: serverTimestamp(),
        };
        if (uData.uid !== user.uid) {
          userPatch.uid = user.uid;
        }
        if (
          typeof uData.displayName !== 'string' ||
          uData.displayName.length < 1 ||
          uData.displayName.length > 40
        ) {
          userPatch.displayName = sanitizeDisplayName(user.displayName, 'Player');
        }
        if (!isNonNegativeInt(uData.matchesPlayed)) {
          userPatch.matchesPlayed = 0;
        }
        if (!isNonNegativeInt(uData.wins)) {
          userPatch.wins = 0;
        }
        tx.update(userRef, userPatch);
      }

      const nextSeats: Record<PlayerColor, OnlineSeat> = {
        ...room.seats,
        [openSeatColor]: {
          ...room.seats[openSeatColor],
          uid: user.uid,
          name: sanitizeDisplayName(user.displayName, 'Player'),
          tokenStyle: normalizeTokenStyle(preferredTokenStyle),
          active: true,
        },
      };

      tx.update(ref, {
        memberUids: [...room.memberUids, user.uid],
        seats: nextSeats,
        updatedAt: serverTimestamp(),
      });
      return { status: 'joined' as const, code };
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'ACCOUNT_BLOCKED') {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveOnlineRoom(
  user: User,
  room: OnlineRoomDoc
): Promise<void> {
  const path = `rooms/${room.roomCode}`;
  const ref = doc(db, 'rooms', room.roomCode);
  const userRef = doc(db, 'users', user.uid);
  const entryFee = typeof room.entryFee === 'number' ? room.entryFee : 0;

  if (room.hostUid === user.uid && room.status === 'waiting') {
    try {
      await runTransaction(db, async (tx) => {
        if (entryFee > 0) {
          const userSnap = await tx.get(userRef);
          if (userSnap.exists()) {
            const uData = userSnap.data() as Record<string, unknown>;
            const currCoins =
              typeof uData.coins === 'number' && uData.coins >= 0 ? uData.coins : 0;
            const currStake =
              typeof uData.activeStake === 'number' && uData.activeStake >= 0
                ? uData.activeStake
                : 0;
            const refund = Math.min(currStake, entryFee);
            tx.update(userRef, {
              coins: currCoins + refund,
              activeStake: Math.max(0, currStake - refund),
              updatedAt: serverTimestamp(),
            });
          }
        }
        tx.delete(ref);
      });
      return;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  const nextSeats: Record<PlayerColor, OnlineSeat> = { ...room.seats };
  PLAYER_ORDER.forEach((c) => {
    if (nextSeats[c].uid === user.uid) {
      nextSeats[c] = {
        ...nextSeats[c],
        uid: null,
        name: c.toUpperCase(),
      };
    }
  });

  try {
    await runTransaction(db, async (tx) => {
      if (entryFee > 0 && room.status === 'waiting') {
        const userSnap = await tx.get(userRef);
        if (userSnap.exists()) {
          const uData = userSnap.data() as Record<string, unknown>;
          const currCoins =
            typeof uData.coins === 'number' && uData.coins >= 0 ? uData.coins : 0;
          const currStake =
            typeof uData.activeStake === 'number' && uData.activeStake >= 0
              ? uData.activeStake
              : 0;
          const refund = Math.min(currStake, entryFee);
          tx.update(userRef, {
            coins: currCoins + refund,
            activeStake: Math.max(0, currStake - refund),
            updatedAt: serverTimestamp(),
          });
        }
      }
      tx.update(ref, {
        memberUids: room.memberUids.filter((id) => id !== user.uid),
        seats: nextSeats,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function settleFinishedRoomWallet(
  user: User,
  room: OnlineRoomDoc,
  didWin: boolean
): Promise<void> {
  if (!isActiveAuthUser(user.uid)) return;
  const entryFee = typeof room.entryFee === 'number' ? room.entryFee : 0;
  const roomRef = doc(db, 'rooms', room.roomCode);
  const userRef = doc(db, 'users', user.uid);
  const path = `rooms/${room.roomCode}`;

  try {
    await runTransaction(db, async (tx) => {
      const roomSnap = await tx.get(roomRef);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) return;

      const uData = userSnap.data() as Record<string, unknown>;
      if (uData.isBlocked === true) return;
      const currCoins =
        typeof uData.coins === 'number' && uData.coins >= 0 ? uData.coins : 0;
      const currStake =
        typeof uData.activeStake === 'number' && uData.activeStake >= 0
          ? uData.activeStake
          : 0;
      const released = entryFee > 0 ? Math.min(currStake, entryFee) : 0;

      let prize = 0;
      if (didWin && entryFee > 0 && roomSnap.exists()) {
        const latestRoom = roomSnap.data() as OnlineRoomDoc;
        const claimed = Array.isArray(latestRoom.prizeClaimedUids)
          ? latestRoom.prizeClaimedUids
          : [];
        if (latestRoom.status === 'finished' && !claimed.includes(user.uid)) {
          const totalPool = entryFee * latestRoom.memberUids.length;
          if (latestRoom.match.winningTeam) {
            const winTeam = latestRoom.match.winningTeam;
            const teamColors: PlayerColor[] =
              winTeam === 'A' ? ['red', 'yellow'] : ['green', 'blue'];
            const teamCount = Math.max(
              1,
              teamColors.filter((c) => latestRoom.seats[c].uid !== null).length
            );
            prize = Math.floor(totalPool / teamCount);
          } else {
            prize = totalPool;
          }
          tx.update(roomRef, {
            prizeClaimedUids: [...claimed, user.uid],
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(userRef, {
        matchesPlayed: increment(1),
        ...(didWin ? { wins: increment(1) } : {}),
        ...(prize > 0 ? { coins: Math.min(2000000000, currCoins + prize) } : {}),
        ...(released > 0 ? { activeStake: Math.max(0, currStake - released) } : {}),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (!isActiveAuthUser(user.uid)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateMySeatStyle(
  user: User,
  room: OnlineRoomDoc,
  patch: Partial<Pick<OnlineSeat, 'tokenColor' | 'tokenStyle'>>
): Promise<void> {
  if (room.status !== 'waiting') return;
  const mySeatColor = PLAYER_ORDER.find((c) => room.seats[c].uid === user.uid);
  if (!mySeatColor) return;

  const nextSeats: Record<PlayerColor, OnlineSeat> = {
    ...room.seats,
    [mySeatColor]: {
      ...room.seats[mySeatColor],
      ...patch,
    },
  };

  if (patch.tokenColor) {
    const oldColor = room.seats[mySeatColor].tokenColor;
    const conflict = PLAYER_ORDER.find(
      (c) => c !== mySeatColor && room.seats[c].tokenColor === patch.tokenColor
    );
    if (conflict) {
      nextSeats[conflict] = {
        ...nextSeats[conflict],
        tokenColor: oldColor,
      };
    }
  }

  const path = `rooms/${room.roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', room.roomCode), {
      seats: nextSeats,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function startOnlineRoomMatch(
  room: OnlineRoomDoc,
  rules: GameRulesConfig
): Promise<void> {
  const seatOrder = getModeSeatOrder(room.gameMode);
  const activeOrder = seatOrder.filter((c) => room.seats[c].uid !== null);
  if (activeOrder.length < 2) return;

  const nextSeats: Record<PlayerColor, OnlineSeat> = {
    red: { ...room.seats.red, active: room.seats.red.uid !== null },
    green: { ...room.seats.green, active: room.seats.green.uid !== null },
    yellow: { ...room.seats.yellow, active: room.seats.yellow.uid !== null },
    blue: { ...room.seats.blue, active: room.seats.blue.uid !== null },
  };

  const path = `rooms/${room.roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', room.roomCode), {
      status: 'playing',
      seats: nextSeats,
      match: buildEmptyMatchPayload(activeOrder, rules),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOnlineMatchState(
  roomCode: string,
  nextMatch: OnlineMatchPayload,
  nextStatus: 'playing' | 'finished' = 'playing'
): Promise<void> {
  const path = `rooms/${roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', roomCode), {
      status: nextStatus,
      match: {
        ...nextMatch,
        lastEventText: Array.from(nextMatch.lastEventText ?? '')
          .slice(0, 120)
          .join(''),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToRoom(
  roomCode: string,
  onData: (room: OnlineRoomDoc | null) => void
): () => void {
  const path = `rooms/${roomCode}`;
  return onSnapshot(
    doc(db, 'rooms', roomCode),
    (snap) => {
      onData(snap.exists() ? (snap.data() as OnlineRoomDoc) : null);
    },
    (error) => {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeToMyRooms(
  uid: string,
  onData: (rooms: OnlineRoomDoc[]) => void
): () => void {
  const path = 'rooms';
  const q = query(
    collection(db, path),
    where('memberUids', 'array-contains', uid),
    limit(10)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as OnlineRoomDoc)
        .filter((r) => r.status !== 'finished');
      onData(list);
    },
    (error) => {
      if (!isActiveAuthUser(uid)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function onlineRoomToMatchState(room: OnlineRoomDoc): MatchState {
  const players: PlayerConfig[] = PLAYER_ORDER.map((c) => {
    const seat = room.seats[c];
    return {
      color: c,
      tokenColor: seat.tokenColor,
      tokenStyle: seat.tokenStyle,
      name: seat.name,
      control: 'human',
      active: Boolean(seat.uid && seat.active),
    };
  });

  const tokens: Record<PlayerColor, TokenState[]> = {
    red: room.match.tokens.red.map((step, id) => ({ id, color: 'red', step })),
    green: room.match.tokens.green.map((step, id) => ({
      id,
      color: 'green',
      step,
    })),
    yellow: room.match.tokens.yellow.map((step, id) => ({
      id,
      color: 'yellow',
      step,
    })),
    blue: room.match.tokens.blue.map((step, id) => ({
      id,
      color: 'blue',
      step,
    })),
  };

  return {
    gameMode: room.gameMode,
    teamMode: room.gameMode === 'team-2v2',
    players,
    tokens,
    currentTurnIndex: room.match.currentTurnIndex,
    activeOrder: room.match.activeOrder,
    phase: room.match.phase,
    diceValue: room.match.diceValue,
    lastDiceByPlayer: room.match.lastDiceByPlayer,
    consecutiveSixes: room.match.consecutiveSixes,
    winners: room.match.winners,
    winningTeam: room.match.winningTeam,
    stats: room.match.stats,
    turnCount: room.match.turnCount,
    lastEventText: room.match.lastEventText,
    rules: {
      threeSixesForfeit: room.match.threeSixesForfeit,
      autoMoveSingle: room.match.autoMoveSingle,
      fastAnimations: false,
    },
  };
}

export function matchStateToOnlinePayload(
  m: MatchState,
  lastControlSeq?: Partial<Record<PlayerColor, number>>
): OnlineMatchPayload {
  const cleanSeq: Partial<Record<PlayerColor, number>> = {};
  if (lastControlSeq) {
    for (const color of PLAYER_ORDER) {
      const val = lastControlSeq[color];
      if (typeof val === 'number' && Number.isFinite(val)) {
        cleanSeq[color] = val;
      }
    }
  }

  return {
    activeOrder: m.activeOrder,
    currentTurnIndex: m.currentTurnIndex,
    phase: m.phase,
    tokens: {
      red: m.tokens.red.map((tk) => tk.step),
      green: m.tokens.green.map((tk) => tk.step),
      yellow: m.tokens.yellow.map((tk) => tk.step),
      blue: m.tokens.blue.map((tk) => tk.step),
    },
    diceValue: m.diceValue,
    lastDiceByPlayer: m.lastDiceByPlayer,
    consecutiveSixes: m.consecutiveSixes,
    winners: m.winners,
    winningTeam: m.winningTeam,
    stats: m.stats,
    turnCount: m.turnCount,
    lastEventText: m.lastEventText,
    threeSixesForfeit: m.rules.threeSixesForfeit,
    autoMoveSingle: m.rules.autoMoveSingle,
    ...(Object.keys(cleanSeq).length > 0 ? { lastControlSeq: cleanSeq } : {}),
  };
}

export function liveSessionToMatchState(session: LiveSessionDoc): MatchState {
  const players: PlayerConfig[] = PLAYER_ORDER.map((c) => {
    const seat = session.seats[c];
    return {
      color: c,
      tokenColor: seat.tokenColor,
      tokenStyle: seat.tokenStyle,
      name: seat.name,
      control: seat.uid ? 'human' : 'ai',
      active: Boolean(seat.active),
    };
  });

  const tokens: Record<PlayerColor, TokenState[]> = {
    red: session.match.tokens.red.map((step, id) => ({ id, color: 'red', step })),
    green: session.match.tokens.green.map((step, id) => ({ id, color: 'green', step })),
    yellow: session.match.tokens.yellow.map((step, id) => ({ id, color: 'yellow', step })),
    blue: session.match.tokens.blue.map((step, id) => ({ id, color: 'blue', step })),
  };

  return {
    gameMode: session.gameMode,
    teamMode: session.gameMode === 'team-2v2',
    players,
    tokens,
    currentTurnIndex: session.match.currentTurnIndex,
    activeOrder: session.match.activeOrder,
    phase: session.match.phase,
    diceValue: session.match.diceValue,
    lastDiceByPlayer: session.match.lastDiceByPlayer,
    consecutiveSixes: session.match.consecutiveSixes,
    winners: session.match.winners,
    winningTeam: session.match.winningTeam,
    stats: session.match.stats,
    turnCount: session.match.turnCount,
    lastEventText: session.match.lastEventText,
    rules: {
      threeSixesForfeit: session.match.threeSixesForfeit,
      autoMoveSingle: session.match.autoMoveSingle,
      fastAnimations: false,
    },
  };
}

export function rollControlledDiceValue(params: {
  match: MatchState;
  turnOwner: PlayerColor;
  roomControl?: RoomAdminControl;
  lastRoomSeq?: number;
  userRule?: UserDiceRule;
  userConsumedSeq?: number;
  opponentIsWinner?: boolean;
}): {
  rolled: number;
  consumedRoomSeq?: number;
  consumedUserSeq?: number;
} {
  const {
    match: currMatch,
    turnOwner,
    roomControl,
    lastRoomSeq = 0,
    userRule,
    userConsumedSeq = 0,
    opponentIsWinner = false,
  } = params;

  // 1. Room-level forced next dice
  const roomForced = roomControl?.forcedDice?.[turnOwner];
  if (
    roomForced &&
    roomForced.seq > lastRoomSeq &&
    Number.isInteger(roomForced.value) &&
    roomForced.value >= 1 &&
    roomForced.value <= 6
  ) {
    const matchingPendingUserSeq =
      userRule &&
      userRule.nextDice === roomForced.value &&
      (userRule.nextDiceSeq ?? 0) > userConsumedSeq
        ? userRule.nextDiceSeq
        : undefined;
    return {
      rolled: roomForced.value,
      consumedRoomSeq: roomForced.seq,
      ...(matchingPendingUserSeq !== undefined
        ? { consumedUserSeq: matchingPendingUserSeq }
        : {}),
    };
  }

  // 2. Per-user pre-set forced next dice
  if (
    userRule &&
    typeof userRule.nextDice === 'number' &&
    Number.isInteger(userRule.nextDice) &&
    userRule.nextDice >= 1 &&
    userRule.nextDice <= 6 &&
    (userRule.nextDiceSeq ?? 0) > userConsumedSeq
  ) {
    return {
      rolled: userRule.nextDice,
      consumedUserSeq: userRule.nextDiceSeq ?? 1,
    };
  }

  const targetColor = getControllingTokenColor(
    currMatch.tokens,
    turnOwner,
    currMatch.teamMode
  );

  const favored = roomControl?.favoredColor ?? null;
  const bias = Math.max(0, Math.min(100, roomControl?.winProbabilityBias ?? 0));

  const isMakeWinner =
    Boolean(userRule?.makeWinner) || (favored === turnOwner && bias >= 80);

  const isSuppressedOpponent =
    opponentIsWinner || (favored !== null && favored !== turnOwner && bias >= 80);

  const isSixBlocked =
    Boolean(userRule?.blockSixes) ||
    Boolean(roomControl?.blockedSixColors?.includes(turnOwner)) ||
    isSuppressedOpponent;

  const isSixBoosted =
    !isSixBlocked &&
    (Boolean(userRule?.boostSixes) ||
      Boolean(roomControl?.boostedSixColors?.includes(turnOwner)));

  const moverTeam = getPlayerTeam(targetColor);
  const activeOpponents = currMatch.activeOrder.filter((c) => {
    if (c === targetColor) return false;
    if (currMatch.teamMode && getPlayerTeam(c) === moverTeam) return false;
    return !currMatch.winners.includes(c);
  });

  const isTrackDangerous = (trackIdx: number): boolean => {
    if (SAFE_TRACK_INDICES.has(trackIdx)) return false;
    for (const oppColor of activeOpponents) {
      for (const oppTok of currMatch.tokens[oppColor]) {
        if (oppTok.step >= 0 && oppTok.step <= 50) {
          const oppIdx = getOuterTrackIndex(oppColor, oppTok.step);
          if (oppIdx === null) continue;
          const dist = (trackIdx - oppIdx + 52) % 52;
          if (dist >= 1 && dist <= 6 && oppTok.step + dist <= 50) {
            return true;
          }
        }
      }
    }
    return false;
  };

  // 3. Make-Winner intelligent dice selection
  if (isMakeWinner) {
    const preventThirdSix =
      currMatch.rules.threeSixesForfeit && currMatch.consecutiveSixes >= 2;
    const yardCount = currMatch.tokens[targetColor].filter(
      (tk) => tk.step === -1
    ).length;

    const weights = [1, 1, 1, 1, 1, 1];
    for (let face = 1; face <= 6; face++) {
      if (face === 6 && preventThirdSix) {
        weights[face - 1] = 0;
        continue;
      }
      const legal = getLegalTokenIds(currMatch.tokens, targetColor, face);
      if (legal.length === 0) {
        weights[face - 1] =
          face === 6 && yardCount > 0 ? 90 : yardCount === 4 ? 0.02 : 0.2;
        continue;
      }
      let bestMoveScore = 3;
      for (const tkId of legal) {
        const tk = currMatch.tokens[targetColor].find((t) => t.id === tkId);
        if (!tk) continue;
        let moveScore = 4 + (tk.step >= 0 ? tk.step * 0.25 : 0);
        const dest = getDestinationStep(tk.step, face);

        if (dest === 56) {
          moveScore = Math.max(moveScore, 180);
        }

        const caps = findCapturableOpponents(
          currMatch.tokens,
          targetColor,
          dest,
          currMatch.activeOrder,
          currMatch.teamMode
        );
        if (caps.length > 0) {
          moveScore = Math.max(moveScore, 140);
        }

        if (tk.step === -1 && dest === 0) {
          moveScore = Math.max(
            moveScore,
            yardCount === 4 ? 160 : yardCount >= 2 ? 95 : 55
          );
        }

        if (tk.step <= 50 && dest >= 51 && dest < 56) {
          moveScore = Math.max(moveScore, 100);
        }

        const destTrackIdx = getOuterTrackIndex(targetColor, dest);
        if (destTrackIdx !== null && SAFE_TRACK_INDICES.has(destTrackIdx)) {
          moveScore = Math.max(moveScore, 65);
        }

        const currTrackIdx = getOuterTrackIndex(targetColor, tk.step);
        if (currTrackIdx !== null && isTrackDangerous(currTrackIdx)) {
          moveScore += 28;
        }
        if (destTrackIdx !== null && isTrackDangerous(destTrackIdx)) {
          moveScore = Math.max(1, moveScore - 15);
        }

        if (face === 6 && tk.step >= 0) {
          moveScore += 18;
        }

        bestMoveScore = Math.max(bestMoveScore, moveScore);
      }
      weights[face - 1] = bestMoveScore;
    }

    const total = weights.reduce((a, b) => a + b, 0);
    if (total > 0) {
      let pick = Math.random() * total;
      for (let i = 0; i < 6; i++) {
        pick -= weights[i];
        if (pick <= 0) {
          return { rolled: i + 1 };
        }
      }
    }
    return { rolled: preventThirdSix ? 5 : 6 };
  }

  // 4. Block Sixes (or opponent suppressed under Make Winner)
  if (isSixBlocked) {
    const safeCandidates = [1, 2, 3, 4, 5].filter((face) => {
      if (!isSuppressedOpponent) return true;
      const legal = getLegalTokenIds(currMatch.tokens, targetColor, face);
      if (legal.length === 0) return true;
      // Only consider faces that have at least one non-winning, non-capturing move
      return legal.some((tkId) => {
        const tk = currMatch.tokens[targetColor].find((t) => t.id === tkId);
        if (!tk) return false;
        const dest = getDestinationStep(tk.step, face);
        if (dest === 56) return false;
        const caps = findCapturableOpponents(
          currMatch.tokens,
          targetColor,
          dest,
          currMatch.activeOrder,
          currMatch.teamMode
        );
        return caps.length === 0;
      });
    });

    const nonCaptureCandidates =
      safeCandidates.length > 0
        ? safeCandidates
        : [1, 2, 3, 4, 5].filter((face) => {
            if (!isSuppressedOpponent) return true;
            const legal = getLegalTokenIds(currMatch.tokens, targetColor, face);
            return !legal.some((tkId) => {
              const tk = currMatch.tokens[targetColor].find((t) => t.id === tkId);
              if (!tk) return false;
              const dest = getDestinationStep(tk.step, face);
              return (
                findCapturableOpponents(
                  currMatch.tokens,
                  targetColor,
                  dest,
                  currMatch.activeOrder,
                  currMatch.teamMode
                ).length > 0
              );
            });
          });

    const pool =
      nonCaptureCandidates.length > 0 ? nonCaptureCandidates : [1, 2, 3, 4, 5];
    return { rolled: pool[Math.floor(Math.random() * pool.length)] };
  }

  // 5. Boost Sixes
  if (isSixBoosted) {
    return {
      rolled: Math.random() < 0.55 ? 6 : Math.floor(Math.random() * 5) + 1,
    };
  }

  // 6. Standard bias (if < 80%)
  if (favored && bias > 0) {
    if (turnOwner === favored) {
      const weights = [1, 1, 1, 1, 1, 1 + (bias / 100) * 4];
      const total = weights.reduce((a, b) => a + b, 0);
      let pick = Math.random() * total;
      for (let i = 0; i < 6; i++) {
        pick -= weights[i];
        if (pick <= 0) return { rolled: i + 1 };
      }
    } else {
      const sixProb = Math.max(0.03, (1 / 6) * (1 - (bias / 100) * 0.65));
      return {
        rolled: Math.random() < sixProb ? 6 : Math.floor(Math.random() * 5) + 1,
      };
    }
  }

  return { rolled: Math.floor(Math.random() * 6) + 1 };
}
