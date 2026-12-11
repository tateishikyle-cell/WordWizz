import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BookOpen, Compass, Grid3X3, Radio, Sparkles, Trophy } from 'lucide-react';
import {
  CandyCaneAccent,
  CardHeaderSnowOverlay,
  GiftBoxAccent,
  HollySprig,
  SantaHatAccent,
  SnowCapOverlay,
  WinterPlayButton,
} from './FestiveDecor';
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
  const nicknameInputRef = useRef<HTMLInputElement>(null);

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
    const resolvedName = (playerName ?? quickName).trim();
    if (!resolvedName) {
      setJoinError('Please enter your nickname before joining.');
      nicknameInputRef.current?.focus();
      nicknameInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setJoining(true);
    try {
      const res = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          playerName: resolvedName,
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
    setJoinError(null);
    if (quickCode.trim().length < 4) {
      setJoinError('Enter a 6-character room code.');
      return;
    }
    if (!quickName.trim()) {
      setJoinError('Please enter your nickname before joining.');
      nicknameInputRef.current?.focus();
      return;
    }
    joinRoomByCode(quickCode, quickName);
  };

  const logoBgMap: Record<string, string> = {
    blue: 'bg-[#2563EB] text-white',
    amber: 'bg-[#E5AD40] text-[#3B2608]',
    coral: 'bg-[#B91C1C] text-white',
    emerald: 'bg-[#2E6F40] text-white',
    violet: 'bg-[#5A94C2] text-white',
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-8">
      {/* Festive Cranberry-Red Hero Banner matching reference screenshot */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#7F1D1D] via-[#A92323] to-[#8E1B1B] text-white p-7 sm:p-9 shadow-md border border-[#741616]">
        {/* Warm festive bokeh glows & snowflakes */}
        <div
          className="absolute -right-8 -top-10 w-60 h-60 rounded-full bg-[#F59E0B]/15 blur-xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute right-36 -bottom-14 w-44 h-44 rounded-full bg-white/10 blur-lg pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute left-12 top-3 w-28 h-28 rounded-full bg-white/5 pointer-events-none"
          aria-hidden="true"
        />
        <svg
          viewBox="0 0 800 220"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-35"
          aria-hidden="true"
        >
          <g stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" fill="none">
            <path d="M350 32v16M342 40h16M344 34l12 12M356 34l-12 12" />
            <path d="M510 155v14M503 162h14M505 157l10 10M515 157l-10 10" />
            <path d="M180 185v12M174 191h12M176 187l8 8M184 187l-8 8" />
          </g>
          <circle cx="285" cy="148" r="2.2" fill="#FFFFFF" />
          <circle cx="445" cy="68" r="2.5" fill="#FDE68A" />
          <circle cx="575" cy="128" r="2" fill="#FFFFFF" />
          <circle cx="115" cy="64" r="1.8" fill="#FFFFFF" />
        </svg>

        {/* Four corner holly & berry garlands */}
        <HollySprig className="w-8 h-8 absolute top-2 left-2 rotate-[-12deg]" />
        <HollySprig className="w-8 h-8 absolute bottom-2 left-2 rotate-[-75deg]" />
        <HollySprig className="w-8 h-8 absolute top-2 right-2 scale-x-[-1] rotate-[12deg]" />
        <HollySprig className="w-8 h-8 absolute bottom-2 right-2 scale-[-1] rotate-[-10deg]" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-7">
          <div className="max-w-xl">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white text-balance drop-shadow-xs">
              {authUser ? `Welcome back, ${authUser.name}!` : 'Welcome to Word Wizz!'}
            </h1>
            <p className="text-red-50/95 text-base mt-2 leading-relaxed">
              Play Contexto, Scrabble, Wordshake, and classroom English quizzes—solo or together in live rooms.
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-5">
              <button
                type="button"
                onClick={() => onNavigate('contexto')}
                className="px-6 py-2.5 text-sm font-bold text-white bg-gradient-to-b from-[#F05A42] to-[#C83724] hover:from-[#F46D57] hover:to-[#D43E2A] border border-white/30 rounded-full transition-all shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_2px_6px_rgba(0,0,0,0.2)] whitespace-nowrap shrink-0"
              >
                Start Daily Contexto
              </button>
              <button
                type="button"
                onClick={() => onNavigate('quizzes')}
                className="px-5 py-2.5 text-sm font-bold text-[#3B2608] bg-gradient-to-b from-[#F8CA5C] to-[#D99B26] hover:from-[#FAD373] hover:to-[#E2A531] border border-[#FDE68A]/60 rounded-full transition-all whitespace-nowrap shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.5),0_2px_6px_rgba(0,0,0,0.18)]"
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

          {/* Candy-Cane Framed Quick Room Join Box */}
          <div className="relative w-full lg:w-[340px] shrink-0">
            {/* Santa Hat on top-left corner */}
            <SantaHatAccent className="w-11 h-10 absolute -top-5 -left-4 z-20 -rotate-12 drop-shadow-sm" />

            <div
              className="rounded-2xl p-[5px] shadow-md"
              style={{
                background:
                  'repeating-linear-gradient(135deg, #B91C1C 0 8px, #FFFDF9 8px 16px, #2E6F40 16px 24px, #FFFDF9 24px 32px)',
              }}
            >
              <form
                onSubmit={handleQuickJoin}
                className="relative bg-[#FFFDF9] text-slate-900 rounded-xl p-4 space-y-2.5 overflow-visible"
              >
                <SnowCapOverlay variant="compact" />
                <p className="text-xs font-extrabold text-[#1F2937] pt-0.5">Join Live Room or Event</p>
                <input
                  type="text"
                  value={quickCode}
                  onChange={(e) => setQuickCode(e.target.value.toUpperCase())}
                  placeholder="ROOM CODE (E.G. LEX482)"
                  maxLength={8}
                  required
                  className="w-full px-3 py-2 text-sm font-mono-num uppercase bg-white border border-[#DFD5C5] rounded-xl focus:outline-none focus:border-[#2563EB]"
                />
                <div className="flex gap-2">
                  <input
                    ref={nicknameInputRef}
                    type="text"
                    value={quickName}
                    onChange={(e) => {
                      setQuickName(e.target.value);
                      if (joinError) setJoinError(null);
                    }}
                    placeholder="Your nickname *"
                    aria-label="Your nickname (required)"
                    maxLength={28}
                    required
                    className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-[#DFD5C5] rounded-xl focus:outline-none focus:border-[#2563EB]"
                  />
                  <button
                    type="submit"
                    disabled={joining}
                    className="px-4 py-2 text-xs font-bold text-white bg-gradient-to-b from-[#4F86F7] to-[#2563EB] hover:from-[#6094FA] hover:to-[#1D4ED8] rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0 shadow-xs"
                  >
                    {joining ? 'Joining…' : 'Join'}
                  </button>
                </div>
                {joinError && <p className="text-xs text-[#B91C1C] font-medium">{joinError}</p>}
              </form>
            </div>

            {/* Bottom-right Gift Box & Holly matching reference */}
            <HollySprig className="w-7 h-7 absolute -bottom-2 right-7 z-20" />
            <GiftBoxAccent className="w-11 h-11 absolute -bottom-4 -right-2 z-20 drop-shadow-sm" />
          </div>
        </div>
      </section>

      {/* Live Admin-Hosted Events (if any active) */}
      {events.length > 0 && (
        <section aria-labelledby="live-events-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="live-events-heading" className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
              <Radio className="w-5 h-5 text-[#B91C1C]" />
              <span>Live School &amp; Community Events</span>
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="relative bg-[#FFFDF9] border-2 border-[#B91C1C] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs"
              >
                <SnowCapOverlay variant="compact" />
                <div>
                  <p className="text-xs font-bold text-[#B91C1C] uppercase tracking-wide">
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
                  className="px-5 py-2.5 text-sm font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-full whitespace-nowrap shrink-0"
                >
                  Join Event
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Explore & Play — Snow-Capped Amber, Crimson & Evergreen Festive Cards */}
      <section aria-labelledby="explore-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="explore-heading" className="text-xl font-extrabold text-slate-900 flex items-center gap-1.5">
            <span>Explore &amp; Play</span>
            <HollySprig className="w-6 h-6" />
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('quizzes')}
            className="text-sm font-bold text-[#2563EB] hover:underline"
          >
            Browse all quizzes
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 pt-1">
          {/* Card 1: Amber Gold — Contexto */}
          <article className="relative rounded-2xl border-2 border-[#E2A83B] bg-[#FFFBEB] p-3 flex flex-col justify-between gap-3 shadow-xs">
            <SnowCapOverlay />
            <div className="relative overflow-hidden bg-gradient-to-r from-[#DF9A1E] to-[#F3BA4E] rounded-xl px-4 py-3.5 flex items-center gap-3 text-white shadow-2xs">
              <CardHeaderSnowOverlay />
              <div className="relative z-10 w-10 h-10 rounded-xl bg-[#FFFDF9] flex items-center justify-center text-[#D97706] shrink-0 shadow-xs">
                <Compass className="w-5 h-5" />
              </div>
              <span className="relative z-10 font-extrabold text-lg">Contexto</span>
              <HollySprig className="w-6 h-6 absolute -bottom-1 right-1.5" />
            </div>

            <div className="bg-[#FFFDF9] rounded-xl p-4 flex-1 flex flex-col justify-between gap-4 border border-[#F3E5C2]">
              <div>
                <p className="text-xs font-medium text-slate-500">Semantic Rank · Solo &amp; Multiplayer</p>
                <p className="text-base font-bold text-slate-900 mt-1">Guess by Meaning</p>
                <p className="text-sm text-slate-600 mt-1">
                  Find the secret English word using semantic proximity ranks and dictionary hints.
                </p>
              </div>
              <WinterPlayButton onClick={() => onNavigate('contexto')}>
                Play Now
              </WinterPlayButton>
            </div>
          </article>

          {/* Card 2: Cranberry Crimson — Scrabble (Normal & Team Match) */}
          <article className="relative rounded-2xl border-2 border-[#D0312D] bg-[#FFF5F5] p-3 flex flex-col justify-between gap-3 shadow-xs">
            <SnowCapOverlay />
            <CandyCaneAccent className="w-8 h-10 absolute -top-4 -right-2 z-20 rotate-[18deg] drop-shadow-xs" />
            <HollySprig className="w-7 h-7 absolute -bottom-2 -left-2 z-20" />
            <HollySprig className="w-7 h-7 absolute -bottom-2 -right-2 z-20 scale-x-[-1]" />

            <div className="relative overflow-hidden bg-gradient-to-r from-[#B91C1C] to-[#DC3B36] rounded-xl px-4 py-3.5 flex items-center gap-3 text-white shadow-2xs">
              <CardHeaderSnowOverlay />
              <div className="relative z-10 w-10 h-10 rounded-xl bg-[#FFFDF9] flex items-center justify-center text-[#B91C1C] shrink-0 shadow-xs">
                <Grid3X3 className="w-5 h-5" />
              </div>
              <span className="relative z-10 font-extrabold text-lg">Scrabble</span>
              <HollySprig className="w-6 h-6 absolute -bottom-1 right-1.5" />
            </div>

            <div className="bg-[#FFFDF9] rounded-xl p-4 flex-1 flex flex-col justify-between gap-4 border border-[#F3CECD]">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  15×15 Board · Normal &amp; Team Match
                </p>
                <p className="text-base font-bold text-slate-900 mt-1">Crossword Tile Match</p>
                <p className="text-sm text-slate-600 mt-1">
                  Play Normal Solo/Table matches or host a Team Match with live dual leaderboards.
                </p>
              </div>
              <WinterPlayButton onClick={() => onNavigate('scrabble')}>
                Play Now
              </WinterPlayButton>
            </div>
          </article>

          {/* Card 3: Winter Cobalt — Wordshake */}
          <article className="relative rounded-2xl border-2 border-[#3B77EE] bg-[#F4F8FF] p-3 flex flex-col justify-between gap-3 shadow-xs">
            <SnowCapOverlay />
            <HollySprig className="w-7 h-7 absolute -top-3 -right-2 z-20" />

            <div className="relative overflow-hidden bg-gradient-to-r from-[#2563EB] to-[#4F86F7] rounded-xl px-4 py-3.5 flex items-center gap-3 text-white shadow-2xs">
              <CardHeaderSnowOverlay />
              <div className="relative z-10 w-10 h-10 rounded-xl bg-[#FFFDF9] flex items-center justify-center text-[#2563EB] shrink-0 shadow-xs">
                <Sparkles className="w-5 h-5" />
              </div>
              <span className="relative z-10 font-extrabold text-lg">Wordshake</span>
              <HollySprig className="w-6 h-6 absolute -bottom-1 right-1.5" />
            </div>

            <div className="bg-[#FFFDF9] rounded-xl p-4 flex-1 flex flex-col justify-between gap-4 border border-[#D4E2F2]">
              <div>
                <p className="text-xs font-medium text-slate-500">4×4 Grid · Solo &amp; Live Race</p>
                <p className="text-base font-bold text-slate-900 mt-1">Timed Word Builder</p>
                <p className="text-sm text-slate-600 mt-1">
                  Spot English words from 16 letter tiles against the clock, solo or with friends.
                </p>
              </div>
              <WinterPlayButton onClick={() => onNavigate('wordshake')}>
                Play Now
              </WinterPlayButton>
            </div>
          </article>

          {/* Card 4: Evergreen Pine — English Quizzes */}
          <article className="relative rounded-2xl border-2 border-[#2E6F40] bg-[#F3FAF5] p-3 flex flex-col justify-between gap-3 shadow-xs">
            <SnowCapOverlay />
            <HollySprig className="w-8 h-8 absolute -top-3 -right-2 z-20" />

            <div className="relative overflow-hidden bg-gradient-to-r from-[#2E6F40] to-[#4A8B63] rounded-xl px-4 py-3.5 flex items-center gap-3 text-white shadow-2xs">
              <CardHeaderSnowOverlay />
              <div className="relative z-10 w-10 h-10 rounded-xl bg-[#FFFDF9] flex items-center justify-center text-[#2E6F40] shrink-0 shadow-xs">
                <BookOpen className="w-5 h-5" />
              </div>
              <span className="relative z-10 font-extrabold text-lg">English Quizzes</span>
              <HollySprig className="w-6 h-6 absolute -bottom-1 right-1.5" />
            </div>

            <div className="bg-[#FFFDF9] rounded-xl p-4 flex-1 flex flex-col justify-between gap-4 border border-[#C6E2CE]">
              <div>
                <p className="text-xs font-medium text-slate-500">Web Book Lookup · Solo &amp; Live Rooms</p>
                <p className="text-base font-bold text-slate-900 mt-1">Read, Write &amp; Compete</p>
                <p className="text-sm text-slate-600 mt-1">
                  Look up real books on the web to build reading quizzes, practice solo, or host live rooms.
                </p>
              </div>
              <WinterPlayButton onClick={() => onNavigate('quizzes')}>
                Play Now
              </WinterPlayButton>
            </div>
          </article>
        </div>
      </section>

      {/* Teachers & Classroom Quests */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-1.5">
            <span>Teachers &amp; Classroom Quests</span>
            <HollySprig className="w-6 h-6" />
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('classes')}
            className="text-sm font-bold text-[#2563EB] hover:underline"
          >
            View all teachers &amp; classes
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {classes.map((cls, idx) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => onNavigate('classes')}
              className="relative bg-[#FFFDF9] border border-[#D4E2F2] hover:border-[#B91C1C] rounded-2xl p-4 flex items-center justify-between gap-4 text-left transition-colors shadow-xs"
            >
              <SnowCapOverlay variant="compact" />
              {idx === classes.length - 1 && (
                <HollySprig className="w-6 h-6 absolute -top-2 -right-2 z-20" />
              )}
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
              <span className="text-xs font-bold text-[#2563EB] shrink-0">Open →</span>
            </button>
          ))}

          {classes.length < 3 && (
            <button
              type="button"
              onClick={() => onNavigate('quizzes')}
              className="relative bg-[#FFFDF9] border border-[#D4E2F2] hover:border-[#2E6F40] rounded-2xl p-4 flex items-center justify-between gap-4 text-left transition-colors shadow-xs"
            >
              <SnowCapOverlay variant="compact" />
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-[#EAF2FB] text-[#2563EB] flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 text-sm truncate">English Quizzes</p>
                  <p className="text-xs text-slate-500 truncate">Practice solo or host live quiz rooms</p>
                </div>
              </div>
              <span className="text-xs font-bold text-[#2563EB] shrink-0">Open →</span>
            </button>
          )}

          {classes.length < 2 && (
            <button
              type="button"
              onClick={() => onNavigate('teacher')}
              className="relative bg-[#FFFDF9] border border-[#D4E2F2] hover:border-[#E2A83B] rounded-2xl p-4 flex items-center justify-between gap-4 text-left transition-colors shadow-xs"
            >
              <SnowCapOverlay variant="compact" />
              <HollySprig className="w-6 h-6 absolute -top-2 -right-2 z-20" />
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-[#FFF3CC] text-[#D97706] flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 text-sm truncate">Teacher &amp; Admin Studio</p>
                  <p className="text-xs text-slate-500 truncate">Sign in with teacher code or admin panel</p>
                </div>
              </div>
              <span className="text-xs font-bold text-[#2563EB] shrink-0">Open →</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
