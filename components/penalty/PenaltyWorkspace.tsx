'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PENALTY_MIN_BET,
  PenaltyDifficulty,
  PenaltyMatchHistoryItem,
  PenaltyRoom,
  penaltyRoomToHistoryItem,
} from '@/lib/penalty';
import {
  PenaltyConfirmChannelHandle,
  PenaltyPlayerProfile,
  PenaltyPublicRoomEvent,
  cancelPenaltyRoom,
  fetchMyActivePenaltyRoom,
  fetchMyPenaltyMatchHistory,
  fetchPenaltyProfilesByIds,
  fetchPenaltyRoomById,
  fetchPublicPenaltyChallenges,
  finishPenaltyRoom,
  forfeitPenaltyBotBet,
  forfeitPenaltyBotBetKeepalive,
  forfeitPenaltyRoom,
  forfeitPenaltyRoomKeepalive,
  joinPenaltyRoom,
  openPenaltyConfirmChannel,
  settlePenaltyBotBet,
  startPenaltyBotBet,
  startPenaltyRoom,
  subscribeToPenaltyRoom,
  subscribeToPublicPenaltyChallenges,
} from '@/lib/penalty-service';
import { supabase } from '@/lib/supabase';
import { formatHTG } from '@/lib/types';
import PenaltyGameCanvas, {
  PenaltyMatchFinishPayload,
} from './PenaltyGameCanvas';
import PenaltyLobby from './PenaltyLobby';
import PenaltyOnlineCanvas from './PenaltyOnlineCanvas';
import {
  PenaltyHostConfirmModal,
  PenaltyPendingHostModal,
  PenaltyPrivateRoomModal,
  PenaltyPublicChallengeModal,
  PenaltyPublicChallengePopup,
} from './PenaltyOnlineModals';

interface PendingPenaltyConfirm {
  role: 'host' | 'guest';
  room: PenaltyRoom;
  opponentId: string;
  opponentName: string;
  opponentAvatarUrl: string | null;
  hostConfirmed: boolean;
  lastPingAt: number;
  confirmedAt?: number;
}

interface PenaltyWorkspaceProps {
  isActiveTab: boolean;
  isSignedIn: boolean;
  balance: number;
  penaltyHistory: PenaltyMatchHistoryItem[];
  onRecordPenaltyHistory: (item: PenaltyMatchHistoryItem) => void;
  onBalanceUpdate: (nextBalance: number) => void;
  onOpenAuth: () => void;
  onOpenWallet: (tab: 'deposit' | 'withdraw') => void;
  onOpenHistory: () => void;
  onOpenRules: () => void;
  onMatchActiveChange: (active: boolean) => void;
}

export default function PenaltyWorkspace({
  isActiveTab,
  isSignedIn,
  balance,
  penaltyHistory,
  onRecordPenaltyHistory,
  onBalanceUpdate,
  onOpenAuth,
  onOpenWallet,
  onOpenHistory,
  onOpenRules,
  onMatchActiveChange,
}: PenaltyWorkspaceProps) {
  const [view, setView] = useState<'lobby' | 'playing' | 'online_playing'>('lobby');
  const [matchKey, setMatchKey] = useState(1);
  const [difficulty, setDifficulty] = useState<PenaltyDifficulty>('medium');
  const [myUserId, setMyUserId] = useState<string | null>(null);

  // Bot Lejand bet state
  const [isBetMatch, setIsBetMatch] = useState(false);
  const [activeBetMatchId, setActiveBetMatchId] = useState<string | null>(null);
  const [activeBetAmount, setActiveBetAmount] = useState(0);
  const [isStartingBet, setIsStartingBet] = useState(false);
  const [betError, setBetError] = useState('');
  const [isSettlingBet, setIsSettlingBet] = useState(false);
  const [betSettleMessage, setBetSettleMessage] = useState('');

  // Isolated online multiplayer state
  const [needsSqlSetup, setNeedsSqlSetup] = useState(false);
  const [publicChallenges, setPublicChallenges] = useState<PenaltyRoom[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, PenaltyPlayerProfile>>({});
  const [activeOnlineRoom, setActiveOnlineRoom] = useState<PenaltyRoom | null>(null);
  const [remoteHistory, setRemoteHistory] = useState<PenaltyMatchHistoryItem[]>([]);
  const [privateModalMode, setPrivateModalMode] = useState<'free' | 'bet' | null>(null);
  const [publicModalOpen, setPublicModalOpen] = useState(false);
  const [popupChallenge, setPopupChallenge] = useState<PenaltyRoom | null>(null);
  const [popupError, setPopupError] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<PendingPenaltyConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [readyActionBusy, setReadyActionBusy] = useState(false);
  const [readyActionError, setReadyActionError] = useState('');
  const [onlineSettling, setOnlineSettling] = useState(false);
  const [onlineSettleError, setOnlineSettleError] = useState('');
  const [onlineForfeitReason, setOnlineForfeitReason] = useState<string | null>(null);

  // Guard refs against double-debit, double-settle, duplicate listeners & stale closures
  const startingBetRef = useRef(false);
  const settledMatchIdsRef = useRef<Set<string>>(new Set());
  const onlineSettledRef = useRef(false);
  const readyBusyRef = useRef(false);
  const pendingConfirmRef = useRef<PendingPenaltyConfirm | null>(null);
  const confirmChannelRef = useRef<PenaltyConfirmChannelHandle | null>(null);
  const guestJoinStartedRef = useRef<string | null>(null);
  const hostConfirmedRoomIdRef = useRef<string | null>(null);
  const dismissedPopupIdsRef = useRef<Set<string>>(new Set());
  const accessTokenRef = useRef<string | null>(null);
  const myProfileRef = useRef<PenaltyPlayerProfile | null>(null);
  const myUserIdRef = useRef<string | null>(null);
  const activeBetMatchIdRef = useRef<string | null>(null);
  const activeBetAmountRef = useRef(0);
  const activeOnlineRoomRef = useRef<PenaltyRoom | null>(null);
  const isBetMatchRef = useRef(false);
  const viewRef = useRef<'lobby' | 'playing' | 'online_playing'>('lobby');
  const prevIsActiveTabRef = useRef(isActiveTab);
  const balanceRef = useRef(balance);
  const liveScoreRef = useRef({ myScore: 0, botScore: 0, wentToSuddenDeath: false });
  const liveOnlineScoreRef = useRef({ hostScore: 0, guestScore: 0, wentToSuddenDeath: false });
  const onBalanceUpdateRef = useRef(onBalanceUpdate);
  const onRecordPenaltyHistoryRef = useRef(onRecordPenaltyHistory);

  useEffect(() => {
    activeBetMatchIdRef.current = activeBetMatchId;
    activeBetAmountRef.current = activeBetAmount;
    activeOnlineRoomRef.current = activeOnlineRoom;
    isBetMatchRef.current = isBetMatch;
    myUserIdRef.current = myUserId;
    viewRef.current = view;
    balanceRef.current = balance;
    pendingConfirmRef.current = pendingConfirm;
    onBalanceUpdateRef.current = onBalanceUpdate;
    onRecordPenaltyHistoryRef.current = onRecordPenaltyHistory;
  }, [
    activeBetMatchId,
    activeBetAmount,
    activeOnlineRoom,
    isBetMatch,
    myUserId,
    view,
    balance,
    pendingConfirm,
    onBalanceUpdate,
    onRecordPenaltyHistory,
  ]);

  // Track Supabase session user ID & access token for keepalive forfeit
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

  // Load own profile (username + avatar_url) for 2-step confirmation modal broadcasts
  useEffect(() => {
    if (!myUserId || !isSignedIn) {
      myProfileRef.current = null;
      return;
    }
    let active = true;
    void fetchPenaltyProfilesByIds([myUserId]).then((map) => {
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

  // Hide outer tab bar while any Penalty match is active
  useEffect(() => {
    onMatchActiveChange(isActiveTab && (view === 'playing' || view === 'online_playing'));
  }, [isActiveTab, view, onMatchActiveChange]);

  useEffect(() => {
    return () => {
      onMatchActiveChange(false);
    };
  }, [onMatchActiveChange]);

  const hydrateProfiles = useCallback((rooms: PenaltyRoom[]) => {
    const ids: string[] = [];
    for (const r of rooms) {
      if (r.host_id) ids.push(r.host_id);
      if (r.guest_id) ids.push(r.guest_id);
    }
    if (ids.length === 0) return;
    void fetchPenaltyProfilesByIds(ids).then((map) => {
      if (Object.keys(map).length === 0) return;
      setProfilesById((prev) => ({ ...prev, ...map }));
    });
  }, []);

  const refreshServerBalance = useCallback((uid: string | null) => {
    if (!uid || !supabase) return;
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
  }, []);

  const maybeShowPopup = useCallback(
    (room: PenaltyRoom) => {
      const uid = myUserIdRef.current;
      if (!uid) return;
      if (!room.is_public || room.status !== 'waiting') return;
      if (room.host_id === uid) return; // creator NEVER receives own notification
      if (dismissedPopupIdsRef.current.has(room.id)) return;
      if (viewRef.current !== 'lobby') return;
      if (activeOnlineRoomRef.current !== null) return;

      hydrateProfiles([room]);
      setPopupError('');
      setPopupChallenge((prev) => (prev && prev.id === room.id ? prev : room));
    },
    [hydrateProfiles]
  );

  // Immediately clear Penalty popups/confirm overlays when switching away from Penalty tab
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

  // Strictly isolated public challenge board, automatic fetch-on-tab-switch popup,
  // real-time INSERT/UPDATE notifications & active room sync (ONLY when Penalty tab is active)
  useEffect(() => {
    if (!isActiveTab || !isSignedIn || !supabase) return;
    let active = true;

    const refreshLobby = () => {
      const uid = myUserIdRef.current;

      void Promise.all([
        fetchPublicPenaltyChallenges(),
        uid ? fetchMyActivePenaltyRoom(uid) : Promise.resolve(null),
      ]).then(([publicRes, myActiveRoom]) => {
        if (!active) return;

        setNeedsSqlSetup(publicRes.missingSql);
        const rows = publicRes.rooms;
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
                prev.guest_id === myActiveRoom.guest_id
              ) {
                return prev;
              }
              return myActiveRoom;
            });
            setPopupChallenge(null);
            setPopupError('');
            return;
          }

          setActiveOnlineRoom((prev) =>
            prev &&
            (prev.status === 'finished' ||
              prev.status === 'forfeited' ||
              prev.status === 'draw')
              ? prev
              : null
          );
        }

        if (!uid || viewRef.current !== 'lobby' || activeOnlineRoomRef.current !== null) {
          setPopupChallenge((prev) => {
            if (!prev) return null;
            return rows.some((r) => r.id === prev.id && r.status === 'waiting')
              ? prev
              : null;
          });
          return;
        }

        const currentStillValid = (prev: PenaltyRoom | null) =>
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
        void fetchMyPenaltyMatchHistory(uid).then((items) => {
          if (active) setRemoteHistory(items.slice(0, 100));
        });
      }
    };

    const handleRealtimeEvent = (event: PenaltyPublicRoomEvent) => {
      if (!active) return;
      const { eventType, newRoom, oldId } = event;
      const currentActive = activeOnlineRoomRef.current;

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

      if (
        eventType === 'INSERT' &&
        newRoom &&
        newRoom.is_public &&
        newRoom.status === 'waiting'
      ) {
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
    const unsub = subscribeToPublicPenaltyChallenges(handleRealtimeEvent);
    const poll = window.setInterval(refreshLobby, 6000);

    return () => {
      active = false;
      unsub();
      window.clearInterval(poll);
    };
  }, [isActiveTab, isSignedIn, myUserId, hydrateProfiles, maybeShowPopup]);

  const recordOnlineRoomResult = useCallback((room: PenaltyRoom) => {
    const uid = myUserIdRef.current;
    if (!uid) return;
    const item = penaltyRoomToHistoryItem(room, uid);
    if (!item) return;
    onRecordPenaltyHistoryRef.current(item);
    setRemoteHistory((prev) =>
      prev.some((x) => x.id === item.id) ? prev : [item, ...prev]
    );
  }, []);

  // Watch active online room continuously ('waiting' -> 'ready' -> 'playing' -> finished/forfeited/draw)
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
    const applyUpdate = (updated: PenaltyRoom) => {
      if (!active) return;
      hydrateProfiles([updated]);
      setActiveOnlineRoom(updated);

      if (updated.status === 'ready') {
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
          setView('online_playing');
        }
      } else if (
        updated.status === 'finished' ||
        updated.status === 'forfeited' ||
        updated.status === 'draw'
      ) {
        onlineSettledRef.current = true;
        recordOnlineRoomResult(updated);
        if (!updated.is_free) {
          refreshServerBalance(myUserIdRef.current);
        }
      } else if (updated.status === 'cancelled') {
        if (!updated.is_free) {
          refreshServerBalance(myUserIdRef.current);
        }
        setActiveOnlineRoom(null);
        setReadyActionBusy(false);
        setReadyActionError('');
        if (viewRef.current === 'online_playing') setView('lobby');
      }
    };

    const unsub = subscribeToPenaltyRoom(activeOnlineRoomId, applyUpdate);
    const pollMs = activeOnlineRoomStatus === 'playing' ? 3000 : 2000;
    const poll = window.setInterval(() => {
      void fetchPenaltyRoomById(activeOnlineRoomId).then((room) => {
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
    refreshServerBalance,
  ]);

  // Dedicated 2-step confirmation Realtime channel (`penalty-confirm-${roomId}`) + 2s fallback polling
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

    const autoStartIfHostConfirmed = (room: PenaltyRoom) => {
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
      void startPenaltyRoom(room.id)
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

    const handleConfirmEvent = (
      evt: Parameters<Parameters<typeof openPenaltyConfirmChannel>[1]>[0]
    ) => {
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
          const refreshed: PendingPenaltyConfirm = {
            ...currPend,
            opponentName: evt.guestUsername || currPend.opponentName,
            opponentAvatarUrl: evt.guestAvatarUrl ?? currPend.opponentAvatarUrl,
            lastPingAt: Date.now(),
          };
          pendingConfirmRef.current = refreshed;
          setPendingConfirm(refreshed);
          return;
        }
        const nextHostConfirm: PendingPenaltyConfirm = {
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
        void fetchPenaltyProfilesByIds([evt.guestId]).then((map) => {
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

        void joinPenaltyRoom({ roomId: evt.roomId }).then((res) => {
          if (cancelled) return;
          if (!res.ok || !res.room) {
            const msg = res.error || 'Defi Pènalte sa a pa disponib ankò.';
            void confirmChannelRef.current?.send({
              type: 'guest_join_failed',
              roomId: evt.roomId,
              guestId: uid,
              error: msg,
            });
            clearPending();
            setPopupError(msg);
            return;
          }

          if (typeof res.newBalance === 'number') {
            onBalanceUpdateRef.current(res.newBalance);
          }

          void confirmChannelRef.current?.send({
            type: 'guest_joined',
            roomId: evt.roomId,
            guestId: uid,
          });

          setPublicChallenges((prev) => prev.filter((r) => r.id !== evt.roomId));
          setPopupChallenge(null);
          setPublicModalOpen(false);
          setPrivateModalMode(null);
          hydrateProfiles([res.room]);
          onlineSettledRef.current = false;
          setOnlineForfeitReason(null);
          setOnlineSettleError('');
          setReadyActionError('');
          clearPending();
          setActiveOnlineRoom(res.room);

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
          void fetchPenaltyRoomById(evt.roomId).then((fresh) => {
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

    const handle = openPenaltyConfirmChannel(confirmRoomId, handleConfirmEvent, () => {
      if (cancelled) return;
      sendGuestPing();
    });
    confirmChannelRef.current = handle;

    const pollId = window.setInterval(() => {
      if (cancelled) return;
      const uid = myUserIdRef.current;
      const currPend = pendingConfirmRef.current;
      if (!uid) return;

      if (currPend?.role === 'guest' && currPend.room.id === confirmRoomId) {
        if (guestJoinStartedRef.current !== confirmRoomId) {
          sendGuestPing();
        }
        void fetchPenaltyRoomById(confirmRoomId).then((latest) => {
          if (cancelled || !pendingConfirmRef.current) return;
          if (!latest || latest.status === 'cancelled') {
            clearPending();
            return;
          }
          if (latest.status === 'playing' && latest.guest_id === uid) {
            clearPending();
            hydrateProfiles([latest]);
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
          clearPending();
          return;
        }

        void fetchPenaltyRoomById(confirmRoomId).then((latest) => {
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

  // Bot Lejand auto-forfeit
  const executeForfeit = useCallback((useKeepalive: boolean) => {
    const matchId = activeBetMatchIdRef.current;
    const betAmt = activeBetAmountRef.current;
    if (!matchId || settledMatchIdsRef.current.has(matchId)) return;

    settledMatchIdsRef.current.add(matchId);
    activeBetMatchIdRef.current = null;
    setActiveBetMatchId(null);

    const score = liveScoreRef.current;
    onRecordPenaltyHistoryRef.current({
      id: `pen-forfeit-${matchId}`,
      date: new Date().toISOString(),
      mode: 'bet_bot',
      difficulty: 'legend',
      myScore: score.myScore,
      botScore: score.botScore,
      result: 'loss',
      wentToSuddenDeath: score.wentToSuddenDeath,
      betAmount: betAmt,
      netChange: -betAmt,
      forfeited: true,
    });

    if (useKeepalive) {
      forfeitPenaltyBotBetKeepalive(matchId, accessTokenRef.current);
    } else {
      void forfeitPenaltyBotBet(matchId).then((res) => {
        if (typeof res.newBalance === 'number') {
          onBalanceUpdateRef.current(res.newBalance);
        }
      });
    }

    setIsBetMatch(false);
    setActiveBetAmount(0);
    setBetError(`Match Pari a abandone e konte kòm pèdi (-${formatHTG(betAmt)}).`);
    setView('lobby');
  }, []);

  // Online PvP auto-forfeit
  const executeOnlineForfeit = useCallback(
    (reason: string, useKeepalive: boolean) => {
      const room = activeOnlineRoomRef.current;
      if (!room || room.status !== 'playing' || onlineSettledRef.current) return;
      onlineSettledRef.current = true;
      setOnlineForfeitReason(reason);

      if (useKeepalive) {
        forfeitPenaltyRoomKeepalive(room.id, accessTokenRef.current);
      }

      void forfeitPenaltyRoom(room.id).then((res) => {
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

  // Auto-forfeit if user switches tabs away from Penalty mid-match
  useEffect(() => {
    const wasActive = prevIsActiveTabRef.current;
    prevIsActiveTabRef.current = isActiveTab;
    if (wasActive && !isActiveTab) {
      if (
        viewRef.current === 'online_playing' &&
        activeOnlineRoomRef.current?.status === 'playing'
      ) {
        executeOnlineForfeit(
          'Ou te kite onglet Pènalte la pandan match anliy lan. Match la pèdi otomatikman.',
          true
        );
      } else if (
        viewRef.current === 'playing' &&
        isBetMatchRef.current &&
        activeBetMatchIdRef.current
      ) {
        executeForfeit(false);
      }
    }
  }, [isActiveTab, executeForfeit, executeOnlineForfeit]);

  // Browser-level auto-forfeit for active Bot Lejand Bet matches
  useEffect(() => {
    if (view !== 'playing' || !isBetMatch || !activeBetMatchId) return;

    const handleVisibilityChange = () => {
      if (document.hidden && activeBetMatchIdRef.current) {
        executeForfeit(true);
      }
    };
    const handlePageHide = () => {
      if (activeBetMatchIdRef.current) {
        executeForfeit(true);
      }
    };
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (activeBetMatchIdRef.current) {
        executeForfeit(true);
        e.preventDefault();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [view, isBetMatch, activeBetMatchId, executeForfeit]);

  // Browser-level auto-forfeit for active Online PvP Penalty matches
  const isLiveOnlineActive =
    isActiveTab &&
    view === 'online_playing' &&
    activeOnlineRoom?.status === 'playing' &&
    onlineForfeitReason === null &&
    !onlineSettling;

  useEffect(() => {
    if (!isLiveOnlineActive) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        executeOnlineForfeit(
          'Ou te kite onglet oswa navigatè a pandan match anliy lan. Match la pèdi otomatikman.',
          true
        );
      }
    };
    const handlePageHide = () => {
      executeOnlineForfeit(
        'Ou te fèmen oswa kite paj la pandan match anliy lan. Match la pèdi otomatikman.',
        true
      );
    };
    const handleBeforeUnload = () => {
      const room = activeOnlineRoomRef.current;
      if (!room || room.status !== 'playing' || onlineSettledRef.current) return;
      forfeitPenaltyRoomKeepalive(room.id, accessTokenRef.current);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isLiveOnlineActive, executeOnlineForfeit]);

  // Also forfeit on unmount if an online staked match is still active (e.g. tab unmount in TizeApp)
  useEffect(() => {
    const settledMatchIds = settledMatchIdsRef.current;
    return () => {
      const room = activeOnlineRoomRef.current;
      if (
        viewRef.current === 'online_playing' &&
        room &&
        room.status === 'playing' &&
        !onlineSettledRef.current
      ) {
        onlineSettledRef.current = true;
        forfeitPenaltyRoomKeepalive(room.id, accessTokenRef.current);
      } else if (
        viewRef.current === 'playing' &&
        isBetMatchRef.current &&
        activeBetMatchIdRef.current &&
        !settledMatchIds.has(activeBetMatchIdRef.current)
      ) {
        settledMatchIds.add(activeBetMatchIdRef.current);
        forfeitPenaltyBotBetKeepalive(
          activeBetMatchIdRef.current,
          accessTokenRef.current
        );
      }
    };
  }, []);

  const handleStartFreeMatch = useCallback(() => {
    setBetError('');
    setBetSettleMessage('');
    setIsSettlingBet(false);
    setPopupChallenge(null);
    setDifficulty('medium');
    setIsBetMatch(false);
    setActiveBetMatchId(null);
    setActiveBetAmount(0);
    liveScoreRef.current = { myScore: 0, botScore: 0, wentToSuddenDeath: false };
    setMatchKey((k) => k + 1);
    setView('playing');
  }, []);

  const handleStartBetMatch = useCallback(
    async (requestedAmount: number) => {
      if (startingBetRef.current) return;
      if (!isSignedIn) {
        onOpenAuth();
        return;
      }

      const amount = Math.round(requestedAmount);
      if (amount < PENALTY_MIN_BET) {
        setBetError(`Miz minimòm lan se ${formatHTG(PENALTY_MIN_BET)}.`);
        return;
      }
      if (amount > balance) {
        setBetError(`Balans ensifizan (${formatHTG(balance)}).`);
        return;
      }

      startingBetRef.current = true;
      setIsStartingBet(true);
      setBetError('');
      setBetSettleMessage('');
      setIsSettlingBet(false);
      setPopupChallenge(null);

      const res = await startPenaltyBotBet(amount);
      startingBetRef.current = false;
      setIsStartingBet(false);

      if (!res.ok || !res.matchId) {
        setBetError(res.error || 'Pa kapab lanse pari Pènalte la.');
        return;
      }

      if (typeof res.newBalance === 'number') {
        onBalanceUpdate(res.newBalance);
      }

      settledMatchIdsRef.current.delete(res.matchId);
      setDifficulty('legend');
      setIsBetMatch(true);
      setActiveBetMatchId(res.matchId);
      setActiveBetAmount(res.betAmount ?? amount);
      liveScoreRef.current = { myScore: 0, botScore: 0, wentToSuddenDeath: false };
      setMatchKey((k) => k + 1);
      setView('playing');
    },
    [balance, isSignedIn, onBalanceUpdate, onOpenAuth]
  );

  const handleMatchFinish = useCallback((payload: PenaltyMatchFinishPayload) => {
    const matchId = activeBetMatchIdRef.current;
    const betAmt = activeBetAmountRef.current;

    if (!isBetMatchRef.current || !matchId) {
      onRecordPenaltyHistoryRef.current({
        id: `pen-free-${Date.now()}`,
        date: new Date().toISOString(),
        mode: 'free_bot',
        difficulty: payload.difficulty,
        myScore: payload.myScore,
        botScore: payload.botScore,
        result: payload.result,
        wentToSuddenDeath: payload.wentToSuddenDeath,
        betAmount: 0,
        netChange: 0,
      });
      return;
    }

    if (settledMatchIdsRef.current.has(matchId)) return;
    settledMatchIdsRef.current.add(matchId);
    activeBetMatchIdRef.current = null;
    setActiveBetMatchId(null);

    const netChange =
      payload.result === 'win'
        ? betAmt
        : payload.result === 'draw'
        ? 0
        : -betAmt;

    onRecordPenaltyHistoryRef.current({
      id: `pen-bet-${matchId}`,
      date: new Date().toISOString(),
      mode: 'bet_bot',
      difficulty: 'legend',
      myScore: payload.myScore,
      botScore: payload.botScore,
      result: payload.result,
      wentToSuddenDeath: payload.wentToSuddenDeath,
      betAmount: betAmt,
      netChange,
    });

    setIsSettlingBet(true);
    void settlePenaltyBotBet({
      matchId,
      result: payload.result,
      myScore: payload.myScore,
      botScore: payload.botScore,
      wentToSuddenDeath: payload.wentToSuddenDeath,
    }).then((res) => {
      setIsSettlingBet(false);
      if (res.ok) {
        if (typeof res.newBalance === 'number') {
          onBalanceUpdateRef.current(res.newBalance);
        }
        if (payload.result === 'win') {
          setBetSettleMessage(`Peman 2× (${formatHTG(betAmt * 2)}) kredite.`);
        } else if (payload.result === 'draw') {
          setBetSettleMessage(`Miz ${formatHTG(betAmt)} ranbouse.`);
        } else {
          setBetSettleMessage('Bot Lejand ranpòte pari sa a.');
        }
      } else {
        setBetSettleMessage(res.error || 'Erè pandan reglman pari a.');
      }
    });
  }, []);

  const handleFinishOnlineMatch = useCallback(
    (hostScore: number, guestScore: number, wentToSuddenDeath: boolean) => {
      const room = activeOnlineRoomRef.current;
      if (!room || onlineSettledRef.current) return;
      onlineSettledRef.current = true;
      setOnlineSettling(true);
      setOnlineSettleError('');

      void finishPenaltyRoom({
        roomId: room.id,
        hostScore,
        guestScore,
        wentToSuddenDeath,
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

  const handleExitMatch = useCallback(() => {
    if (isBetMatchRef.current && activeBetMatchIdRef.current) {
      executeForfeit(false);
      return;
    }
    setIsBetMatch(false);
    setActiveBetMatchId(null);
    setActiveBetAmount(0);
    setBetSettleMessage('');
    setView('lobby');
  }, [executeForfeit]);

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

  const handleRoomCreated = useCallback(
    (room: PenaltyRoom, newBalance?: number) => {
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

  const handleRoomJoined = useCallback(
    (room: PenaltyRoom, newBalance?: number) => {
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

  // Step 1 of 2-step confirmation: open DEFI PIBLIK · AN ATANT without deducting HTG yet
  const handleRequestPublicChallenge = useCallback(
    (room: PenaltyRoom) => {
      setPopupError('');
      if (!isSignedIn || !myUserIdRef.current) {
        onOpenAuth();
        return;
      }
      if (!room.is_free && room.stake > balanceRef.current) {
        setPopupError(`Balans ou ensifizan (${formatHTG(balanceRef.current)}).`);
        return;
      }
      if (pendingConfirmRef.current || activeOnlineRoomRef.current) return;

      const hostBadge = profilesById[room.host_id];
      const nextPending: PendingPenaltyConfirm = {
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

  const handleHostAcceptPending = useCallback(() => {
    const pend = pendingConfirmRef.current;
    const uid = myUserIdRef.current;
    if (!pend || pend.role !== 'host' || !uid || pend.hostConfirmed) return;

    hostConfirmedRoomIdRef.current = pend.room.id;
    const updated: PendingPenaltyConfirm = {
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

  const handleHostLaunchMatch = useCallback(async () => {
    const room = activeOnlineRoomRef.current;
    if (!room || readyBusyRef.current) return;
    setReadyActionError('');
    readyBusyRef.current = true;
    setReadyActionBusy(true);
    try {
      const res = await startPenaltyRoom(room.id);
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

  const handleReadyCancel = useCallback(async () => {
    const room = activeOnlineRoomRef.current;
    if (!room || readyBusyRef.current) return;
    setReadyActionError('');
    readyBusyRef.current = true;
    setReadyActionBusy(true);
    try {
      const res = await cancelPenaltyRoom(room.id);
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
    if (activeOnlineRoom.status === 'ready') return;
    if (activeOnlineRoom.is_public) {
      setPublicModalOpen(true);
    } else {
      setPrivateModalMode(activeOnlineRoom.is_free ? 'free' : 'bet');
    }
  }, [activeOnlineRoom]);

  const mergedHistory = useMemo(() => {
    const map = new Map<string, PenaltyMatchHistoryItem>();
    for (const item of penaltyHistory) map.set(item.id, item);
    for (const item of remoteHistory) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [penaltyHistory, remoteHistory]);

  const showReadyModal =
    isActiveTab &&
    view === 'lobby' &&
    activeOnlineRoom !== null &&
    activeOnlineRoom.status === 'ready' &&
    myUserId !== null;

  const showPendingConfirmModal =
    isActiveTab && view === 'lobby' && !showReadyModal && pendingConfirm !== null;

  const isHostOfActiveRoom =
    activeOnlineRoom !== null &&
    myUserId !== null &&
    activeOnlineRoom.host_id === myUserId;

  if (view === 'online_playing' && activeOnlineRoom && myUserId) {
    return (
      <PenaltyOnlineCanvas
        key={activeOnlineRoom.id}
        room={activeOnlineRoom}
        myUserId={myUserId}
        isSettling={onlineSettling}
        settleError={onlineSettleError}
        forfeitReason={onlineForfeitReason}
        onForfeitExit={() =>
          executeOnlineForfeit(
            'Ou te klike kite match Pènalte anliy lan anvan li fini. Match la konte kòm pèdi.',
            false
          )
        }
        onExitToLobby={handleExitOnlineToLobby}
        onFinishMatch={handleFinishOnlineMatch}
        onScoreSnapshot={(hostScore, guestScore, wentToSuddenDeath) => {
          liveOnlineScoreRef.current = { hostScore, guestScore, wentToSuddenDeath };
        }}
      />
    );
  }

  if (view === 'playing') {
    return (
      <PenaltyGameCanvas
        key={matchKey}
        difficulty={difficulty}
        isBetMatch={isBetMatch}
        betAmount={activeBetAmount}
        isSettlingBet={isSettlingBet}
        betSettleMessage={betSettleMessage}
        onLiveScoreChange={(score) => {
          liveScoreRef.current = score;
        }}
        onMatchFinish={handleMatchFinish}
        onExit={handleExitMatch}
        onRestartFree={isBetMatch ? undefined : handleStartFreeMatch}
      />
    );
  }

  return (
    <>
      <PenaltyLobby
        balance={balance}
        isSignedIn={isSignedIn}
        isStartingBet={isStartingBet}
        betError={betError}
        penaltyHistory={mergedHistory}
        publicChallengesCount={publicChallenges.length}
        activeOnlineRoom={activeOnlineRoom}
        needsSqlSetup={needsSqlSetup}
        onStartFreeMatch={handleStartFreeMatch}
        onStartBetMatch={handleStartBetMatch}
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
        <PenaltyPrivateRoomModal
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
          onMissingSql={() => setNeedsSqlSetup(true)}
        />
      )}

      {publicModalOpen && (
        <PenaltyPublicChallengeModal
          isSignedIn={isSignedIn}
          myUserId={myUserId}
          balance={balance}
          challenges={publicChallenges}
          profilesById={profilesById}
          onClose={() => setPublicModalOpen(false)}
          onOpenAuth={onOpenAuth}
          onOpenWallet={onOpenWallet}
          onChallengeCreated={handleRoomCreated}
          onRequestChallenge={handleRequestPublicChallenge}
          onChallengeCancelled={handleRoomCancelled}
          onMissingSql={() => setNeedsSqlSetup(true)}
        />
      )}

      {/* 2-step Broadcast Confirmation Modals */}
      {showPendingConfirmModal && pendingConfirm && pendingConfirm.role === 'guest' && (
        <PenaltyPendingHostModal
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
        <PenaltyHostConfirmModal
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

      {/* DB 'ready' Confirmation Modals */}
      {showReadyModal && activeOnlineRoom && isHostOfActiveRoom && (
        <PenaltyHostConfirmModal
          room={activeOnlineRoom}
          guestProfile={
            activeOnlineRoom.guest_id
              ? profilesById[activeOnlineRoom.guest_id] ?? null
              : null
          }
          busy={readyActionBusy}
          error={readyActionError}
          onLaunch={() => void handleHostLaunchMatch()}
          onCancel={() => void handleReadyCancel()}
        />
      )}

      {showReadyModal && activeOnlineRoom && !isHostOfActiveRoom && (
        <PenaltyPendingHostModal
          room={activeOnlineRoom}
          hostProfile={profilesById[activeOnlineRoom.host_id] ?? null}
          busy={readyActionBusy}
          error={readyActionError}
          onCancel={() => void handleReadyCancel()}
        />
      )}

      {/* Real-time & Tab-Entry Public Challenge Popup (never shown to creator) */}
      {isActiveTab &&
        view === 'lobby' &&
        !showReadyModal &&
        !showPendingConfirmModal &&
        !activeOnlineRoom &&
        popupChallenge &&
        popupChallenge.host_id !== myUserId && (
          <PenaltyPublicChallengePopup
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
