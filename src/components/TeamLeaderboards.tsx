import { Bot, Crown, Shield, Trophy, Users } from 'lucide-react';
import type { ScrabbleTeamDefinition, ScrabbleTeamView } from '../types';

interface TeamLeaderboardsProps {
  scrabbleTeam: ScrabbleTeamView;
  myPlayerId: string;
  connected?: boolean;
  compact?: boolean;
}

const TEAM_COLOR_STYLES: Record<
  ScrabbleTeamDefinition['color'],
  { dot: string; bar: string; card: string; text: string }
> = {
  crimson: {
    dot: 'bg-[#B91C1C]',
    bar: 'border-l-4 border-l-[#B91C1C]',
    card: 'bg-[#FFF5F5] border-[#F3C5C5]',
    text: 'text-[#991B1B]',
  },
  evergreen: {
    dot: 'bg-[#2E6F40]',
    bar: 'border-l-4 border-l-[#2E6F40]',
    card: 'bg-[#F3FAF5] border-[#BBE0C7]',
    text: 'text-[#1F512D]',
  },
  gold: {
    dot: 'bg-[#D97706]',
    bar: 'border-l-4 border-l-[#D97706]',
    card: 'bg-[#FFFBEB] border-[#F6D788]',
    text: 'text-[#92400E]',
  },
  ice: {
    dot: 'bg-[#3B7EA1]',
    bar: 'border-l-4 border-l-[#3B7EA1]',
    card: 'bg-[#F2F8FC] border-[#BBD8EA]',
    text: 'text-[#235673]',
  },
};

export function getTeamColorStyle(color: ScrabbleTeamDefinition['color']) {
  return TEAM_COLOR_STYLES[color] || TEAM_COLOR_STYLES.crimson;
}

export function TeamLeaderboards({
  scrabbleTeam,
  myPlayerId,
  connected = true,
  compact = false,
}: TeamLeaderboardsProps) {
  const { playerLeaderboard, teamLeaderboard } = scrabbleTeam;

  return (
    <div className={compact ? 'space-y-4' : 'grid grid-cols-1 lg:grid-cols-2 gap-5'}>
      {/* Leaderboard 1: Top Players */}
      <section
        aria-label="Top Players Leaderboard"
        className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-5 space-y-4 shadow-2xs"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#EFE8DC] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#D97706]" />
              <h2 className="font-display text-lg font-bold text-[#1F2937]">Top Players</h2>
            </div>
            <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5">
              <span
                className={`inline-block w-2 h-2 rounded-full ${
                  connected ? 'bg-[#2E6F40]' : 'bg-[#D97706]'
                }`}
              />
              <span>{connected ? 'Live individual scores' : 'Reconnecting'}</span>
              <span>·</span>
              <span className="font-mono-num">{playerLeaderboard.length} joined</span>
            </p>
          </div>
          <span className="text-[11px] font-semibold text-slate-500 font-mono-num">
            Round {scrabbleTeam.roundNumber || 1}
          </span>
        </div>

        {playerLeaderboard.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-600 bg-[#FAF7F0] border border-dashed border-[#DFD5C5] rounded-xl px-4">
            Waiting for players to join with the room code. Scores will rank here in real time.
          </div>
        ) : (
          <div className={`space-y-2 ${compact ? 'max-h-72 overflow-y-auto pr-0.5' : ''}`}>
            {playerLeaderboard.map((row, idx) => {
              const style = getTeamColorStyle(row.teamColor);
              const isMe = row.playerId === myPlayerId;
              const isLeader = idx === 0 && row.score > 0;
              return (
                <div
                  key={row.playerId}
                  className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                    isMe
                      ? 'bg-[#FFF9E6] border-[#E2A83B]'
                      : 'bg-[#FAF7F0] border-[#E8E0D2]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg border text-xs font-extrabold font-mono-num flex items-center justify-center shrink-0 ${
                        idx === 0
                          ? 'bg-[#F4B942] text-[#3B2608] border-[#D98A1A]'
                          : idx === 1
                            ? 'bg-slate-200 text-slate-800 border-slate-300'
                            : idx === 2
                              ? 'bg-[#FCE8E6] text-[#991B1B] border-[#E8B4B0]'
                              : 'bg-white text-slate-600 border-[#E5DFD3]'
                      }`}
                    >
                      {isLeader ? <Crown className="w-3.5 h-3.5" /> : `#${idx + 1}`}
                    </span>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {row.name}
                          {isMe ? ' (You)' : ''}
                        </p>
                        {row.isBotOpponent && (
                          <span
                            title="Paired against Holly Bot"
                            className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#235673]"
                          >
                            <Bot className="w-3 h-3" />
                            <span>vs Bot</span>
                          </span>
                        )}
                        {!row.connected && (
                          <span className="text-[10px] font-medium text-slate-400">· Offline</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-slate-600 truncate">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
                        <span className="truncate">{row.teamName}</span>
                        <span>·</span>
                        <span className="truncate">{row.matchLabel}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-mono-num text-lg font-extrabold text-slate-900 leading-none">
                      {row.score}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500 mt-0.5 font-mono-num">
                      {row.wins} {row.wins === 1 ? 'win' : 'wins'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Leaderboard 2: Top Teams */}
      <section
        aria-label="Top Teams Leaderboard"
        className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-5 space-y-4 shadow-2xs"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#EFE8DC] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#B91C1C]" />
              <h2 className="font-display text-lg font-bold text-[#1F2937]">Top Teams</h2>
            </div>
            <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-slate-500" />
              <span>Combined team points across all tables</span>
            </p>
          </div>
          <span className="text-[11px] font-semibold text-slate-500 font-mono-num">
            {teamLeaderboard.length} teams
          </span>
        </div>

        <div className="space-y-2.5">
          {teamLeaderboard.map((team, idx) => {
            const style = getTeamColorStyle(team.color);
            const isTopTeam = idx === 0 && team.totalScore > 0;
            return (
              <div
                key={team.teamId}
                className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border ${style.card} ${style.bar}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg border text-xs font-extrabold font-mono-num flex items-center justify-center shrink-0 ${
                      idx === 0
                        ? 'bg-[#F4B942] text-[#3B2608] border-[#D98A1A]'
                        : 'bg-white text-slate-700 border-[#DFD5C5]'
                    }`}
                  >
                    {isTopTeam ? <Crown className="w-3.5 h-3.5" /> : `#${idx + 1}`}
                  </span>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${style.dot}`} />
                      <p className={`text-sm font-extrabold truncate ${style.text}`}>{team.name}</p>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      <span className="font-mono-num font-semibold">{team.memberCount}</span>{' '}
                      {team.memberCount === 1 ? 'player' : 'players'} ·{' '}
                      <span className="font-mono-num font-semibold">{team.activeMatches}</span> active{' '}
                      {team.activeMatches === 1 ? 'match' : 'matches'}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="font-mono-num text-xl font-extrabold text-slate-900 leading-none">
                    {team.totalScore}
                  </p>
                  <p className="text-[10px] font-semibold text-slate-500 mt-0.5 font-mono-num">
                    {team.wins} {team.wins === 1 ? 'win' : 'wins'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
