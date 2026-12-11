import crypto from 'crypto';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type {
  DifficultyLevel,
  GlobalEventRecord,
  QuizQuestion,
  QuizRecord,
} from './types.ts';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'lexicon.db');
export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS teachers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admins (
    id TEXT PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL,
    teacher_name TEXT NOT NULL,
    name TEXT NOT NULL,
    logo_text TEXT NOT NULL,
    logo_color TEXT NOT NULL DEFAULT 'blue',
    logo_icon TEXT NOT NULL DEFAULT 'book',
    join_code TEXT UNIQUE NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS class_members (
    class_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (class_id, student_id)
  );

  CREATE TABLE IF NOT EXISTS assignments (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL,
    teacher_id TEXT NOT NULL,
    title TEXT NOT NULL,
    kind TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    target_word_count INTEGER NOT NULL DEFAULT 120,
    target_secret_word TEXT NOT NULL DEFAULT '',
    quiz_id TEXT NOT NULL DEFAULT '',
    pack_id TEXT NOT NULL DEFAULT '',
    due_date TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS submissions (
    id TEXT PRIMARY KEY,
    assignment_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    essay_text TEXT NOT NULL DEFAULT '',
    word_count INTEGER NOT NULL DEFAULT 0,
    puzzle_score INTEGER NOT NULL DEFAULT 0,
    puzzle_summary TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'submitted',
    grade TEXT NOT NULL DEFAULT '',
    teacher_feedback TEXT NOT NULL DEFAULT '',
    submitted_at INTEGER NOT NULL,
    UNIQUE (assignment_id, student_id)
  );

  CREATE TABLE IF NOT EXISTS quizzes (
    id TEXT PRIMARY KEY,
    teacher_id TEXT,
    author_name TEXT NOT NULL,
    title TEXT NOT NULL,
    topic TEXT NOT NULL,
    difficulty TEXT NOT NULL,
    context_passage TEXT NOT NULL DEFAULT '',
    questions_json TEXT NOT NULL,
    is_public INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS word_embeddings (
    word TEXT PRIMARY KEY,
    vector_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS word_packs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    source_type TEXT NOT NULL,
    source_text TEXT NOT NULL DEFAULT '',
    author_name TEXT NOT NULL,
    items_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    mode TEXT NOT NULL,
    room_code TEXT NOT NULL,
    host_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'live',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    channel_type TEXT NOT NULL,
    class_id TEXT NOT NULL DEFAULT '',
    sender_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL,
    recipient_id TEXT NOT NULL DEFAULT '',
    recipient_name TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    is_broadcast INTEGER NOT NULL DEFAULT 0,
    broadcast_color TEXT NOT NULL DEFAULT '#B91C1C',
    broadcast_font_size TEXT NOT NULL DEFAULT 'md',
    broadcast_duration_sec INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
`);

try {
  db.exec(`ALTER TABLE teachers ADD COLUMN status TEXT NOT NULL DEFAULT 'active'`);
} catch {
  // Column already exists
}

try {
  db.exec(`ALTER TABLE messages ADD COLUMN is_broadcast INTEGER NOT NULL DEFAULT 0`);
} catch {
  // Column already exists
}

try {
  db.exec(`ALTER TABLE messages ADD COLUMN broadcast_color TEXT NOT NULL DEFAULT '#B91C1C'`);
} catch {
  // Column already exists
}

try {
  db.exec(`ALTER TABLE messages ADD COLUMN broadcast_font_size TEXT NOT NULL DEFAULT 'md'`);
} catch {
  // Column already exists
}

try {
  db.exec(`ALTER TABLE messages ADD COLUMN broadcast_duration_sec INTEGER NOT NULL DEFAULT 0`);
} catch {
  // Column already exists
}

try {
  db.exec(`ALTER TABLE messages ADD COLUMN expires_at INTEGER NOT NULL DEFAULT 0`);
} catch {
  // Column already exists
}

db.exec(`
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

export function getOrCreateSessionSecret(): string {
  if (process.env.SESSION_SECRET) {
    return process.env.SESSION_SECRET;
  }
  const existing = db
    .prepare(`SELECT value FROM app_meta WHERE key = 'session_secret'`)
    .get() as { value: string } | undefined;
  if (existing?.value) {
    return existing.value;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare(`INSERT OR IGNORE INTO app_meta (key, value) VALUES ('session_secret', ?)`).run(generated);
  const saved = db
    .prepare(`SELECT value FROM app_meta WHERE key = 'session_secret'`)
    .get() as { value: string } | undefined;
  return saved?.value || generated;
}

function seedStarterQuizzes() {
  const countRow = db.prepare('SELECT COUNT(*) as count FROM quizzes').get() as { count: number };
  if (countRow.count > 0) return;

  const starters: Array<{
    id: string;
    authorName: string;
    title: string;
    topic: string;
    difficulty: DifficultyLevel;
    contextPassage: string;
    questions: QuizQuestion[];
  }> = [
    {
      id: 'quiz-starter-printing',
      authorName: 'Lexicon Editorial',
      title: 'The Dawn of Movable Type',
      topic: 'Reading Comprehension',
      difficulty: 'Intermediate',
      contextPassage:
        'Before the mid-fifteenth century, books in Europe were copied painstakingly by hand, often taking months to complete a single volume. When Johannes Gutenberg refined metal movable type in Mainz around 1450, he combined an oil-based ink, durable alloy letters, and a modified wooden screw press. Within fifty years, more than twenty million volumes circulated across the continent, lowering the cost of literacy and accelerating the exchange of scientific and literary ideas.',
      questions: [
        {
          id: 'q-print-1',
          prompt: 'Why were books rare and expensive in Europe before 1450?',
          options: [
            'Paper had not yet been introduced to the continent',
            'Each volume had to be copied individually by hand',
            'Monasteries prohibited reading outside universities',
            'Metal presses were strictly reserved for government decrees',
          ],
          correctIndex: 1,
          explanation: 'The passage notes that books were copied by hand, taking months per volume.',
          timeLimitSec: 25,
        },
        {
          id: 'q-print-2',
          prompt: 'Which combination of innovations did Gutenberg bring together?',
          options: [
            'Water-based ink, clay blocks, and steam rollers',
            'Oil-based ink, alloy letters, and a wooden screw press',
            'Charcoal ink, parchment scrolls, and copper plates',
            'Plant dyes, carved woodblocks, and iron cylinders',
          ],
          correctIndex: 1,
          explanation: 'Gutenberg combined oil-based ink, alloy letters, and a modified wooden screw press.',
          timeLimitSec: 25,
        },
        {
          id: 'q-print-3',
          prompt: 'In this passage, the word "painstakingly" most closely means:',
          options: [
            'With great care and thorough effort',
            'Without permission from authorities',
            'At a reckless and hurried pace',
            'In complete silence and secrecy',
          ],
          correctIndex: 0,
          explanation: '"Painstakingly" describes careful, diligent effort over a long period of time.',
          timeLimitSec: 25,
        },
      ],
    },
    {
      id: 'quiz-starter-idioms',
      authorName: 'Lexicon Editorial',
      title: 'Everyday English Idioms',
      topic: 'Idioms & Expressions',
      difficulty: 'Beginner',
      contextPassage: '',
      questions: [
        {
          id: 'q-idiom-1',
          prompt: 'If a colleague says "let us call it a day," what are they suggesting?',
          options: [
            'Schedule a meeting for tomorrow morning',
            'Stop working on the current task for now',
            'Celebrate an unexpected holiday',
            'Name a new project after a date',
          ],
          correctIndex: 1,
          explanation: '"Call it a day" means to finish work or stop an activity for the rest of the day.',
          timeLimitSec: 20,
        },
        {
          id: 'q-idiom-2',
          prompt: 'What does it mean to "hit the nail on the head"?',
          options: [
            'Make a costly repair mistake',
            'State the exact truth or core of an issue',
            'Repeat an argument too forcefully',
            'Finish carpentry ahead of schedule',
          ],
          correctIndex: 1,
          explanation: '"Hit the nail on the head" means to identify something with complete accuracy.',
          timeLimitSec: 20,
        },
        {
          id: 'q-idiom-3',
          prompt: 'Someone who is "sitting on the fence" about a decision is:',
          options: [
            'Refusing to leave a property',
            'Feeling confident about both choices',
            'Undecided and avoiding taking a side',
            'Eager to take immediate action',
          ],
          correctIndex: 2,
          explanation: '"On the fence" describes neutrality or hesitation between options.',
          timeLimitSec: 20,
        },
      ],
    },
    {
      id: 'quiz-starter-vocab',
      authorName: 'Lexicon Editorial',
      title: 'Precision in Academic Vocabulary',
      topic: 'Vocabulary & Tone',
      difficulty: 'Advanced',
      contextPassage:
        'An eloquent speaker does not rely on ornate phrasing alone; rather, lucidity comes from choosing the exact word whose connotation matches the audience and argument.',
      questions: [
        {
          id: 'q-vocab-1',
          prompt: 'Which word best completes the sentence: "Her explanation was remarkably ______, allowing every student to follow without confusion."',
          options: ['ambiguous', 'lucid', 'taciturn', 'ephemeral'],
          correctIndex: 1,
          explanation: '"Lucid" means clear, easy to understand, and transparently expressed.',
          timeLimitSec: 25,
        },
        {
          id: 'q-vocab-2',
          prompt: 'Which adjective describes something short-lived or lasting only a brief time?',
          options: ['perennial', 'ephemeral', 'ubiquitous', 'immutable'],
          correctIndex: 1,
          explanation: '"Ephemeral" describes things that last for a very short time.',
          timeLimitSec: 25,
        },
      ],
    },
  ];

  const insert = db.prepare(`
    INSERT INTO quizzes (id, teacher_id, author_name, title, topic, difficulty, context_passage, questions_json, is_public, created_at)
    VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  const now = Date.now();
  const tx = db.transaction(() => {
    for (const q of starters) {
      insert.run(
        q.id,
        q.authorName,
        q.title,
        q.topic,
        q.difficulty,
        q.contextPassage,
        JSON.stringify(q.questions),
        now
      );
    }
  });
  tx();
}

seedStarterQuizzes();

export function rowToQuiz(row: Record<string, unknown>): QuizRecord {
  return {
    id: String(row.id),
    teacherId: row.teacher_id ? String(row.teacher_id) : null,
    authorName: String(row.author_name),
    title: String(row.title),
    topic: String(row.topic),
    difficulty: String(row.difficulty) as DifficultyLevel,
    contextPassage: String(row.context_passage ?? ''),
    questions: JSON.parse(String(row.questions_json)) as QuizQuestion[],
    isPublic: Boolean(row.is_public),
    createdAt: Number(row.created_at),
  };
}

export function rowToEvent(row: Record<string, unknown>): GlobalEventRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ''),
    mode: String(row.mode) as GlobalEventRecord['mode'],
    roomCode: String(row.room_code),
    hostName: String(row.host_name),
    status: String(row.status) as 'live' | 'ended',
    createdAt: Number(row.created_at),
  };
}
