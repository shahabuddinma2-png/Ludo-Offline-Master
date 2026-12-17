import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  BookOpen,
  Check,
  Coins,
  Copy,
  Crown,
  Download,
  Globe,
  Link2,
  Palette,
  Play,
  Radio,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Dice3D } from './components/Dice3D';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LudoBoard } from './components/LudoBoard';
import { OfflineHostPairModal } from './components/OfflineHostPairModal';
import { OfflineRemotePanel } from './components/OfflineRemotePanel';
import { OnlineHub } from './components/OnlineHub';
import { RulesModal } from './components/RulesModal';
import { SetupLobby } from './components/SetupLobby';
import { VictoryModal } from './components/VictoryModal';
import {
  BOARD_THEMES,
  COLOR_LABELS,
  DICE_STYLES,
  PLAYER_ORDER,
  SAFE_TRACK_INDICES,
  TOKEN_COLOR_ORDER,
  TOKEN_STYLES,
  getOuterTrackIndex,
  getSeatVisualColor,
  getTokenBoardPoint,
} from './constants/board';
import {
  AppScreen,
  BoardThemeId,
  CaptureBurst,
  CoinRequestDoc,
  DiceStyleId,
  GameMode,
  GameRulesConfig,
  Language,
  MatchState,
  OfflineRemoteCommand,
  OfflineRemoteControlState,
  OfflineRemoteHostPacket,
  OnlineRoomDoc,
  PlayerColor,
  PlayerConfig,
  SavedLifetimeStats,
  ShopConfigDoc,
  TokenColorId,
  TokenStyleId,
  UserWalletStats,
  WithdrawRequestDoc,
} from './types/ludo';
import {
  auth,
  registerWithMobilePassword,
  signInWithAccountPassword,
  signOutUser,
} from './firebase';
import { chooseBestAiToken } from './utils/ai';
import {
  createNewMatch,
  findCapturableOpponents,
  getControllingTokenColor,
  getDestinationStep,
  getLegalTokenIds,
  getNextActiveTurnIndex,
  getPlayerTeam,
  hasPlayerFinishedAll,
  hasTeamFinishedAll,
  resolveDeclaredWinnerMatch,
} from './utils/engine';
import { COPY, formatNum, getDefaultName } from './utils/i18n';
import {
  HostRtcSession,
  OFFLINE_REMOTE_CHANNEL_NAME,
  applyOfflineRemoteCommand,
  createEmptyOfflineRemoteControl,
  createHostRtcSession,
  getBlockedOfflineColors,
} from './utils/offlineRemote';
import {
  DEFAULT_SHOP_CONFIG,
  checkIsUserAdmin,
  clearMyLiveSession,
  fetchShopConfig,
  getModeSeatOrder,
  joinOnlineRoom,
  leaveOnlineRoom,
  lockCpuMatchStake,
  markUserConsumedDiceSeq,
  matchStateToOnlinePayload,
  onlineRoomToMatchState,
  refundStuckRoomStake,
  rollControlledDiceValue,
  setUserOnlinePresence,
  settleCpuMatchResult,
  settleFinishedRoomWallet,
  startOnlineRoomMatch,
  subscribeToMyCoinRequests,
  subscribeToMyRooms,
  subscribeToMyWithdrawRequests,
  subscribeToRoom,
  subscribeToUserProfile,
  syncUserProfile,
  updateMySeatStyle,
  updateOnlineMatchState,
  upsertMyLiveSession,
} from './utils/online';
import { soundEngine } from './utils/sound';

const PREFS_KEY = 'ludo_mahal_prefs_v1';
const MATCH_KEY = 'ludo_mahal_match_v1';
const STATS_KEY = 'ludo_mahal_stats_v1';

interface SavedPrefs {
  themeId: BoardThemeId;
  tokenStyle: TokenStyleId;
  diceStyle: DiceStyleId;
  soundEnabled: boolean;
  lang: Language;
  gameMode: GameMode;
  players: PlayerConfig[];
  rules: GameRulesConfig;
}

const DEFAULT_PLAYERS: PlayerConfig[] = [
  { color: 'red', name: 'খেলোয়াড় ১', control: 'human', active: true },
  { color: 'green', name: 'কম্পিউটার (সবুজ)', control: 'ai', active: true },
  { color: 'yellow', name: 'কম্পিউটার (হলুদ)', control: 'ai', active: true },
  { color: 'blue', name: 'কম্পিউটার (নীল)', control: 'ai', active: true },
];

const DEFAULT_RULES: GameRulesConfig = {
  threeSixesForfeit: true,
  autoMoveSingle: true,
  fastAnimations: false,
};

const DEFAULT_LIFETIME_STATS: SavedLifetimeStats = {
  matchesPlayed: 0,
  humanWins: 0,
  aiWins: 0,
  totalCaptures: 0,
};

function getActiveColorsForMode(mode: GameMode): PlayerColor[] {
  if (mode === 'solo-2') return ['red', 'yellow'];
  if (mode === 'solo-3') return ['red', 'green', 'yellow'];
  return ['red', 'green', 'yellow', 'blue'];
}

export default function App() {
  // Load initial preferences
  const [prefs, setPrefs] = useState<SavedPrefs>(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SavedPrefs> & { playerCount?: 2 | 3 | 4 };
        const fallbackMode: GameMode =
          parsed.gameMode ??
          (parsed.playerCount === 2
            ? 'solo-2'
            : parsed.playerCount === 3
              ? 'solo-3'
              : 'solo-4');
        return {
          themeId: parsed.themeId && BOARD_THEMES[parsed.themeId] ? parsed.themeId : 'royal-wood',
          tokenStyle: parsed.tokenStyle ?? 'classic-pawn',
          diceStyle: parsed.diceStyle ?? 'classic-ivory',
          soundEnabled: parsed.soundEnabled ?? true,
          lang: parsed.lang ?? 'bn',
          gameMode: fallbackMode,
          players: parsed.players?.length === 4 ? parsed.players : DEFAULT_PLAYERS,
          rules: { ...DEFAULT_RULES, ...(parsed.rules ?? {}) },
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      themeId: 'royal-wood',
      tokenStyle: 'classic-pawn',
      diceStyle: 'classic-ivory',
      soundEnabled: true,
      lang: 'bn',
      gameMode: 'solo-4',
      players: DEFAULT_PLAYERS,
      rules: DEFAULT_RULES,
    };
  });

  const [lifetimeStats, setLifetimeStats] = useState<SavedLifetimeStats>(() => {
    try {
      const raw = localStorage.getItem(STATS_KEY);
      if (raw) return { ...DEFAULT_LIFETIME_STATS, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return DEFAULT_LIFETIME_STATS;
  });

  const [savedMatch, setSavedMatch] = useState<MatchState | null>(() => {
    try {
      const raw = localStorage.getItem(MATCH_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MatchState;
        if (parsed && parsed.phase !== 'GAME_OVER' && parsed.activeOrder?.length >= 2) {
          return {
            ...parsed,
            gameMode: parsed.gameMode ?? 'solo-4',
            teamMode: parsed.teamMode ?? false,
            winningTeam: parsed.winningTeam ?? null,
            lastDiceByPlayer: parsed.lastDiceByPlayer ?? {
              red: null,
              green: null,
              yellow: null,
              blue: null,
            },
          };
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [initialRoomCode] = useState<string>(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('room') ?? '';
      const clean = code.trim().toUpperCase();
      return /^[A-Z0-9]{6}$/.test(clean) ? clean : '';
    } catch {
      return '';
    }
  });

  const [lobbyTab, setLobbyTab] = useState<'offline' | 'online'>(() =>
    initialRoomCode ? 'online' : 'offline'
  );
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [pendingInviteCode, setPendingInviteCode] = useState<string>(
    initialRoomCode
  );
  const [inviteJoinError, setInviteJoinError] = useState('');
  const [waitingCopied, setWaitingCopied] = useState<'code' | 'link' | null>(
    null
  );
  const [waitingActionBusy, setWaitingActionBusy] = useState(false);
  const [waitingRoomError, setWaitingRoomError] = useState('');
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<OnlineRoomDoc | null>(null);
  const [myRooms, setMyRooms] = useState<OnlineRoomDoc[]>([]);
  const [wallet, setWallet] = useState<UserWalletStats | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [shopConfig, setShopConfig] = useState<ShopConfigDoc>(DEFAULT_SHOP_CONFIG);
  const [myCoinRequests, setMyCoinRequests] = useState<CoinRequestDoc[]>([]);
  const [myWithdrawRequests, setMyWithdrawRequests] = useState<WithdrawRequestDoc[]>([]);
  const [isOnlineCpuMatch, setIsOnlineCpuMatch] = useState(false);
  const [onlineCpuConfig, setOnlineCpuConfig] = useState<{
    cpuCount: 1 | 2 | 3;
    color: TokenColorId;
    style: TokenStyleId;
    stake: number;
  } | null>(null);

  const [remoteControllerMode, setRemoteControllerMode] = useState<boolean>(() => {
    if (import.meta.env.VITE_APP_MODE === 'remote') {
      return true;
    }
    try {
      return new URLSearchParams(window.location.search).get('mode') === 'remote';
    } catch {
      return false;
    }
  });
  const isPackagedApk =
    import.meta.env.VITE_APP_MODE === 'game' ||
    import.meta.env.VITE_APP_MODE === 'remote';
  const gameApkDownloadUrl = useMemo(() => {
    const configured = import.meta.env.VITE_GAME_APK_URL;
    if (typeof configured === 'string' && configured.trim()) {
      return configured.trim();
    }
    if (
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.github.io')
    ) {
      const owner = window.location.hostname.replace(/\.github\.io$/, '');
      const repo =
        window.location.pathname.split('/').filter(Boolean)[0] ||
        'Ludo-Offline-Master';
      return `https://github.com/${owner}/${repo}/releases/download/latest-apks/LudoMahal-Game.apk`;
    }
    return 'https://github.com/shahabuddinma2-png/Ludo-Offline-Master/releases/download/latest-apks/LudoMahal-Game.apk';
  }, []);
  const [offlinePairModalOpen, setOfflinePairModalOpen] = useState(false);
  const [offlineHostOfferCode, setOfflineHostOfferCode] = useState('');
  const [offlineRtcStatus, setOfflineRtcStatus] = useState<
    'idle' | 'waiting' | 'connected' | 'closed'
  >('idle');
  const [offlinePairError, setOfflinePairError] = useState('');
  const [offlineRemoteControl, setOfflineRemoteControl] =
    useState<OfflineRemoteControlState>(() => createEmptyOfflineRemoteControl());

  const [screen, setScreen] = useState<AppScreen>('LOBBY');
  const [match, setMatch] = useState<MatchState | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [themeDrawerOpen, setThemeDrawerOpen] = useState(false);
  const [victoryOpen, setVictoryOpen] = useState(false);
  const [hoppingTokenKey, setHoppingTokenKey] = useState<string | null>(null);
  const [captureBursts, setCaptureBursts] = useState<CaptureBurst[]>([]);
  const [onlineBusy, setOnlineBusy] = useState(false);

  const timeoutsRef = useRef<number[]>([]);
  const matchRef = useRef<MatchState | null>(null);
  matchRef.current = match;
  const activeRoomRef = useRef<OnlineRoomDoc | null>(null);
  activeRoomRef.current = activeRoom;
  const authUserRef = useRef<User | null>(null);
  authUserRef.current = authUser;
  const walletRef = useRef<UserWalletStats | null>(null);
  walletRef.current = wallet;
  const consumedUserSeqRef = useRef<number>(0);
  const prevRoomRef = useRef<OnlineRoomDoc | null>(null);
  const onlineWriteLockRef = useRef(false);
  const lastOnlineActionKeyRef = useRef('');
  const onlineMatchRecordedRef = useRef(false);
  const isOnlineCpuMatchRef = useRef(false);
  isOnlineCpuMatchRef.current = isOnlineCpuMatch;
  const onlineCpuConfigRef = useRef(onlineCpuConfig);
  onlineCpuConfigRef.current = onlineCpuConfig;
  const offlineRemoteControlRef = useRef<OfflineRemoteControlState>(offlineRemoteControl);
  offlineRemoteControlRef.current = offlineRemoteControl;
  const offlineBcRef = useRef<BroadcastChannel | null>(null);
  const offlineRtcHostRef = useRef<HostRtcSession | null>(null);
  const processedOfflineCmdIdsRef = useRef<Set<string>>(new Set());

  const clearAllTimers = useCallback(() => {
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timeoutsRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => clearAllTimers();
  }, [clearAllTimers]);

  const sendOfflineHostPacket = useCallback((packet: OfflineRemoteHostPacket) => {
    if (offlineBcRef.current) {
      try {
        offlineBcRef.current.postMessage(packet);
      } catch {
        // ignore
      }
    }
    offlineRtcHostRef.current?.sendPacket(packet);
  }, []);

  const broadcastOfflineSnapshot = useCallback(
    (currMatch: MatchState | null, currControl: OfflineRemoteControlState) => {
      sendOfflineHostPacket({
        type: 'STATE_SNAPSHOT',
        id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        match: currMatch,
        control: currControl,
        sentAt: Date.now(),
      });
    },
    [sendOfflineHostPacket]
  );

  const handleIncomingOfflineCommand = useCallback(
    (cmd: OfflineRemoteCommand) => {
      if (!cmd || typeof cmd.type !== 'string') return;
      if (cmd.id && cmd.type !== 'REQUEST_SYNC') {
        if (processedOfflineCmdIdsRef.current.has(cmd.id)) return;
        processedOfflineCmdIdsRef.current.add(cmd.id);
        if (processedOfflineCmdIdsRef.current.size > 300) {
          const oldest = processedOfflineCmdIdsRef.current.values().next().value;
          if (oldest) processedOfflineCmdIdsRef.current.delete(oldest);
        }
      }

      if (cmd.type === 'REQUEST_SYNC') {
        const offlineSnapshot = !isOnlineCpuMatchRef.current ? matchRef.current : null;
        broadcastOfflineSnapshot(offlineSnapshot, offlineRemoteControlRef.current);
        return;
      }

      const nextControl = applyOfflineRemoteCommand(
        offlineRemoteControlRef.current,
        cmd
      );
      offlineRemoteControlRef.current = nextControl;
      setOfflineRemoteControl(nextControl);

      const currMatch = !isOnlineCpuMatchRef.current ? matchRef.current : null;

      if (cmd.type === 'BLOCK_PLAYER' && cmd.blocked && currMatch && currMatch.phase !== 'GAME_OVER') {
        const currTurnColor = currMatch.activeOrder[currMatch.currentTurnIndex];
        const nextBlocked = getBlockedOfflineColors(nextControl);
        if (currTurnColor === cmd.color) {
          clearAllTimers();
          setHoppingTokenKey(null);
          const nextIdx = getNextActiveTurnIndex(
            currMatch.activeOrder,
            currMatch.winners,
            currMatch.currentTurnIndex,
            currMatch.teamMode,
            nextBlocked
          );
          const nextMatch: MatchState = {
            ...currMatch,
            currentTurnIndex: nextIdx,
            phase: 'WAIT_ROLL',
            diceValue: null,
            consecutiveSixes: 0,
            turnCount: currMatch.turnCount + 1,
            lastEventText: `${COLOR_LABELS[cmd.color][prefs.lang]} · ${COPY[prefs.lang].playerBlockedTurnMsg}`,
          };
          matchRef.current = nextMatch;
          setMatch(nextMatch);
          broadcastOfflineSnapshot(nextMatch, nextControl);
        }
      } else if (cmd.type === 'DECLARE_WINNER' && currMatch && currMatch.phase !== 'GAME_OVER') {
        clearAllTimers();
        setHoppingTokenKey(null);
        soundEngine.playVictory();
        const winnerMatch = resolveDeclaredWinnerMatch(
          currMatch,
          cmd.color,
          COPY[prefs.lang].remoteWinnerDeclaredMsg
        );
        const champ = currMatch.players.find((p) => p.color === cmd.color);
        setLifetimeStats((ls) => ({
          ...ls,
          matchesPlayed: ls.matchesPlayed + 1,
          humanWins: champ?.control === 'human' ? ls.humanWins + 1 : ls.humanWins,
          aiWins: champ?.control === 'ai' ? ls.aiWins + 1 : ls.aiWins,
        }));
        matchRef.current = winnerMatch;
        setMatch(winnerMatch);
        setVictoryOpen(true);
        broadcastOfflineSnapshot(winnerMatch, nextControl);
      }

      sendOfflineHostPacket({
        type: 'COMMAND_ACK',
        id: `ack_${Date.now()}`,
        commandId: cmd.id,
        ok: true,
        note: nextControl.lastCommandText,
      });
    },
    [broadcastOfflineSnapshot, clearAllTimers, prefs.lang, sendOfflineHostPacket]
  );

  const handleIncomingOfflineCommandRef = useRef(handleIncomingOfflineCommand);
  handleIncomingOfflineCommandRef.current = handleIncomingOfflineCommand;

  // Background BroadcastChannel listener for Main App (auto-links same-browser remote tab)
  useEffect(() => {
    if (remoteControllerMode || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(OFFLINE_REMOTE_CHANNEL_NAME);
    offlineBcRef.current = ch;
    ch.onmessage = (ev: MessageEvent<OfflineRemoteCommand>) => {
      handleIncomingOfflineCommandRef.current(ev.data);
    };
    return () => {
      ch.close();
      if (offlineBcRef.current === ch) {
        offlineBcRef.current = null;
      }
    };
  }, [remoteControllerMode]);

  useEffect(() => {
    return () => {
      offlineRtcHostRef.current?.close();
      offlineRtcHostRef.current = null;
    };
  }, []);

  // Push live offline match & rule snapshots to any connected Remote Controller
  useEffect(() => {
    if (remoteControllerMode) return;
    const offlineSnapshot = !isOnlineCpuMatch && !activeRoomCode ? match : null;
    broadcastOfflineSnapshot(offlineSnapshot, offlineRemoteControl);
  }, [
    remoteControllerMode,
    isOnlineCpuMatch,
    activeRoomCode,
    match,
    offlineRemoteControl,
    broadcastOfflineSnapshot,
  ]);

  const handleGenerateOfflineHostOffer = async () => {
    setOfflinePairError('');
    try {
      offlineRtcHostRef.current?.close();
      const session = await createHostRtcSession({
        onCommand: (cmd) => handleIncomingOfflineCommandRef.current(cmd),
        onStatusChange: (status) => {
          setOfflineRtcStatus(status);
          if (status === 'connected') {
            const offlineSnapshot = !isOnlineCpuMatchRef.current ? matchRef.current : null;
            broadcastOfflineSnapshot(offlineSnapshot, offlineRemoteControlRef.current);
          }
        },
      });
      offlineRtcHostRef.current = session;
      setOfflineHostOfferCode(session.offerCode);
      setOfflineRtcStatus('waiting');
    } catch (err) {
      setOfflinePairError(
        `${COPY[prefs.lang].pairingErrorPrefix} ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleAcceptOfflineAnswer = async (answerCode: string) => {
    if (!offlineRtcHostRef.current) return;
    setOfflinePairError('');
    try {
      await offlineRtcHostRef.current.acceptAnswer(answerCode);
    } catch (err) {
      setOfflinePairError(
        `${COPY[prefs.lang].pairingErrorPrefix} ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleOpenRemoteControllerTab = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      url.searchParams.set('mode', 'remote');
      window.open(url.toString(), '_blank', 'noopener,noreferrer');
    } catch {
      setOfflinePairModalOpen(false);
      setRemoteControllerMode(true);
    }
  };

  // Sync sound engine & localStorage prefs
  useEffect(() => {
    soundEngine.enabled = prefs.soundEnabled;
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs]);

  useEffect(() => {
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(lifetimeStats));
    } catch {
      // ignore
    }
  }, [lifetimeStats]);

  // Persist active offline match snapshot (skip online vs CPU matches)
  useEffect(() => {
    if (!match || isOnlineCpuMatch) return;
    if (match.phase === 'GAME_OVER') {
      try {
        localStorage.removeItem(MATCH_KEY);
      } catch {
        // ignore
      }
      setSavedMatch(null);
      return;
    }
    // Only persist settled turns
    if (match.phase === 'WAIT_ROLL' || match.phase === 'WAIT_MOVE') {
      try {
        localStorage.setItem(MATCH_KEY, JSON.stringify(match));
        setSavedMatch(match);
      } catch {
        // ignore
      }
    }
  }, [match, isOnlineCpuMatch]);

  // Firebase Auth readiness gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthDisplayName(
        user?.displayName || (user?.email ? user.email.split('@')[0] : '')
      );
      setAuthReady(true);
      if (user) {
        syncUserProfile(user).catch(() => {});
        checkIsUserAdmin(user)
          .then(setIsAdmin)
          .catch(() => setIsAdmin(false));
        fetchShopConfig()
          .then(setShopConfig)
          .catch(() => {});
      } else {
        setActiveRoomCode(null);
        setActiveRoom(null);
        setMyRooms([]);
        setWallet(null);
        setIsAdmin(false);
        setMyCoinRequests([]);
        setMyWithdrawRequests([]);
        setShopConfig(DEFAULT_SHOP_CONFIG);
        setIsOnlineCpuMatch(false);
      }
    });
    return unsubscribe;
  }, []);

  // Live subscription to signed-in user's wallet & stats
  useEffect(() => {
    if (!authReady || !authUser?.uid) return;
    return subscribeToUserProfile(authUser.uid, (w) => {
      setWallet(w);
      if (typeof w.consumedDiceSeq === 'number') {
        consumedUserSeqRef.current = Math.max(
          consumedUserSeqRef.current,
          w.consumedDiceSeq
        );
      }
    });
  }, [authReady, authUser?.uid]);

  // Live subscription to signed-in user's coin purchase & withdraw requests
  useEffect(() => {
    if (!authReady || !authUser?.uid) return;
    return subscribeToMyCoinRequests(authUser.uid, setMyCoinRequests);
  }, [authReady, authUser?.uid]);

  useEffect(() => {
    if (!authReady || !authUser?.uid) return;
    return subscribeToMyWithdrawRequests(authUser.uid, setMyWithdrawRequests);
  }, [authReady, authUser?.uid]);

  // Lightweight online presence heartbeat for Admin real-time online count
  useEffect(() => {
    if (!authReady || !authUser?.uid) return;
    const uid = authUser.uid;
    const ping = () => {
      if (document.visibilityState === 'visible') {
        void setUserOnlinePresence(uid, true);
      }
    };
    const interval = window.setInterval(ping, 90_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void setUserOnlinePresence(uid, true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [authReady, authUser?.uid]);

  // Real-time sync of Online vs Computer match for Admin Live Screen
  useEffect(() => {
    if (!authUser || !isOnlineCpuMatch || !match) return;
    if (
      match.phase !== 'WAIT_ROLL' &&
      match.phase !== 'WAIT_MOVE' &&
      match.phase !== 'GAME_OVER'
    ) {
      return;
    }
    void upsertMyLiveSession(authUser, match, onlineCpuConfig?.stake ?? 0);
  }, [authUser, isOnlineCpuMatch, match, onlineCpuConfig?.stake]);

  // Live subscription to signed-in user's active/waiting rooms
  useEffect(() => {
    if (!authReady || !authUser?.uid) return;
    return subscribeToMyRooms(authUser.uid, setMyRooms);
  }, [authReady, authUser?.uid]);

  // Auto-join invited room directly onto the board once signed in
  useEffect(() => {
    if (!authReady || !authUser || !pendingInviteCode || activeRoomCode) return;
    if (!wallet) return;
    if (wallet.isBlocked) {
      setPendingInviteCode('');
      setLobbyTab('online');
      setInviteJoinError(COPY[prefs.lang].accountBlockedBanner);
      return;
    }
    let cancelled = false;
    const targetCode = pendingInviteCode;
    setPendingInviteCode('');
    setInviteJoinError('');

    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('room')) {
        url.searchParams.delete('room');
        window.history.replaceState({}, '', `${url.pathname}${url.search}`);
      }
    } catch {
      // ignore history errors
    }

    joinOnlineRoom(authUser, targetCode, prefs.tokenStyle)
      .then((res) => {
        if (cancelled) return;
        if (res.status === 'joined') {
          setActiveRoomCode(res.code);
        } else if (res.status === 'not_found') {
          setLobbyTab('online');
          setInviteJoinError(COPY[prefs.lang].roomNotFound);
        } else if (res.status === 'insufficient_coins') {
          setLobbyTab('online');
          setInviteJoinError(
            `${COPY[prefs.lang].insufficientCoins} (${formatNum(res.entryFee ?? 0, prefs.lang)} ${COPY[prefs.lang].coinsLabel})`
          );
        } else {
          setLobbyTab('online');
          setInviteJoinError(COPY[prefs.lang].roomFullOrStarted);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setLobbyTab('online');
        setInviteJoinError(
          err instanceof Error ? err.message : 'Error joining room'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, authUser, wallet, pendingInviteCode, activeRoomCode, prefs.tokenStyle, prefs.lang]);

  // Live subscription to selected online room
  useEffect(() => {
    onlineWriteLockRef.current = false;
    lastOnlineActionKeyRef.current = '';
    setOnlineBusy(false);
    if (!authReady || !authUser?.uid || !activeRoomCode) {
      setActiveRoom(null);
      prevRoomRef.current = null;
      return;
    }
    return subscribeToRoom(activeRoomCode, (room) => {
      const prev = prevRoomRef.current;
      prevRoomRef.current = room;
      setActiveRoom(room);

      if (!room) {
        const currentUser = authUserRef.current;
        if (
          prev &&
          prev.status === 'waiting' &&
          (prev.entryFee ?? 0) > 0 &&
          currentUser &&
          prev.hostUid !== currentUser.uid
        ) {
          refundStuckRoomStake(currentUser, prev.entryFee!).catch(() => {});
        }
        setActiveRoomCode(null);
        return;
      }

      if (prev && room.status === 'playing') {
        if (
          prev.match.diceValue === null &&
          room.match.diceValue !== null
        ) {
          soundEngine.playDiceLand(room.match.diceValue === 6);
        }
        const anyMoved = PLAYER_ORDER.some((c) =>
          room.match.tokens[c].some((step, i) => step > prev.match.tokens[c][i])
        );
        if (anyMoved) {
          soundEngine.playStepHop(0);
        }
        const anyCaptured = PLAYER_ORDER.some((c) =>
          room.match.tokens[c].some(
            (step, i) => step === -1 && prev.match.tokens[c][i] >= 0
          )
        );
        if (anyCaptured) {
          soundEngine.playCapture();
        }
      }

      if (prev && prev.status !== 'finished' && room.status === 'finished') {
        soundEngine.playVictory();
        setVictoryOpen(true);
        const currentUser = authUserRef.current;
        if (currentUser && !onlineMatchRecordedRef.current) {
          onlineMatchRecordedRef.current = true;
          const winnerColor = room.match.winners[0];
          const winnerTeam = room.match.winningTeam;
          const didWin = winnerTeam
            ? Object.entries(room.seats).some(
                ([seatColor, seat]) =>
                  seat.uid === currentUser.uid &&
                  getPlayerTeam(seatColor as PlayerColor) === winnerTeam
              )
            : Boolean(
                winnerColor && room.seats[winnerColor]?.uid === currentUser.uid
              );
          settleFinishedRoomWallet(currentUser, room, didWin).catch(() => {});
        }
      }
    });
  }, [authReady, authUser?.uid, activeRoomCode]);

  const theme = BOARD_THEMES[prefs.themeId];
  const t = COPY[prefs.lang];

  const handleChangeGameMode = (mode: GameMode) => {
    const activeSet = new Set(getActiveColorsForMode(mode));
    setPrefs((prev) => ({
      ...prev,
      gameMode: mode,
      players: prev.players.map((p) => ({
        ...p,
        active: activeSet.has(p.color),
      })),
    }));
  };

  const handleUpdatePlayer = (color: PlayerColor, patch: Partial<PlayerConfig>) => {
    setPrefs((prev) => ({
      ...prev,
      players: prev.players.map((p) =>
        p.color === color ? { ...p, ...patch } : p
      ),
    }));
  };

  const handleSelectSeatColor = (
    seatColor: PlayerColor,
    chosenColor: TokenColorId
  ) => {
    setPrefs((prev) => {
      const currentSeat = prev.players.find((p) => p.color === seatColor);
      if (!currentSeat) return prev;
      const oldColor = currentSeat.tokenColor ?? currentSeat.color;
      if (oldColor === chosenColor) return prev;

      const conflictSeat = prev.players.find(
        (p) =>
          p.color !== seatColor && (p.tokenColor ?? p.color) === chosenColor
      );

      return {
        ...prev,
        players: prev.players.map((p) => {
          if (p.color === seatColor) {
            return { ...p, tokenColor: chosenColor };
          }
          if (conflictSeat && p.color === conflictSeat.color) {
            return { ...p, tokenColor: oldColor };
          }
          return p;
        }),
      };
    });
  };

  const handleToggleLanguage = () => {
    const nextLang: Language = prefs.lang === 'bn' ? 'en' : 'bn';
    setPrefs((prev) => ({
      ...prev,
      lang: nextLang,
      players: prev.players.map((p, idx) => {
        const prevBn = getDefaultName(p.color, p.control, idx, 'bn');
        const prevEn = getDefaultName(p.color, p.control, idx, 'en');
        if (p.name === prevBn || p.name === prevEn) {
          return { ...p, name: getDefaultName(p.color, p.control, idx, nextLang) };
        }
        return p;
      }),
    }));
  };

  const handleStartMatch = () => {
    clearAllTimers();
    setIsOnlineCpuMatch(false);
    onlineMatchRecordedRef.current = false;
    const activeSet = new Set(getActiveColorsForMode(prefs.gameMode));
    const configuredPlayers = prefs.players.map((p, idx) => ({
      ...p,
      active: activeSet.has(p.color),
      name: p.name.trim() || getDefaultName(p.color, p.control, idx, prefs.lang),
    }));
    const fresh = createNewMatch(configuredPlayers, prefs.rules, prefs.gameMode);
    setMatch(fresh);
    setVictoryOpen(false);
    setHoppingTokenKey(null);
    setCaptureBursts([]);
    setScreen('PLAYING');
  };

  const handleStartOnlineCpu = async (
    cpuCount: 1 | 2 | 3,
    chosenColor: TokenColorId,
    chosenStyle: TokenStyleId,
    stake = 0
  ) => {
    if (wallet?.isBlocked) {
      setInviteJoinError(COPY[prefs.lang].accountBlockedBanner);
      return;
    }
    const cleanStake = Math.max(0, Math.floor(stake));
    if (cleanStake > 0) {
      if (!authUser) return;
      const locked = await lockCpuMatchStake(authUser, cleanStake);
      if (!locked) {
        setInviteJoinError(COPY[prefs.lang].insufficientCoins);
        setIsOnlineCpuMatch(false);
        setMatch(null);
        setVictoryOpen(false);
        setLobbyTab('online');
        setScreen('LOBBY');
        return;
      }
    }

    clearAllTimers();
    onlineWriteLockRef.current = false;
    lastOnlineActionKeyRef.current = '';
    setOnlineBusy(false);
    setInviteJoinError('');
    setActiveRoomCode(null);
    setActiveRoom(null);

    const mode: GameMode =
      cpuCount === 1 ? 'solo-2' : cpuCount === 2 ? 'solo-3' : 'solo-4';
    const activeOrder = getModeSeatOrder(mode);
    const activeSet = new Set(activeOrder);
    const fallbackPool: TokenColorId[] = [
      'red',
      'green',
      'yellow',
      'blue',
      'purple',
    ];
    const usedColors = new Set<TokenColorId>([chosenColor]);

    const configuredPlayers: PlayerConfig[] = PLAYER_ORDER.map((color, idx) => {
      if (color === 'red') {
        return {
          color,
          tokenColor: chosenColor,
          tokenStyle: chosenStyle,
          name:
            authDisplayName ||
            authUser?.displayName ||
            getDefaultName(color, 'human', 0, prefs.lang),
          control: 'human',
          active: true,
        };
      }
      let aiColor: TokenColorId = color;
      if (usedColors.has(aiColor)) {
        aiColor = fallbackPool.find((c) => !usedColors.has(c)) ?? color;
      }
      usedColors.add(aiColor);
      return {
        color,
        tokenColor: aiColor,
        tokenStyle: chosenStyle,
        name: getDefaultName(color, 'ai', idx, prefs.lang),
        control: 'ai',
        active: activeSet.has(color),
      };
    });

    const fresh = createNewMatch(configuredPlayers, prefs.rules, mode);
    onlineMatchRecordedRef.current = false;
    setIsOnlineCpuMatch(true);
    setOnlineCpuConfig({
      cpuCount,
      color: chosenColor,
      style: chosenStyle,
      stake: cleanStake,
    });
    setMatch(fresh);
    setVictoryOpen(false);
    setHoppingTokenKey(null);
    setCaptureBursts([]);
    setScreen('PLAYING');
  };

  const handleResumeMatch = () => {
    if (!savedMatch) return;
    clearAllTimers();
    setIsOnlineCpuMatch(false);
    onlineMatchRecordedRef.current = false;
    setMatch({
      ...savedMatch,
      lastDiceByPlayer: savedMatch.lastDiceByPlayer ?? {
        red: null,
        green: null,
        yellow: null,
        blue: null,
      },
      phase: savedMatch.phase === 'WAIT_MOVE' ? 'WAIT_MOVE' : 'WAIT_ROLL',
    });
    setVictoryOpen(false);
    setScreen('PLAYING');
  };

  const formatAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    const tc = COPY[prefs.lang];
    if (msg.includes('MISSING_NAME')) return tc.errMissingName;
    if (msg.includes('ADMIN_EMAIL_ONLY')) return tc.errAdminEmailOnly;
    if (msg.includes('INVALID_IDENTIFIER')) return tc.errInvalidIdentifier;
    if (msg.includes('INVALID_MOBILE')) return tc.errInvalidMobile;
    if (msg.includes('WEAK_PASSWORD') || msg.includes('auth/weak-password')) {
      return tc.errShortPassword;
    }
    if (
      msg.includes('auth/invalid-credential') ||
      msg.includes('auth/wrong-password') ||
      msg.includes('auth/user-not-found')
    ) {
      return tc.errWrongCreds;
    }
    if (msg.includes('auth/email-already-in-use')) {
      return tc.errMobileExists;
    }
    if (
      msg.includes('auth/operation-not-allowed') ||
      msg.includes('CONFIGURATION_NOT_FOUND')
    ) {
      return tc.errProviderDisabled;
    }
    return msg;
  };

  const handleMobileLogin = async (identifier: string, password: string) => {
    setAuthError('');
    setAuthBusy(true);
    try {
      const loggedUser = await signInWithAccountPassword(identifier, password);
      setAuthDisplayName(
        loggedUser.displayName ||
          (loggedUser.email ? loggedUser.email.split('@')[0] : '')
      );
      const adminOk = await checkIsUserAdmin(loggedUser).catch(() => false);
      setIsAdmin(adminOk);
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleMobileRegister = async (
    name: string,
    mobile: string,
    password: string
  ) => {
    setAuthError('');
    setAuthBusy(true);
    try {
      const createdUser = await registerWithMobilePassword(
        name,
        mobile,
        password
      );
      setAuthDisplayName(createdUser.displayName ?? name.trim());
      await syncUserProfile(createdUser).catch(() => {});
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    clearAllTimers();
    onlineWriteLockRef.current = false;
    lastOnlineActionKeyRef.current = '';
    consumedUserSeqRef.current = 0;
    setOnlineBusy(false);
    const uid = authUser?.uid;
    authUserRef.current = null;
    setActiveRoomCode(null);
    setActiveRoom(null);
    setMyRooms([]);
    setIsOnlineCpuMatch(false);
    setMatch(null);
    setAuthDisplayName('');
    setWallet(null);
    setIsAdmin(false);
    setMyCoinRequests([]);
    setMyWithdrawRequests([]);
    setVictoryOpen(false);
    if (uid) {
      await clearMyLiveSession(uid);
      await setUserOnlinePresence(uid, false);
    }
    await signOutUser();
  };

  const handleBackToLobby = () => {
    clearAllTimers();
    onlineWriteLockRef.current = false;
    lastOnlineActionKeyRef.current = '';
    setOnlineBusy(false);
    setVictoryOpen(false);
    setThemeDrawerOpen(false);
    setWaitingRoomError('');
    if (activeRoom) {
      setActiveRoomCode(null);
      setActiveRoom(null);
      setLobbyTab('online');
    } else if (isOnlineCpuMatch) {
      if (authUser) {
        void clearMyLiveSession(authUser.uid);
      }
      if (
        authUser &&
        onlineCpuConfig &&
        onlineCpuConfig.stake > 0 &&
        match &&
        match.phase !== 'GAME_OVER' &&
        !onlineMatchRecordedRef.current
      ) {
        onlineMatchRecordedRef.current = true;
        if (match.turnCount <= 1 && match.phase === 'WAIT_ROLL') {
          refundStuckRoomStake(authUser, onlineCpuConfig.stake).catch(() => {});
        } else {
          settleCpuMatchResult(
            authUser,
            onlineCpuConfig.stake,
            onlineCpuConfig.cpuCount + 1,
            false
          ).catch(() => {});
        }
      }
      setIsOnlineCpuMatch(false);
      setMatch(null);
      setLobbyTab('online');
    }
    setScreen('LOBBY');
  };

  const activeColor: PlayerColor | null = match
    ? match.activeOrder[match.currentTurnIndex] ?? null
    : null;

  const controllingTokenColor: PlayerColor | null =
    match && activeColor
      ? getControllingTokenColor(match.tokens, activeColor, match.teamMode)
      : null;

  const activePlayer: PlayerConfig | null =
    match && activeColor
      ? match.players.find((p) => p.color === activeColor) ?? null
      : null;

  const legalTokenIds = useMemo(() => {
    if (!match || !controllingTokenColor || match.diceValue === null) return [];
    if (match.phase !== 'WAIT_MOVE') return [];
    return getLegalTokenIds(match.tokens, controllingTokenColor, match.diceValue);
  }, [match, controllingTokenColor]);

  // Execute token hop-by-hop movement and resolve captures / wins
  const executeTokenMove = useCallback(
    (tokenId: number) => {
      const currentSnapshot = matchRef.current;
      if (
        !currentSnapshot ||
        currentSnapshot.phase !== 'WAIT_MOVE' ||
        currentSnapshot.diceValue === null
      ) {
        return;
      }

      const turnOwnerColor =
        currentSnapshot.activeOrder[currentSnapshot.currentTurnIndex];
      const moverColor = getControllingTokenColor(
        currentSnapshot.tokens,
        turnOwnerColor,
        currentSnapshot.teamMode
      );
      const diceVal = currentSnapshot.diceValue;
      const movingToken = currentSnapshot.tokens[moverColor].find(
        (tk) => tk.id === tokenId
      );
      if (!movingToken) return;

      setMatch((prev) => (prev ? { ...prev, phase: 'ANIMATING' } : prev));

      const startStep = movingToken.step;
      const destStep = getDestinationStep(startStep, diceVal);
      const hopSteps: number[] = [];

      if (startStep === -1) {
        hopSteps.push(0);
      } else {
        for (let s = startStep + 1; s <= destStep; s++) {
          hopSteps.push(s);
        }
      }

      const stepDelay = currentSnapshot.rules.fastAnimations ? 95 : 155;

      hopSteps.forEach((stepNum, idx) => {
        schedule(() => {
          setHoppingTokenKey(`${moverColor}-${tokenId}`);
          if (idx === 0 && startStep === -1) {
            soundEngine.playTokenUnlock();
          } else {
            soundEngine.playStepHop(idx);
          }

          setMatch((m) => {
            if (!m) return m;
            return {
              ...m,
              tokens: {
                ...m.tokens,
                [moverColor]: m.tokens[moverColor].map((tk) =>
                  tk.id === tokenId ? { ...tk, step: stepNum } : tk
                ),
              },
            };
          });

          // On final hop, resolve captures, safe zones, home finish, and next turn
          if (idx === hopSteps.length - 1) {
            schedule(() => {
              setHoppingTokenKey(null);
              const settled = matchRef.current;
              if (!settled) return;

              const captured = findCapturableOpponents(
                settled.tokens,
                moverColor,
                destStep,
                settled.activeOrder,
                settled.teamMode
              );

              let nextTokens = settled.tokens;
              if (captured.length > 0) {
                soundEngine.playCapture();
                const pt = getTokenBoardPoint(moverColor, tokenId, destStep);
                const burstId = `${Date.now()}-${Math.random()}`;
                setCaptureBursts((prev) => [
                  ...prev,
                  { id: burstId, x: pt.x, y: pt.y, color: moverColor },
                ]);
                schedule(() => {
                  setCaptureBursts((prev) =>
                    prev.filter((b) => b.id !== burstId)
                  );
                }, 600);

                const copyTokens = { ...nextTokens };
                captured.forEach((cap) => {
                  copyTokens[cap.color] = copyTokens[cap.color].map((tk) =>
                    tk.id === cap.tokenId ? { ...tk, step: -1 } : tk
                  );
                });
                nextTokens = copyTokens;

                setLifetimeStats((ls) => ({
                  ...ls,
                  totalCaptures: ls.totalCaptures + captured.length,
                }));
              } else if (destStep === 56) {
                soundEngine.playReachHome();
              } else {
                const destTrackIdx = getOuterTrackIndex(moverColor, destStep);
                if (destTrackIdx !== null && SAFE_TRACK_INDICES.has(destTrackIdx)) {
                  soundEngine.playSafeZone();
                }
              }

              const justCompletedAll = hasPlayerFinishedAll(nextTokens, moverColor);
              let nextWinners = settled.winners;
              if (justCompletedAll && !settled.winners.includes(moverColor)) {
                nextWinners = [...settled.winners, moverColor];
              }

              const moverTeam = getPlayerTeam(moverColor);
              const teamWon = settled.teamMode && hasTeamFinishedAll(nextTokens, moverTeam);

              if (teamWon) {
                soundEngine.playVictory();
                const teamPlayers = settled.players.filter(
                  (p) => p.active && getPlayerTeam(p.color) === moverTeam
                );
                const hasHuman = teamPlayers.some((p) => p.control === 'human');
                setLifetimeStats((ls) => ({
                  ...ls,
                  matchesPlayed: ls.matchesPlayed + 1,
                  humanWins: hasHuman ? ls.humanWins + 1 : ls.humanWins,
                  aiWins: !hasHuman ? ls.aiWins + 1 : ls.aiWins,
                }));
                setVictoryOpen(true);
              } else if (!settled.teamMode && justCompletedAll) {
                soundEngine.playVictory();
                if (nextWinners.length === 1) {
                  const champ = settled.players.find((p) => p.color === moverColor);
                  setLifetimeStats((ls) => ({
                    ...ls,
                    matchesPlayed: ls.matchesPlayed + 1,
                    humanWins:
                      champ?.control === 'human' ? ls.humanWins + 1 : ls.humanWins,
                    aiWins: champ?.control === 'ai' ? ls.aiWins + 1 : ls.aiWins,
                  }));
                  const currentUser = authUserRef.current;
                  if (
                    isOnlineCpuMatchRef.current &&
                    currentUser &&
                    !onlineMatchRecordedRef.current
                  ) {
                    onlineMatchRecordedRef.current = true;
                    const humanWon = champ?.control === 'human';
                    const cpuCfg = onlineCpuConfigRef.current;
                    settleCpuMatchResult(
                      currentUser,
                      cpuCfg?.stake ?? 0,
                      (cpuCfg?.cpuCount ?? 1) + 1,
                      humanWon
                    ).catch(() => {});
                  }
                }
                setVictoryOpen(true);
              }

              const remainingCount = settled.activeOrder.length - nextWinners.length;
              const matchOverNow = settled.teamMode ? teamWon : remainingCount <= 1;

              const earnedBonus =
                !matchOverNow &&
                (!justCompletedAll || settled.teamMode) &&
                (diceVal === 6 || captured.length > 0 || destStep === 56);

              let eventText = '';
              if (captured.length > 0) {
                eventText = `${COPY[prefs.lang].capturedMsg} ${COPY[prefs.lang].bonusRoll}`;
              } else if (destStep === 56) {
                eventText = `${COPY[prefs.lang].enteredHomeMsg} ${
                  matchOverNow ? '' : COPY[prefs.lang].bonusRoll
                }`;
              } else if (diceVal === 6) {
                eventText = COPY[prefs.lang].bonusRoll;
              }

              setMatch((m) => {
                if (!m) return m;
                const updatedStats = {
                  ...m.stats,
                  [turnOwnerColor]: {
                    ...m.stats[turnOwnerColor],
                    captures: m.stats[turnOwnerColor].captures + captured.length,
                    moves: m.stats[turnOwnerColor].moves + 1,
                  },
                };

                if (matchOverNow) {
                  return {
                    ...m,
                    tokens: nextTokens,
                    stats: updatedStats,
                    winners: nextWinners,
                    winningTeam: teamWon ? moverTeam : m.winningTeam,
                    phase: 'GAME_OVER',
                    diceValue: null,
                    lastEventText: teamWon
                      ? COPY[prefs.lang].teamVictoryHeading
                      : COPY[prefs.lang].winnerHeading,
                  };
                }

                const nextTurnIndex = earnedBonus
                  ? m.currentTurnIndex
                  : getNextActiveTurnIndex(
                      m.activeOrder,
                      nextWinners,
                      m.currentTurnIndex,
                      m.teamMode,
                      isOnlineCpuMatchRef.current
                        ? []
                        : getBlockedOfflineColors(offlineRemoteControlRef.current)
                    );

                return {
                  ...m,
                  tokens: nextTokens,
                  stats: updatedStats,
                  winners: nextWinners,
                  currentTurnIndex: nextTurnIndex,
                  phase:
                    !m.teamMode && justCompletedAll && nextWinners.length === 1
                      ? 'GAME_OVER'
                      : 'WAIT_ROLL',
                  diceValue: null,
                  consecutiveSixes:
                    earnedBonus && diceVal === 6 ? m.consecutiveSixes : 0,
                  turnCount: earnedBonus ? m.turnCount : m.turnCount + 1,
                  lastEventText: eventText.trim(),
                };
              });
            }, Math.max(80, stepDelay - 30));
          }
        }, (idx + 1) * stepDelay);
      });
    },
    [prefs.lang, schedule]
  );

  // Roll the dice for the current player
  const handleRollDice = useCallback(() => {
    const startSnap = matchRef.current;
    if (!startSnap || startSnap.phase !== 'WAIT_ROLL') return;

    soundEngine.playDiceRoll();
    setMatch((prev) =>
      prev ? { ...prev, phase: 'ROLLING', lastEventText: '' } : prev
    );

    const rollDuration = prefs.rules.fastAnimations ? 360 : 560;

    schedule(() => {
      const curr = matchRef.current;
      if (!curr || curr.phase !== 'ROLLING') return;

      const turnOwnerColor = curr.activeOrder[curr.currentTurnIndex];
      const turnPlayerObj = curr.players.find((p) => p.color === turnOwnerColor);
      const humanPlayerObj = curr.players.find((p) => p.control === 'human');
      const isOnlineHumanTurn =
        isOnlineCpuMatchRef.current && turnPlayerObj?.control === 'human';
      const isOnlineCpuTurn =
        isOnlineCpuMatchRef.current && turnPlayerObj?.control === 'ai';
      const isHumanAllyAiTurn =
        isOnlineCpuTurn &&
        curr.teamMode &&
        humanPlayerObj != null &&
        getPlayerTeam(turnOwnerColor) === getPlayerTeam(humanPlayerObj.color);
      const activeUserWallet = walletRef.current;

      let rolled: number;
      if (isOnlineCpuMatchRef.current) {
        const rollOutcome = rollControlledDiceValue({
          match: curr,
          turnOwner: turnOwnerColor,
          userRule: isOnlineHumanTurn
            ? activeUserWallet?.diceRule
            : isHumanAllyAiTurn && activeUserWallet?.diceRule?.makeWinner
              ? { makeWinner: true }
              : undefined,
          userConsumedSeq: Math.max(
            activeUserWallet?.consumedDiceSeq ?? 0,
            consumedUserSeqRef.current
          ),
          opponentIsWinner:
            isOnlineCpuTurn &&
            !isHumanAllyAiTurn &&
            Boolean(activeUserWallet?.diceRule?.makeWinner),
        });
        rolled = rollOutcome.rolled;
        if (
          rollOutcome.consumedUserSeq !== undefined &&
          authUserRef.current
        ) {
          consumedUserSeqRef.current = rollOutcome.consumedUserSeq;
          void markUserConsumedDiceSeq(
            authUserRef.current.uid,
            rollOutcome.consumedUserSeq
          );
        }
      } else {
        const ctrl = offlineRemoteControlRef.current;
        const turnRule = ctrl.rulesByColor[turnOwnerColor];
        const allyWinnerRule =
          curr.teamMode &&
          curr.activeOrder.some(
            (c) =>
              c !== turnOwnerColor &&
              getPlayerTeam(c) === getPlayerTeam(turnOwnerColor) &&
              ctrl.rulesByColor[c]?.makeWinner === true
          );
        const otherWinnerActive = curr.activeOrder.some(
          (c) =>
            c !== turnOwnerColor &&
            ctrl.rulesByColor[c]?.makeWinner === true &&
            (!curr.teamMode || getPlayerTeam(c) !== getPlayerTeam(turnOwnerColor))
        );
        const rollOutcome = rollControlledDiceValue({
          match: curr,
          turnOwner: turnOwnerColor,
          userRule: turnRule
            ? {
                nextDice: turnRule.nextDice,
                nextDiceSeq: turnRule.nextDiceSeq,
                blockSixes: turnRule.blockSixes,
                boostSixes: turnRule.boostSixes,
                makeWinner: turnRule.makeWinner || allyWinnerRule,
              }
            : allyWinnerRule
              ? { makeWinner: true }
              : undefined,
          userConsumedSeq: ctrl.consumedSeqByColor[turnOwnerColor] ?? 0,
          opponentIsWinner: otherWinnerActive,
        });
        rolled = rollOutcome.rolled;
        if (rollOutcome.consumedUserSeq !== undefined) {
          const nextCtrl: OfflineRemoteControlState = {
            ...ctrl,
            consumedSeqByColor: {
              ...ctrl.consumedSeqByColor,
              [turnOwnerColor]: rollOutcome.consumedUserSeq,
            },
            updatedAt: Date.now(),
          };
          offlineRemoteControlRef.current = nextCtrl;
          setOfflineRemoteControl(nextCtrl);
        }
      }

      soundEngine.playDiceLand(rolled === 6);

      const targetTokenColor = getControllingTokenColor(
        curr.tokens,
        turnOwnerColor,
        curr.teamMode
      );
      const nextSixStreak = rolled === 6 ? curr.consecutiveSixes + 1 : 0;

      const updatedDiceMap = {
        ...(curr.lastDiceByPlayer ?? {
          red: null,
          green: null,
          yellow: null,
          blue: null,
        }),
        [turnOwnerColor]: rolled,
      };

      // Check 3 consecutive 6s rule
      if (curr.rules.threeSixesForfeit && nextSixStreak >= 3) {
        soundEngine.playNoMoves();
        setMatch((m) =>
          m
            ? {
                ...m,
                diceValue: rolled,
                lastDiceByPlayer: updatedDiceMap,
                consecutiveSixes: nextSixStreak,
                stats: {
                  ...m.stats,
                  [turnOwnerColor]: {
                    ...m.stats[turnOwnerColor],
                    sixes: m.stats[turnOwnerColor].sixes + 1,
                  },
                },
                lastEventText: COPY[prefs.lang].threeSixesMsg,
              }
            : m
        );

        schedule(() => {
          setMatch((m) =>
            m
              ? {
                  ...m,
                  currentTurnIndex: getNextActiveTurnIndex(
                    m.activeOrder,
                    m.winners,
                    m.currentTurnIndex,
                    m.teamMode,
                    isOnlineCpuMatchRef.current
                      ? []
                      : getBlockedOfflineColors(offlineRemoteControlRef.current)
                  ),
                  phase: 'WAIT_ROLL',
                  diceValue: null,
                  consecutiveSixes: 0,
                  turnCount: m.turnCount + 1,
                  lastEventText: COPY[prefs.lang].threeSixesMsg,
                }
              : m
          );
        }, 850);
        return;
      }

      const legal = getLegalTokenIds(curr.tokens, targetTokenColor, rolled);
      if (legal.length === 0) {
        soundEngine.playNoMoves();
        setMatch((m) =>
          m
            ? {
                ...m,
                diceValue: rolled,
                lastDiceByPlayer: updatedDiceMap,
                consecutiveSixes: nextSixStreak,
                stats: {
                  ...m.stats,
                  [turnOwnerColor]: {
                    ...m.stats[turnOwnerColor],
                    sixes: m.stats[turnOwnerColor].sixes + (rolled === 6 ? 1 : 0),
                  },
                },
                lastEventText: COPY[prefs.lang].noMovesMsg,
              }
            : m
        );

        schedule(() => {
          setMatch((m) =>
            m
              ? {
                  ...m,
                  currentTurnIndex: getNextActiveTurnIndex(
                    m.activeOrder,
                    m.winners,
                    m.currentTurnIndex,
                    m.teamMode,
                    isOnlineCpuMatchRef.current
                      ? []
                      : getBlockedOfflineColors(offlineRemoteControlRef.current)
                  ),
                  phase: 'WAIT_ROLL',
                  diceValue: null,
                  consecutiveSixes: 0,
                  turnCount: m.turnCount + 1,
                  lastEventText: '',
                }
              : m
          );
        }, 750);
        return;
      }

      setMatch((m) =>
        m
          ? {
              ...m,
              diceValue: rolled,
              lastDiceByPlayer: updatedDiceMap,
              consecutiveSixes: nextSixStreak,
              stats: {
                ...m.stats,
                [turnOwnerColor]: {
                  ...m.stats[turnOwnerColor],
                  sixes: m.stats[turnOwnerColor].sixes + (rolled === 6 ? 1 : 0),
                },
              },
              phase: 'WAIT_MOVE',
            }
          : m
      );
    }, rollDuration);
  }, [prefs.lang, prefs.rules.fastAnimations, schedule]);

  // Computer AI turn automation & Human Auto-move for single legal move
  useEffect(() => {
    if (
      screen !== 'PLAYING' ||
      !match ||
      !activePlayer ||
      !activeColor ||
      !controllingTokenColor
    ) {
      return;
    }
    if (victoryOpen) return;

    if (
      !isOnlineCpuMatch &&
      offlineRemoteControl.rulesByColor[activeColor]?.blocked === true
    ) {
      const nextBlocked = getBlockedOfflineColors(offlineRemoteControl);
      const timer = schedule(() => {
        setMatch((m) => {
          if (!m || m.phase === 'GAME_OVER') return m;
          const nextIdx = getNextActiveTurnIndex(
            m.activeOrder,
            m.winners,
            m.currentTurnIndex,
            m.teamMode,
            nextBlocked
          );
          if (nextIdx === m.currentTurnIndex) return m;
          return {
            ...m,
            currentTurnIndex: nextIdx,
            phase: 'WAIT_ROLL',
            diceValue: null,
            consecutiveSixes: 0,
            turnCount: m.turnCount + 1,
            lastEventText: `${COLOR_LABELS[activeColor][prefs.lang]} · ${COPY[prefs.lang].playerBlockedTurnMsg}`,
          };
        });
      }, 250);
      return () => window.clearTimeout(timer);
    }

    if (activePlayer.control === 'ai') {
      if (match.phase === 'WAIT_ROLL') {
        const delay = match.rules.fastAnimations ? 320 : 540;
        const timer = schedule(() => handleRollDice(), delay);
        return () => window.clearTimeout(timer);
      }

      if (match.phase === 'WAIT_MOVE' && match.diceValue !== null) {
        const delay = match.rules.fastAnimations ? 260 : 450;
        const offlineFavoredColor = !isOnlineCpuMatch
          ? match.activeOrder.find(
              (c) => offlineRemoteControl.rulesByColor[c]?.makeWinner === true
            ) ?? null
          : null;
        const favoredHumanColor = isOnlineCpuMatch
          ? wallet?.diceRule?.makeWinner
            ? match.players.find((p) => p.control === 'human')?.color ?? null
            : null
          : offlineFavoredColor &&
              offlineFavoredColor !== activeColor &&
              (!match.teamMode ||
                getPlayerTeam(offlineFavoredColor) !== getPlayerTeam(activeColor))
            ? offlineFavoredColor
            : null;
        const timer = schedule(() => {
          const chosen = chooseBestAiToken(
            match,
            controllingTokenColor,
            match.diceValue!,
            favoredHumanColor
              ? { avoidWinningAgainstColor: favoredHumanColor }
              : undefined
          );
          if (chosen !== null) {
            executeTokenMove(chosen);
          }
        }, delay);
        return () => window.clearTimeout(timer);
      }
    } else if (
      activePlayer.control === 'human' &&
      match.phase === 'WAIT_MOVE' &&
      match.rules.autoMoveSingle &&
      legalTokenIds.length === 1
    ) {
      const delay = match.rules.fastAnimations ? 180 : 280;
      const timer = schedule(() => {
        executeTokenMove(legalTokenIds[0]);
      }, delay);
      return () => window.clearTimeout(timer);
    }
  }, [
    screen,
    match,
    activePlayer,
    activeColor,
    controllingTokenColor,
    victoryOpen,
    legalTokenIds,
    isOnlineCpuMatch,
    wallet?.diceRule?.makeWinner,
    handleRollDice,
    executeTokenMove,
    schedule,
  ]);

  // Keyboard shortcuts: Space/Enter to roll, 1-4 to pick legal token
  useEffect(() => {
    if (screen !== 'PLAYING' || !match || !activePlayer || victoryOpen || rulesOpen) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (activePlayer.control !== 'human') return;
      if (e.code === 'Space' || e.code === 'Enter') {
        if (match.phase === 'WAIT_ROLL') {
          e.preventDefault();
          handleRollDice();
        }
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        if (match.phase === 'WAIT_MOVE') {
          const idx = Number(e.key) - 1;
          if (legalTokenIds.includes(idx)) {
            e.preventDefault();
            executeTokenMove(idx);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    screen,
    match,
    activePlayer,
    victoryOpen,
    rulesOpen,
    legalTokenIds,
    handleRollDice,
    executeTokenMove,
  ]);

  const handleContinueMatch = () => {
    setVictoryOpen(false);
    setMatch((m) => {
      if (!m) return m;
      return {
        ...m,
        phase: 'WAIT_ROLL',
        currentTurnIndex: getNextActiveTurnIndex(
          m.activeOrder,
          m.winners,
          m.currentTurnIndex,
          m.teamMode
        ),
        diceValue: null,
        consecutiveSixes: 0,
      };
    });
  };

  const isOnlineRoomView = Boolean(authUser && activeRoom);
  const isOnlineMatch = Boolean(
    authUser &&
      activeRoom &&
      (activeRoom.status === 'playing' || activeRoom.status === 'finished')
  );

  const onlineMatchState: MatchState | null = useMemo(() => {
    if (!isOnlineRoomView || !activeRoom) return null;
    return onlineRoomToMatchState(activeRoom);
  }, [isOnlineRoomView, activeRoom]);

  const displayMatch = isOnlineRoomView ? onlineMatchState : match;
  const displayScreen: AppScreen = isOnlineRoomView ? 'PLAYING' : screen;

  const displayActiveColor: PlayerColor | null = displayMatch
    ? displayMatch.activeOrder[displayMatch.currentTurnIndex] ?? null
    : null;

  const displayControllingTokenColor: PlayerColor | null =
    displayMatch && displayActiveColor
      ? getControllingTokenColor(
          displayMatch.tokens,
          displayActiveColor,
          displayMatch.teamMode
        )
      : null;

  const displayActivePlayer: PlayerConfig | null =
    displayMatch && displayActiveColor
      ? displayMatch.players.find((p) => p.color === displayActiveColor) ?? null
      : null;

  const displayLegalTokenIds = useMemo(() => {
    if (
      !displayMatch ||
      !displayControllingTokenColor ||
      displayMatch.diceValue === null
    ) {
      return [];
    }
    if (displayMatch.phase !== 'WAIT_MOVE') return [];
    return getLegalTokenIds(
      displayMatch.tokens,
      displayControllingTokenColor,
      displayMatch.diceValue
    );
  }, [displayMatch, displayControllingTokenColor]);

  const isMyOnlineTurn = Boolean(
    isOnlineMatch &&
      activeRoom &&
      authUser &&
      displayActiveColor &&
      activeRoom.seats[displayActiveColor]?.uid === authUser.uid
  );

  const handleOnlineRollDice = useCallback(async () => {
    if (onlineWriteLockRef.current) return;
    const room = activeRoomRef.current;
    const user = authUserRef.current;
    if (!room || !user || room.status !== 'playing') return;
    if (room.match.phase !== 'WAIT_ROLL') return;
    const turnOwner = room.match.activeOrder[room.match.currentTurnIndex];
    if (room.seats[turnOwner]?.uid !== user.uid) return;

    const ownerStats = room.match.stats[turnOwner];
    const actionKey = `${room.roomCode}:${room.match.turnCount}:${room.match.phase}:${room.match.diceValue ?? 'null'}:${ownerStats?.sixes ?? 0}:${ownerStats?.moves ?? 0}`;
    if (lastOnlineActionKeyRef.current === actionKey) return;

    onlineWriteLockRef.current = true;
    lastOnlineActionKeyRef.current = actionKey;
    setOnlineBusy(true);

    try {
      soundEngine.playDiceRoll();
      const rollingPayload = {
        ...room.match,
        phase: 'ROLLING' as const,
        lastEventText: '',
      };
      await updateOnlineMatchState(room.roomCode, rollingPayload, 'playing');

      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 420);
      });

      const latestRoom = activeRoomRef.current;
      if (!latestRoom || latestRoom.roomCode !== room.roomCode || latestRoom.status !== 'playing') {
        return;
      }
      const currMatch = onlineRoomToMatchState({
        ...latestRoom,
        match:
          latestRoom.match.turnCount === room.match.turnCount
            ? { ...room.match, phase: 'ROLLING' }
            : latestRoom.match,
      });
      const currOwner = currMatch.activeOrder[currMatch.currentTurnIndex];
      if (latestRoom.seats[currOwner]?.uid !== user.uid) return;

      const adminCtrl = latestRoom.adminControl;
      const existingSeqMap: Partial<Record<PlayerColor, number>> = {
        ...(latestRoom.match.lastControlSeq ?? {}),
      };
      const lastSeenSeq = existingSeqMap[currOwner] ?? 0;
      const activeUserWallet = walletRef.current;

      const rollOutcome = rollControlledDiceValue({
        match: currMatch,
        turnOwner: currOwner,
        roomControl: adminCtrl,
        lastRoomSeq: lastSeenSeq,
        userRule: activeUserWallet?.diceRule,
        userConsumedSeq: Math.max(
          activeUserWallet?.consumedDiceSeq ?? 0,
          consumedUserSeqRef.current
        ),
      });
      const rolled = rollOutcome.rolled;
      if (rollOutcome.consumedRoomSeq !== undefined) {
        existingSeqMap[currOwner] = rollOutcome.consumedRoomSeq;
      }
      if (rollOutcome.consumedUserSeq !== undefined) {
        consumedUserSeqRef.current = rollOutcome.consumedUserSeq;
        void markUserConsumedDiceSeq(user.uid, rollOutcome.consumedUserSeq);
      }

      soundEngine.playDiceLand(rolled === 6);

      const targetTokenColor = getControllingTokenColor(
        currMatch.tokens,
        currOwner,
        currMatch.teamMode
      );
      const nextSixStreak = rolled === 6 ? currMatch.consecutiveSixes + 1 : 0;
      const updatedDiceMap = {
        ...currMatch.lastDiceByPlayer,
        [currOwner]: rolled,
      };
      const updatedStats = {
        ...currMatch.stats,
        [currOwner]: {
          ...currMatch.stats[currOwner],
          sixes: currMatch.stats[currOwner].sixes + (rolled === 6 ? 1 : 0),
        },
      };

      const forfeitThreeSixes =
        currMatch.rules.threeSixesForfeit && nextSixStreak >= 3;
      const legal = forfeitThreeSixes
        ? []
        : getLegalTokenIds(currMatch.tokens, targetTokenColor, rolled);

      if (forfeitThreeSixes || legal.length === 0) {
        soundEngine.playNoMoves();
        const pauseMatch: MatchState = {
          ...currMatch,
          phase: 'ANIMATING',
          diceValue: rolled,
          lastDiceByPlayer: updatedDiceMap,
          consecutiveSixes: nextSixStreak,
          stats: updatedStats,
          lastEventText: forfeitThreeSixes
            ? COPY[prefs.lang].threeSixesMsg
            : COPY[prefs.lang].noMovesMsg,
        };
        await updateOnlineMatchState(
          room.roomCode,
          matchStateToOnlinePayload(pauseMatch, existingSeqMap),
          'playing'
        );

        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, 780);
        });

        const afterRoom = activeRoomRef.current;
        if (!afterRoom || afterRoom.roomCode !== room.roomCode || afterRoom.status !== 'playing') {
          return;
        }
        if (afterRoom.seats[currOwner]?.uid !== user.uid) return;
        const nextMatch: MatchState = {
          ...pauseMatch,
          currentTurnIndex: getNextActiveTurnIndex(
            pauseMatch.activeOrder,
            pauseMatch.winners,
            pauseMatch.currentTurnIndex,
            pauseMatch.teamMode
          ),
          phase: 'WAIT_ROLL',
          diceValue: null,
          consecutiveSixes: 0,
          turnCount: pauseMatch.turnCount + 1,
          lastEventText: '',
        };
        await updateOnlineMatchState(
          room.roomCode,
          matchStateToOnlinePayload(nextMatch, existingSeqMap),
          'playing'
        );
        return;
      }

      const readyMatch: MatchState = {
        ...currMatch,
        diceValue: rolled,
        lastDiceByPlayer: updatedDiceMap,
        consecutiveSixes: nextSixStreak,
        stats: updatedStats,
        phase: 'WAIT_MOVE',
      };
      await updateOnlineMatchState(
        room.roomCode,
        matchStateToOnlinePayload(readyMatch, existingSeqMap),
        'playing'
      );
    } catch (error) {
      lastOnlineActionKeyRef.current = '';
      throw error;
    } finally {
      onlineWriteLockRef.current = false;
      setOnlineBusy(false);
    }
  }, [prefs.lang]);

  const executeOnlineTokenMove = useCallback(
    async (tokenId: number) => {
      if (onlineWriteLockRef.current) return;
      const room = activeRoomRef.current;
      const user = authUserRef.current;
      if (!room || !user || room.status !== 'playing') return;
      if (room.match.phase !== 'WAIT_MOVE' || room.match.diceValue === null) {
        return;
      }

      const currMatch = onlineRoomToMatchState(room);
      const turnOwnerColor = currMatch.activeOrder[currMatch.currentTurnIndex];
      if (room.seats[turnOwnerColor]?.uid !== user.uid) return;

      const ownerStats = room.match.stats[turnOwnerColor];
      const actionKey = `${room.roomCode}:${room.match.turnCount}:${room.match.phase}:${room.match.diceValue}:${ownerStats?.sixes ?? 0}:${ownerStats?.moves ?? 0}`;
      if (lastOnlineActionKeyRef.current === actionKey) return;

      const moverColor = getControllingTokenColor(
        currMatch.tokens,
        turnOwnerColor,
        currMatch.teamMode
      );
      const diceVal = currMatch.diceValue!;
      const movingToken = currMatch.tokens[moverColor].find(
        (tk) => tk.id === tokenId
      );
      if (!movingToken) return;

      onlineWriteLockRef.current = true;
      lastOnlineActionKeyRef.current = actionKey;
      setOnlineBusy(true);

      try {
        const destStep = getDestinationStep(movingToken.step, diceVal);
        let nextTokens = {
          ...currMatch.tokens,
          [moverColor]: currMatch.tokens[moverColor].map((tk) =>
            tk.id === tokenId ? { ...tk, step: destStep } : tk
          ),
        };

        const captured = findCapturableOpponents(
          nextTokens,
          moverColor,
          destStep,
          currMatch.activeOrder,
          currMatch.teamMode
        );

        if (captured.length > 0) {
          soundEngine.playCapture();
          const copyTokens = { ...nextTokens };
          captured.forEach((cap) => {
            copyTokens[cap.color] = copyTokens[cap.color].map((tk) =>
              tk.id === cap.tokenId ? { ...tk, step: -1 } : tk
            );
          });
          nextTokens = copyTokens;
        } else if (destStep === 56) {
          soundEngine.playReachHome();
        } else {
          soundEngine.playStepHop(0);
        }

        const justCompletedAll = hasPlayerFinishedAll(nextTokens, moverColor);
        let nextWinners = currMatch.winners;
        if (justCompletedAll && !currMatch.winners.includes(moverColor)) {
          nextWinners = [...currMatch.winners, moverColor];
        }

        const moverTeam = getPlayerTeam(moverColor);
        const teamWon =
          currMatch.teamMode && hasTeamFinishedAll(nextTokens, moverTeam);
        const remainingCount = currMatch.activeOrder.length - nextWinners.length;
        const matchOverNow = currMatch.teamMode ? teamWon : remainingCount <= 1;

        const earnedBonus =
          !matchOverNow &&
          (!justCompletedAll || currMatch.teamMode) &&
          (diceVal === 6 || captured.length > 0 || destStep === 56);

        const updatedStats = {
          ...currMatch.stats,
          [turnOwnerColor]: {
            ...currMatch.stats[turnOwnerColor],
            captures: currMatch.stats[turnOwnerColor].captures + captured.length,
            moves: currMatch.stats[turnOwnerColor].moves + 1,
          },
        };

        const nextMatch: MatchState = matchOverNow
          ? {
              ...currMatch,
              tokens: nextTokens,
              stats: updatedStats,
              winners: nextWinners,
              winningTeam: teamWon ? moverTeam : currMatch.winningTeam,
              phase: 'GAME_OVER',
              diceValue: null,
              lastEventText: teamWon
                ? COPY[prefs.lang].teamVictoryHeading
                : COPY[prefs.lang].winnerHeading,
            }
          : {
              ...currMatch,
              tokens: nextTokens,
              stats: updatedStats,
              winners: nextWinners,
              currentTurnIndex: earnedBonus
                ? currMatch.currentTurnIndex
                : getNextActiveTurnIndex(
                    currMatch.activeOrder,
                    nextWinners,
                    currMatch.currentTurnIndex,
                    currMatch.teamMode
                  ),
              phase: 'WAIT_ROLL',
              diceValue: null,
              consecutiveSixes:
                earnedBonus && diceVal === 6 ? currMatch.consecutiveSixes : 0,
              turnCount: earnedBonus
                ? currMatch.turnCount
                : currMatch.turnCount + 1,
              lastEventText: '',
            };

        await updateOnlineMatchState(
          room.roomCode,
          matchStateToOnlinePayload(nextMatch, room.match.lastControlSeq),
          matchOverNow ? 'finished' : 'playing'
        );
      } catch (error) {
        lastOnlineActionKeyRef.current = '';
        throw error;
      } finally {
        onlineWriteLockRef.current = false;
        setOnlineBusy(false);
      }
    },
    [prefs.lang]
  );

  const handleWaitingCopy = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setWaitingCopied(type);
      window.setTimeout(() => setWaitingCopied(null), 1800);
    } catch {
      // Clipboard blocked in iframe fallback ignored silently
    }
  };

  const handleWaitingSeatPatch = async (
    patch: Partial<{ tokenColor: TokenColorId; tokenStyle: TokenStyleId }>
  ) => {
    if (
      !authUser ||
      !activeRoom ||
      activeRoom.status !== 'waiting' ||
      waitingActionBusy
    ) {
      return;
    }
    setWaitingRoomError('');
    setWaitingActionBusy(true);
    try {
      await updateMySeatStyle(authUser, activeRoom, patch);
    } catch (err) {
      setWaitingRoomError(
        err instanceof Error ? err.message : 'Error updating seat'
      );
    } finally {
      setWaitingActionBusy(false);
    }
  };

  const handleWaitingStartMatch = async () => {
    if (!activeRoom || activeRoom.status !== 'waiting' || waitingActionBusy) {
      return;
    }
    setWaitingRoomError('');
    setWaitingActionBusy(true);
    try {
      await startOnlineRoomMatch(activeRoom, prefs.rules);
    } catch (err) {
      setWaitingRoomError(
        err instanceof Error ? err.message : 'Error starting match'
      );
    } finally {
      setWaitingActionBusy(false);
    }
  };

  const handleWaitingLeaveOrCancel = async () => {
    if (!authUser || !activeRoom || waitingActionBusy) return;
    setWaitingRoomError('');
    setWaitingActionBusy(true);
    try {
      await leaveOnlineRoom(authUser, activeRoom);
      setActiveRoomCode(null);
      setActiveRoom(null);
      setLobbyTab('online');
      setScreen('LOBBY');
    } catch (err) {
      setWaitingRoomError(
        err instanceof Error ? err.message : 'Error leaving room'
      );
    } finally {
      setWaitingActionBusy(false);
    }
  };

  // Online auto-move single legal token for active human player
  useEffect(() => {
    if (
      !isOnlineMatch ||
      !isMyOnlineTurn ||
      onlineBusy ||
      !displayMatch ||
      displayMatch.phase !== 'WAIT_MOVE' ||
      !displayMatch.rules.autoMoveSingle ||
      displayLegalTokenIds.length !== 1 ||
      victoryOpen
    ) {
      return;
    }
    const timer = schedule(() => {
      void executeOnlineTokenMove(displayLegalTokenIds[0]);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [
    isOnlineMatch,
    isMyOnlineTurn,
    onlineBusy,
    displayMatch,
    displayLegalTokenIds,
    victoryOpen,
    schedule,
    executeOnlineTokenMove,
  ]);

  // Online keyboard shortcuts (Space/Enter to roll, 1-4 to pick legal token)
  useEffect(() => {
    if (
      !isOnlineMatch ||
      !isMyOnlineTurn ||
      onlineBusy ||
      !displayMatch ||
      victoryOpen ||
      rulesOpen
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        if (displayMatch.phase === 'WAIT_ROLL') {
          e.preventDefault();
          void handleOnlineRollDice();
        }
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        if (displayMatch.phase === 'WAIT_MOVE') {
          const idx = Number(e.key) - 1;
          if (displayLegalTokenIds.includes(idx)) {
            e.preventDefault();
            void executeOnlineTokenMove(idx);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOnlineMatch,
    isMyOnlineTurn,
    onlineBusy,
    displayMatch,
    victoryOpen,
    rulesOpen,
    displayLegalTokenIds,
    handleOnlineRollDice,
    executeOnlineTokenMove,
  ]);

  const activeOfflineBlocked = Boolean(
    !isOnlineRoomView &&
      !isOnlineCpuMatch &&
      activeColor &&
      offlineRemoteControl.rulesByColor[activeColor]?.blocked === true
  );

  const canHumanRoll = isOnlineRoomView
    ? Boolean(
        isMyOnlineTurn &&
          !onlineBusy &&
          displayMatch?.phase === 'WAIT_ROLL' &&
          !victoryOpen
      )
    : Boolean(match && activePlayer) &&
      !activeOfflineBlocked &&
      activePlayer?.control === 'human' &&
      match?.phase === 'WAIT_ROLL' &&
      !victoryOpen;

  const canHumanSelectToken = isOnlineRoomView
    ? Boolean(
        isMyOnlineTurn &&
          !onlineBusy &&
          displayMatch?.phase === 'WAIT_MOVE' &&
          !victoryOpen
      )
    : Boolean(match && activePlayer) &&
      !activeOfflineBlocked &&
      activePlayer?.control === 'human' &&
      match?.phase === 'WAIT_MOVE' &&
      !victoryOpen;

  const activePlayersList = displayMatch
    ? PLAYER_ORDER.map((c) =>
        displayMatch.players.find((p) => p.color === c)!
      ).filter((p) => p.active)
    : [];

  return (
    <div
      className="min-h-screen flex flex-col transition-colors duration-300"
      style={{
        backgroundColor: theme.appBg,
        color: theme.textPrimary,
      }}
    >
      {/* Top Bar (3-zone contract) */}
      <header
        className="w-full px-4 sm:px-6 py-3 flex items-center justify-between gap-4 sm:gap-8"
        style={{
          backgroundColor: theme.surfaceBg,
          borderBottom: `1px solid ${theme.surfaceBorder}`,
        }}
      >
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={remoteControllerMode ? undefined : handleBackToLobby}
          className={`font-display text-xl sm:text-2xl font-bold tracking-tight whitespace-nowrap shrink-0 text-left ${
            remoteControllerMode ? 'cursor-default' : 'cursor-pointer'
          }`}
          style={{ color: theme.textPrimary }}
        >
          {t.brand}
        </button>

        {/* Zone 2: Clean Single-Line Nav Utility Links */}
        <nav className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm font-medium overflow-x-auto">
          {!remoteControllerMode && (
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="inline-flex items-center gap-1.5 hover:underline whitespace-nowrap shrink-0 cursor-pointer py-1"
              style={{ color: theme.textMuted }}
            >
              <BookOpen className="w-4 h-4" />
              <span>{t.rulesBtn}</span>
            </button>
          )}

          {!remoteControllerMode && displayScreen === 'LOBBY' && (
            <button
              type="button"
              onClick={() =>
                setLobbyTab((prev) => (prev === 'online' ? 'offline' : 'online'))
              }
              className="inline-flex items-center gap-1.5 hover:underline whitespace-nowrap shrink-0 cursor-pointer py-1"
              style={{
                color: lobbyTab === 'online' ? theme.textPrimary : theme.textMuted,
              }}
            >
              <Globe className="w-4 h-4" />
              <span>
                {authDisplayName || authUser?.displayName
                  ? (authDisplayName || authUser?.displayName || '').split(' ')[0]
                  : t.loginNavBtn}
              </span>
            </button>
          )}

          {!remoteControllerMode && !isOnlineRoomView && !isOnlineCpuMatch && (
            <button
              type="button"
              onClick={() => setOfflinePairModalOpen(true)}
              className="inline-flex items-center gap-1.5 hover:underline whitespace-nowrap shrink-0 cursor-pointer py-1"
              style={{
                color:
                  offlineRtcStatus === 'connected' ? '#10b981' : theme.textMuted,
              }}
            >
              <Radio className="w-4 h-4" />
              <span>{t.offlineRemoteBtn}</span>
            </button>
          )}

          {displayScreen === 'PLAYING' && !remoteControllerMode && (
            <button
              type="button"
              onClick={() => setThemeDrawerOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 hover:underline whitespace-nowrap shrink-0 cursor-pointer py-1"
              style={{ color: theme.textMuted }}
            >
              <Palette className="w-4 h-4" />
              <span>{t.themeTitle}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setPrefs((p) => ({ ...p, soundEnabled: !p.soundEnabled }))
            }
            aria-label={prefs.soundEnabled ? t.soundOn : t.soundOff}
            className="inline-flex items-center gap-1.5 hover:underline whitespace-nowrap shrink-0 cursor-pointer py-1"
            style={{ color: theme.textMuted }}
          >
            {prefs.soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">
              {prefs.soundEnabled ? t.soundOn : t.soundOff}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleLanguage}
            className="hover:underline whitespace-nowrap shrink-0 cursor-pointer py-1 font-semibold"
            style={{ color: theme.textPrimary }}
          >
            {prefs.lang === 'bn' ? 'EN' : 'বাংলা'}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        {!remoteControllerMode && (
          <div className="shrink-0">
            {displayScreen === 'PLAYING' ? (
              <button
                type="button"
                onClick={handleBackToLobby}
                className="px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                style={{
                  backgroundColor: theme.accentBg,
                  color: theme.accentText,
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {isOnlineRoomView || isOnlineCpuMatch ? t.backToLobby : t.newGame}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={
                  lobbyTab === 'online'
                    ? () => setLobbyTab('offline')
                    : handleStartMatch
                }
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                style={{
                  backgroundColor: theme.accentBg,
                  color: theme.accentText,
                }}
              >
                {lobbyTab === 'online' ? t.tabOffline : t.startMatch}
              </button>
            )}
          </div>
        )}
      </header>

      {/* Mid-Game Live Theme & Token Style Switcher Bar */}
      {displayScreen === 'PLAYING' && themeDrawerOpen && (
        <div
          className="px-4 sm:px-6 py-3 space-y-2.5"
          style={{
            backgroundColor: theme.surfaceBg,
            borderBottom: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
              const th = BOARD_THEMES[id];
              const selected = id === prefs.themeId;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, themeId: id }))}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer"
                  style={{
                    backgroundColor: selected ? theme.accentBg : theme.appBg,
                    color: selected ? theme.accentText : theme.textPrimary,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                >
                  <span
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: th.boardFrameBg }}
                  />
                  {prefs.lang === 'bn' ? th.nameBn : th.nameEn}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {TOKEN_STYLES.map((st) => {
              const selected = st.id === prefs.tokenStyle;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setPrefs((p) => ({
                      ...p,
                      tokenStyle: st.id,
                      players: p.players.map((pl) => ({ ...pl, tokenStyle: undefined })),
                    }));
                    setMatch((m) =>
                      m
                        ? {
                            ...m,
                            players: m.players.map((pl) => ({
                              ...pl,
                              tokenStyle: undefined,
                            })),
                          }
                        : m
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: selected ? theme.accentBg : theme.appBg,
                    color: selected ? theme.accentText : theme.textPrimary,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                >
                  {prefs.lang === 'bn' ? st.nameBn : st.nameEn}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {DICE_STYLES.map((ds) => {
              const selected = ds.id === prefs.diceStyle;
              return (
                <button
                  key={ds.id}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, diceStyle: ds.id }))}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: selected ? theme.accentBg : theme.appBg,
                    color: selected ? theme.accentText : theme.textPrimary,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                >
                  {prefs.lang === 'bn' ? ds.nameBn : ds.nameEn}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {remoteControllerMode ? (
          <OfflineRemotePanel
            theme={theme}
            tokenStyle={prefs.tokenStyle}
            lang={prefs.lang}
            authReady={authReady}
            authUser={authUser}
            authDisplayName={authDisplayName}
            authBusy={authBusy}
            authError={authError}
            isAdmin={
              isAdmin ||
              Boolean(wallet && wallet.role === 'admin' && !wallet.isBlocked)
            }
            onAdminLogin={handleMobileLogin}
            onSignOut={handleSignOut}
          />
        ) : displayScreen === 'LOBBY' ||
        !displayMatch ||
        !displayActiveColor ||
        !displayControllingTokenColor ||
        !displayActivePlayer ? (
          <div>
            {/* Clean Offline vs Online Mode Switcher + Website Game APK Download */}
            <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 flex flex-wrap items-center justify-between gap-3">
              <div
                className="inline-grid grid-cols-2 gap-1 p-1 rounded-xl"
                style={{
                  backgroundColor: theme.surfaceBg,
                  border: `1px solid ${theme.surfaceBorder}`,
                }}
              >
                <button
                  type="button"
                  onClick={() => setLobbyTab('offline')}
                  className="px-4 py-2 rounded-lg text-xs sm:text-sm font-bold cursor-pointer transition-all"
                  style={{
                    backgroundColor:
                      lobbyTab === 'offline' ? theme.accentBg : 'transparent',
                    color:
                      lobbyTab === 'offline'
                        ? theme.accentText
                        : theme.textMuted,
                  }}
                >
                  {t.tabOffline}
                </button>
                <button
                  type="button"
                  onClick={() => setLobbyTab('online')}
                  className="px-4 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                  style={{
                    backgroundColor:
                      lobbyTab === 'online' ? theme.accentBg : 'transparent',
                    color:
                      lobbyTab === 'online'
                        ? theme.accentText
                        : theme.textMuted,
                  }}
                >
                  <Globe className="w-4 h-4" />
                  <span>{t.tabOnline}</span>
                </button>
              </div>

              {!isPackagedApk && (
                <a
                  href={gameApkDownloadUrl}
                  download="LudoMahal-Game.apk"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-opacity hover:opacity-90 whitespace-nowrap"
                  style={{
                    backgroundColor: theme.accentBg,
                    color: theme.accentText,
                  }}
                >
                  <Download className="w-4 h-4" />
                  <span>{t.downloadGameApkBtn}</span>
                </a>
              )}
            </div>

            {lobbyTab === 'online' ? (
              <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
                <ErrorBoundary>
                  <OnlineHub
                    authReady={authReady}
                    authUser={authUser}
                    authDisplayName={authDisplayName}
                    authBusy={authBusy}
                    authError={authError}
                    isAdmin={
                      isAdmin ||
                      Boolean(wallet && wallet.role === 'admin' && !wallet.isBlocked)
                    }
                    wallet={wallet}
                    shopConfig={shopConfig}
                    myCoinRequests={myCoinRequests}
                    myWithdrawRequests={myWithdrawRequests}
                    initialRoomCode={initialRoomCode}
                    activeRoom={activeRoom}
                    myRooms={myRooms}
                    defaultTokenStyle={prefs.tokenStyle}
                    rules={prefs.rules}
                    theme={theme}
                    lang={prefs.lang}
                    onSignInMobile={handleMobileLogin}
                    onRegisterMobile={handleMobileRegister}
                    onClearAuthError={() => setAuthError('')}
                    onSignOut={handleSignOut}
                    onSwitchToOffline={() => setLobbyTab('offline')}
                    onSelectRoom={(code) => {
                      onlineMatchRecordedRef.current = false;
                      setInviteJoinError('');
                      setActiveRoomCode(code);
                    }}
                    onClearRoom={() => {
                      setActiveRoomCode(null);
                      setActiveRoom(null);
                    }}
                    onStartOnlineCpu={handleStartOnlineCpu}
                    externalError={inviteJoinError}
                  />
                </ErrorBoundary>
              </div>
            ) : (
              <SetupLobby
                gameMode={prefs.gameMode}
                players={prefs.players}
                themeId={prefs.themeId}
                tokenStyle={prefs.tokenStyle}
                diceStyle={prefs.diceStyle}
                rules={prefs.rules}
                lang={prefs.lang}
                hasSavedMatch={Boolean(savedMatch)}
                lifetimeStats={lifetimeStats}
                theme={theme}
                onChangeGameMode={handleChangeGameMode}
                onUpdatePlayer={handleUpdatePlayer}
                onSelectSeatColor={handleSelectSeatColor}
                onChangeTheme={(id) => setPrefs((p) => ({ ...p, themeId: id }))}
                onChangeTokenStyle={(id) =>
                  setPrefs((p) => ({
                    ...p,
                    tokenStyle: id,
                    players: p.players.map((pl) => ({
                      ...pl,
                      tokenStyle: undefined,
                    })),
                  }))
                }
                onChangeDiceStyle={(id) =>
                  setPrefs((p) => ({ ...p, diceStyle: id }))
                }
                onChangeRules={(patch) =>
                  setPrefs((p) => ({ ...p, rules: { ...p.rules, ...patch } }))
                }
                onStartMatch={handleStartMatch}
                onResumeMatch={handleResumeMatch}
              />
            )}
          </div>
        ) : (
          <div className="max-w-[960px] mx-auto px-3 sm:px-6 py-3 sm:py-6 space-y-4">
            {isOnlineRoomView &&
              authUser &&
              activeRoom &&
              activeRoom.status === 'waiting' && (() => {
                const seatOrder = getModeSeatOrder(activeRoom.gameMode);
                const isHost = activeRoom.hostUid === authUser.uid;
                const joinedCount = activeRoom.memberUids.length;
                const canStart = isHost && joinedCount >= 2;
                const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${activeRoom.roomCode}`;
                const mySeatColor = seatOrder.find(
                  (c) => activeRoom.seats[c].uid === authUser.uid
                );
                const mySeat = mySeatColor ? activeRoom.seats[mySeatColor] : null;

                return (
                  <div
                    className="max-w-[620px] lg:max-w-[820px] mx-auto rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-md"
                    style={{
                      backgroundColor: theme.surfaceBg,
                      border: `1px solid ${theme.surfaceBorder}`,
                    }}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div
                          className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2 flex-wrap"
                          style={{ color: theme.textMuted }}
                        >
                          <span>
                            {t.roomCodeLabel} · {joinedCount}/{activeRoom.maxPlayers} ·{' '}
                            {t.waitingPlayers}
                          </span>
                          {(activeRoom.entryFee ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 font-bold normal-case">
                              <Coins className="w-3 h-3" />
                              {formatNum(activeRoom.entryFee ?? 0, prefs.lang)}{' '}
                              {t.coinsLabel}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 flex-wrap">
                          <span
                            className="text-2xl font-mono font-bold tracking-[0.22em]"
                            style={{ color: theme.textPrimary }}
                          >
                            {activeRoom.roomCode}
                          </span>
                          <span className="text-xs" style={{ color: theme.textMuted }}>
                            {t.inviteShareHint}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void handleWaitingCopy(activeRoom.roomCode, 'code')
                          }
                          className="px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          style={{
                            backgroundColor: theme.appBg,
                            color: theme.textPrimary,
                            border: `1px solid ${theme.surfaceBorder}`,
                          }}
                        >
                          {waitingCopied === 'code' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {waitingCopied === 'code' ? t.copied : t.copyCode}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleWaitingCopy(inviteUrl, 'link')}
                          className="px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          style={{
                            backgroundColor: theme.accentBg,
                            color: theme.accentText,
                          }}
                        >
                          {waitingCopied === 'link' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Link2 className="w-3.5 h-3.5" />
                          )}
                          {waitingCopied === 'link' ? t.copied : t.copyLink}
                        </button>
                      </div>
                    </div>

                    {/* Connected Seats Summary */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {seatOrder.map((seatColor) => {
                        const seat = activeRoom.seats[seatColor];
                        const isOccupied = seat.uid !== null;
                        const isMine = seat.uid === authUser.uid;
                        const palette = theme.colors[seat.tokenColor];
                        return (
                          <div
                            key={seatColor}
                            className="rounded-xl px-2.5 py-2 flex items-center gap-2 min-w-0"
                            style={{
                              backgroundColor: theme.appBg,
                              border: isMine
                                ? `2px solid ${palette.main}`
                                : `1px ${isOccupied ? 'solid' : 'dashed'} ${theme.surfaceBorder}`,
                              opacity: isOccupied ? 1 : 0.7,
                            }}
                          >
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: palette.main }}
                            />
                            <span
                              className="text-xs font-semibold truncate"
                              style={{ color: theme.textPrimary }}
                            >
                              {isOccupied ? seat.name : t.seatEmpty}
                            </span>
                            {seat.uid === activeRoom.hostUid && (
                              <Crown
                                className="w-3.5 h-3.5 shrink-0 ml-auto"
                                style={{ color: palette.main }}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Quick Color & Style Picker + Start/Leave Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      {mySeat && (
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1.5">
                            {TOKEN_COLOR_ORDER.map((cOpt) => {
                              const sw = theme.colors[cOpt];
                              const selected = mySeat.tokenColor === cOpt;
                              return (
                                <button
                                  key={cOpt}
                                  type="button"
                                  disabled={waitingActionBusy}
                                  onClick={() =>
                                    void handleWaitingSeatPatch({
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
                                  aria-label={COLOR_LABELS[cOpt][prefs.lang]}
                                >
                                  {selected && (
                                    <Check
                                      className="w-3 h-3 text-white"
                                      strokeWidth={3}
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          <select
                            value={mySeat.tokenStyle}
                            disabled={waitingActionBusy}
                            onChange={(e) =>
                              void handleWaitingSeatPatch({
                                tokenStyle: e.target.value as TokenStyleId,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-60"
                            style={{
                              backgroundColor: theme.appBg,
                              color: theme.textPrimary,
                              border: `1px solid ${theme.surfaceBorder}`,
                            }}
                          >
                            {TOKEN_STYLES.map((st) => (
                              <option key={st.id} value={st.id}>
                                {prefs.lang === 'bn' ? st.nameBn : st.nameEn}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 ml-auto">
                        <button
                          type="button"
                          disabled={waitingActionBusy}
                          onClick={() => void handleWaitingLeaveOrCancel()}
                          className="px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                          style={{
                            backgroundColor: theme.appBg,
                            color: theme.textPrimary,
                            border: `1px solid ${theme.surfaceBorder}`,
                          }}
                        >
                          {isHost ? (
                            <>
                              <Trash2 className="w-3.5 h-3.5" />
                              {t.cancelRoom}
                            </>
                          ) : (
                            t.leaveRoom
                          )}
                        </button>

                        {isHost ? (
                          <button
                            type="button"
                            disabled={!canStart || waitingActionBusy}
                            onClick={() => void handleWaitingStartMatch()}
                            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            style={{
                              backgroundColor: theme.accentBg,
                              color: theme.accentText,
                            }}
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            {t.startOnlineMatch}
                          </button>
                        ) : (
                          <span
                            className="text-xs font-semibold px-2"
                            style={{ color: theme.textMuted }}
                          >
                            {t.waitingPlayers}...
                          </span>
                        )}
                      </div>
                    </div>

                    {isHost && (
                      <div
                        className="text-xs font-medium"
                        style={{ color: theme.textMuted }}
                      >
                        {canStart ? t.tapStartWhenReady : t.needTwoPlayers}
                      </div>
                    )}

                    {waitingRoomError && (
                      <div className="rounded-xl p-2.5 text-xs font-medium bg-red-500/10 text-red-500 border border-red-500/30">
                        {waitingRoomError}
                      </div>
                    )}
                  </div>
                );
              })()}

            <div className="max-w-[620px] lg:max-w-none mx-auto grid grid-cols-2 lg:grid-cols-[auto_minmax(0,620px)_auto] lg:grid-rows-[auto_1fr_auto] justify-center gap-3 sm:gap-4 items-center">
              {/* Only Corner Dice beside each player's home yard */}
              {activePlayersList.map((player) => {
                const isTurn = displayActiveColor === player.color;
                const visualColor = getSeatVisualColor(
                  displayMatch.players,
                  player.color
                );
                const palette = theme.colors[visualColor];
                const shownDiceValue = isTurn
                  ? displayMatch.diceValue ??
                    displayMatch.lastDiceByPlayer?.[player.color] ??
                    null
                  : displayMatch.lastDiceByPlayer?.[player.color] ?? null;

                const cornerPlacement =
                  player.color === 'red'
                    ? 'col-start-1 justify-self-start order-1 lg:order-none lg:col-start-1 lg:row-start-1 lg:justify-self-end lg:self-start'
                    : player.color === 'green'
                      ? 'col-start-2 justify-self-end order-2 lg:order-none lg:col-start-3 lg:row-start-1 lg:justify-self-start lg:self-start'
                      : player.color === 'blue'
                        ? 'col-start-1 justify-self-start order-4 lg:order-none lg:col-start-1 lg:row-start-3 lg:justify-self-end lg:self-end'
                        : 'col-start-2 justify-self-end order-5 lg:order-none lg:col-start-3 lg:row-start-3 lg:justify-self-start lg:self-end';

                return (
                  <div
                    key={player.color}
                    className={`${cornerPlacement} p-1.5 rounded-2xl transition-all duration-200 flex items-center justify-center`}
                    style={{
                      backgroundColor: isTurn ? palette.softBg : theme.surfaceBg,
                      border: isTurn
                        ? `2px solid ${palette.main}`
                        : `1px solid ${theme.surfaceBorder}`,
                      boxShadow: isTurn
                        ? `0 8px 20px -6px ${palette.main}55`
                        : '0 2px 6px rgba(0,0,0,0.06)',
                      opacity: isTurn ? 1 : 0.55,
                      transform: isTurn ? 'scale(1.04)' : 'scale(0.96)',
                    }}
                  >
                    <Dice3D
                      value={shownDiceValue}
                      rolling={isTurn && displayMatch.phase === 'ROLLING'}
                      canRoll={isTurn && canHumanRoll}
                      activeColor={visualColor}
                      diceStyle={prefs.diceStyle}
                      theme={theme}
                      lang={prefs.lang}
                      onRoll={
                        isOnlineRoomView ? handleOnlineRollDice : handleRollDice
                      }
                      size="md"
                    />
                  </div>
                );
              })}

              {/* Center Focal Anchor: Pure 15x15 Ludo Board */}
              <div className="w-full col-span-2 order-3 lg:order-none lg:col-start-2 lg:row-start-1 lg:row-span-3 flex items-center justify-center">
                <LudoBoard
                  theme={theme}
                  tokenStyle={prefs.tokenStyle}
                  players={displayMatch.players}
                  tokens={displayMatch.tokens}
                  activeColor={displayActiveColor}
                  controllingTokenColor={displayControllingTokenColor}
                  legalTokenIds={
                    isOnlineRoomView ? displayLegalTokenIds : legalTokenIds
                  }
                  canSelectToken={canHumanSelectToken}
                  hoppingTokenKey={hoppingTokenKey}
                  fastAnimations={displayMatch.rules.fastAnimations}
                  captureBursts={captureBursts}
                  onSelectToken={
                    isOnlineRoomView ? executeOnlineTokenMove : executeTokenMove
                  }
                />
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <RulesModal
        open={rulesOpen}
        theme={theme}
        lang={prefs.lang}
        onClose={() => setRulesOpen(false)}
      />

      <OfflineHostPairModal
        open={offlinePairModalOpen}
        theme={theme}
        lang={prefs.lang}
        rtcStatus={offlineRtcStatus}
        offerCode={offlineHostOfferCode}
        pairError={offlinePairError}
        onGenerateOffer={handleGenerateOfflineHostOffer}
        onAcceptAnswer={handleAcceptOfflineAnswer}
        onOpenRemoteTab={handleOpenRemoteControllerTab}
        onResetRules={() =>
          handleIncomingOfflineCommand({
            type: 'RESET_RULES',
            id: `reset_${Date.now()}`,
          })
        }
        onClose={() => setOfflinePairModalOpen(false)}
      />

      {displayMatch && !remoteControllerMode && (
        <VictoryModal
          open={victoryOpen}
          match={displayMatch}
          theme={theme}
          lang={prefs.lang}
          canContinueForPlaces={
            !isOnlineRoomView &&
            displayMatch.activeOrder.length - displayMatch.winners.length > 1
          }
          onContinueMatch={handleContinueMatch}
          onPlayAgain={
            isOnlineRoomView
              ? handleBackToLobby
              : isOnlineCpuMatch && onlineCpuConfig
                ? () => {
                    void handleStartOnlineCpu(
                      onlineCpuConfig.cpuCount,
                      onlineCpuConfig.color,
                      onlineCpuConfig.style,
                      onlineCpuConfig.stake
                    );
                  }
                : handleStartMatch
          }
          onBackToLobby={handleBackToLobby}
        />
      )}
    </div>
  );
}
