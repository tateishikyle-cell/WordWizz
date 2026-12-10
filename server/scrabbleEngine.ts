import crypto from 'crypto';
import { isValidEnglishWord, getWordsOfLength } from './dictionary.ts';
import type { BoardCell, BonusType, ScrabbleTile, TilePlacement } from './types.ts';

const LETTER_DISTRIBUTION: Array<{ letter: string; count: number; points: number }> = [
  { letter: 'A', count: 9, points: 1 },
  { letter: 'B', count: 2, points: 3 },
  { letter: 'C', count: 2, points: 3 },
  { letter: 'D', count: 4, points: 2 },
  { letter: 'E', count: 12, points: 1 },
  { letter: 'F', count: 2, points: 4 },
  { letter: 'G', count: 3, points: 2 },
  { letter: 'H', count: 2, points: 4 },
  { letter: 'I', count: 9, points: 1 },
  { letter: 'J', count: 1, points: 8 },
  { letter: 'K', count: 1, points: 5 },
  { letter: 'L', count: 4, points: 1 },
  { letter: 'M', count: 2, points: 3 },
  { letter: 'N', count: 6, points: 1 },
  { letter: 'O', count: 8, points: 1 },
  { letter: 'P', count: 2, points: 3 },
  { letter: 'Q', count: 1, points: 10 },
  { letter: 'R', count: 6, points: 1 },
  { letter: 'S', count: 4, points: 1 },
  { letter: 'T', count: 6, points: 1 },
  { letter: 'U', count: 4, points: 1 },
  { letter: 'V', count: 2, points: 4 },
  { letter: 'W', count: 2, points: 4 },
  { letter: 'X', count: 1, points: 8 },
  { letter: 'Y', count: 2, points: 4 },
  { letter: 'Z', count: 1, points: 10 },
  { letter: '?', count: 2, points: 0 },
];

const TW_COORDS = new Set([
  '0,0', '0,7', '0,14',
  '7,0', '7,14',
  '14,0', '14,7', '14,14',
]);

const DW_COORDS = new Set([
  '1,1', '2,2', '3,3', '4,4',
  '1,13', '2,12', '3,11', '4,10',
  '13,1', '12,2', '11,3', '10,4',
  '13,13', '12,12', '11,11', '10,10',
]);

const TL_COORDS = new Set([
  '1,5', '1,9',
  '5,1', '5,5', '5,9', '5,13',
  '9,1', '9,5', '9,9', '9,13',
  '13,5', '13,9',
]);

const DL_COORDS = new Set([
  '0,3', '0,11',
  '2,6', '2,8',
  '3,0', '3,7', '3,14',
  '6,2', '6,6', '6,8', '6,12',
  '7,3', '7,11',
  '8,2', '8,6', '8,8', '8,12',
  '11,0', '11,7', '11,14',
  '12,6', '12,8',
  '14,3', '14,11',
]);

export function getBonusAt(row: number, col: number): BonusType {
  if (row === 7 && col === 7) return 'STAR';
  const key = `${row},${col}`;
  if (TW_COORDS.has(key)) return 'TW';
  if (DW_COORDS.has(key)) return 'DW';
  if (TL_COORDS.has(key)) return 'TL';
  if (DL_COORDS.has(key)) return 'DL';
  return null;
}

export function createEmptyBoard(): BoardCell[][] {
  const board: BoardCell[][] = [];
  for (let r = 0; r < 15; r++) {
    const row: BoardCell[] = [];
    for (let c = 0; c < 15; c++) {
      row.push({
        row: r,
        col: c,
        tile: null,
        bonus: getBonusAt(r, c),
      });
    }
    board.push(row);
  }
  return board;
}

export function createTileBag(): ScrabbleTile[] {
  const bag: ScrabbleTile[] = [];
  for (const item of LETTER_DISTRIBUTION) {
    for (let i = 0; i < item.count; i++) {
      bag.push({
        id: `t-${item.letter}-${i}-${crypto.randomBytes(3).toString('hex')}`,
        letter: item.letter,
        points: item.points,
      });
    }
  }
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

const TOTAL_DISTRIBUTION_WEIGHT = LETTER_DISTRIBUTION.reduce((sum, item) => sum + item.count, 0);

export function getPointsForLetter(letter: string): number {
  const upper = letter.trim().toUpperCase();
  const match = LETTER_DISTRIBUTION.find((item) => item.letter === upper);
  return match ? match.points : 0;
}

export function createCustomTile(letter: string): ScrabbleTile {
  const upper = letter.trim().toUpperCase();
  const validLetter = upper === '?' || /^[A-Z]$/.test(upper) ? upper : 'E';
  return {
    id: `t-adm-${validLetter}-${crypto.randomBytes(4).toString('hex')}`,
    letter: validLetter,
    points: getPointsForLetter(validLetter),
  };
}

export function drawTiles(bag: ScrabbleTile[], count: number): ScrabbleTile[] {
  return bag.splice(0, Math.min(count, bag.length));
}

export function drawUnlimitedTiles(count: number): ScrabbleTile[] {
  const drawn: ScrabbleTile[] = [];
  for (let i = 0; i < count; i++) {
    let roll = Math.random() * TOTAL_DISTRIBUTION_WEIGHT;
    let chosen = LETTER_DISTRIBUTION[0];
    for (const item of LETTER_DISTRIBUTION) {
      roll -= item.count;
      if (roll < 0) {
        chosen = item;
        break;
      }
    }
    drawn.push({
      id: `t-inf-${chosen.letter}-${crypto.randomBytes(4).toString('hex')}`,
      letter: chosen.letter,
      points: chosen.points,
    });
  }
  return drawn;
}

function getEffectiveLetter(tile: ScrabbleTile): string {
  const ch = tile.letter === '?' ? tile.assignedLetter || 'E' : tile.letter;
  return ch.toUpperCase();
}

export interface MoveValidationResult {
  valid: boolean;
  error?: string;
  score: number;
  wordsFormed: Array<{ word: string; score: number }>;
}

export function validateAndScoreMove(
  board: BoardCell[][],
  placements: TilePlacement[]
): MoveValidationResult {
  if (!placements || placements.length === 0) {
    return { valid: false, error: 'Place at least one tile on the board.', score: 0, wordsFormed: [] };
  }

  const seenCoords = new Set<string>();
  for (const p of placements) {
    if (p.row < 0 || p.row >= 15 || p.col < 0 || p.col >= 15) {
      return { valid: false, error: 'Tile placement is outside the board.', score: 0, wordsFormed: [] };
    }
    const key = `${p.row},${p.col}`;
    if (seenCoords.has(key)) {
      return { valid: false, error: 'Two tiles cannot share the same square.', score: 0, wordsFormed: [] };
    }
    seenCoords.add(key);
    if (board[p.row][p.col].tile !== null) {
      return { valid: false, error: 'Cannot place a tile on an occupied square.', score: 0, wordsFormed: [] };
    }
    if (p.tile.letter === '?' && (!p.tile.assignedLetter || !/^[A-Za-z]$/.test(p.tile.assignedLetter))) {
      return { valid: false, error: 'Select a letter A-Z for your blank tile.', score: 0, wordsFormed: [] };
    }
  }

  const allSameRow = placements.every((p) => p.row === placements[0].row);
  const allSameCol = placements.every((p) => p.col === placements[0].col);
  if (!allSameRow && !allSameCol) {
    return {
      valid: false,
      error: 'All placed tiles must lie in a single row or column.',
      score: 0,
      wordsFormed: [],
    };
  }

  // Check if board currently has any existing tiles
  let boardHasTiles = false;
  for (let r = 0; r < 15 && !boardHasTiles; r++) {
    for (let c = 0; c < 15; c++) {
      if (board[r][c].tile !== null) {
        boardHasTiles = true;
        break;
      }
    }
  }

  if (!boardHasTiles) {
    if (placements.length < 2) {
      return { valid: false, error: 'The opening word must be at least 2 letters long.', score: 0, wordsFormed: [] };
    }
    const coversCenter = placements.some((p) => p.row === 7 && p.col === 7);
    if (!coversCenter) {
      return { valid: false, error: 'The first word must cover the center star square.', score: 0, wordsFormed: [] };
    }
  }

  // Build temporary placement map
  const placedMap = new Map<string, ScrabbleTile>();
  for (const p of placements) {
    placedMap.set(`${p.row},${p.col}`, p.tile);
  }

  const getTileAt = (r: number, c: number): { tile: ScrabbleTile; isNew: boolean; bonus: BonusType } | null => {
    if (r < 0 || r >= 15 || c < 0 || c >= 15) return null;
    const newTile = placedMap.get(`${r},${c}`);
    if (newTile) {
      return { tile: newTile, isNew: true, bonus: board[r][c].bonus };
    }
    const existing = board[r][c].tile;
    if (existing) {
      return { tile: existing, isNew: false, bonus: board[r][c].bonus };
    }
    return null;
  };

  // Verify contiguity between min and max along main axis
  if (allSameRow) {
    const row = placements[0].row;
    const minCol = Math.min(...placements.map((p) => p.col));
    const maxCol = Math.max(...placements.map((p) => p.col));
    for (let c = minCol; c <= maxCol; c++) {
      if (!getTileAt(row, c)) {
        return { valid: false, error: 'Tiles cannot have empty gaps between them.', score: 0, wordsFormed: [] };
      }
    }
  } else {
    const col = placements[0].col;
    const minRow = Math.min(...placements.map((p) => p.row));
    const maxRow = Math.max(...placements.map((p) => p.row));
    for (let r = minRow; r <= maxRow; r++) {
      if (!getTileAt(r, col)) {
        return { valid: false, error: 'Tiles cannot have empty gaps between them.', score: 0, wordsFormed: [] };
      }
    }
  }

  // If board already has tiles, at least one placed tile must touch an existing tile
  if (boardHasTiles) {
    const touchesExisting = placements.some((p) => {
      const neighbors = [
        [p.row - 1, p.col],
        [p.row + 1, p.col],
        [p.row, p.col - 1],
        [p.row, p.col + 1],
      ];
      return neighbors.some(([nr, nc]) => nr >= 0 && nr < 15 && nc >= 0 && nc < 15 && board[nr][nc].tile !== null);
    });
    if (!touchesExisting) {
      return {
        valid: false,
        error: 'New tiles must connect to existing words on the board.',
        score: 0,
        wordsFormed: [],
      };
    }
  }

  const extractWord = (startR: number, startC: number, dr: number, dc: number) => {
    let r = startR;
    let c = startC;
    while (getTileAt(r - dr, c - dc)) {
      r -= dr;
      c -= dc;
    }
    let word = '';
    let wordScore = 0;
    let wordMult = 1;
    let length = 0;

    while (true) {
      const cell = getTileAt(r, c);
      if (!cell) break;
      length++;
      word += getEffectiveLetter(cell.tile);
      let letterScore = cell.tile.points;
      if (cell.isNew) {
        if (cell.bonus === 'DL') letterScore *= 2;
        else if (cell.bonus === 'TL') letterScore *= 3;
        else if (cell.bonus === 'DW' || cell.bonus === 'STAR') wordMult *= 2;
        else if (cell.bonus === 'TW') wordMult *= 3;
      }
      wordScore += letterScore;
      r += dr;
      c += dc;
    }

    return { word, score: wordScore * wordMult, length };
  };

  const wordsFormed: Array<{ word: string; score: number }> = [];

  // Primary word direction: if 1 tile placed, check both directions; if >1, check primary + perpendiculars
  if (placements.length === 1) {
    const p = placements[0];
    const horiz = extractWord(p.row, p.col, 0, 1);
    if (horiz.length >= 2) wordsFormed.push({ word: horiz.word, score: horiz.score });
    const vert = extractWord(p.row, p.col, 1, 0);
    if (vert.length >= 2) wordsFormed.push({ word: vert.word, score: vert.score });
  } else if (allSameRow) {
    const main = extractWord(placements[0].row, placements[0].col, 0, 1);
    if (main.length >= 2) wordsFormed.push({ word: main.word, score: main.score });
    for (const p of placements) {
      const cross = extractWord(p.row, p.col, 1, 0);
      if (cross.length >= 2) wordsFormed.push({ word: cross.word, score: cross.score });
    }
  } else {
    const main = extractWord(placements[0].row, placements[0].col, 1, 0);
    if (main.length >= 2) wordsFormed.push({ word: main.word, score: main.score });
    for (const p of placements) {
      const cross = extractWord(p.row, p.col, 0, 1);
      if (cross.length >= 2) wordsFormed.push({ word: cross.word, score: cross.score });
    }
  }

  if (wordsFormed.length === 0) {
    return { valid: false, error: 'Your placement must form a word of at least 2 letters.', score: 0, wordsFormed: [] };
  }

  const invalidWords = wordsFormed.filter((w) => !isValidEnglishWord(w.word));
  if (invalidWords.length > 0) {
    return {
      valid: false,
      error: `Not recognized in English dictionary: ${invalidWords.map((w) => w.word).join(', ')}`,
      score: 0,
      wordsFormed: [],
    };
  }

  let totalScore = wordsFormed.reduce((sum, w) => sum + w.score, 0);
  if (placements.length === 7) {
    totalScore += 50; // Bingo bonus
  }

  return { valid: true, score: totalScore, wordsFormed };
}

export function applyPlacementsToBoard(
  board: BoardCell[][],
  placements: TilePlacement[],
  playerId: string,
  turnNumber: number
): void {
  for (const p of placements) {
    board[p.row][p.col].tile = {
      ...p.tile,
      assignedLetter: p.tile.letter === '?' ? (p.tile.assignedLetter || 'E').toUpperCase() : undefined,
      placedBy: playerId,
      turnNumber,
    };
  }
}

function canFormWithRack(
  word: string,
  fixedSlots: Array<string | null>,
  rackCounts: Map<string, number>,
  blankCount: number
): boolean {
  const needed = new Map<string, number>();
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    const fixed = fixedSlots[i];
    if (fixed !== null) {
      if (fixed !== ch) return false;
    } else {
      needed.set(ch, (needed.get(ch) ?? 0) + 1);
    }
  }

  let blanksLeft = blankCount;
  for (const [ch, count] of needed.entries()) {
    const have = rackCounts.get(ch) ?? 0;
    if (have < count) {
      const diff = count - have;
      if (diff > blanksLeft) return false;
      blanksLeft -= diff;
    }
  }
  return true;
}

function buildPlacementsForWord(
  word: string,
  startR: number,
  startC: number,
  dr: number,
  dc: number,
  board: BoardCell[][],
  rack: ScrabbleTile[]
): TilePlacement[] | null {
  const remaining = [...rack];
  const placements: TilePlacement[] = [];

  for (let i = 0; i < word.length; i++) {
    const r = startR + dr * i;
    const c = startC + dc * i;
    if (board[r][c].tile !== null) continue;
    const neededChar = word[i].toUpperCase();
    let idx = remaining.findIndex((t) => t.letter === neededChar);
    if (idx !== -1) {
      const [tile] = remaining.splice(idx, 1);
      placements.push({ row: r, col: c, tile });
    } else {
      idx = remaining.findIndex((t) => t.letter === '?');
      if (idx === -1) return null;
      const [blankTile] = remaining.splice(idx, 1);
      placements.push({
        row: r,
        col: c,
        tile: { ...blankTile, assignedLetter: neededChar },
      });
    }
  }
  return placements.length > 0 ? placements : null;
}

export function findBestBotMove(
  board: BoardCell[][],
  rack: ScrabbleTile[],
  difficulty: 'Casual' | 'Scholar' = 'Casual'
): { placements: TilePlacement[]; score: number; wordsFormed: Array<{ word: string; score: number }> } | null {
  const rackCounts = new Map<string, number>();
  let blankCount = 0;
  for (const t of rack) {
    if (t.letter === '?') {
      blankCount++;
    } else {
      const ch = t.letter.toLowerCase();
      rackCounts.set(ch, (rackCounts.get(ch) ?? 0) + 1);
    }
  }

  let hasTiles = false;
  const anchorLines: Array<{ r: number; c: number; dr: number; dc: number }> = [];

  for (let r = 0; r < 15; r++) {
    for (let c = 0; c < 15; c++) {
      if (board[r][c].tile !== null) {
        hasTiles = true;
        anchorLines.push({ r, c, dr: 0, dc: 1 });
        anchorLines.push({ r, c, dr: 1, dc: 0 });
      }
    }
  }

  const candidates: Array<{
    placements: TilePlacement[];
    score: number;
    wordsFormed: Array<{ word: string; score: number }>;
  }> = [];

  if (!hasTiles) {
    // First move: place across (7,7)
    for (let len = Math.min(6, rack.length); len >= 2; len--) {
      const words = getWordsOfLength(len);
      const step = Math.max(1, Math.floor(words.length / 800));
      for (let i = 0; i < words.length; i += step) {
        const w = words[i];
        const slots = new Array<string | null>(len).fill(null);
        if (canFormWithRack(w, slots, rackCounts, blankCount)) {
          const startC = Math.max(0, 7 - Math.floor(len / 2));
          const placements = buildPlacementsForWord(w, 7, startC, 0, 1, board, rack);
          if (placements) {
            const check = validateAndScoreMove(board, placements);
            if (check.valid) {
              candidates.push({ placements, score: check.score, wordsFormed: check.wordsFormed });
              if (candidates.length >= 24) break;
            }
          }
        }
      }
      if (candidates.length >= 24) break;
    }
  } else {
    // Shuffle anchorLines slightly so bot doesn't always play top-left
    for (let i = anchorLines.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [anchorLines[i], anchorLines[j]] = [anchorLines[j], anchorLines[i]];
    }

    const sampledAnchors = anchorLines.slice(0, 18);
    for (const anchor of sampledAnchors) {
      for (let len = 2; len <= 6; len++) {
        const words = getWordsOfLength(len);
        const step = Math.max(1, Math.floor(words.length / 450));
        for (let offset = 0; offset < len; offset++) {
          const startR = anchor.r - anchor.dr * offset;
          const startC = anchor.c - anchor.dc * offset;
          const endR = startR + anchor.dr * (len - 1);
          const endC = startC + anchor.dc * (len - 1);
          if (startR < 0 || startC < 0 || endR >= 15 || endC >= 15) continue;

          // Ensure square just before and after word are empty
          const beforeR = startR - anchor.dr;
          const beforeC = startC - anchor.dc;
          const afterR = endR + anchor.dr;
          const afterC = endC + anchor.dc;
          if (beforeR >= 0 && beforeC >= 0 && board[beforeR][beforeC].tile !== null) continue;
          if (afterR < 15 && afterC < 15 && board[afterR][afterC].tile !== null) continue;

          const slots: Array<string | null> = [];
          let emptyCount = 0;
          for (let k = 0; k < len; k++) {
            const cellTile = board[startR + anchor.dr * k][startC + anchor.dc * k].tile;
            if (cellTile) {
              slots.push((cellTile.assignedLetter || cellTile.letter).toLowerCase());
            } else {
              slots.push(null);
              emptyCount++;
            }
          }
          if (emptyCount === 0 || emptyCount > rack.length) continue;

          for (let idx = 0; idx < words.length; idx += step) {
            const w = words[idx];
            if (!canFormWithRack(w, slots, rackCounts, blankCount)) continue;
            const placements = buildPlacementsForWord(w, startR, startC, anchor.dr, anchor.dc, board, rack);
            if (!placements) continue;
            const check = validateAndScoreMove(board, placements);
            if (check.valid) {
              candidates.push({ placements, score: check.score, wordsFormed: check.wordsFormed });
              if (candidates.length >= 28) break;
            }
          }
          if (candidates.length >= 28) break;
        }
        if (candidates.length >= 28) break;
      }
      if (candidates.length >= 28) break;
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  if (difficulty === 'Scholar') {
    return candidates[0];
  }
  const midIdx = Math.min(candidates.length - 1, Math.floor(candidates.length / 2));
  return candidates[midIdx];
}
