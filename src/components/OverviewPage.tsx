import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Compass, Grid3X3, Radio, Trophy } from 'lucide-react';
import type {
  ActiveRoomSession,
  AuthUser,
  ClassRecord,
  GlobalEventRecord,
  NavTab,
  RoomSnapshot,
} from '../types';

interface OverviewPageProps {
  authUser: AuthUser | null;
  onNavigate: (tab: NavTab) => void;
  onJoinedRoom: (session: ActiveRoomSession) => void;
  onOpenAccountModal: () => void;
}

export function OverviewPage({
  authUser,
  onNavigate,
  onJoinedRoom,
  onOpenAccountModal,
}: OverviewPageProps) {
  const [events, setEvents] = useState<GlobalEventRecord[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [quickCode, setQuickCode] = useState('');
  const [quickName, setQuickName] = useState(authUser?.name || '');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    if (authUser?.name) setQuickName(authUser.name);
  }, [authUser?.name]);

  useEffect(() => {
    const loadHome = async () => {
      try {
        const [evRes, dirRes] = await Promise.all([
          fetch('/api/events'),
          fetch('/api/directory/teachers'),
        ]);
        if (evRes.ok) {
          const evData = (await evRes.json()) as { events?: GlobalEventRecord[] };
          setEvents((evData.events || []).filter((e) => e.status === 'live' && e.roomActive));
        }
        if (dirRes.ok) {
          const dirData = (await dirRes.json()) as { classes?: ClassRecord[] };
          setClasses((dirData.classes || []).slice(0, 3));
        }
      } catch {
        // Ignore transient home load error
      }
    };
    loadHome();
  }, []);

  const joinRoomByCode = async (code: string, playerName?: string) => {
    setJoinError(null);
    setJoining(true);
    try {
      const res = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          playerName: (playerName || quickName || authUser?.name || 'Guest Player').trim(),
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
      onJoinedRoom({
        code: data.code,
        playerId: data.playerId,
        playerToken: data.playerToken,
        initialState: data.state,
      });
    } catch {
      setJoinError('Network error while joining room.');
    } finally {
      setJoining(false);
    }
  };

  const handleQuickJoin = (e: FormEvent) => {
    e.preventDefault();
    if (quickCode.trim().length < 4) {
      setJoinError('Enter a 6-character room code.');
      return;
    }
    joinRoomByCode(quickCode);
  };

  const logoBgMap: Record<string, string> = {
    blue: 'bg-[#3B6FF5] text-white',
    amber: 'bg-[#FACC15] text-slate-900',
    coral: 'bg-[#FB7150] text-white',
    emerald: 'bg-emerald-600 text-white',
    violet: 'bg-indigo-600 text-white',
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-8">
      {/* Screenshot-style Blue Gradient Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#2B61EC] to-[#4E85F8] text-white p-7 sm:p-9 shadow-sm">
        <div
          className="absolute -right-10 -top-10 w-56 h-56 rounded-full bg-white/10 pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute right-24 -bottom-16 w-40 h-40 rounded-full bg-white/10 pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white text-balance">
              {authUser ? `Welcome back, ${authUser.name}!` : 'Welcome to Word Wizz!'}
            </h1>
            <p className="text-blue-100 text-base mt-2">
              Play Contexto, Scrabble, and classroom English quizzes—solo or together in live rooms.
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-5">
              <button
                type="button"
                onClick={() => onNavigate('contexto')}
                className="px-6 py-2.5 text-sm font-bold text-white bg-[#FB7150] hover:bg-[#EA5E3D] rounded-full transition-colors shadow-xs whitespace-nowrap shrink-0"
              >
                Start Daily Contexto
              </button>
              <button
                type="button"
                onClick={() => onNavigate('quizzes')}
                className="px-5 py-2.5 text-sm font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-full transition-colors whitespace-nowrap shrink-0"
              >
                Browse Quizzes
              </button>
              {!authUser && (
                <button
                  type="button"
                  onClick={onOpenAccountModal}
                  className="px-4 py-2.5 text-sm font-semibold text-white/95 hover:text-white underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  Make Student Account
                </button>
              )}
            </div>
          </div>

          {/* Clean Quick Room Join Box */}
          <form
            onSubmit={handleQuickJoin}
            className="bg-white/95 text-slate-900 rounded-2xl p-4 w-full lg:w-80 space-y-2.5 shadow-sm"
          >
            <p className="text-xs font-bold text-slate-700">Join Live Room or Event</p>
            <input
              type="text"
              value={quickCode}
              onChange={(e) => setQuickCode(e.target.value.toUpperCase())}
              placeholder="Room code (e.g. LEX482)"
              maxLength={8}
              className="w-full px-3 py-2 text-sm font-mono-num uppercase bg-[#F4F7FC] border border-slate-200 rounded-xl focus:outline-none focus:border-[#3B6FF5]"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder="Your nickname"
                maxLength={28}
                className="flex-1 min-w-0 px-3 py-2 text-sm bg-[#F4F7FC] border border-slate-200 rounded-xl focus:outline-none focus:border-[#3B6FF5]"
              />
              <button
                type="submit"
                disabled={joining}
                className="px-4 py-2 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {joining ? 'Joining…' : 'Join'}
              </button>
            </div>
            {joinError && <p className="text-xs text-red-600">{joinError}</p>}
          </form>
        </div>
      </section>

      {/* Live Admin-Hosted Events (if any active) */}
      {events.length > 0 && (
        <section aria-labelledby="live-events-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="live-events-heading" className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
              <Radio className="w-5 h-5 text-[#FB7150]" />
              <span>Live School &amp; Community Events</span>
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="bg-white border-2 border-[#FB7150] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <p className="text-xs font-bold text-[#FB7150] uppercase tracking-wide">
                    Live {ev.mode} Event · Room {ev.roomCode}
                  </p>
                  <h3 className="text-lg font-extrabold text-slate-900 mt-0.5">{ev.title}</h3>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {ev.description || `Hosted by ${ev.hostName}`} · {ev.playerCount ?? 0} joined
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => joinRoomByCode(ev.roomCode)}
                  className="px-5 py-2.5 text-sm font-bold text-white bg-[#FB7150] hover:bg-[#EA5E3D] rounded-full whitespace-nowrap shrink-0"
                >
                  Join Event
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Explore & Play — Screenshot Yellow & Coral Framed Cards */}
      <section aria-labelledby="explore-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="explore-heading" className="text-xl font-extrabold text-slate-900">
            Explore &amp; Play
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('quizzes')}
            className="text-sm font-bold text-[#3B6FF5] hover:underline"
          >
            Browse all quizzes
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 1: Sunny Yellow — Contexto */}
          <article className="rounded-2xl border-2 border-[#FCD34D] bg-[#FEFCE8] p-3 flex flex-col justify-between gap-3">
            <div className="bg-[#FDE047] rounded-xl px-4 py-3 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-[#D97706] shrink-0">
                <Compass className="w-5 h-5" />
              </div>
              <span className="font-extrabold text-slate-900 text-lg">Contexto</span>
            </div>

            <div className="bg-white rounded-xl p-4 flex-1 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">Semantic Rank · Solo &amp; Multiplayer</p>
                <p className="text-base font-bold text-slate-900 mt-1">Guess by Meaning</p>
                <p className="text-sm text-slate-600 mt-1">
                  Find the secret English word using semantic proximity ranks and dictionary hints.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('contexto')}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full transition-colors"
              >
                Play Now
              </button>
            </div>
          </article>

          {/* Card 2: Coral Orange — Scrabble */}
          <article className="rounded-2xl border-2 border-[#FB7150] bg-[#FFF5F2] p-3 flex flex-col justify-between gap-3">
            <div className="bg-[#FB7150] rounded-xl px-4 py-3 flex items-center gap-3 text-white">
              <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-[#FB7150] shrink-0">
                <Grid3X3 className="w-5 h-5" />
              </div>
              <span className="font-extrabold text-lg">Scrabble</span>
            </div>

            <div className="bg-white rounded-xl p-4 flex-1 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">15×15 Board · Solo Bot &amp; Tables</p>
                <p className="text-base font-bold text-slate-900 mt-1">Crossword Tile Match</p>
                <p className="text-sm text-slate-600 mt-1">
                  Challenge an adaptive bot or 2–4 friends with dictionary checking and bonus tiles.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('scrabble')}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full transition-colors"
              >
                Play Now
              </button>
            </div>
          </article>

          {/* Card 3: Sunny Yellow — English Quizzes */}
          <article className="rounded-2xl border-2 border-[#FCD34D] bg-[#FEFCE8] p-3 flex flex-col justify-between gap-3">
            <div className="bg-[#FDE047] rounded-xl px-4 py-3 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-[#3B6FF5] shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <span className="font-extrabold text-slate-900 text-lg">English Quizzes</span>
            </div>

            <div className="bg-white rounded-xl p-4 flex-1 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">Web Book Lookup · Solo &amp; Live Rooms</p>
                <p className="text-base font-bold text-slate-900 mt-1">Read, Write &amp; Compete</p>
                <p className="text-sm text-slate-600 mt-1">
                  Look up real books on the web to build reading quizzes, practice solo, or host live rooms.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('quizzes')}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full transition-colors"
              >
                Play Now
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* Quizzes & Active Teachers/Classes Strip (Screenshot Bottom Horizontal Row Style) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-slate-900">Teachers &amp; Classroom Quests</h2>
          <button
            type="button"
            onClick={() => onNavigate('classes')}
            className="text-sm font-bold text-[#3B6FF5] hover:underline"
          >
            View all teachers &amp; classes
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {classes.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => onNavigate('classes')}
              className="bg-white border border-slate-200 hover:border-[#3B6FF5] rounded-2xl p-4 flex items-center justify-between gap-4 text-left transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center font-extrabold text-sm tracking-tight shrink-0 ${
                    logoBgMap[cls.logoColor] || logoBgMap.blue
                  }`}
                >
                  {cls.logoText}
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 text-sm truncate">{cls.name}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {cls.teacherName} · {cls.memberCount} students
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-[#3B6FF5] shrink-0">Open →</span>
            </button>
          ))}

          {classes.length < 3 && (
            <button
              type="button"
              onClick={() => onNavigate('quizzes')}
              className="bg-white border border-slate-200 hover:border-[#3B6FF5] rounded-2xl p-4 flex items-center justify-between gap-4 text-left transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-[#EEF4FF] text-[#3B6FF5] flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 text-sm truncate">English Quizzes</p>
                  <p className="text-xs text-slate-500 truncate">Practice solo or host live quiz rooms</p>
                </div>
              </div>
              <span className="text-xs font-bold text-[#3B6FF5] shrink-0">Open →</span>
            </button>
          )}

          {classes.length < 2 && (
            <button
              type="button"
              onClick={() => onNavigate('teacher')}
              className="bg-white border border-slate-200 hover:border-[#3B6FF5] rounded-2xl p-4 flex items-center justify-between gap-4 text-left transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 text-sm truncate">Teacher &amp; Admin Studio</p>
                  <p className="text-xs text-slate-500 truncate">Sign in with teacher code or admin panel</p>
                </div>
              </div>
              <span className="text-xs font-bold text-[#3B6FF5] shrink-0">Open →</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
