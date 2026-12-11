import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Eye,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  Shuffle,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { playTone } from '../lib/audio';
import { useRoomSocket } from '../lib/useRoomSocket';
import { Leaderboard } from './Leaderboard';
import { TeamLeaderboards, getTeamColorStyle } from './TeamLeaderboards';
import {
  CandyCaneAccent,
  CardHeaderSnowOverlay,
  GiftBoxAccent,
  HollySprig,
  SnowCapOverlay,
} from './FestiveDecor';
import type {
  ActiveRoomSession,
  AuthUser,
  BoardCell,
  BonusType,
  RoomSnapshot,
  ScrabbleSubMatchSummary,
  ScrabbleTile,
  TilePlacement,
} from '../types';

interface ScrabbleViewProps {
  authUser?: AuthUser | null;
  authToken?: string | null;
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

function HollyCornerAccent({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      className={`w-6 h-6 pointer-events-none select-none ${className}`}
      aria-hidden="true"
    >
      <path
        d="M6 18 C8 10, 15 8, 19 14 C14 17, 11 20, 6 18 Z"
        fill="#2E6F40"
      />
      <path
        d="M18 6 C24 10, 25 16, 19 19 C17 14, 15 10, 18 6 Z"
        fill="#438A5E"
      />
      <circle cx="18" cy="18" r="3.2" fill="#B91C1C" />
      <circle cx="13.5" cy="19.5" r="2.4" fill="#DC2626" />
      <circle cx="19.5" cy="13.5" r="2.3" fill="#991B1B" />
    </svg>
  );
}

function getBonusStyles(bonus: BonusType) {
  switch (bonus) {
    case 'TW':
      return { bg: 'bg-[#B91C1C] hover:bg-[#991B1B]', text: 'text-white', label: 'TW' };
    case 'DW':
      return { bg: 'bg-[#E5AD40] hover:bg-[#D99B26]', text: 'text-[#3B2608]', label: 'DW' };
    case 'TL':
      return { bg: 'bg-[#5A94C2] hover:bg-[#4982AF]', text: 'text-white', label: 'TL' };
    case 'DL':
      return { bg: 'bg-[#438A5E] hover:bg-[#35744D]', text: 'text-white', label: 'DL' };
    case 'STAR':
      return { bg: 'bg-[#E5AD40] hover:bg-[#D99B26]', text: 'text-[#3B2608]', label: '★' };
    default:
      return { bg: 'bg-[#FAF7F0] hover:bg-[#F1EAD9]', text: 'text-slate-400', label: '' };
  }
}

export function ScrabbleView({
  authUser,
  authToken,
  activeRoom,
  onEnterRoom,
  onLeaveRoom,
}: ScrabbleViewProps) {
  const isScrabbleRoom = activeRoom?.initialState.mode === 'scrabble';
  const initialIsTeamRoom = activeRoom?.initialState.scrabbleVariant === 'team';

  // Two primary Scrabble options when entering: 'normal' vs 'team' (null shows chooser cards first)
  const [variant, setVariant] = useState<'normal' | 'team' | null>(
    isScrabbleRoom ? (initialIsTeamRoom ? 'team' : 'normal') : null
  );
  const [normalMode, setNormalMode] = useState<'solo' | 'multiplayer'>(
    isScrabbleRoom && !initialIsTeamRoom ? 'multiplayer' : 'solo'
  );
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
  const rackOrderRef = useRef<string[]>([]);
  const [adminPickingLetter, setAdminPickingLetter] = useState(false);
  const pendingReplacedTileRef = useRef<string | null>(null);

  // Normal Multiplayer setup state
  const [hostName, setHostName] = useState(authUser?.name || '');
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState(authUser?.name || '');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [joinSetupError, setJoinSetupError] = useState<string | null>(null);
  const [roomActionLoading, setRoomActionLoading] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Team Match setup & host inspect state
  const [teamCount, setTeamCount] = useState<2 | 3 | 4>(2);
  const [teamNames, setTeamNames] = useState<string[]>([
    'Team Holly',
    'Team Pine',
    'Team Gold',
    'Team Frost',
  ]);
  const [inspectedMatchId, setInspectedMatchId] = useState<string | null>(null);

  const isAdmin = authUser?.role === 'admin';

  const {
    roomState,
    connected,
    errorMsg: wsError,
    roomNotice,
    clearError,
    clearNotice,
    sendAction,
    applyRoomState,
  } = useRoomSocket(
    isScrabbleRoom ? activeRoom : null,
    authToken
  );

  useEffect(() => {
    if (authUser?.name) {
      setHostName((prev) => prev || authUser.name);
      setJoinName((prev) => prev || authUser.name);
    }
  }, [authUser?.name]);

  useEffect(() => {
    if (isScrabbleRoom) {
      const liveIsTeam = (roomState?.scrabbleVariant ?? activeRoom?.initialState.scrabbleVariant) === 'team';
      setVariant(liveIsTeam ? 'team' : 'normal');
      if (!liveIsTeam) {
        setNormalMode('multiplayer');
      }
    }
  }, [isScrabbleRoom, roomState?.scrabbleVariant, activeRoom?.initialState.scrabbleVariant]);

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
      const initialOrder = data.playerRack.map((t) => t.id);
      rackOrderRef.current = initialOrder;
      setRackOrder(initialOrder);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to start Scrabble match.');
    } finally {
      setSoloLoading(false);
    }
  };

  useEffect(() => {
    if (variant === 'normal' && normalMode === 'solo' && !soloState) {
      startSoloMatch('Casual');
    }
  }, [variant, normalMode]);

  const isTeamRoom = isScrabbleRoom && (roomState?.scrabbleVariant ?? activeRoom?.initialState.scrabbleVariant) === 'team';
  const myTeamMatch = isTeamRoom ? roomState?.scrabbleTeam?.myMatch ?? null : null;

  // Keep local rackOrder synced when new tiles arrive (Solo, Normal Multiplayer, or Team Sub-Match)
  const rawRack: ScrabbleTile[] = isTeamRoom
    ? myTeamMatch?.myRack ?? []
    : normalMode === 'multiplayer' && roomState?.scrabble
      ? roomState.scrabble.myRack
      : soloState?.playerRack ?? [];

  const rawRackIdsKey = rawRack.map((t) => t.id).join(',');

  useEffect(() => {
    const validIds = new Set(rawRack.map((t) => t.id));
    const prevOrder = rackOrderRef.current;
    const replacedId = pendingReplacedTileRef.current;
    const missing = rawRack.filter((t) => !prevOrder.includes(t.id)).map((t) => t.id);

    let nextOrder: string[];
    let autoSelectId: string | null = null;

    if (replacedId && missing.length === 1) {
      autoSelectId = missing[0];
      const oldIdx = prevOrder.indexOf(replacedId);
      if (oldIdx !== -1) {
        nextOrder = prevOrder
          .map((id) => (id === replacedId ? missing[0] : id))
          .filter((id) => validIds.has(id));
      } else {
        const kept = prevOrder.filter((id) => validIds.has(id));
        nextOrder = [...kept, ...missing];
      }
    } else {
      const kept = prevOrder.filter((id) => validIds.has(id));
      nextOrder = [...kept, ...missing];
    }

    rackOrderRef.current = nextOrder;
    setRackOrder(nextOrder);

    if (replacedId) {
      pendingReplacedTileRef.current = null;
      if (autoSelectId) {
        setSelectedTileId(autoSelectId);
      }
    } else if (selectedTileId && !validIds.has(selectedTileId)) {
      setSelectedTileId(null);
    }

    setPendingPlacements((prev) => prev.filter((p) => validIds.has(p.tile.id)));
  }, [rawRackIdsKey]);

  const activeTurnNumber = isTeamRoom
    ? myTeamMatch?.turnNumber ?? 0
    : roomState?.scrabble?.turnNumber ?? 0;

  useEffect(() => {
    if (activeTurnNumber === 1) {
      setSelectedTileId(null);
      setSwapMode(false);
      setSwapTileIds([]);
      setBlankPromptCoords(null);
    }
  }, [activeTurnNumber, roomState?.scrabbleTeam?.roundNumber]);

  const pendingIds = new Set(pendingPlacements.map((p) => p.tile.id));
  const orderedRack = rackOrder
    .map((id) => rawRack.find((t) => t.id === id))
    .filter((t): t is ScrabbleTile => Boolean(t))
    .filter((t) => !pendingIds.has(t.id));

  const activeBoard: BoardCell[][] | null = isTeamRoom
    ? myTeamMatch?.board ?? null
    : variant === 'normal' && normalMode === 'multiplayer' && roomState?.scrabble
      ? roomState.scrabble.board
      : variant === 'normal' && normalMode === 'solo'
        ? soloState?.board ?? null
        : null;

  const isMyTurn = isTeamRoom
    ? myTeamMatch?.status === 'PLAYING' && myTeamMatch.currentTurnPlayerId === roomState?.myPlayerId
    : variant === 'normal' && normalMode === 'solo'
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
    const copy = [...rackOrderRef.current];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    rackOrderRef.current = copy;
    setRackOrder(copy);
  };

  const handlePlayWord = async () => {
    if (pendingPlacements.length === 0) return;
    setActionError(null);
    clearError();

    if (isTeamRoom || normalMode === 'multiplayer') {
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

    if (isTeamRoom || normalMode === 'multiplayer') {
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

    if (isTeamRoom || normalMode === 'multiplayer') {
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

  const handleAdminPickLetter = async (letter: string) => {
    if (!isAdmin || !authToken || swapMode) return;
    setActionError(null);
    clearError();

    const targetTile =
      (selectedTileId ? orderedRack.find((t) => t.id === selectedTileId) : undefined) ||
      orderedRack[0];
    const targetTileId = targetTile?.id || '';
    const excludedTileIds = pendingPlacements.map((p) => p.tile.id);

    if (isTeamRoom || normalMode === 'multiplayer') {
      const roomCode = roomState?.code || activeRoom?.code;
      if (roomCode && activeRoom?.playerId && activeRoom?.playerToken) {
        setAdminPickingLetter(true);
        try {
          const res = await fetch(
            `/api/rooms/${encodeURIComponent(roomCode)}/scrabble/admin-pick-letter`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${authToken}`,
              },
              body: JSON.stringify({
                playerId: activeRoom.playerId,
                playerToken: activeRoom.playerToken,
                tileId: targetTileId,
                letter,
                excludedTileIds,
              }),
            }
          );
          const data = (await res.json()) as {
            error?: string;
            state?: RoomSnapshot;
            pickedTileId?: string;
          };
          if (!res.ok) {
            setActionError(data.error || 'Could not select letter.');
            return;
          }
          pendingReplacedTileRef.current = targetTileId || '__NEW__';
          if (data.state) {
            applyRoomState(data.state);
          }
          if (data.pickedTileId) {
            setSelectedTileId(data.pickedTileId);
          }
          playTone('tile', muted);
          return;
        } catch {
          // Fall back to WebSocket if HTTP request fails
        } finally {
          setAdminPickingLetter(false);
        }
      }

      pendingReplacedTileRef.current = targetTileId || '__NEW__';
      sendAction('scrabble:admin_pick_letter', {
        tileId: targetTileId,
        letter,
        excludedTileIds,
        authToken,
      });
      playTone('tile', muted);
      return;
    }

    if (!soloState || soloState.status !== 'PLAYING') return;
    setAdminPickingLetter(true);
    try {
      const res = await fetch('/api/scrabble/solo/admin-pick-letter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          sessionId: soloState.sessionId,
          tileId: targetTileId,
          letter,
          excludedTileIds,
        }),
      });
      const data = (await res.json()) as SoloScrabbleState & {
        error?: string;
        pickedTileId?: string;
      };
      if (!res.ok) {
        setActionError(data.error || 'Could not select letter.');
        return;
      }
      pendingReplacedTileRef.current = targetTileId || '__NEW__';
      setSoloState(data);
      if (data.pickedTileId) {
        setSelectedTileId(data.pickedTileId);
      }
      playTone('tile', muted);
    } catch {
      setActionError('Network error while selecting admin letter.');
    } finally {
      setAdminPickingLetter(false);
    }
  };

  const handleCreateNormalRoom = async (e: FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    setRoomActionLoading(true);
    try {
      const res = await fetch('/api/rooms/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'scrabble',
          scrabbleVariant: 'normal',
          hostName: hostName.trim() || authUser?.name || 'Table Host',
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

  const handleCreateTeamRoom = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setSetupError(null);
    setRoomActionLoading(true);
    try {
      const res = await fetch('/api/rooms/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'scrabble',
          scrabbleVariant: 'team',
          hostName: hostName.trim() || authUser?.name || 'Tournament Host',
          teamCount,
          teamNames: teamNames.slice(0, teamCount),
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
        setSetupError(data.error || 'Could not create Team Match room.');
        return;
      }
      setVariant('team');
      onEnterRoom({
        code: data.code,
        playerId: data.playerId,
        playerToken: data.playerToken,
        initialState: data.state,
      });
    } catch {
      setSetupError('Network error while creating Team Match.');
    } finally {
      setRoomActionLoading(false);
    }
  };

  const handleJoinRoom = async (e: FormEvent) => {
    e.preventDefault();
    setJoinSetupError(null);
    const cleanCode = joinCode.trim().toUpperCase();
    const cleanName = joinName.trim();
    if (cleanCode.length < 4) {
      setJoinSetupError('Enter a 6-character table code.');
      return;
    }
    if (!cleanName) {
      setJoinSetupError('Please enter your nickname before joining.');
      return;
    }
    setRoomActionLoading(true);
    try {
      const res = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: cleanCode,
          playerName: cleanName,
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
        setJoinSetupError(data.error || 'Could not join table.');
        return;
      }
      onEnterRoom({
        code: data.code,
        playerId: data.playerId,
        playerToken: data.playerToken,
        initialState: data.state,
      });
    } catch {
      setJoinSetupError('Network error while joining table.');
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
    const letter = tile.letter === '?' ? tile.assignedLetter || '?' : tile.letter;
    return (
      <div
        className={`w-full h-full rounded-[3px] flex items-center justify-center relative select-none font-bold transition-transform ${
          isPending
            ? 'bg-[#FFF3CC] border-2 border-[#2563EB] text-[#2C1A12] shadow-xs'
            : 'bg-[#F3E1C0] border border-[#C8A878] text-[#2C1A12] shadow-2xs'
        }`}
      >
        <span className="text-[11px] sm:text-sm leading-none">{letter}</span>
        <span className="font-mono-num text-[7px] sm:text-[9px] font-semibold text-[#5C3D28] absolute bottom-0.5 right-0.5 leading-none">
          {tile.points}
        </span>
      </div>
    );
  };

  const renderBoardGrid = (board: BoardCell[][], interactive: boolean) => (
    <div className="relative bg-[#FFFDF9] border border-[#DFD5C5] rounded-2xl p-2.5 sm:p-4 shadow-xs">
      <HollyCornerAccent className="absolute -top-2 -left-2" />
      <HollyCornerAccent className="absolute -top-2 -right-2 scale-x-[-1]" />
      <HollyCornerAccent className="absolute -bottom-2 -left-2 scale-y-[-1]" />
      <HollyCornerAccent className="absolute -bottom-2 -right-2 scale-[-1]" />

      <div className="grid grid-cols-15 gap-[2px] bg-[#E2DBD0] p-[2px] rounded-lg max-w-[640px] mx-auto">
        {board.flat().map((cell) => {
          const pending = interactive
            ? pendingPlacements.find((p) => p.row === cell.row && p.col === cell.col)
            : undefined;
          const bonus = getBonusStyles(cell.bonus);
          return (
            <button
              key={`${cell.row}-${cell.col}`}
              type="button"
              disabled={!interactive}
              onClick={() => interactive && handleCellClick(cell.row, cell.col)}
              onDragOver={(e) => {
                if (interactive && !cell.tile && !pending) e.preventDefault();
              }}
              onDrop={(e) => {
                if (!interactive) return;
                e.preventDefault();
                const tileId = e.dataTransfer.getData('text/plain');
                if (tileId) handleCellDrop(cell.row, cell.col, tileId);
              }}
              aria-label={`Row ${cell.row + 1} Column ${cell.col + 1}${
                cell.tile ? ` Letter ${cell.tile.assignedLetter || cell.tile.letter}` : ''
              }`}
              className={`aspect-square relative flex items-center justify-center rounded-[2px] transition-colors ${
                cell.tile || pending ? 'bg-[#EAE2D3]' : bonus.bg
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
  );

  const inspectedMatch: ScrabbleSubMatchSummary | null =
    isTeamRoom && roomState?.scrabbleTeam && inspectedMatchId
      ? roomState.scrabbleTeam.matches.find((m) => m.id === inspectedMatchId) ?? null
      : null;

  const isHostInTeamRoom = Boolean(
    isTeamRoom && roomState && roomState.hostId === roomState.myPlayerId
  );

  const currentTeamParticipant = isTeamRoom
    ? roomState?.participants.find((p) => p.id === roomState.myPlayerId)
    : undefined;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-6">
      {/* Header & Top Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5DFD3] pb-5">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-slate-900">Scrabble</h1>
          <p className="text-sm text-slate-600 mt-1">
            Official 15×15 board with dictionary checking, bonus squares, and Normal or Team Match modes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isScrabbleRoom && variant !== null && (
            <div className="inline-flex items-center p-1 bg-[#EAE3D5] rounded-lg">
              <button
                type="button"
                onClick={() => setVariant('normal')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  variant === 'normal'
                    ? 'bg-[#FFFDF9] text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Normal
              </button>
              <button
                type="button"
                onClick={() => setVariant('team')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  variant === 'team'
                    ? 'bg-[#B91C1C] text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Team Match
              </button>
            </div>
          )}

          {variant === 'normal' && !isScrabbleRoom && (
            <div className="inline-flex items-center p-1 bg-[#EAE3D5] rounded-lg">
              <button
                type="button"
                onClick={() => setNormalMode('solo')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  normalMode === 'solo' ? 'bg-[#FFFDF9] text-slate-900 shadow-xs' : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Solo vs Bot
              </button>
              <button
                type="button"
                onClick={() => setNormalMode('multiplayer')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  normalMode === 'multiplayer'
                    ? 'bg-[#FFFDF9] text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Multiplayer Table
              </button>
            </div>
          )}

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

      {isScrabbleRoom && roomNotice && (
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

      {/* INITIAL 2-OPTION CHOOSER: NORMAL VS TEAM MATCH */}
      {!isScrabbleRoom && variant === null && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          {/* Option 1: Normal Scrabble */}
          <div className="relative rounded-2xl border-2 border-[#E2A83B] bg-[#FFFBEB] p-3 flex flex-col justify-between gap-3 shadow-xs">
            <SnowCapOverlay />
            <div className="relative overflow-hidden bg-gradient-to-r from-[#DF9A1E] to-[#F3BA4E] rounded-xl px-5 py-4 flex items-center justify-between text-white shadow-2xs">
              <CardHeaderSnowOverlay />
              <div className="relative z-10">
                <p className="text-xs font-bold uppercase tracking-wide text-amber-50">Option 1</p>
                <h2 className="font-display text-2xl font-extrabold">Normal Scrabble</h2>
              </div>
              <div className="relative z-10 w-11 h-11 rounded-xl bg-[#FFFDF9] flex items-center justify-center text-[#D97706] shrink-0 shadow-xs">
                <Trophy className="w-5 h-5" />
              </div>
            </div>
            <div className="bg-[#FFFDF9] rounded-xl p-5 flex-1 flex flex-col justify-between gap-5 border border-[#F3E5C2]">
              <div className="space-y-2">
                <p className="text-sm font-bold text-slate-900">Solo vs Adaptive Bot or 2–4 Player Table</p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Play classic Scrabble on a single 15×15 board—practice solo against Casual or Scholar Bot, or open a shared table for 2 to 4 friends.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setVariant('normal');
                    setNormalMode('solo');
                  }}
                  className="py-2.5 px-4 text-sm font-bold text-white bg-gradient-to-b from-[#558EF7] to-[#2159D4] hover:from-[#659AF9] hover:to-[#2963E0] rounded-full shadow-xs transition-all"
                >
                  Play Solo vs Bot
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVariant('normal');
                    setNormalMode('multiplayer');
                  }}
                  className="py-2.5 px-4 text-sm font-bold text-slate-900 bg-[#F5EFE4] hover:bg-[#EAE1D0] border border-[#DFD5C5] rounded-full transition-colors"
                >
                  2–4 Player Table
                </button>
              </div>
            </div>
          </div>

          {/* Option 2: Team Match */}
          <div className="relative rounded-2xl border-2 border-[#D0312D] bg-[#FFF5F5] p-3 flex flex-col justify-between gap-3 shadow-xs">
            <SnowCapOverlay />
            <CandyCaneAccent className="w-8 h-10 absolute -top-4 -right-2 z-20 rotate-[18deg] drop-shadow-xs" />
            <HollySprig className="w-7 h-7 absolute -bottom-2 -right-2 z-20 scale-x-[-1]" />
            <div className="relative overflow-hidden bg-gradient-to-r from-[#B91C1C] to-[#DC3B36] rounded-xl px-5 py-4 flex items-center justify-between text-white shadow-2xs">
              <CardHeaderSnowOverlay />
              <div className="relative z-10">
                <p className="text-xs font-bold uppercase tracking-wide text-red-100">Option 2</p>
                <h2 className="font-display text-2xl font-extrabold">Team Match</h2>
              </div>
              <div className="relative z-10 w-11 h-11 rounded-xl bg-[#FFFDF9] flex items-center justify-center text-[#B91C1C] shrink-0 shadow-xs">
                <Shield className="w-5 h-5" />
              </div>
            </div>
            <div className="bg-[#FFFDF9] rounded-xl p-5 flex-1 flex flex-col justify-between gap-5 border border-[#F3CECD]">
              <div className="space-y-2">
                <p className="text-sm font-bold text-slate-900">
                  Live Dual Leaderboards · Separated 1v1 Matches · Auto Bot Spare
                </p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Hosting immediately opens the live <strong>Top Players</strong> and <strong>Top Teams</strong> leaderboards. Players split into separate 1v1 matches, and any odd spare player automatically battles <strong>Holly Bot</strong>.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={roomActionLoading}
                  onClick={() => handleCreateTeamRoom()}
                  className="py-2.5 px-4 text-sm font-bold text-white bg-gradient-to-b from-[#DC2626] to-[#991B1B] hover:from-[#EF4444] hover:to-[#B91C1C] rounded-full shadow-xs transition-all disabled:opacity-60"
                >
                  {roomActionLoading ? 'Opening Leaderboards…' : 'Host Team Match'}
                </button>
                <button
                  type="button"
                  onClick={() => setVariant('team')}
                  className="py-2.5 px-4 text-sm font-bold text-white bg-gradient-to-b from-[#558EF7] to-[#2159D4] hover:from-[#659AF9] hover:to-[#2963E0] rounded-full shadow-xs transition-all"
                >
                  Join / Setup Teams
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TEAM MATCH SETUP (HOST / JOIN WHEN NOT YET IN TEAM ROOM) */}
      {variant === 'team' && !isScrabbleRoom && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setVariant(null)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Scrabble Mode Options</span>
          </button>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <form
              onSubmit={handleCreateTeamRoom}
              className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-6 space-y-4 shadow-2xs"
            >
              <div>
                <h2 className="font-display text-xl font-extrabold text-slate-900">
                  Host Team Match
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Opens your live <strong>Top Players</strong> &amp; <strong>Top Teams</strong> leaderboards right away while players join with your code.
                </p>
              </div>

              <div>
                <label htmlFor="team-host-name" className="block text-sm font-semibold text-slate-800 mb-1">
                  Host Name
                </label>
                <input
                  id="team-host-name"
                  type="text"
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  placeholder="Tournament Host"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F0] border border-[#DFD5C5] rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
                />
              </div>

              <div>
                <span className="block text-sm font-semibold text-slate-800 mb-1.5">Number of Teams</span>
                <div className="grid grid-cols-3 gap-2">
                  {([2, 3, 4] as const).map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setTeamCount(count)}
                      className={`py-2 text-xs font-bold rounded-xl border transition-colors ${
                        teamCount === count
                          ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                          : 'bg-[#FAF7F0] text-slate-800 border-[#DFD5C5] hover:bg-[#F3ECE0]'
                      }`}
                    >
                      {count} Teams
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {Array.from({ length: teamCount }).map((_, idx) => (
                  <div key={idx}>
                    <label
                      htmlFor={`team-name-${idx}`}
                      className="block text-xs font-semibold text-slate-600 mb-1"
                    >
                      Team {idx + 1} Name
                    </label>
                    <input
                      id={`team-name-${idx}`}
                      type="text"
                      value={teamNames[idx]}
                      onChange={(e) => {
                        const next = [...teamNames];
                        next[idx] = e.target.value;
                        setTeamNames(next);
                      }}
                      maxLength={24}
                      className="w-full px-3 py-1.5 text-xs bg-[#FAF7F0] border border-[#DFD5C5] rounded-lg focus:outline-none focus:border-[#2563EB] focus:bg-white"
                    />
                  </div>
                ))}
              </div>

              {setupError && (
                <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {setupError}
                </p>
              )}

              <button
                type="submit"
                disabled={roomActionLoading}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-xl disabled:opacity-60 transition-colors"
              >
                {roomActionLoading ? 'Opening Leaderboards…' : 'Host Team Match (Open Leaderboards)'}
              </button>
            </form>

            <form
              onSubmit={handleJoinRoom}
              className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-6 space-y-4 shadow-2xs"
            >
              <div>
                <h2 className="font-display text-xl font-extrabold text-slate-900">
                  Join a Team Match
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Enter the room code from your host. You can switch teams in the lobby before matches begin.
                </p>
              </div>
              <div>
                <label htmlFor="team-join-code" className="block text-sm font-semibold text-slate-800 mb-1">
                  Room Code
                </label>
                <input
                  id="team-join-code"
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="e.g. SCR729"
                  maxLength={8}
                  required
                  className="w-full px-3.5 py-2 text-sm font-mono-num uppercase tracking-widest bg-[#FAF7F0] border border-[#DFD5C5] rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="team-join-name" className="block text-sm font-semibold text-slate-800 mb-1">
                  Nickname <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  id="team-join-name"
                  type="text"
                  value={joinName}
                  onChange={(e) => {
                    setJoinName(e.target.value);
                    if (joinSetupError) setJoinSetupError(null);
                  }}
                  placeholder="Your nickname (required)"
                  maxLength={28}
                  required
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F0] border border-[#DFD5C5] rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
                />
              </div>
              {joinSetupError && (
                <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {joinSetupError}
                </p>
              )}
              <button
                type="submit"
                disabled={roomActionLoading}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl disabled:opacity-60 transition-colors"
              >
                {roomActionLoading ? 'Joining…' : 'Join Team Match'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TEAM MATCH HOST COMMAND CENTER (ALWAYS SHOWS BOTH LEADERBOARDS IMMEDIATELY) */}
      {isHostInTeamRoom && roomState?.scrabbleTeam && (
        <div className="space-y-6">
          {/* Host Control Header */}
          <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#B91C1C]">
                  Team Match Host · {connected ? 'Live' : 'Connecting'}
                </span>
                <span className="text-xs text-slate-400">·</span>
                <span className="text-xs font-semibold text-slate-600">
                  Round {roomState.scrabbleTeam.roundNumber || 1} ({roomState.scrabbleTeam.status})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-2xl font-extrabold text-slate-900">
                  Room Code:{' '}
                  <span className="font-mono-num tracking-wider text-[#B91C1C]">
                    {roomState.code}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => handleCopyCode(roomState.code)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-800 bg-[#FAF7F0] hover:bg-[#EFE7D8] border border-[#DFD5C5] rounded-lg"
                >
                  {copiedCode ? (
                    <Check className="w-3.5 h-3.5 text-[#2E6F40]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                </button>
              </div>
              <p className="text-xs text-slate-600">
                Players are automatically separated into 1v1 matches when you click start. One odd spare player fights <strong>Holly Bot</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {roomState.scrabbleTeam.status === 'LOBBY' ? (
                <button
                  type="button"
                  disabled={roomState.scrabbleTeam.playerLeaderboard.length < 1}
                  onClick={() => {
                    setInspectedMatchId(null);
                    sendAction('scrabble_team:start');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#2E6F40] hover:bg-[#245932] rounded-xl disabled:opacity-50 transition-colors"
                >
                  <Play className="w-4 h-4" />
                  <span>Separate &amp; Start Matches</span>
                </button>
              ) : (
                roomState.scrabbleTeam.resetVote && (
                  <div className="px-3.5 py-2 text-xs font-semibold bg-[#FAF7F0] border border-[#DFD5C5] rounded-xl text-slate-800">
                    Reset Board Vote:{' '}
                    <span className="font-mono-num font-extrabold text-[#B91C1C]">
                      {roomState.scrabbleTeam.resetVote.voteCount}/{roomState.scrabbleTeam.resetVote.totalVoters}
                    </span>{' '}
                    (needs {roomState.scrabbleTeam.resetVote.requiredVotes} · 75%)
                  </div>
                )
              )}

              {roomState.scrabbleTeam.status !== 'LOBBY' && (
                <button
                  type="button"
                  onClick={() => {
                    setInspectedMatchId(null);
                    sendAction('scrabble_team:reset');
                  }}
                  className="px-3.5 py-2.5 text-xs font-bold text-slate-700 bg-[#FAF7F0] hover:bg-[#EFE7D8] border border-[#DFD5C5] rounded-xl"
                >
                  Reset Tournament
                </button>
              )}

              <button
                type="button"
                onClick={onLeaveRoom}
                className="px-3.5 py-2.5 text-xs font-bold text-[#B91C1C] hover:bg-red-50 rounded-xl"
              >
                Leave
              </button>
            </div>
          </div>

          {wsError && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
              {wsError}
            </p>
          )}

          {/* TWO LEADERBOARDS: TOP PLAYERS + TOP TEAMS */}
          <TeamLeaderboards
            scrabbleTeam={roomState.scrabbleTeam}
            myPlayerId={roomState.myPlayerId}
            connected={connected}
          />

          {/* Team Rosters in Lobby */}
          {roomState.scrabbleTeam.status === 'LOBBY' && (
            <section className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Team Rosters in Lobby ({roomState.scrabbleTeam.playerLeaderboard.length} players ready)
                </h3>
                <span className="text-xs text-slate-600">
                  {roomState.scrabbleTeam.playerLeaderboard.length === 1
                    ? '1 player ready — will play Holly Bot!'
                    : roomState.scrabbleTeam.playerLeaderboard.length % 2 === 1
                      ? `${Math.floor(roomState.scrabbleTeam.playerLeaderboard.length / 2)} 1v1 matches + 1 Bot match`
                      : `${roomState.scrabbleTeam.playerLeaderboard.length / 2} separated 1v1 matches`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {roomState.scrabbleTeam.teams.map((team) => {
                  const style = getTeamColorStyle(team.color);
                  const members = roomState.scrabbleTeam!.playerLeaderboard.filter(
                    (p) => p.teamId === team.id
                  );
                  return (
                    <div
                      key={team.id}
                      className={`rounded-xl border p-4 space-y-2.5 ${style.card} ${style.bar}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-sm font-extrabold ${style.text}`}>{team.name}</span>
                        <span className="font-mono-num text-xs font-bold text-slate-700">
                          {members.length}
                        </span>
                      </div>
                      {members.length === 0 ? (
                        <p className="text-xs text-slate-500">No players assigned yet</p>
                      ) : (
                        <ul className="space-y-1">
                          {members.map((m) => (
                            <li
                              key={m.playerId}
                              className="text-xs font-semibold text-slate-800 bg-white/80 border border-[#E5DFD3] rounded-lg px-2.5 py-1.5 flex items-center justify-between"
                            >
                              <span className="truncate">{m.name}</span>
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  m.connected ? 'bg-[#2E6F40]' : 'bg-slate-300'
                                }`}
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Live Separated 1v1 Matches Grid */}
          {roomState.scrabbleTeam.matches.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#2563EB]" />
                  <span>Separated Matches ({roomState.scrabbleTeam.matches.length})</span>
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {roomState.scrabbleTeam.matches.map((m) => (
                  <div
                    key={m.id}
                    className={`bg-[#FFFDF9] border rounded-2xl p-4 space-y-3 ${
                      inspectedMatchId === m.id
                        ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20'
                        : 'border-[#E5DFD3]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900">{m.label}</span>
                        {m.isBotMatch && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#235673]">
                            <Bot className="w-3.5 h-3.5" />
                            <span>Bot Table</span>
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-bold ${
                          m.status === 'FINISHED' ? 'text-[#2E6F40]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {m.status === 'FINISHED' ? `Won: ${m.winnerName}` : `Turn: ${m.currentTurnName}`}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {m.players.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between bg-[#FAF7F0] border border-[#E8E0D2] rounded-lg px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">
                              {p.name}
                              {p.isBot ? ' (Bot)' : ''}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">{p.teamName}</p>
                          </div>
                          <span className="font-mono-num text-base font-extrabold text-slate-900 shrink-0">
                            {p.matchScore}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
                      <span className="font-mono-num">
                        Turn #{m.turnNumber} · Bag: {m.unlimitedBag ? '∞ Unlimited' : m.bagCount}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setInspectedMatchId((prev) => (prev === m.id ? null : m.id))
                        }
                        className="inline-flex items-center gap-1 font-bold text-[#2563EB] hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{inspectedMatchId === m.id ? 'Hide Board' : 'Inspect Board'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Host Live Board Inspector */}
              {inspectedMatch && inspectedMatch.board && (
                <div className="bg-[#FFFDF9] border border-[#2563EB]/40 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-display text-lg font-extrabold text-slate-900">
                        Live View: {inspectedMatch.label}
                      </h4>
                      <p className="text-xs text-slate-600">
                        {inspectedMatch.players.map((p) => `${p.name} (${p.matchScore})`).join(' vs ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectedMatchId(null)}
                      aria-label="Close board preview"
                      className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    <div className="lg:col-span-8">
                      {renderBoardGrid(inspectedMatch.board, false)}
                    </div>
                    <div className="lg:col-span-4 bg-[#FAF7F0] border border-[#E5DFD3] rounded-xl p-4 space-y-2.5">
                      <h5 className="font-display text-sm font-bold text-slate-900">Table Moves</h5>
                      {!inspectedMatch.moveLog || inspectedMatch.moveLog.length === 0 ? (
                        <p className="text-xs text-slate-500">No moves played yet at this table.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-72 overflow-y-auto">
                          {[...inspectedMatch.moveLog].reverse().map((mv, idx) => (
                            <div
                              key={`${mv.turnNumber}-${idx}-${mv.playerId}-${mv.type}`}
                              className="flex items-center justify-between text-xs border-b border-[#E5DFD3] pb-1.5"
                            >
                              <span className="text-slate-800">
                                <span className="font-semibold">{mv.playerName}</span>:{' '}
                                {mv.type === 'play'
                                  ? mv.words.join(', ')
                                  : mv.type === 'swap'
                                    ? 'Swapped'
                                    : mv.type === 'leave'
                                      ? 'Left the game'
                                      : 'Passed'}
                              </span>
                              <span className="font-mono-num font-bold text-slate-900">
                                {mv.score > 0 ? `+${mv.score}` : '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* TEAM MATCH PLAYER LOBBY / WAITING ROOM */}
      {isTeamRoom &&
        !isHostInTeamRoom &&
        roomState?.scrabbleTeam &&
        !myTeamMatch && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-6 space-y-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-[#B91C1C]">
                    Team Match Lobby · {connected ? 'Connected' : 'Connecting'}
                  </p>
                  <h2 className="font-display text-2xl font-extrabold text-slate-900 mt-0.5">
                    Room <span className="font-mono-num tracking-wider">{roomState.code}</span>
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="text-xs font-bold text-slate-600 hover:text-[#B91C1C]"
                >
                  Leave Room
                </button>
              </div>

              <div className="bg-[#FAF7F0] border border-[#E5DFD3] rounded-xl p-4 space-y-3">
                <p className="text-sm font-bold text-slate-900">Choose Your Team</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {roomState.scrabbleTeam.teams.map((team) => {
                    const selected = currentTeamParticipant?.teamId === team.id;
                    const style = getTeamColorStyle(team.color);
                    return (
                      <button
                        key={team.id}
                        type="button"
                        onClick={() => sendAction('scrabble_team:switch_team', { teamId: team.id })}
                        className={`p-3 rounded-xl border text-left transition-colors ${
                          selected
                            ? `${style.card} ${style.bar} ring-2 ring-[#2563EB]/30`
                            : 'bg-white border-[#E5DFD3] hover:bg-[#FAF7F0]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={`w-2.5 h-2.5 rounded-full ${style.dot}`} />
                          <span className="text-sm font-extrabold text-slate-900">{team.name}</span>
                        </div>
                        <span className="block text-xs text-slate-500 mt-1">
                          {selected ? 'Your current team' : 'Click to join'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#EEF5FC] border border-[#BBD8EA] rounded-xl p-4 text-sm text-[#1E3A5F]">
                Waiting for the host to click <strong>Separate &amp; Start Matches</strong>. You will automatically open your own 1v1 Scrabble board (or face Holly Bot if there is an odd player).
              </div>
            </div>

            <div className="lg:col-span-5">
              <TeamLeaderboards
                scrabbleTeam={roomState.scrabbleTeam}
                myPlayerId={roomState.myPlayerId}
                connected={connected}
                compact
              />
            </div>
          </div>
        )}

      {/* NORMAL MULTIPLAYER CREATE / JOIN SETUP */}
      {variant === 'normal' && normalMode === 'multiplayer' && !isScrabbleRoom && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <form
            onSubmit={handleCreateNormalRoom}
            className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-6 space-y-4 shadow-2xs"
          >
            <div>
              <h2 className="font-display text-xl font-extrabold text-slate-900">
                Create a Scrabble Table
              </h2>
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
                className="w-full px-3.5 py-2 text-sm bg-[#FAF7F0] border border-[#DFD5C5] rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
              />
            </div>
            {setupError && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {setupError}
              </p>
            )}
            <button
              type="submit"
              disabled={roomActionLoading}
              className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl disabled:opacity-60"
            >
              {roomActionLoading ? 'Creating Table…' : 'Open Multiplayer Table'}
            </button>
          </form>

          <form
            onSubmit={handleJoinRoom}
            className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-6 space-y-4 shadow-2xs"
          >
            <div>
              <h2 className="font-display text-xl font-extrabold text-slate-900">
                Join a Scrabble Table
              </h2>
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
                required
                className="w-full px-3.5 py-2 text-sm font-mono-num uppercase tracking-widest bg-[#FAF7F0] border border-[#DFD5C5] rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
              />
            </div>
            <div>
              <label htmlFor="scr-join-name" className="block text-sm font-medium text-slate-800 mb-1">
                Nickname <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                id="scr-join-name"
                type="text"
                value={joinName}
                onChange={(e) => {
                  setJoinName(e.target.value);
                  if (joinSetupError) setJoinSetupError(null);
                }}
                placeholder="Your nickname (required)"
                maxLength={28}
                required
                className="w-full px-3.5 py-2 text-sm bg-[#FAF7F0] border border-[#DFD5C5] rounded-xl focus:outline-none focus:border-[#2563EB] focus:bg-white"
              />
            </div>
            {joinSetupError && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {joinSetupError}
              </p>
            )}
            <button
              type="submit"
              disabled={roomActionLoading}
              className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-xl disabled:opacity-60"
            >
              {roomActionLoading ? 'Joining…' : 'Join Table'}
            </button>
          </form>
        </div>
      )}

      {/* NORMAL MULTIPLAYER LOBBY WAIT SCREEN */}
      {!isTeamRoom && isScrabbleRoom && roomState?.scrabble?.status === 'LOBBY' && (
        <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-8 max-w-2xl mx-auto space-y-6 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500">
                Scrabble Table Lobby · {connected ? 'Connected' : 'Connecting'}
              </p>
              <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                Table Code: <span className="font-mono-num tracking-wider">{roomState.code}</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => handleCopyCode(roomState.code)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-[#FAF7F0] hover:bg-[#EFE7D8] border border-[#DFD5C5] rounded-lg"
            >
              {copiedCode ? <Check className="w-4 h-4 text-[#2E6F40]" /> : <Copy className="w-4 h-4" />}
              <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
            </button>
          </div>

          <div className="border-t border-[#E5DFD3] pt-4">
            <p className="text-sm font-semibold text-slate-800 mb-3">
              Seated Players ({roomState.participants.length}/4)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {roomState.participants.map((p) => (
                <div
                  key={p.id}
                  className="bg-[#FAF7F0] border border-[#E5DFD3] rounded-lg px-4 py-3 flex items-center justify-between"
                >
                  <span className="font-medium text-slate-900 text-sm">
                    {p.name}
                    {p.id === roomState.myPlayerId ? ' (You)' : ''}
                  </span>
                  <span className="text-xs text-slate-500">{p.isHost ? 'Host' : 'Player'}</span>
                </div>
              ))}
            </div>
          </div>

          {wsError && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {wsError}
            </p>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={onLeaveRoom}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-[#B91C1C]"
            >
              Leave Table
            </button>
            {roomState.hostId === roomState.myPlayerId ? (
              <button
                type="button"
                disabled={roomState.participants.length < 2}
                onClick={() => sendAction('scrabble:start')}
                className="px-5 py-2.5 text-sm font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl disabled:opacity-50"
              >
                {roomState.participants.length < 2 ? 'Waiting for 2nd Player…' : 'Start Scrabble Match'}
              </button>
            ) : (
              <p className="text-sm text-slate-600">Waiting for the host to start the match…</p>
            )}
          </div>
        </div>
      )}

      {/* ACTIVE SCRABBLE BOARD (SOLO, NORMAL MULTIPLAYER, OR PLAYER IN TEAM SUB-MATCH) */}
      {activeBoard &&
        ((variant === 'normal' &&
          (normalMode === 'solo' ||
            (normalMode === 'multiplayer' && isScrabbleRoom && roomState?.scrabble?.status !== 'LOBBY'))) ||
          (isTeamRoom && !isHostInTeamRoom && myTeamMatch)) && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: 15x15 Board + Rack */}
            <div className="lg:col-span-8 space-y-4">
              {renderBoardGrid(activeBoard, true)}

              {/* Blank Wildcard Picker */}
              {blankPromptCoords && (
                <div className="bg-[#FFFDF9] border border-[#2563EB] rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-900">
                      Choose a letter for your blank tile
                    </p>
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
                        className="py-1.5 text-xs font-bold bg-[#F3E1C0] hover:bg-[#B91C1C] hover:text-white border border-[#C8A878] rounded text-[#2C1A12] transition-colors"
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Rack & Action Controls */}
              <div className="relative bg-[#FFFDF9] border border-[#D4E2F2] rounded-2xl p-4 space-y-4 shadow-xs">
                <SnowCapOverlay variant="compact" />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    {swapMode
                      ? 'Select tiles to swap with the bag, then confirm.'
                      : isMyTurn
                        ? 'Your turn — select or drag tiles onto the board, then click Play Word.'
                        : 'Waiting for opponent move…'}
                  </span>
                  <span className="font-mono-num bg-[#FAF7F0] border border-[#E5DFD3] px-2.5 py-1 rounded-md font-semibold text-slate-700">
                    Bag:{' '}
                    {isTeamRoom || myTeamMatch?.unlimitedBag
                      ? '∞ Unlimited'
                      : `${
                          normalMode === 'multiplayer'
                            ? roomState?.scrabble?.bagCount ?? 0
                            : soloState?.bagCount ?? 0
                        } tiles`}
                  </span>
                </div>

                {/* 7-Tile Rack */}
                <div className="flex items-center justify-center gap-2 sm:gap-3 py-2.5 bg-[#EFE8DA] rounded-xl px-3 min-h-[66px]">
                  {orderedRack.length === 0 ? (
                    <span className="text-xs text-slate-600">All rack tiles placed on board</span>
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
                                prev.includes(tile.id)
                                  ? prev.filter((id) => id !== tile.id)
                                  : [...prev, tile.id]
                              );
                            } else {
                              setSelectedTileId((prev) => (prev === tile.id ? null : tile.id));
                            }
                          }}
                          className={`w-11 h-11 sm:w-12 sm:h-12 rounded-md transition-transform ${
                            isSelected || isSwapping
                              ? '-translate-y-1.5 ring-2 ring-[#B91C1C]'
                              : 'hover:-translate-y-0.5'
                          }`}
                        >
                          {renderTileFace(tile, false)}
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Admin Unrestricted Letter Picker */}
                {isAdmin && !swapMode && (
                  <div className="bg-[#FFF5F5] border border-[#B91C1C]/35 rounded-xl p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#B91C1C]">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Admin Letter Picker — Select any letter</span>
                      </span>
                      <span className="text-[11px] text-slate-600">
                        {selectedTileId && orderedRack.some((t) => t.id === selectedTileId)
                          ? 'Replaces selected rack tile & keeps it ready to place'
                          : orderedRack.length > 0
                            ? 'Sets next rack tile & selects it for placement'
                            : rawRack.length < 7
                              ? 'Adds picked letter to your rack'
                              : 'Recall or undo a placed tile to edit another letter'}
                      </span>
                    </div>
                    <div className="grid grid-cols-9 sm:grid-cols-14 gap-1">
                      {[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), '?'].map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          disabled={adminPickingLetter || (orderedRack.length === 0 && rawRack.length >= 7)}
                          onClick={() => handleAdminPickLetter(ch)}
                          title={ch === '?' ? 'Blank wildcard tile' : `Pick letter ${ch}`}
                          className="py-1.5 text-xs font-extrabold bg-[#F3E1C0] hover:bg-[#B91C1C] hover:text-white border border-[#C8A878] rounded text-[#2C1A12] transition-colors disabled:opacity-40"
                        >
                          {ch}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {(actionError || wsError) && (
                  <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {actionError || wsError}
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
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-[#FAF7F0] hover:bg-[#EFE7D8] border border-[#E5DFD3] rounded-lg disabled:opacity-40"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Recall</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShuffleRack}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-[#FAF7F0] hover:bg-[#EFE7D8] border border-[#E5DFD3] rounded-lg"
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
                        swapMode
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 bg-[#FAF7F0] hover:bg-[#EFE7D8] border border-[#E5DFD3]'
                      }`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{swapMode ? 'Cancel Swap' : 'Swap'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePassTurn}
                      disabled={!isMyTurn || soloLoading}
                      className="px-3 py-2 text-xs font-semibold text-slate-700 bg-[#FAF7F0] hover:bg-[#EFE7D8] border border-[#E5DFD3] rounded-lg disabled:opacity-40"
                    >
                      Pass
                    </button>
                  </div>

                  {swapMode ? (
                    <button
                      type="button"
                      onClick={handleConfirmSwap}
                      disabled={swapTileIds.length === 0 || soloLoading}
                      className="px-5 py-2 text-sm font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl disabled:opacity-50"
                    >
                      Swap {swapTileIds.length} Tiles
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handlePlayWord}
                      disabled={!isMyTurn || pendingPlacements.length === 0 || soloLoading}
                      className="px-5 py-2 text-sm font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-xl disabled:opacity-50"
                    >
                      {soloLoading ? 'Validating…' : 'Play Word'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Right Sidebar: Match Scoreboard, Leaderboards & Move Log */}
            <aside className="lg:col-span-4 space-y-4">
              {isTeamRoom && myTeamMatch && roomState?.scrabbleTeam ? (
                <>
                  {/* Player's Active 1v1 Table */}
                  <div className="bg-[#FFFDF9] border-2 border-[#B91C1C]/40 rounded-2xl p-5 space-y-4 shadow-2xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[#B91C1C]">
                          {myTeamMatch.label} · Room {roomState.code}
                        </p>
                        <h2 className="font-display text-lg font-extrabold text-slate-900">
                          {myTeamMatch.isBotMatch ? '1v1 vs Holly Bot' : '1v1 Team Match'}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={onLeaveRoom}
                        className="text-xs font-bold text-slate-600 hover:text-[#B91C1C]"
                      >
                        Leave
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {myTeamMatch.players.map((p) => {
                        const isMe = p.id === roomState.myPlayerId;
                        const isTurn = myTeamMatch.currentTurnPlayerId === p.id && myTeamMatch.status === 'PLAYING';
                        return (
                          <div
                            key={p.id}
                            className={`flex items-center justify-between p-3 rounded-xl border ${
                              isTurn
                                ? 'bg-[#FFF3CC] border-[#E2A83B]'
                                : 'bg-[#FAF7F0] border-[#E5DFD3]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 text-sm truncate">
                                {p.name}
                                {isMe ? ' (You)' : ''}
                              </p>
                              <p className="text-xs text-slate-600 truncate">
                                {p.teamName} · {p.rackCount} tiles{isTurn ? ' · Active Turn' : ''}
                              </p>
                            </div>
                            <span className="font-mono-num text-xl font-extrabold text-slate-900">
                              {p.matchScore}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {myTeamMatch.status === 'FINISHED' && (
                      <div className="bg-[#F3FAF5] border border-[#BBE0C7] rounded-xl p-3.5 text-center space-y-1">
                        <p className="font-display text-base font-extrabold text-[#1F512D]">
                          Table Winner: {myTeamMatch.winnerName}
                        </p>
                        <p className="text-xs text-slate-600">
                          Vote below with the room (75% required) to reset the board and letters!
                        </p>
                      </div>
                    )}

                    {roomState.scrabbleTeam.resetVote && (
                      <div className="bg-[#FAF7F0] border border-[#DFD5C5] rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-900">Vote to Reset Board &amp; Letters</span>
                          <span className="font-mono-num font-bold text-[#B91C1C]">
                            {roomState.scrabbleTeam.resetVote.voteCount}/{roomState.scrabbleTeam.resetVote.totalVoters} (
                            {roomState.scrabbleTeam.resetVote.percent}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-[#E8E0D2] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#2E6F40] transition-all"
                            style={{
                              width: `${Math.min(100, roomState.scrabbleTeam.resetVote.percent)}%`,
                            }}
                          />
                        </div>
                        <p className="text-[11px] text-slate-600">
                          Needs 75% ({roomState.scrabbleTeam.resetVote.requiredVotes} of{' '}
                          {roomState.scrabbleTeam.resetVote.totalVoters} players) to deal fresh letters and clear the board.
                        </p>
                        {roomState.scrabbleTeam.resetVote.voterNames.length > 0 && (
                          <p className="text-[11px] text-[#2E6F40] font-semibold truncate">
                            Agreed: {roomState.scrabbleTeam.resetVote.voterNames.join(', ')}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => sendAction('scrabble_team:vote_reset')}
                          className={`w-full py-2 px-3 text-xs font-bold rounded-lg transition-colors ${
                            roomState.scrabbleTeam.resetVote.myVote
                              ? 'bg-[#FFF5F5] text-[#B91C1C] border border-[#B91C1C] hover:bg-[#FEE2E2]'
                              : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                          }`}
                        >
                          {roomState.scrabbleTeam.resetVote.myVote
                            ? 'Withdraw Reset Vote'
                            : 'Vote Reset Board & Letters'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Live Dual Leaderboards (Compact) */}
                  <TeamLeaderboards
                    scrabbleTeam={roomState.scrabbleTeam}
                    myPlayerId={roomState.myPlayerId}
                    connected={connected}
                    compact
                  />

                  {/* Table Move Log */}
                  <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-5 space-y-3">
                    <h3 className="font-display text-base font-bold text-slate-900">Table Move Log</h3>
                    {myTeamMatch.moveLog.length === 0 ? (
                      <p className="text-xs text-slate-500">Place the opening word across the center star (★).</p>
                    ) : (
                      <div className="space-y-2 max-h-52 overflow-y-auto">
                        {[...myTeamMatch.moveLog].reverse().map((m, idx) => (
                          <div
                            key={`${m.turnNumber}-${idx}-${m.playerId}-${m.type}`}
                            className="flex items-center justify-between text-xs border-b border-[#EFE8DC] pb-1.5"
                          >
                            <span className="text-slate-800">
                              <span className="font-semibold">{m.playerName}</span>:{' '}
                              {m.type === 'play'
                                ? m.words.join(', ')
                                : m.type === 'swap'
                                  ? 'Swapped'
                                  : m.type === 'leave'
                                    ? 'Left the game'
                                    : 'Passed'}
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
              ) : normalMode === 'solo' && soloState ? (
                <>
                  <div
                    className="relative rounded-2xl p-[4px] shadow-xs"
                    style={{
                      background:
                        'repeating-linear-gradient(135deg, #B91C1C 0 8px, #FFFDF9 8px 16px, #2E6F40 16px 24px, #FFFDF9 24px 32px)',
                    }}
                  >
                    <SnowCapOverlay variant="compact" />
                    <HollySprig className="w-7 h-7 absolute -top-2.5 -right-2 z-20" />
                    <HollySprig className="w-6 h-6 absolute -bottom-2 -left-2 z-20" />
                    <div className="relative bg-[#FFFDF9] rounded-xl p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-lg font-extrabold text-slate-900">Match Score</h2>
                        <div className="flex items-center gap-1 bg-[#FAF7F0] border border-[#E5DFD3] p-0.5 rounded-md">
                          {(['Casual', 'Scholar'] as const).map((diff) => (
                            <button
                              key={diff}
                              type="button"
                              onClick={() => {
                                setBotDifficulty(diff);
                                startSoloMatch(diff);
                              }}
                              className={`px-2.5 py-1 text-xs font-semibold rounded ${
                                botDifficulty === diff
                                  ? 'bg-[#FFFDF9] text-slate-900 shadow-2xs border border-[#DFD5C5]'
                                  : 'text-slate-600'
                              }`}
                            >
                              {diff}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAF7F0] border border-[#E5DFD3]">
                          <span className="font-semibold text-slate-900 text-sm">You</span>
                          <span className="font-mono-num text-xl font-extrabold text-slate-900">
                            {soloState.playerScore}
                          </span>
                        </div>
                        <div className="relative flex items-center justify-between p-3 rounded-xl bg-[#FAF7F0] border border-[#E5DFD3]">
                          <GiftBoxAccent className="w-6 h-6 absolute -top-2.5 -right-1.5 z-10" />
                          <div>
                            <span className="font-semibold text-slate-900 text-sm">{soloState.difficulty} Bot</span>
                            <span className="block text-xs text-slate-500">{soloState.botRackCount} tiles left</span>
                          </div>
                          <span className="font-mono-num text-xl font-extrabold text-slate-900">
                            {soloState.botScore}
                          </span>
                        </div>
                      </div>

                      {soloState.status === 'FINISHED' && (
                        <div className="bg-[#F3FAF5] border border-[#BBE0C7] rounded-xl p-3.5 text-center space-y-2">
                          <p className="font-display text-lg font-bold text-[#1F512D]">
                            Winner: {soloState.winner}
                          </p>
                          <button
                            type="button"
                            onClick={() => startSoloMatch(botDifficulty)}
                            className="w-full py-2 text-xs font-bold text-white bg-[#2E6F40] hover:bg-[#245932] rounded-lg"
                          >
                            Play Again
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => startSoloMatch(botDifficulty)}
                        className="w-full py-2.5 text-xs font-bold text-white bg-gradient-to-b from-[#DC2626] to-[#991B1B] hover:from-[#EF4444] hover:to-[#B91C1C] rounded-xl transition-all shadow-xs"
                      >
                        Restart Match
                      </button>
                    </div>
                  </div>

                  <div className="relative bg-[#FFFDF9] border border-[#D4E2F2] rounded-2xl p-5 space-y-3 shadow-xs">
                    <SnowCapOverlay variant="compact" />
                    <HollySprig className="w-6 h-6 absolute -top-2 -right-2 z-20" />
                    <h3 className="font-display text-base font-bold text-slate-900">Recent Moves</h3>
                    {soloState.moveLog.length === 0 ? (
                      <p className="text-xs text-slate-500">Opening word must cover the center star (★).</p>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto">
                        {[...soloState.moveLog].reverse().map((m) => (
                          <div
                            key={m.turn}
                            className="flex items-center justify-between text-xs border-b border-[#EFE8DC] pb-1.5"
                          >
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
                    <Leaderboard
                      roomState={roomState}
                      mode="scrabble"
                      connected={connected}
                      onLeaveRoom={onLeaveRoom}
                    />

                    {roomState.scrabble.status === 'FINISHED' && (
                      <div className="bg-[#F3FAF5] border border-[#BBE0C7] rounded-2xl p-4 text-center space-y-1">
                        <p className="font-display text-lg font-bold text-[#1F512D]">
                          Winner: {roomState.scrabble.winnerName}
                        </p>
                        <p className="text-xs text-slate-600">
                          Vote below (75% required) to reset the board and deal fresh letters.
                        </p>
                      </div>
                    )}

                    {roomState.scrabble.resetVote && (
                      <div className="bg-[#FFFDF9] border border-[#DFD5C5] rounded-2xl p-4 space-y-2.5 shadow-xs">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-900">Vote to Reset Board &amp; Letters</span>
                          <span className="font-mono-num font-bold text-[#B91C1C]">
                            {roomState.scrabble.resetVote.voteCount}/{roomState.scrabble.resetVote.totalVoters} (
                            {roomState.scrabble.resetVote.percent}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-[#E8E0D2] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#2E6F40] transition-all"
                            style={{
                              width: `${Math.min(100, roomState.scrabble.resetVote.percent)}%`,
                            }}
                          />
                        </div>
                        <p className="text-[11px] text-slate-600">
                          75% agreement ({roomState.scrabble.resetVote.requiredVotes} of{' '}
                          {roomState.scrabble.resetVote.totalVoters} players) resets the board &amp; letters.
                        </p>
                        {roomState.scrabble.resetVote.voterNames.length > 0 && (
                          <p className="text-[11px] text-[#2E6F40] font-semibold truncate">
                            Agreed: {roomState.scrabble.resetVote.voterNames.join(', ')}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => sendAction('scrabble:vote_reset')}
                          className={`w-full py-2 px-3 text-xs font-bold rounded-xl transition-colors ${
                            roomState.scrabble.resetVote.myVote
                              ? 'bg-[#FFF5F5] text-[#B91C1C] border border-[#B91C1C] hover:bg-[#FEE2E2]'
                              : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                          }`}
                        >
                          {roomState.scrabble.resetVote.myVote
                            ? 'Withdraw Reset Vote'
                            : 'Vote Reset Board & Letters'}
                        </button>
                      </div>
                    )}

                    <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-5 space-y-3">
                      <h3 className="font-display text-base font-bold text-slate-900">Table Move Log</h3>
                      {roomState.scrabble.moveLog.length === 0 ? (
                        <p className="text-xs text-slate-500">Place the opening word across the center star.</p>
                      ) : (
                        <div className="space-y-2 max-h-60 overflow-y-auto">
                          {[...roomState.scrabble.moveLog].reverse().map((m, idx) => (
                            <div
                              key={`${m.turnNumber}-${idx}-${m.playerId}-${m.type}`}
                              className="flex items-center justify-between text-xs border-b border-[#EFE8DC] pb-1.5"
                            >
                              <span className="text-slate-800">
                                <span className="font-semibold">{m.playerName}</span>:{' '}
                                {m.type === 'play'
                                  ? m.words.join(', ')
                                  : m.type === 'swap'
                                    ? 'Swapped'
                                    : m.type === 'leave'
                                      ? 'Left the game'
                                      : 'Passed'}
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
