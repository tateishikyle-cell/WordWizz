import { Crown, Trophy, Users } from 'lucide-react';
import type { RoomParticipantView, RoomSnapshot } from '../types';

interface LeaderboardProps {
  roomState: RoomSnapshot;
  mode: 'contexto' | 'scrabble';
  connected?: boolean;
  onLeaveRoom?: () => void;
}

function sortParticipants(
  participants: RoomParticipantView[],
  mode: 'contexto' | 'scrabble'
): RoomParticipantView[] {
  return [...participants].sort((a, b) => {
    if (mode === 'contexto') {
      if (a.solved !== b.solved) return a.solved ? -1 : 1;
      if (a.solved && b.solved && a.score !== b.score) return b.score - a.score;
      if (a.bestRank === null && b.bestRank === null) return b.score - a.score;
      if (a.bestRank === null) return 1;
      if (b.bestRank === null) return -1;
      if (a.bestRank !== b.bestRank) return a.bestRank - b.bestRank;
      return a.guessCount - b.guessCount;
    }

    if (b.score !== a.score) return b.score - a.score;
    return b.rackCount - a.rackCount;
  });
}

function getRankBadgeClass(index: number) {
  if (index === 0) return 'bg-[#F4B942] text-[#3B2608] border-[#D98A1A]';
  if (index === 1) return 'bg-slate-200 text-slate-800 border-slate-300';
  if (index === 2) return 'bg-[#FCE8E6] text-[#991B1B] border-[#E8B4B0]';
  return 'bg-white text-slate-600 border-[#DFD5C5]';
}

export function Leaderboard({
  roomState,
  mode,
  connected = true,
  onLeaveRoom,
}: LeaderboardProps) {
  const ranked = sortParticipants(roomState.participants, mode);
  const currentTurnId = mode === 'scrabble' ? roomState.scrabble?.currentTurnPlayerId : null;

  return (
    <section
      aria-label={`${mode === 'contexto' ? 'Contexto' : 'Scrabble'} real-time leaderboard`}
      className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-5 space-y-4 shadow-2xs"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#D97706]" />
            <h2 className="font-display text-lg font-extrabold text-slate-900">Leaderboard</h2>
          </div>
          <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                connected ? 'bg-[#2E6F40]' : 'bg-[#D97706]'
              }`}
            />
            <span>{connected ? 'Live scores' : 'Reconnecting'}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 font-mono-num">
              <Users className="w-3 h-3" />
              {ranked.length}
            </span>
          </p>
        </div>

        {onLeaveRoom && (
          <button
            type="button"
            onClick={onLeaveRoom}
            className="text-xs font-bold text-slate-600 hover:text-[#B91C1C]"
          >
            Leave
          </button>
        )}
      </div>

      {ranked.length === 0 ? (
        <p className="text-xs text-slate-500 text-center py-4">
          Waiting for players to join the room…
        </p>
      ) : (
        <div className="space-y-2">
          {ranked.map((p, index) => {
            const isMe = p.id === roomState.myPlayerId;
            const isActiveTurn = Boolean(currentTurnId && currentTurnId === p.id);
            const isLeader = index === 0 && (mode === 'scrabble' ? p.score > 0 : p.bestRank !== null || p.solved);

            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                  isActiveTurn
                    ? 'bg-[#EAF2FB] border-[#2563EB]'
                    : isMe
                      ? 'bg-[#FFF9E6] border-[#E2A83B]'
                      : 'bg-[#FAF7F0] border-[#E5DFD3]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg border text-xs font-extrabold font-mono-num flex items-center justify-center shrink-0 ${getRankBadgeClass(
                      index
                    )}`}
                  >
                    {isLeader ? <Crown className="w-3.5 h-3.5" /> : `#${index + 1}`}
                  </span>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {p.name}
                        {isMe ? ' (You)' : ''}
                      </p>
                      {!p.connected && (
                        <span className="text-[10px] font-semibold text-slate-400">· Offline</span>
                      )}
                    </div>

                    {mode === 'contexto' ? (
                      <p className="text-xs text-slate-500 truncate">
                        {p.guessCount} {p.guessCount === 1 ? 'guess' : 'guesses'} ·{' '}
                        {p.solved ? 'Solved' : p.lastTier || 'In progress'}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500 truncate">
                        {isActiveTurn ? 'Active Turn' : `${p.rackCount} tiles left`}
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  {mode === 'contexto' ? (
                    <>
                      <p className="font-mono-num text-sm font-extrabold text-slate-900">
                        {p.bestRank ? `#${p.bestRank}` : '—'}
                      </p>
                      <p className="font-mono-num text-[11px] font-semibold text-slate-500">
                        {p.score} pts
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-mono-num text-lg font-extrabold text-slate-900">{p.score}</p>
                      <p className="text-[10px] font-semibold text-slate-500 uppercase">pts</p>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
