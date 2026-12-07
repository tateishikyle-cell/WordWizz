import crypto from 'crypto';
import type { WebSocket } from 'ws';
import { db, rowToQuiz } from './db.ts';
import { isValidEnglishWord, pickRandomContextoWord } from './dictionary.ts';
import { pickContextoHintWord, scoreContextoGuess } from './contextoEngine.ts';
import {
  applyPlacementsToBoard,
  createEmptyBoard,
  createTileBag,
  drawTiles,
  validateAndScoreMove,
} from './scrabbleEngine.ts';
import type { BoardCell, QuizRecord, ScrabbleTile, TilePlacement } from './types.ts';

export type RoomMode = 'contexto' | 'scrabble' | 'quiz';

export interface RoomParticipant {
  id: string;
  token: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  score: number;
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
  type: 'play' | 'swap' | 'pass';
  words: string[];
  score: number;
  turnNumber: number;
}

export interface GameRoom {
  code: string;
  mode: RoomMode;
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
  };
  quiz?: {
    quizData: QuizRecord;
    phase: 'LOBBY' | 'QUESTION' | 'REVEAL' | 'FINISHED';
    questionIndex: number;
    questionEndsAt: number | null;
    answersThisQuestion: Map<string, { optionIndex: number; answeredAt: number }>;
    timerHandle?: NodeJS.Timeout;
  };
}

const rooms = new Map<string, GameRoom>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

export function createRoom(params: {
  mode: RoomMode;
  hostName: string;
  title?: string;
  contextoTier?: 'Everyday' | 'Academic' | 'Literary';
  customTargetWord?: string;
  quizId?: string;
}): { room: GameRoom; playerId: string; playerToken: string } {
  const code = generateRoomCode();
  const hostId = `p-${crypto.randomBytes(6).toString('hex')}`;
  const hostToken = crypto.randomBytes(16).toString('hex');

  const host: RoomParticipant = {
    id: hostId,
    token: hostToken,
    name: params.hostName.trim().slice(0, 28) || 'Host',
    connected: false,
    isHost: true,
    score: 0,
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
        ? 'Scrabble Table Match'
        : 'Live English Quiz';

  const room: GameRoom = {
    code,
    mode: params.mode,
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
  }

  rooms.set(code, room);
  return { room, playerId: hostId, playerToken: hostToken };
}

export function joinRoom(
  codeInput: string,
  playerName: string
): { room: GameRoom; playerId: string; playerToken: string } {
  const code = codeInput.trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    throw new Error(`Room "${code}" not found. Check the 6-character code and try again.`);
  }

  if (room.mode === 'scrabble' && room.scrabble) {
    if (room.scrabble.status !== 'LOBBY') {
      throw new Error('This Scrabble match has already started.');
    }
    if (room.participants.size >= 4) {
      throw new Error('This Scrabble room is full (4 players maximum).');
    }
  }

  const playerId = `p-${crypto.randomBytes(6).toString('hex')}`;
  const playerToken = crypto.randomBytes(16).toString('hex');
  const cleanName = playerName.trim().slice(0, 28) || `Player ${room.participants.size + 1}`;

  const participant: RoomParticipant = {
    id: playerId,
    token: playerToken,
    name: cleanName,
    connected: false,
    isHost: false,
    score: 0,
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
  if (room.mode === 'scrabble' && room.scrabble) {
    room.scrabble.turnOrder.push(playerId);
  }

  return { room, playerId, playerToken };
}

export function getRoom(code: string): GameRoom | undefined {
  return rooms.get(code.trim().toUpperCase());
}

export function buildRoomSnapshot(room: GameRoom, forPlayerId: string) {
  const me = room.participants.get(forPlayerId);
  const participants = Array.from(room.participants.values()).map((p) => ({
    id: p.id,
    name: p.name,
    isHost: p.isHost,
    connected: p.connected,
    score: p.score,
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

  if (room.mode === 'scrabble' && room.scrabble) {
    const currentPlayerId = room.scrabble.turnOrder[room.scrabble.currentTurnIndex] || null;
    return {
      code: room.code,
      mode: room.mode,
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

export function attachSocketToRoom(ws: WebSocket, code: string, playerId: string, token: string): GameRoom | null {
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

  participant.connected = true;
  room.sockets.set(playerId, ws);
  broadcastRoom(room);
  return room;
}

export function detachSocket(room: GameRoom | null, playerId: string | null) {
  if (!room || !playerId) return;
  const p = room.participants.get(playerId);
  if (p) {
    p.connected = false;
  }
  room.sockets.delete(playerId);
  broadcastRoom(room);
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
        sc.status = 'PLAYING';
        sc.board = createEmptyBoard();
        sc.bag = createTileBag();
        sc.turnOrder = Array.from(room.participants.keys());
        sc.currentTurnIndex = 0;
        sc.turnNumber = 1;
        sc.consecutivePasses = 0;
        sc.moveLog = [];
        sc.winnerName = null;
        for (const p of room.participants.values()) {
          p.score = 0;
          p.rack = drawTiles(sc.bag, 7);
        }
        broadcastRoom(room);
        return;
      }

      if (sc.status !== 'PLAYING') {
        sendError(ws, 'The match is not currently active.');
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
  } catch (err) {
    const message = err instanceof Error ? err.message : 'An unexpected room error occurred.';
    sendError(ws, message);
  }
}
