import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowDownToLine,
  Ban,
  Check,
  Coins,
  Copy,
  Cpu,
  Crown,
  Eye,
  EyeOff,
  Globe,
  Link2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Phone,
  Play,
  PlusCircle,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  User as UserIcon,
  UserPlus,
  Users,
} from 'lucide-react';
import { ADMIN_BOOTSTRAP_EMAIL } from '../firebase';
import {
  COLOR_LABELS,
  TOKEN_COLOR_ORDER,
  TOKEN_STYLES,
} from '../constants/board';
import {
  BoardThemeDefinition,
  CoinRequestDoc,
  GameMode,
  GameRulesConfig,
  Language,
  OnlineRoomDoc,
  PaymentMethod,
  ShopConfigDoc,
  TokenColorId,
  TokenStyleId,
  UserWalletStats,
  WithdrawPaymentMethod,
  WithdrawRequestDoc,
} from '../types/ludo';
import { getPlayerTeam } from '../utils/engine';
import { COPY, formatNum } from '../utils/i18n';
import {
  createOnlineRoom,
  getModeMaxPlayers,
  getModeSeatOrder,
  joinOnlineRoom,
  leaveOnlineRoom,
  startOnlineRoomMatch,
  submitCoinRequest,
  submitWithdrawRequest,
  updateMySeatStyle,
  uploadDepositScreenshot,
} from '../utils/online';
import { AdminShopPanel } from './AdminShopPanel';
import { TokenGraphic } from './TokenGraphic';

interface OnlineHubProps {
  authReady: boolean;
  authUser: User | null;
  authDisplayName: string;
  authBusy: boolean;
  authError: string;
  isAdmin: boolean;
  wallet: UserWalletStats | null;
  shopConfig: ShopConfigDoc;
  myCoinRequests: CoinRequestDoc[];
  myWithdrawRequests: WithdrawRequestDoc[];
  initialRoomCode: string;
  activeRoom: OnlineRoomDoc | null;
  myRooms: OnlineRoomDoc[];
  defaultTokenStyle: TokenStyleId;
  rules: GameRulesConfig;
  theme: BoardThemeDefinition;
  lang: Language;
  onSignInMobile: (identifier: string, password: string) => Promise<void>;
  onRegisterMobile: (name: string, mobile: string, password: string) => Promise<void>;
  onClearAuthError: () => void;
  onSignOut: () => void;
  onSwitchToOffline: () => void;
  onSelectRoom: (roomCode: string) => void;
  onClearRoom: () => void;
  onStartOnlineCpu: (
    cpuCount: 1 | 2 | 3,
    preferredColor: TokenColorId,
    preferredStyle: TokenStyleId,
    stake: number
  ) => Promise<void>;
  externalError?: string;
}

const STAKE_PRESETS = [0, 50, 100, 500, 1000] as const;

export const OnlineHub: React.FC<OnlineHubProps> = ({
  authReady,
  authUser,
  authDisplayName,
  authBusy,
  authError,
  isAdmin,
  wallet,
  shopConfig,
  myCoinRequests,
  myWithdrawRequests,
  initialRoomCode,
  activeRoom,
  myRooms,
  defaultTokenStyle,
  rules,
  theme,
  lang,
  onSignInMobile,
  onRegisterMobile,
  onClearAuthError,
  onSignOut,
  onSwitchToOffline,
  onSelectRoom,
  onClearRoom,
  onStartOnlineCpu,
  externalError = '',
}) => {
  const t = COPY[lang];

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [authName, setAuthName] = useState('');
  const [authMobile, setAuthMobile] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [createMode, setCreateMode] = useState<GameMode>('solo-4');
  const [cpuCount, setCpuCount] = useState<1 | 2 | 3>(1);
  const [preferredColor, setPreferredColor] = useState<TokenColorId>('red');
  const [preferredStyle, setPreferredStyle] =
    useState<TokenStyleId>(defaultTokenStyle);
  const [roomStakeInput, setRoomStakeInput] = useState('0');
  const [cpuStakeInput, setCpuStakeInput] = useState('0');
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [busyAction, setBusyAction] = useState<
    'create' | 'join' | 'start' | 'cpu' | null
  >(null);
  const [seatBusy, setSeatBusy] = useState(false);
  const [roomError, setRoomError] = useState('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  const [walletTab, setWalletTab] = useState<'buy' | 'withdraw'>('buy');
  const [reqAmountInput, setReqAmountInput] = useState('500');
  const [reqMethod, setReqMethod] = useState<PaymentMethod>('bkash');
  const [reqSenderNumber, setReqSenderNumber] = useState('');
  const [reqTxId, setReqTxId] = useState('');
  const [reqScreenshotUrl, setReqScreenshotUrl] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [uploadFallbackHint, setUploadFallbackHint] = useState(false);
  const [reqNoteInput, setReqNoteInput] = useState('');
  const [reqBusy, setReqBusy] = useState(false);
  const [reqSent, setReqSent] = useState(false);
  const [reqError, setReqError] = useState('');

  const [wdAmountInput, setWdAmountInput] = useState('500');
  const [wdMethod, setWdMethod] = useState<WithdrawPaymentMethod>('bkash');
  const [wdAccount, setWdAccount] = useState('');
  const [wdBusy, setWdBusy] = useState(false);
  const [wdSent, setWdSent] = useState(false);
  const [wdError, setWdError] = useState('');
  const coinReqCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialRoomCode) {
      setJoinCode(initialRoomCode);
    }
  }, [initialRoomCode]);

  const isBlocked = Boolean(wallet?.isBlocked);
  const userCoins = wallet?.coins ?? 0;
  const coinRate = shopConfig.coinRate ?? 1;
  const parsedRoomStake = Math.max(0, Math.floor(Number(roomStakeInput) || 0));
  const parsedCpuStake = Math.max(0, Math.floor(Number(cpuStakeInput) || 0));

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Clipboard blocked in iframe fallback ignored silently
    }
  };

  const scrollToCoinRequest = (tab: 'buy' | 'withdraw' = 'buy') => {
    setWalletTab(tab);
    window.setTimeout(() => {
      coinReqCardRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
  };

  const handleCreate = async () => {
    if (!authUser || busyAction) return;
    if (isBlocked) {
      setRoomError(t.accountBlockedBanner);
      return;
    }
    if (parsedRoomStake > userCoins) {
      setRoomError(t.insufficientCoins);
      return;
    }
    setRoomError('');
    setBusyAction('create');
    try {
      const code = await createOnlineRoom(
        authUser,
        createMode,
        preferredColor,
        preferredStyle,
        rules,
        parsedRoomStake
      );
      onSelectRoom(code);
    } catch (err) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_COINS') {
        setRoomError(t.insufficientCoins);
      } else if (err instanceof Error && err.message === 'ACCOUNT_BLOCKED') {
        setRoomError(t.accountBlockedBanner);
      } else {
        setRoomError(err instanceof Error ? err.message : 'Error creating room');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!authUser || busyAction) return;
    if (isBlocked) {
      setRoomError(t.accountBlockedBanner);
      return;
    }
    setRoomError('');
    setBusyAction('join');
    try {
      const res = await joinOnlineRoom(authUser, joinCode, preferredStyle);
      if (res.status === 'not_found') {
        setRoomError(t.roomNotFound);
      } else if (res.status === 'unavailable') {
        setRoomError(t.roomFullOrStarted);
      } else if (res.status === 'insufficient_coins') {
        setRoomError(
          `${t.insufficientCoins} (${formatNum(res.entryFee ?? 0, lang)} ${t.coinsLabel})`
        );
      } else {
        onSelectRoom(res.code);
      }
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Error joining room');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartCpuClick = async () => {
    if (!authUser || busyAction) return;
    if (isBlocked) {
      setRoomError(t.accountBlockedBanner);
      return;
    }
    if (parsedCpuStake > userCoins) {
      setRoomError(t.insufficientCoins);
      return;
    }
    setRoomError('');
    setBusyAction('cpu');
    try {
      await onStartOnlineCpu(
        cpuCount,
        preferredColor,
        preferredStyle,
        parsedCpuStake
      );
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Error starting match');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadReceipt = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !authUser) return;
    setUploadingReceipt(true);
    setUploadFallbackHint(false);
    setReqError('');
    try {
      const url = await uploadDepositScreenshot(authUser.uid, file);
      setReqScreenshotUrl(url);
    } catch {
      setUploadFallbackHint(true);
    } finally {
      setUploadingReceipt(false);
      e.target.value = '';
    }
  };

  const handleSubmitCoinRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser || reqBusy) return;
    if (isBlocked) {
      setReqError(t.accountBlockedBanner);
      return;
    }
    const cleanAmount = Math.floor(Number(reqAmountInput) || 0);
    if (!Number.isFinite(cleanAmount) || cleanAmount < 1) {
      setReqError(t.coinAmountLabel);
      return;
    }
    setReqError('');
    setReqSent(false);
    setReqBusy(true);
    try {
      await submitCoinRequest(authUser, cleanAmount, {
        paymentMethod: reqMethod,
        senderNumber: reqSenderNumber,
        txId: reqTxId,
        screenshotUrl: reqScreenshotUrl,
        note: reqNoteInput,
      });
      setReqSenderNumber('');
      setReqTxId('');
      setReqScreenshotUrl('');
      setReqNoteInput('');
      setUploadFallbackHint(false);
      setReqSent(true);
      window.setTimeout(() => setReqSent(false), 3000);
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setReqBusy(false);
    }
  };

  const handleSubmitWithdrawRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser || wdBusy) return;
    if (isBlocked) {
      setWdError(t.accountBlockedBanner);
      return;
    }
    const cleanAmount = Math.floor(Number(wdAmountInput) || 0);
    if (!Number.isFinite(cleanAmount) || cleanAmount < 1) {
      setWdError(t.withdrawErrMin);
      return;
    }
    if (cleanAmount > userCoins) {
      setWdError(t.withdrawErrBalance);
      return;
    }
    const cleanAcc = wdAccount.trim();
    if (cleanAcc.length < 6) {
      setWdError(t.withdrawErrAcc);
      return;
    }
    setWdError('');
    setWdSent(false);
    setWdBusy(true);
    try {
      await submitWithdrawRequest(
        authUser,
        cleanAmount,
        coinRate,
        wdMethod,
        cleanAcc
      );
      setWdAccount('');
      setWdSent(true);
      window.setTimeout(() => setWdSent(false), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Withdraw failed';
      if (msg === 'INSUFFICIENT_COINS') {
        setWdError(t.withdrawErrBalance);
      } else if (msg === 'INVALID_ACCOUNT') {
        setWdError(t.withdrawErrAcc);
      } else if (msg === 'ACCOUNT_BLOCKED') {
        setWdError(t.accountBlockedBanner);
      } else {
        setWdError(msg);
      }
    } finally {
      setWdBusy(false);
    }
  };

  const handleLeaveOrCancel = async () => {
    if (!authUser || !activeRoom) return;
    setRoomError('');
    try {
      await leaveOnlineRoom(authUser, activeRoom);
      onClearRoom();
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Error leaving room');
    }
  };

  const handleStartRoom = async () => {
    if (!activeRoom || busyAction) return;
    setRoomError('');
    setBusyAction('start');
    try {
      await startOnlineRoomMatch(activeRoom, rules);
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Error starting match');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSeatPatch = async (
    patch: Partial<{ tokenColor: TokenColorId; tokenStyle: TokenStyleId }>
  ) => {
    if (!authUser || !activeRoom || activeRoom.status !== 'waiting' || seatBusy) {
      return;
    }
    setRoomError('');
    setSeatBusy(true);
    try {
      await updateMySeatStyle(authUser, activeRoom, patch);
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Error updating seat');
    } finally {
      setSeatBusy(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authReady || authBusy) return;
    if (authTab === 'login') {
      await onSignInMobile(authMobile, authPassword);
    } else {
      await onRegisterMobile(authName, authMobile, authPassword);
    }
  };

  // 1. Not Signed In -> Mobile Number + Password Login / Create Account inside the app
  if (!authReady || !authUser) {
    return (
      <div className="max-w-md mx-auto py-4 sm:py-8">
        <div
          className="rounded-2xl p-6 sm:p-8 shadow-xl space-y-5"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <div className="text-center space-y-2">
            <div
              className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
              style={{
                backgroundColor: theme.accentBg,
                color: theme.accentText,
              }}
            >
              <Globe className="w-6 h-6" />
            </div>

            <h2
              className="text-xl sm:text-2xl font-bold"
              style={{ color: theme.textPrimary }}
            >
              {t.onlineTitle}
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed" style={{ color: theme.textMuted }}>
              {t.onlineSubtitle}
            </p>
          </div>

          {initialRoomCode && (
            <div
              className="rounded-xl p-3 text-sm font-semibold text-center"
              style={{
                backgroundColor: theme.appBg,
                color: theme.textPrimary,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              {t.inviteJoinHint}: <span className="font-mono tracking-widest">{initialRoomCode}</span>
            </div>
          )}

          {/* Login / Create Account Mode Switcher */}
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-xl"
            style={{ backgroundColor: theme.appBg }}
          >
            <button
              type="button"
              onClick={() => {
                setAuthTab('login');
                onClearAuthError();
              }}
              className="py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer"
              style={{
                backgroundColor: authTab === 'login' ? theme.surfaceBg : 'transparent',
                color: authTab === 'login' ? theme.textPrimary : theme.textMuted,
                boxShadow: authTab === 'login' ? '0 2px 6px rgba(0,0,0,0.08)' : undefined,
              }}
            >
              {t.authTabLogin}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('register');
                onClearAuthError();
              }}
              className="py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer"
              style={{
                backgroundColor: authTab === 'register' ? theme.surfaceBg : 'transparent',
                color: authTab === 'register' ? theme.textPrimary : theme.textMuted,
                boxShadow: authTab === 'register' ? '0 2px 6px rgba(0,0,0,0.08)' : undefined,
              }}
            >
              {t.authTabRegister}
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {authTab === 'register' && (
              <div className="space-y-1.5">
                <label
                  className="block text-xs font-semibold"
                  style={{ color: theme.textPrimary }}
                >
                  {t.nameLabel}
                </label>
                <div className="relative">
                  <UserIcon
                    className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                    style={{ color: theme.textMuted }}
                  />
                  <input
                    type="text"
                    value={authName}
                    maxLength={40}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder={t.namePlaceholder}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm font-medium focus:outline-none focus:ring-2"
                    style={{
                      backgroundColor: theme.appBg,
                      color: theme.textPrimary,
                      border: `1px solid ${theme.surfaceBorder}`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                className="block text-xs font-semibold"
                style={{ color: theme.textPrimary }}
              >
                {authTab === 'login' ? t.loginIdentifierLabel : t.mobileLabel}
              </label>
              <div className="relative">
                {authTab === 'login' ? (
                  <Mail
                    className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                    style={{ color: theme.textMuted }}
                  />
                ) : (
                  <Phone
                    className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                    style={{ color: theme.textMuted }}
                  />
                )}
                <input
                  type={authTab === 'login' ? 'text' : 'tel'}
                  inputMode={authTab === 'login' ? 'email' : 'tel'}
                  autoComplete={authTab === 'login' ? 'username' : 'tel'}
                  value={authMobile}
                  onChange={(e) => setAuthMobile(e.target.value)}
                  placeholder={
                    authTab === 'login'
                      ? t.loginIdentifierPlaceholder
                      : t.mobilePlaceholder
                  }
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm font-medium focus:outline-none focus:ring-2"
                  style={{
                    backgroundColor: theme.appBg,
                    color: theme.textPrimary,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                className="block text-xs font-semibold"
                style={{ color: theme.textPrimary }}
              >
                {t.passwordLabel}
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                  style={{ color: theme.textMuted }}
                />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl text-sm font-medium focus:outline-none focus:ring-2"
                  style={{
                    backgroundColor: theme.appBg,
                    color: theme.textPrimary,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer p-1"
                  style={{ color: theme.textMuted }}
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {authError && (
              <div className="rounded-xl p-3 text-xs font-medium bg-red-500/10 text-red-500 border border-red-500/30">
                {authError}
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="submit"
                disabled={!authReady || authBusy}
                className="w-full py-3 px-5 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg transition-transform hover:scale-[1.01] active:scale-95 cursor-pointer disabled:opacity-60"
                style={{
                  backgroundColor: theme.accentBg,
                  color: theme.accentText,
                }}
              >
                {authTab === 'login' ? (
                  <>
                    <LogIn className="w-4 h-4" />
                    {authBusy ? t.signingIn : t.signInBtn}
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    {authBusy ? t.creatingAccount : t.registerBtn}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onSwitchToOffline}
                className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs sm:text-sm cursor-pointer transition-opacity hover:opacity-80"
                style={{
                  backgroundColor: theme.appBg,
                  color: theme.textPrimary,
                  border: `1px solid ${theme.surfaceBorder}`,
                }}
              >
                {t.backToOffline}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // 2. Active Waiting Room
  if (activeRoom && activeRoom.status === 'waiting') {
    const seatOrder = getModeSeatOrder(activeRoom.gameMode);
    const isHost = activeRoom.hostUid === authUser.uid;
    const isTeamMode = activeRoom.gameMode === 'team-2v2';
    const joinedCount = activeRoom.memberUids.length;
    const canStart = isHost && joinedCount >= 2;
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${activeRoom.roomCode}`;

    return (
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Room Code & Invite Card */}
        <div
          className="rounded-2xl p-5 sm:p-6 space-y-4"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: theme.textMuted }}
              >
                {t.roomCodeLabel} · {formatNum(joinedCount, lang)}/{formatNum(activeRoom.maxPlayers, lang)}
              </div>
              <div
                className="text-3xl font-mono font-bold tracking-[0.22em]"
                style={{ color: theme.textPrimary }}
              >
                {activeRoom.roomCode}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleCopy(activeRoom.roomCode, 'code')}
                className="px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: theme.appBg,
                  color: theme.textPrimary,
                  border: `1px solid ${theme.surfaceBorder}`,
                }}
              >
                {copiedType === 'code' ? (
                  <Check className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copiedType === 'code' ? t.copied : t.copyCode}
              </button>

              <button
                type="button"
                onClick={() => handleCopy(inviteUrl, 'link')}
                className="px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: theme.accentBg,
                  color: theme.accentText,
                }}
              >
                {copiedType === 'link' ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Link2 className="w-4 h-4" />
                )}
                {copiedType === 'link' ? t.copied : t.copyLink}
              </button>
            </div>
          </div>

          {/* 2/3/4 Seats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {seatOrder.map((seatColor, idx) => {
              const seat = activeRoom.seats[seatColor];
              const isOccupied = seat.uid !== null;
              const isMine = seat.uid === authUser.uid;
              const palette = theme.colors[seat.tokenColor];
              const team = getPlayerTeam(seatColor);

              return (
                <div
                  key={seatColor}
                  className="rounded-xl p-3.5 space-y-2.5"
                  style={{
                    backgroundColor: theme.appBg,
                    border: isMine
                      ? `2px solid ${palette.main}`
                      : `1px ${isOccupied ? 'solid' : 'dashed'} ${theme.surfaceBorder}`,
                    opacity: isOccupied ? 1 : 0.72,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <TokenGraphic
                        styleId={seat.tokenStyle}
                        palette={palette}
                        uid={`wait-${seatColor}-${seat.tokenStyle}`}
                        tokenIndex={idx % 4}
                        className="w-8 h-8 shrink-0"
                      />
                      <div className="min-w-0">
                        <div
                          className="font-semibold text-sm truncate flex items-center gap-1.5"
                          style={{ color: theme.textPrimary }}
                        >
                          <span className="truncate">
                            {isOccupied ? seat.name : t.seatEmpty}
                          </span>
                          {seat.uid === activeRoom.hostUid && (
                            <Crown
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: palette.main }}
                            />
                          )}
                        </div>
                        <div
                          className="text-xs"
                          style={{ color: theme.textMuted }}
                        >
                          {COLOR_LABELS[seat.tokenColor][lang]}
                          {isTeamMode &&
                            ` · ${team === 'A' ? t.teamAShort : t.teamBShort}`}
                        </div>
                      </div>
                    </div>
                  </div>

                  {isMine && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center gap-1.5">
                        {TOKEN_COLOR_ORDER.map((cOpt) => {
                          const sw = theme.colors[cOpt];
                          const selected = seat.tokenColor === cOpt;
                          return (
                            <button
                              key={cOpt}
                              type="button"
                              disabled={seatBusy}
                              onClick={() =>
                                void handleSeatPatch({
                                  tokenColor: cOpt,
                                })
                              }
                              className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-60"
                              style={{
                                backgroundColor: sw.main,
                                border: selected
                                  ? `2px solid ${theme.textPrimary}`
                                  : '2px solid rgba(255,255,255,0.7)',
                              }}
                              aria-label={COLOR_LABELS[cOpt][lang]}
                            >
                              {selected && (
                                <Check className="w-3 h-3 text-white" strokeWidth={3} />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <select
                        value={seat.tokenStyle}
                        disabled={seatBusy}
                        onChange={(e) =>
                          void handleSeatPatch({
                            tokenStyle: e.target.value as TokenStyleId,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-60"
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
                  )}
                </div>
              );
            })}
          </div>

          {/* Room Action Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={handleLeaveOrCancel}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: theme.appBg,
                color: theme.textPrimary,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              {isHost ? (
                <>
                  <Trash2 className="w-4 h-4" />
                  {t.cancelRoom}
                </>
              ) : (
                t.leaveRoom
              )}
            </button>

            {isHost ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                {!canStart && (
                  <span className="text-xs" style={{ color: theme.textMuted }}>
                    {t.needTwoPlayers}
                  </span>
                )}
                <button
                  type="button"
                  disabled={!canStart || busyAction === 'start'}
                  onClick={handleStartRoom}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: theme.accentBg,
                    color: theme.accentText,
                  }}
                >
                  <Play className="w-4 h-4 fill-current" />
                  {t.startOnlineMatch}
                </button>
              </div>
            ) : (
              <span className="text-xs font-semibold" style={{ color: theme.textMuted }}>
                {t.waitingPlayers}...
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  const isBootstrapAdminEmail =
    (authUser.email ?? '').toLowerCase() ===
    ADMIN_BOOTSTRAP_EMAIL.toLowerCase();

  // 3. Dedicated Admin View (NO Create Room / Join Room / Play vs CPU / Buy Coins)
  if (isAdmin || isBootstrapAdminEmail) {
    return (
      <div className="space-y-5">
        {/* Admin Identity Bar */}
        <div
          className="rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center font-bold shrink-0"
              style={{
                backgroundColor: theme.accentBg,
                color: theme.accentText,
              }}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="font-bold text-sm truncate"
                  style={{ color: theme.textPrimary }}
                >
                  {authDisplayName || authUser.displayName || 'Admin'}
                </span>
                <span className="px-2 py-0.5 rounded-lg text-xs font-bold bg-amber-500/15 text-amber-600">
                  {t.adminPanelBadge}
                </span>
              </div>
              <div className="text-xs font-mono truncate" style={{ color: theme.textMuted }}>
                {authUser.email || ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: theme.appBg,
              color: theme.textPrimary,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.signOut}
          </button>
        </div>

        <AdminShopPanel adminUser={authUser} theme={theme} lang={lang} />
      </div>
    );
  }

  // 4. Signed-In Player Hub (Create Room, Join by Code, Online vs CPU, Coin Buy & Withdraw Requests)
  const modeOptions: Array<{ id: GameMode; label: string }> = [
    { id: 'solo-2', label: t.players2 },
    { id: 'solo-3', label: t.players3 },
    { id: 'solo-4', label: t.players4 },
    { id: 'team-2v2', label: t.playersTeam2v2 },
  ];

  return (
    <div className="space-y-6">
      {/* Signed-In Player Bar */}
      <div
        className="rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
        style={{
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center font-bold shrink-0"
            style={{
              backgroundColor: theme.accentBg,
              color: theme.accentText,
            }}
          >
            {(authDisplayName || authUser.displayName || 'P').slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="font-bold text-sm truncate"
                style={{ color: theme.textPrimary }}
              >
                {authDisplayName || authUser.displayName || 'Player'}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-bold bg-amber-500/15 text-amber-600">
                <Coins className="w-3.5 h-3.5" />
                {formatNum(userCoins, lang)} {t.coinsLabel}
              </span>
            </div>
            <div className="text-xs truncate" style={{ color: theme.textMuted }}>
              {wallet
                ? `${t.matchesPlayed}: ${formatNum(wallet.matchesPlayed, lang)} · ${t.onlineWinsLabel}: ${formatNum(wallet.wins, lang)}`
                : t.onlineTitle}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => scrollToCoinRequest('buy')}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer bg-amber-500/15 text-amber-600 border border-amber-500/30"
          >
            <Coins className="w-3.5 h-3.5" />
            {t.buyCoinsBtn}
          </button>

          <button
            type="button"
            onClick={() => scrollToCoinRequest('withdraw')}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer bg-emerald-500/15 text-emerald-600 border border-emerald-500/30"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            {t.playerWalletWithdrawTab}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: theme.appBg,
              color: theme.textPrimary,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.signOut}
          </button>
        </div>
      </div>

      {isBlocked && (
        <div className="rounded-2xl p-4 flex items-center gap-3 bg-red-500/15 border border-red-500/40 text-red-500">
          <Ban className="w-5 h-5 shrink-0" />
          <p className="text-xs sm:text-sm font-bold">{t.accountBlockedBanner}</p>
        </div>
      )}

      <>
          {(roomError || externalError) && (
            <div className="rounded-xl p-3 text-sm font-medium bg-red-500/10 text-red-500 border border-red-500/30">
              {roomError || externalError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Create Room */}
            <div
              className="lg:col-span-7 rounded-2xl p-5 sm:p-6 space-y-5"
              style={{
                backgroundColor: theme.surfaceBg,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4" style={{ color: theme.textMuted }} />
                <h2
                  className="text-base font-bold"
                  style={{ color: theme.textPrimary }}
                >
                  {t.createRoomTitle}
                </h2>
              </div>

              <div
                className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1 rounded-xl"
                style={{ backgroundColor: theme.appBg }}
              >
                {modeOptions.map((opt) => {
                  const selected = createMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCreateMode(opt.id)}
                      className="py-2.5 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer truncate"
                      style={{
                        backgroundColor: selected
                          ? theme.surfaceBg
                          : 'transparent',
                        color: selected ? theme.textPrimary : theme.textMuted,
                        boxShadow: selected
                          ? '0 2px 6px rgba(0,0,0,0.08)'
                          : undefined,
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Entry Coins Stake (Unlimited / Free Play) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: theme.textPrimary }}
                  >
                    {t.entryFeeLabel}
                  </span>
                  {parsedRoomStake > 0 && (
                    <span className="text-xs font-bold text-amber-600">
                      {t.winPrizeHint}:{' '}
                      {formatNum(
                        parsedRoomStake * getModeMaxPlayers(createMode),
                        lang
                      )}{' '}
                      {t.coinsLabel}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {STAKE_PRESETS.map((amt) => {
                    const selected = parsedRoomStake === amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setRoomStakeInput(String(amt))}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                        style={{
                          backgroundColor: selected
                            ? theme.accentBg
                            : theme.appBg,
                          color: selected ? theme.accentText : theme.textPrimary,
                          border: `1px solid ${theme.surfaceBorder}`,
                        }}
                      >
                        {amt === 0 ? t.freePlay : formatNum(amt, lang)}
                      </button>
                    );
                  })}

                  <input
                    type="number"
                    min={0}
                    value={roomStakeInput}
                    onChange={(e) => setRoomStakeInput(e.target.value)}
                    placeholder={t.customStakePlaceholder}
                    className="w-32 px-2.5 py-1.5 rounded-lg text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: theme.appBg,
                      color: theme.textPrimary,
                      border: `1px solid ${theme.surfaceBorder}`,
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  {TOKEN_COLOR_ORDER.map((cOpt) => {
                    const sw = theme.colors[cOpt];
                    const selected = preferredColor === cOpt;
                    return (
                      <button
                        key={cOpt}
                        type="button"
                        onClick={() => setPreferredColor(cOpt)}
                        aria-label={COLOR_LABELS[cOpt][lang]}
                        className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
                        style={{
                          backgroundColor: sw.main,
                          border: selected
                            ? `2.5px solid ${theme.textPrimary}`
                            : '2px solid rgba(255,255,255,0.7)',
                        }}
                      >
                        {selected && (
                          <Check
                            className="w-3.5 h-3.5 text-white"
                            strokeWidth={3}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <select
                  value={preferredStyle}
                  onChange={(e) =>
                    setPreferredStyle(e.target.value as TokenStyleId)
                  }
                  className="px-3 py-2 rounded-xl text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: theme.appBg,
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

              <button
                type="button"
                disabled={busyAction === 'create'}
                onClick={handleCreate}
                className="w-full py-3 px-5 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
                style={{
                  backgroundColor: theme.accentBg,
                  color: theme.accentText,
                }}
              >
                <PlusCircle className="w-5 h-5" />
                {busyAction === 'create' ? t.creatingRoom : t.createRoomBtn}
              </button>
            </div>

            {/* Join by Code + Active Rooms */}
            <div className="lg:col-span-5 space-y-5">
              <form
                onSubmit={handleJoin}
                className="rounded-2xl p-5 sm:p-6 space-y-4"
                style={{
                  backgroundColor: theme.surfaceBg,
                  border: `1px solid ${theme.surfaceBorder}`,
                }}
              >
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4" style={{ color: theme.textMuted }} />
                  <h2
                    className="text-base font-bold"
                    style={{ color: theme.textPrimary }}
                  >
                    {t.joinRoomTitle}
                  </h2>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={joinCode}
                    maxLength={6}
                    onChange={(e) =>
                      setJoinCode(
                        e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                      )
                    }
                    placeholder={t.roomCodePlaceholder}
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl font-mono text-sm font-bold tracking-widest uppercase focus:outline-none focus:ring-2"
                    style={{
                      backgroundColor: theme.appBg,
                      color: theme.textPrimary,
                      border: `1px solid ${theme.surfaceBorder}`,
                    }}
                  />
                  <button
                    type="submit"
                    disabled={joinCode.length < 6 || busyAction === 'join'}
                    className="px-4 py-2.5 rounded-xl font-bold text-sm cursor-pointer disabled:opacity-50 shrink-0"
                    style={{
                      backgroundColor: theme.accentBg,
                      color: theme.accentText,
                    }}
                  >
                    {busyAction === 'join' ? t.joiningRoom : t.joinRoomBtn}
                  </button>
                </div>
              </form>

              {myRooms.length > 0 && (
                <div
                  className="rounded-2xl p-5 space-y-3"
                  style={{
                    backgroundColor: theme.surfaceBg,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                >
                  <h3
                    className="text-sm font-bold"
                    style={{ color: theme.textPrimary }}
                  >
                    {t.myRoomsTitle}
                  </h3>
                  <div className="space-y-2">
                    {myRooms.map((r) => (
                      <button
                        key={r.roomCode}
                        type="button"
                        onClick={() => onSelectRoom(r.roomCode)}
                        className="w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between text-left cursor-pointer"
                        style={{
                          backgroundColor: theme.appBg,
                          border: `1px solid ${theme.surfaceBorder}`,
                        }}
                      >
                        <div>
                          <div
                            className="font-mono font-bold text-sm tracking-wider"
                            style={{ color: theme.textPrimary }}
                          >
                            {r.roomCode}
                          </div>
                          <div className="text-xs" style={{ color: theme.textMuted }}>
                            {formatNum(r.memberUids.length, lang)}/
                            {formatNum(r.maxPlayers, lang)} ·{' '}
                            {r.status === 'playing'
                              ? t.onlinePlayingTag
                              : t.waitingPlayers}
                            {(r.entryFee ?? 0) > 0 &&
                              ` · ${formatNum(r.entryFee ?? 0, lang)} ${t.coinsLabel}`}
                          </div>
                        </div>
                        <Play className="w-4 h-4" style={{ color: theme.textPrimary }} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Separate Online vs Computer Mode */}
          <div
            className="rounded-2xl p-5 sm:p-6 space-y-4"
            style={{
              backgroundColor: theme.surfaceBg,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4" style={{ color: theme.textMuted }} />
                  <h2
                    className="text-base font-bold"
                    style={{ color: theme.textPrimary }}
                  >
                    {t.onlineCpuTitle}
                  </h2>
                </div>
                <p className="text-xs" style={{ color: theme.textMuted }}>
                  {t.onlineCpuSubtitle}
                </p>
              </div>
            </div>

            <div
              className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 rounded-xl"
              style={{ backgroundColor: theme.appBg }}
            >
              {(
                [
                  { count: 1, label: t.onlineCpu1v1 },
                  { count: 2, label: t.onlineCpu1v2 },
                  { count: 3, label: t.onlineCpu1v3 },
                ] as const
              ).map((opt) => {
                const selected = cpuCount === opt.count;
                return (
                  <button
                    key={opt.count}
                    type="button"
                    onClick={() => setCpuCount(opt.count)}
                    className="py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer truncate"
                    style={{
                      backgroundColor: selected ? theme.surfaceBg : 'transparent',
                      color: selected ? theme.textPrimary : theme.textMuted,
                      boxShadow: selected
                        ? '0 2px 6px rgba(0,0,0,0.08)'
                        : undefined,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Entry Coins Stake for CPU Match */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span
                  className="text-xs font-semibold"
                  style={{ color: theme.textPrimary }}
                >
                  {t.entryFeeLabel}
                </span>
                {parsedCpuStake > 0 && (
                  <span className="text-xs font-bold text-amber-600">
                    {t.winPrizeHint}:{' '}
                    {formatNum(parsedCpuStake * (cpuCount + 1), lang)}{' '}
                    {t.coinsLabel}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {STAKE_PRESETS.map((amt) => {
                  const selected = parsedCpuStake === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCpuStakeInput(String(amt))}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: selected ? theme.accentBg : theme.appBg,
                        color: selected ? theme.accentText : theme.textPrimary,
                        border: `1px solid ${theme.surfaceBorder}`,
                      }}
                    >
                      {amt === 0 ? t.freePlay : formatNum(amt, lang)}
                    </button>
                  );
                })}

                <input
                  type="number"
                  min={0}
                  value={cpuStakeInput}
                  onChange={(e) => setCpuStakeInput(e.target.value)}
                  placeholder={t.customStakePlaceholder}
                  className="w-32 px-2.5 py-1.5 rounded-lg text-xs font-semibold focus:outline-none"
                  style={{
                    backgroundColor: theme.appBg,
                    color: theme.textPrimary,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  {TOKEN_COLOR_ORDER.map((cOpt) => {
                    const sw = theme.colors[cOpt];
                    const selected = preferredColor === cOpt;
                    return (
                      <button
                        key={cOpt}
                        type="button"
                        onClick={() => setPreferredColor(cOpt)}
                        aria-label={COLOR_LABELS[cOpt][lang]}
                        className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
                        style={{
                          backgroundColor: sw.main,
                          border: selected
                            ? `2.5px solid ${theme.textPrimary}`
                            : '2px solid rgba(255,255,255,0.7)',
                        }}
                      >
                        {selected && (
                          <Check
                            className="w-3.5 h-3.5 text-white"
                            strokeWidth={3}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <select
                  value={preferredStyle}
                  onChange={(e) =>
                    setPreferredStyle(e.target.value as TokenStyleId)
                  }
                  className="px-3 py-2 rounded-xl text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: theme.appBg,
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

              <button
                type="button"
                disabled={busyAction === 'cpu'}
                onClick={() => void handleStartCpuClick()}
                className="px-5 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer shrink-0 disabled:opacity-60"
                style={{
                  backgroundColor: theme.accentBg,
                  color: theme.accentText,
                }}
              >
                <Play className="w-4 h-4 fill-current" />
                {t.onlineCpuStartBtn}
              </button>
            </div>
          </div>

          {/* Player Coin Purchase & Balance Withdraw Requests */}
          <div className="max-w-2xl">
            <div
              ref={coinReqCardRef}
              className="rounded-2xl p-5 sm:p-6 space-y-4"
              style={{
                backgroundColor: theme.surfaceBg,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              {/* Buy Coins vs Withdraw Balance Switcher */}
              <div
                className="grid grid-cols-2 gap-1.5 p-1 rounded-xl"
                style={{ backgroundColor: theme.appBg }}
              >
                <button
                  type="button"
                  onClick={() => setWalletTab('buy')}
                  className="py-2 px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                  style={{
                    backgroundColor:
                      walletTab === 'buy' ? theme.surfaceBg : 'transparent',
                    color:
                      walletTab === 'buy' ? theme.textPrimary : theme.textMuted,
                    boxShadow:
                      walletTab === 'buy'
                        ? '0 2px 6px rgba(0,0,0,0.08)'
                        : undefined,
                  }}
                >
                  <Coins className="w-4 h-4 text-amber-500" />
                  <span>{t.playerWalletBuyTab}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWalletTab('withdraw')}
                  className="py-2 px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                  style={{
                    backgroundColor:
                      walletTab === 'withdraw' ? theme.surfaceBg : 'transparent',
                    color:
                      walletTab === 'withdraw'
                        ? theme.textPrimary
                        : theme.textMuted,
                    boxShadow:
                      walletTab === 'withdraw'
                        ? '0 2px 6px rgba(0,0,0,0.08)'
                        : undefined,
                  }}
                >
                  <ArrowDownToLine className="w-4 h-4 text-emerald-500" />
                  <span>{t.playerWalletWithdrawTab}</span>
                </button>
              </div>

              {walletTab === 'buy' ? (
                <>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Coins className="w-5 h-5 text-amber-500" />
                      <h2
                        className="text-base font-bold"
                        style={{ color: theme.textPrimary }}
                      >
                        {t.coinReqTitle}
                      </h2>
                    </div>
                    <p className="text-xs" style={{ color: theme.textMuted }}>
                      {t.coinReqSubtitle}
                    </p>
                  </div>

                  {(shopConfig.bkashNumber ||
                    shopConfig.nagadNumber ||
                    shopConfig.rocketNumber ||
                    shopConfig.paymentInstructions) && (
                    <div
                      className="rounded-xl p-3.5 space-y-2 text-xs"
                      style={{
                        backgroundColor: theme.appBg,
                        color: theme.textPrimary,
                        border: `1px solid ${theme.surfaceBorder}`,
                      }}
                    >
                      {(shopConfig.bkashNumber ||
                        shopConfig.nagadNumber ||
                        shopConfig.rocketNumber) && (
                        <div className="flex flex-wrap gap-2">
                          {shopConfig.bkashNumber && (
                            <span className="px-2 py-1 rounded-md font-mono font-bold bg-pink-500/15 text-pink-500">
                              bKash: {shopConfig.bkashNumber}
                            </span>
                          )}
                          {shopConfig.nagadNumber && (
                            <span className="px-2 py-1 rounded-md font-mono font-bold bg-orange-500/15 text-orange-500">
                              Nagad: {shopConfig.nagadNumber}
                            </span>
                          )}
                          {shopConfig.rocketNumber && (
                            <span className="px-2 py-1 rounded-md font-mono font-bold bg-purple-500/15 text-purple-500">
                              Rocket: {shopConfig.rocketNumber}
                            </span>
                          )}
                        </div>
                      )}
                      {shopConfig.paymentInstructions && (
                        <div className="font-medium" style={{ color: theme.textMuted }}>
                          {shopConfig.paymentInstructions}
                        </div>
                      )}
                    </div>
                  )}

                  <form onSubmit={handleSubmitCoinRequest} className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          className="block text-xs font-semibold"
                          style={{ color: theme.textPrimary }}
                        >
                          {t.coinAmountLabel}
                        </label>
                        {coinRate > 0 && Number(reqAmountInput) > 0 && (
                          <span className="text-xs font-bold text-amber-600">
                            {t.estimatedCostLabel}:{' '}
                            {formatNum(
                              Number((Number(reqAmountInput) * coinRate).toFixed(2)),
                              lang
                            )}{' '}
                            ৳
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {shopConfig.packAmounts.map((amt) => {
                          const selected = Number(reqAmountInput) === amt;
                          return (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setReqAmountInput(String(amt))}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                              style={{
                                backgroundColor: selected
                                  ? theme.accentBg
                                  : theme.appBg,
                                color: selected
                                  ? theme.accentText
                                  : theme.textPrimary,
                                border: `1px solid ${theme.surfaceBorder}`,
                              }}
                            >
                              {formatNum(amt, lang)}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="number"
                        min={1}
                        value={reqAmountInput}
                        onChange={(e) => setReqAmountInput(e.target.value)}
                        placeholder={t.customStakePlaceholder}
                        className="w-full px-3.5 py-2.5 rounded-xl text-sm font-bold focus:outline-none"
                        style={{
                          backgroundColor: theme.appBg,
                          color: theme.textPrimary,
                          border: `1px solid ${theme.surfaceBorder}`,
                        }}
                      />
                    </div>

                    {/* Payment Method */}
                    <div className="space-y-1.5">
                      <label
                        className="block text-xs font-semibold"
                        style={{ color: theme.textPrimary }}
                      >
                        {t.paymentMethodLabel}
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            { id: 'bkash', label: t.methodBkash },
                            { id: 'nagad', label: t.methodNagad },
                            { id: 'rocket', label: t.methodRocket },
                            { id: 'other', label: t.methodOther },
                          ] as const
                        ).map((m) => {
                          const selected = reqMethod === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setReqMethod(m.id)}
                              className="py-2 rounded-lg text-xs font-bold cursor-pointer"
                              style={{
                                backgroundColor: selected
                                  ? theme.accentBg
                                  : theme.appBg,
                                color: selected ? theme.accentText : theme.textPrimary,
                                border: `1px solid ${theme.surfaceBorder}`,
                              }}
                            >
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label
                          className="block text-xs font-semibold"
                          style={{ color: theme.textPrimary }}
                        >
                          {t.senderNumberLabel}
                        </label>
                        <input
                          type="text"
                          maxLength={30}
                          value={reqSenderNumber}
                          onChange={(e) => setReqSenderNumber(e.target.value)}
                          placeholder={t.senderNumberPlaceholder}
                          className="w-full px-3 py-2 rounded-xl text-xs font-mono focus:outline-none"
                          style={{
                            backgroundColor: theme.appBg,
                            color: theme.textPrimary,
                            border: `1px solid ${theme.surfaceBorder}`,
                          }}
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          className="block text-xs font-semibold"
                          style={{ color: theme.textPrimary }}
                        >
                          {t.txIdLabel}
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={reqTxId}
                          onChange={(e) => setReqTxId(e.target.value)}
                          placeholder={t.txIdPlaceholder}
                          className="w-full px-3 py-2 rounded-xl text-xs font-mono focus:outline-none"
                          style={{
                            backgroundColor: theme.appBg,
                            color: theme.textPrimary,
                            border: `1px solid ${theme.surfaceBorder}`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          className="block text-xs font-semibold"
                          style={{ color: theme.textPrimary }}
                        >
                          {t.screenshotUrlLabel}
                        </label>
                        <label
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          style={{
                            backgroundColor: theme.appBg,
                            color: theme.textPrimary,
                            border: `1px solid ${theme.surfaceBorder}`,
                          }}
                        >
                          <Upload className="w-3 h-3" />
                          <span>
                            {uploadingReceipt
                              ? t.uploadingScreenshot
                              : t.uploadScreenshotBtn}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingReceipt || isBlocked}
                            onChange={(e) => void handleUploadReceipt(e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                      {uploadFallbackHint && (
                        <div className="text-[11px] text-amber-600 font-medium">
                          {t.screenshotStorageFallback}
                        </div>
                      )}
                      <input
                        type="url"
                        maxLength={500}
                        value={reqScreenshotUrl}
                        onChange={(e) => setReqScreenshotUrl(e.target.value)}
                        placeholder={t.screenshotUrlPlaceholder}
                        className="w-full px-3 py-2 rounded-xl text-xs focus:outline-none"
                        style={{
                          backgroundColor: theme.appBg,
                          color: theme.textPrimary,
                          border: `1px solid ${theme.surfaceBorder}`,
                        }}
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        className="block text-xs font-semibold"
                        style={{ color: theme.textPrimary }}
                      >
                        {t.coinNoteLabel}
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={reqNoteInput}
                        onChange={(e) => setReqNoteInput(e.target.value)}
                        placeholder={t.coinNotePlaceholder}
                        className="w-full px-3.5 py-2 rounded-xl text-xs focus:outline-none"
                        style={{
                          backgroundColor: theme.appBg,
                          color: theme.textPrimary,
                          border: `1px solid ${theme.surfaceBorder}`,
                        }}
                      />
                    </div>

                    {reqError && (
                      <div className="rounded-xl p-2.5 text-xs font-medium bg-red-500/10 text-red-500 border border-red-500/30">
                        {reqError}
                      </div>
                    )}
                    {reqSent && (
                      <div className="rounded-xl p-2.5 text-xs font-semibold bg-emerald-500/15 text-emerald-600 border border-emerald-500/30">
                        {t.coinReqSent}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={reqBusy || isBlocked}
                      className="w-full px-5 py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      style={{
                        backgroundColor: theme.accentBg,
                        color: theme.accentText,
                      }}
                    >
                      <Send className="w-4 h-4" />
                      {reqBusy ? t.sendingReq : t.sendCoinReqBtn}
                    </button>
                  </form>

                  {myCoinRequests.length > 0 && (
                    <div className="space-y-2 pt-2">
                      <h3
                        className="text-xs font-bold uppercase tracking-wider"
                        style={{ color: theme.textMuted }}
                      >
                        {t.myCoinRequests}
                      </h3>
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {myCoinRequests.map((req) => {
                          const statusLabel =
                            req.status === 'approved'
                              ? t.statusApproved
                              : req.status === 'rejected'
                                ? t.statusRejected
                                : t.statusPending;
                          return (
                            <div
                              key={req.id}
                              className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                              style={{
                                backgroundColor: theme.appBg,
                                border: `1px solid ${theme.surfaceBorder}`,
                              }}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-sm text-amber-600">
                                    +{formatNum(req.amount, lang)} {t.coinsLabel}
                                  </span>
                                  {req.paymentMethod && (
                                    <span
                                      className="text-[11px] font-bold uppercase"
                                      style={{ color: theme.textMuted }}
                                    >
                                      {req.paymentMethod}
                                    </span>
                                  )}
                                  {req.txId && (
                                    <span
                                      className="text-[11px] font-mono truncate"
                                      style={{ color: theme.textMuted }}
                                    >
                                      {req.txId}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span
                                className={`text-xs font-bold px-2.5 py-1 rounded-lg shrink-0 ${
                                  req.status === 'approved'
                                    ? 'bg-emerald-500/15 text-emerald-600'
                                    : req.status === 'rejected'
                                      ? 'bg-red-500/15 text-red-500'
                                      : 'bg-sky-500/15 text-sky-600'
                                }`}
                              >
                                {statusLabel}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <ArrowDownToLine className="w-5 h-5 text-emerald-500" />
                      <h2
                        className="text-base font-bold"
                        style={{ color: theme.textPrimary }}
                      >
                        {t.withdrawTabTitle}
                      </h2>
                    </div>
                    <p className="text-xs" style={{ color: theme.textMuted }}>
                      {t.withdrawSubtitle}
                    </p>
                  </div>

                  <form onSubmit={handleSubmitWithdrawRequest} className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          className="block text-xs font-semibold"
                          style={{ color: theme.textPrimary }}
                        >
                          {t.withdrawCoinsLabel}
                        </label>
                        {coinRate > 0 && Number(wdAmountInput) > 0 && (
                          <span className="text-xs font-bold text-emerald-600">
                            {t.withdrawEstimateLabel}:{' '}
                            {formatNum(
                              Number((Number(wdAmountInput) * coinRate).toFixed(2)),
                              lang
                            )}{' '}
                            ৳
                          </span>
                        )}
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, userCoins)}
                        value={wdAmountInput}
                        onChange={(e) => setWdAmountInput(e.target.value)}
                        placeholder={t.customStakePlaceholder}
                        className="w-full px-3.5 py-2.5 rounded-xl text-sm font-bold focus:outline-none"
                        style={{
                          backgroundColor: theme.appBg,
                          color: theme.textPrimary,
                          border: `1px solid ${theme.surfaceBorder}`,
                        }}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        className="block text-xs font-semibold"
                        style={{ color: theme.textPrimary }}
                      >
                        {t.paymentMethodLabel}
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'bkash', label: t.methodBkash },
                            { id: 'nagad', label: t.methodNagad },
                            { id: 'rocket', label: t.methodRocket },
                          ] as const
                        ).map((m) => {
                          const selected = wdMethod === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setWdMethod(m.id)}
                              className="py-2 rounded-lg text-xs font-bold cursor-pointer"
                              style={{
                                backgroundColor: selected
                                  ? theme.accentBg
                                  : theme.appBg,
                                color: selected ? theme.accentText : theme.textPrimary,
                                border: `1px solid ${theme.surfaceBorder}`,
                              }}
                            >
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        className="block text-xs font-semibold"
                        style={{ color: theme.textPrimary }}
                      >
                        {t.withdrawAccountLabel}
                      </label>
                      <input
                        type="text"
                        maxLength={30}
                        value={wdAccount}
                        onChange={(e) => setWdAccount(e.target.value)}
                        placeholder={t.withdrawAccountPlaceholder}
                        className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono focus:outline-none"
                        style={{
                          backgroundColor: theme.appBg,
                          color: theme.textPrimary,
                          border: `1px solid ${theme.surfaceBorder}`,
                        }}
                      />
                    </div>

                    {wdError && (
                      <div className="rounded-xl p-2.5 text-xs font-medium bg-red-500/10 text-red-500 border border-red-500/30">
                        {wdError}
                      </div>
                    )}
                    {wdSent && (
                      <div className="rounded-xl p-2.5 text-xs font-semibold bg-emerald-500/15 text-emerald-600 border border-emerald-500/30">
                        {t.withdrawReqSent}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={wdBusy || isBlocked}
                      className="w-full px-5 py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 bg-emerald-600 text-white"
                    >
                      <Send className="w-4 h-4" />
                      {wdBusy ? t.sendingReq : t.sendWithdrawBtn}
                    </button>
                  </form>

                  {myWithdrawRequests.length > 0 && (
                    <div className="space-y-2 pt-2">
                      <h3
                        className="text-xs font-bold uppercase tracking-wider"
                        style={{ color: theme.textMuted }}
                      >
                        {t.myWithdrawRequests}
                      </h3>
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {myWithdrawRequests.map((wd) => {
                          const statusLabel =
                            wd.status === 'approved'
                              ? t.statusApproved
                              : wd.status === 'rejected'
                                ? t.statusRejected
                                : t.statusPending;
                          return (
                            <div
                              key={wd.id}
                              className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                              style={{
                                backgroundColor: theme.appBg,
                                border: `1px solid ${theme.surfaceBorder}`,
                              }}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-sm text-emerald-600">
                                    -{formatNum(wd.amount, lang)} {t.coinsLabel}
                                  </span>
                                  <span
                                    className="text-[11px] font-bold uppercase"
                                    style={{ color: theme.textMuted }}
                                  >
                                    {wd.paymentMethod}
                                  </span>
                                  <span
                                    className="text-[11px] font-mono truncate"
                                    style={{ color: theme.textMuted }}
                                  >
                                    {wd.accountNumber}
                                  </span>
                                </div>
                              </div>
                              <span
                                className={`text-xs font-bold px-2.5 py-1 rounded-lg shrink-0 ${
                                  wd.status === 'approved'
                                    ? 'bg-emerald-500/15 text-emerald-600'
                                    : wd.status === 'rejected'
                                      ? 'bg-red-500/15 text-red-500'
                                      : 'bg-sky-500/15 text-sky-600'
                                }`}
                              >
                                {statusLabel}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </>
    </div>
  );
};
