import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, HelpCircle, Lightbulb, RotateCcw, Users } from 'lucide-react';
import { playTone } from '../lib/audio';
import { useRoomSocket } from '../lib/useRoomSocket';
import type { ActiveRoomSession, ContextoGuess, RoomSnapshot } from '../types';

interface ContextoViewProps {
  activeRoom: ActiveRoomSession | null;
  onEnterRoom: (session: ActiveRoomSession) => void;
  onLeaveRoom: () => void;
}

type Tier = 'Everyday' | 'Academic' | 'Literary';

function getProximityWidth(rank: number): number {
  if (rank === 1) return 100;
  if (rank <= 20) return 90;
  if (rank <= 60) return 78;
  if (rank <= 150) return 62;
  if (rank <= 450) return 44;
  if (rank <= 1500) return 26;
  return 12;
}

function getTierStyles(tier: ContextoGuess['tier']) {
  switch (tier) {
    case 'Exact':
      return {
        bar: 'bg-emerald-600',
        text: 'text-emerald-800',
        row: 'border-emerald-300 bg-emerald-50/70',
        label: 'Exact Match',
      };
    case 'Very Close':
      return {
        bar: 'bg-emerald-500',
        text: 'text-emerald-700',
        row: 'border-emerald-200 bg-white',
        label: 'Very Close',
      };
    case 'Warm':
      return {
        bar: 'bg-amber-500',
        text: 'text-amber-800',
        row: 'border-slate-200 bg-white',
        label: 'Warm',
      };
    default:
      return {
        bar: 'bg-slate-400',
        text: 'text-slate-600',
        row: 'border-slate-200 bg-white',
        label: 'Distant',
      };
  }
}

export function ContextoView({ activeRoom, onEnterRoom, onLeaveRoom }: ContextoViewProps) {
  const isContextoRoom = activeRoom?.initialState.mode === 'contexto';
  const [mode, setMode] = useState<'solo' | 'multiplayer'>(isContextoRoom ? 'multiplayer' : 'solo');

  // Solo state
  const [soloTier, setSoloTier] = useState<Tier>('Everyday');
  const [soloSessionId, setSoloSessionId] = useState<string | null>(null);
  const [soloGuesses, setSoloGuesses] = useState<ContextoGuess[]>([]);
  const [soloLastGuess, setSoloLastGuess] = useState<ContextoGuess | null>(null);
  const [soloSolved, setSoloSolved] = useState(false);
  const [soloRevealed, setSoloRevealed] = useState<string | null>(null);
  const [soloLoading, setSoloLoading] = useState(false);
  const [soloError, setSoloError] = useState<string | null>(null);
  const [guessInput, setGuessInput] = useState('');
  const [showHowTo, setShowHowTo] = useState(false);

  // Multiplayer setup state
  const [hostName, setHostName] = useState('');
  const [roomTier, setRoomTier] = useState<Tier>('Everyday');
  const [customSecret, setCustomSecret] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [roomActionLoading, setRoomActionLoading] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [nextRoundCustom, setNextRoundCustom] = useState('');

  const { roomState, connected, errorMsg: wsError, clearError, sendAction } = useRoomSocket(
    isContextoRoom ? activeRoom : null
  );

  useEffect(() => {
    if (isContextoRoom) {
      setMode('multiplayer');
    }
  }, [isContextoRoom]);

  const startSoloPuzzle = async (tier: Tier = soloTier) => {
    setSoloLoading(true);
    setSoloError(null);
    setSoloGuesses([]);
    setSoloLastGuess(null);
    setSoloSolved(false);
    setSoloRevealed(null);
    try {
      const res = await fetch('/api/contexto/solo/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier }),
      });
      const data = (await res.json()) as { sessionId: string; tier: Tier; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not start puzzle.');
      setSoloSessionId(data.sessionId);
    } catch (err) {
      setSoloError(err instanceof Error ? err.message : 'Unable to start puzzle.');
    } finally {
      setSoloLoading(false);
    }
  };

  useEffect(() => {
    if (!soloSessionId && mode === 'solo') {
      startSoloPuzzle('Everyday');
    }
  }, [mode]);

  const handleSoloGuess = async (e: FormEvent) => {
    e.preventDefault();
    const word = guessInput.trim().toLowerCase();
    if (!word || !soloSessionId || soloSolved) return;
    setSoloLoading(true);
    setSoloError(null);
    try {
      const res = await fetch('/api/contexto/solo/guess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: soloSessionId, word }),
      });
      const data = (await res.json()) as {
        error?: string;
        guess?: ContextoGuess;
        guesses?: ContextoGuess[];
        solved?: boolean;
        revealedWord?: string | null;
      };
      if (!res.ok) {
        playTone('error');
        setSoloError(data.error || 'Could not evaluate guess.');
        return;
      }
      setGuessInput('');
      if (data.guess) setSoloLastGuess(data.guess);
      if (data.guesses) setSoloGuesses(data.guesses);
      if (data.solved) {
        setSoloSolved(true);
        setSoloRevealed(data.revealedWord || word);
        playTone('success');
      } else {
        playTone('tile');
      }
    } catch {
      setSoloError('Network error while checking word.');
    } finally {
      setSoloLoading(false);
    }
  };

  const handleSoloHint = async () => {
    if (!soloSessionId || soloSolved) return;
    setSoloLoading(true);
    setSoloError(null);
    try {
      const res = await fetch('/api/contexto/solo/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: soloSessionId }),
      });
      const data = (await res.json()) as {
        error?: string;
        hint?: ContextoGuess;
        guesses?: ContextoGuess[];
      };
      if (!res.ok) {
        setSoloError(data.error || 'Could not generate a hint.');
        return;
      }
      if (data.hint) setSoloLastGuess(data.hint);
      if (data.guesses) setSoloGuesses(data.guesses);
      playTone('chime');
    } catch {
      setSoloError('Network error while fetching hint.');
    } finally {
      setSoloLoading(false);
    }
  };

  const handleSoloGiveUp = async () => {
    if (!soloSessionId) return;
    const res = await fetch('/api/contexto/solo/give-up', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: soloSessionId }),
    });
    const data = (await res.json()) as { revealedWord?: string };
    if (data.revealedWord) {
      setSoloRevealed(data.revealedWord);
      setSoloSolved(true);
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
          mode: 'contexto',
          hostName: hostName.trim() || 'Room Host',
          contextoTier: roomTier,
          customTargetWord: customSecret.trim() || undefined,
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
        setSetupError(data.error || 'Could not create room.');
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
        setSetupError(data.error || 'Could not join room.');
        return;
      }
      onEnterRoom({
        code: data.code,
        playerId: data.playerId,
        playerToken: data.playerToken,
        initialState: data.state,
      });
    } catch {
      setSetupError('Network error while joining room.');
    } finally {
      setRoomActionLoading(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleMultiplayerGuess = (e: FormEvent) => {
    e.preventDefault();
    const word = guessInput.trim().toLowerCase();
    if (!word) return;
    clearError();
    sendAction('contexto:guess', { word });
    setGuessInput('');
  };

  const activeGuesses = mode === 'multiplayer' && roomState?.contexto ? roomState.contexto.myGuesses : soloGuesses;
  const activeSolved =
    mode === 'multiplayer' && roomState
      ? Boolean(roomState.participants.find((p) => p.id === roomState.myPlayerId)?.solved)
      : soloSolved;
  const activeRevealed =
    mode === 'multiplayer' && roomState?.contexto ? roomState.contexto.revealedWord : soloRevealed;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header & Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900">Contexto</h1>
          <p className="text-sm text-slate-600 mt-1">
            Find the secret English word by semantic closeness. Rank 1 is the exact word.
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
              Single Player
            </button>
            <button
              type="button"
              onClick={() => setMode('multiplayer')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'multiplayer' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Multiplayer Room
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowHowTo((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <HelpCircle className="w-4 h-4" />
            <span>Rules</span>
          </button>
        </div>
      </div>

      {showHowTo && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 text-sm text-slate-700 space-y-1.5">
          <p className="font-semibold text-slate-900">How Contexto Works</p>
          <p>
            Every valid English guess is scored by meaning similarity against the secret target word. Lower rank numbers mean closer meaning: Rank 2–60 are very close concepts, 61–450 are warm associations, and 451+ are distant.
          </p>
        </div>
      )}

      {/* MULTIPLAYER LOBBY SETUP (when not yet inside a Contexto room) */}
      {mode === 'multiplayer' && !isContextoRoom && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <form onSubmit={handleCreateRoom} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">Host a Contexto Room</h2>
              <p className="text-sm text-slate-600 mt-1">
                Start a live semantic race. Share the 6-character code with players or students.
              </p>
            </div>

            <div>
              <label htmlFor="ctx-host-name" className="block text-sm font-medium text-slate-800 mb-1">
                Your Name
              </label>
              <input
                id="ctx-host-name"
                type="text"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                placeholder="Host or Teacher name"
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-800 mb-1.5">Vocabulary Tier</span>
              <div className="grid grid-cols-3 gap-2">
                {(['Everyday', 'Academic', 'Literary'] as Tier[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setRoomTier(t)}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                      roomTier === t
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="ctx-custom-word" className="block text-sm font-medium text-slate-800 mb-1">
                Custom Secret Word (optional)
              </label>
              <input
                id="ctx-custom-word"
                type="text"
                value={customSecret}
                onChange={(e) => setCustomSecret(e.target.value)}
                placeholder="Leave blank for random word"
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            {setupError && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{setupError}</p>}

            <button
              type="submit"
              disabled={roomActionLoading}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60 transition-colors"
            >
              {roomActionLoading ? 'Creating Room…' : 'Create Contexto Room'}
            </button>
          </form>

          <form onSubmit={handleJoinRoom} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">Join Existing Room</h2>
              <p className="text-sm text-slate-600 mt-1">
                Enter the code shared by your host or teacher to compete live.
              </p>
            </div>

            <div>
              <label htmlFor="ctx-join-code" className="block text-sm font-medium text-slate-800 mb-1">
                Room Code
              </label>
              <input
                id="ctx-join-code"
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="e.g. LEX482"
                maxLength={8}
                className="w-full px-3.5 py-2 text-sm font-mono-num uppercase tracking-widest bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            <div>
              <label htmlFor="ctx-join-name" className="block text-sm font-medium text-slate-800 mb-1">
                Nickname
              </label>
              <input
                id="ctx-join-name"
                type="text"
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                placeholder="Your name"
                maxLength={28}
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={roomActionLoading}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 transition-colors"
            >
              {roomActionLoading ? 'Joining…' : 'Join Contexto Room'}
            </button>
          </form>
        </div>
      )}

      {/* ACTIVE GAME BOARD (Solo or Connected Multiplayer Room) */}
      {(mode === 'solo' || (mode === 'multiplayer' && isContextoRoom && roomState)) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Puzzle Column */}
          <div className="lg:col-span-8 space-y-5">
            {/* Toolbar */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              {mode === 'solo' ? (
                <>
                  <div className="flex items-center gap-1.5">
                    {(['Everyday', 'Academic', 'Literary'] as Tier[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setSoloTier(t);
                          startSoloPuzzle(t);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          soloTier === t ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSoloHint}
                      disabled={soloLoading || soloSolved}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md disabled:opacity-50"
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      <span>Hint</span>
                    </button>
                    {!soloSolved && (
                      <button
                        type="button"
                        onClick={handleSoloGiveUp}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-md"
                      >
                        Reveal Word
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startSoloPuzzle(soloTier)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>New Puzzle</span>
                    </button>
                  </div>
                </>
              ) : (
                roomState && (
                  <>
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <span className="font-mono-num font-bold text-slate-900 text-base tracking-wider">
                        {roomState.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(roomState.code)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                      >
                        {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                      </button>
                      <span className="text-xs text-slate-500">
                        Round {roomState.contexto?.roundNumber ?? 1} · {roomState.contexto?.tier} ·{' '}
                        {connected ? 'Live' : 'Reconnecting'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {!activeSolved && (
                        <button
                          type="button"
                          onClick={() => sendAction('contexto:hint')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
                        >
                          <Lightbulb className="w-3.5 h-3.5" />
                          <span>Hint</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onLeaveRoom}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-red-700 rounded-md"
                      >
                        Leave Room
                      </button>
                    </div>
                  </>
                )
              )}
            </div>

            {/* Solved Banner */}
            {activeSolved && activeRevealed && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-emerald-800 uppercase tracking-wide">
                    Puzzle Complete
                  </p>
                  <p className="font-display text-2xl font-bold text-slate-900 mt-0.5">
                    The secret word was &ldquo;{activeRevealed}&rdquo;
                  </p>
                  <p className="text-sm text-slate-700 mt-1">
                    Solved in <span className="font-mono-num font-semibold">{activeGuesses.length}</span> guesses.
                  </p>
                </div>
                {mode === 'solo' && (
                  <button
                    type="button"
                    onClick={() => startSoloPuzzle(soloTier)}
                    className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0"
                  >
                    Play Next Word
                  </button>
                )}
              </div>
            )}

            {/* Guess Input */}
            <form
              onSubmit={mode === 'solo' ? handleSoloGuess : handleMultiplayerGuess}
              className="flex gap-2.5"
            >
              <input
                type="text"
                value={guessInput}
                onChange={(e) => setGuessInput(e.target.value)}
                disabled={activeSolved || (mode === 'solo' && soloLoading)}
                placeholder="Type any English word (e.g. journey, river, grammar)…"
                aria-label="Enter your Contexto word guess"
                className="flex-1 px-4 py-3 text-base bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 disabled:bg-slate-100"
              />
              <button
                type="submit"
                disabled={activeSolved || (mode === 'solo' && soloLoading)}
                className="px-6 py-3 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {mode === 'solo' && soloLoading ? 'Checking…' : 'Guess'}
              </button>
            </form>

            {(soloError || wsError) && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                {mode === 'solo' ? soloError : wsError}
              </p>
            )}

            {/* Most Recent Solo Guess Highlight */}
            {mode === 'solo' && soloLastGuess && (
              <div className="bg-slate-900 text-white rounded-xl px-4 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-300">Latest guess</span>
                  <span className="font-semibold text-base">{soloLastGuess.word}</span>
                </div>
                <div className="flex items-center gap-3 text-sm">
                  <span className="text-slate-300">{getTierStyles(soloLastGuess.tier).label}</span>
                  <span className="font-mono-num font-bold">#{soloLastGuess.rank}</span>
                </div>
              </div>
            )}

            {/* Ranked Guesses List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 px-1">
                <span>Your Guesses ({activeGuesses.length})</span>
                <span>Sorted by Semantic Rank</span>
              </div>

              {activeGuesses.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
                  Submit your first English word above to see how close it is in meaning to the hidden word.
                </div>
              ) : (
                <div className="space-y-2">
                  {activeGuesses.map((g) => {
                    const styles = getTierStyles(g.tier);
                    const pct = getProximityWidth(g.rank);
                    return (
                      <div
                        key={g.word}
                        className={`relative overflow-hidden border rounded-lg px-4 py-2.5 flex items-center justify-between gap-4 ${styles.row}`}
                      >
                        <div
                          className={`absolute inset-y-0 left-0 opacity-12 ${styles.bar}`}
                          style={{ width: `${pct}%` }}
                          aria-hidden="true"
                        />
                        <div className="relative flex items-center gap-2.5 min-w-0">
                          <span className="font-semibold text-slate-900 truncate">{g.word}</span>
                          {g.isHint && (
                            <span className="text-xs text-slate-500 font-medium">· Hint</span>
                          )}
                        </div>
                        <div className="relative flex items-center gap-4 shrink-0">
                          <span className={`text-xs font-semibold ${styles.text}`}>{styles.label}</span>
                          <span className="font-mono-num text-sm font-bold text-slate-900 w-16 text-right">
                            #{g.rank}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar: Context & Multiplayer Leaderboard */}
          <aside className="lg:col-span-4 space-y-4">
            {mode === 'multiplayer' && roomState ? (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Users className="w-4 h-4 text-slate-600" />
                    <span>Room Standings</span>
                  </h2>
                  <span className="text-xs text-slate-500 font-mono-num">
                    {roomState.participants.length} players
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {[...roomState.participants]
                    .sort((a, b) => {
                      if (a.solved !== b.solved) return a.solved ? -1 : 1;
                      if (a.bestRank === null && b.bestRank === null) return 0;
                      if (a.bestRank === null) return 1;
                      if (b.bestRank === null) return -1;
                      return a.bestRank - b.bestRank;
                    })
                    .map((p) => (
                      <div key={p.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">
                            {p.name}
                            {p.id === roomState.myPlayerId ? ' (You)' : ''}
                          </p>
                          <p className="text-xs text-slate-500">
                            {p.guessCount} guesses · {p.solved ? 'Solved' : p.lastTier || 'In progress'}
                          </p>
                        </div>
                        <span className="font-mono-num font-bold text-slate-900 shrink-0">
                          {p.bestRank ? `#${p.bestRank}` : '—'}
                        </span>
                      </div>
                    ))}
                </div>

                {roomState.hostId === roomState.myPlayerId && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <label htmlFor="next-round-word" className="block text-xs font-medium text-slate-600">
                      Next Round Custom Word (optional)
                    </label>
                    <input
                      id="next-round-word"
                      type="text"
                      value={nextRoundCustom}
                      onChange={(e) => setNextRoundCustom(e.target.value)}
                      placeholder="Leave blank for random"
                      className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        sendAction('contexto:new_round', { customTargetWord: nextRoundCustom });
                        setNextRoundCustom('');
                      }}
                      className="w-full py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                    >
                      Start Next Round for Room
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="font-display text-lg font-bold text-slate-900">Semantic Guide</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Words are compared by real-world English usage and meaning. Synonyms, related objects, and thematic concepts rank closer to #1.
                </p>
                <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="font-semibold text-emerald-700">Very Close</span>
                    <span className="font-mono-num text-slate-600">#2 – #60</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-semibold text-amber-700">Warm</span>
                    <span className="font-mono-num text-slate-600">#61 – #450</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-semibold text-slate-600">Distant</span>
                    <span className="font-mono-num text-slate-600">#451+</span>
                  </div>
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
