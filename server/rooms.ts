import crypto from 'crypto';
import type { WebSocket } from 'ws';
import { db, rowToQuiz } from './db.ts';
import { isValidEnglishWord, pickRandomContextoWord } from './dictionary.ts';
import { pickContextoHintWord, scoreContextoGuess } from './contextoEngine.ts';
import { verifyAuthToken } from './auth.ts';
import {
  applyPlacementsToBoard,
  createCustomTile,
  createEmptyBoard,
  createTileBag,
  drawTiles,
  drawUnlimitedTiles,
  findBestBotMove,
  validateAndScoreMove,
} from './scrabbleEngine.ts';
import {
  canBuildWordFromGrid,
  generateWordshakeGrid,
  scoreWordshakeWord,
} from './wordshakeEngine.ts';
import type { BoardCell, QuizRecord, ScrabbleTile, TilePlacement } from './types.ts';

export type RoomMode = 'contexto' | 'scrabble' | 'quiz' | 'wordshake';

export interface RoomParticipant {
  id: string;
  token: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  isAdmin?: boolean;
  score: number;
  wins: number;
  teamId: string | null;
  matchId: string | null;
  bestRank: number | null;
  guessCount: number;
  solved: boolean;
  lastTier: string | null;
  rack: ScrabbleTile[];
  answeredCurrent: boolean;
  lastAnswerCorrect: boolean | null;
  lastPointsEarned: number;
}

export interface ContextoGuessEntry {
  word: string;
  rank: number;
  tier: 'Exact' | 'Very Close' | 'Warm' | 'Distant';
  isHint?: boolean;
}

export interface ScrabbleMoveLog {
  playerId: string;
  playerName: string;
  type: 'play' | 'swap' | 'pass' | 'leave';
  words: string[];
  score: number;
  turnNumber: number;
}

export interface TeamDefinition {
  id: string;
  name: string;
  color: 'crimson' | 'evergreen' | 'gold' | 'ice';
}

export interface TeamSubMatch {
  id: string;
  label: string;
  status: 'PLAYING' | 'FINISHED';
  isBotMatch: boolean;
  botDifficulty: 'Casual' | 'Scholar';
  botPlayerId: string | null;
  botName: string | null;
  botScore: number;
  botRack: ScrabbleTile[];
  board: BoardCell[][];
  bag: ScrabbleTile[];
  turnOrder: string[];
  currentTurnIndex: number;
  turnNumber: number;
  consecutivePasses: number;
  moveLog: ScrabbleMoveLog[];
  playerIds: string[];
  playerMatchScores: Map<string, number>;
  winnerName: string | null;
  botTimer?: NodeJS.Timeout;
}

export interface GameRoom {
  code: string;
  mode: RoomMode;
  scrabbleVariant?: 'normal' | 'team';
  title: string;
  hostId: string;
  createdAt: number;
  participants: Map<string, RoomParticipant>;
  sockets: Map<string, WebSocket>;
  contexto?: {
    tier: 'Everyday' | 'Academic' | 'Literary';
    targetWord: string;
    roundNumber: number;
    playerGuesses: Map<string, ContextoGuessEntry[]>;
  };
  scrabble?: {
    status: 'LOBBY' | 'PLAYING' | 'FINISHED';
    board: BoardCell[][];
    bag: ScrabbleTile[];
    turnOrder: string[];
    currentTurnIndex: number;
    turnNumber: number;
    consecutivePasses: number;
    moveLog: ScrabbleMoveLog[];
    winnerName: string | null;
    resetVotes: Set<string>;
  };
  scrabbleTeam?: {
    status: 'LOBBY' | 'PLAYING' | 'FINISHED';
    roundNumber: number;
    teams: TeamDefinition[];
    matches: Map<string, TeamSubMatch>;
    resetVotes: Set<string>;
  };
  quiz?: {
    quizData: QuizRecord;
    phase: 'LOBBY' | 'QUESTION' | 'REVEAL' | 'FINISHED';
    questionIndex: number;
    questionEndsAt: number | null;
    answersThisQuestion: Map<string, { optionIndex: number; answeredAt: number }>;
    timerHandle?: NodeJS.Timeout;
  };
  wordshake?: {
    status: 'LOBBY' | 'PLAYING' | 'FINISHED';
    grid: string[];
    roundNumber: number;
    durationSec: number;
    endsAt: number | null;
    playerWords: Map<string, Array<{ word: string; points: number }>>;
    timerHandle?: NodeJS.Timeout;
  };
}

const rooms = new Map<string, GameRoom>();
const pendingDisconnectTimers = new Map<string, NodeJS.Timeout>();
const DISCONNECT_LEAVE_GRACE_MS = 4500;

function disconnectTimerKey(roomCode: string, playerId: string): string {
  return `${roomCode}:${playerId}`;
}

function clearPendingDisconnect(roomCode: string, playerId: string) {
  const key = disconnectTimerKey(roomCode, playerId);
  const timer = pendingDisconnectTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    pendingDisconnectTimers.delete(key);
  }
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

const DEFAULT_TEAMS: Array<{ name: string; color: TeamDefinition['color'] }> = [
  { name: 'Team Holly', color: 'crimson' },
  { name: 'Team Pine', color: 'evergreen' },
  { name: 'Team Gold', color: 'gold' },
  { name: 'Team Frost', color: 'ice' },
];

export function createRoom(params: {
  mode: RoomMode;
  hostName: string;
  title?: string;
  contextoTier?: 'Everyday' | 'Academic' | 'Literary';
  customTargetWord?: string;
  quizId?: string;
  scrabbleVariant?: 'normal' | 'team';
  teamCount?: number;
  teamNames?: string[];
  wordshakeDurationSec?: number;
}): { room: GameRoom; playerId: string; playerToken: string } {
  const code = generateRoomCode();
  const hostId = `p-${crypto.randomBytes(6).toString('hex')}`;
  const hostToken = crypto.randomBytes(16).toString('hex');
  const scrabbleVariant = params.mode === 'scrabble' && params.scrabbleVariant === 'team' ? 'team' : 'normal';

  const host: RoomParticipant = {
    id: hostId,
    token: hostToken,
    name: params.hostName.trim().slice(0, 28) || 'Host',
    connected: false,
    isHost: true,
    score: 0,
    wins: 0,
    teamId: null,
    matchId: null,
    bestRank: null,
    guessCount: 0,
    solved: false,
    lastTier: null,
    rack: [],
    answeredCurrent: false,
    lastAnswerCorrect: null,
    lastPointsEarned: 0,
  };

  const defaultTitle =
    params.mode === 'contexto'
      ? 'Contexto Classroom Race'
      : params.mode === 'scrabble'
        ? scrabbleVariant === 'team'
          ? 'Scrabble Team Tournament'
          : 'Scrabble Table Match'
        : params.mode === 'wordshake'
          ? 'Wordshake 4×4 Sprint'
          : 'Live English Quiz';

  const room: GameRoom = {
    code,
    mode: params.mode,
    scrabbleVariant: params.mode === 'scrabble' ? scrabbleVariant : undefined,
    title: params.title?.trim().slice(0, 60) || defaultTitle,
    hostId,
    createdAt: Date.now(),
    participants: new Map([[hostId, host]]),
    sockets: new Map(),
  };

  if (params.mode === 'contexto') {
    const tier = params.contextoTier || 'Everyday';
    const custom = params.customTargetWord?.trim().toLowerCase().replace(/[^a-z]/g, '');
    const targetWord =
      custom && custom.length >= 3 && isValidEnglishWord(custom) ? custom : pickRandomContextoWord(tier);
    room.contexto = {
      tier,
      targetWord,
      roundNumber: 1,
      playerGuesses: new Map([[hostId, []]]),
    };
  } else if (params.mode === 'scrabble' && scrabbleVariant === 'team') {
    const count = Math.max(2, Math.min(4, Number(params.teamCount) || 2));
    const customNames = Array.isArray(params.teamNames) ? params.teamNames : [];
    const teams: TeamDefinition[] = [];
    for (let i = 0; i < count; i++) {
      const def = DEFAULT_TEAMS[i];
      const customName = String(customNames[i] ?? '').trim().slice(0, 28);
      teams.push({
        id: `team-${i + 1}`,
        name: customName || def.name,
        color: def.color,
      });
    }
    room.scrabbleTeam = {
      status: 'LOBBY',
      roundNumber: 0,
      teams,
      matches: new Map(),
      resetVotes: new Set(),
    };
  } else if (params.mode === 'scrabble') {
    room.scrabble = {
      status: 'LOBBY',
      board: createEmptyBoard(),
      bag: createTileBag(),
      turnOrder: [hostId],
      currentTurnIndex: 0,
      turnNumber: 1,
      consecutivePasses: 0,
      moveLog: [],
      winnerName: null,
      resetVotes: new Set(),
    };
  } else if (params.mode === 'quiz') {
    const quizRow = params.quizId
      ? (db.prepare('SELECT * FROM quizzes WHERE id = ?').get(params.quizId) as Record<string, unknown> | undefined)
      : (db.prepare('SELECT * FROM quizzes ORDER BY created_at DESC LIMIT 1').get() as
          | Record<string, unknown>
          | undefined);
    if (!quizRow) {
      throw new Error('Selected quiz could not be found.');
    }
    const quizData = rowToQuiz(quizRow);
    room.title = params.title?.trim() || quizData.title;
    room.quiz = {
      quizData,
      phase: 'LOBBY',
      questionIndex: 0,
      questionEndsAt: null,
      answersThisQuestion: new Map(),
    };
  } else if (params.mode === 'wordshake') {
    const rawDuration = Number(params.wordshakeDurationSec);
    const durationSec = Number.isFinite(rawDuration)
      ? Math.max(60, Math.min(600, Math.round(rawDuration)))
      : 180;
    room.wordshake = {
      status: 'LOBBY',
      grid: generateWordshakeGrid(),
      roundNumber: 0,
      durationSec,
      endsAt: null,
      playerWords: new Map([[hostId, []]]),
    };
  }

  rooms.set(code, room);
  return { room, playerId: hostId, playerToken: hostToken };
}

function pickBalancedTeamId(room: GameRoom): string | null {
  if (!room.scrabbleTeam || room.scrabbleTeam.teams.length === 0) return null;
  const counts = new Map<string, number>();
  for (const t of room.scrabbleTeam.teams) counts.set(t.id, 0);
  for (const p of room.participants.values()) {
    if (p.id === room.hostId) continue;
    if (p.teamId && counts.has(p.teamId)) {
      counts.set(p.teamId, (counts.get(p.teamId) ?? 0) + 1);
    }
  }
  let bestTeam = room.scrabbleTeam.teams[0].id;
  let minCount = Infinity;
  for (const t of room.scrabbleTeam.teams) {
    const c = counts.get(t.id) ?? 0;
    if (c < minCount) {
      minCount = c;
      bestTeam = t.id;
    }
  }
  return bestTeam;
}

export function joinRoom(
  codeInput: string,
  playerName: string,
  preferredTeamId?: string
): { room: GameRoom; playerId: string; playerToken: string } {
  const code = codeInput.trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    throw new Error(`Room "${code}" not found. Check the 6-character code and try again.`);
  }

  if (room.mode === 'scrabble' && room.scrabbleVariant !== 'team' && room.scrabble) {
    if (room.scrabble.status !== 'LOBBY') {
      throw new Error('This Scrabble match has already started.');
    }
    if (room.participants.size >= 4) {
      throw new Error('This Scrabble room is full (4 players maximum).');
    }
  }

  if (room.mode === 'scrabble' && room.scrabbleVariant === 'team' && room.participants.size >= 65) {
    throw new Error('This team tournament room is at full capacity.');
  }

  const playerId = `p-${crypto.randomBytes(6).toString('hex')}`;
  const playerToken = crypto.randomBytes(16).toString('hex');
  const cleanName = playerName.trim().slice(0, 28) || `Player ${room.participants.size + 1}`;

  let assignedTeamId: string | null = null;
  if (room.mode === 'scrabble' && room.scrabbleTeam) {
    const validPreferred =
      preferredTeamId && room.scrabbleTeam.teams.some((t) => t.id === preferredTeamId);
    assignedTeamId = validPreferred ? preferredTeamId! : pickBalancedTeamId(room);
  }

  const participant: RoomParticipant = {
    id: playerId,
    token: playerToken,
    name: cleanName,
    connected: false,
    isHost: false,
    score: 0,
    wins: 0,
    teamId: assignedTeamId,
    matchId: null,
    bestRank: null,
    guessCount: 0,
    solved: false,
    lastTier: null,
    rack: [],
    answeredCurrent: false,
    lastAnswerCorrect: null,
    lastPointsEarned: 0,
  };

  room.participants.set(playerId, participant);
  if (room.mode === 'contexto' && room.contexto) {
    room.contexto.playerGuesses.set(playerId, []);
  }
  if (room.mode === 'scrabble' && room.scrabbleVariant !== 'team' && room.scrabble) {
    room.scrabble.turnOrder.push(playerId);
  }
  if (room.mode === 'wordshake' && room.wordshake) {
    room.wordshake.playerWords.set(playerId, []);
  }

  return { room, playerId, playerToken };
}

export function getRoom(code: string): GameRoom | undefined {
  return rooms.get(code.trim().toUpperCase());
}

function getEligibleResetVoterIds(room: GameRoom, excludeHost: boolean): string[] {
  const all = Array.from(room.participants.values()).filter((p) => !excludeHost || p.id !== room.hostId);
  const connected = all.filter((p) => p.connected);
  const pool = connected.length > 0 ? connected : all;
  return pool.map((p) => p.id);
}

function buildResetVoteSummary(
  room: GameRoom,
  eligibleIds: string[],
  votes: Set<string>,
  forPlayerId: string
) {
  const eligibleSet = new Set(eligibleIds);
  for (const existing of Array.from(votes)) {
    if (!eligibleSet.has(existing)) {
      votes.delete(existing);
    }
  }
  const totalVoters = Math.max(1, eligibleIds.length);
  const requiredVotes = Math.max(1, Math.ceil(totalVoters * 0.75));
  const activeVoters = eligibleIds.filter((id) => votes.has(id));
  const voteCount = activeVoters.length;
  const percent = eligibleIds.length > 0 ? Math.round((voteCount / totalVoters) * 100) : 0;
  return {
    voteCount,
    totalVoters,
    requiredVotes,
    percent,
    myVote: votes.has(forPlayerId),
    voterNames: activeVoters.map((id) => room.participants.get(id)?.name || 'Player'),
  };
}

function resetTeamBoardsAndLetters(room: GameRoom) {
  const tm = room.scrabbleTeam;
  if (!tm) return;
  for (const m of tm.matches.values()) {
    if (m.botTimer) {
      clearTimeout(m.botTimer);
      m.botTimer = undefined;
    }
    m.board = createEmptyBoard();
    m.status = 'PLAYING';
    m.turnNumber = 1;
    m.currentTurnIndex = 0;
    m.consecutivePasses = 0;
    m.moveLog = [];
    m.winnerName = null;
    for (const pid of m.playerIds) {
      m.playerMatchScores.set(pid, 0);
      const participant = room.participants.get(pid);
      if (participant) {
        participant.rack = drawUnlimitedTiles(7);
      }
    }
    if (m.isBotMatch) {
      m.botScore = 0;
      m.botRack = drawUnlimitedTiles(7);
    }
  }
  tm.status = 'PLAYING';
  tm.roundNumber += 1;
  tm.resetVotes.clear();
}

function resetNormalBoardAndLetters(room: GameRoom) {
  const sc = room.scrabble;
  if (!sc) return;
  sc.status = 'PLAYING';
  sc.board = createEmptyBoard();
  sc.bag = createTileBag();
  sc.turnOrder = Array.from(room.participants.keys());
  sc.currentTurnIndex = 0;
  sc.turnNumber = 1;
  sc.consecutivePasses = 0;
  sc.moveLog = [];
  sc.winnerName = null;
  sc.resetVotes.clear();
  for (const p of room.participants.values()) {
    p.score = 0;
    p.rack = drawTiles(sc.bag, 7);
  }
}

function finalizeTeamSubMatchIfDone(
  room: GameRoom,
  tm: NonNullable<GameRoom['scrabbleTeam']>,
  subMatch: TeamSubMatch
) {
  if (subMatch.botTimer) {
    clearTimeout(subMatch.botTimer);
    subMatch.botTimer = undefined;
  }
  const scores: Array<{ id: string | null; name: string; score: number }> = subMatch.playerIds.map((pid) => ({
    id: pid,
    name: room.participants.get(pid)?.name || 'Player',
    score: subMatch.playerMatchScores.get(pid) ?? 0,
  }));
  if (subMatch.isBotMatch) {
    scores.push({ id: null, name: subMatch.botName || 'Holly Bot', score: subMatch.botScore });
  }
  scores.sort((a, b) => b.score - a.score);
  subMatch.status = 'FINISHED';
  subMatch.winnerName = scores[0]?.name || 'Tie';
  if (scores[0]?.id) {
    const w = room.participants.get(scores[0].id);
    if (w) w.wins += 1;
  }
  const allFinished = Array.from(tm.matches.values()).every((m) => m.status === 'FINISHED');
  if (allFinished) {
    tm.status = 'FINISHED';
  }
}

function scheduleTeamBotTurn(room: GameRoom, subMatch: TeamSubMatch) {
  const tm = room.scrabbleTeam;
  if (!tm) return;
  if (
    subMatch.status === 'PLAYING' &&
    subMatch.isBotMatch &&
    subMatch.botPlayerId &&
    subMatch.turnOrder[subMatch.currentTurnIndex] === subMatch.botPlayerId
  ) {
    if (subMatch.botTimer) {
      clearTimeout(subMatch.botTimer);
    }
    subMatch.botTimer = setTimeout(() => {
      if (subMatch.status !== 'PLAYING' || !subMatch.botPlayerId) return;
      const botMove = findBestBotMove(subMatch.board, subMatch.botRack, subMatch.botDifficulty);
      if (botMove) {
        applyPlacementsToBoard(subMatch.board, botMove.placements, subMatch.botPlayerId, subMatch.turnNumber);
        const used = new Set(botMove.placements.map((p) => p.tile.id));
        subMatch.botRack = subMatch.botRack.filter((t) => !used.has(t.id));
        subMatch.botRack.push(...drawUnlimitedTiles(botMove.placements.length));
        subMatch.botScore += botMove.score;
        subMatch.consecutivePasses = 0;
        subMatch.moveLog.push({
          playerId: subMatch.botPlayerId,
          playerName: subMatch.botName || 'Holly Bot',
          type: 'play',
          words: botMove.wordsFormed.map((w) => w.word),
          score: botMove.score,
          turnNumber: subMatch.turnNumber,
        });
      } else if (subMatch.botRack.length > 0) {
        const swapCount = Math.min(3, subMatch.botRack.length);
        subMatch.botRack.splice(0, swapCount);
        subMatch.botRack.push(...drawUnlimitedTiles(swapCount));
        subMatch.consecutivePasses += 1;
        subMatch.moveLog.push({
          playerId: subMatch.botPlayerId,
          playerName: subMatch.botName || 'Holly Bot',
          type: 'swap',
          words: [],
          score: 0,
          turnNumber: subMatch.turnNumber,
        });
      } else {
        subMatch.consecutivePasses += 1;
        subMatch.moveLog.push({
          playerId: subMatch.botPlayerId,
          playerName: subMatch.botName || 'Holly Bot',
          type: 'pass',
          words: [],
          score: 0,
          turnNumber: subMatch.turnNumber,
        });
      }
      subMatch.turnNumber += 1;
      if (subMatch.consecutivePasses >= 4) {
        finalizeTeamSubMatchIfDone(room, tm, subMatch);
      } else {
        subMatch.currentTurnIndex = (subMatch.currentTurnIndex + 1) % subMatch.turnOrder.length;
      }
      broadcastRoom(room);
    }, 650);
  }
}

export function buildRoomSnapshot(room: GameRoom, forPlayerId: string) {
  const me = room.participants.get(forPlayerId);
  const participants = Array.from(room.participants.values()).map((p) => ({
    id: p.id,
    name: p.name,
    isHost: p.isHost,
    connected: p.connected,
    score: p.score,
    wins: p.wins,
    teamId: p.teamId,
    matchId: p.matchId,
    bestRank: p.bestRank,
    guessCount: p.guessCount,
    solved: p.solved,
    lastTier: p.lastTier,
    rackCount: p.rack.length,
    answeredCurrent: p.answeredCurrent,
    lastAnswerCorrect: p.lastAnswerCorrect,
    lastPointsEarned: p.lastPointsEarned,
  }));

  if (room.mode === 'contexto' && room.contexto) {
    const myGuesses = room.contexto.playerGuesses.get(forPlayerId) ?? [];
    return {
      code: room.code,
      mode: room.mode,
      title: room.title,
      hostId: room.hostId,
      myPlayerId: forPlayerId,
      participants,
      contexto: {
        tier: room.contexto.tier,
        roundNumber: room.contexto.roundNumber,
        myGuesses,
        revealedWord: me?.solved ? room.contexto.targetWord : null,
      },
    };
  }

  if (room.mode === 'scrabble' && room.scrabbleVariant === 'team' && room.scrabbleTeam) {
    const tm = room.scrabbleTeam;
    const teamMap = new Map(tm.teams.map((t) => [t.id, t]));
    const isHostViewer = forPlayerId === room.hostId;
    const nonHostPlayers = Array.from(room.participants.values()).filter((p) => p.id !== room.hostId);

    const playerLeaderboard = [...nonHostPlayers]
      .map((p) => {
        const team = p.teamId ? teamMap.get(p.teamId) : undefined;
        const match = p.matchId ? tm.matches.get(p.matchId) : undefined;
        return {
          playerId: p.id,
          name: p.name,
          teamId: p.teamId,
          teamName: team?.name || 'Unassigned',
          teamColor: team?.color || ('crimson' as const),
          score: p.score,
          wins: p.wins,
          matchLabel: match ? match.label : tm.status === 'LOBBY' ? 'In Lobby' : 'Waiting',
          matchStatus: match ? match.status : tm.status === 'LOBBY' ? ('LOBBY' as const) : ('WAITING' as const),
          isBotOpponent: Boolean(match?.isBotMatch),
          connected: p.connected,
        };
      })
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return a.name.localeCompare(b.name);
      });

    const teamLeaderboard = tm.teams
      .map((team) => {
        const members = nonHostPlayers.filter((p) => p.teamId === team.id);
        const totalScore = members.reduce((sum, m) => sum + m.score, 0);
        const wins = members.reduce((sum, m) => sum + m.wins, 0);
        const activeMatchIds = new Set(
          members
            .map((m) => m.matchId)
            .filter((mid): mid is string => Boolean(mid && tm.matches.get(mid)?.status === 'PLAYING'))
        );
        return {
          teamId: team.id,
          name: team.name,
          color: team.color,
          totalScore,
          wins,
          memberCount: members.length,
          activeMatches: activeMatchIds.size,
        };
      })
      .sort((a, b) => {
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return b.memberCount - a.memberCount;
      });

    const matches = Array.from(tm.matches.values()).map((m) => {
      const turnPid = m.turnOrder[m.currentTurnIndex] || null;
      const currentTurnName =
        turnPid === m.botPlayerId
          ? m.botName || 'Bot'
          : room.participants.get(turnPid || '')?.name || '—';

      const players = m.playerIds.map((pid) => {
        const p = room.participants.get(pid);
        const team = p?.teamId ? teamMap.get(p.teamId) : undefined;
        return {
          id: pid,
          name: p?.name || 'Player',
          teamId: p?.teamId || null,
          teamName: team?.name || 'Team',
          matchScore: m.playerMatchScores.get(pid) ?? 0,
          isBot: false,
        };
      });
      if (m.isBotMatch && m.botPlayerId) {
        players.push({
          id: m.botPlayerId,
          name: m.botName || 'Holly Bot',
          teamId: null,
          teamName: 'Bot Opponent',
          matchScore: m.botScore,
          isBot: true,
        });
      }

      return {
        id: m.id,
        label: m.label,
        status: m.status,
        isBotMatch: m.isBotMatch,
        currentTurnName,
        turnNumber: m.turnNumber,
        bagCount: m.bag.length,
        unlimitedBag: true,
        winnerName: m.winnerName,
        players,
        board: isHostViewer ? m.board : undefined,
        moveLog: isHostViewer ? m.moveLog.slice(-15) : undefined,
      };
    });

    const mySubMatch = !isHostViewer && me?.matchId ? tm.matches.get(me.matchId) : undefined;
    const myMatch = mySubMatch
      ? {
          id: mySubMatch.id,
          label: mySubMatch.label,
          status: mySubMatch.status,
          isBotMatch: mySubMatch.isBotMatch,
          board: mySubMatch.board,
          bagCount: mySubMatch.bag.length,
          unlimitedBag: true,
          turnOrder: mySubMatch.turnOrder,
          currentTurnPlayerId: mySubMatch.turnOrder[mySubMatch.currentTurnIndex] || null,
          turnNumber: mySubMatch.turnNumber,
          myRack: me?.rack ?? [],
          players: [
            ...mySubMatch.playerIds.map((pid) => {
              const p = room.participants.get(pid);
              const team = p?.teamId ? teamMap.get(p.teamId) : undefined;
              return {
                id: pid,
                name: p?.name || 'Player',
                teamName: team?.name || 'Team',
                teamColor: team?.color || ('crimson' as const),
                matchScore: mySubMatch.playerMatchScores.get(pid) ?? 0,
                rackCount: p?.rack.length ?? 0,
                isBot: false,
              };
            }),
            ...(mySubMatch.isBotMatch && mySubMatch.botPlayerId
              ? [
                  {
                    id: mySubMatch.botPlayerId,
                    name: mySubMatch.botName || 'Holly Bot',
                    teamName: 'Bot Opponent',
                    teamColor: 'ice' as const,
                    matchScore: mySubMatch.botScore,
                    rackCount: mySubMatch.botRack.length,
                    isBot: true,
                  },
                ]
              : []),
          ],
          moveLog: mySubMatch.moveLog.slice(-20),
          winnerName: mySubMatch.winnerName,
        }
      : null;

    const teamVoteEligible = getEligibleResetVoterIds(room, true);
    const teamResetVote = buildResetVoteSummary(room, teamVoteEligible, tm.resetVotes, forPlayerId);

    return {
      code: room.code,
      mode: room.mode,
      scrabbleVariant: 'team' as const,
      title: room.title,
      hostId: room.hostId,
      myPlayerId: forPlayerId,
      participants,
      scrabbleTeam: {
        status: tm.status,
        roundNumber: tm.roundNumber,
        resetVote: teamResetVote,
        teams: tm.teams,
        playerLeaderboard,
        teamLeaderboard,
        matches,
        myMatch,
      },
    };
  }

  if (room.mode === 'scrabble' && room.scrabble) {
    const currentPlayerId = room.scrabble.turnOrder[room.scrabble.currentTurnIndex] || null;
    const normalVoteEligible = getEligibleResetVoterIds(room, false);
    const normalResetVote = buildResetVoteSummary(
      room,
      normalVoteEligible,
      room.scrabble.resetVotes,
      forPlayerId
    );
    return {
      code: room.code,
      mode: room.mode,
      scrabbleVariant: 'normal' as const,
      title: room.title,
      hostId: room.hostId,
      myPlayerId: forPlayerId,
      participants,
      scrabble: {
        status: room.scrabble.status,
        board: room.scrabble.board,
        bagCount: room.scrabble.bag.length,
        turnOrder: room.scrabble.turnOrder,
        currentTurnPlayerId: currentPlayerId,
        turnNumber: room.scrabble.turnNumber,
        myRack: me?.rack ?? [],
        moveLog: room.scrabble.moveLog.slice(-20),
        winnerName: room.scrabble.winnerName,
        resetVote: normalResetVote,
      },
    };
  }

  if (room.mode === 'quiz' && room.quiz) {
    const q = room.quiz.quizData.questions[room.quiz.questionIndex];
    const showAnswer = room.quiz.phase === 'REVEAL' || room.quiz.phase === 'FINISHED';
    return {
      code: room.code,
      mode: room.mode,
      title: room.title,
      hostId: room.hostId,
      myPlayerId: forPlayerId,
      participants: [...participants].sort((a, b) => b.score - a.score),
      quiz: {
        quizTitle: room.quiz.quizData.title,
        topic: room.quiz.quizData.topic,
        difficulty: room.quiz.quizData.difficulty,
        contextPassage: room.quiz.quizData.contextPassage,
        phase: room.quiz.phase,
        questionIndex: room.quiz.questionIndex,
        totalQuestions: room.quiz.quizData.questions.length,
        questionEndsAt: room.quiz.questionEndsAt,
        currentQuestion: q
          ? {
              id: q.id,
              prompt: q.prompt,
              options: q.options,
              timeLimitSec: q.timeLimitSec || 25,
              correctIndex: showAnswer ? q.correctIndex : undefined,
              explanation: showAnswer ? q.explanation : undefined,
            }
          : null,
        mySelectedOption: room.quiz.answersThisQuestion.get(forPlayerId)?.optionIndex ?? null,
      },
    };
  }

  if (room.mode === 'wordshake' && room.wordshake) {
    const wsState = room.wordshake;
    const myWords = wsState.playerWords.get(forPlayerId) ?? [];
    return {
      code: room.code,
      mode: room.mode,
      title: room.title,
      hostId: room.hostId,
      myPlayerId: forPlayerId,
      participants: [...participants].sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.guessCount - a.guessCount;
      }),
      wordshake: {
        status: wsState.status,
        grid: wsState.status === 'LOBBY' ? [] : wsState.grid,
        roundNumber: wsState.roundNumber,
        durationSec: wsState.durationSec,
        endsAt: wsState.endsAt,
        myWords,
      },
    };
  }

  return {
    code: room.code,
    mode: room.mode,
    title: room.title,
    hostId: room.hostId,
    myPlayerId: forPlayerId,
    participants,
  };
}

export function broadcastRoom(room: GameRoom, extraEvent?: { type: string; payload?: unknown }) {
  for (const [pid, ws] of room.sockets.entries()) {
    if (ws.readyState === 1) {
      ws.send(
        JSON.stringify({
          type: 'room:state',
          state: buildRoomSnapshot(room, pid),
          event: extraEvent,
        })
      );
    }
  }
}

function sendError(ws: WebSocket, message: string) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify({ type: 'room:error', message }));
  }
}

export function attachSocketToRoom(
  ws: WebSocket,
  code: string,
  playerId: string,
  token: string,
  authToken?: string
): GameRoom | null {
  const room = rooms.get(code.toUpperCase());
  if (!room) {
    sendError(ws, 'Room no longer exists.');
    return null;
  }
  const participant = room.participants.get(playerId);
  if (!participant || participant.token !== token) {
    sendError(ws, 'Invalid room session credentials.');
    return null;
  }

  if (authToken) {
    const verified = verifyAuthToken(authToken);
    if (verified?.role === 'admin') {
      participant.isAdmin = true;
    }
  }

  clearPendingDisconnect(room.code, playerId);
  participant.connected = true;
  room.sockets.set(playerId, ws);
  broadcastRoom(room);
  return room;
}

export function adminPickScrabbleLetter(
  room: GameRoom,
  playerId: string,
  letter: string,
  tileId?: string,
  excludedTileIds?: string[]
): { ok: true; pickedTileId: string } | { ok: false; error: string } {
  if (room.mode !== 'scrabble') {
    return { ok: false, error: 'Letter picker is only available in Scrabble rooms.' };
  }
  const player = room.participants.get(playerId);
  if (!player) {
    return { ok: false, error: 'Player session not found in room.' };
  }

  if (room.scrabbleVariant === 'team') {
    const tm = room.scrabbleTeam;
    if (!tm || tm.status !== 'PLAYING') {
      return { ok: false, error: 'Wait for the host to start the team matches.' };
    }
    const subMatch = player.matchId ? tm.matches.get(player.matchId) : undefined;
    if (!subMatch || subMatch.status !== 'PLAYING') {
      return { ok: false, error: 'Your table match is not currently active.' };
    }
  } else {
    const sc = room.scrabble;
    if (!sc || sc.status !== 'PLAYING') {
      return { ok: false, error: 'The match is not currently active.' };
    }
  }

  const rawLetter = String(letter ?? '').trim().toUpperCase();
  if (rawLetter !== '?' && !/^[A-Z]$/.test(rawLetter)) {
    return { ok: false, error: 'Select a valid letter A–Z.' };
  }

  const newTile = createCustomTile(rawLetter);
  const excludedSet = new Set(Array.isArray(excludedTileIds) ? excludedTileIds : []);
  const cleanTileId = typeof tileId === 'string' ? tileId.trim() : '';
  const exactIdx = cleanTileId
    ? player.rack.findIndex((t) => t.id === cleanTileId && !excludedSet.has(t.id))
    : -1;

  if (exactIdx >= 0 && exactIdx < player.rack.length) {
    player.rack[exactIdx] = newTile;
  } else if (player.rack.length < 7) {
    player.rack.push(newTile);
  } else {
    const availableIdx = player.rack.findIndex((t) => !excludedSet.has(t.id));
    player.rack[availableIdx >= 0 ? availableIdx : 0] = newTile;
  }

  broadcastRoom(room);
  return { ok: true, pickedTileId: newTile.id };
}

export function removeParticipantFromRoom(
  room: GameRoom,
  playerId: string,
  reason: 'left' | 'disconnected' = 'left'
): boolean {
  clearPendingDisconnect(room.code, playerId);
  const player = room.participants.get(playerId);
  if (!player) return false;

  room.sockets.delete(playerId);
  room.participants.delete(playerId);

  if (room.participants.size === 0) {
    if (room.quiz?.timerHandle) {
      clearTimeout(room.quiz.timerHandle);
      room.quiz.timerHandle = undefined;
    }
    if (room.wordshake?.timerHandle) {
      clearTimeout(room.wordshake.timerHandle);
      room.wordshake.timerHandle = undefined;
    }
    if (room.scrabbleTeam) {
      for (const m of room.scrabbleTeam.matches.values()) {
        if (m.botTimer) {
          clearTimeout(m.botTimer);
          m.botTimer = undefined;
        }
      }
    }
    rooms.delete(room.code);
    return true;
  }

  // Reassign host if the host left (avoid hijacking an active team player's board during PLAYING)
  if (room.hostId === playerId) {
    const remaining = Array.from(room.participants.values());
    const teamPlaying = room.mode === 'scrabble' && room.scrabbleVariant === 'team' && room.scrabbleTeam?.status === 'PLAYING';
    const candidate =
      remaining.find((p) => p.connected && (!teamPlaying || !p.matchId)) ||
      remaining.find((p) => !teamPlaying || !p.matchId);
    if (candidate) {
      for (const p of remaining) p.isHost = false;
      candidate.isHost = true;
      room.hostId = candidate.id;
    }
  }

  let boardResetEvent = false;
  let noticeDetail = '';

  if (room.mode === 'contexto' && room.contexto) {
    room.contexto.playerGuesses.delete(playerId);
  }

  if (room.mode === 'scrabble' && room.scrabbleVariant !== 'team' && room.scrabble) {
    const sc = room.scrabble;
    sc.resetVotes.delete(playerId);

    if (player.rack.length > 0) {
      sc.bag.push(...player.rack);
      for (let i = sc.bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [sc.bag[i], sc.bag[j]] = [sc.bag[j], sc.bag[i]];
      }
    }

    const removedIdx = sc.turnOrder.indexOf(playerId);
    if (removedIdx !== -1) {
      sc.turnOrder.splice(removedIdx, 1);
      if (sc.turnOrder.length === 0) {
        sc.currentTurnIndex = 0;
      } else {
        if (removedIdx < sc.currentTurnIndex) {
          sc.currentTurnIndex -= 1;
        }
        sc.currentTurnIndex = sc.currentTurnIndex % sc.turnOrder.length;
      }
    }

    if (sc.status === 'PLAYING') {
      sc.moveLog.push({
        playerId,
        playerName: player.name,
        type: 'leave',
        words: [],
        score: 0,
        turnNumber: sc.turnNumber,
      });
      sc.turnNumber += 1;

      if (sc.turnOrder.length <= 1) {
        sc.status = 'FINISHED';
        const remainingTop = Array.from(room.participants.values()).sort((a, b) => b.score - a.score)[0];
        sc.winnerName = remainingTop ? remainingTop.name : player.name;
        noticeDetail = `${player.name} left the table — match finished.`;
      } else {
        const eligible = getEligibleResetVoterIds(room, false);
        const summary = buildResetVoteSummary(room, eligible, sc.resetVotes, '');
        if (eligible.length > 0 && summary.voteCount >= summary.requiredVotes) {
          resetNormalBoardAndLetters(room);
          boardResetEvent = true;
        }
      }
    }
  }

  if (room.mode === 'scrabble' && room.scrabbleVariant === 'team' && room.scrabbleTeam) {
    const tm = room.scrabbleTeam;
    tm.resetVotes.delete(playerId);

    if (tm.status !== 'LOBBY' && player.matchId) {
      const subMatch = tm.matches.get(player.matchId);
      if (subMatch) {
        subMatch.playerIds = subMatch.playerIds.filter((id) => id !== playerId);

        if (subMatch.status === 'PLAYING') {
          subMatch.moveLog.push({
            playerId,
            playerName: player.name,
            type: 'leave',
            words: [],
            score: 0,
            turnNumber: subMatch.turnNumber,
          });
          subMatch.turnNumber += 1;

          if (subMatch.playerIds.length === 1 && !subMatch.isBotMatch) {
            const botId = `bot-${subMatch.id}`;
            subMatch.isBotMatch = true;
            subMatch.botPlayerId = botId;
            subMatch.botName = 'Holly Bot';
            subMatch.botScore = subMatch.playerMatchScores.get(playerId) ?? 0;
            subMatch.botRack = player.rack.length > 0 ? [...player.rack] : drawUnlimitedTiles(7);

            const turnIdx = subMatch.turnOrder.indexOf(playerId);
            if (turnIdx !== -1) {
              subMatch.turnOrder[turnIdx] = botId;
            } else {
              subMatch.turnOrder.push(botId);
            }
            noticeDetail = `${player.name} left — Holly Bot stepped in to continue your 1v1 table.`;
            scheduleTeamBotTurn(room, subMatch);
          } else if (subMatch.playerIds.length === 0) {
            if (subMatch.botTimer) {
              clearTimeout(subMatch.botTimer);
              subMatch.botTimer = undefined;
            }
            subMatch.status = 'FINISHED';
            subMatch.winnerName = subMatch.isBotMatch ? subMatch.botName || 'Holly Bot' : 'Ended';
            const allFinished = Array.from(tm.matches.values()).every((m) => m.status === 'FINISHED');
            if (allFinished) {
              tm.status = 'FINISHED';
            }
          } else {
            const turnIdx = subMatch.turnOrder.indexOf(playerId);
            if (turnIdx !== -1) {
              subMatch.turnOrder.splice(turnIdx, 1);
              if (turnIdx < subMatch.currentTurnIndex) {
                subMatch.currentTurnIndex -= 1;
              }
              subMatch.currentTurnIndex =
                subMatch.turnOrder.length > 0 ? subMatch.currentTurnIndex % subMatch.turnOrder.length : 0;
            }
          }
        }
      }

      const eligible = getEligibleResetVoterIds(room, true);
      const summary = buildResetVoteSummary(room, eligible, tm.resetVotes, '');
      if (eligible.length > 0 && summary.voteCount >= summary.requiredVotes) {
        resetTeamBoardsAndLetters(room);
        boardResetEvent = true;
      }
    }
  }

  if (room.mode === 'quiz' && room.quiz) {
    room.quiz.answersThisQuestion.delete(playerId);
    if (room.quiz.phase === 'QUESTION') {
      const connectedPlayers = Array.from(room.participants.values()).filter((p) => p.connected);
      const allAnswered =
        connectedPlayers.length > 0 &&
        connectedPlayers.every((p) => room.quiz?.answersThisQuestion.has(p.id));
      if (allAnswered) {
        finalizeQuizQuestion(room);
      }
    }
  }

  if (room.mode === 'wordshake' && room.wordshake) {
    room.wordshake.playerWords.delete(playerId);
  }

  broadcastRoom(room, {
    type: boardResetEvent ? 'scrabble:board_reset' : 'room:player_left',
    payload: {
      playerId,
      playerName: player.name,
      reason,
      message:
        noticeDetail ||
        `${player.name} ${reason === 'left' ? 'left the game.' : 'disconnected from the game.'}`,
    },
  });
  return true;
}

export function detachSocket(room: GameRoom | null, playerId: string | null) {
  if (!room || !playerId) return;
  const p = room.participants.get(playerId);
  if (!p) return;

  p.connected = false;
  room.sockets.delete(playerId);

  let boardResetEvent = false;
  if (room.scrabble && room.scrabble.status !== 'LOBBY') {
    room.scrabble.resetVotes.delete(playerId);
    const eligible = getEligibleResetVoterIds(room, false);
    const summary = buildResetVoteSummary(room, eligible, room.scrabble.resetVotes, playerId);
    if (eligible.length > 0 && summary.voteCount >= summary.requiredVotes) {
      resetNormalBoardAndLetters(room);
      boardResetEvent = true;
    }
  }
  if (room.scrabbleTeam && room.scrabbleTeam.status !== 'LOBBY') {
    room.scrabbleTeam.resetVotes.delete(playerId);
    const eligible = getEligibleResetVoterIds(room, true);
    const summary = buildResetVoteSummary(room, eligible, room.scrabbleTeam.resetVotes, playerId);
    if (eligible.length > 0 && summary.voteCount >= summary.requiredVotes) {
      resetTeamBoardsAndLetters(room);
      boardResetEvent = true;
    }
  }

  broadcastRoom(room, boardResetEvent ? { type: 'scrabble:board_reset' } : undefined);

  // If the disconnected socket doesn't reconnect within the grace window, treat them as having left
  clearPendingDisconnect(room.code, playerId);
  const key = disconnectTimerKey(room.code, playerId);
  const timer = setTimeout(() => {
    pendingDisconnectTimers.delete(key);
    const liveRoom = rooms.get(room.code);
    const participant = liveRoom?.participants.get(playerId);
    if (liveRoom && participant && !participant.connected) {
      removeParticipantFromRoom(liveRoom, playerId, 'disconnected');
    }
  }, DISCONNECT_LEAVE_GRACE_MS);
  pendingDisconnectTimers.set(key, timer);
}

function finalizeQuizQuestion(room: GameRoom) {
  if (!room.quiz || room.quiz.phase !== 'QUESTION') return;
  if (room.quiz.timerHandle) {
    clearTimeout(room.quiz.timerHandle);
    room.quiz.timerHandle = undefined;
  }

  const q = room.quiz.quizData.questions[room.quiz.questionIndex];
  const limitMs = (q.timeLimitSec || 25) * 1000;
  const endTs = room.quiz.questionEndsAt || Date.now();

  for (const [pid, participant] of room.participants.entries()) {
    const ans = room.quiz.answersThisQuestion.get(pid);
    if (!ans) {
      participant.lastAnswerCorrect = false;
      participant.lastPointsEarned = 0;
    } else if (ans.optionIndex === q.correctIndex) {
      const remainingRatio = Math.max(0, Math.min(1, (endTs - ans.answeredAt) / limitMs));
      const earned = Math.round(600 + 400 * remainingRatio);
      participant.score += earned;
      participant.lastAnswerCorrect = true;
      participant.lastPointsEarned = earned;
    } else {
      participant.lastAnswerCorrect = false;
      participant.lastPointsEarned = 0;
    }
  }

  room.quiz.phase = 'REVEAL';
  room.quiz.questionEndsAt = null;
  broadcastRoom(room);
}

function launchQuizQuestion(room: GameRoom, index: number) {
  if (!room.quiz) return;
  if (room.quiz.timerHandle) {
    clearTimeout(room.quiz.timerHandle);
    room.quiz.timerHandle = undefined;
  }
  if (index >= room.quiz.quizData.questions.length) {
    room.quiz.phase = 'FINISHED';
    room.quiz.questionEndsAt = null;
    broadcastRoom(room);
    return;
  }

  room.quiz.questionIndex = index;
  room.quiz.phase = 'QUESTION';
  room.quiz.answersThisQuestion.clear();
  for (const p of room.participants.values()) {
    p.answeredCurrent = false;
    p.lastAnswerCorrect = null;
    p.lastPointsEarned = 0;
  }

  const q = room.quiz.quizData.questions[index];
  const durationMs = (q.timeLimitSec || 25) * 1000;
  room.quiz.questionEndsAt = Date.now() + durationMs;
  room.quiz.timerHandle = setTimeout(() => finalizeQuizQuestion(room), durationMs + 300);
  broadcastRoom(room);
}

export async function handleRoomMessage(
  ws: WebSocket,
  room: GameRoom,
  playerId: string,
  msg: { type: string; payload?: Record<string, unknown> }
) {
  const player = room.participants.get(playerId);
  if (!player) return;

  try {
    if (room.mode === 'contexto' && room.contexto) {
      if (msg.type === 'contexto:guess') {
        const raw = String(msg.payload?.word ?? '').trim().toLowerCase();
        if (!/^[a-z]{2,24}$/.test(raw)) {
          sendError(ws, 'Enter a single English word using letters A-Z.');
          return;
        }
        if (!isValidEnglishWord(raw) && raw !== room.contexto.targetWord) {
          sendError(ws, `"${raw}" was not found in our English dictionary.`);
          return;
        }
        const guesses = room.contexto.playerGuesses.get(playerId) ?? [];
        if (guesses.some((g) => g.word === raw)) {
          sendError(ws, `You already guessed "${raw}".`);
          return;
        }

        const result = scoreContextoGuess(raw, room.contexto.targetWord);
        guesses.push({ word: result.word, rank: result.rank, tier: result.tier });
        guesses.sort((a, b) => a.rank - b.rank);
        room.contexto.playerGuesses.set(playerId, guesses);

        player.guessCount = guesses.length;
        player.lastTier = result.tier;
        if (player.bestRank === null || result.rank < player.bestRank) {
          player.bestRank = result.rank;
        }
        if (result.rank === 1) {
          player.solved = true;
          player.score += Math.max(100, 1200 - guesses.length * 35);
        }

        broadcastRoom(room, {
          type: 'contexto:guessed',
          payload: { playerId, word: result.word, rank: result.rank },
        });
        return;
      }

      if (msg.type === 'contexto:hint') {
        const guesses = room.contexto.playerGuesses.get(playerId) ?? [];
        if (player.solved) return;
        const hintWord = pickContextoHintWord(
          room.contexto.targetWord,
          guesses.map((g) => g.word)
        );
        const result = scoreContextoGuess(hintWord, room.contexto.targetWord);
        guesses.push({ word: result.word, rank: result.rank, tier: result.tier, isHint: true });
        guesses.sort((a, b) => a.rank - b.rank);
        room.contexto.playerGuesses.set(playerId, guesses);
        player.guessCount = guesses.length;
        player.lastTier = result.tier;
        if (player.bestRank === null || result.rank < player.bestRank) {
          player.bestRank = result.rank;
        }
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'contexto:new_round') {
        if (playerId !== room.hostId) {
          sendError(ws, 'Only the room host can start a new round.');
          return;
        }
        const custom = String(msg.payload?.customTargetWord ?? '').trim().toLowerCase().replace(/[^a-z]/g, '');
        const nextWord =
          custom && custom.length >= 3 && isValidEnglishWord(custom)
            ? custom
            : pickRandomContextoWord(room.contexto.tier);
        room.contexto.targetWord = nextWord;
        room.contexto.roundNumber += 1;
        for (const p of room.participants.values()) {
          p.bestRank = null;
          p.guessCount = 0;
          p.solved = false;
          p.lastTier = null;
          room.contexto.playerGuesses.set(p.id, []);
        }
        broadcastRoom(room);
        return;
      }
    }

    if (room.mode === 'scrabble' && room.scrabbleVariant === 'team' && room.scrabbleTeam) {
      const tm = room.scrabbleTeam;

      if (msg.type === 'scrabble_team:switch_team') {
        const nextTeamId = String(msg.payload?.teamId ?? '').trim();
        if (playerId === room.hostId) return;
        if (!tm.teams.some((t) => t.id === nextTeamId)) {
          sendError(ws, 'Select a valid team.');
          return;
        }
        player.teamId = nextTeamId;
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'scrabble_team:reset') {
        if (playerId !== room.hostId) {
          sendError(ws, 'Only the host can reset the tournament.');
          return;
        }
        for (const m of tm.matches.values()) {
          if (m.botTimer) clearTimeout(m.botTimer);
        }
        tm.matches.clear();
        tm.status = 'LOBBY';
        tm.roundNumber = 0;
        tm.resetVotes.clear();
        for (const p of room.participants.values()) {
          p.score = 0;
          p.wins = 0;
          p.matchId = null;
          p.rack = [];
        }
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'scrabble_team:vote_reset') {
        if (tm.status === 'LOBBY') {
          sendError(ws, 'Start the matches before voting to reset boards and letters.');
          return;
        }
        if (playerId === room.hostId) {
          sendError(ws, 'Players in the matches vote to reset boards and letters.');
          return;
        }
        if (tm.resetVotes.has(playerId)) {
          tm.resetVotes.delete(playerId);
        } else {
          tm.resetVotes.add(playerId);
        }
        const eligible = getEligibleResetVoterIds(room, true);
        const summary = buildResetVoteSummary(room, eligible, tm.resetVotes, playerId);
        if (eligible.length > 0 && summary.voteCount >= summary.requiredVotes) {
          resetTeamBoardsAndLetters(room);
          broadcastRoom(room, { type: 'scrabble:board_reset' });
        } else {
          broadcastRoom(room);
        }
        return;
      }

      if (msg.type === 'scrabble_team:start') {
        if (playerId !== room.hostId) {
          sendError(ws, 'Only the host can assign and start team matches.');
          return;
        }
        if (tm.status !== 'LOBBY') {
          sendError(ws, 'Matches already started. Players can vote (75%) to reset boards and letters.');
          return;
        }
        const players = Array.from(room.participants.values()).filter((p) => p.id !== room.hostId);
        if (players.length < 1) {
          sendError(ws, 'Wait for at least 1 player to join before starting matches.');
          return;
        }

        for (const m of tm.matches.values()) {
          if (m.botTimer) clearTimeout(m.botTimer);
        }
        tm.matches.clear();
        tm.resetVotes.clear();
        tm.roundNumber += 1;
        tm.status = 'PLAYING';

        // Shuffle players and bucket by team
        const shuffled = [...players];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        const buckets = new Map<string, RoomParticipant[]>();
        for (const t of tm.teams) buckets.set(t.id, []);
        for (const p of shuffled) {
          const tid = p.teamId && buckets.has(p.teamId) ? p.teamId : tm.teams[0].id;
          p.teamId = tid;
          buckets.get(tid)!.push(p);
        }

        const pairings: Array<{ p1: RoomParticipant; p2: RoomParticipant | null }> = [];
        const getNonEmpty = () =>
          Array.from(buckets.entries())
            .filter(([, arr]) => arr.length > 0)
            .sort((a, b) => b[1].length - a[1].length);

        while (true) {
          const active = getNonEmpty();
          if (active.length === 0) break;
          if (active.length >= 2) {
            const p1 = active[0][1].shift()!;
            const p2 = active[1][1].shift()!;
            pairings.push({ p1, p2 });
          } else {
            const arr = active[0][1];
            if (arr.length >= 2) {
              const p1 = arr.shift()!;
              const p2 = arr.shift()!;
              pairings.push({ p1, p2 });
            } else {
              // Single spare player fights against a Bot!
              const spare = arr.shift()!;
              pairings.push({ p1: spare, p2: null });
            }
          }
        }

        pairings.forEach(({ p1, p2 }, idx) => {
          const matchId = `m-${tm.roundNumber}-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`;
          const bag: ScrabbleTile[] = [];
          const board = createEmptyBoard();
          p1.matchId = matchId;
          p1.rack = drawUnlimitedTiles(7);

          if (p2) {
            p2.matchId = matchId;
            p2.rack = drawUnlimitedTiles(7);
            tm.matches.set(matchId, {
              id: matchId,
              label: `Table ${idx + 1}`,
              status: 'PLAYING',
              isBotMatch: false,
              botDifficulty: 'Casual',
              botPlayerId: null,
              botName: null,
              botScore: 0,
              botRack: [],
              board,
              bag,
              turnOrder: [p1.id, p2.id],
              currentTurnIndex: 0,
              turnNumber: 1,
              consecutivePasses: 0,
              moveLog: [],
              playerIds: [p1.id, p2.id],
              playerMatchScores: new Map([
                [p1.id, 0],
                [p2.id, 0],
              ]),
              winnerName: null,
            });
          } else {
            const botId = `bot-${matchId}`;
            tm.matches.set(matchId, {
              id: matchId,
              label: `Bot Table ${idx + 1}`,
              status: 'PLAYING',
              isBotMatch: true,
              botDifficulty: 'Casual',
              botPlayerId: botId,
              botName: 'Holly Bot',
              botScore: 0,
              botRack: drawUnlimitedTiles(7),
              board,
              bag,
              turnOrder: [p1.id, botId],
              currentTurnIndex: 0,
              turnNumber: 1,
              consecutivePasses: 0,
              moveLog: [],
              playerIds: [p1.id],
              playerMatchScores: new Map([[p1.id, 0]]),
              winnerName: null,
            });
          }
        });

        broadcastRoom(room);
        return;
      }

      // Active player actions inside their separated match
      if (tm.status !== 'PLAYING') {
        sendError(ws, 'Wait for the host to start the team matches.');
        return;
      }

      const subMatch = player.matchId ? tm.matches.get(player.matchId) : undefined;
      if (!subMatch || subMatch.status !== 'PLAYING') {
        sendError(ws, 'Your table match is not currently active.');
        return;
      }

      if (msg.type === 'scrabble:admin_pick_letter') {
        const isVerifiedAdmin = Boolean(
          player.isAdmin ||
            (typeof msg.payload?.authToken === 'string' &&
              verifyAuthToken(msg.payload.authToken)?.role === 'admin')
        );
        if (!isVerifiedAdmin) {
          sendError(ws, 'Admin account required to pick custom letters.');
          return;
        }
        const excludedTileIds = Array.isArray(msg.payload?.excludedTileIds)
          ? (msg.payload.excludedTileIds as unknown[]).map((id) => String(id))
          : undefined;
        const result = adminPickScrabbleLetter(
          room,
          playerId,
          String(msg.payload?.letter ?? ''),
          typeof msg.payload?.tileId === 'string' ? msg.payload.tileId : undefined,
          excludedTileIds
        );
        if (!result.ok) {
          sendError(ws, result.error);
        }
        return;
      }

      if (subMatch.turnOrder[subMatch.currentTurnIndex] !== playerId) {
        sendError(ws, 'Wait for your turn at your table.');
        return;
      }

      const finalizeSubMatchIfDone = () => finalizeTeamSubMatchIfDone(room, tm, subMatch);
      const scheduleBotIfNeeded = () => scheduleTeamBotTurn(room, subMatch);

      if (msg.type === 'scrabble:play') {
        const placementsRaw = (msg.payload?.placements as TilePlacement[]) || [];
        const rackCopy = [...player.rack];
        const verifiedPlacements: TilePlacement[] = [];
        for (const p of placementsRaw) {
          const idx = rackCopy.findIndex((t) => t.id === p.tile?.id);
          if (idx === -1) {
            sendError(ws, 'Invalid tile selection from rack.');
            return;
          }
          const [owned] = rackCopy.splice(idx, 1);
          verifiedPlacements.push({
            row: Number(p.row),
            col: Number(p.col),
            tile: {
              ...owned,
              assignedLetter: owned.letter === '?' ? String(p.tile.assignedLetter || 'E').toUpperCase() : undefined,
            },
          });
        }

        const result = validateAndScoreMove(subMatch.board, verifiedPlacements);
        if (!result.valid) {
          sendError(ws, result.error || 'Invalid Scrabble word placement.');
          return;
        }

        applyPlacementsToBoard(subMatch.board, verifiedPlacements, playerId, subMatch.turnNumber);
        player.rack = [...rackCopy, ...drawUnlimitedTiles(verifiedPlacements.length)];
        player.score += result.score;
        subMatch.playerMatchScores.set(
          playerId,
          (subMatch.playerMatchScores.get(playerId) ?? 0) + result.score
        );
        subMatch.consecutivePasses = 0;
        subMatch.moveLog.push({
          playerId,
          playerName: player.name,
          type: 'play',
          words: result.wordsFormed.map((w) => w.word),
          score: result.score,
          turnNumber: subMatch.turnNumber,
        });
        subMatch.turnNumber += 1;

        if (player.rack.length === 0) {
          finalizeSubMatchIfDone();
        } else {
          subMatch.currentTurnIndex = (subMatch.currentTurnIndex + 1) % subMatch.turnOrder.length;
        }
        broadcastRoom(room);
        scheduleBotIfNeeded();
        return;
      }

      if (msg.type === 'scrabble:swap') {
        const tileIds = (msg.payload?.tileIds as string[]) || [];
        if (tileIds.length === 0) {
          sendError(ws, 'Select at least one tile to swap.');
          return;
        }
        const toSwap: ScrabbleTile[] = [];
        const kept: ScrabbleTile[] = [];
        const idSet = new Set(tileIds);
        for (const t of player.rack) {
          if (idSet.has(t.id)) toSwap.push(t);
          else kept.push(t);
        }
        if (toSwap.length === 0) return;

        const drawn = drawUnlimitedTiles(toSwap.length);
        player.rack = [...kept, ...drawn];
        subMatch.consecutivePasses += 1;
        subMatch.moveLog.push({
          playerId,
          playerName: player.name,
          type: 'swap',
          words: [],
          score: 0,
          turnNumber: subMatch.turnNumber,
        });
        subMatch.turnNumber += 1;
        subMatch.currentTurnIndex = (subMatch.currentTurnIndex + 1) % subMatch.turnOrder.length;
        broadcastRoom(room);
        scheduleBotIfNeeded();
        return;
      }

      if (msg.type === 'scrabble:pass') {
        subMatch.consecutivePasses += 1;
        subMatch.moveLog.push({
          playerId,
          playerName: player.name,
          type: 'pass',
          words: [],
          score: 0,
          turnNumber: subMatch.turnNumber,
        });
        subMatch.turnNumber += 1;
        if (subMatch.consecutivePasses >= subMatch.turnOrder.length * 2) {
          finalizeSubMatchIfDone();
        } else {
          subMatch.currentTurnIndex = (subMatch.currentTurnIndex + 1) % subMatch.turnOrder.length;
        }
        broadcastRoom(room);
        scheduleBotIfNeeded();
        return;
      }
    }

    if (room.mode === 'scrabble' && room.scrabble) {
      const sc = room.scrabble;

      if (msg.type === 'scrabble:start') {
        if (playerId !== room.hostId) {
          sendError(ws, 'Only the host can start the Scrabble match.');
          return;
        }
        if (room.participants.size < 2) {
          sendError(ws, 'Wait for at least 2 players to start a multiplayer Scrabble match.');
          return;
        }
        resetNormalBoardAndLetters(room);
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'scrabble:vote_reset') {
        if (sc.status === 'LOBBY') {
          sendError(ws, 'Start the match before voting to reset the board and letters.');
          return;
        }
        if (sc.resetVotes.has(playerId)) {
          sc.resetVotes.delete(playerId);
        } else {
          sc.resetVotes.add(playerId);
        }
        const eligible = getEligibleResetVoterIds(room, false);
        const summary = buildResetVoteSummary(room, eligible, sc.resetVotes, playerId);
        if (eligible.length > 0 && summary.voteCount >= summary.requiredVotes) {
          resetNormalBoardAndLetters(room);
          broadcastRoom(room, { type: 'scrabble:board_reset' });
        } else {
          broadcastRoom(room);
        }
        return;
      }

      if (sc.status !== 'PLAYING') {
        sendError(ws, 'The match is not currently active.');
        return;
      }

      if (msg.type === 'scrabble:admin_pick_letter') {
        const isVerifiedAdmin = Boolean(
          player.isAdmin ||
            (typeof msg.payload?.authToken === 'string' &&
              verifyAuthToken(msg.payload.authToken)?.role === 'admin')
        );
        if (!isVerifiedAdmin) {
          sendError(ws, 'Admin account required to select custom letters.');
          return;
        }
        const excludedTileIds = Array.isArray(msg.payload?.excludedTileIds)
          ? (msg.payload.excludedTileIds as unknown[]).map((id) => String(id))
          : undefined;
        const result = adminPickScrabbleLetter(
          room,
          playerId,
          String(msg.payload?.letter ?? ''),
          typeof msg.payload?.tileId === 'string' ? msg.payload.tileId : undefined,
          excludedTileIds
        );
        if (!result.ok) {
          sendError(ws, result.error);
        }
        return;
      }

      const activeId = sc.turnOrder[sc.currentTurnIndex];
      if (activeId !== playerId) {
        sendError(ws, 'Wait for your turn.');
        return;
      }

      if (msg.type === 'scrabble:play') {
        const placementsRaw = (msg.payload?.placements as TilePlacement[]) || [];
        const rackCopy = [...player.rack];
        const verifiedPlacements: TilePlacement[] = [];
        for (const p of placementsRaw) {
          const idx = rackCopy.findIndex((t) => t.id === p.tile?.id);
          if (idx === -1) {
            sendError(ws, 'Invalid tile selection from rack.');
            return;
          }
          const [owned] = rackCopy.splice(idx, 1);
          verifiedPlacements.push({
            row: Number(p.row),
            col: Number(p.col),
            tile: {
              ...owned,
              assignedLetter: owned.letter === '?' ? String(p.tile.assignedLetter || 'E').toUpperCase() : undefined,
            },
          });
        }

        const result = validateAndScoreMove(sc.board, verifiedPlacements);
        if (!result.valid) {
          sendError(ws, result.error || 'Invalid Scrabble word placement.');
          return;
        }

        applyPlacementsToBoard(sc.board, verifiedPlacements, playerId, sc.turnNumber);
        player.rack = [...rackCopy, ...drawTiles(sc.bag, verifiedPlacements.length)];
        player.score += result.score;
        sc.consecutivePasses = 0;
        sc.moveLog.push({
          playerId,
          playerName: player.name,
          type: 'play',
          words: result.wordsFormed.map((w) => w.word),
          score: result.score,
          turnNumber: sc.turnNumber,
        });
        sc.turnNumber += 1;

        if (player.rack.length === 0 && sc.bag.length === 0) {
          sc.status = 'FINISHED';
          const sorted = Array.from(room.participants.values()).sort((a, b) => b.score - a.score);
          sc.winnerName = sorted[0]?.name || player.name;
        } else {
          sc.currentTurnIndex = (sc.currentTurnIndex + 1) % sc.turnOrder.length;
        }
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'scrabble:swap') {
        const tileIds = (msg.payload?.tileIds as string[]) || [];
        if (tileIds.length === 0 || sc.bag.length < tileIds.length) {
          sendError(ws, 'Not enough tiles left in the bag to swap.');
          return;
        }
        const toSwap: ScrabbleTile[] = [];
        const kept: ScrabbleTile[] = [];
        const idSet = new Set(tileIds);
        for (const t of player.rack) {
          if (idSet.has(t.id)) toSwap.push(t);
          else kept.push(t);
        }
        if (toSwap.length === 0) return;

        const drawn = drawTiles(sc.bag, toSwap.length);
        sc.bag.push(...toSwap);
        for (let i = sc.bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [sc.bag[i], sc.bag[j]] = [sc.bag[j], sc.bag[i]];
        }
        player.rack = [...kept, ...drawn];
        sc.consecutivePasses += 1;
        sc.moveLog.push({
          playerId,
          playerName: player.name,
          type: 'swap',
          words: [],
          score: 0,
          turnNumber: sc.turnNumber,
        });
        sc.turnNumber += 1;
        sc.currentTurnIndex = (sc.currentTurnIndex + 1) % sc.turnOrder.length;
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'scrabble:pass') {
        sc.consecutivePasses += 1;
        sc.moveLog.push({
          playerId,
          playerName: player.name,
          type: 'pass',
          words: [],
          score: 0,
          turnNumber: sc.turnNumber,
        });
        sc.turnNumber += 1;
        if (sc.consecutivePasses >= sc.turnOrder.length * 2) {
          sc.status = 'FINISHED';
          const sorted = Array.from(room.participants.values()).sort((a, b) => b.score - a.score);
          sc.winnerName = sorted[0]?.name || 'Tie';
        } else {
          sc.currentTurnIndex = (sc.currentTurnIndex + 1) % sc.turnOrder.length;
        }
        broadcastRoom(room);
        return;
      }
    }

    // QUIZ ROOM ACTIONS
    if (room.mode === 'quiz' && room.quiz) {
      if (msg.type === 'quiz:start') {
        if (playerId !== room.hostId) {
          sendError(ws, 'Only the host can start the quiz.');
          return;
        }
        for (const p of room.participants.values()) {
          p.score = 0;
        }
        launchQuizQuestion(room, 0);
        return;
      }

      if (msg.type === 'quiz:next') {
        if (playerId !== room.hostId) {
          sendError(ws, 'Only the host can advance questions.');
          return;
        }
        if (room.quiz.phase === 'QUESTION') {
          finalizeQuizQuestion(room);
        } else {
          launchQuizQuestion(room, room.quiz.questionIndex + 1);
        }
        return;
      }

      if (msg.type === 'quiz:answer') {
        if (room.quiz.phase !== 'QUESTION') return;
        const optionIndex = Number(msg.payload?.optionIndex);
        if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) return;
        if (room.quiz.answersThisQuestion.has(playerId)) return;

        room.quiz.answersThisQuestion.set(playerId, {
          optionIndex,
          answeredAt: Date.now(),
        });
        player.answeredCurrent = true;

        const connectedPlayers = Array.from(room.participants.values()).filter((p) => p.connected);
        const allAnswered =
          connectedPlayers.length > 0 && connectedPlayers.every((p) => room.quiz?.answersThisQuestion.has(p.id));
        if (allAnswered) {
          finalizeQuizQuestion(room);
        } else {
          broadcastRoom(room);
        }
        return;
      }
    }

    // WORDSHAKE ROOM ACTIONS
    if (room.mode === 'wordshake' && room.wordshake) {
      const wsState = room.wordshake;

      if (msg.type === 'wordshake:start') {
        if (playerId !== room.hostId) {
          sendError(ws, 'Only the room host can start the Wordshake timer.');
          return;
        }
        if (wsState.timerHandle) {
          clearTimeout(wsState.timerHandle);
          wsState.timerHandle = undefined;
        }
        const requestedDuration = Number(msg.payload?.durationSec);
        if (Number.isFinite(requestedDuration)) {
          wsState.durationSec = Math.max(60, Math.min(600, Math.round(requestedDuration)));
        }
        wsState.grid = generateWordshakeGrid();
        wsState.roundNumber += 1;
        wsState.status = 'PLAYING';
        wsState.endsAt = Date.now() + wsState.durationSec * 1000;
        for (const p of room.participants.values()) {
          p.score = 0;
          p.guessCount = 0;
          p.lastTier = null;
          wsState.playerWords.set(p.id, []);
        }
        wsState.timerHandle = setTimeout(() => {
          if (!room.wordshake) return;
          room.wordshake.status = 'FINISHED';
          room.wordshake.endsAt = null;
          room.wordshake.timerHandle = undefined;
          broadcastRoom(room);
        }, wsState.durationSec * 1000);
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'wordshake:finish') {
        if (playerId !== room.hostId) {
          sendError(ws, 'Only the host can end the round early.');
          return;
        }
        if (wsState.timerHandle) {
          clearTimeout(wsState.timerHandle);
          wsState.timerHandle = undefined;
        }
        wsState.status = 'FINISHED';
        wsState.endsAt = null;
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'wordshake:submit') {
        if (wsState.status !== 'PLAYING') {
          sendError(ws, 'Wait for the round to start before submitting words.');
          return;
        }
        if (wsState.endsAt && Date.now() > wsState.endsAt + 1200) {
          wsState.status = 'FINISHED';
          wsState.endsAt = null;
          broadcastRoom(room);
          return;
        }

        const raw = String(msg.payload?.word ?? '').trim();
        const lower = raw.toLowerCase();
        const upper = raw.toUpperCase();

        if (!/^[a-z]{3,16}$/.test(lower)) {
          sendError(ws, 'Words must be 3 to 16 letters long.');
          return;
        }
        if (!canBuildWordFromGrid(wsState.grid, upper)) {
          sendError(ws, `"${upper}" cannot be built from the current 4×4 tiles.`);
          return;
        }

        const myWords = wsState.playerWords.get(playerId) ?? [];
        if (myWords.some((w) => w.word === upper)) {
          sendError(ws, `You already found "${upper}".`);
          return;
        }
        if (!isValidEnglishWord(lower)) {
          sendError(ws, `"${upper}" is not in the English dictionary.`);
          return;
        }

        const points = scoreWordshakeWord(lower);
        myWords.unshift({ word: upper, points });
        wsState.playerWords.set(playerId, myWords);
        player.score += points;
        player.guessCount = myWords.length;
        player.lastTier = upper;
        broadcastRoom(room);
        return;
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'An unexpected room error occurred.';
    sendError(ws, message);
  }
}
