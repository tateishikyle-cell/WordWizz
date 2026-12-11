export type NavTab =
  | 'overview'
  | 'contexto'
  | 'scrabble'
  | 'wordshake'
  | 'quizzes'
  | 'classes'
  | 'my-classes'
  | 'assignments'
  | 'messages'
  | 'teacher';

export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'student' | 'teacher' | 'admin';
  status?: 'active' | 'suspended';
}

export interface TeacherAdminRow {
  id: string;
  name: string;
  email: string;
  status: 'active' | 'suspended';
  createdAt: number;
  quizCount: number;
}

export interface ClassRecord {
  id: string;
  teacherId: string;
  teacherName: string;
  name: string;
  logoText: string;
  logoColor: 'blue' | 'amber' | 'coral' | 'emerald' | 'violet';
  logoIcon: string;
  joinCode: string;
  description: string;
  memberCount: number;
  joined?: boolean;
  createdAt: number;
}

export interface TeacherDirectoryEntry {
  id: string;
  name: string;
  classes: ClassRecord[];
}

export interface SubmissionRecord {
  id: string;
  assignmentId: string;
  studentId: string;
  studentName: string;
  essayText: string;
  wordCount: number;
  puzzleScore: number;
  puzzleSummary: string;
  status: 'submitted' | 'graded';
  grade: string;
  teacherFeedback: string;
  submittedAt: number;
}

export interface AssignmentRecord {
  id: string;
  classId: string;
  className?: string;
  logoText?: string;
  logoColor?: string;
  teacherId: string;
  title: string;
  kind: 'essay' | 'contexto' | 'quiz';
  instructions: string;
  targetWordCount: number;
  targetSecretWord: string;
  quizId: string;
  dueDate: string;
  createdAt: number;
  mySubmission?: SubmissionRecord | null;
}

export interface MessageRecord {
  id: string;
  channelType: 'class' | 'dm' | 'site';
  classId: string;
  senderId: string;
  senderName: string;
  senderRole: 'student' | 'teacher' | 'admin';
  recipientId: string;
  recipientName: string;
  body: string;
  isBroadcast?: boolean;
  broadcastColor?: string;
  broadcastFontSize?: 'sm' | 'md' | 'lg' | 'xl';
  broadcastDurationSec?: number;
  expiresAt?: number;
  createdAt: number;
}

export interface MessageThread {
  id: string;
  channelType: 'class' | 'dm' | 'site';
  title: string;
  subtitle: string;
  classId?: string;
  logoText?: string;
  logoColor?: string;
  peerId?: string;
  peerRole?: 'student' | 'teacher' | 'admin';
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  timeLimitSec?: number;
}

export interface QuizRecord {
  id: string;
  teacherId: string | null;
  authorName: string;
  title: string;
  topic: string;
  difficulty: DifficultyLevel;
  contextPassage: string;
  questions: QuizQuestion[];
  isPublic: boolean;
  createdAt: number;
}

export interface GlobalEventRecord {
  id: string;
  title: string;
  description: string;
  mode: 'quiz' | 'contexto' | 'scrabble';
  roomCode: string;
  hostName: string;
  status: 'live' | 'ended';
  playerCount?: number;
  roomActive?: boolean;
  createdAt: number;
}

export interface ContextoGuess {
  word: string;
  rank: number;
  tier: 'Exact' | 'Very Close' | 'Warm' | 'Distant';
  isHint?: boolean;
}

export interface ScrabbleTile {
  id: string;
  letter: string;
  points: number;
  assignedLetter?: string;
}

export type BonusType = 'TW' | 'DW' | 'TL' | 'DL' | 'STAR' | null;

export interface BoardCell {
  row: number;
  col: number;
  tile: (ScrabbleTile & { placedBy?: string; turnNumber?: number }) | null;
  bonus: BonusType;
}

export interface TilePlacement {
  row: number;
  col: number;
  tile: ScrabbleTile;
}

export interface RoomParticipantView {
  id: string;
  name: string;
  isHost: boolean;
  connected: boolean;
  score: number;
  wins?: number;
  teamId?: string | null;
  matchId?: string | null;
  bestRank: number | null;
  guessCount: number;
  solved: boolean;
  lastTier: string | null;
  rackCount: number;
  answeredCurrent: boolean;
  lastAnswerCorrect: boolean | null;
  lastPointsEarned: number;
}

export interface ScrabbleTeamDefinition {
  id: string;
  name: string;
  color: 'crimson' | 'evergreen' | 'gold' | 'ice';
}

export interface TeamPlayerLeaderboardRow {
  playerId: string;
  name: string;
  teamId: string | null;
  teamName: string;
  teamColor: ScrabbleTeamDefinition['color'];
  score: number;
  wins: number;
  matchLabel: string;
  matchStatus: 'LOBBY' | 'PLAYING' | 'FINISHED' | 'WAITING';
  isBotOpponent: boolean;
  connected: boolean;
}

export interface TeamLeaderboardRow {
  teamId: string;
  name: string;
  color: ScrabbleTeamDefinition['color'];
  totalScore: number;
  wins: number;
  memberCount: number;
  activeMatches: number;
}

export interface ScrabbleSubMatchSummary {
  id: string;
  label: string;
  status: 'PLAYING' | 'FINISHED';
  isBotMatch: boolean;
  currentTurnName: string;
  turnNumber: number;
  bagCount: number;
  unlimitedBag?: boolean;
  winnerName: string | null;
  players: Array<{
    id: string;
    name: string;
    teamId: string | null;
    teamName: string;
    matchScore: number;
    isBot: boolean;
  }>;
  board?: BoardCell[][];
  moveLog?: Array<{
    playerId: string;
    playerName: string;
    type: 'play' | 'swap' | 'pass' | 'leave';
    words: string[];
    score: number;
    turnNumber: number;
  }>;
}

export interface ResetVoteSummary {
  voteCount: number;
  totalVoters: number;
  requiredVotes: number;
  percent: number;
  myVote: boolean;
  voterNames: string[];
}

export interface ScrabbleTeamView {
  status: 'LOBBY' | 'PLAYING' | 'FINISHED';
  roundNumber: number;
  resetVote?: ResetVoteSummary;
  teams: ScrabbleTeamDefinition[];
  playerLeaderboard: TeamPlayerLeaderboardRow[];
  teamLeaderboard: TeamLeaderboardRow[];
  matches: ScrabbleSubMatchSummary[];
  myMatch: {
    id: string;
    label: string;
    status: 'PLAYING' | 'FINISHED';
    isBotMatch: boolean;
    board: BoardCell[][];
    bagCount: number;
    unlimitedBag?: boolean;
    turnOrder: string[];
    currentTurnPlayerId: string | null;
    turnNumber: number;
    myRack: ScrabbleTile[];
    players: Array<{
      id: string;
      name: string;
      teamName: string;
      teamColor: ScrabbleTeamDefinition['color'];
      matchScore: number;
      rackCount: number;
      isBot: boolean;
    }>;
    moveLog: Array<{
      playerId: string;
      playerName: string;
      type: 'play' | 'swap' | 'pass' | 'leave';
      words: string[];
      score: number;
      turnNumber: number;
    }>;
    winnerName: string | null;
  } | null;
}

export interface RoomSnapshot {
  code: string;
  mode: 'contexto' | 'scrabble' | 'quiz' | 'wordshake';
  scrabbleVariant?: 'normal' | 'team';
  title: string;
  hostId: string;
  myPlayerId: string;
  participants: RoomParticipantView[];
  contexto?: {
    tier: 'Everyday' | 'Academic' | 'Literary';
    roundNumber: number;
    myGuesses: ContextoGuess[];
    revealedWord: string | null;
  };
  scrabble?: {
    status: 'LOBBY' | 'PLAYING' | 'FINISHED';
    board: BoardCell[][];
    bagCount: number;
    turnOrder: string[];
    currentTurnPlayerId: string | null;
    turnNumber: number;
    myRack: ScrabbleTile[];
    moveLog: Array<{
      playerId: string;
      playerName: string;
      type: 'play' | 'swap' | 'pass' | 'leave';
      words: string[];
      score: number;
      turnNumber: number;
    }>;
    winnerName: string | null;
    resetVote?: ResetVoteSummary;
  };
  scrabbleTeam?: ScrabbleTeamView;
  wordshake?: {
    status: 'LOBBY' | 'PLAYING' | 'FINISHED';
    grid: string[];
    roundNumber: number;
    durationSec: number;
    endsAt: number | null;
    myWords: Array<{ word: string; points: number }>;
  };
  quiz?: {
    quizTitle: string;
    topic: string;
    difficulty: DifficultyLevel;
    contextPassage: string;
    phase: 'LOBBY' | 'QUESTION' | 'REVEAL' | 'FINISHED';
    questionIndex: number;
    totalQuestions: number;
    questionEndsAt: number | null;
    currentQuestion: {
      id: string;
      prompt: string;
      options: string[];
      timeLimitSec: number;
      correctIndex?: number;
      explanation?: string;
    } | null;
    mySelectedOption: number | null;
  };
}

export interface ActiveRoomSession {
  code: string;
  playerId: string;
  playerToken: string;
  initialState: RoomSnapshot;
}
