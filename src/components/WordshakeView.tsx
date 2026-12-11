import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  Copy,
  Delete,
  HelpCircle,
  LogOut,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { playTone } from '../lib/audio';
import { useRoomSocket } from '../lib/useRoomSocket';
import { CardHeaderSnowOverlay, HollySprig, SnowCapOverlay } from './FestiveDecor';
import type { ActiveRoomSession, AuthUser, RoomSnapshot } from '../types';

interface WordshakeViewProps {
  authUser: AuthUser | null;
  activeRoom: ActiveRoomSession | null;
  onEnterRoom: (session: ActiveRoomSession) => void;
  onLeaveRoom: () => void;
}

interface SoloWordshakeSessionState {
  sessionId: string;
  grid: string[];
  durationSec: number;
  endsAt: number;
  score: number;
  words: Array<{ word: string; points: number }>;
  status: 'PLAYING' | 'FINISHED';
}

const DEFAULT_ORDER = Array.from({ length: 16 }, (_, i) => i);

function formatClock(secondsLeft: number): string {
  const safe = Math.max(0, Math.floor(secondsLeft));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function WordshakeView({
  authUser,
  activeRoom,
  onEnterRoom,
  onLeaveRoom,
}: WordshakeViewProps) {
  const isWordshakeRoom = activeRoom?.initialState.mode === 'wordshake';
  const [mode, setMode] = useState<'solo' | 'multiplayer'>(
    isWordshakeRoom ? 'multiplayer' : 'solo'
  );
  const [muted, setMuted] = useState(false);
  const [showRules, setShowRules] = useState(false);

  // Solo state
  const [soloDurationSec, setSoloDurationSec] = useState(180);
  const [soloSession, setSoloSession] = useState<SoloWordshakeSessionState | null>(null);
  const [soloLoading, setSoloLoading] = useState(false);
  const [soloError, setSoloError] = useState<string | null>(null);
  const [soloFeedback, setSoloFeedback] = useState<string | null>(null);

  // Shared 4x4 builder state
  const [tileOrder, setTileOrder] = useState<number[]>(DEFAULT_ORDER);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(0);

  // Multiplayer Lobby Form state
  const [hostName, setHostName] = useState(authUser?.name || '');
  const [roomTitle, setRoomTitle] = useState('Festive Wordshake Arena');
  const [roomDurationSec, setRoomDurationSec] = useState(180);
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState(authUser?.name || '');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [roomActionLoading, setRoomActionLoading] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [roomFeedback, setRoomFeedback] = useState<string | null>(null);

  const prevRoomWordCountRef = useRef<number>(0);

  const {
    roomState,
    connected,
    errorMsg: wsError,
    roomNotice,
    clearError,
    clearNotice,
    sendAction,
  } = useRoomSocket(isWordshakeRoom ? activeRoom : null);

  useEffect(() => {
    if (authUser?.name) {
      setHostName((prev) => prev || authUser.name);
      setJoinName((prev) => prev || authUser.name);
    }
  }, [authUser?.name]);

  useEffect(() => {
    if (isWordshakeRoom) {
      setMode('multiplayer');
    }
  }, [isWordshakeRoom]);

  const startSoloSprint = useCallback(async (duration = soloDurationSec) => {
    setSoloLoading(true);
    setSoloError(null);
    setSoloFeedback(null);
    setSelectedIndices([]);
    setTileOrder(DEFAULT_ORDER);
    try {
      const res = await fetch('/api/wordshake/solo/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ durationSec: duration }),
      });
      const data = (await res.json()) as SoloWordshakeSessionState & { error?: string };
      if (!res.ok) {
        setSoloError(data.error || 'Could not start Wordshake sprint.');
        return;
      }
      setSoloSession(data);
      setSecondsLeft(Math.max(0, Math.ceil((data.endsAt - Date.now()) / 1000)));
      playTone('chime', muted);
    } catch {
      setSoloError('Network error while starting Wordshake.');
    } finally {
      setSoloLoading(false);
    }
  }, [soloDurationSec, muted]);

  useEffect(() => {
    if (mode === 'solo' && !soloSession && !soloLoading) {
      startSoloSprint(180);
    }
  }, [mode, soloSession, soloLoading, startSoloSprint]);

  const finishSoloSprint = useCallback(async (sessionId: string) => {
    try {
      const res = await fetch('/api/wordshake/solo/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      if (res.ok) {
        const data = (await res.json()) as SoloWordshakeSessionState;
        setSoloSession(data);
        setSelectedIndices([]);
        playTone('success', muted);
      }
    } catch {
      // Ignore finish transient error
    }
  }, [muted]);

  // Countdown ticker for active solo or multiplayer round
  const activeEndsAt =
    mode === 'multiplayer' && isWordshakeRoom && roomState?.wordshake?.status === 'PLAYING'
      ? roomState.wordshake.endsAt
      : mode === 'solo' && soloSession?.status === 'PLAYING'
        ? soloSession.endsAt
        : null;

  useEffect(() => {
    if (!activeEndsAt) {
      setSecondsLeft(0);
      return;
    }

    const updateTick = () => {
      const remaining = Math.max(0, Math.ceil((activeEndsAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (
        remaining <= 0 &&
        mode === 'solo' &&
        soloSession &&
        soloSession.status === 'PLAYING'
      ) {
        void finishSoloSprint(soloSession.sessionId);
      }
    };

    updateTick();
    const id = window.setInterval(updateTick, 250);
    return () => clearInterval(id);
  }, [activeEndsAt, mode, soloSession, finishSoloSprint]);

  // Reset tile selection on new multiplayer round
  const roomRoundNumber = roomState?.wordshake?.roundNumber ?? 0;
  useEffect(() => {
    setSelectedIndices([]);
    setTileOrder(DEFAULT_ORDER);
    setRoomFeedback(null);
    prevRoomWordCountRef.current = 0;
  }, [roomRoundNumber]);

  // Sound + positive feedback when a submitted multiplayer word is accepted
  const myRoomWordsCount = roomState?.wordshake?.myWords?.length ?? 0;
  useEffect(() => {
    if (!isWordshakeRoom || !roomState?.wordshake) return;
    if (myRoomWordsCount > prevRoomWordCountRef.current) {
      const latest = roomState.wordshake.myWords[0];
      if (latest) {
        setRoomFeedback(`Accepted "${latest.word}" (+${latest.points} pts)!`);
        playTone('success', muted);
      }
    }
    prevRoomWordCountRef.current = myRoomWordsCount;
  }, [isWordshakeRoom, myRoomWordsCount, roomState?.wordshake, muted]);

  const activeGrid: string[] = useMemo(() => {
    if (mode === 'multiplayer' && isWordshakeRoom) {
      return roomState?.wordshake?.grid || [];
    }
    return soloSession?.grid || [];
  }, [mode, isWordshakeRoom, roomState?.wordshake?.grid, soloSession?.grid]);

  const isRoundPlaying =
    mode === 'multiplayer'
      ? Boolean(isWordshakeRoom && roomState?.wordshake?.status === 'PLAYING')
      : soloSession?.status === 'PLAYING';

  const currentBuiltWord = useMemo(
    () => selectedIndices.map((idx) => activeGrid[idx] || '').join(''),
    [selectedIndices, activeGrid]
  );

  const handleToggleTile = useCallback(
    (gridIdx: number) => {
      if (!isRoundPlaying) return;
      clearError();
      setSoloError(null);
      setSoloFeedback(null);
      setRoomFeedback(null);

      setSelectedIndices((prev) => {
        const existingPos = prev.indexOf(gridIdx);
        if (existingPos === prev.length - 1 && existingPos !== -1) {
          playTone('tile', muted);
          return prev.slice(0, -1);
        }
        if (existingPos !== -1) {
          // Deselect from that tile onward so order remains natural
          playTone('tile', muted);
          return prev.slice(0, existingPos);
        }
        if (prev.length >= 16) return prev;
        playTone('tile', muted);
        return [...prev, gridIdx];
      });
    },
    [isRoundPlaying, clearError, muted]
  );

  const handleShuffleGrid = () => {
    if (activeGrid.length !== 16) return;
    setTileOrder((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });
    playTone('tile', muted);
  };

  const handleSubmitWord = useCallback(async () => {
    if (!isRoundPlaying) return;
    const word = currentBuiltWord.trim().toUpperCase();
    if (word.length < 3) {
      const msg = 'Build at least a 3-letter English word.';
      if (mode === 'solo') setSoloError(msg);
      else setRoomFeedback(msg);
      playTone('error', muted);
      return;
    }

    if (mode === 'multiplayer' && isWordshakeRoom) {
      clearError();
      setRoomFeedback(null);
      sendAction('wordshake:submit', { word });
      setSelectedIndices([]);
      return;
    }

    if (!soloSession) return;
    setSoloLoading(true);
    setSoloError(null);
    setSoloFeedback(null);
    try {
      const res = await fetch('/api/wordshake/solo/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: soloSession.sessionId, word }),
      });
      const data = (await res.json()) as SoloWordshakeSessionState & {
        error?: string;
        accepted?: { word: string; points: number };
      };
      if (!res.ok) {
        setSoloError(data.error || 'Word not accepted.');
        playTone('error', muted);
        return;
      }
      setSoloSession({
        sessionId: data.sessionId,
        grid: data.grid,
        durationSec: data.durationSec,
        endsAt: data.endsAt,
        score: data.score,
        words: data.words,
        status: data.status,
      });
      setSelectedIndices([]);
      if (data.accepted) {
        setSoloFeedback(`Accepted "${data.accepted.word}" (+${data.accepted.points} pts)!`);
      }
      playTone('success', muted);
    } catch {
      setSoloError('Network error while checking word.');
      playTone('error', muted);
    } finally {
      setSoloLoading(false);
    }
  }, [
    isRoundPlaying,
    currentBuiltWord,
    mode,
    isWordshakeRoom,
    clearError,
    sendAction,
    soloSession,
    muted,
  ]);

  // Full keyboard typing support for the 4x4 grid when active
  useEffect(() => {
    if (!isRoundPlaying || activeGrid.length !== 16) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Backspace') {
        e.preventDefault();
        setSelectedIndices((prev) => prev.slice(0, -1));
        playTone('tile', muted);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSelectedIndices([]);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        void handleSubmitWord();
        return;
      }
      if (/^[a-zA-Z]$/.test(e.key)) {
        const ch = e.key.toUpperCase();
        // Find an unused tile in current display order matching the pressed key
        const matchIdx = tileOrder.find(
          (idx) => activeGrid[idx] === ch && !selectedIndices.includes(idx)
        );
        if (matchIdx !== undefined) {
          e.preventDefault();
          clearError();
          setSoloError(null);
          setSoloFeedback(null);
          setRoomFeedback(null);
          setSelectedIndices((prev) => [...prev, matchIdx]);
          playTone('tile', muted);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isRoundPlaying,
    activeGrid,
    tileOrder,
    selectedIndices,
    handleSubmitWord,
    clearError,
    muted,
  ]);

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    if (!hostName.trim()) {
      setSetupError('Please enter your nickname before creating a room.');
      return;
    }
    setRoomActionLoading(true);
    try {
      const res = await fetch('/api/rooms/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'wordshake',
          playerName: hostName.trim(),
          title: roomTitle.trim() || 'Festive Wordshake Arena',
          durationSec: roomDurationSec,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        code: string;
        playerId: string;
        playerToken: string;
        state: RoomSnapshot;
      };
      if (!res.ok) {
        setSetupError(data.error || 'Could not create Wordshake room.');
        return;
      }
      onEnterRoom({
        code: data.code,
        playerId: data.playerId,
        playerToken: data.playerToken,
        initialState: data.state,
      });
    } catch {
      setSetupError('Network error while creating room.');
    } finally {
      setRoomActionLoading(false);
    }
  };

  const handleJoinRoom = async (e: FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    if (joinCode.trim().length < 4) {
      setJoinError('Enter a valid room code.');
      return;
    }
    if (!joinName.trim()) {
      setJoinError('Please enter your nickname before joining.');
      return;
    }
    setRoomActionLoading(true);
    try {
      const res = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: joinCode.trim().toUpperCase(),
          playerName: joinName.trim(),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        code: string;
        playerId: string;
        playerToken: string;
        state: RoomSnapshot;
      };
      if (!res.ok) {
        setJoinError(data.error || 'Could not join room.');
        return;
      }
      onEnterRoom({
        code: data.code,
        playerId: data.playerId,
        playerToken: data.playerToken,
        initialState: data.state,
      });
    } catch {
      setJoinError('Network error while joining room.');
    } finally {
      setRoomActionLoading(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const isHost = Boolean(
    isWordshakeRoom && roomState && roomState.hostId === roomState.myPlayerId
  );

  const sortedParticipants = useMemo(() => {
    if (!roomState) return [];
    return [...roomState.participants].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.guessCount - a.guessCount;
    });
  }, [roomState]);

  const activeWords =
    mode === 'multiplayer' && isWordshakeRoom && roomState?.wordshake
      ? roomState.wordshake.myWords
      : soloSession?.words || [];

  const activeScore =
    mode === 'multiplayer' && isWordshakeRoom && roomState
      ? roomState.participants.find((p) => p.id === roomState.myPlayerId)?.score ?? 0
      : soloSession?.score ?? 0;

  const longestWord = useMemo(() => {
    if (activeWords.length === 0) return null;
    return activeWords.reduce((best, cur) =>
      cur.word.length > best.word.length ? cur : best
    );
  }, [activeWords]);

  const renderGridWorkspace = (isMultiplayerArena: boolean) => {
    const roundFinished = isMultiplayerArena
      ? roomState?.wordshake?.status === 'FINISHED'
      : soloSession?.status === 'FINISHED';

    const urgentClock = isRoundPlaying && secondsLeft > 0 && secondsLeft <= 20;

    return (
      <div className="space-y-4">
        {/* Compact Game HUD */}
        <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-5">
            <div className="flex items-center gap-2">
              <Clock
                className={`w-4 h-4 ${urgentClock ? 'text-[#B91C1C]' : 'text-[#2563EB]'}`}
              />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Time Left
                </p>
                <p
                  className={`font-mono-num text-xl font-extrabold leading-tight ${
                    urgentClock ? 'text-[#B91C1C]' : 'text-slate-900'
                  }`}
                >
                  {isRoundPlaying ? formatClock(secondsLeft) : roundFinished ? '0:00' : '--:--'}
                </p>
              </div>
            </div>

            <div className="h-8 w-px bg-[#E5DFD3]" aria-hidden="true" />

            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Your Score
              </p>
              <p className="font-mono-num text-xl font-extrabold text-[#B91C1C] leading-tight">
                {activeScore}
              </p>
            </div>

            <div className="h-8 w-px bg-[#E5DFD3]" aria-hidden="true" />

            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Words
              </p>
              <p className="font-mono-num text-xl font-extrabold text-[#2E6F40] leading-tight">
                {activeWords.length}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleShuffleGrid}
              disabled={!isRoundPlaying}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-800 bg-[#F5EFE4] hover:bg-[#EAE1D0] border border-[#DFD5C5] rounded-lg disabled:opacity-50"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shake Tiles</span>
            </button>

            {!isMultiplayerArena && (
              <>
                {isRoundPlaying && soloSession && (
                  <button
                    type="button"
                    onClick={() => finishSoloSprint(soloSession.sessionId)}
                    className="px-3 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    End Round
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => startSoloSprint(soloDurationSec)}
                  disabled={soloLoading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-b from-[#558EF7] to-[#2159D4] hover:from-[#659AF9] hover:to-[#2963E0] rounded-lg disabled:opacity-60"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>New Board</span>
                </button>
              </>
            )}

            {isMultiplayerArena && isHost && isRoundPlaying && (
              <button
                type="button"
                onClick={() => sendAction('wordshake:finish')}
                className="px-3 py-2 text-xs font-bold text-[#B91C1C] bg-[#FFF5F5] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg"
              >
                End Round Early
              </button>
            )}
          </div>
        </div>

        {/* Interactive 4x4 Tile Rack Grid */}
        <div className="relative rounded-2xl border-2 border-[#3B77EE] bg-[#F4F8FF] p-4 shadow-xs">
          <SnowCapOverlay variant="compact" />

          <div className="grid grid-cols-4 gap-2.5 sm:gap-3 max-w-md mx-auto pt-1">
            {tileOrder.map((gridIdx) => {
              const letter = activeGrid[gridIdx] || '';
              const selectedOrderPos = selectedIndices.indexOf(gridIdx);
              const isSelected = selectedOrderPos !== -1;
              return (
                <button
                  key={gridIdx}
                  type="button"
                  disabled={!isRoundPlaying || !letter}
                  onClick={() => handleToggleTile(gridIdx)}
                  aria-label={`Letter tile ${letter}`}
                  aria-pressed={isSelected}
                  className={`relative aspect-square min-h-[64px] sm:min-h-[78px] rounded-xl font-display text-2xl sm:text-3xl font-extrabold flex items-center justify-center transition-all select-none ${
                    isSelected
                      ? 'bg-[#B91C1C] text-white border-2 border-[#7F1D1D] -translate-y-0.5 shadow-md ring-2 ring-[#FDE68A]'
                      : 'bg-[#F8EAD2] hover:bg-[#FFF3DC] text-slate-900 border-2 border-[#DFC79C] shadow-[0_3px_0_#CBB082] active:translate-y-0.5 active:shadow-none'
                  } disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  <span>{letter}</span>
                  {isSelected && (
                    <span className="absolute top-1.5 right-2 text-[11px] font-mono-num font-bold text-[#FDE68A]">
                      {selectedOrderPos + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Current Word Builder Bar */}
          <div className="max-w-md mx-auto mt-4 space-y-2.5">
            <div className="bg-[#FFFDF9] border border-[#D4E2F2] rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 min-h-[52px]">
              <div className="min-w-0 flex-1">
                {currentBuiltWord ? (
                  <span className="font-display text-xl font-extrabold tracking-widest text-slate-900 uppercase break-all">
                    {currentBuiltWord}
                  </span>
                ) : (
                  <span className="text-xs font-medium text-slate-500">
                    Click tiles or type letters on your keyboard…
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedIndices((prev) => prev.slice(0, -1))}
                  disabled={!isRoundPlaying || selectedIndices.length === 0}
                  aria-label="Backspace last letter"
                  className="p-2 text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-40"
                >
                  <Delete className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIndices([])}
                  disabled={!isRoundPlaying || selectedIndices.length === 0}
                  className="px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-40"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={handleSubmitWord}
                  disabled={!isRoundPlaying || currentBuiltWord.length < 3 || soloLoading}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#2E6F40] hover:bg-[#235732] rounded-lg disabled:opacity-50 whitespace-nowrap"
                >
                  Submit Word
                </button>
              </div>
            </div>

            {(soloError || (isMultiplayerArena && wsError)) && (
              <p className="text-xs font-semibold text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {isMultiplayerArena ? wsError : soloError}
              </p>
            )}

            {((!isMultiplayerArena && soloFeedback) || (isMultiplayerArena && roomFeedback)) && (
              <p className="text-xs font-semibold text-[#166534] bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                {isMultiplayerArena ? roomFeedback : soloFeedback}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-6">
      {/* Header & Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5DFD3] pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-slate-900">Wordshake</h1>
          <p className="text-sm text-slate-600 mt-1">
            Find as many 3+ letter English words as you can from the 4×4 letter grid before time runs out.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isWordshakeRoom && (
            <div className="inline-flex items-center p-1 bg-[#EAE3D5] rounded-lg">
              <button
                type="button"
                onClick={() => setMode('solo')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'solo'
                    ? 'bg-[#FFFDF9] text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Solo Sprint
              </button>
              <button
                type="button"
                onClick={() => setMode('multiplayer')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'multiplayer'
                    ? 'bg-[#FFFDF9] text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Multiplayer Room
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowRules((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-[#FFFDF9] border border-[#E5DFD3] rounded-lg hover:bg-[#FAF7F0] whitespace-nowrap shrink-0"
          >
            <HelpCircle className="w-4 h-4" />
            <span>Rules</span>
          </button>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute game sounds' : 'Mute game sounds'}
            className="p-2 text-slate-700 hover:text-slate-900 bg-[#FFFDF9] border border-[#E5DFD3] rounded-lg"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {showRules && (
        <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-xl p-5 text-sm text-slate-700 space-y-1.5">
          <p className="font-bold text-slate-900">How Wordshake Works</p>
          <p>
            Use any letter tiles on the 4×4 grid to build valid English words (3 to 16 letters). Each tile on the grid can be used once per word. Scoring awards 3 pts for 3-letter words, 4 pts for 4-letter words, 6 pts for 5 letters, 8 pts for 6 letters, 10 pts for 7 letters, and 12+ pts for 8 or more letters.
          </p>
        </div>
      )}

      {/* SOLO SPRINT */}
      {mode === 'solo' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            {/* Timer length selector bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FFFDF9] border border-[#E5DFD3] rounded-xl px-4 py-2.5">
              <span className="text-xs font-bold text-slate-700">Sprint Duration</span>
              <div className="flex items-center gap-1.5">
                {[120, 180, 300].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setSoloDurationSec(sec);
                      void startSoloSprint(sec);
                    }}
                    className={`px-3 py-1 text-xs font-bold rounded-md transition-colors ${
                      soloDurationSec === sec
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-[#F5EFE4] text-slate-700 hover:bg-[#EAE1D0]'
                    }`}
                  >
                    {sec / 60} min
                  </button>
                ))}
              </div>
            </div>

            {renderGridWorkspace(false)}
          </div>

          <div className="lg:col-span-5 space-y-4">
            {soloSession?.status === 'FINISHED' && (
              <div className="relative overflow-hidden rounded-2xl border-2 border-[#E2A83B] bg-[#FFFBEB] p-5 space-y-3 shadow-xs">
                <SnowCapOverlay variant="compact" />
                <div className="flex items-center gap-2 text-[#B45309] font-extrabold text-base">
                  <Trophy className="w-5 h-5" />
                  <span>Sprint Complete!</span>
                </div>
                <p className="text-sm text-slate-800">
                  You scored <span className="font-mono-num font-extrabold">{soloSession.score}</span> points with{' '}
                  <span className="font-mono-num font-bold">{soloSession.words.length}</span> words
                  {longestWord ? ` (longest: ${longestWord.word})` : ''}.
                </p>
                <button
                  type="button"
                  onClick={() => startSoloSprint(soloDurationSec)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Play Again</span>
                </button>
              </div>
            )}

            <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-5 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-extrabold text-slate-900">
                  Found Words ({activeWords.length})
                </h2>
                <span className="text-xs font-mono-num font-bold text-[#B91C1C]">
                  {activeScore} pts
                </span>
              </div>

              {activeWords.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">
                  Tap tiles on the 4×4 grid or type on your keyboard to score your first word.
                </p>
              ) : (
                <div className="max-h-[360px] overflow-y-auto divide-y divide-[#EFE8DC] pr-1">
                  {activeWords.map((item) => (
                    <div
                      key={item.word}
                      className="py-2 flex items-center justify-between text-sm"
                    >
                      <span className="font-mono-num font-bold text-slate-900 tracking-wide">
                        {item.word}
                      </span>
                      <span className="font-mono-num font-bold text-[#2E6F40]">
                        +{item.points}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MULTIPLAYER LOBBY SETUP */}
      {mode === 'multiplayer' && !isWordshakeRoom && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <form
            onSubmit={handleCreateRoom}
            className="relative rounded-2xl border-2 border-[#3B77EE] bg-[#F4F8FF] p-3 shadow-xs"
          >
            <SnowCapOverlay variant="compact" />
            <div className="relative overflow-hidden bg-gradient-to-r from-[#2563EB] to-[#4F86F7] rounded-xl px-5 py-4 flex items-center justify-between text-white">
              <CardHeaderSnowOverlay />
              <div className="relative z-10">
                <h2 className="font-display text-xl font-extrabold">Host Wordshake Room</h2>
                <p className="text-xs text-blue-100 mt-0.5">
                  Everyone races the same 4×4 grid on one synced clock.
                </p>
              </div>
              <Sparkles className="w-6 h-6 relative z-10 shrink-0" />
            </div>

            <div className="bg-[#FFFDF9] rounded-xl p-5 mt-3 space-y-4 border border-[#D4E2F2]">
              <div>
                <label htmlFor="ws-host-name" className="block text-sm font-medium text-slate-800 mb-1">
                  Your Nickname <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  id="ws-host-name"
                  type="text"
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  placeholder="Enter your nickname"
                  maxLength={28}
                  required
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="ws-room-title" className="block text-sm font-medium text-slate-800 mb-1">
                  Room Title
                </label>
                <input
                  id="ws-room-title"
                  type="text"
                  value={roomTitle}
                  onChange={(e) => setRoomTitle(e.target.value)}
                  maxLength={60}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  Round Timer
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[120, 180, 300].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setRoomDurationSec(sec)}
                      className={`py-2 text-xs font-bold rounded-lg border transition-colors ${
                        roomDurationSec === sec
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {sec / 60} Minutes
                    </button>
                  ))}
                </div>
              </div>

              {setupError && (
                <p className="text-sm text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {setupError}
                </p>
              )}

              <button
                type="submit"
                disabled={roomActionLoading}
                className="w-full py-2.5 text-sm font-bold text-white bg-gradient-to-b from-[#558EF7] to-[#2159D4] hover:from-[#659AF9] hover:to-[#2963E0] rounded-full shadow-xs disabled:opacity-60"
              >
                {roomActionLoading ? 'Creating Room…' : 'Create Wordshake Room'}
              </button>
            </div>
          </form>

          <form
            onSubmit={handleJoinRoom}
            className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-6 space-y-4 shadow-2xs flex flex-col justify-between"
          >
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-extrabold text-slate-900">
                  Join Live Wordshake Room
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Enter the room code shared by your host or teacher.
                </p>
              </div>

              <div>
                <label htmlFor="ws-join-code" className="block text-sm font-medium text-slate-800 mb-1">
                  Room Code
                </label>
                <input
                  id="ws-join-code"
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="E.G. WSH482"
                  maxLength={8}
                  required
                  className="w-full px-3.5 py-2 text-base font-mono-num tracking-widest uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="ws-join-name" className="block text-sm font-medium text-slate-800 mb-1">
                  Your Nickname <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  id="ws-join-name"
                  type="text"
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="Enter your nickname"
                  maxLength={28}
                  required
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              {joinError && (
                <p className="text-sm text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {joinError}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={roomActionLoading}
              className="w-full py-2.5 text-sm font-bold text-slate-900 bg-[#F5EFE4] hover:bg-[#EAE1D0] border border-[#DFD5C5] rounded-full transition-colors disabled:opacity-60"
            >
              {roomActionLoading ? 'Joining…' : 'Enter Wordshake Room'}
            </button>
          </form>
        </div>
      )}

      {/* ACTIVE MULTIPLAYER WORDSHAKE ROOM */}
      {mode === 'multiplayer' && isWordshakeRoom && roomState?.wordshake && (
        <div className="space-y-5">
          {/* Room Header Bar */}
          <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  {roomState.title} · Round {roomState.wordshake.roundNumber || 1}
                </p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-mono-num text-lg font-extrabold tracking-widest text-slate-900">
                    {roomState.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(roomState.code)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-[#F5EFE4] hover:bg-[#EAE1D0] rounded-md"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-[#2E6F40]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${
                  connected ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    connected ? 'bg-emerald-600' : 'bg-amber-500'
                  }`}
                />
                {connected ? 'Live' : 'Reconnecting'}
              </span>

              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                <Users className="w-3.5 h-3.5" />
                {roomState.participants.length} players
              </span>
            </div>

            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#B91C1C] bg-[#FFF5F5] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave Room</span>
            </button>
          </div>

          {roomNotice && (
            <div
              role="status"
              className="bg-blue-50 border border-blue-200 text-blue-900 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-sm font-medium"
            >
              <span>{roomNotice}</span>
              <button
                type="button"
                onClick={clearNotice}
                className="text-xs font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {roomState.wordshake.status === 'LOBBY' ? (
            <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-6 space-y-5 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-extrabold text-slate-900">
                    Waiting for Players to Join
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Share code <span className="font-mono-num font-bold text-slate-900">{roomState.code}</span>. Everyone gets the same 4×4 board once the host starts.
                  </p>
                </div>

                {isHost ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      aria-label="Round duration"
                      value={roomDurationSec}
                      onChange={(e) => setRoomDurationSec(Number(e.target.value))}
                      className="px-3 py-2 text-xs font-bold bg-white border border-slate-300 rounded-lg"
                    >
                      <option value={120}>2 Minutes</option>
                      <option value={180}>3 Minutes</option>
                      <option value={300}>5 Minutes</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        sendAction('wordshake:start', { durationSec: roomDurationSec })
                      }
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-gradient-to-b from-[#558EF7] to-[#2159D4] hover:from-[#659AF9] hover:to-[#2963E0] rounded-full shadow-xs"
                    >
                      <Play className="w-4 h-4" />
                      <span>Start 4×4 Round</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-xs font-bold text-slate-600 bg-[#F5EFE4] px-3.5 py-2 rounded-lg">
                    Waiting for host to start…
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                {roomState.participants.map((p) => (
                  <div
                    key={p.id}
                    className="bg-[#FAF7F0] border border-[#E5DFD3] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="text-sm font-bold text-slate-900 truncate">
                      {p.name}
                      {p.id === roomState.myPlayerId ? ' (You)' : ''}
                    </span>
                    {p.isHost && (
                      <span className="text-[11px] font-bold text-[#B91C1C]">Host</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-4">
                {roomState.wordshake.status === 'FINISHED' && (
                  <div className="relative overflow-hidden rounded-2xl border-2 border-[#E2A83B] bg-[#FFFBEB] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
                    <SnowCapOverlay variant="compact" />
                    <div>
                      <div className="flex items-center gap-2 text-[#B45309] font-extrabold text-base">
                        <Trophy className="w-5 h-5" />
                        <span>Round {roomState.wordshake.roundNumber} Finished!</span>
                      </div>
                      <p className="text-sm text-slate-800 mt-1">
                        {sortedParticipants[0]
                          ? `Top scorer: ${sortedParticipants[0].name} with ${sortedParticipants[0].score} pts (${sortedParticipants[0].guessCount} words).`
                          : 'Round complete.'}
                      </p>
                    </div>

                    {isHost && (
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label="Next round duration"
                          value={roomDurationSec}
                          onChange={(e) => setRoomDurationSec(Number(e.target.value))}
                          className="px-2.5 py-2 text-xs font-bold bg-white border border-[#E2A83B] rounded-lg"
                        >
                          <option value={120}>2 min</option>
                          <option value={180}>3 min</option>
                          <option value={300}>5 min</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            sendAction('wordshake:start', { durationSec: roomDurationSec })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>New Round</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {renderGridWorkspace(true)}
              </div>

              <div className="lg:col-span-5 space-y-4">
                {/* Live Leaderboard */}
                <div className="relative rounded-2xl border-2 border-[#D0312D] bg-[#FFF5F5] p-3 shadow-xs">
                  <SnowCapOverlay variant="compact" />
                  <HollySprig className="w-6 h-6 absolute -top-2 -right-2 z-20" />
                  <div className="bg-[#FFFDF9] rounded-xl p-4 space-y-3 border border-[#F3CECD]">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-lg font-extrabold text-slate-900">
                        Live Leaderboard
                      </h2>
                      <span className="text-xs font-semibold text-slate-500">
                        {sortedParticipants.length} active
                      </span>
                    </div>

                    <div className="divide-y divide-[#EFE8DC]">
                      {sortedParticipants.map((p, idx) => (
                        <div
                          key={p.id}
                          className={`py-2.5 flex items-center justify-between gap-2 ${
                            p.id === roomState.myPlayerId ? 'font-bold' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-full text-xs font-mono-num font-extrabold flex items-center justify-center shrink-0 ${
                                idx === 0
                                  ? 'bg-[#FDE68A] text-[#92400E]'
                                  : 'bg-[#F5EFE4] text-slate-700'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm text-slate-900 truncate">
                                {p.name}
                                {p.id === roomState.myPlayerId ? ' (You)' : ''}
                                {p.isHost ? ' · Host' : ''}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {p.guessCount} word{p.guessCount === 1 ? '' : 's'}
                                {!p.connected ? ' · Reconnecting' : ''}
                              </p>
                            </div>
                          </div>

                          <span className="font-mono-num text-sm font-extrabold text-[#B91C1C] shrink-0">
                            {p.score} pts
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Player's Own Found Words */}
                <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-5 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-extrabold text-slate-900">
                      My Words ({activeWords.length})
                    </h2>
                    <span className="text-xs font-mono-num font-bold text-[#2E6F40]">
                      {activeScore} pts
                    </span>
                  </div>

                  {activeWords.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4 text-center">
                      No words submitted yet this round.
                    </p>
                  ) : (
                    <div className="max-h-[260px] overflow-y-auto divide-y divide-[#EFE8DC] pr-1">
                      {activeWords.map((item) => (
                        <div
                          key={item.word}
                          className="py-1.5 flex items-center justify-between text-sm"
                        >
                          <span className="font-mono-num font-bold text-slate-900">
                            {item.word}
                          </span>
                          <span className="font-mono-num font-bold text-[#2E6F40]">
                            +{item.points}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
