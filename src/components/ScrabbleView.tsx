import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, RefreshCw, RotateCcw, Shuffle, Volume2, VolumeX } from 'lucide-react';
import { playTone } from '../lib/audio';
import { useRoomSocket } from '../lib/useRoomSocket';
import type {
  ActiveRoomSession,
  BoardCell,
  BonusType,
  RoomSnapshot,
  ScrabbleTile,
  TilePlacement,
} from '../types';

interface ScrabbleViewProps {
  activeRoom: ActiveRoomSession | null;
  onEnterRoom: (session: ActiveRoomSession) => void;
  onLeaveRoom: () => void;
}

interface SoloScrabbleState {
  sessionId: string;
  difficulty: 'Casual' | 'Scholar';
  board: BoardCell[][];
  bagCount: number;
  playerRack: ScrabbleTile[];
  botRackCount: number;
  playerScore: number;
  botScore: number;
  turnNumber: number;
  status: 'PLAYING' | 'FINISHED';
  winner: string | null;
  moveLog: Array<{
    actor: string;
    type: 'play' | 'swap' | 'pass';
    words: string[];
    score: number;
    turn: number;
  }>;
}

function getBonusStyles(bonus: BonusType) {
  switch (bonus) {
    case 'TW':
      return { bg: 'bg-rose-100 hover:bg-rose-200/80', text: 'text-rose-900', label: 'TW' };
    case 'DW':
      return { bg: 'bg-amber-100 hover:bg-amber-200/80', text: 'text-amber-900', label: 'DW' };
    case 'TL':
      return { bg: 'bg-blue-100 hover:bg-blue-200/80', text: 'text-blue-900', label: 'TL' };
    case 'DL':
      return { bg: 'bg-emerald-100 hover:bg-emerald-200/80', text: 'text-emerald-900', label: 'DL' };
    case 'STAR':
      return { bg: 'bg-amber-200 hover:bg-amber-300/80', text: 'text-amber-950', label: '★' };
    default:
      return { bg: 'bg-slate-100 hover:bg-slate-200/70', text: 'text-slate-400', label: '' };
  }
}

export function ScrabbleView({ activeRoom, onEnterRoom, onLeaveRoom }: ScrabbleViewProps) {
  const isScrabbleRoom = activeRoom?.initialState.mode === 'scrabble';
  const [mode, setMode] = useState<'solo' | 'multiplayer'>(isScrabbleRoom ? 'multiplayer' : 'solo');
  const [muted, setMuted] = useState(false);

  // Solo state
  const [botDifficulty, setBotDifficulty] = useState<'Casual' | 'Scholar'>('Casual');
  const [soloState, setSoloState] = useState<SoloScrabbleState | null>(null);
  const [soloLoading, setSoloLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Board interaction state
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [pendingPlacements, setPendingPlacements] = useState<TilePlacement[]>([]);
  const [swapMode, setSwapMode] = useState(false);
  const [swapTileIds, setSwapTileIds] = useState<string[]>([]);
  const [blankPromptCoords, setBlankPromptCoords] = useState<{ row: number; col: number; tile: ScrabbleTile } | null>(
    null
  );
  const [rackOrder, setRackOrder] = useState<string[]>([]);

  // Multiplayer setup state
  const [hostName, setHostName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [roomActionLoading, setRoomActionLoading] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const { roomState, connected, errorMsg: wsError, clearError, sendAction } = useRoomSocket(
    isScrabbleRoom ? activeRoom : null
  );

  useEffect(() => {
    if (isScrabbleRoom) {
      setMode('multiplayer');
    }
  }, [isScrabbleRoom]);

  const startSoloMatch = async (difficulty: 'Casual' | 'Scholar' = botDifficulty) => {
    setSoloLoading(true);
    setActionError(null);
    setPendingPlacements([]);
    setSelectedTileId(null);
    setSwapMode(false);
    setSwapTileIds([]);
    try {
      const res = await fetch('/api/scrabble/solo/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ difficulty }),
      });
      const data = (await res.json()) as SoloScrabbleState & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not start match.');
      setSoloState(data);
      setRackOrder(data.playerRack.map((t) => t.id));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to start Scrabble match.');
    } finally {
      setSoloLoading(false);
    }
  };

  useEffect(() => {
    if (mode === 'solo' && !soloState) {
      startSoloMatch('Casual');
    }
  }, [mode]);

  // Keep local rackOrder synced when new tiles arrive
  const rawRack: ScrabbleTile[] =
    mode === 'multiplayer' && roomState?.scrabble
      ? roomState.scrabble.myRack
      : soloState?.playerRack ?? [];

  useEffect(() => {
    setRackOrder((prev) => {
      const validIds = new Set(rawRack.map((t) => t.id));
      const kept = prev.filter((id) => validIds.has(id));
      const missing = rawRack.filter((t) => !kept.includes(t.id)).map((t) => t.id);
      return [...kept, ...missing];
    });
    setPendingPlacements((prev) => prev.filter((p) => rawRack.some((t) => t.id === p.tile.id)));
  }, [rawRack.map((t) => t.id).join(',')]);

  const pendingIds = new Set(pendingPlacements.map((p) => p.tile.id));
  const orderedRack = rackOrder
    .map((id) => rawRack.find((t) => t.id === id))
    .filter((t): t is ScrabbleTile => Boolean(t))
    .filter((t) => !pendingIds.has(t.id));

  const activeBoard: BoardCell[][] | null =
    mode === 'multiplayer' && roomState?.scrabble
      ? roomState.scrabble.board
      : soloState?.board ?? null;

  const isMyTurn =
    mode === 'solo'
      ? soloState?.status === 'PLAYING'
      : roomState?.scrabble?.status === 'PLAYING' &&
        roomState.scrabble.currentTurnPlayerId === roomState.myPlayerId;

  const placeTileAt = (row: number, col: number, tile: ScrabbleTile) => {
    if (!activeBoard || !isMyTurn || swapMode) return;
    if (activeBoard[row][col].tile !== null) return;
    if (pendingPlacements.some((p) => p.row === row && p.col === col)) return;

    if (tile.letter === '?' && !tile.assignedLetter) {
      setBlankPromptCoords({ row, col, tile });
      return;
    }

    setPendingPlacements((prev) => [...prev, { row, col, tile }]);
    setSelectedTileId(null);
    playTone('tile', muted);
  };

  const handleCellClick = (row: number, col: number) => {
    if (!activeBoard || !isMyTurn || swapMode) return;
    const existingPendingIdx = pendingPlacements.findIndex((p) => p.row === row && p.col === col);
    if (existingPendingIdx !== -1) {
      // Return tile to rack
      const next = [...pendingPlacements];
      next.splice(existingPendingIdx, 1);
      setPendingPlacements(next);
      playTone('tile', muted);
      return;
    }

    if (!selectedTileId) return;
    const tile = orderedRack.find((t) => t.id === selectedTileId);
    if (tile) {
      placeTileAt(row, col, tile);
    }
  };

  const handleCellDrop = (row: number, col: number, tileId: string) => {
    const tile = orderedRack.find((t) => t.id === tileId);
    if (tile) {
      placeTileAt(row, col, tile);
    }
  };

  const handleShuffleRack = () => {
    setRackOrder((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
  };

  const handlePlayWord = async () => {
    if (pendingPlacements.length === 0) return;
    setActionError(null);
    clearError();

    if (mode === 'multiplayer') {
      sendAction('scrabble:play', { placements: pendingPlacements });
      setPendingPlacements([]);
      return;
    }

    if (!soloState) return;
    setSoloLoading(true);
    try {
      const res = await fetch('/api/scrabble/solo/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: soloState.sessionId,
          placements: pendingPlacements,
        }),
      });
      const data = (await res.json()) as SoloScrabbleState & { error?: string };
      if (!res.ok) {
        playTone('error', muted);
        setActionError(data.error || 'Invalid word placement.');
        return;
      }
      playTone('success', muted);
      setPendingPlacements([]);
      setSoloState(data);
    } catch {
      setActionError('Network error submitting your word.');
    } finally {
      setSoloLoading(false);
    }
  };

  const handleConfirmSwap = async () => {
    if (swapTileIds.length === 0) return;
    setActionError(null);
    clearError();

    if (mode === 'multiplayer') {
      sendAction('scrabble:swap', { tileIds: swapTileIds });
      setSwapMode(false);
      setSwapTileIds([]);
      return;
    }

    if (!soloState) return;
    setSoloLoading(true);
    try {
      const res = await fetch('/api/scrabble/solo/swap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: soloState.sessionId, tileIds: swapTileIds }),
      });
      const data = (await res.json()) as SoloScrabbleState & { error?: string };
      if (!res.ok) {
        setActionError(data.error || 'Could not swap tiles.');
        return;
      }
      setSoloState(data);
      setSwapMode(false);
      setSwapTileIds([]);
      playTone('chime', muted);
    } finally {
      setSoloLoading(false);
    }
  };

  const handlePassTurn = async () => {
    setPendingPlacements([]);
    setActionError(null);
    clearError();

    if (mode === 'multiplayer') {
      sendAction('scrabble:pass');
      return;
    }
    if (!soloState) return;
    setSoloLoading(true);
    try {
      const res = await fetch('/api/scrabble/solo/pass', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: soloState.sessionId }),
      });
      const data = (await res.json()) as SoloScrabbleState & { error?: string };
      if (res.ok) {
        setSoloState(data);
      }
    } finally {
      setSoloLoading(false);
    }
  };

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    setRoomActionLoading(true);
    try {
      const res = await fetch('/api/rooms/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'scrabble',
          hostName: hostName.trim() || 'Table Host',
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
        setSetupError(data.error || 'Could not create Scrabble room.');
        return;
      }
      onEnterRoom({
        code: data.code,
        playerId: data.playerId,
        playerToken: data.playerToken,
        initialState: data.state,
      });
    } catch {
      setSetupError('Network error while creating table.');
    } finally {
      setRoomActionLoading(false);
    }
  };

  const handleJoinRoom = async (e: FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    setRoomActionLoading(true);
    try {
      const res = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: joinCode.trim().toUpperCase(),
          playerName: joinName.trim() || 'Player',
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
        setSetupError(data.error || 'Could not join table.');
        return;
      }
      onEnterRoom({
        code: data.code,
        playerId: data.playerId,
        playerToken: data.playerToken,
        initialState: data.state,
      });
    } catch {
      setSetupError('Network error while joining table.');
    } finally {
      setRoomActionLoading(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const renderTileFace = (tile: ScrabbleTile, isPending = false) => {
    const letter = tile.letter === '?' ? (tile.assignedLetter || '?') : tile.letter;
    return (
      <div
        className={`w-full h-full rounded-[3px] flex items-center justify-center relative select-none font-bold transition-transform ${
          isPending
            ? 'bg-amber-100 border border-blue-600 text-slate-900 shadow-xs'
            : 'bg-amber-50 border border-amber-300/90 text-slate-900 shadow-2xs'
        }`}
      >
        <span className="text-[11px] sm:text-sm leading-none">{letter}</span>
        <span className="font-mono-num text-[7px] sm:text-[9px] font-semibold text-slate-600 absolute bottom-0.5 right-0.5 leading-none">
          {tile.points}
        </span>
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header & Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900">Scrabble</h1>
          <p className="text-sm text-slate-600 mt-1">
            Official 15×15 board with English dictionary validation, bonus squares, and blank wildcards.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex items-center p-1 bg-slate-200/75 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('solo')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'solo' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Solo vs Bot
            </button>
            <button
              type="button"
              onClick={() => setMode('multiplayer')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'multiplayer' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Multiplayer Table
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute game sounds' : 'Mute game sounds'}
            className="p-2 text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* MULTIPLAYER CREATE / JOIN SETUP */}
      {mode === 'multiplayer' && !isScrabbleRoom && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <form onSubmit={handleCreateRoom} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">Create a Scrabble Table</h2>
              <p className="text-sm text-slate-600 mt-1">
                Supports 2 to 4 players in real time. Share the table code and start when everyone joins.
              </p>
            </div>
            <div>
              <label htmlFor="scr-host-name" className="block text-sm font-medium text-slate-800 mb-1">
                Your Name
              </label>
              <input
                id="scr-host-name"
                type="text"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                placeholder="Your name"
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>
            {setupError && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{setupError}</p>}
            <button
              type="submit"
              disabled={roomActionLoading}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60"
            >
              {roomActionLoading ? 'Creating Table…' : 'Open Multiplayer Table'}
            </button>
          </form>

          <form onSubmit={handleJoinRoom} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">Join a Scrabble Table</h2>
              <p className="text-sm text-slate-600 mt-1">
                Enter a 6-character table code before the host begins the match.
              </p>
            </div>
            <div>
              <label htmlFor="scr-join-code" className="block text-sm font-medium text-slate-800 mb-1">
                Table Code
              </label>
              <input
                id="scr-join-code"
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="e.g. SCR729"
                maxLength={8}
                className="w-full px-3.5 py-2 text-sm font-mono-num uppercase tracking-widest bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>
            <div>
              <label htmlFor="scr-join-name" className="block text-sm font-medium text-slate-800 mb-1">
                Your Name
              </label>
              <input
                id="scr-join-name"
                type="text"
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                placeholder="Your nickname"
                maxLength={28}
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={roomActionLoading}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60"
            >
              {roomActionLoading ? 'Joining…' : 'Join Table'}
            </button>
          </form>
        </div>
      )}

      {/* MULTIPLAYER LOBBY WAIT SCREEN */}
      {mode === 'multiplayer' && isScrabbleRoom && roomState?.scrabble?.status === 'LOBBY' && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Scrabble Table Lobby · {connected ? 'Connected' : 'Connecting'}</p>
              <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                Table Code: <span className="font-mono-num tracking-wider">{roomState.code}</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => handleCopyCode(roomState.code)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              {copiedCode ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
            </button>
          </div>

          <div className="border-t border-slate-200 pt-4">
            <p className="text-sm font-semibold text-slate-800 mb-3">
              Seated Players ({roomState.participants.length}/4)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {roomState.participants.map((p) => (
                <div key={p.id} className="border border-slate-200 rounded-lg px-4 py-3 flex items-center justify-between">
                  <span className="font-medium text-slate-900 text-sm">
                    {p.name}
                    {p.id === roomState.myPlayerId ? ' (You)' : ''}
                  </span>
                  <span className="text-xs text-slate-500">{p.isHost ? 'Host' : 'Player'}</span>
                </div>
              ))}
            </div>
          </div>

          {wsError && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{wsError}</p>}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={onLeaveRoom}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-red-700"
            >
              Leave Table
            </button>
            {roomState.hostId === roomState.myPlayerId ? (
              <button
                type="button"
                disabled={roomState.participants.length < 2}
                onClick={() => sendAction('scrabble:start')}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
              >
                {roomState.participants.length < 2 ? 'Waiting for 2nd Player…' : 'Start Scrabble Match'}
              </button>
            ) : (
              <p className="text-sm text-slate-600">Waiting for the host to start the match…</p>
            )}
          </div>
        </div>
      )}

      {/* ACTIVE SCRABBLE BOARD */}
      {activeBoard &&
        (mode === 'solo' || (mode === 'multiplayer' && isScrabbleRoom && roomState?.scrabble?.status !== 'LOBBY')) && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: 15x15 Board + Rack */}
            <div className="lg:col-span-8 space-y-4">
              {/* Board Grid */}
              <div className="bg-white border border-slate-300 rounded-xl p-2 sm:p-3 shadow-xs">
                <div className="grid grid-cols-15 gap-[2px] bg-slate-300 p-[2px] rounded-lg max-w-[640px] mx-auto">
                  {activeBoard.flat().map((cell) => {
                    const pending = pendingPlacements.find((p) => p.row === cell.row && p.col === cell.col);
                    const bonus = getBonusStyles(cell.bonus);
                    return (
                      <button
                        key={`${cell.row}-${cell.col}`}
                        type="button"
                        onClick={() => handleCellClick(cell.row, cell.col)}
                        onDragOver={(e) => {
                          if (!cell.tile && !pending) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const tileId = e.dataTransfer.getData('text/plain');
                          if (tileId) handleCellDrop(cell.row, cell.col, tileId);
                        }}
                        aria-label={`Row ${cell.row + 1} Column ${cell.col + 1}${
                          cell.tile ? ` Letter ${cell.tile.assignedLetter || cell.tile.letter}` : ''
                        }`}
                        className={`aspect-square relative flex items-center justify-center rounded-[2px] transition-colors ${
                          cell.tile || pending ? 'bg-slate-200' : bonus.bg
                        }`}
                      >
                        {cell.tile ? (
                          renderTileFace(cell.tile, false)
                        ) : pending ? (
                          renderTileFace(pending.tile, true)
                        ) : (
                          <span className={`text-[8px] sm:text-[10px] font-bold tracking-tight ${bonus.text}`}>
                            {bonus.label}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Blank Wildcard Picker */}
              {blankPromptCoords && (
                <div className="bg-white border border-blue-300 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-900">Choose a letter for your blank tile</p>
                    <button
                      type="button"
                      onClick={() => setBlankPromptCoords(null)}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="grid grid-cols-9 sm:grid-cols-13 gap-1.5">
                    {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => {
                          const { row, col, tile } = blankPromptCoords;
                          setBlankPromptCoords(null);
                          placeTileAt(row, col, { ...tile, assignedLetter: ch });
                        }}
                        className="py-1.5 text-xs font-bold bg-amber-50 hover:bg-blue-600 hover:text-white border border-amber-300 rounded text-slate-900 transition-colors"
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Rack & Action Controls */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    {swapMode
                      ? 'Select tiles to swap with the bag, then confirm.'
                      : isMyTurn
                        ? 'Your turn — select or drag tiles onto the board, then click Play Word.'
                        : 'Waiting for opponent move…'}
                  </span>
                  <span className="font-mono-num">
                    Bag: {mode === 'multiplayer' ? roomState?.scrabble?.bagCount ?? 0 : soloState?.bagCount ?? 0} tiles
                  </span>
                </div>

                {/* 7-Tile Rack */}
                <div className="flex items-center justify-center gap-2 sm:gap-3 py-2 bg-slate-100 rounded-lg px-3 min-h-[64px]">
                  {orderedRack.length === 0 ? (
                    <span className="text-xs text-slate-500">All rack tiles placed on board</span>
                  ) : (
                    orderedRack.map((tile) => {
                      const isSelected = selectedTileId === tile.id;
                      const isSwapping = swapTileIds.includes(tile.id);
                      return (
                        <button
                          key={tile.id}
                          type="button"
                          draggable={isMyTurn && !swapMode}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', tile.id);
                            setSelectedTileId(tile.id);
                          }}
                          onClick={() => {
                            if (swapMode) {
                              setSwapTileIds((prev) =>
                                prev.includes(tile.id) ? prev.filter((id) => id !== tile.id) : [...prev, tile.id]
                              );
                            } else {
                              setSelectedTileId((prev) => (prev === tile.id ? null : tile.id));
                            }
                          }}
                          className={`w-11 h-11 sm:w-12 sm:h-12 rounded-md transition-transform ${
                            isSelected || isSwapping
                              ? '-translate-y-1.5 ring-2 ring-blue-600'
                              : 'hover:-translate-y-0.5'
                          }`}
                        >
                          {renderTileFace(tile, false)}
                        </button>
                      );
                    })
                  )}
                </div>

                {(actionError || wsError) && (
                  <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {mode === 'solo' ? actionError : wsError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingPlacements([]);
                        setSelectedTileId(null);
                      }}
                      disabled={pendingPlacements.length === 0}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-40"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Recall</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShuffleRack}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Shuffle</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingPlacements([]);
                        setSwapMode((s) => !s);
                        setSwapTileIds([]);
                      }}
                      disabled={!isMyTurn}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg disabled:opacity-40 ${
                        swapMode ? 'bg-slate-900 text-white' : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{swapMode ? 'Cancel Swap' : 'Swap'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePassTurn}
                      disabled={!isMyTurn || soloLoading}
                      className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-40"
                    >
                      Pass
                    </button>
                  </div>

                  {swapMode ? (
                    <button
                      type="button"
                      onClick={handleConfirmSwap}
                      disabled={swapTileIds.length === 0 || soloLoading}
                      className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                    >
                      Swap {swapTileIds.length} Tiles
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handlePlayWord}
                      disabled={!isMyTurn || pendingPlacements.length === 0 || soloLoading}
                      className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                    >
                      {soloLoading ? 'Validating…' : 'Play Word'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Right Sidebar: Scoreboard, Controls & Move Log */}
            <aside className="lg:col-span-4 space-y-4">
              {mode === 'solo' && soloState ? (
                <>
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-lg font-bold text-slate-900">Match Score</h2>
                      <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
                        {(['Casual', 'Scholar'] as const).map((diff) => (
                          <button
                            key={diff}
                            type="button"
                            onClick={() => {
                              setBotDifficulty(diff);
                              startSoloMatch(diff);
                            }}
                            className={`px-2.5 py-1 text-xs font-semibold rounded ${
                              botDifficulty === diff ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                            }`}
                          >
                            {diff}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="font-semibold text-slate-900 text-sm">You</span>
                        <span className="font-mono-num text-xl font-bold text-slate-900">{soloState.playerScore}</span>
                      </div>
                      <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <div>
                          <span className="font-semibold text-slate-900 text-sm">{soloState.difficulty} Bot</span>
                          <span className="block text-xs text-slate-500">{soloState.botRackCount} tiles left</span>
                        </div>
                        <span className="font-mono-num text-xl font-bold text-slate-900">{soloState.botScore}</span>
                      </div>
                    </div>

                    {soloState.status === 'FINISHED' && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5 text-center space-y-2">
                        <p className="font-display text-lg font-bold text-emerald-900">
                          Winner: {soloState.winner}
                        </p>
                        <button
                          type="button"
                          onClick={() => startSoloMatch(botDifficulty)}
                          className="w-full py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                        >
                          Play Again
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => startSoloMatch(botDifficulty)}
                      className="w-full py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      Restart Match
                    </button>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <h3 className="font-display text-base font-bold text-slate-900">Recent Moves</h3>
                    {soloState.moveLog.length === 0 ? (
                      <p className="text-xs text-slate-500">Opening word must cover the center star (★).</p>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto">
                        {[...soloState.moveLog].reverse().map((m) => (
                          <div key={m.turn} className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5">
                            <span className="text-slate-800">
                              <span className="font-semibold">{m.actor}</span>:{' '}
                              {m.type === 'play' ? m.words.join(', ') : m.type === 'swap' ? 'Swapped tiles' : 'Passed'}
                            </span>
                            <span className="font-mono-num font-semibold text-slate-900">
                              {m.score > 0 ? `+${m.score}` : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                roomState?.scrabble && (
                  <>
                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs text-slate-500">Table {roomState.code} · {connected ? 'Live' : 'Reconnecting'}</p>
                          <h2 className="font-display text-lg font-bold text-slate-900">Standings</h2>
                        </div>
                        <button
                          type="button"
                          onClick={onLeaveRoom}
                          className="text-xs font-medium text-slate-600 hover:text-red-700"
                        >
                          Leave
                        </button>
                      </div>

                      <div className="space-y-2">
                        {roomState.participants.map((p) => {
                          const active = roomState.scrabble?.currentTurnPlayerId === p.id;
                          return (
                            <div
                              key={p.id}
                              className={`flex items-center justify-between p-3 rounded-lg border ${
                                active ? 'bg-blue-50 border-blue-300' : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <div>
                                <p className="text-sm font-semibold text-slate-900">
                                  {p.name}
                                  {p.id === roomState.myPlayerId ? ' (You)' : ''}
                                </p>
                                <p className="text-xs text-slate-500">
                                  {active ? 'Active Turn' : `${p.rackCount} tiles`}
                                </p>
                              </div>
                              <span className="font-mono-num text-lg font-bold text-slate-900">{p.score}</span>
                            </div>
                          );
                        })}
                      </div>

                      {roomState.scrabble.status === 'FINISHED' && (
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5 text-center space-y-2">
                          <p className="font-display text-lg font-bold text-emerald-900">
                            Winner: {roomState.scrabble.winnerName}
                          </p>
                          {roomState.hostId === roomState.myPlayerId && (
                            <button
                              type="button"
                              onClick={() => sendAction('scrabble:start')}
                              className="w-full py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                            >
                              Play Again
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                      <h3 className="font-display text-base font-bold text-slate-900">Table Move Log</h3>
                      {roomState.scrabble.moveLog.length === 0 ? (
                        <p className="text-xs text-slate-500">Place the opening word across the center star.</p>
                      ) : (
                        <div className="space-y-2 max-h-60 overflow-y-auto">
                          {[...roomState.scrabble.moveLog].reverse().map((m) => (
                            <div
                              key={m.turnNumber}
                              className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5"
                            >
                              <span className="text-slate-800">
                                <span className="font-semibold">{m.playerName}</span>:{' '}
                                {m.type === 'play' ? m.words.join(', ') : m.type === 'swap' ? 'Swapped' : 'Passed'}
                              </span>
                              <span className="font-mono-num font-semibold text-slate-900">
                                {m.score > 0 ? `+${m.score}` : '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )
              )}
            </aside>
          </div>
        )}
    </div>
  );
}
