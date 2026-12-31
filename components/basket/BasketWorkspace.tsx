'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BASKET_MIN_BET,
  BasketDifficulty,
  BasketMatchHistoryItem,
  BasketRoom,
  basketRoomToHistoryItem,
  createBasketHistoryId,
} from '@/lib/basket';
import {
  BasketConfirmChannelHandle,
  BasketPlayerProfile,
  BasketPublicRoomEvent,
  cancelBasketRoom,
  fetchBasketProfilesByIds,
  fetchBasketRoomById,
  fetchMyActiveBasketRoom,
  fetchMyBasketMatchHistory,
  fetchPublicBasketChallenges,
  finishBasketRoom,
  forfeitBasketBotBet,
  forfeitBasketBotBetKeepalive,
  forfeitBasketRoom,
  forfeitBasketRoomKeepalive,
  joinBasketRoom,
  openBasketConfirmChannel,
  settleBasketBotBet,
  startBasketBotBet,
  startBasketRoom,
  subscribeToBasketRoom,
  subscribeToPublicBasketChallenges,
} from '@/lib/basket-service';
import { supabase } from '@/lib/supabase';
import BasketGameCanvas, {
  BasketFinishedSummary,
  BasketForfeitInfo,
  BasketSettleInfo,
} from './BasketGameCanvas';
import BasketLobby from './BasketLobby';
import BasketOnlineCanvas from './BasketOnlineCanvas';
import {
  BasketHostConfirmModal,
  BasketPendingHostModal,
  BasketPrivateRoomModal,
  BasketPublicChallengeModal,
  BasketPublicChallengePopup,
} from './BasketOnlineModals';

interface PendingBasketConfirm {
  role: 'host' | 'guest';
  room: BasketRoom;
  opponentId: string;
  opponentName: string;
  opponentAvatarUrl: string | null;
  hostConfirmed: boolean;
  lastPingAt: number;
  confirmedAt?: number;
}

interface BasketWorkspaceProps {
  isActiveTab: boolean;
  isSignedIn: boolean;
  balance: number;
  basketHistory: BasketMatchHistoryItem[];
  onRecordBasketHistory: (item: BasketMatchHistoryItem) => void;
  onBalanceUpdate: (newBalance: number) => void;
  onOpenAuth: () => void;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  onOpenHistory: () => void;
  onOpenRules: () => void;
  onMatchActiveChange: (active: boolean) => void;
}

export default function BasketWorkspace({
  isActiveTab,
  isSignedIn,
  balance,
  basketHistory,
  onRecordBasketHistory,
  onBalanceUpdate,
  onOpenAuth,
  onOpenWallet,
  onOpenHistory,
  onOpenRules,
  onMatchActiveChange,
}: BasketWorkspaceProps) {
  const [view, setView] = useState<'lobby' | 'playing' | 'online_playing'>('lobby');
  const [matchMode, setMatchMode] = useState<'free' | 'bet'>('free');
  const [difficulty, setDifficulty] = useState<BasketDifficulty>('medium');

  // Auth user ID (kept local so TizeApp.tsx remains untouched)
  const [myUserId, setMyUserId] = useState<string | null>(null);

  // Bot Lejand bet state
  const [betError, setBetError] = useState('');
  const [isStartingBet, setIsStartingBet] = useState(false);
  const [activeBetMatchId, setActiveBetMatchId] = useState<string | null>(null);
  const [activeBetAmount, setActiveBetAmount] = useState<number>(0);
  const [isSettling, setIsSettling] = useState(false);
  const [settleInfo, setSettleInfo] = useState<BasketSettleInfo | null>(null);
  const [forfeitInfo, setForfeitInfo] = useState<BasketForfeitInfo | null>(null);

  // Isolated online multiplayer state
  const [publicChallenges, setPublicChallenges] = useState<BasketRoom[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, BasketPlayerProfile>>({});
  const [activeOnlineRoom, setActiveOnlineRoom] = useState<BasketRoom | null>(null);
  const [remoteHistory, setRemoteHistory] = useState<BasketMatchHistoryItem[]>([]);
  const [privateModalMode, setPrivateModalMode] = useState<'free' | 'bet' | null>(null);
  const [publicModalOpen, setPublicModalOpen] = useState(false);
  const [popupChallenge, setPopupChallenge] = useState<BasketRoom | null>(null);
  const [popupError, setPopupError] = useState('');
  // 2-step public challenge confirmation state (exact Gomoku/Domino pattern)
  const [pendingConfirm, setPendingConfirm] = useState<PendingBasketConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [readyActionBusy, setReadyActionBusy] = useState(false);
  const [readyActionError, setReadyActionError] = useState('');
  const [onlineSettling, setOnlineSettling] = useState(false);
  const [onlineSettleError, setOnlineSettleError] = useState('');
  const [onlineForfeitReason, setOnlineForfeitReason] = useState<string | null>(null);

  // Refs for anti-double-click, listener freshness & zero duplicate effects
  const startingBetRef = useRef(false);
  const betSettledRef = useRef(false);
  const onlineSettledRef = useRef(false);
  const readyBusyRef = useRef(false);
  const pendingConfirmRef = useRef<PendingBasketConfirm | null>(pendingConfirm);
  const confirmChannelRef = useRef<BasketConfirmChannelHandle | null>(null);
  const guestJoinStartedRef = useRef<string | null>(null);
  const hostConfirmedRoomIdRef = useRef<string | null>(null);
  const dismissedPopupIdsRef = useRef<Set<string>>(new Set());
  const accessTokenRef = useRef<string | null>(null);
  const myProfileRef = useRef<BasketPlayerProfile | null>(null);
  const activeBetMatchIdRef = useRef<string | null>(activeBetMatchId);
  const activeBetAmountRef = useRef<number>(activeBetAmount);
  const activeOnlineRoomRef = useRef<BasketRoom | null>(activeOnlineRoom);
  const myUserIdRef = useRef<string | null>(myUserId);
  const viewRef = useRef<'lobby' | 'playing' | 'online_playing'>(view);
  const prevIsActiveTabRef = useRef<boolean>(isActiveTab);
  const balanceRef = useRef<number>(balance);
  const liveScoreRef = useRef({ myScore: 0, botScore: 0, wentToSuddenDeath: false });
  const liveOnlineScoreRef = useRef({ hostScore: 0, guestScore: 0 });
  const onBalanceUpdateRef = useRef(onBalanceUpdate);
  const onRecordBasketHistoryRef = useRef(onRecordBasketHistory);

  useEffect(() => {
    activeBetMatchIdRef.current = activeBetMatchId;
    activeBetAmountRef.current = activeBetAmount;
    activeOnlineRoomRef.current = activeOnlineRoom;
    myUserIdRef.current = myUserId;
    viewRef.current = view;
    balanceRef.current = balance;
    pendingConfirmRef.current = pendingConfirm;
    onBalanceUpdateRef.current = onBalanceUpdate;
    onRecordBasketHistoryRef.current = onRecordBasketHistory;
  }, [
    activeBetMatchId,
    activeBetAmount,
    activeOnlineRoom,
    myUserId,
    view,
    balance,
    pendingConfirm,
    onBalanceUpdate,
    onRecordBasketHistory,
  ]);

  // Load current session user ID & access token
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setMyUserId(data.session?.user?.id ?? null);
      accessTokenRef.current = data.session?.access_token ?? null;
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setMyUserId(session?.user?.id ?? null);
      accessTokenRef.current = session?.access_token ?? null;
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [isSignedIn]);

  // Load own profile (username + avatar_url) so 2-step confirmation broadcasts real photo & name
  useEffect(() => {
    if (!myUserId || !isSignedIn) {
      myProfileRef.current = null;
      return;
    }
    let active = true;
    void fetchBasketProfilesByIds([myUserId]).then((map) => {
      if (!active) return;
      const mine = map[myUserId];
      if (mine) {
        myProfileRef.current = mine;
        setProfilesById((prev) => ({ ...prev, [myUserId]: mine }));
      }
    });
    return () => {
      active = false;
    };
  }, [myUserId, isSignedIn]);

  // Notify parent when any match (local Bot, Bet Lejand, or Online PvP) is active
  useEffect(() => {
    onMatchActiveChange(isActiveTab && (view === 'playing' || view === 'online_playing'));
  }, [isActiveTab, view, onMatchActiveChange]);

  useEffect(() => {
    return () => {
      onMatchActiveChange(false);
    };
  }, [onMatchActiveChange]);

  // Cache avatars & usernames from public.profiles for Basket challenges/rooms
  const hydrateProfiles = useCallback((rooms: BasketRoom[]) => {
    const ids: string[] = [];
    for (const r of rooms) {
      if (r.host_id) ids.push(r.host_id);
      if (r.guest_id) ids.push(r.guest_id);
    }
    if (ids.length === 0) return;
    void fetchBasketProfilesByIds(ids).then((map) => {
      if (Object.keys(map).length === 0) return;
      setProfilesById((prev) => ({ ...prev, ...map }));
    });
  }, []);

  // Show popup notification for incoming public challenge (NEVER to creator)
  const maybeShowPopup = useCallback(
    (room: BasketRoom) => {
      const uid = myUserIdRef.current;
      if (!uid) return;
      if (!room.is_public || room.status !== 'waiting') return;
      if (room.host_id === uid) return; // creator NEVER receives own notification
      if (dismissedPopupIdsRef.current.has(room.id)) return;
      if (viewRef.current !== 'lobby') return;
      if (activeOnlineRoomRef.current !== null) return;

      hydrateProfiles([room]);
      setPopupError('');
      setPopupChallenge((prev) => {
        if (prev && prev.id === room.id) return prev;
        return room;
      });
    },
    [hydrateProfiles]
  );

  const [prevIsActiveTabState, setPrevIsActiveTabState] = useState(isActiveTab);
  if (prevIsActiveTabState !== isActiveTab) {
    setPrevIsActiveTabState(isActiveTab);
    if (!isActiveTab) {
      if (popupChallenge !== null || popupError !== '') {
        setPopupChallenge(null);
        setPopupError('');
      }
      if (pendingConfirm !== null) {
        setPendingConfirm(null);
        setConfirmBusy(false);
        setConfirmError('');
      }
    }
  }

  // Strictly isolated public challenge board, automatic tab-entry popup,
  // real-time popup alert & active room sync (ONLY while Basket tab is active & signed in)
  useEffect(() => {
    if (!isActiveTab || !isSignedIn || !supabase) return;
    let active = true;

    const refreshLobby = () => {
      const uid = myUserIdRef.current;

      void Promise.all([
        fetchPublicBasketChallenges(),
        uid ? fetchMyActiveBasketRoom(uid) : Promise.resolve(null),
      ]).then(([rows, myActiveRoom]) => {
        if (!active) return;

        setPublicChallenges(rows);
        const toHydrate = myActiveRoom ? [...rows, myActiveRoom] : rows;
        hydrateProfiles(toHydrate);

        if (uid) {
          if (myActiveRoom) {
            setActiveOnlineRoom((prev) => {
              if (
                prev &&
                prev.id === myActiveRoom.id &&
                prev.status === myActiveRoom.status &&
                prev.guest_id === myActiveRoom.guest_id &&
                prev.started_at === myActiveRoom.started_at &&
                prev.host_score === myActiveRoom.host_score &&
                prev.guest_score === myActiveRoom.guest_score
              ) {
                return prev;
              }
              return myActiveRoom;
            });
            // Never overlap a challenge popup with an existing active room
            setPopupChallenge(null);
            setPopupError('');
            if (myActiveRoom.status === 'playing' && viewRef.current === 'lobby') {
              pendingConfirmRef.current = null;
              setPendingConfirm(null);
              setPrivateModalMode(null);
              setPublicModalOpen(false);
              setReadyActionError('');
              setReadyActionBusy(false);
              onlineSettledRef.current = false;
              setOnlineForfeitReason(null);
              setOnlineSettleError('');
              setView('online_playing');
            }
            return;
          }

          // Never wipe an active ready/playing room during a transient lobby poll;
          // authoritative per-room watcher handles cancellations & closes.
          if (viewRef.current !== 'online_playing') {
            setActiveOnlineRoom((prev) =>
              prev &&
              (prev.status === 'finished' ||
                prev.status === 'forfeited' ||
                prev.status === 'draw' ||
                prev.status === 'ready' ||
                prev.status === 'playing')
                ? prev
                : null
            );
          }
        }

        // Auto-show popup for the newest eligible open public challenge on tab entry & refresh
        // (never to creator, never if dismissed with Refize in this session, never while playing)
        if (!uid || viewRef.current !== 'lobby' || activeOnlineRoomRef.current !== null) {
          setPopupChallenge((prev) => {
            if (!prev) return null;
            return rows.some((r) => r.id === prev.id && r.status === 'waiting') ? prev : null;
          });
          return;
        }

        const currentStillValid = (prev: BasketRoom | null) =>
          Boolean(
            prev &&
              prev.host_id !== uid &&
              !dismissedPopupIdsRef.current.has(prev.id) &&
              rows.some((r) => r.id === prev.id && r.status === 'waiting')
          );

        const eligible = rows.find(
          (r) =>
            r.is_public &&
            r.status === 'waiting' &&
            r.host_id !== uid &&
            !dismissedPopupIdsRef.current.has(r.id)
        );

        if (eligible) {
          setPopupChallenge((prev) => (currentStillValid(prev) ? prev : eligible));
          setPopupError('');
        } else {
          setPopupChallenge(null);
        }
      });

      if (uid) {
        void fetchMyBasketMatchHistory(uid).then((items) => {
          if (active) setRemoteHistory(items.slice(0, 100));
        });
      }
    };

    const handleRealtimeEvent = (event: BasketPublicRoomEvent) => {
      if (!active) return;
      const { eventType, newRoom, oldId } = event;
      const currentActive = activeOnlineRoomRef.current;

      // Fast-path: if this realtime update affects the user's own active room
      // (e.g. Guest just clicked Antre -> 'ready', or Host clicked Jwe/Anile)
      if (newRoom && currentActive && newRoom.id === currentActive.id) {
        hydrateProfiles([newRoom]);
        setActiveOnlineRoom(newRoom);
        if (newRoom.status === 'ready') {
          setPrivateModalMode(null);
          setPublicModalOpen(false);
          setPopupChallenge(null);
          setReadyActionError('');
        }
      }

      if (eventType === 'INSERT' && newRoom && newRoom.is_public && newRoom.status === 'waiting') {
        setPublicChallenges((prev) =>
          prev.some((r) => r.id === newRoom.id) ? prev : [newRoom, ...prev]
        );
        hydrateProfiles([newRoom]);
        maybeShowPopup(newRoom);
        return;
      }

      if (eventType === 'UPDATE' && newRoom) {
        if (newRoom.is_public && newRoom.status === 'waiting') {
          setPublicChallenges((prev) =>
            prev.some((r) => r.id === newRoom.id)
              ? prev.map((r) => (r.id === newRoom.id ? newRoom : r))
              : [newRoom, ...prev]
          );
          hydrateProfiles([newRoom]);
          maybeShowPopup(newRoom);
        } else {
          setPublicChallenges((prev) => prev.filter((r) => r.id !== newRoom.id));
          setPopupChallenge((prev) => (prev && prev.id === newRoom.id ? null : prev));
        }
        return;
      }

      if (eventType === 'DELETE' && oldId) {
        setPublicChallenges((prev) => prev.filter((r) => r.id !== oldId));
        setPopupChallenge((prev) => (prev && prev.id === oldId ? null : prev));
      }
    };

    refreshLobby();
    const unsub = subscribeToPublicBasketChallenges(handleRealtimeEvent);
    const poll = window.setInterval(refreshLobby, 6000);

    return () => {
      active = false;
      unsub();
      window.clearInterval(poll);
    };
  }, [isActiveTab, isSignedIn, myUserId, hydrateProfiles, maybeShowPopup]);

  // Record finished online room into Basket history cleanly (deduped by room.id)
  const recordOnlineRoomResult = useCallback((room: BasketRoom) => {
    const uid = myUserIdRef.current;
    if (!uid) return;
    const item = basketRoomToHistoryItem(room, uid);
    if (!item) return;
    onRecordBasketHistoryRef.current(item);
    setRemoteHistory((prev) => {
      if (prev.some((x) => x.id === item.id)) return prev;
      return [item, ...prev];
    });
  }, []);

  // Watch active online room continuously ('waiting' -> 'ready' -> 'playing' -> closed)
  // NOTE: `view` is read via viewRef so the Realtime channel NEVER drops mid-transition!
  const activeOnlineRoomId = activeOnlineRoom?.id ?? null;
  const activeOnlineRoomStatus = activeOnlineRoom?.status ?? null;
  useEffect(() => {
    if (!isActiveTab || !activeOnlineRoomId || !supabase) return;
    if (
      activeOnlineRoomStatus === 'finished' ||
      activeOnlineRoomStatus === 'forfeited' ||
      activeOnlineRoomStatus === 'draw' ||
      activeOnlineRoomStatus === 'cancelled'
    ) {
      return;
    }

    let active = true;
    const applyUpdate = (updated: BasketRoom) => {
      if (!active) return;
      hydrateProfiles([updated]);
      setActiveOnlineRoom(updated);

      if (updated.status === 'ready') {
        // Close lobby/code modals so the 2-step launch confirmation modal takes focus
        setPrivateModalMode(null);
        setPublicModalOpen(false);
        setPopupChallenge(null);
        setReadyActionError('');
      } else if (updated.status === 'playing') {
        setPrivateModalMode(null);
        setPublicModalOpen(false);
        setPopupChallenge(null);
        setReadyActionError('');
        setReadyActionBusy(false);
        if (viewRef.current !== 'online_playing') {
          onlineSettledRef.current = false;
          setOnlineForfeitReason(null);
          setOnlineSettleError('');
          setActiveOnlineRoom(updated);
          setView('online_playing');
        }
      } else if (
        updated.status === 'finished' ||
        updated.status === 'forfeited' ||
        updated.status === 'draw'
      ) {
        onlineSettledRef.current = true;
        recordOnlineRoomResult(updated);
        const uid = myUserIdRef.current;
        if (uid && supabase && !updated.is_free) {
          void supabase
            .from('profiles')
            .select('balance')
            .eq('id', uid)
            .maybeSingle()
            .then(({ data }) => {
              if (active && data && typeof data.balance === 'number') {
                onBalanceUpdateRef.current(Math.round(data.balance));
              }
            });
        }
      } else if (updated.status === 'cancelled') {
        const uid = myUserIdRef.current;
        if (uid && supabase && !updated.is_free) {
          void supabase
            .from('profiles')
            .select('balance')
            .eq('id', uid)
            .maybeSingle()
            .then(({ data }) => {
              if (active && data && typeof data.balance === 'number') {
                onBalanceUpdateRef.current(Math.round(data.balance));
              }
            });
        }
        setActiveOnlineRoom(null);
        setReadyActionBusy(false);
        setReadyActionError('');
        if (viewRef.current === 'online_playing') setView('lobby');
      }
    };

    const unsub = subscribeToBasketRoom(activeOnlineRoomId, applyUpdate);

    // Immediate initial sync on mount / status change so Guest never misses 'playing' or closed state
    if (
      activeOnlineRoomStatus === 'playing' &&
      activeOnlineRoomRef.current &&
      activeOnlineRoomRef.current.id === activeOnlineRoomId &&
      viewRef.current !== 'online_playing'
    ) {
      applyUpdate(activeOnlineRoomRef.current);
    }
    void fetchBasketRoomById(activeOnlineRoomId).then((room) => {
      if (active && room) applyUpdate(room);
    });

    const pollMs = activeOnlineRoomStatus === 'playing' ? 3000 : 2000;
    const poll = window.setInterval(() => {
      void fetchBasketRoomById(activeOnlineRoomId).then((room) => {
        if (room) applyUpdate(room);
      });
    }, pollMs);

    return () => {
      active = false;
      unsub();
      window.clearInterval(poll);
    };
  }, [
    activeOnlineRoomId,
    activeOnlineRoomStatus,
    isActiveTab,
    hydrateProfiles,
    recordOnlineRoomResult,
  ]);

  // Dedicated 2-step confirmation Realtime channel (`basket-confirm-${roomId}`) + 2s fallback polling
  // Active ONLY while Basket tab is open and waiting/confirming; cleaned up immediately on match start or close.
  const hostWaitingPublicRoomId =
    isActiveTab &&
    view === 'lobby' &&
    activeOnlineRoom &&
    activeOnlineRoom.status === 'waiting' &&
    activeOnlineRoom.is_public &&
    myUserId &&
    activeOnlineRoom.host_id === myUserId
      ? activeOnlineRoom.id
      : null;
  const confirmRoomId =
    isActiveTab && view === 'lobby'
      ? pendingConfirm?.room.id ?? hostWaitingPublicRoomId
      : null;

  useEffect(() => {
    if (!isActiveTab || !confirmRoomId || !myUserId) return;

    let cancelled = false;

    const clearPending = () => {
      pendingConfirmRef.current = null;
      setPendingConfirm(null);
      setConfirmBusy(false);
      setConfirmError('');
      guestJoinStartedRef.current = null;
    };

    const sendGuestPing = () => {
      const uid = myUserIdRef.current;
      const pend = pendingConfirmRef.current;
      if (!uid || !pend || pend.role !== 'guest' || pend.room.id !== confirmRoomId) return;
      const me = myProfileRef.current;
      void confirmChannelRef.current?.send({
        type: 'guest_pending',
        roomId: confirmRoomId,
        guestId: uid,
        guestUsername: me?.username || 'Jwè Tizè',
        guestAvatarUrl: me?.avatar_url ?? null,
        sentAt: Date.now(),
      });
    };

    const autoStartIfHostConfirmed = (room: BasketRoom) => {
      const uid = myUserIdRef.current;
      if (
        !uid ||
        room.host_id !== uid ||
        room.status !== 'ready' ||
        hostConfirmedRoomIdRef.current !== room.id ||
        readyBusyRef.current
      ) {
        return;
      }
      readyBusyRef.current = true;
      setConfirmBusy(true);
      void startBasketRoom(room.id)
        .then((startRes) => {
          if (cancelled) return;
          if (!startRes.ok || !startRes.room) {
            setReadyActionError(startRes.error || 'Pa kapab demare match la.');
            return;
          }
          hostConfirmedRoomIdRef.current = null;
          clearPending();
          onlineSettledRef.current = false;
          setOnlineForfeitReason(null);
          setOnlineSettleError('');
          setActiveOnlineRoom(startRes.room);
          setView('online_playing');
        })
        .finally(() => {
          readyBusyRef.current = false;
          if (!cancelled) setConfirmBusy(false);
        });
    };

    const handleConfirmEvent = (evt: Parameters<Parameters<typeof openBasketConfirmChannel>[1]>[0]) => {
      if (cancelled) return;
      const uid = myUserIdRef.current;
      if (!uid) return;
      const currPend = pendingConfirmRef.current;
      const currRoom = activeOnlineRoomRef.current;

      if (evt.type === 'guest_pending') {
        if (!currRoom || currRoom.id !== evt.roomId || currRoom.host_id !== uid) return;
        if (currRoom.status !== 'waiting' || !currRoom.is_public) return;
        if (currPend?.role === 'host' && currPend.room.id === evt.roomId) {
          if (currPend.opponentId !== evt.guestId) return;
          const refreshed: PendingBasketConfirm = {
            ...currPend,
            opponentName: evt.guestUsername || currPend.opponentName,
            opponentAvatarUrl: evt.guestAvatarUrl ?? currPend.opponentAvatarUrl,
            lastPingAt: Date.now(),
          };
          pendingConfirmRef.current = refreshed;
          setPendingConfirm(refreshed);
          return;
        }
        const nextHostConfirm: PendingBasketConfirm = {
          role: 'host',
          room: currRoom,
          opponentId: evt.guestId,
          opponentName: evt.guestUsername || 'Advèsè',
          opponentAvatarUrl: evt.guestAvatarUrl ?? null,
          hostConfirmed: false,
          lastPingAt: Date.now(),
        };
        pendingConfirmRef.current = nextHostConfirm;
        setPendingConfirm(nextHostConfirm);
        setPublicModalOpen(false);
        setPrivateModalMode(null);
        setPopupChallenge(null);
        setConfirmBusy(false);
        setConfirmError('');
        void fetchBasketProfilesByIds([evt.guestId]).then((map) => {
          if (cancelled || !map[evt.guestId]) return;
          setProfilesById((prev) => ({ ...prev, ...map }));
        });
        return;
      }

      if (evt.type === 'guest_cancelled') {
        if (
          currPend?.role === 'host' &&
          currPend.room.id === evt.roomId &&
          currPend.opponentId === evt.guestId &&
          !currPend.hostConfirmed
        ) {
          clearPending();
        }
        return;
      }

      if (evt.type === 'host_confirmed') {
        if (
          currPend?.role !== 'guest' ||
          currPend.room.id !== evt.roomId ||
          evt.guestId !== uid
        ) {
          return;
        }
        if (guestJoinStartedRef.current === evt.roomId) return;
        guestJoinStartedRef.current = evt.roomId;
        setConfirmBusy(true);
        setConfirmError('');

        void joinBasketRoom({ roomId: evt.roomId }).then(async (res) => {
          if (cancelled) return;
          if (!res.ok || !res.room) {
            const msg = res.error || 'Defi Basket sa a pa disponib ankò.';
            await confirmChannelRef.current?.send({
              type: 'guest_join_failed',
              roomId: evt.roomId,
              guestId: uid,
              error: msg,
            });
            if (cancelled) return;
            clearPending();
            setPopupError(msg);
            return;
          }

          if (typeof res.newBalance === 'number') {
            onBalanceUpdateRef.current(res.newBalance);
          }

          setPublicChallenges((prev) => prev.filter((r) => r.id !== evt.roomId));
          setPopupChallenge(null);
          setPublicModalOpen(false);
          setPrivateModalMode(null);
          hydrateProfiles([res.room]);
          onlineSettledRef.current = false;
          setOnlineForfeitReason(null);
          setOnlineSettleError('');
          setReadyActionError('');
          setActiveOnlineRoom(res.room);

          // Flush guest_joined BEFORE clearPending() tears down the confirm channel
          await confirmChannelRef.current?.send({
            type: 'guest_joined',
            roomId: evt.roomId,
            guestId: uid,
          });
          if (cancelled) return;

          clearPending();
          if (res.room.status === 'playing') {
            setView('online_playing');
          }
        });
        return;
      }

      if (evt.type === 'host_cancelled') {
        if (currPend?.role === 'guest' && currPend.room.id === evt.roomId) {
          dismissedPopupIdsRef.current.add(evt.roomId);
          clearPending();
          setPopupError(`${currPend.opponentName || 'Kreyatè a'} pa t aksepte defi a.`);
        }
        return;
      }

      if (evt.type === 'guest_joined') {
        if (currRoom?.id === evt.roomId && currRoom.host_id === uid) {
          void fetchBasketRoomById(evt.roomId).then((fresh) => {
            if (cancelled || !fresh) return;
            hydrateProfiles([fresh]);
            setActiveOnlineRoom(fresh);
            if (fresh.status === 'ready') {
              autoStartIfHostConfirmed(fresh);
            } else if (fresh.status === 'playing') {
              hostConfirmedRoomIdRef.current = null;
              clearPending();
              onlineSettledRef.current = false;
              setOnlineForfeitReason(null);
              setOnlineSettleError('');
              setView('online_playing');
            }
          });
        }
        return;
      }

      if (evt.type === 'guest_join_failed') {
        if (currPend?.role === 'host' && currPend.room.id === evt.roomId) {
          hostConfirmedRoomIdRef.current = null;
          clearPending();
          setReadyActionError(evt.error || 'Advèsè a pa rive antre nan defi a.');
        }
      }
    };

    const handle = openBasketConfirmChannel(confirmRoomId, handleConfirmEvent, () => {
      if (cancelled) return;
      sendGuestPing();
    });
    confirmChannelRef.current = handle;

    // 2s fallback polling + heartbeat while waiting/confirmation modal is open
    const pollId = window.setInterval(() => {
      if (cancelled) return;
      const uid = myUserIdRef.current;
      const currPend = pendingConfirmRef.current;
      if (!uid) return;

      if (currPend?.role === 'guest' && currPend.room.id === confirmRoomId) {
        if (guestJoinStartedRef.current !== confirmRoomId) {
          sendGuestPing();
        }
        void fetchBasketRoomById(confirmRoomId).then((latest) => {
          if (cancelled || !pendingConfirmRef.current) return;
          if (!latest || latest.status === 'cancelled') {
            clearPending();
            return;
          }
          if (latest.status === 'playing' && latest.guest_id === uid) {
            clearPending();
            hydrateProfiles([latest]);
            onlineSettledRef.current = false;
            setOnlineForfeitReason(null);
            setOnlineSettleError('');
            setReadyActionError('');
            setActiveOnlineRoom(latest);
            setView('online_playing');
            return;
          }
          if (latest.status === 'ready' && latest.guest_id === uid) {
            clearPending();
            hydrateProfiles([latest]);
            setActiveOnlineRoom(latest);
            return;
          }
          if (latest.guest_id && latest.guest_id !== uid) {
            clearPending();
          }
        });
        return;
      }

      if (currPend?.role === 'host' && currPend.room.id === confirmRoomId) {
        if (currPend.hostConfirmed) {
          void confirmChannelRef.current?.send({
            type: 'host_confirmed',
            roomId: confirmRoomId,
            hostId: uid,
            guestId: currPend.opponentId,
          });
          if (Date.now() - (currPend.confirmedAt ?? Date.now()) > 15000) {
            hostConfirmedRoomIdRef.current = null;
            clearPending();
            return;
          }
        } else if (Date.now() - currPend.lastPingAt > 9000) {
          // Guest disconnected silently without pressing Anile
          clearPending();
          return;
        }

        void fetchBasketRoomById(confirmRoomId).then((latest) => {
          if (cancelled || !latest) return;
          if (latest.status === 'ready') {
            hydrateProfiles([latest]);
            setActiveOnlineRoom(latest);
            autoStartIfHostConfirmed(latest);
          } else if (latest.status === 'playing') {
            hostConfirmedRoomIdRef.current = null;
            clearPending();
            hydrateProfiles([latest]);
            setActiveOnlineRoom(latest);
            setView('online_playing');
          } else if (latest.status === 'cancelled') {
            hostConfirmedRoomIdRef.current = null;
            clearPending();
            setActiveOnlineRoom(null);
          }
        });
      }
    }, 2000);

    return () => {
      cancelled = true;
      window.clearInterval(pollId);
      handle.close();
      if (confirmChannelRef.current === handle) {
        confirmChannelRef.current = null;
      }
    };
  }, [isActiveTab, confirmRoomId, myUserId, hydrateProfiles]);

  // Execute instant forfeit ONLY for active Bot Lejand Bet matches
  const triggerImmediateForfeit = useCallback((reason: string, useKeepalive = false) => {
    const matchId = activeBetMatchIdRef.current;
    if (!matchId || betSettledRef.current) return;
    betSettledRef.current = true;

    const betAmt = activeBetAmountRef.current;
    const { myScore, botScore, wentToSuddenDeath } = liveScoreRef.current;

    if (useKeepalive) {
      forfeitBasketBotBetKeepalive(matchId, accessTokenRef.current);
    }

    void forfeitBasketBotBet(matchId).then((res) => {
      if (typeof res.newBalance === 'number') {
        onBalanceUpdateRef.current(res.newBalance);
      }
    });

    onRecordBasketHistoryRef.current({
      id: matchId,
      date: new Date().toISOString(),
      difficulty: 'legend',
      myScore,
      botScore,
      result: 'loss',
      wentToSuddenDeath,
      twoPointersMade: 0,
      threePointersMade: 0,
      isBetMatch: true,
      betAmount: betAmt,
      payout: 0,
      netChange: -betAmt,
      forfeited: true,
    });

    setForfeitInfo({ reason });
  }, []);

  // Execute instant forfeit for active online PvP Basket match
  const triggerImmediateOnlineForfeit = useCallback(
    (reason: string, useKeepalive = false) => {
      const room = activeOnlineRoomRef.current;
      if (!room || room.status !== 'playing' || onlineSettledRef.current) return;
      onlineSettledRef.current = true;

      setOnlineForfeitReason(reason);
      if (useKeepalive) {
        forfeitBasketRoomKeepalive(room.id, accessTokenRef.current);
      }

      void forfeitBasketRoom(room.id).then((res) => {
        if (typeof res.newBalance === 'number') {
          onBalanceUpdateRef.current(res.newBalance);
        }
        if (res.room) {
          setActiveOnlineRoom(res.room);
          recordOnlineRoomResult(res.room);
        }
      });
    },
    [recordOnlineRoomResult]
  );

  // Trigger instant forfeit if user switches away from Basket tab mid-match
  useEffect(() => {
    const wasActive = prevIsActiveTabRef.current;
    prevIsActiveTabRef.current = isActiveTab;
    if (wasActive && !isActiveTab) {
      if (viewRef.current === 'online_playing' && activeOnlineRoomRef.current?.status === 'playing') {
        triggerImmediateOnlineForfeit(
          'Ou te kite onglet Basket la pandan match anliy lan. Match la pèdi otomatikman.',
          true
        );
      } else if (
        viewRef.current === 'playing' &&
        activeBetMatchIdRef.current &&
        !betSettledRef.current
      ) {
        triggerImmediateForfeit(
          'Ou te kite onglet Basket la pandan match Pari a. Match la pèdi otomatikman epi miz la pa retounen.',
          true
        );
      }
    }
  }, [isActiveTab, triggerImmediateForfeit, triggerImmediateOnlineForfeit]);

  // Automatic browser-level forfeit listeners for active Bot Lejand Bet matches
  const isLiveBetActive =
    isActiveTab &&
    view === 'playing' &&
    matchMode === 'bet' &&
    Boolean(activeBetMatchId) &&
    forfeitInfo === null &&
    settleInfo === null &&
    !isSettling;

  useEffect(() => {
    if (!isLiveBetActive) return;

    const onVisibilityChange = () => {
      if (document.hidden) {
        triggerImmediateForfeit(
          'Ou te kite onglet oswa navigatè a pandan match Pari a t ap jwe. Match la pèdi otomatikman epi miz la pa retounen.',
          true
        );
      }
    };
    const onPageHide = () => {
      triggerImmediateForfeit(
        'Ou te fèmen oswa kite paj la pandan match Pari a t ap jwe. Match la pèdi otomatikman epi miz la pa retounen.',
        true
      );
    };
    const onBeforeUnload = () => {
      const matchId = activeBetMatchIdRef.current;
      if (!matchId || betSettledRef.current) return;
      forfeitBasketBotBetKeepalive(matchId, accessTokenRef.current);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [isLiveBetActive, triggerImmediateForfeit]);

  // Automatic browser-level forfeit listeners for active Online PvP Basket matches
  const isLiveOnlineActive =
    isActiveTab &&
    view === 'online_playing' &&
    activeOnlineRoom?.status === 'playing' &&
    onlineForfeitReason === null &&
    !onlineSettling;

  useEffect(() => {
    if (!isLiveOnlineActive) return;

    const onVisibilityChange = () => {
      if (document.hidden) {
        triggerImmediateOnlineForfeit(
          'Ou te kite onglet oswa navigatè a pandan match anliy lan. Match la pèdi otomatikman.',
          true
        );
      }
    };
    const onPageHide = () => {
      triggerImmediateOnlineForfeit(
        'Ou te fèmen oswa kite paj la pandan match anliy lan. Match la pèdi otomatikman.',
        true
      );
    };
    const onBeforeUnload = () => {
      const room = activeOnlineRoomRef.current;
      if (!room || room.status !== 'playing' || onlineSettledRef.current) return;
      forfeitBasketRoomKeepalive(room.id, accessTokenRef.current);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [isLiveOnlineActive, triggerImmediateOnlineForfeit]);

  const handleStartFreeMatch = useCallback(() => {
    setBetError('');
    setPopupChallenge(null);
    setMatchMode('free');
    setDifficulty('medium');
    setActiveBetMatchId(null);
    setActiveBetAmount(0);
    setSettleInfo(null);
    setForfeitInfo(null);
    betSettledRef.current = false;
    liveScoreRef.current = { myScore: 0, botScore: 0, wentToSuddenDeath: false };
    setView('playing');
  }, []);

  const handleStartBetMatch = useCallback(
    async (amount: number) => {
      if (startingBetRef.current) return;
      setBetError('');

      if (!isSignedIn) {
        onOpenAuth();
        return;
      }

      const safeAmount = Math.round(amount);
      if (safeAmount < BASKET_MIN_BET) {
        setBetError(`Miz minimòm lan se ${BASKET_MIN_BET} HTG.`);
        return;
      }
      if (safeAmount > balance) {
        setBetError('Balans ou ensifizan pou miz sa a.');
        return;
      }

      startingBetRef.current = true;
      setIsStartingBet(true);
      setPopupChallenge(null);

      try {
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          accessTokenRef.current = data.session?.access_token ?? null;
        }
        const res = await startBasketBotBet(safeAmount);
        if (!res.ok || !res.matchId) {
          setBetError(res.error || 'Pa kapab lanse pari a.');
          return;
        }

        if (typeof res.newBalance === 'number') {
          onBalanceUpdate(res.newBalance);
        }

        betSettledRef.current = false;
        setMatchMode('bet');
        setDifficulty('legend');
        setActiveBetMatchId(res.matchId);
        setActiveBetAmount(res.betAmount ?? safeAmount);
        setSettleInfo(null);
        setForfeitInfo(null);
        liveScoreRef.current = { myScore: 0, botScore: 0, wentToSuddenDeath: false };
        setView('playing');
      } finally {
        startingBetRef.current = false;
        setIsStartingBet(false);
      }
    },
    [balance, isSignedIn, onBalanceUpdate, onOpenAuth]
  );

  const handleForfeitExit = useCallback(() => {
    triggerImmediateForfeit(
      'Ou te klike kite match Pari a anvan li fini. Match la konte kòm pèdi epi miz la pa retounen.',
      false
    );
  }, [triggerImmediateForfeit]);

  const handleExitToLobby = useCallback(() => {
    setView('lobby');
    setActiveBetMatchId(null);
    setActiveBetAmount(0);
    setSettleInfo(null);
    setForfeitInfo(null);
    setBetError('');
    betSettledRef.current = false;
  }, []);

  const handleExitOnlineToLobby = useCallback(() => {
    setView('lobby');
    setActiveOnlineRoom(null);
    setOnlineSettleError('');
    setOnlineForfeitReason(null);
    setOnlineSettling(false);
    setReadyActionBusy(false);
    setReadyActionError('');
    onlineSettledRef.current = false;
  }, []);

  const handleScoreSnapshot = useCallback(
    (myScore: number, botScore: number, wentToSuddenDeath: boolean) => {
      liveScoreRef.current = { myScore, botScore, wentToSuddenDeath };
    },
    []
  );

  const handleOnlineScoreSnapshot = useCallback((hostScore: number, guestScore: number) => {
    liveOnlineScoreRef.current = { hostScore, guestScore };
  }, []);

  const handleRequestOnlineRoomSync = useCallback(() => {
    const roomId = activeOnlineRoomRef.current?.id;
    if (!roomId) return;
    void fetchBasketRoomById(roomId).then((fresh) => {
      if (!fresh) return;
      if (activeOnlineRoomRef.current?.id !== fresh.id) return;
      hydrateProfiles([fresh]);
      setActiveOnlineRoom(fresh);
      if (
        fresh.status === 'finished' ||
        fresh.status === 'forfeited' ||
        fresh.status === 'draw'
      ) {
        onlineSettledRef.current = true;
        recordOnlineRoomResult(fresh);
        const uid = myUserIdRef.current;
        if (uid && supabase && !fresh.is_free) {
          void supabase
            .from('profiles')
            .select('balance')
            .eq('id', uid)
            .maybeSingle()
            .then(({ data }) => {
              if (data && typeof data.balance === 'number') {
                onBalanceUpdateRef.current(Math.round(data.balance));
              }
            });
        }
      }
    });
  }, [hydrateProfiles, recordOnlineRoomResult]);

  const handleMatchFinished = useCallback(
    (summary: BasketFinishedSummary) => {
      if (matchMode === 'bet' && activeBetMatchId) {
        if (betSettledRef.current) return;
        betSettledRef.current = true;

        const matchId = activeBetMatchId;
        const betAmt = activeBetAmount;
        const expectedPayout =
          summary.result === 'win'
            ? betAmt * 2
            : summary.result === 'draw'
            ? betAmt
            : 0;
        const netChange = expectedPayout - betAmt;

        setIsSettling(true);
        void settleBasketBotBet({
          matchId,
          result: summary.result,
          myScore: summary.myScore,
          botScore: summary.botScore,
          wentToSuddenDeath: summary.wentToSuddenDeath,
        })
          .then((res) => {
            if (!res.ok) {
              setSettleInfo({
                payout: 0,
                error: res.error || 'Erè lè n ap mete balans ou ajou.',
              });
              return;
            }
            if (typeof res.newBalance === 'number') {
              onBalanceUpdateRef.current(res.newBalance);
            }
            setSettleInfo({
              payout: typeof res.payout === 'number' ? res.payout : expectedPayout,
            });
          })
          .finally(() => {
            setIsSettling(false);
          });

        onRecordBasketHistoryRef.current({
          id: matchId,
          date: new Date().toISOString(),
          difficulty: 'legend',
          myScore: summary.myScore,
          botScore: summary.botScore,
          result: summary.result,
          wentToSuddenDeath: summary.wentToSuddenDeath,
          twoPointersMade: summary.twoPointersMade,
          threePointersMade: summary.threePointersMade,
          isBetMatch: true,
          betAmount: betAmt,
          payout: expectedPayout,
          netChange,
        });
        return;
      }

      onRecordBasketHistoryRef.current({
        id: createBasketHistoryId(),
        date: new Date().toISOString(),
        difficulty: summary.difficulty,
        myScore: summary.myScore,
        botScore: summary.botScore,
        result: summary.result,
        wentToSuddenDeath: summary.wentToSuddenDeath,
        twoPointersMade: summary.twoPointersMade,
        threePointersMade: summary.threePointersMade,
        isBetMatch: false,
      });
    },
    [activeBetAmount, activeBetMatchId, matchMode]
  );

  const handleFinishOnlineMatch = useCallback(
    (hostScore: number, guestScore: number) => {
      const room = activeOnlineRoomRef.current;
      if (!room || onlineSettledRef.current) return;
      onlineSettledRef.current = true;
      setOnlineSettling(true);
      setOnlineSettleError('');

      void finishBasketRoom({
        roomId: room.id,
        hostScore,
        guestScore,
      })
        .then((res) => {
          if (!res.ok) {
            setOnlineSettleError(res.error || 'Erè lè n ap mete balans ou ajou.');
            return;
          }
          if (typeof res.newBalance === 'number') {
            onBalanceUpdateRef.current(res.newBalance);
          }
          if (res.room) {
            setActiveOnlineRoom(res.room);
            recordOnlineRoomResult(res.room);
          }
        })
        .finally(() => {
          setOnlineSettling(false);
        });
    },
    [recordOnlineRoomResult]
  );

  const handleRoomCreated = useCallback(
    (room: BasketRoom, newBalance?: number) => {
      if (typeof newBalance === 'number') onBalanceUpdate(newBalance);
      onlineSettledRef.current = false;
      setOnlineForfeitReason(null);
      setOnlineSettleError('');
      setReadyActionError('');
      setPopupChallenge(null);
      setActiveOnlineRoom(room);
      if (room.is_public) {
        setPublicChallenges((prev) =>
          prev.some((r) => r.id === room.id) ? prev : [room, ...prev]
        );
      }
    },
    [onBalanceUpdate]
  );

  // When Guest joins a room (from Private Code, Public List, or Real-Time Popup),
  // enter 'ready' waiting state (or 'playing' directly if server already started).
  const handleRoomJoined = useCallback(
    (room: BasketRoom, newBalance?: number) => {
      if (typeof newBalance === 'number') onBalanceUpdate(newBalance);
      onlineSettledRef.current = false;
      setOnlineForfeitReason(null);
      setOnlineSettleError('');
      setReadyActionError('');
      setPopupChallenge(null);
      setPrivateModalMode(null);
      setPublicModalOpen(false);
      hydrateProfiles([room]);
      setActiveOnlineRoom(room);
      if (room.status === 'playing') {
        setView('online_playing');
      }
    },
    [hydrateProfiles, onBalanceUpdate]
  );

  const handleRoomCancelled = useCallback(
    (roomId: string, newBalance?: number) => {
      if (typeof newBalance === 'number') onBalanceUpdate(newBalance);
      setPublicChallenges((prev) => prev.filter((r) => r.id !== roomId));
      setPopupChallenge((prev) => (prev && prev.id === roomId ? null : prev));
      setActiveOnlineRoom((prev) => (prev?.id === roomId ? null : prev));
      setReadyActionError('');
    },
    [onBalanceUpdate]
  );

  // Step 1 of 2-step Basket confirmation (matching Gomoku/Domino):
  // Clicking "Antre" (from popup OR "Defi Disponib" list) opens DEFI PIBLIK · AN ATANT
  // WITHOUT calling joinBasketRoom or deducting HTG until Host explicitly clicks "Jwe".
  const handleRequestPublicChallenge = useCallback(
    (room: BasketRoom) => {
      setPopupError('');
      if (!isSignedIn || !myUserIdRef.current) {
        onOpenAuth();
        return;
      }
      if (!room.is_free && room.stake > balanceRef.current) {
        setPopupError(`Balans ou ensifizan (${balanceRef.current} HTG).`);
        return;
      }
      if (pendingConfirmRef.current || activeOnlineRoomRef.current) return;

      const hostBadge = profilesById[room.host_id];
      const nextPending: PendingBasketConfirm = {
        role: 'guest',
        room,
        opponentId: room.host_id,
        opponentName: hostBadge?.username || room.host_username || 'Kreyatè a',
        opponentAvatarUrl: hostBadge?.avatar_url ?? room.host_avatar_url ?? null,
        hostConfirmed: false,
        lastPingAt: Date.now(),
      };
      guestJoinStartedRef.current = null;
      pendingConfirmRef.current = nextPending;
      setPendingConfirm(nextPending);
      setConfirmBusy(false);
      setConfirmError('');
      setPublicModalOpen(false);
      setPopupChallenge(null);
    },
    [isSignedIn, onOpenAuth, profilesById]
  );

  const handleDismissPopup = useCallback((roomId: string) => {
    dismissedPopupIdsRef.current.add(roomId);
    setPopupChallenge((prev) => (prev && prev.id === roomId ? null : prev));
    setPopupError('');
  }, []);

  // Broadcast-phase Cancel (Guest clicks Anile before Host clicks Jwe -> 0 HTG touched)
  const handleGuestCancelPending = useCallback(() => {
    const pend = pendingConfirmRef.current;
    const uid = myUserIdRef.current;
    if (pend && pend.role === 'guest' && uid) {
      dismissedPopupIdsRef.current.add(pend.room.id);
      void confirmChannelRef.current?.send({
        type: 'guest_cancelled',
        roomId: pend.room.id,
        guestId: uid,
      });
    }
    guestJoinStartedRef.current = null;
    pendingConfirmRef.current = null;
    setPendingConfirm(null);
    setConfirmBusy(false);
    setConfirmError('');
  }, []);

  // Broadcast-phase Host Cancel (Host clicks Anile before confirming -> 0 HTG touched, challenge stays open)
  const handleHostCancelPending = useCallback(() => {
    const pend = pendingConfirmRef.current;
    const uid = myUserIdRef.current;
    if (pend && pend.role === 'host' && uid) {
      void confirmChannelRef.current?.send({
        type: 'host_cancelled',
        roomId: pend.room.id,
        hostId: uid,
        guestId: pend.opponentId,
      });
    }
    hostConfirmedRoomIdRef.current = null;
    pendingConfirmRef.current = null;
    setPendingConfirm(null);
    setConfirmBusy(false);
    setConfirmError('');
  }, []);

  // Broadcast-phase Host Accept (Host clicks Jwe -> signals Guest to join & auto-starts 90s match)
  const handleHostAcceptPending = useCallback(() => {
    const pend = pendingConfirmRef.current;
    const uid = myUserIdRef.current;
    if (!pend || pend.role !== 'host' || !uid || pend.hostConfirmed) return;

    hostConfirmedRoomIdRef.current = pend.room.id;
    const updated: PendingBasketConfirm = {
      ...pend,
      hostConfirmed: true,
      confirmedAt: Date.now(),
    };
    pendingConfirmRef.current = updated;
    setPendingConfirm(updated);
    setConfirmBusy(true);
    setConfirmError('');

    void confirmChannelRef.current?.send({
      type: 'host_confirmed',
      roomId: pend.room.id,
      hostId: uid,
      guestId: pend.opponentId,
    });
  }, []);

  // DB 'ready' phase Host clicks "Jwe" ('ready' -> 'playing')
  const handleHostLaunchMatch = useCallback(async () => {
    const room = activeOnlineRoomRef.current;
    if (!room || readyBusyRef.current) return;
    setReadyActionError('');
    readyBusyRef.current = true;
    setReadyActionBusy(true);
    try {
      const res = await startBasketRoom(room.id);
      if (!res.ok || !res.room) {
        setReadyActionError(res.error || 'Pa kapab demare match la.');
        return;
      }
      hostConfirmedRoomIdRef.current = null;
      onlineSettledRef.current = false;
      setOnlineForfeitReason(null);
      setOnlineSettleError('');
      setActiveOnlineRoom(res.room);
      setView('online_playing');
    } finally {
      readyBusyRef.current = false;
      setReadyActionBusy(false);
    }
  }, []);

  // DB 'ready' phase: Host cancels ('ready' -> 'cancelled', refunds BOTH) OR Guest leaves ('ready' -> 'waiting', refunds Guest)
  const handleReadyCancel = useCallback(async () => {
    const room = activeOnlineRoomRef.current;
    if (!room || readyBusyRef.current) return;
    setReadyActionError('');
    readyBusyRef.current = true;
    setReadyActionBusy(true);
    try {
      const res = await cancelBasketRoom(room.id);
      if (!res.ok) {
        setReadyActionError(res.error || 'Pa kapab anile chanm nan.');
        return;
      }
      if (typeof res.newBalance === 'number') {
        onBalanceUpdateRef.current(res.newBalance);
      }
      setActiveOnlineRoom(null);
      setReadyActionError('');
      if (res.guestLeft) {
        // Avoid immediately re-popping the same challenge the Guest just cancelled
        dismissedPopupIdsRef.current.add(room.id);
      } else {
        setPublicChallenges((prev) => prev.filter((r) => r.id !== room.id));
      }
    } finally {
      readyBusyRef.current = false;
      setReadyActionBusy(false);
    }
  }, []);

  const handleResumeActiveRoom = useCallback(() => {
    if (!activeOnlineRoom) return;
    if (activeOnlineRoom.status === 'playing') {
      onlineSettledRef.current = false;
      setOnlineForfeitReason(null);
      setOnlineSettleError('');
      setView('online_playing');
      return;
    }
    if (activeOnlineRoom.status === 'ready') {
      // Ready modal automatically opens from state below
      return;
    }
    if (activeOnlineRoom.is_public) {
      setPublicModalOpen(true);
    } else {
      setPrivateModalMode(activeOnlineRoom.is_free ? 'free' : 'bet');
    }
  }, [activeOnlineRoom]);

  // Merge local Bot history + remote online PvP history for Basket stats strip
  const mergedHistory = useMemo(() => {
    const map = new Map<string, BasketMatchHistoryItem>();
    for (const item of basketHistory) map.set(item.id, item);
    for (const item of remoteHistory) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [basketHistory, remoteHistory]);

  const showReadyModal =
    isActiveTab &&
    view === 'lobby' &&
    activeOnlineRoom !== null &&
    activeOnlineRoom.status === 'ready' &&
    myUserId !== null;

  const showPendingConfirmModal =
    isActiveTab &&
    view === 'lobby' &&
    !showReadyModal &&
    pendingConfirm !== null;

  const isHostOfActiveRoom =
    activeOnlineRoom !== null && myUserId !== null && activeOnlineRoom.host_id === myUserId;

  if (view === 'online_playing' && activeOnlineRoom && myUserId) {
    return (
      <BasketOnlineCanvas
        key={activeOnlineRoom.id}
        room={activeOnlineRoom}
        myUserId={myUserId}
        isActiveTab={isActiveTab}
        isSettling={onlineSettling}
        settleError={onlineSettleError}
        forfeitReason={onlineForfeitReason}
        onForfeitExit={() =>
          triggerImmediateOnlineForfeit(
            'Ou te klike kite match Basket anliy lan anvan li fini. Match la konte kòm pèdi.',
            false
          )
        }
        onExitToLobby={handleExitOnlineToLobby}
        onFinishMatch={handleFinishOnlineMatch}
        onScoreSnapshot={handleOnlineScoreSnapshot}
        onRequestRoomSync={handleRequestOnlineRoomSync}
      />
    );
  }

  if (view === 'playing') {
    return (
      <BasketGameCanvas
        difficulty={difficulty}
        isActiveTab={isActiveTab}
        isBetMatch={matchMode === 'bet'}
        betAmount={activeBetAmount}
        isSettling={isSettling}
        settleInfo={settleInfo}
        forfeitInfo={forfeitInfo}
        onExitToLobby={handleExitToLobby}
        onForfeitExit={handleForfeitExit}
        onMatchFinished={handleMatchFinished}
        onScoreSnapshot={handleScoreSnapshot}
      />
    );
  }

  return (
    <>
      <BasketLobby
        balance={balance}
        isSignedIn={isSignedIn}
        isStartingBet={isStartingBet}
        betError={betError}
        basketHistory={mergedHistory}
        publicChallengesCount={publicChallenges.length}
        activeOnlineRoom={activeOnlineRoom}
        onStartFreeMatch={handleStartFreeMatch}
        onStartBetMatch={(amount) => {
          void handleStartBetMatch(amount);
        }}
        onOpenPrivateFree={() => {
          if (!isSignedIn) {
            onOpenAuth();
            return;
          }
          setPrivateModalMode('free');
        }}
        onOpenPrivateBet={() => {
          if (!isSignedIn) {
            onOpenAuth();
            return;
          }
          setPrivateModalMode('bet');
        }}
        onOpenPublicChallenges={() => {
          if (!isSignedIn) {
            onOpenAuth();
            return;
          }
          setPublicModalOpen(true);
        }}
        onResumeActiveRoom={handleResumeActiveRoom}
        onOpenAuth={onOpenAuth}
        onOpenWallet={onOpenWallet}
        onOpenHistory={onOpenHistory}
        onOpenRules={onOpenRules}
      />

      {privateModalMode && (
        <BasketPrivateRoomModal
          isFree={privateModalMode === 'free'}
          isSignedIn={isSignedIn}
          balance={balance}
          waitingRoom={
            activeOnlineRoom &&
            activeOnlineRoom.status === 'waiting' &&
            !activeOnlineRoom.is_public
              ? activeOnlineRoom
              : null
          }
          onClose={() => setPrivateModalMode(null)}
          onOpenAuth={onOpenAuth}
          onOpenWallet={onOpenWallet}
          onRoomCreated={handleRoomCreated}
          onRoomJoined={handleRoomJoined}
          onRoomCancelled={handleRoomCancelled}
        />
      )}

      {publicModalOpen && (
        <BasketPublicChallengeModal
          isSignedIn={isSignedIn}
          myUserId={myUserId}
          balance={balance}
          challenges={publicChallenges}
          profilesById={profilesById}
          onClose={() => setPublicModalOpen(false)}
          onOpenAuth={onOpenAuth}
          onOpenWallet={onOpenWallet}
          onChallengeCreated={handleRoomCreated}
          onChallengeJoined={handleRoomJoined}
          onRequestChallenge={handleRequestPublicChallenge}
          onChallengeCancelled={handleRoomCancelled}
        />
      )}

      {/* 2-step Broadcast Confirmation Modals (DEFI PIBLIK · AN ATANT / KONFIMASYON) */}
      {showPendingConfirmModal && pendingConfirm && pendingConfirm.role === 'guest' && (
        <BasketPendingHostModal
          room={pendingConfirm.room}
          hostProfile={profilesById[pendingConfirm.opponentId] ?? null}
          hostNameOverride={pendingConfirm.opponentName}
          hostAvatarOverride={pendingConfirm.opponentAvatarUrl}
          busy={confirmBusy}
          error={confirmError}
          onCancel={handleGuestCancelPending}
        />
      )}

      {showPendingConfirmModal && pendingConfirm && pendingConfirm.role === 'host' && (
        <BasketHostConfirmModal
          room={pendingConfirm.room}
          guestProfile={profilesById[pendingConfirm.opponentId] ?? null}
          guestNameOverride={pendingConfirm.opponentName}
          guestAvatarOverride={pendingConfirm.opponentAvatarUrl}
          busy={confirmBusy}
          error={confirmError}
          onLaunch={handleHostAcceptPending}
          onCancel={handleHostCancelPending}
        />
      )}

      {/* DB 'ready' Confirmation Modals (when room already locked in DB) */}
      {showReadyModal && activeOnlineRoom && isHostOfActiveRoom && (
        <BasketHostConfirmModal
          room={activeOnlineRoom}
          guestProfile={
            activeOnlineRoom.guest_id ? profilesById[activeOnlineRoom.guest_id] ?? null : null
          }
          busy={readyActionBusy}
          error={readyActionError}
          onLaunch={() => void handleHostLaunchMatch()}
          onCancel={() => void handleReadyCancel()}
        />
      )}

      {showReadyModal && activeOnlineRoom && !isHostOfActiveRoom && (
        <BasketPendingHostModal
          room={activeOnlineRoom}
          hostProfile={profilesById[activeOnlineRoom.host_id] ?? null}
          busy={readyActionBusy}
          error={readyActionError}
          onCancel={() => void handleReadyCancel()}
        />
      )}

      {/* Real-time & Tab-Entry Public Challenge Notification Popup (never shown to creator) */}
      {isActiveTab &&
        view === 'lobby' &&
        !showReadyModal &&
        !showPendingConfirmModal &&
        !activeOnlineRoom &&
        popupChallenge &&
        popupChallenge.host_id !== myUserId && (
          <BasketPublicChallengePopup
            challenge={popupChallenge}
            hostProfile={profilesById[popupChallenge.host_id] ?? null}
            accepting={false}
            error={popupError}
            onAccept={handleRequestPublicChallenge}
            onDismiss={handleDismissPopup}
          />
        )}
    </>
  );
}
