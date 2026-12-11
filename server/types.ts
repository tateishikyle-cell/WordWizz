export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced';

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

export interface GlobalEventRecord {
  id: string;
  title: string;
  description: string;
  mode: 'quiz' | 'contexto' | 'scrabble';
  roomCode: string;
  hostName: string;
  status: 'live' | 'ended';
  createdAt: number;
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
