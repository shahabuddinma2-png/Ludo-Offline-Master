import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowDownToLine,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Coins,
  Cpu,
  Crown,
  Dices,
  ExternalLink,
  Eye,
  Gamepad2,
  MonitorPlay,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { COLOR_LABELS, PLAYER_ORDER } from '../constants/board';
import { ADMIN_BOOTSTRAP_EMAIL } from '../firebase';
import {
  BoardThemeDefinition,
  CoinRequestDoc,
  Language,
  LiveSessionDoc,
  MatchState,
  OnlineRoomDoc,
  PlayerColor,
  RoomAdminControl,
  UserDiceRule,
  UserWalletStats,
  WithdrawRequestDoc,
} from '../types/ludo';
import { COPY, formatNum } from '../utils/i18n';
import {
  adminGrantCoinsToUser,
  adminSetUserBlocked,
  adminUpdateUserDiceRule,
  getTimestampMillis,
  liveSessionToMatchState,
  onlineRoomToMatchState,
  reviewCoinRequest,
  reviewWithdrawRequest,
  subscribeToAllCoinRequests,
  subscribeToAllLiveSessionsForAdmin,
  subscribeToAllRoomsForAdmin,
  subscribeToAllUsersForAdmin,
  subscribeToAllWithdrawRequests,
  updateRoomAdminControl,
} from '../utils/online';
import { LudoBoard } from './LudoBoard';

interface AdminShopPanelProps {
  adminUser: User;
  theme: BoardThemeDefinition;
  lang: Language;
}

type AdminTab = 'users' | 'requests' | 'withdrawals' | 'live';

type LiveGameEntry =
  | {
      key: string;
      kind: 'room';
      room: OnlineRoomDoc;
      matchState: MatchState;
      playerUids: string[];
    }
  | {
      key: string;
      kind: 'cpu';
      session: LiveSessionDoc;
      matchState: MatchState;
      playerUids: string[];
    };

function formatTimestamp(val: unknown, lang: Language): string {
  const ms = getTimestampMillis(val);
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  }
}

function formatTokenStep(step: number, lang: Language): string {
  const t = COPY[lang];
  if (step < 0) return t.tokenStepHomeYard;
  if (step >= 56) return t.tokenStepHomeFinish;
  return `${t.tokenStepTrack} ${formatNum(step, lang)}`;
}

export const AdminShopPanel: React.FC<AdminShopPanelProps> = ({
  adminUser,
  theme,
  lang,
}) => {
  const t = COPY[lang];

  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [searchQuery, setSearchQuery] = useState('');
  const [players, setPlayers] = useState<UserWalletStats[]>([]);
  const [requests, setRequests] = useState<CoinRequestDoc[]>([]);
  const [withdrawRequests, setWithdrawRequests] = useState<WithdrawRequestDoc[]>([]);
  const [liveRooms, setLiveRooms] = useState<OnlineRoomDoc[]>([]);
  const [liveSessions, setLiveSessions] = useState<LiveSessionDoc[]>([]);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const [selectedUserUid, setSelectedUserUid] = useState<string | null>(null);
  const [selectedLiveKey, setSelectedLiveKey] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [grantAmounts, setGrantAmounts] = useState<Record<string, string>>({});
  const [adminError, setAdminError] = useState('');
  const [savedFeedback, setSavedFeedback] = useState('');

  React.useEffect(() => {
    const handleSubError = (err: unknown) => {
      setAdminError(err instanceof Error ? err.message : 'Subscription error');
    };
    const unsubUsers = subscribeToAllUsersForAdmin(setPlayers);
    const unsubCoin = subscribeToAllCoinRequests(setRequests, handleSubError);
    const unsubWithdraw = subscribeToAllWithdrawRequests(
      setWithdrawRequests,
      handleSubError
    );
    const unsubRooms = subscribeToAllRoomsForAdmin(setLiveRooms);
    const unsubSessions = subscribeToAllLiveSessionsForAdmin(setLiveSessions);
    const tickTimer = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => {
      unsubUsers();
      unsubCoin();
      unsubWithdraw();
      unsubRooms();
      unsubSessions();
      window.clearInterval(tickTimer);
    };
  }, []);

  const flashSaved = (msg: string) => {
    setSavedFeedback(msg);
    window.setTimeout(() => setSavedFeedback(''), 2000);
  };

  const isProtectedUser = (p: UserWalletStats) =>
    p.uid === adminUser.uid ||
    p.role === 'admin' ||
    (p.accountHandle ?? '').toLowerCase() ===
      ADMIN_BOOTSTRAP_EMAIL.toLowerCase();

  // Unified live games list (active rooms + online CPU sessions)
  const liveGames: LiveGameEntry[] = useMemo(() => {
    const roomEntries: LiveGameEntry[] = liveRooms
      .filter((r) => r.status === 'playing' || r.status === 'waiting')
      .map((room) => ({
        key: `room:${room.roomCode}`,
        kind: 'room',
        room,
        matchState: onlineRoomToMatchState(room),
        playerUids: room.memberUids,
      }));

    const cpuEntries: LiveGameEntry[] = liveSessions
      .filter((s) => s.status === 'playing')
      .map((session) => ({
        key: `cpu:${session.uid}`,
        kind: 'cpu',
        session,
        matchState: liveSessionToMatchState(session),
        playerUids: [session.uid],
      }));

    return [...roomEntries, ...cpuEntries];
  }, [liveRooms, liveSessions]);

  const playingUidSet = useMemo(() => {
    const set = new Set<string>();
    for (const g of liveGames) {
      if (g.kind === 'room' && g.room.status !== 'playing') continue;
      for (const uid of g.playerUids) {
        set.add(uid);
      }
    }
    return set;
  }, [liveGames]);

  const isUserOnline = (u: UserWalletStats): boolean => {
    if (playingUidSet.has(u.uid)) return true;
    if (u.isOnline !== true) return false;
    const lastSeenMs = getTimestampMillis(u.lastLoginAt ?? u.updatedAt);
    return lastSeenMs > 0 && nowTick - lastSeenMs <= 4 * 60 * 1000;
  };

  // Requested Dashboard KPIs (Total Users, Online Users, Total Coins, Buy Requests, Withdraw Requests)
  const kpis = useMemo(() => {
    const regularUsers = players.filter((p) => !isProtectedUser(p));
    const totalUsers = regularUsers.length;
    const onlineUsersCount = regularUsers.filter((p) => isUserOnline(p)).length;
    const playingOnline = playingUidSet.size;
    const totalCoins = regularUsers.reduce((acc, p) => acc + (p.coins || 0), 0);

    const pendingBuyReqs = requests.filter((r) => r.status === 'pending');
    const pendingBuyCount = pendingBuyReqs.length;
    const pendingBuyUsersCount = new Set(pendingBuyReqs.map((r) => r.uid)).size;

    const pendingWithdrawReqs = withdrawRequests.filter(
      (w) => w.status === 'pending'
    );
    const pendingWithdrawCount = pendingWithdrawReqs.length;
    const pendingWithdrawUsersCount = new Set(
      pendingWithdrawReqs.map((w) => w.uid)
    ).size;

    return {
      totalUsers,
      onlineUsersCount,
      playingOnline,
      totalCoins,
      pendingBuyCount,
      pendingBuyUsersCount,
      pendingWithdrawCount,
      pendingWithdrawUsersCount,
    };
  }, [players, playingUidSet, requests, withdrawRequests, nowTick]);

  const userByUidMap = useMemo(() => {
    const map = new Map<string, UserWalletStats>();
    for (const p of players) {
      map.set(p.uid, p);
    }
    return map;
  }, [players]);

  const pendingCoinByUid = useMemo(() => {
    const map = new Map<string, CoinRequestDoc[]>();
    for (const r of requests) {
      if (r.status !== 'pending') continue;
      const arr = map.get(r.uid) ?? [];
      arr.push(r);
      map.set(r.uid, arr);
    }
    return map;
  }, [requests]);

  const pendingCoinRequests = useMemo(
    () => requests.filter((r) => r.status === 'pending'),
    [requests]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredPlayers = useMemo(() => {
    const regularUsers = players.filter((p) => !isProtectedUser(p));
    const list = !normalizedQuery
      ? [...regularUsers]
      : regularUsers.filter(
          (p) =>
            p.displayName.toLowerCase().includes(normalizedQuery) ||
            (p.accountHandle ?? '').toLowerCase().includes(normalizedQuery) ||
            p.uid.toLowerCase().includes(normalizedQuery)
        );
    list.sort((a, b) => {
      const aScore =
        (playingUidSet.has(a.uid) ? 4 : 0) +
        ((pendingCoinByUid.get(a.uid)?.length ?? 0) > 0 ? 2 : 0) +
        (isUserOnline(a) ? 1 : 0);
      const bScore =
        (playingUidSet.has(b.uid) ? 4 : 0) +
        ((pendingCoinByUid.get(b.uid)?.length ?? 0) > 0 ? 2 : 0) +
        (isUserOnline(b) ? 1 : 0);
      if (aScore !== bScore) return bScore - aScore;
      return (b.coins ?? 0) - (a.coins ?? 0);
    });
    return list;
  }, [players, normalizedQuery, playingUidSet, pendingCoinByUid, nowTick]);

  const filteredRequests = useMemo(() => {
    if (!normalizedQuery) return requests;
    return requests.filter((r) => {
      const ownerHandle = userByUidMap.get(r.uid)?.accountHandle ?? '';
      return (
        r.userName.toLowerCase().includes(normalizedQuery) ||
        ownerHandle.toLowerCase().includes(normalizedQuery) ||
        (r.senderNumber ?? '').toLowerCase().includes(normalizedQuery) ||
        (r.txId ?? '').toLowerCase().includes(normalizedQuery) ||
        (r.note ?? '').toLowerCase().includes(normalizedQuery) ||
        r.uid.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [requests, userByUidMap, normalizedQuery]);

  const filteredWithdrawals = useMemo(() => {
    if (!normalizedQuery) return withdrawRequests;
    return withdrawRequests.filter((w) => {
      const ownerHandle = userByUidMap.get(w.uid)?.accountHandle ?? '';
      return (
        w.userName.toLowerCase().includes(normalizedQuery) ||
        ownerHandle.toLowerCase().includes(normalizedQuery) ||
        (w.accountNumber ?? '').toLowerCase().includes(normalizedQuery) ||
        (w.paymentMethod ?? '').toLowerCase().includes(normalizedQuery) ||
        w.uid.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [withdrawRequests, userByUidMap, normalizedQuery]);

  const selectedUser = useMemo(
    () =>
      selectedUserUid
        ? players.find((p) => p.uid === selectedUserUid) ?? null
        : null,
    [players, selectedUserUid]
  );

  const selectedUserLiveGame = useMemo(() => {
    if (!selectedUserUid) return null;
    return (
      liveGames.find((g) => g.playerUids.includes(selectedUserUid)) ?? null
    );
  }, [liveGames, selectedUserUid]);

  const selectedLiveGame = useMemo(() => {
    if (liveGames.length === 0) return null;
    if (selectedLiveKey) {
      const found = liveGames.find((g) => g.key === selectedLiveKey);
      if (found) return found;
    }
    return liveGames[0];
  }, [liveGames, selectedLiveKey]);

  const handleReviewRequest = async (
    req: CoinRequestDoc,
    decision: 'approved' | 'rejected'
  ) => {
    if (busyId) return;
    setAdminError('');
    setBusyId(`req-${req.id}`);
    try {
      await reviewCoinRequest(adminUser, req, decision, '');
      flashSaved(
        decision === 'approved' ? t.statusApproved : t.statusRejected
      );
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewWithdraw = async (
    wd: WithdrawRequestDoc,
    decision: 'approved' | 'rejected'
  ) => {
    if (busyId) return;
    setAdminError('');
    setBusyId(`wd-${wd.id}`);
    try {
      await reviewWithdrawRequest(adminUser, wd, decision, '');
      flashSaved(
        decision === 'approved' ? t.statusApproved : t.statusRejected
      );
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDirectGrant = async (targetUid: string) => {
    if (busyId) return;
    const raw = grantAmounts[targetUid] ?? '';
    const amount = Math.floor(Number(raw));
    if (!Number.isFinite(amount) || amount === 0) return;
    setAdminError('');
    setBusyId(`grant-${targetUid}`);
    try {
      await adminGrantCoinsToUser(targetUid, amount);
      setGrantAmounts((prev) => ({ ...prev, [targetUid]: '' }));
      flashSaved(t.savedSuccess);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Grant failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleBlock = async (pl: UserWalletStats) => {
    if (busyId || isProtectedUser(pl)) return;
    setAdminError('');
    setBusyId(`block-${pl.uid}`);
    try {
      await adminSetUserBlocked(pl.uid, !pl.isBlocked);
      flashSaved(pl.isBlocked ? t.unblockUserBtn : t.blockUserBtn);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Block failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateUserRule = async (
    targetUser: UserWalletStats,
    patch: Partial<UserDiceRule>,
    activeRoomForUser?: OnlineRoomDoc | null
  ) => {
    if (busyId) return;
    setAdminError('');
    setBusyId(`rule-${targetUser.uid}`);
    try {
      const prevRule = targetUser.diceRule ?? {};
      const nextRule: UserDiceRule = {
        nextDice:
          patch.nextDice !== undefined
            ? patch.nextDice
            : prevRule.nextDice ?? null,
        nextDiceSeq:
          patch.nextDice !== undefined
            ? patch.nextDice === null
              ? prevRule.nextDiceSeq ?? 0
              : Math.max(
                  prevRule.nextDiceSeq ?? 0,
                  targetUser.consumedDiceSeq ?? 0
                ) + 1
            : prevRule.nextDiceSeq ?? 0,
        blockSixes:
          patch.blockSixes !== undefined
            ? patch.blockSixes
            : Boolean(prevRule.blockSixes),
        boostSixes:
          patch.boostSixes !== undefined
            ? patch.boostSixes
            : Boolean(prevRule.boostSixes),
        makeWinner:
          patch.makeWinner !== undefined
            ? patch.makeWinner
            : Boolean(prevRule.makeWinner),
      };

      await adminUpdateUserDiceRule(targetUser.uid, nextRule);

      // Mirror immediately onto active multiplayer room if user is in one
      if (activeRoomForUser) {
        const seatColor = PLAYER_ORDER.find(
          (c) => activeRoomForUser.seats[c]?.uid === targetUser.uid
        );
        if (seatColor) {
          const prevCtrl = activeRoomForUser.adminControl ?? {};
          const nextForced = { ...(prevCtrl.forcedDice ?? {}) };
          if (patch.nextDice === null) {
            delete nextForced[seatColor];
          } else if (typeof patch.nextDice === 'number') {
            nextForced[seatColor] = {
              value: patch.nextDice,
              seq: Math.max(
                prevCtrl.forcedDice?.[seatColor]?.seq ?? 0,
                activeRoomForUser.match.lastControlSeq?.[seatColor] ?? 0
              ) + 1,
            };
          }

          let blockedColors = [...(prevCtrl.blockedSixColors ?? [])];
          let boostedColors = [...(prevCtrl.boostedSixColors ?? [])];
          if (nextRule.blockSixes) {
            if (!blockedColors.includes(seatColor)) blockedColors.push(seatColor);
            boostedColors = boostedColors.filter((c) => c !== seatColor);
          } else {
            blockedColors = blockedColors.filter((c) => c !== seatColor);
          }
          if (nextRule.boostSixes && !nextRule.blockSixes) {
            if (!boostedColors.includes(seatColor)) boostedColors.push(seatColor);
          } else if (!nextRule.boostSixes) {
            boostedColors = boostedColors.filter((c) => c !== seatColor);
          }

          const nextCtrl: RoomAdminControl = {
            forcedDice: nextForced,
            favoredColor: nextRule.makeWinner
              ? seatColor
              : prevCtrl.favoredColor === seatColor
                ? null
                : prevCtrl.favoredColor ?? null,
            winProbabilityBias: nextRule.makeWinner
              ? 100
              : prevCtrl.favoredColor === seatColor
                ? 0
                : prevCtrl.winProbabilityBias ?? 0,
            blockedSixColors: blockedColors,
            boostedSixColors: boostedColors,
          };
          await updateRoomAdminControl(activeRoomForUser.roomCode, nextCtrl);
        }
      }

      flashSaved(t.controlSavedMsg);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Rule update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleRoomSeatControl = async (
    room: OnlineRoomDoc,
    seatColor: PlayerColor,
    action:
      | { type: 'forceDice'; value: number | null }
      | { type: 'sixMode'; mode: 'normal' | 'boost' | 'block' }
      | { type: 'makeWinner' }
      | { type: 'resetAll' }
  ) => {
    if (busyId) return;
    setAdminError('');
    setBusyId(`room-${room.roomCode}-${seatColor}`);
    try {
      const prevCtrl = room.adminControl ?? {};
      const nextForced = { ...(prevCtrl.forcedDice ?? {}) };
      let blockedColors = [...(prevCtrl.blockedSixColors ?? [])];
      let boostedColors = [...(prevCtrl.boostedSixColors ?? [])];
      let favoredColor = prevCtrl.favoredColor ?? null;
      let winProbabilityBias = prevCtrl.winProbabilityBias ?? 0;

      if (action.type === 'forceDice') {
        if (action.value === null) {
          delete nextForced[seatColor];
        } else {
          const seq =
            Math.max(
              nextForced[seatColor]?.seq ?? 0,
              room.match.lastControlSeq?.[seatColor] ?? 0
            ) + 1;
          nextForced[seatColor] = { value: action.value, seq };
        }
      } else if (action.type === 'sixMode') {
        blockedColors = blockedColors.filter((c) => c !== seatColor);
        boostedColors = boostedColors.filter((c) => c !== seatColor);
        if (action.mode === 'block') blockedColors.push(seatColor);
        if (action.mode === 'boost') boostedColors.push(seatColor);
      } else if (action.type === 'makeWinner') {
        favoredColor = seatColor;
        winProbabilityBias = 100;
        blockedColors = blockedColors.filter((c) => c !== seatColor);
      } else if (action.type === 'resetAll') {
        delete nextForced[seatColor];
        blockedColors = blockedColors.filter((c) => c !== seatColor);
        boostedColors = boostedColors.filter((c) => c !== seatColor);
        if (favoredColor === seatColor) {
          favoredColor = null;
          winProbabilityBias = 0;
        }
      }

      await updateRoomAdminControl(room.roomCode, {
        forcedDice: nextForced,
        favoredColor,
        winProbabilityBias,
        blockedSixColors: blockedColors,
        boostedSixColors: boostedColors,
      });

      const seatUid = room.seats[seatColor]?.uid;
      if (seatUid) {
        const seatUser = players.find((p) => p.uid === seatUid);
        if (seatUser) {
          const prevRule = seatUser.diceRule ?? {};
          const nextUserRule: UserDiceRule = {
            nextDice:
              action.type === 'forceDice'
                ? action.value
                : action.type === 'resetAll'
                  ? null
                  : prevRule.nextDice ?? null,
            nextDiceSeq:
              action.type === 'forceDice' && action.value !== null
                ? Math.max(
                    prevRule.nextDiceSeq ?? 0,
                    seatUser.consumedDiceSeq ?? 0
                  ) + 1
                : prevRule.nextDiceSeq ?? 0,
            blockSixes: blockedColors.includes(seatColor),
            boostSixes: boostedColors.includes(seatColor),
            makeWinner: favoredColor === seatColor && winProbabilityBias >= 80,
          };
          await adminUpdateUserDiceRule(seatUid, nextUserRule);
        }
      }

      flashSaved(t.controlSavedMsg);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Room control failed');
    } finally {
      setBusyId(null);
    }
  };

  const renderLiveBoardAndSeatDetails = (entry: LiveGameEntry) => {
    const m = entry.matchState;
    const activeTurnColor = m.activeOrder[m.currentTurnIndex] ?? m.activeOrder[0];
    const isRoom = entry.kind === 'room';
    const room = isRoom ? entry.room : null;

    return (
      <div className="space-y-4">
        {/* Live Match Top Info */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
              style={{
                backgroundColor: isRoom
                  ? 'rgba(16,185,129,0.15)'
                  : 'rgba(14,165,233,0.15)',
                color: isRoom ? '#059669' : '#0284c7',
              }}
            >
              {isRoom ? (
                <Users className="w-3.5 h-3.5" />
              ) : (
                <Cpu className="w-3.5 h-3.5" />
              )}
              {isRoom ? `${t.liveRoomTag} (${entry.room.roomCode})` : t.liveCpuTag}
            </span>

            <span
              className="px-2.5 py-1 rounded-lg text-xs font-semibold"
              style={{
                backgroundColor: theme.appBg,
                color: theme.textPrimary,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              {t.turnsLabel}: {formatNum(m.turnCount, lang)}
            </span>

            {m.diceValue !== null && (
              <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/20 text-amber-600 inline-flex items-center gap-1">
                <Dices className="w-3.5 h-3.5" />
                {t.lastDiceRolledLabel}: {formatNum(m.diceValue, lang)}
              </span>
            )}

            <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/15 text-emerald-600 inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              {t.liveBackendSyncTag}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Real-Time Visual Ludo Board */}
          <div className="lg:col-span-6">
            <div className="max-w-[440px] mx-auto pointer-events-none">
              <LudoBoard
                theme={theme}
                tokenStyle={m.players[0]?.tokenStyle ?? 'classic-pawn'}
                players={m.players}
                tokens={m.tokens}
                activeColor={activeTurnColor}
                controllingTokenColor={activeTurnColor}
                legalTokenIds={[]}
                canSelectToken={false}
                hoppingTokenKey={null}
                fastAnimations={false}
                captureBursts={[]}
                onSelectToken={() => {}}
              />
            </div>
          </div>

          {/* Seat Breakdown + Per-Player Dice & Winner Controls */}
          <div className="lg:col-span-6 space-y-3">
            {m.activeOrder.map((seatColor) => {
              const player = m.players.find((p) => p.color === seatColor);
              if (!player) return null;
              const palette = theme.colors[player.tokenColor ?? seatColor];
              const isTurn = activeTurnColor === seatColor;
              const lastDice =
                isTurn && m.diceValue !== null
                  ? m.diceValue
                  : m.lastDiceByPlayer?.[seatColor] ?? null;

              const seatUid = isRoom
                ? entry.room.seats[seatColor]?.uid
                : player.control === 'human'
                  ? entry.session.uid
                  : null;
              const linkedUser = seatUid
                ? players.find((u) => u.uid === seatUid) ?? null
                : null;

              // Determine current control states for this seat
              const roomForced = room?.adminControl?.forcedDice?.[seatColor];
              const roomConsumedSeq =
                room?.match.lastControlSeq?.[seatColor] ?? 0;
              const hasRoomPendingForce = Boolean(
                roomForced && roomForced.seq > roomConsumedSeq
              );

              const userPendingDice =
                linkedUser?.diceRule?.nextDice &&
                (linkedUser.diceRule.nextDiceSeq ?? 0) >
                  (linkedUser.consumedDiceSeq ?? 0)
                  ? linkedUser.diceRule.nextDice
                  : null;

              const activeForcedVal = hasRoomPendingForce
                ? roomForced!.value
                : userPendingDice;

              const isBlockedSix = room
                ? Boolean(
                    room.adminControl?.blockedSixColors?.includes(seatColor)
                  ) || Boolean(linkedUser?.diceRule?.blockSixes)
                : Boolean(linkedUser?.diceRule?.blockSixes);

              const isBoostedSix = room
                ? Boolean(
                    room.adminControl?.boostedSixColors?.includes(seatColor)
                  ) || Boolean(linkedUser?.diceRule?.boostSixes)
                : Boolean(linkedUser?.diceRule?.boostSixes);

              const isWinnerActive = room
                ? (room.adminControl?.favoredColor === seatColor &&
                    (room.adminControl?.winProbabilityBias ?? 0) >= 80) ||
                  Boolean(linkedUser?.diceRule?.makeWinner)
                : Boolean(linkedUser?.diceRule?.makeWinner);

              return (
                <div
                  key={seatColor}
                  className="rounded-xl p-3.5 space-y-2.5"
                  style={{
                    backgroundColor: theme.appBg,
                    border: isTurn
                      ? `2px solid ${palette.main}`
                      : `1px solid ${theme.surfaceBorder}`,
                  }}
                >
                  {/* Player Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: palette.main }}
                      />
                      {linkedUser ? (
                        <button
                          type="button"
                          onClick={() => setSelectedUserUid(linkedUser.uid)}
                          className="inline-flex items-center gap-1.5 font-bold text-sm truncate cursor-pointer hover:underline text-left"
                          style={{ color: theme.textPrimary }}
                        >
                          <span>{player.name}</span>
                          {linkedUser.accountHandle && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold"
                              style={{
                                backgroundColor: theme.surfaceBg,
                                color: theme.textMuted,
                                border: `1px solid ${theme.surfaceBorder}`,
                              }}
                            >
                              {linkedUser.accountHandle}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span
                          className="font-bold text-sm truncate"
                          style={{ color: theme.textPrimary }}
                        >
                          {player.name}
                        </span>
                      )}
                      <span
                        className="text-xs font-medium"
                        style={{ color: theme.textMuted }}
                      >
                        ({COLOR_LABELS[player.tokenColor ?? seatColor][lang]})
                      </span>
                      {isTurn && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-600">
                          {t.activeTurnBadge}
                        </span>
                      )}
                      {isWinnerActive && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-600 inline-flex items-center gap-1">
                          <Crown className="w-3 h-3" />
                          {t.winnerLockedBadge}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className="px-2 py-0.5 rounded-md text-xs font-bold"
                        style={{
                          backgroundColor: theme.surfaceBg,
                          color: theme.textPrimary,
                          border: `1px solid ${theme.surfaceBorder}`,
                        }}
                      >
                        {t.lastDiceRolledLabel}:{' '}
                        {lastDice !== null ? formatNum(lastDice, lang) : '—'}
                      </span>

                      {linkedUser && !isProtectedUser(linkedUser) && (
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleToggleBlock(linkedUser)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            linkedUser.isBlocked
                              ? 'bg-emerald-500/15 text-emerald-600'
                              : 'bg-red-500/15 text-red-500'
                          }`}
                        >
                          {linkedUser.isBlocked
                            ? t.unblockUserBtn
                            : t.blockUserBtn}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 4 Token Steps */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {m.tokens[seatColor].map((tk) => (
                      <div
                        key={tk.id}
                        className="rounded-lg px-2 py-1 text-center text-[11px] font-semibold"
                        style={{
                          backgroundColor: theme.surfaceBg,
                          color:
                            tk.step >= 56 ? '#059669' : theme.textPrimary,
                          border: `1px solid ${theme.surfaceBorder}`,
                        }}
                      >
                        #{formatNum(tk.id + 1, lang)}: {formatTokenStep(tk.step, lang)}
                      </div>
                    ))}
                  </div>

                  {/* Remote Controls for Human Seats (or Room Seats) */}
                  {(isRoom || linkedUser) && (
                    <div
                      className="pt-2 border-t space-y-2"
                      style={{ borderColor: theme.surfaceBorder }}
                    >
                      {/* Force Dice 1..6 */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="text-[11px] font-bold mr-1"
                          style={{ color: theme.textMuted }}
                        >
                          {t.forceDiceLabel}:
                        </span>
                        {[1, 2, 3, 4, 5, 6].map((val) => {
                          const selected = activeForcedVal === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              disabled={busyId !== null}
                              onClick={() => {
                                if (room) {
                                  void handleRoomSeatControl(room, seatColor, {
                                    type: 'forceDice',
                                    value: val,
                                  });
                                } else if (linkedUser) {
                                  void handleUpdateUserRule(linkedUser, {
                                    nextDice: val,
                                  });
                                }
                              }}
                              className="w-7 h-7 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
                              style={{
                                backgroundColor: selected
                                  ? theme.accentBg
                                  : theme.surfaceBg,
                                color: selected
                                  ? theme.accentText
                                  : theme.textPrimary,
                                border: `1px solid ${theme.surfaceBorder}`,
                              }}
                            >
                              {formatNum(val, lang)}
                            </button>
                          );
                        })}

                        {activeForcedVal !== null && (
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => {
                              if (room) {
                                void handleRoomSeatControl(room, seatColor, {
                                  type: 'forceDice',
                                  value: null,
                                });
                              } else if (linkedUser) {
                                void handleUpdateUserRule(linkedUser, {
                                  nextDice: null,
                                });
                              }
                            }}
                            className="px-2 h-7 rounded-lg text-[11px] font-semibold bg-red-500/15 text-red-500 cursor-pointer"
                          >
                            {t.clearForceDiceBtn}
                          </button>
                        )}
                      </div>

                      {/* 6s Rule + Make Winner Button */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => {
                            if (room) {
                              void handleRoomSeatControl(room, seatColor, {
                                type: 'sixMode',
                                mode: isBoostedSix ? 'normal' : 'boost',
                              });
                            } else if (linkedUser) {
                              void handleUpdateUserRule(linkedUser, {
                                boostSixes: !isBoostedSix,
                                blockSixes: false,
                              });
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            isBoostedSix
                              ? 'bg-emerald-600 text-white'
                              : 'bg-emerald-500/15 text-emerald-600'
                          }`}
                        >
                          {t.sixBoostLabel}
                        </button>

                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => {
                            if (room) {
                              void handleRoomSeatControl(room, seatColor, {
                                type: 'sixMode',
                                mode: isBlockedSix ? 'normal' : 'block',
                              });
                            } else if (linkedUser) {
                              void handleUpdateUserRule(linkedUser, {
                                blockSixes: !isBlockedSix,
                                boostSixes: false,
                              });
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            isBlockedSix
                              ? 'bg-red-600 text-white'
                              : 'bg-red-500/15 text-red-500'
                          }`}
                        >
                          {t.sixBlockLabel}
                        </button>

                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => {
                            if (room) {
                              void handleRoomSeatControl(room, seatColor, {
                                type: isWinnerActive
                                  ? 'resetAll'
                                  : 'makeWinner',
                              });
                            } else if (linkedUser) {
                              void handleUpdateUserRule(linkedUser, {
                                makeWinner: !isWinnerActive,
                                blockSixes: false,
                              });
                            }
                          }}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                            isWinnerActive
                              ? 'bg-amber-500 text-white shadow-sm'
                              : 'bg-amber-500/15 text-amber-600'
                          }`}
                        >
                          <Crown className="w-3 h-3" />
                          {isWinnerActive
                            ? t.winnerLockedBadge
                            : t.makeWinnerBtn}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // ENTERED USER ACCOUNT DETAIL VIEW
  if (selectedUser) {
    const protectedAccount = isProtectedUser(selectedUser);
    const userRule = selectedUser.diceRule ?? {};
    const activeRoomForUser =
      selectedUserLiveGame?.kind === 'room'
        ? selectedUserLiveGame.room
        : null;
    const isPlayingNow = playingUidSet.has(selectedUser.uid);

    const pendingForcedNumber =
      typeof userRule.nextDice === 'number' &&
      (userRule.nextDiceSeq ?? 0) > (selectedUser.consumedDiceSeq ?? 0)
        ? userRule.nextDice
        : null;

    return (
      <div className="space-y-5">
        {/* Top Back Bar + Account Header */}
        <div
          className="rounded-2xl p-5 space-y-4"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedUserUid(null)}
              className="px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: theme.appBg,
                color: theme.textPrimary,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <ArrowLeft className="w-4 h-4" />
              {t.backToListBtn}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
                  isPlayingNow
                    ? 'bg-emerald-500/15 text-emerald-600'
                    : 'bg-slate-500/15 text-slate-500'
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                {isPlayingNow
                  ? t.currentlyPlayingBadge
                  : t.offlineIdleBadge}
              </span>

              {!protectedAccount && (
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleToggleBlock(selectedUser)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    selectedUser.isBlocked
                      ? 'bg-emerald-600 text-white'
                      : 'bg-red-500/15 text-red-500 border border-red-500/30'
                  }`}
                >
                  <Ban className="w-3.5 h-3.5" />
                  {selectedUser.isBlocked
                    ? t.unblockUserBtn
                    : t.blockUserBtn}
                </button>
              )}
            </div>
          </div>

          {/* Account Info Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div
              className="rounded-xl p-3.5 space-y-1"
              style={{
                backgroundColor: theme.appBg,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <div className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                {t.nameLabel}
              </div>
              <div className="font-bold text-base truncate" style={{ color: theme.textPrimary }}>
                {selectedUser.displayName}
              </div>
              <div className="text-[11px] font-mono truncate" style={{ color: theme.textMuted }}>
                {selectedUser.uid}
              </div>
            </div>

            <div
              className="rounded-xl p-3.5 space-y-1"
              style={{
                backgroundColor: theme.appBg,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <div className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                {t.verifiedContactLabel}
              </div>
              <div
                className="font-bold text-sm font-mono truncate flex items-center gap-1.5"
                style={{ color: theme.textPrimary }}
              >
                <UserCheck className="w-4 h-4 text-sky-500 shrink-0" />
                {selectedUser.accountHandle || '—'}
              </div>
              <div className="text-[11px]" style={{ color: theme.textMuted }}>
                {t.lastLoginLabel}: {formatTimestamp(selectedUser.lastLoginAt, lang)}
              </div>
            </div>

            <div
              className="rounded-xl p-3.5 space-y-2"
              style={{
                backgroundColor: theme.appBg,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                  {t.coinsLabel}
                </span>
                <span className="font-bold text-base text-amber-600">
                  {formatNum(selectedUser.coins, lang)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  value={grantAmounts[selectedUser.uid] ?? ''}
                  onChange={(e) =>
                    setGrantAmounts((prev) => ({
                      ...prev,
                      [selectedUser.uid]: e.target.value,
                    }))
                  }
                  placeholder="+500 / -100"
                  className="w-full min-w-0 px-2.5 py-1.5 rounded-lg text-xs font-semibold"
                  style={{
                    backgroundColor: theme.surfaceBg,
                    color: theme.textPrimary,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                />
                <button
                  type="button"
                  disabled={busyId === `grant-${selectedUser.uid}`}
                  onClick={() => void handleDirectGrant(selectedUser.uid)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: theme.accentBg,
                    color: theme.accentText,
                  }}
                >
                  {t.grantCoinsBtn}
                </button>
              </div>
            </div>

            <div
              className="rounded-xl p-3.5 space-y-1"
              style={{
                backgroundColor: theme.appBg,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <div className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                {t.matchStatsSummary}
              </div>
              <div className="font-bold text-base" style={{ color: theme.textPrimary }}>
                {formatNum(selectedUser.matchesPlayed, lang)} /{' '}
                {formatNum(selectedUser.wins, lang)} {t.onlineWinsLabel}
              </div>
              {selectedUser.isBlocked && (
                <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-bold bg-red-500/15 text-red-500">
                  {t.blockedBadge}
                </span>
              )}
            </div>
          </div>
        </div>

        {(adminError || savedFeedback) && (
          <div
            className={`rounded-xl p-3 text-sm font-semibold border ${
              adminError
                ? 'bg-red-500/10 text-red-500 border-red-500/30'
                : 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
            }`}
          >
            {adminError || savedFeedback}
          </div>
        )}

        {/* Remote Dice Rules & Make Winner Control (Works before AND during match!) */}
        <div
          className="rounded-2xl p-5 space-y-4"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-500" />
                <h3
                  className="text-base font-bold"
                  style={{ color: theme.textPrimary }}
                >
                  {t.remoteControlTitle}
                </h3>
              </div>
              <p className="text-xs" style={{ color: theme.textMuted }}>
                {t.remoteControlHint}
              </p>
            </div>

            <button
              type="button"
              disabled={busyId !== null}
              onClick={() =>
                void handleUpdateUserRule(
                  selectedUser,
                  {
                    nextDice: null,
                    blockSixes: false,
                    boostSixes: false,
                    makeWinner: false,
                  },
                  activeRoomForUser
                )
              }
              className="px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: theme.appBg,
                color: theme.textPrimary,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.resetFairPlayBtn}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* 1. Exact Next Dice 1..6 */}
            <div
              className="rounded-xl p-4 space-y-2.5"
              style={{
                backgroundColor: theme.appBg,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold" style={{ color: theme.textPrimary }}>
                  {t.presetNextDiceLabel}
                </span>
                {pendingForcedNumber !== null && (
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/20 text-amber-600">
                    Next: {formatNum(pendingForcedNumber, lang)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[1, 2, 3, 4, 5, 6].map((val) => {
                  const selected = pendingForcedNumber === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        void handleUpdateUserRule(
                          selectedUser,
                          { nextDice: val },
                          activeRoomForUser
                        )
                      }
                      className="w-9 h-9 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50"
                      style={{
                        backgroundColor: selected
                          ? theme.accentBg
                          : theme.surfaceBg,
                        color: selected ? theme.accentText : theme.textPrimary,
                        border: `1px solid ${theme.surfaceBorder}`,
                      }}
                    >
                      {formatNum(val, lang)}
                    </button>
                  );
                })}
                {pendingForcedNumber !== null && (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() =>
                      void handleUpdateUserRule(
                        selectedUser,
                        { nextDice: null },
                        activeRoomForUser
                      )
                    }
                    className="px-2.5 h-9 rounded-xl text-xs font-bold bg-red-500/15 text-red-500 cursor-pointer"
                  >
                    {t.clearForceDiceBtn}
                  </button>
                )}
              </div>
            </div>

            {/* 2. Sixes Control (Normal / Allow-Boost 6s / Block 6s) */}
            <div
              className="rounded-xl p-4 space-y-2.5"
              style={{
                backgroundColor: theme.appBg,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <div className="text-xs font-bold" style={{ color: theme.textPrimary }}>
                {t.sixesRuleLabel}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() =>
                    void handleUpdateUserRule(
                      selectedUser,
                      { blockSixes: false, boostSixes: false },
                      activeRoomForUser
                    )
                  }
                  className="px-3 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  style={{
                    backgroundColor:
                      !userRule.blockSixes && !userRule.boostSixes
                        ? theme.accentBg
                        : theme.surfaceBg,
                    color:
                      !userRule.blockSixes && !userRule.boostSixes
                        ? theme.accentText
                        : theme.textPrimary,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                >
                  {t.sixNormalLabel}
                </button>

                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() =>
                    void handleUpdateUserRule(
                      selectedUser,
                      { boostSixes: true, blockSixes: false },
                      activeRoomForUser
                    )
                  }
                  className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                    userRule.boostSixes
                      ? 'bg-emerald-600 text-white'
                      : 'bg-emerald-500/15 text-emerald-600'
                  }`}
                >
                  {t.sixBoostLabel}
                </button>

                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() =>
                    void handleUpdateUserRule(
                      selectedUser,
                      { blockSixes: true, boostSixes: false },
                      activeRoomForUser
                    )
                  }
                  className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                    userRule.blockSixes
                      ? 'bg-red-600 text-white'
                      : 'bg-red-500/15 text-red-500'
                  }`}
                >
                  {t.sixBlockLabel}
                </button>
              </div>
            </div>

            {/* 3. Make Winner Button */}
            <div
              className="rounded-xl p-4 space-y-2.5 flex flex-col justify-between"
              style={{
                backgroundColor: theme.appBg,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <div className="text-xs font-bold" style={{ color: theme.textPrimary }}>
                {t.winnerOverrideLabel}
              </div>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() =>
                  void handleUpdateUserRule(
                    selectedUser,
                    {
                      makeWinner: !userRule.makeWinner,
                      blockSixes: false,
                    },
                    activeRoomForUser
                  )
                }
                className={`w-full py-3 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-md transition-all ${
                  userRule.makeWinner
                    ? 'bg-amber-500 text-white'
                    : 'bg-amber-500/15 text-amber-600 border border-amber-500/40'
                }`}
              >
                <Crown className="w-4 h-4" />
                {userRule.makeWinner ? t.winnerLockedBadge : t.makeWinnerBtn}
              </button>
            </div>
          </div>
        </div>

        {/* Real-Time Live Board View for this User */}
        <div
          className="rounded-2xl p-5 space-y-4"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MonitorPlay className="w-5 h-5 text-emerald-500" />
              <h3 className="text-base font-bold" style={{ color: theme.textPrimary }}>
                {t.liveBoardPreviewTitle}
              </h3>
            </div>
            {selectedUserLiveGame && (
              <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/15 text-emerald-600 inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {t.liveBackendSyncTag}
              </span>
            )}
          </div>

          {selectedUserLiveGame ? (
            renderLiveBoardAndSeatDetails(selectedUserLiveGame)
          ) : (
            <div
              className="rounded-xl p-5 text-center text-sm"
              style={{
                backgroundColor: theme.appBg,
                color: theme.textMuted,
                border: `1px dashed ${theme.surfaceBorder}`,
              }}
            >
              {t.notPlayingLiveMsg}
            </div>
          )}
        </div>

        {/* User's Coin Purchase & Withdraw Requests */}
        {(() => {
          const userBuyReqs = requests.filter((r) => r.uid === selectedUser.uid);
          const userWdReqs = withdrawRequests.filter(
            (w) => w.uid === selectedUser.uid
          );
          if (userBuyReqs.length === 0 && userWdReqs.length === 0) return null;
          return (
            <div
              className="rounded-2xl p-5 space-y-3"
              style={{
                backgroundColor: theme.surfaceBg,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            >
              <div className="flex items-center gap-2">
                <Coins className="w-5 h-5 text-amber-500" />
                <h3 className="text-base font-bold" style={{ color: theme.textPrimary }}>
                  {t.userRequestsHistoryTitle}
                </h3>
              </div>

              <div className="space-y-2.5">
                {userBuyReqs.map((req) => {
                  const isPending = req.status === 'pending';
                  const statusText =
                    req.status === 'pending'
                      ? t.statusPending
                      : req.status === 'approved'
                        ? t.statusApproved
                        : t.statusRejected;
                  return (
                    <div
                      key={req.id}
                      className="rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{
                        backgroundColor: theme.appBg,
                        border: `1px solid ${theme.surfaceBorder}`,
                      }}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-500/15 text-amber-600">
                            <Coins className="w-3 h-3" />
                            {t.coinBuyTypeBadge} · +{formatNum(req.amount, lang)} {t.coinsLabel}
                          </span>
                          {req.paymentMethod && (
                            <span
                              className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase"
                              style={{
                                backgroundColor: theme.surfaceBg,
                                color: theme.textPrimary,
                                border: `1px solid ${theme.surfaceBorder}`,
                              }}
                            >
                              {req.paymentMethod}
                            </span>
                          )}
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                              req.status === 'approved'
                                ? 'bg-emerald-500/15 text-emerald-600'
                                : req.status === 'rejected'
                                  ? 'bg-red-500/15 text-red-500'
                                  : 'bg-sky-500/15 text-sky-600'
                            }`}
                          >
                            {statusText}
                          </span>
                        </div>
                        {(req.senderNumber || req.txId || req.note) && (
                          <div className="text-xs flex flex-wrap gap-x-3" style={{ color: theme.textMuted }}>
                            {req.senderNumber && (
                              <span>
                                {t.senderNumberLabel}: <strong style={{ color: theme.textPrimary }}>{req.senderNumber}</strong>
                              </span>
                            )}
                            {req.txId && (
                              <span>
                                TxID: <strong className="font-mono" style={{ color: theme.textPrimary }}>{req.txId}</strong>
                              </span>
                            )}
                            {req.note && <span>{req.note}</span>}
                          </div>
                        )}
                      </div>
                      {isPending && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === `req-${req.id}`}
                            onClick={() => void handleReviewRequest(req, 'approved')}
                            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 bg-emerald-600 text-white"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {t.approveAddBtn}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === `req-${req.id}`}
                            onClick={() => void handleReviewRequest(req, 'rejected')}
                            className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 bg-red-500/15 text-red-500"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            {t.confirmCancelReqBtn}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {userWdReqs.map((wd) => {
                  const isPending = wd.status === 'pending';
                  const statusText =
                    wd.status === 'pending'
                      ? t.statusPending
                      : wd.status === 'approved'
                        ? t.statusApproved
                        : t.statusRejected;
                  return (
                    <div
                      key={wd.id}
                      className="rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{
                        backgroundColor: theme.appBg,
                        border: `1px solid ${theme.surfaceBorder}`,
                      }}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-rose-500/15 text-rose-600">
                            <ArrowDownToLine className="w-3 h-3" />
                            {t.cashOutTypeBadge} · {formatNum(wd.amount, lang)} {t.coinsLabel}
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase"
                            style={{
                              backgroundColor: theme.surfaceBg,
                              color: theme.textPrimary,
                              border: `1px solid ${theme.surfaceBorder}`,
                            }}
                          >
                            {wd.paymentMethod} · {wd.accountNumber}
                          </span>
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                              wd.status === 'approved'
                                ? 'bg-emerald-500/15 text-emerald-600'
                                : wd.status === 'rejected'
                                  ? 'bg-red-500/15 text-red-500'
                                  : 'bg-sky-500/15 text-sky-600'
                            }`}
                          >
                            {statusText}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono truncate" style={{ color: theme.textMuted }}>
                          {formatTimestamp(wd.createdAt, lang)}
                        </div>
                      </div>
                      {isPending && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === `wd-${wd.id}`}
                            onClick={() => void handleReviewWithdraw(wd, 'approved')}
                            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 bg-emerald-600 text-white"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {t.approvePaidBtn}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === `wd-${wd.id}`}
                            onClick={() => void handleReviewWithdraw(wd, 'rejected')}
                            className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 bg-red-500/15 text-red-500"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            {t.rejectRefundBtn}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  // MAIN ADMIN PANEL VIEW (5 KPIs + Search + 4 Tabs)
  const tabs: Array<{
    id: AdminTab;
    label: string;
    badge?: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'users',
      label: t.tabUserListCoins,
      badge: kpis.totalUsers,
      icon: <Users className="w-4 h-4" />,
    },
    {
      id: 'requests',
      label: t.tabCoinRequests,
      badge: kpis.pendingBuyCount > 0 ? kpis.pendingBuyCount : undefined,
      icon: <Coins className="w-4 h-4" />,
    },
    {
      id: 'withdrawals',
      label: t.tabWithdrawRequests,
      badge:
        kpis.pendingWithdrawCount > 0 ? kpis.pendingWithdrawCount : undefined,
      icon: <ArrowDownToLine className="w-4 h-4" />,
    },
    {
      id: 'live',
      label: t.tabLiveScreen,
      badge: liveGames.length > 0 ? liveGames.length : undefined,
      icon: <MonitorPlay className="w-4 h-4" />,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header + 5 Requested KPI Cards + Search + 4 Tabs */}
      <div
        className="rounded-2xl p-5 space-y-4"
        style={{
          backgroundColor: theme.surfaceBg,
          border: `1px solid ${theme.surfaceBorder}`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5" style={{ color: theme.accentBg }} />
            <h2
              className="text-lg sm:text-xl font-bold"
              style={{ color: theme.textPrimary }}
            >
              {t.adminControlTitle}
            </h2>
          </div>
          {savedFeedback && (
            <span className="px-3 py-1 rounded-lg text-xs font-bold bg-emerald-500/15 text-emerald-600">
              {savedFeedback}
            </span>
          )}
        </div>

        {/* 5 Requested KPIs (Clickable Quick Navigation) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className="rounded-xl p-3.5 flex items-center gap-3 text-left cursor-pointer transition-all hover:opacity-90"
            style={{
              backgroundColor: theme.appBg,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-sky-500/15 text-sky-500 shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium truncate" style={{ color: theme.textMuted }}>
                {t.statTotalUsers}
              </div>
              <div className="text-lg font-bold" style={{ color: theme.textPrimary }}>
                {formatNum(kpis.totalUsers, lang)}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('live')}
            className="rounded-xl p-3.5 flex items-center gap-3 text-left cursor-pointer transition-all hover:opacity-90"
            style={{
              backgroundColor: theme.appBg,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-emerald-500/15 text-emerald-500 shrink-0">
              <Gamepad2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium truncate" style={{ color: theme.textMuted }}>
                {t.statUsersOnlineNow}
              </div>
              <div className="text-lg font-bold text-emerald-600">
                {formatNum(kpis.onlineUsersCount, lang)}
              </div>
              {kpis.playingOnline > 0 && (
                <div className="text-[10px] font-semibold truncate" style={{ color: theme.textMuted }}>
                  {t.statPlayingOnline}: {formatNum(kpis.playingOnline, lang)}
                </div>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className="rounded-xl p-3.5 flex items-center gap-3 text-left cursor-pointer transition-all hover:opacity-90"
            style={{
              backgroundColor: theme.appBg,
              border: `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-amber-500/15 text-amber-500 shrink-0">
              <Coins className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium truncate" style={{ color: theme.textMuted }}>
                {t.statTotalCoins}
              </div>
              <div className="text-lg font-bold text-amber-600">
                {formatNum(kpis.totalCoins, lang)}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className="rounded-xl p-3.5 flex items-center gap-3 text-left cursor-pointer transition-all hover:opacity-90"
            style={{
              backgroundColor: theme.appBg,
              border:
                kpis.pendingBuyCount > 0
                  ? '2px solid #f59e0b'
                  : `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-indigo-500/15 text-indigo-500 shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium truncate" style={{ color: theme.textMuted }}>
                {t.statPendingRequests}
              </div>
              <div className="text-lg font-bold text-amber-600">
                {formatNum(kpis.pendingBuyCount, lang)}
              </div>
              <div className="text-[10px] font-semibold truncate" style={{ color: theme.textMuted }}>
                {formatNum(kpis.pendingBuyUsersCount, lang)} {t.uniqueUsersUnit}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('withdrawals')}
            className="rounded-xl p-3.5 flex items-center gap-3 col-span-2 sm:col-span-1 text-left cursor-pointer transition-all hover:opacity-90"
            style={{
              backgroundColor: theme.appBg,
              border:
                kpis.pendingWithdrawCount > 0
                  ? '2px solid #f43f5e'
                  : `1px solid ${theme.surfaceBorder}`,
            }}
          >
            <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-rose-500/15 text-rose-500 shrink-0">
              <ArrowDownToLine className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium truncate" style={{ color: theme.textMuted }}>
                {t.statPendingWithdrawReqs}
              </div>
              <div className="text-lg font-bold text-rose-500">
                {formatNum(kpis.pendingWithdrawCount, lang)}
              </div>
              <div className="text-[10px] font-semibold truncate" style={{ color: theme.textMuted }}>
                {formatNum(kpis.pendingWithdrawUsersCount, lang)} {t.uniqueUsersUnit}
              </div>
            </div>
          </button>
        </div>

        {/* Search & Verification by Phone / Email / Name */}
        <div className="space-y-3">
          <div className="relative">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
              style={{ color: theme.textMuted }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchVerifyPlaceholder}
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-xs sm:text-sm focus:outline-none"
              style={{
                backgroundColor: theme.appBg,
                color: theme.textPrimary,
                border: `1px solid ${theme.surfaceBorder}`,
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tabs.map((tb) => {
              const selected = activeTab === tb.id;
              return (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setActiveTab(tb.id)}
                  className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                  style={{
                    backgroundColor: selected ? theme.accentBg : theme.appBg,
                    color: selected ? theme.accentText : theme.textPrimary,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                >
                  {tb.icon}
                  <span>{tb.label}</span>
                  {tb.badge !== undefined && (
                    <span
                      className="px-1.5 py-0.5 rounded-md text-[10px] font-bold"
                      style={{
                        backgroundColor: selected
                          ? 'rgba(255,255,255,0.22)'
                          : 'rgba(245,158,11,0.18)',
                        color: selected ? theme.accentText : '#d97706',
                      }}
                    >
                      {formatNum(tb.badge, lang)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {adminError && (
        <div className="rounded-xl p-3 text-sm font-medium bg-red-500/10 text-red-500 border border-red-500/30">
          {adminError}
        </div>
      )}

      {/* INLINE PENDING COIN REQUESTS BANNER ON MAIN ADMIN VIEW (NEVER MISSED!) */}
      {activeTab === 'users' && pendingCoinRequests.length > 0 && (
        <div
          className="rounded-2xl p-5 space-y-3"
          style={{
            backgroundColor: theme.surfaceBg,
            border: '2px solid rgba(245, 158, 11, 0.55)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Coins className="w-5 h-5 text-amber-500" />
              <h3 className="text-base font-bold" style={{ color: theme.textPrimary }}>
                {t.pendingCoinAlertTitle} ({formatNum(pendingCoinRequests.length, lang)})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className="px-3 py-1 rounded-lg text-xs font-bold cursor-pointer bg-amber-500/15 text-amber-600"
            >
              {t.tabCoinRequests}
            </button>
          </div>

          <div className="space-y-2.5">
            {pendingCoinRequests.map((req) => {
              const reqUser = userByUidMap.get(req.uid);
              return (
                <div
                  key={`quick-${req.id}`}
                  className="rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  style={{
                    backgroundColor: theme.appBg,
                    border: `1px solid ${theme.surfaceBorder}`,
                  }}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setSelectedUserUid(req.uid)}
                        className="font-bold text-sm truncate cursor-pointer hover:underline text-left"
                        style={{ color: theme.textPrimary }}
                      >
                        {req.userName}
                      </button>
                      {reqUser?.accountHandle && (
                        <button
                          type="button"
                          onClick={() => setSelectedUserUid(req.uid)}
                          className="px-2 py-0.5 rounded-md text-xs font-mono font-semibold cursor-pointer"
                          style={{
                            backgroundColor: theme.surfaceBg,
                            color: theme.textPrimary,
                            border: `1px solid ${theme.surfaceBorder}`,
                          }}
                        >
                          {reqUser.accountHandle}
                        </button>
                      )}
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-500/15 text-amber-600">
                        <Coins className="w-3 h-3" />
                        +{formatNum(req.amount, lang)} {t.coinsLabel}
                      </span>
                      {req.paymentMethod && (
                        <span
                          className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase"
                          style={{
                            backgroundColor: theme.surfaceBg,
                            color: theme.textPrimary,
                            border: `1px solid ${theme.surfaceBorder}`,
                          }}
                        >
                          {req.paymentMethod}
                        </span>
                      )}
                    </div>

                    <div className="text-xs flex flex-wrap gap-x-3 gap-y-0.5" style={{ color: theme.textMuted }}>
                      {reqUser && (
                        <span>
                          {t.currentBalanceShort}:{' '}
                          <strong style={{ color: theme.textPrimary }}>
                            {formatNum(reqUser.coins, lang)}
                          </strong>
                        </span>
                      )}
                      {req.senderNumber && (
                        <span>
                          {t.senderNumberLabel}:{' '}
                          <strong style={{ color: theme.textPrimary }}>
                            {req.senderNumber}
                          </strong>
                        </span>
                      )}
                      {req.txId && (
                        <span>
                          TxID:{' '}
                          <strong className="font-mono" style={{ color: theme.textPrimary }}>
                            {req.txId}
                          </strong>
                        </span>
                      )}
                      {req.note && <span>{req.note}</span>}
                      <span>· {formatTimestamp(req.createdAt, lang)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === `req-${req.id}`}
                      onClick={() => void handleReviewRequest(req, 'approved')}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 bg-emerald-600 text-white"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t.approveAddBtn}
                    </button>

                    <button
                      type="button"
                      disabled={busyId === `req-${req.id}`}
                      onClick={() => void handleReviewRequest(req, 'rejected')}
                      className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 bg-red-500/15 text-red-500"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      {t.confirmCancelReqBtn}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 1: USER LIST & COINS, ONLINE STATUS, BLOCK/UNBLOCK, ENTER ACCOUNT */}
      {activeTab === 'users' && (
        <div
          className="rounded-2xl p-5 space-y-3"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          {/* User List Summary Strip */}
          <div
            className="rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold"
            style={{
              backgroundColor: theme.appBg,
              border: `1px solid ${theme.surfaceBorder}`,
              color: theme.textMuted,
            }}
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                {t.statTotalUsers}:{' '}
                <strong style={{ color: theme.textPrimary }}>
                  {formatNum(kpis.totalUsers, lang)}
                </strong>
              </span>
              <span>
                {t.statUsersOnlineNow}:{' '}
                <strong className="text-emerald-600">
                  {formatNum(kpis.onlineUsersCount, lang)}
                </strong>
              </span>
              <span>
                {t.statTotalCoins}:{' '}
                <strong className="text-amber-600">
                  {formatNum(kpis.totalCoins, lang)}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-[11px] font-medium" style={{ color: theme.textMuted }}>
                {t.clickAccountLiveHint}
              </span>
              <span>
                {formatNum(filteredPlayers.length, lang)} {t.uniqueUsersUnit}
              </span>
            </div>
          </div>

          {filteredPlayers.length === 0 ? (
            <p className="text-sm py-4 text-center" style={{ color: theme.textMuted }}>
              {normalizedQuery ? t.verifyNoMatch : t.noUsersYet}
            </p>
          ) : (
            <div className="space-y-3">
              {filteredPlayers.map((pl) => {
                const protectedAccount = isProtectedUser(pl);
                const isLiveNow = playingUidSet.has(pl.uid);
                const isOnlineNow = isUserOnline(pl);
                const userPendingReqs = pendingCoinByUid.get(pl.uid) ?? [];
                const hasRule = Boolean(
                  pl.diceRule?.makeWinner ||
                    pl.diceRule?.blockSixes ||
                    pl.diceRule?.boostSixes ||
                    (pl.diceRule?.nextDice &&
                      (pl.diceRule.nextDiceSeq ?? 0) >
                        (pl.consumedDiceSeq ?? 0))
                );

                return (
                  <div
                    key={pl.uid}
                    className="rounded-xl p-4 space-y-3"
                    style={{
                      backgroundColor: theme.appBg,
                      border: `1px solid ${theme.surfaceBorder}`,
                    }}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedUserUid(pl.uid)}
                        className="min-w-0 flex-1 text-left space-y-1.5 rounded-lg p-1.5 -m-1.5 cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="font-bold text-sm truncate underline-offset-2 hover:underline"
                            style={{ color: theme.textPrimary }}
                          >
                            {pl.displayName}
                          </span>

                          {pl.accountHandle && (
                            <span
                              className="px-2 py-0.5 rounded-md text-xs font-mono font-semibold"
                              style={{
                                backgroundColor: theme.surfaceBg,
                                color: theme.textPrimary,
                                border: `1px solid ${theme.surfaceBorder}`,
                              }}
                            >
                              {pl.accountHandle}
                            </span>
                          )}

                          {isLiveNow ? (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/15 text-emerald-600 inline-flex items-center gap-1">
                              <Gamepad2 className="w-3 h-3" />
                              {t.currentlyPlayingBadge}
                            </span>
                          ) : isOnlineNow ? (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/15 text-emerald-600 inline-flex items-center gap-1">
                              <span className="w-2 h-2 rounded-full bg-emerald-500" />
                              {t.onlineNowBadge}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-500/10 text-slate-500">
                              {t.offlineStatusBadge}
                            </span>
                          )}

                          {pl.isBlocked && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-red-500/15 text-red-500">
                              {t.blockedBadge}
                            </span>
                          )}

                          {pl.diceRule?.makeWinner && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/20 text-amber-600 inline-flex items-center gap-1">
                              <Crown className="w-3 h-3" />
                              {t.winnerLockedBadge}
                            </span>
                          )}

                          {hasRule && !pl.diceRule?.makeWinner && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-500/15 text-indigo-500">
                              <Dices className="w-3 h-3 inline mr-1" />
                              Rule Active
                            </span>
                          )}
                        </div>

                        <div className="text-xs flex flex-wrap items-center gap-x-3 gap-y-1" style={{ color: theme.textMuted }}>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 font-bold">
                            <Coins className="w-3.5 h-3.5" />
                            {t.coinsLabel}: {formatNum(pl.coins, lang)}
                          </span>
                          <span>
                            {t.matchesPlayed}: {formatNum(pl.matchesPlayed, lang)} ·{' '}
                            {t.onlineWinsLabel}: {formatNum(pl.wins, lang)}
                          </span>
                          <span>
                            · {t.lastLoginLabel}: {formatTimestamp(pl.lastLoginAt ?? pl.updatedAt, lang)}
                          </span>
                        </div>
                      </button>

                      {/* Quick Actions: Add Coins, Block/Unblock, Enter Account */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            value={grantAmounts[pl.uid] ?? ''}
                            onChange={(e) =>
                              setGrantAmounts((prev) => ({
                                ...prev,
                                [pl.uid]: e.target.value,
                              }))
                            }
                            placeholder="+500"
                            className="w-24 px-2.5 py-1.5 rounded-lg text-xs font-semibold"
                            style={{
                              backgroundColor: theme.surfaceBg,
                              color: theme.textPrimary,
                              border: `1px solid ${theme.surfaceBorder}`,
                            }}
                          />
                          <button
                            type="button"
                            disabled={busyId === `grant-${pl.uid}`}
                            onClick={() => void handleDirectGrant(pl.uid)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                            style={{
                              backgroundColor: theme.accentBg,
                              color: theme.accentText,
                            }}
                          >
                            {t.grantCoinsBtn}
                          </button>
                        </div>

                        {!protectedAccount && (
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => void handleToggleBlock(pl)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                              pl.isBlocked
                                ? 'bg-emerald-500/15 text-emerald-600'
                                : 'bg-red-500/15 text-red-500'
                            }`}
                          >
                            <Ban className="w-3.5 h-3.5" />
                            {pl.isBlocked
                              ? t.unblockUserBtn
                              : t.blockUserBtn}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setSelectedUserUid(pl.uid)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer bg-sky-600 text-white"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {t.enterAccountBtn}
                        </button>
                      </div>
                    </div>

                    {userPendingReqs.length > 0 && (
                      <div
                        className="pt-2.5 border-t space-y-2"
                        style={{ borderColor: theme.surfaceBorder }}
                      >
                        {userPendingReqs.map((req) => (
                          <div
                            key={`u-req-${req.id}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2"
                            style={{
                              backgroundColor: theme.surfaceBg,
                              border: '1px solid rgba(245, 158, 11, 0.45)',
                            }}
                          >
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="inline-flex items-center gap-1 font-bold text-amber-600">
                                <Coins className="w-3.5 h-3.5" />
                                +{formatNum(req.amount, lang)} {t.coinsLabel}
                              </span>
                              {req.paymentMethod && (
                                <span className="uppercase font-bold text-[11px]" style={{ color: theme.textPrimary }}>
                                  {req.paymentMethod}
                                </span>
                              )}
                              {req.senderNumber && (
                                <span style={{ color: theme.textMuted }}>
                                  ({req.senderNumber})
                                </span>
                              )}
                              {req.txId && (
                                <span className="font-mono" style={{ color: theme.textMuted }}>
                                  TxID: {req.txId}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === `req-${req.id}`}
                                onClick={() => void handleReviewRequest(req, 'approved')}
                                className="px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60 bg-emerald-600 text-white"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                {t.approveAddBtn}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === `req-${req.id}`}
                                onClick={() => void handleReviewRequest(req, 'rejected')}
                                className="px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60 bg-red-500/15 text-red-500"
                              >
                                <XCircle className="w-3 h-3" />
                                {t.confirmCancelReqBtn}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: COIN REQUESTS APPROVAL & CANCEL */}
      {activeTab === 'requests' && (
        <div
          className="rounded-2xl p-5 space-y-3"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap pb-1">
            <div className="flex items-center gap-2">
              <Coins className="w-5 h-5 text-amber-500" />
              <h3 className="text-base font-bold" style={{ color: theme.textPrimary }}>
                {t.coinReqSectionTitle}
              </h3>
            </div>
            <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-amber-500/15 text-amber-600">
              {t.coinBuyTypeBadge} · {formatNum(filteredRequests.length, lang)}
            </span>
          </div>
          {filteredRequests.length === 0 ? (
            <p className="text-sm py-4 text-center" style={{ color: theme.textMuted }}>
              {t.noCoinRequests}
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredRequests.map((req) => {
                const isPending = req.status === 'pending';
                const reqUser = userByUidMap.get(req.uid);
                const statusText =
                  req.status === 'pending'
                    ? t.statusPending
                    : req.status === 'approved'
                      ? t.statusApproved
                      : t.statusRejected;

                return (
                  <div
                    key={req.id}
                    className="rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{
                      backgroundColor: theme.appBg,
                      border: `1px solid ${theme.surfaceBorder}`,
                    }}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setSelectedUserUid(req.uid)}
                          className="font-bold text-sm truncate cursor-pointer hover:underline text-left"
                          style={{ color: theme.textPrimary }}
                        >
                          {req.userName}
                        </button>
                        {reqUser?.accountHandle && (
                          <button
                            type="button"
                            onClick={() => setSelectedUserUid(req.uid)}
                            className="px-2 py-0.5 rounded-md text-xs font-mono font-semibold cursor-pointer"
                            style={{
                              backgroundColor: theme.surfaceBg,
                              color: theme.textPrimary,
                              border: `1px solid ${theme.surfaceBorder}`,
                            }}
                          >
                            {reqUser.accountHandle}
                          </button>
                        )}
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-500/15 text-amber-600">
                          <Coins className="w-3 h-3" />
                          {t.coinBuyTypeBadge} · +{formatNum(req.amount, lang)} {t.coinsLabel}
                        </span>
                        {req.paymentMethod && (
                          <span
                            className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase"
                            style={{
                              backgroundColor: theme.surfaceBg,
                              color: theme.textPrimary,
                              border: `1px solid ${theme.surfaceBorder}`,
                            }}
                          >
                            {req.paymentMethod}
                          </span>
                        )}
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                            req.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-600'
                              : req.status === 'rejected'
                                ? 'bg-red-500/15 text-red-500'
                                : 'bg-sky-500/15 text-sky-600'
                          }`}
                        >
                          {statusText}
                        </span>
                      </div>

                      <div className="text-xs flex flex-wrap gap-x-3 gap-y-0.5" style={{ color: theme.textMuted }}>
                        {reqUser && (
                          <span>
                            {t.currentBalanceShort}:{' '}
                            <strong style={{ color: theme.textPrimary }}>
                              {formatNum(reqUser.coins, lang)}
                            </strong>
                          </span>
                        )}
                        {req.senderNumber && (
                          <span>
                            {t.senderNumberLabel}:{' '}
                            <strong style={{ color: theme.textPrimary }}>
                              {req.senderNumber}
                            </strong>
                          </span>
                        )}
                        {req.txId && (
                          <span>
                            TxID:{' '}
                            <strong className="font-mono" style={{ color: theme.textPrimary }}>
                              {req.txId}
                            </strong>
                          </span>
                        )}
                        {req.note && <span>{req.note}</span>}
                      </div>

                      {req.screenshotUrl && /^https?:\/\//i.test(req.screenshotUrl) && (
                        <a
                          href={req.screenshotUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-500 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          {t.viewScreenshotBtn}
                        </a>
                      )}

                      <div className="text-[11px] font-mono truncate" style={{ color: theme.textMuted }}>
                        {formatTimestamp(req.createdAt, lang)}
                      </div>
                    </div>

                    {isPending && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === `req-${req.id}`}
                          onClick={() => void handleReviewRequest(req, 'approved')}
                          className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 bg-emerald-600 text-white"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t.approveAddBtn}
                        </button>

                        <button
                          type="button"
                          disabled={busyId === `req-${req.id}`}
                          onClick={() => void handleReviewRequest(req, 'rejected')}
                          className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 bg-red-500/15 text-red-500"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {t.confirmCancelReqBtn}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: BALANCE WITHDRAW REQUESTS APPROVAL & REFUND */}
      {activeTab === 'withdrawals' && (
        <div
          className="rounded-2xl p-5 space-y-3"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap pb-1">
            <div className="flex items-center gap-2">
              <ArrowDownToLine className="w-5 h-5 text-rose-500" />
              <h3 className="text-base font-bold" style={{ color: theme.textPrimary }}>
                {t.cashOutSectionTitle}
              </h3>
            </div>
            <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-rose-500/15 text-rose-600">
              {t.cashOutTypeBadge} · {formatNum(filteredWithdrawals.length, lang)}
            </span>
          </div>
          {filteredWithdrawals.length === 0 ? (
            <p className="text-sm py-4 text-center" style={{ color: theme.textMuted }}>
              {t.noWithdrawRequests}
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredWithdrawals.map((wd) => {
                const isPending = wd.status === 'pending';
                const wdUser = userByUidMap.get(wd.uid);
                const statusText =
                  wd.status === 'pending'
                    ? t.statusPending
                    : wd.status === 'approved'
                      ? t.statusApproved
                      : t.statusRejected;

                return (
                  <div
                    key={wd.id}
                    className="rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{
                      backgroundColor: theme.appBg,
                      border: `1px solid ${theme.surfaceBorder}`,
                    }}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setSelectedUserUid(wd.uid)}
                          className="font-bold text-sm truncate cursor-pointer hover:underline text-left"
                          style={{ color: theme.textPrimary }}
                        >
                          {wd.userName}
                        </button>
                        {wdUser?.accountHandle && (
                          <button
                            type="button"
                            onClick={() => setSelectedUserUid(wd.uid)}
                            className="px-2 py-0.5 rounded-md text-xs font-mono font-semibold cursor-pointer"
                            style={{
                              backgroundColor: theme.surfaceBg,
                              color: theme.textPrimary,
                              border: `1px solid ${theme.surfaceBorder}`,
                            }}
                          >
                            {wdUser.accountHandle}
                          </button>
                        )}
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-rose-500/15 text-rose-600">
                          <ArrowDownToLine className="w-3 h-3" />
                          {t.cashOutTypeBadge}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-rose-500/15 text-rose-600">
                          <Coins className="w-3 h-3" />
                          {formatNum(wd.amount, lang)} {t.coinsLabel}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-md text-xs font-semibold uppercase"
                          style={{
                            backgroundColor: theme.surfaceBg,
                            color: theme.textPrimary,
                            border: `1px solid ${theme.surfaceBorder}`,
                          }}
                        >
                          {wd.paymentMethod}
                        </span>
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                            wd.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-600'
                              : wd.status === 'rejected'
                                ? 'bg-red-500/15 text-red-500'
                                : 'bg-sky-500/15 text-sky-600'
                          }`}
                        >
                          {statusText}
                        </span>
                      </div>

                      <div className="text-xs flex flex-wrap gap-x-3 gap-y-0.5" style={{ color: theme.textMuted }}>
                        <span>
                          {t.withdrawAccountLabel}:{' '}
                          <strong className="font-mono" style={{ color: theme.textPrimary }}>
                            {wd.accountNumber}
                          </strong>
                        </span>
                      </div>

                      <div className="text-[11px] font-mono truncate" style={{ color: theme.textMuted }}>
                        {formatTimestamp(wd.createdAt, lang)}
                      </div>
                    </div>

                    {isPending && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === `wd-${wd.id}`}
                          onClick={() => void handleReviewWithdraw(wd, 'approved')}
                          className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 bg-emerald-600 text-white"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t.approvePaidBtn}
                        </button>

                        <button
                          type="button"
                          disabled={busyId === `wd-${wd.id}`}
                          onClick={() => void handleReviewWithdraw(wd, 'rejected')}
                          className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 bg-red-500/15 text-red-500"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {t.rejectRefundBtn}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: REAL-TIME LIVE SCREEN MONITOR + REMOTE CONTROLS */}
      {activeTab === 'live' && (
        <div
          className="rounded-2xl p-5 space-y-4"
          style={{
            backgroundColor: theme.surfaceBg,
            border: `1px solid ${theme.surfaceBorder}`,
          }}
        >
          {liveGames.length === 0 ? (
            <p className="text-sm py-6 text-center" style={{ color: theme.textMuted }}>
              {t.liveGamesEmpty}
            </p>
          ) : (
            <div className="space-y-4">
              {/* Match Selector Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {liveGames.map((g) => {
                  const selected = selectedLiveGame?.key === g.key;
                  const m = g.matchState;
                  const turnColor = m.activeOrder[m.currentTurnIndex];
                  const turnPlayer = m.players.find((p) => p.color === turnColor);
                  return (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => setSelectedLiveKey(g.key)}
                      className="rounded-xl p-3 text-left space-y-1.5 cursor-pointer transition-all"
                      style={{
                        backgroundColor: theme.appBg,
                        border: selected
                          ? `2px solid ${theme.accentBg}`
                          : `1px solid ${theme.surfaceBorder}`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="font-bold text-xs truncate"
                          style={{ color: theme.textPrimary }}
                        >
                          {g.kind === 'room'
                            ? `${t.liveRoomTag}: ${g.room.roomCode}`
                            : `${t.liveCpuTag}: ${g.session.displayName}`}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-600">
                          {g.kind === 'room' ? g.room.status : 'LIVE'}
                        </span>
                      </div>
                      <div className="text-[11px] truncate" style={{ color: theme.textMuted }}>
                        {t.activeTurnBadge}: {turnPlayer?.name ?? turnColor}
                        {m.diceValue !== null
                          ? ` · ${t.lastDiceRolledLabel}: ${formatNum(m.diceValue, lang)}`
                          : ''}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Expanded Live Board & Controls */}
              {selectedLiveGame && renderLiveBoardAndSeatDetails(selectedLiveGame)}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
