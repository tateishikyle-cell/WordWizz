import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { db, rowToEvent, rowToQuiz } from './server/db.ts';
import {
  extractAuthUser,
  hashPassword,
  requireAdmin,
  requireStudent,
  requireTeacher,
  signAuthToken,
  verifyAdminAccessCode,
  verifyPassword,
  verifyTeacherAccessCode,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { isValidEnglishWord, pickRandomContextoWord } from './server/dictionary.ts';
import { lookupBookContextOnWeb } from './server/bookSearch.ts';
import { pickContextoHintWord, scoreContextoGuess } from './server/contextoEngine.ts';
import {
  canBuildWordFromGrid,
  generateWordshakeGrid,
  scoreWordshakeWord,
} from './server/wordshakeEngine.ts';
import {
  adminPickScrabbleLetter,
  attachSocketToRoom,
  buildRoomSnapshot,
  createRoom,
  detachSocket,
  getRoom,
  handleRoomMessage,
  joinRoom,
  removeParticipantFromRoom,
  type GameRoom,
  type RoomMode,
} from './server/rooms.ts';
import {
  applyPlacementsToBoard,
  createCustomTile,
  createEmptyBoard,
  createTileBag,
  drawTiles,
  findBestBotMove,
  validateAndScoreMove,
} from './server/scrabbleEngine.ts';
import type {
  BoardCell,
  DifficultyLevel,
  QuizQuestion,
  ScrabbleTile,
  TilePlacement,
} from './server/types.ts';

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(extractAuthUser);

// --- TEACHER, STUDENT & ADMIN AUTH ROUTES ---

app.post('/api/auth/teacher-code', (req, res) => {
  const code = String(req.body?.code ?? '').trim();
  const name = String(req.body?.name ?? '').trim();
  const email = String(req.body?.email ?? '').trim().toLowerCase();

  if (!verifyTeacherAccessCode(code)) {
    res.status(401).json({ error: 'Invalid teacher password.' });
    return;
  }
  if (name.length < 2 || name.length > 60) {
    res.status(400).json({ error: 'Enter your teacher name (2–60 characters).' });
    return;
  }

  const slug = name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'teacher';
  const normalizedEmail =
    email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : `${slug}@lexicon.edu`;

  const existing = db
    .prepare('SELECT id, name, email, status FROM teachers WHERE LOWER(name) = LOWER(?) OR email = ?')
    .get(name, normalizedEmail) as { id: string; name: string; email: string; status: string } | undefined;

  if (existing) {
    if (existing.status === 'suspended') {
      res.status(403).json({ error: 'This teacher account is currently suspended by an administrator.' });
      return;
    }
    const user = { id: existing.id, name: existing.name, email: existing.email, role: 'teacher' as const };
    res.json({ user, token: signAuthToken(user) });
    return;
  }

  const id = `tch-${crypto.randomBytes(8).toString('hex')}`;
  const { hash, salt } = hashPassword(crypto.randomBytes(16).toString('hex'));
  db.prepare(
    `INSERT INTO teachers (id, name, email, password_hash, salt, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'active', ?)`
  ).run(id, name, normalizedEmail, hash, salt, Date.now());

  const user = { id, name, email: normalizedEmail, role: 'teacher' as const };
  res.json({ user, token: signAuthToken(user) });
});

app.post('/api/auth/register', (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const code = String(req.body?.code ?? '').trim();

  if (!verifyTeacherAccessCode(code)) {
    res.status(401).json({ error: 'Teacher password is required to create a teacher account.' });
    return;
  }
  if (name.length < 2 || name.length > 60) {
    res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
    return;
  }

  const slug = name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'teacher';
  const normalizedEmail =
    email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : `${slug}@lexicon.edu`;

  const existing = db
    .prepare('SELECT id FROM teachers WHERE email = ? OR LOWER(name) = LOWER(?)')
    .get(normalizedEmail, name);
  if (existing) {
    res.status(409).json({ error: 'A teacher account with this name or email already exists.' });
    return;
  }

  const id = `tch-${crypto.randomBytes(8).toString('hex')}`;
  const { hash, salt } = hashPassword(password.length >= 4 ? password : crypto.randomBytes(12).toString('hex'));
  db.prepare(
    `INSERT INTO teachers (id, name, email, password_hash, salt, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'active', ?)`
  ).run(id, name, normalizedEmail, hash, salt, Date.now());

  const user = { id, name, email: normalizedEmail, role: 'teacher' as const };
  res.json({ user, token: signAuthToken(user) });
});

app.post('/api/auth/login', (req, res) => {
  const identifier = String(req.body?.email ?? req.body?.name ?? '').trim();
  const password = String(req.body?.password ?? '');

  const row = db
    .prepare(
      'SELECT id, name, email, password_hash, salt, status FROM teachers WHERE email = ? OR LOWER(name) = LOWER(?)'
    )
    .get(identifier.toLowerCase(), identifier) as
    | { id: string; name: string; email: string; password_hash: string; salt: string; status: string }
    | undefined;

  if (!row) {
    res.status(401).json({ error: 'Teacher account not found.' });
    return;
  }
  if (row.status === 'suspended') {
    res.status(403).json({ error: 'This teacher account is currently suspended.' });
    return;
  }
  if (!verifyTeacherAccessCode(password) && !verifyPassword(password, row.password_hash, row.salt)) {
    res.status(401).json({ error: 'Invalid teacher password.' });
    return;
  }

  const user = { id: row.id, name: row.name, email: row.email, role: 'teacher' as const };
  res.json({ user, token: signAuthToken(user) });
});

app.post('/api/auth/admin-login', (req, res) => {
  const code = String(req.body?.code ?? req.body?.password ?? '').trim();
  const name = String(req.body?.name ?? '').trim().slice(0, 60);
  if (name.length < 2) {
    res.status(400).json({ error: 'Enter your name (2–60 characters) for the admin account.' });
    return;
  }
  if (!verifyAdminAccessCode(code)) {
    res.status(401).json({ error: 'Invalid admin password.' });
    return;
  }

  let existing = db
    .prepare('SELECT id, name FROM admins WHERE LOWER(name) = LOWER(?)')
    .get(name) as { id: string; name: string } | undefined;

  if (!existing) {
    const id = `adm-${crypto.randomBytes(6).toString('hex')}`;
    db.prepare('INSERT INTO admins (id, name, created_at) VALUES (?, ?, ?)').run(id, name, Date.now());
    existing = { id, name };
  }

  const user = {
    id: existing.id,
    name: existing.name,
    email: `${existing.name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'admin'}@admin.lexicon`,
    role: 'admin' as const,
  };
  res.json({ user, token: signAuthToken(user) });
});

app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser ?? null });
});

// --- STUDENT ACCOUNT AUTH ROUTES (NAME + OWN PASSWORD) ---

app.post('/api/auth/student-register', (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const rawEmail = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (name.length < 2 || name.length > 60) {
    res.status(400).json({ error: 'Enter your name (2–60 characters).' });
    return;
  }
  if (password.length < 4) {
    res.status(400).json({ error: 'Create a password of at least 4 characters.' });
    return;
  }

  const existingByName = db
    .prepare('SELECT id FROM students WHERE LOWER(name) = LOWER(?)')
    .get(name);
  if (existingByName) {
    res.status(409).json({ error: 'A student account with that name already exists. Try Student Login.' });
    return;
  }

  const slug = name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'student';
  const email =
    rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
      ? rawEmail
      : `${slug}-${crypto.randomBytes(3).toString('hex')}@student.lexicon`;

  const existingByEmail = db.prepare('SELECT id FROM students WHERE email = ?').get(email);
  if (existingByEmail) {
    res.status(409).json({ error: 'A student account with this email already exists.' });
    return;
  }

  const id = `stu-${crypto.randomBytes(8).toString('hex')}`;
  const { hash, salt } = hashPassword(password);
  db.prepare(
    `INSERT INTO students (id, name, email, password_hash, salt, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, name, email, hash, salt, Date.now());

  const user = { id, name, email, role: 'student' as const };
  res.status(201).json({ user, token: signAuthToken(user) });
});

app.post('/api/auth/student-login', (req, res) => {
  const identifier = String(req.body?.name ?? req.body?.email ?? '').trim();
  const password = String(req.body?.password ?? '');

  const row = db
    .prepare(
      'SELECT id, name, email, password_hash, salt FROM students WHERE LOWER(name) = LOWER(?) OR email = ?'
    )
    .get(identifier, identifier.toLowerCase()) as
    | { id: string; name: string; email: string; password_hash: string; salt: string }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash, row.salt)) {
    res.status(401).json({ error: 'Invalid student name or password.' });
    return;
  }

  const user = { id: row.id, name: row.name, email: row.email, role: 'student' as const };
  res.json({ user, token: signAuthToken(user) });
});

// --- TEACHER DIRECTORY & CLASSES (TEACHERS ONLY, NEVER ADMINS) ---

app.get('/api/directory/teachers', (req: AuthenticatedRequest, res) => {
  const memberId =
    req.authUser?.role === 'student' || req.authUser?.role === 'admin' ? req.authUser.id : null;
  const teacherRows = db
    .prepare(
      `SELECT id, name, email, created_at
       FROM teachers
       WHERE status = 'active'
       ORDER BY name ASC`
    )
    .all() as Array<{ id: string; name: string; email: string; created_at: number }>;

  const classRows = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM class_members cm WHERE cm.class_id = c.id) as member_count
       FROM classes c
       ORDER BY c.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const joinedSet = new Set<string>();
  if (memberId) {
    const memberships = db
      .prepare('SELECT class_id FROM class_members WHERE student_id = ?')
      .all(memberId) as Array<{ class_id: string }>;
    for (const m of memberships) joinedSet.add(m.class_id);
  }

  const classes = classRows.map((c) => ({
    id: String(c.id),
    teacherId: String(c.teacher_id),
    teacherName: String(c.teacher_name),
    name: String(c.name),
    logoText: String(c.logo_text),
    logoColor: String(c.logo_color),
    logoIcon: String(c.logo_icon),
    joinCode: String(c.join_code),
    description: String(c.description ?? ''),
    memberCount: Number(c.member_count ?? 0),
    joined: joinedSet.has(String(c.id)) || (memberId !== null && String(c.teacher_id) === memberId),
    createdAt: Number(c.created_at),
  }));

  res.json({
    teachers: teacherRows.map((t) => ({
      id: t.id,
      name: t.name,
      classes: classes.filter((c) => c.teacherId === t.id),
    })),
    classes,
  });
});

app.post('/api/classes', requireTeacher, (req: AuthenticatedRequest, res) => {
  const name = String(req.body?.name ?? '').trim().slice(0, 60);
  const logoText = String(req.body?.logoText ?? '').trim().toUpperCase().slice(0, 6) || 'ENG';
  const logoColor = ['blue', 'amber', 'coral', 'emerald', 'violet'].includes(String(req.body?.logoColor))
    ? String(req.body?.logoColor)
    : 'blue';
  const logoIcon = ['book', 'quill', 'compass', 'award', 'sparkles'].includes(String(req.body?.logoIcon))
    ? String(req.body?.logoIcon)
    : 'book';
  const description = String(req.body?.description ?? '').trim().slice(0, 200);

  if (name.length < 2) {
    res.status(400).json({ error: 'Class name must be at least 2 characters.' });
    return;
  }

  const id = `cls-${crypto.randomBytes(6).toString('hex')}`;
  const joinCode = `${logoText.replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'CLS'}${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;
  const createdAt = Date.now();
  const teacherId = req.authUser!.id;
  const teacherName = req.authUser!.name;

  db.prepare(
    `INSERT INTO classes (id, teacher_id, teacher_name, name, logo_text, logo_color, logo_icon, join_code, description, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, teacherId, teacherName, name, logoText, logoColor, logoIcon, joinCode, description, createdAt);

  res.status(201).json({
    classRecord: {
      id,
      teacherId,
      teacherName,
      name,
      logoText,
      logoColor,
      logoIcon,
      joinCode,
      description,
      memberCount: 0,
      joined: false,
      createdAt,
    },
  });
});

app.post('/api/classes/join', (req: AuthenticatedRequest, res) => {
  if (!req.authUser || (req.authUser.role !== 'student' && req.authUser.role !== 'admin')) {
    res.status(401).json({ error: 'Sign in with a student or admin account to join a class.' });
    return;
  }
  const classId = req.body?.classId ? String(req.body.classId) : null;
  const joinCode = req.body?.joinCode ? String(req.body.joinCode).trim().toUpperCase() : null;

  const row = classId
    ? (db.prepare('SELECT id, name FROM classes WHERE id = ?').get(classId) as { id: string; name: string } | undefined)
    : joinCode
      ? (db.prepare('SELECT id, name FROM classes WHERE join_code = ?').get(joinCode) as
          | { id: string; name: string }
          | undefined)
      : undefined;

  if (!row) {
    res.status(404).json({ error: 'Class not found. Check the class code and try again.' });
    return;
  }

  db.prepare(
    `INSERT OR IGNORE INTO class_members (class_id, student_id, student_name, joined_at)
     VALUES (?, ?, ?, ?)`
  ).run(row.id, req.authUser.id, req.authUser.name, Date.now());

  res.json({ joined: true, classId: row.id, className: row.name });
});

function deleteClassCascade(classId: string) {
  const tx = db.transaction(() => {
    db.prepare(
      `DELETE FROM submissions
       WHERE assignment_id IN (SELECT id FROM assignments WHERE class_id = ?)`
    ).run(classId);
    db.prepare('DELETE FROM assignments WHERE class_id = ?').run(classId);
    db.prepare('DELETE FROM class_members WHERE class_id = ?').run(classId);
    db.prepare(`DELETE FROM messages WHERE channel_type = 'class' AND class_id = ?`).run(classId);
    db.prepare('DELETE FROM classes WHERE id = ?').run(classId);
  });
  tx();
}

app.delete('/api/classes/:classId', requireTeacher, (req: AuthenticatedRequest, res) => {
  const classId = String(req.params.classId);
  const classRow = db.prepare('SELECT id, teacher_id FROM classes WHERE id = ?').get(classId) as
    | { id: string; teacher_id: string }
    | undefined;
  if (!classRow) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }
  if (req.authUser!.role !== 'admin' && classRow.teacher_id !== req.authUser!.id) {
    res.status(403).json({ error: 'Only an admin or the class teacher can delete this class.' });
    return;
  }
  deleteClassCascade(classRow.id);
  res.json({ deleted: true, classId: classRow.id });
});

app.get('/api/admin/classes', requireAdmin, (req: AuthenticatedRequest, res) => {
  const adminId = req.authUser!.id;
  const rows = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM class_members cm WHERE cm.class_id = c.id) as member_count,
              (SELECT COUNT(*) FROM assignments a WHERE a.class_id = c.id) as assignment_count,
              EXISTS(SELECT 1 FROM class_members cm2 WHERE cm2.class_id = c.id AND cm2.student_id = ?) as admin_joined
       FROM classes c
       ORDER BY c.created_at DESC`
    )
    .all(adminId) as Array<Record<string, unknown>>;

  res.json({
    classes: rows.map((c) => ({
      id: String(c.id),
      teacherId: String(c.teacher_id),
      teacherName: String(c.teacher_name),
      name: String(c.name),
      logoText: String(c.logo_text),
      logoColor: String(c.logo_color),
      logoIcon: String(c.logo_icon),
      joinCode: String(c.join_code),
      description: String(c.description ?? ''),
      memberCount: Number(c.member_count ?? 0),
      assignmentCount: Number(c.assignment_count ?? 0),
      joined: Boolean(c.admin_joined) || String(c.teacher_id) === adminId,
      createdAt: Number(c.created_at),
    })),
  });
});

app.delete('/api/admin/classes/:classId', requireAdmin, (req, res) => {
  const classId = String(req.params.classId);
  const classRow = db.prepare('SELECT id FROM classes WHERE id = ?').get(classId) as { id: string } | undefined;
  if (!classRow) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }
  deleteClassCascade(classRow.id);
  res.json({ deleted: true, classId: classRow.id });
});

app.get('/api/classes/:classId/assignments', (req: AuthenticatedRequest, res) => {
  const classId = String(req.params.classId);
  const rows = db
    .prepare('SELECT * FROM assignments WHERE class_id = ? ORDER BY created_at DESC')
    .all(classId) as Array<Record<string, unknown>>;

  const submitterId =
    req.authUser?.role === 'student' || req.authUser?.role === 'admin' ? req.authUser.id : null;
  const assignments = rows.map((r) => {
    let mySubmission = null;
    if (submitterId) {
      const sub = db
        .prepare('SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?')
        .get(String(r.id), submitterId) as Record<string, unknown> | undefined;
      if (sub) {
        mySubmission = {
          id: String(sub.id),
          assignmentId: String(sub.assignment_id),
          studentId: String(sub.student_id),
          studentName: String(sub.student_name),
          essayText: String(sub.essay_text ?? ''),
          wordCount: Number(sub.word_count ?? 0),
          puzzleScore: Number(sub.puzzle_score ?? 0),
          puzzleSummary: String(sub.puzzle_summary ?? ''),
          status: String(sub.status) as 'submitted' | 'graded',
          grade: String(sub.grade ?? ''),
          teacherFeedback: String(sub.teacher_feedback ?? ''),
          submittedAt: Number(sub.submitted_at),
        };
      }
    }

    return {
      id: String(r.id),
      classId: String(r.class_id),
      teacherId: String(r.teacher_id),
      title: String(r.title),
      kind: String(r.kind),
      instructions: String(r.instructions ?? ''),
      targetWordCount: Number(r.target_word_count ?? 0),
      targetSecretWord: String(r.target_secret_word ?? ''),
      quizId: String(r.quiz_id ?? ''),
      packId: String(r.pack_id ?? ''),
      dueDate: String(r.due_date ?? ''),
      createdAt: Number(r.created_at),
      mySubmission,
    };
  });

  res.json({ assignments });
});

app.post('/api/classes/:classId/assignments', requireTeacher, (req: AuthenticatedRequest, res) => {
  const classRow = db.prepare('SELECT id, teacher_id FROM classes WHERE id = ?').get(req.params.classId) as
    | { id: string; teacher_id: string }
    | undefined;
  if (!classRow) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }
  if (req.authUser!.role !== 'admin' && classRow.teacher_id !== req.authUser!.id) {
    res.status(403).json({ error: 'Only the teacher of this class can post assignments.' });
    return;
  }

  const title = String(req.body?.title ?? '').trim().slice(0, 120);
  const kind = ['essay', 'contexto', 'quiz'].includes(String(req.body?.kind))
    ? String(req.body?.kind)
    : 'essay';
  const instructions = String(req.body?.instructions ?? '').trim().slice(0, 3000);
  const targetWordCount = Number(req.body?.targetWordCount ?? 120);
  const targetSecretWord = String(req.body?.targetSecretWord ?? '').trim().toLowerCase().replace(/[^a-z]/g, '');
  const quizId = String(req.body?.quizId ?? '').trim();
  const packId = '';
  const dueDate = String(req.body?.dueDate ?? 'Next Friday').trim().slice(0, 40);

  if (title.length < 2) {
    res.status(400).json({ error: 'Assignment title is required.' });
    return;
  }

  const id = `asg-${crypto.randomBytes(6).toString('hex')}`;
  const createdAt = Date.now();
  db.prepare(
    `INSERT INTO assignments (id, class_id, teacher_id, title, kind, instructions, target_word_count, target_secret_word, quiz_id, pack_id, due_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    classRow.id,
    req.authUser!.id,
    title,
    kind,
    instructions,
    targetWordCount,
    targetSecretWord,
    quizId,
    packId,
    dueDate,
    createdAt
  );

  res.status(201).json({
    assignment: {
      id,
      classId: classRow.id,
      teacherId: req.authUser!.id,
      title,
      kind,
      instructions,
      targetWordCount,
      targetSecretWord,
      quizId,
      packId,
      dueDate,
      createdAt,
    },
  });
});

app.delete('/api/assignments/:assignmentId', requireTeacher, (req: AuthenticatedRequest, res) => {
  const assignment = db
    .prepare('SELECT id, teacher_id FROM assignments WHERE id = ?')
    .get(req.params.assignmentId) as { id: string; teacher_id: string } | undefined;
  if (!assignment) {
    res.status(404).json({ error: 'Assignment not found.' });
    return;
  }
  if (req.authUser!.role !== 'admin' && assignment.teacher_id !== req.authUser!.id) {
    res.status(403).json({ error: 'Only an admin or the assigning teacher can delete this assignment.' });
    return;
  }
  db.prepare('DELETE FROM submissions WHERE assignment_id = ?').run(assignment.id);
  db.prepare('DELETE FROM assignments WHERE id = ?').run(assignment.id);
  res.json({ deleted: true });
});

app.post('/api/assignments/:assignmentId/submit', (req: AuthenticatedRequest, res) => {
  if (!req.authUser || (req.authUser.role !== 'student' && req.authUser.role !== 'admin')) {
    res.status(401).json({ error: 'Sign in with a student or admin account to submit work.' });
    return;
  }
  const assignment = db.prepare('SELECT * FROM assignments WHERE id = ?').get(req.params.assignmentId) as
    | Record<string, unknown>
    | undefined;
  if (!assignment) {
    res.status(404).json({ error: 'Assignment not found.' });
    return;
  }

  const essayText = String(req.body?.essayText ?? '').trim().slice(0, 15000);
  const wordCount = essayText ? essayText.split(/\s+/).filter(Boolean).length : 0;
  const puzzleScore = Number(req.body?.puzzleScore ?? 0);
  const puzzleSummary = String(req.body?.puzzleSummary ?? '').trim().slice(0, 240);

  if (String(assignment.kind) === 'essay' && wordCount < 5) {
    res.status(400).json({ error: 'Write at least 5 words before submitting your essay.' });
    return;
  }

  const id = `sub-${crypto.randomBytes(6).toString('hex')}`;
  const submittedAt = Date.now();
  db.prepare(
    `INSERT INTO submissions (id, assignment_id, student_id, student_name, essay_text, word_count, puzzle_score, puzzle_summary, status, grade, teacher_feedback, submitted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'submitted', '', '', ?)
     ON CONFLICT(assignment_id, student_id) DO UPDATE SET
       essay_text = excluded.essay_text,
       word_count = excluded.word_count,
       puzzle_score = excluded.puzzle_score,
       puzzle_summary = excluded.puzzle_summary,
       status = 'submitted',
       submitted_at = excluded.submitted_at`
  ).run(
    id,
    String(assignment.id),
    req.authUser!.id,
    req.authUser!.name,
    essayText,
    wordCount,
    puzzleScore,
    puzzleSummary,
    submittedAt
  );

  const saved = db
    .prepare('SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?')
    .get(String(assignment.id), req.authUser!.id) as Record<string, unknown>;

  res.json({
    submission: {
      id: String(saved.id),
      assignmentId: String(saved.assignment_id),
      studentId: String(saved.student_id),
      studentName: String(saved.student_name),
      essayText: String(saved.essay_text ?? ''),
      wordCount: Number(saved.word_count ?? 0),
      puzzleScore: Number(saved.puzzle_score ?? 0),
      puzzleSummary: String(saved.puzzle_summary ?? ''),
      status: String(saved.status),
      grade: String(saved.grade ?? ''),
      teacherFeedback: String(saved.teacher_feedback ?? ''),
      submittedAt: Number(saved.submitted_at),
    },
  });
});

app.get('/api/assignments/:assignmentId/submissions', requireTeacher, (req: AuthenticatedRequest, res) => {
  const assignment = db
    .prepare('SELECT id, teacher_id FROM assignments WHERE id = ?')
    .get(req.params.assignmentId) as { id: string; teacher_id: string } | undefined;
  if (!assignment) {
    res.status(404).json({ error: 'Assignment not found.' });
    return;
  }
  if (req.authUser!.role !== 'admin' && assignment.teacher_id !== req.authUser!.id) {
    res.status(403).json({ error: 'Only the assigning teacher can view class submissions.' });
    return;
  }

  const rows = db
    .prepare('SELECT * FROM submissions WHERE assignment_id = ? ORDER BY submitted_at DESC')
    .all(assignment.id) as Array<Record<string, unknown>>;

  res.json({
    submissions: rows.map((sub) => ({
      id: String(sub.id),
      assignmentId: String(sub.assignment_id),
      studentId: String(sub.student_id),
      studentName: String(sub.student_name),
      essayText: String(sub.essay_text ?? ''),
      wordCount: Number(sub.word_count ?? 0),
      puzzleScore: Number(sub.puzzle_score ?? 0),
      puzzleSummary: String(sub.puzzle_summary ?? ''),
      status: String(sub.status),
      grade: String(sub.grade ?? ''),
      teacherFeedback: String(sub.teacher_feedback ?? ''),
      submittedAt: Number(sub.submitted_at),
    })),
  });
});

app.patch('/api/submissions/:submissionId/grade', requireTeacher, (req: AuthenticatedRequest, res) => {
  const sub = db.prepare('SELECT id, assignment_id FROM submissions WHERE id = ?').get(req.params.submissionId) as
    | { id: string; assignment_id: string }
    | undefined;
  if (!sub) {
    res.status(404).json({ error: 'Submission not found.' });
    return;
  }
  const assignment = db
    .prepare('SELECT teacher_id FROM assignments WHERE id = ?')
    .get(sub.assignment_id) as { teacher_id: string } | undefined;
  if (req.authUser!.role !== 'admin' && assignment?.teacher_id !== req.authUser!.id) {
    res.status(403).json({ error: 'Only the assigning teacher can grade this submission.' });
    return;
  }

  const grade = String(req.body?.grade ?? '').trim().slice(0, 20);
  const teacherFeedback = String(req.body?.teacherFeedback ?? '').trim().slice(0, 1000);
  db.prepare(`UPDATE submissions SET status = 'graded', grade = ?, teacher_feedback = ? WHERE id = ?`).run(
    grade,
    teacherFeedback,
    sub.id
  );
  res.json({ graded: true });
});

// --- MY CLASSES, MY ASSIGNMENTS & INBUILT MESSAGING ---

function getUserClasses(authUser: NonNullable<AuthenticatedRequest['authUser']>) {
  if (authUser.role === 'student') {
    return db
      .prepare(
        `SELECT c.*,
                (SELECT COUNT(*) FROM class_members cm2 WHERE cm2.class_id = c.id) as member_count
         FROM classes c
         JOIN class_members cm ON cm.class_id = c.id
         WHERE cm.student_id = ?
         ORDER BY cm.joined_at DESC`
      )
      .all(authUser.id) as Array<Record<string, unknown>>;
  }
  if (authUser.role === 'teacher') {
    return db
      .prepare(
        `SELECT c.*,
                (SELECT COUNT(*) FROM class_members cm2 WHERE cm2.class_id = c.id) as member_count
         FROM classes c
         WHERE c.teacher_id = ?
         ORDER BY c.created_at DESC`
      )
      .all(authUser.id) as Array<Record<string, unknown>>;
  }
  // Admin: returns classes created by or entered by this admin for their personal TopBar tabs
  return db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM class_members cm2 WHERE cm2.class_id = c.id) as member_count
       FROM classes c
       WHERE c.teacher_id = ?
          OR EXISTS (SELECT 1 FROM class_members cm WHERE cm.class_id = c.id AND cm.student_id = ?)
       ORDER BY c.created_at DESC`
    )
    .all(authUser.id, authUser.id) as Array<Record<string, unknown>>;
}

function canAccessClassMessages(authUser: NonNullable<AuthenticatedRequest['authUser']>, classId: string): boolean {
  if (authUser.role === 'admin') return true;
  if (authUser.role === 'teacher') {
    const owned = db
      .prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?')
      .get(classId, authUser.id);
    return Boolean(owned);
  }
  const member = db
    .prepare('SELECT class_id FROM class_members WHERE class_id = ? AND student_id = ?')
    .get(classId, authUser.id);
  return Boolean(member);
}

app.get('/api/my/classes', (req: AuthenticatedRequest, res) => {
  if (!req.authUser) {
    res.json({ classes: [] });
    return;
  }
  const rows = getUserClasses(req.authUser);
  res.json({
    classes: rows.map((c) => ({
      id: String(c.id),
      teacherId: String(c.teacher_id),
      teacherName: String(c.teacher_name),
      name: String(c.name),
      logoText: String(c.logo_text),
      logoColor: String(c.logo_color),
      logoIcon: String(c.logo_icon),
      joinCode: String(c.join_code),
      description: String(c.description ?? ''),
      memberCount: Number(c.member_count ?? 0),
      joined: req.authUser?.role === 'student' || req.authUser?.role === 'admin' ? true : undefined,
      createdAt: Number(c.created_at),
    })),
  });
});

app.get('/api/my/assignments', (req: AuthenticatedRequest, res) => {
  if (!req.authUser) {
    res.json({ assignments: [] });
    return;
  }

  let rows: Array<Record<string, unknown>> = [];
  if (req.authUser.role === 'student') {
    rows = db
      .prepare(
        `SELECT a.*, c.name as class_name, c.logo_text as logo_text, c.logo_color as logo_color
         FROM assignments a
         JOIN classes c ON c.id = a.class_id
         JOIN class_members cm ON cm.class_id = c.id
         WHERE cm.student_id = ?
         ORDER BY a.created_at DESC`
      )
      .all(req.authUser.id) as Array<Record<string, unknown>>;
  } else if (req.authUser.role === 'teacher') {
    rows = db
      .prepare(
        `SELECT a.*, c.name as class_name, c.logo_text as logo_text, c.logo_color as logo_color
         FROM assignments a
         JOIN classes c ON c.id = a.class_id
         WHERE c.teacher_id = ?
         ORDER BY a.created_at DESC`
      )
      .all(req.authUser.id) as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare(
        `SELECT a.*, c.name as class_name, c.logo_text as logo_text, c.logo_color as logo_color
         FROM assignments a
         JOIN classes c ON c.id = a.class_id
         ORDER BY a.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
  }

  const submitterId =
    req.authUser.role === 'student' || req.authUser.role === 'admin' ? req.authUser.id : null;
  const assignments = rows.map((r) => {
    let mySubmission = null;
    if (submitterId) {
      const sub = db
        .prepare('SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?')
        .get(String(r.id), submitterId) as Record<string, unknown> | undefined;
      if (sub) {
        mySubmission = {
          id: String(sub.id),
          assignmentId: String(sub.assignment_id),
          studentId: String(sub.student_id),
          studentName: String(sub.student_name),
          essayText: String(sub.essay_text ?? ''),
          wordCount: Number(sub.word_count ?? 0),
          puzzleScore: Number(sub.puzzle_score ?? 0),
          puzzleSummary: String(sub.puzzle_summary ?? ''),
          status: String(sub.status) as 'submitted' | 'graded',
          grade: String(sub.grade ?? ''),
          teacherFeedback: String(sub.teacher_feedback ?? ''),
          submittedAt: Number(sub.submitted_at),
        };
      }
    }

    return {
      id: String(r.id),
      classId: String(r.class_id),
      className: String(r.class_name ?? ''),
      logoText: String(r.logo_text ?? ''),
      logoColor: String(r.logo_color ?? 'blue'),
      teacherId: String(r.teacher_id),
      title: String(r.title),
      kind: String(r.kind),
      instructions: String(r.instructions ?? ''),
      targetWordCount: Number(r.target_word_count ?? 0),
      targetSecretWord: String(r.target_secret_word ?? ''),
      quizId: String(r.quiz_id ?? ''),
      packId: String(r.pack_id ?? ''),
      dueDate: String(r.due_date ?? ''),
      createdAt: Number(r.created_at),
      mySubmission,
    };
  });

  res.json({ assignments });
});

function sanitizeBroadcastOptions(raw: Record<string, unknown> | undefined) {
  const rawColor = String(raw?.broadcastColor ?? '#B91C1C').trim();
  const broadcastColor = /^#[0-9A-Fa-f]{6}$/.test(rawColor) ? rawColor : '#B91C1C';
  const rawSize = String(raw?.broadcastFontSize ?? 'md');
  const broadcastFontSize = ['sm', 'md', 'lg', 'xl'].includes(rawSize)
    ? (rawSize as 'sm' | 'md' | 'lg' | 'xl')
    : 'md';
  const parsedDuration = Number(raw?.broadcastDurationSec ?? 0);
  const broadcastDurationSec =
    Number.isFinite(parsedDuration) && parsedDuration > 0
      ? Math.min(604800, Math.round(parsedDuration))
      : 0;
  return { broadcastColor, broadcastFontSize, broadcastDurationSec };
}

function rowToBroadcastMeta(r: Record<string, unknown>) {
  return {
    broadcastColor: String(r.broadcast_color || '#B91C1C'),
    broadcastFontSize: (['sm', 'md', 'lg', 'xl'].includes(String(r.broadcast_font_size || 'md'))
      ? String(r.broadcast_font_size)
      : 'md') as 'sm' | 'md' | 'lg' | 'xl',
    broadcastDurationSec: Number(r.broadcast_duration_sec ?? 0),
    expiresAt: Number(r.expires_at ?? 0),
  };
}

app.get('/api/broadcasts/site', (req: AuthenticatedRequest, res) => {
  const now = Date.now();
  const includeExpired = req.query.includeExpired === '1' && req.authUser?.role === 'admin';
  const rows = (includeExpired
    ? db
        .prepare(
          `SELECT * FROM messages
           WHERE channel_type = 'site'
           ORDER BY created_at DESC
           LIMIT 25`
        )
        .all()
    : db
        .prepare(
          `SELECT * FROM messages
           WHERE channel_type = 'site' AND (expires_at = 0 OR expires_at > ?)
           ORDER BY created_at DESC
           LIMIT 20`
        )
        .all(now)) as Array<Record<string, unknown>>;

  res.json({
    broadcasts: rows.map((r) => ({
      id: String(r.id),
      channelType: 'site' as const,
      classId: '',
      senderId: String(r.sender_id),
      senderName: String(r.sender_name),
      senderRole: String(r.sender_role),
      recipientId: '',
      recipientName: 'Whole Site',
      body: String(r.body),
      isBroadcast: true,
      ...rowToBroadcastMeta(r),
      createdAt: Number(r.created_at),
    })),
  });
});

app.post('/api/admin/broadcast', requireAdmin, (req: AuthenticatedRequest, res) => {
  const scope = req.body?.scope === 'class' ? 'class' : 'site';
  const body = String(req.body?.body ?? '').trim();
  if (!body) {
    res.status(400).json({ error: 'Broadcast message cannot be empty.' });
    return;
  }

  const { broadcastColor, broadcastFontSize, broadcastDurationSec } = sanitizeBroadcastOptions(req.body);
  const id = `msg-${crypto.randomBytes(6).toString('hex')}`;
  const createdAt = Date.now();
  const expiresAt = broadcastDurationSec > 0 ? createdAt + broadcastDurationSec * 1000 : 0;

  if (scope === 'class') {
    const classId = String(req.body?.classId ?? '').trim();
    const classRow = db.prepare('SELECT id, name FROM classes WHERE id = ?').get(classId) as
      | { id: string; name: string }
      | undefined;
    if (!classRow) {
      res.status(404).json({ error: 'Select a valid class to broadcast to.' });
      return;
    }

    db.prepare(
      `INSERT INTO messages (id, channel_type, class_id, sender_id, sender_name, sender_role, recipient_id, recipient_name, body, is_broadcast, broadcast_color, broadcast_font_size, broadcast_duration_sec, expires_at, created_at)
       VALUES (?, 'class', ?, ?, ?, 'admin', '', ?, ?, 1, ?, ?, ?, ?, ?)`
    ).run(
      id,
      classRow.id,
      req.authUser!.id,
      req.authUser!.name,
      classRow.name,
      body,
      broadcastColor,
      broadcastFontSize,
      broadcastDurationSec,
      expiresAt,
      createdAt
    );

    res.status(201).json({
      message: {
        id,
        channelType: 'class',
        classId: classRow.id,
        senderId: req.authUser!.id,
        senderName: req.authUser!.name,
        senderRole: 'admin',
        recipientId: '',
        recipientName: classRow.name,
        body,
        isBroadcast: true,
        broadcastColor,
        broadcastFontSize,
        broadcastDurationSec,
        expiresAt,
        createdAt,
      },
    });
    return;
  }

  db.prepare(
    `INSERT INTO messages (id, channel_type, class_id, sender_id, sender_name, sender_role, recipient_id, recipient_name, body, is_broadcast, broadcast_color, broadcast_font_size, broadcast_duration_sec, expires_at, created_at)
     VALUES (?, 'site', '', ?, ?, 'admin', '', 'Whole Site', ?, 1, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.authUser!.id,
    req.authUser!.name,
    body,
    broadcastColor,
    broadcastFontSize,
    broadcastDurationSec,
    expiresAt,
    createdAt
  );

  res.status(201).json({
    message: {
      id,
      channelType: 'site',
      classId: '',
      senderId: req.authUser!.id,
      senderName: req.authUser!.name,
      senderRole: 'admin',
      recipientId: '',
      recipientName: 'Whole Site',
      body,
      isBroadcast: true,
      broadcastColor,
      broadcastFontSize,
      broadcastDurationSec,
      expiresAt,
      createdAt,
    },
  });
});

app.delete('/api/admin/messages/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM messages WHERE id = ?').run(String(req.params.id));
  res.json({ deleted: true });
});

app.get('/api/messages/threads', (req: AuthenticatedRequest, res) => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Sign in to access messages.' });
    return;
  }

  const user = req.authUser;
  const classRows =
    user.role === 'admin'
      ? (db.prepare('SELECT * FROM classes ORDER BY created_at DESC').all() as Array<Record<string, unknown>>)
      : getUserClasses(user);

  const threads: Array<{
    id: string;
    channelType: 'class' | 'dm' | 'site';
    title: string;
    subtitle: string;
    classId?: string;
    logoText?: string;
    logoColor?: string;
    peerId?: string;
    peerRole?: 'student' | 'teacher' | 'admin';
  }> = [
    {
      id: 'site:broadcasts',
      channelType: 'site',
      title: 'Site-Wide Broadcasts',
      subtitle:
        user.role === 'admin'
          ? 'Whole-Site Admin Broadcast (No Restrictions)'
          : 'Announcements from Site Admins',
    },
    ...classRows.map((c) => ({
      id: `class:${String(c.id)}`,
      channelType: 'class' as const,
      title: String(c.name),
      subtitle: `Class Chat · ${String(c.teacher_name)}`,
      classId: String(c.id),
      logoText: String(c.logo_text),
      logoColor: String(c.logo_color),
    })),
  ];

  const seenPeers = new Set<string>([user.id]);
  const addPeer = (peerId: string, name: string, role: 'student' | 'teacher' | 'admin', subtitle: string) => {
    if (!peerId || seenPeers.has(peerId)) return;
    seenPeers.add(peerId);
    threads.push({
      id: `dm:${peerId}`,
      channelType: 'dm',
      title: name,
      subtitle,
      peerId,
      peerRole: role,
    });
  };

  if (user.role === 'student') {
    const teachers = db
      .prepare(`SELECT id, name FROM teachers WHERE status = 'active' ORDER BY name ASC`)
      .all() as Array<{ id: string; name: string }>;
    for (const t of teachers) addPeer(t.id, t.name, 'teacher', 'Teacher');

    const classmates = db
      .prepare(
        `SELECT DISTINCT cm2.student_id, cm2.student_name
         FROM class_members cm1
         JOIN class_members cm2 ON cm1.class_id = cm2.class_id
         WHERE cm1.student_id = ?`
      )
      .all(user.id) as Array<{ student_id: string; student_name: string }>;
    for (const s of classmates) addPeer(s.student_id, s.student_name, 'student', 'Classmate');
  } else if (user.role === 'teacher') {
    const students = db
      .prepare(
        `SELECT DISTINCT cm.student_id, cm.student_name
         FROM class_members cm
         JOIN classes c ON c.id = cm.class_id
         WHERE c.teacher_id = ?
         ORDER BY cm.student_name ASC`
      )
      .all(user.id) as Array<{ student_id: string; student_name: string }>;
    for (const s of students) addPeer(s.student_id, s.student_name, 'student', 'Student');

    const otherTeachers = db
      .prepare(`SELECT id, name FROM teachers WHERE status = 'active' ORDER BY name ASC`)
      .all() as Array<{ id: string; name: string }>;
    for (const t of otherTeachers) addPeer(t.id, t.name, 'teacher', 'Teacher');
  } else {
    const teachers = db
      .prepare(`SELECT id, name FROM teachers WHERE status = 'active' ORDER BY name ASC`)
      .all() as Array<{ id: string; name: string }>;
    for (const t of teachers) addPeer(t.id, t.name, 'teacher', 'Teacher');
    const students = db
      .prepare(`SELECT id, name FROM students ORDER BY name ASC`)
      .all() as Array<{ id: string; name: string }>;
    for (const s of students) addPeer(s.id, s.name, 'student', 'Student');
    const admins = db
      .prepare(`SELECT id, name FROM admins ORDER BY name ASC`)
      .all() as Array<{ id: string; name: string }>;
    for (const a of admins) addPeer(a.id, a.name, 'admin', 'Admin');
  }

  // Also include any historical DM peers
  const dmHistory = db
    .prepare(
      `SELECT DISTINCT
         CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END as peer_id,
         CASE WHEN sender_id = ? THEN recipient_name ELSE sender_name END as peer_name,
         CASE WHEN sender_id = ? THEN 'teacher' ELSE sender_role END as peer_role
       FROM messages
       WHERE channel_type = 'dm' AND (sender_id = ? OR recipient_id = ?)`
    )
    .all(user.id, user.id, user.id, user.id, user.id) as Array<{
    peer_id: string;
    peer_name: string;
    peer_role: 'student' | 'teacher' | 'admin';
  }>;
  for (const h of dmHistory) {
    addPeer(h.peer_id, h.peer_name, h.peer_role, 'Direct Message');
  }

  res.json({ threads });
});

app.get('/api/messages', (req: AuthenticatedRequest, res) => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Sign in to read messages.' });
    return;
  }

  const channelType =
    req.query.channelType === 'dm'
      ? 'dm'
      : req.query.channelType === 'site'
        ? 'site'
        : 'class';

  if (channelType === 'site') {
    const rows = db
      .prepare(
        `SELECT * FROM messages
         WHERE channel_type = 'site'
         ORDER BY created_at ASC
         LIMIT 150`
      )
      .all() as Array<Record<string, unknown>>;

    res.json({
      messages: rows.map((r) => ({
        id: String(r.id),
        channelType: 'site',
        classId: '',
        senderId: String(r.sender_id),
        senderName: String(r.sender_name),
        senderRole: String(r.sender_role),
        recipientId: '',
        recipientName: 'Whole Site',
        body: String(r.body),
        isBroadcast: true,
        ...rowToBroadcastMeta(r),
        createdAt: Number(r.created_at),
      })),
    });
    return;
  }

  if (channelType === 'class') {
    const classId = String(req.query.classId ?? '').trim();
    if (!classId || !canAccessClassMessages(req.authUser, classId)) {
      res.status(403).json({ error: 'You do not have access to this class chat.' });
      return;
    }
    const now = Date.now();
    const rows = db
      .prepare(
        `SELECT * FROM messages
         WHERE channel_type = 'class' AND class_id = ? AND (is_broadcast = 0 OR expires_at = 0 OR expires_at > ?)
         ORDER BY created_at ASC
         LIMIT 150`
      )
      .all(classId, now) as Array<Record<string, unknown>>;

    res.json({
      messages: rows.map((r) => ({
        id: String(r.id),
        channelType: 'class',
        classId: String(r.class_id),
        senderId: String(r.sender_id),
        senderName: String(r.sender_name),
        senderRole: String(r.sender_role),
        recipientId: '',
        recipientName: '',
        body: String(r.body),
        isBroadcast: Boolean(r.is_broadcast),
        ...(r.is_broadcast ? rowToBroadcastMeta(r) : {}),
        createdAt: Number(r.created_at),
      })),
    });
    return;
  }

  const peerId = String(req.query.peerId ?? '').trim();
  if (!peerId) {
    res.status(400).json({ error: 'Missing recipient ID.' });
    return;
  }
  const rows = db
    .prepare(
      `SELECT * FROM messages
       WHERE channel_type = 'dm'
         AND ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
       ORDER BY created_at ASC
       LIMIT 150`
    )
    .all(req.authUser.id, peerId, peerId, req.authUser.id) as Array<Record<string, unknown>>;

  res.json({
    messages: rows.map((r) => ({
      id: String(r.id),
      channelType: 'dm',
      classId: '',
      senderId: String(r.sender_id),
      senderName: String(r.sender_name),
      senderRole: String(r.sender_role),
      recipientId: String(r.recipient_id),
      recipientName: String(r.recipient_name),
      body: String(r.body),
      isBroadcast: Boolean(r.is_broadcast),
      createdAt: Number(r.created_at),
    })),
  });
});

app.post('/api/messages', (req: AuthenticatedRequest, res) => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Sign in to send messages.' });
    return;
  }

  const isAdminUser = req.authUser.role === 'admin';
  const channelType =
    req.body?.channelType === 'dm'
      ? 'dm'
      : req.body?.channelType === 'site'
        ? 'site'
        : 'class';
  const rawBody = String(req.body?.body ?? '').trim();
  const body = isAdminUser ? rawBody : rawBody.slice(0, 2000);
  if (!body) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const id = `msg-${crypto.randomBytes(6).toString('hex')}`;
  const createdAt = Date.now();

  if (channelType === 'site') {
    if (!isAdminUser) {
      res.status(403).json({ error: 'Only admins can broadcast messages across the whole site.' });
      return;
    }
    const { broadcastColor, broadcastFontSize, broadcastDurationSec } = sanitizeBroadcastOptions(req.body);
    const expiresAt = broadcastDurationSec > 0 ? createdAt + broadcastDurationSec * 1000 : 0;
    db.prepare(
      `INSERT INTO messages (id, channel_type, class_id, sender_id, sender_name, sender_role, recipient_id, recipient_name, body, is_broadcast, broadcast_color, broadcast_font_size, broadcast_duration_sec, expires_at, created_at)
       VALUES (?, 'site', '', ?, ?, 'admin', '', 'Whole Site', ?, 1, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.authUser.id,
      req.authUser.name,
      body,
      broadcastColor,
      broadcastFontSize,
      broadcastDurationSec,
      expiresAt,
      createdAt
    );

    res.status(201).json({
      message: {
        id,
        channelType: 'site',
        classId: '',
        senderId: req.authUser.id,
        senderName: req.authUser.name,
        senderRole: 'admin',
        recipientId: '',
        recipientName: 'Whole Site',
        body,
        isBroadcast: true,
        broadcastColor,
        broadcastFontSize,
        broadcastDurationSec,
        expiresAt,
        createdAt,
      },
    });
    return;
  }

  if (channelType === 'class') {
    const classId = String(req.body?.classId ?? '').trim();
    if (!classId || !canAccessClassMessages(req.authUser, classId)) {
      res.status(403).json({ error: 'Join or teach this class to message in it.' });
      return;
    }
    const isBroadcast = isAdminUser && Boolean(req.body?.isBroadcast) ? 1 : 0;
    const { broadcastColor, broadcastFontSize, broadcastDurationSec } = isBroadcast
      ? sanitizeBroadcastOptions(req.body)
      : { broadcastColor: '#B91C1C', broadcastFontSize: 'md' as const, broadcastDurationSec: 0 };
    const expiresAt =
      isBroadcast && broadcastDurationSec > 0 ? createdAt + broadcastDurationSec * 1000 : 0;

    db.prepare(
      `INSERT INTO messages (id, channel_type, class_id, sender_id, sender_name, sender_role, recipient_id, recipient_name, body, is_broadcast, broadcast_color, broadcast_font_size, broadcast_duration_sec, expires_at, created_at)
       VALUES (?, 'class', ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      classId,
      req.authUser.id,
      req.authUser.name,
      req.authUser.role,
      body,
      isBroadcast,
      broadcastColor,
      broadcastFontSize,
      broadcastDurationSec,
      expiresAt,
      createdAt
    );

    res.status(201).json({
      message: {
        id,
        channelType: 'class',
        classId,
        senderId: req.authUser.id,
        senderName: req.authUser.name,
        senderRole: req.authUser.role,
        recipientId: '',
        recipientName: '',
        body,
        isBroadcast: Boolean(isBroadcast),
        ...(isBroadcast ? { broadcastColor, broadcastFontSize, broadcastDurationSec, expiresAt } : {}),
        createdAt,
      },
    });
    return;
  }

  const peerId = String(req.body?.peerId ?? '').trim();
  if (!peerId || peerId === req.authUser.id) {
    res.status(400).json({ error: 'Choose a valid recipient.' });
    return;
  }

  const teacherRow = db.prepare('SELECT id, name FROM teachers WHERE id = ?').get(peerId) as
    | { id: string; name: string }
    | undefined;
  const studentRow = !teacherRow
    ? (db.prepare('SELECT id, name FROM students WHERE id = ?').get(peerId) as
        | { id: string; name: string }
        | undefined)
    : undefined;
  const adminRow =
    !teacherRow && !studentRow
      ? (db.prepare('SELECT id, name FROM admins WHERE id = ?').get(peerId) as
          | { id: string; name: string }
          | undefined)
      : undefined;

  const recipient = teacherRow || studentRow || adminRow;
  if (!recipient) {
    res.status(404).json({ error: 'Recipient not found.' });
    return;
  }

  db.prepare(
    `INSERT INTO messages (id, channel_type, class_id, sender_id, sender_name, sender_role, recipient_id, recipient_name, body, is_broadcast, created_at)
     VALUES (?, 'dm', '', ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    req.authUser.id,
    req.authUser.name,
    req.authUser.role,
    recipient.id,
    recipient.name,
    body,
    createdAt
  );

  res.status(201).json({
    message: {
      id,
      channelType: 'dm',
      classId: '',
      senderId: req.authUser.id,
      senderName: req.authUser.name,
      senderRole: req.authUser.role,
      recipientId: recipient.id,
      recipientName: recipient.name,
      body,
      isBroadcast: false,
      createdAt,
    },
  });
});

// --- ADMIN PANEL ROUTES (TEACHER MANAGEMENT & EVENT HOSTING) ---

app.get('/api/admin/teachers', requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT t.id, t.name, t.email, t.status, t.created_at,
              (SELECT COUNT(*) FROM quizzes q WHERE q.teacher_id = t.id) as quiz_count
       FROM teachers t ORDER BY t.created_at DESC`
    )
    .all() as Array<{
    id: string;
    name: string;
    email: string;
    status: string;
    created_at: number;
    quiz_count: number;
  }>;

  res.json({
    teachers: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      status: r.status === 'suspended' ? 'suspended' : 'active',
      createdAt: r.created_at,
      quizCount: r.quiz_count,
    })),
  });
});

app.post('/api/admin/teachers', requireAdmin, (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? 'lexicon123');
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Provide a valid teacher name and email.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM teachers WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'A teacher with that email already exists.' });
    return;
  }
  const id = `tch-${crypto.randomBytes(8).toString('hex')}`;
  const { hash, salt } = hashPassword(password.length >= 6 ? password : 'lexicon123');
  const createdAt = Date.now();
  db.prepare(
    `INSERT INTO teachers (id, name, email, password_hash, salt, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'active', ?)`
  ).run(id, name, email, hash, salt, createdAt);

  res.status(201).json({
    teacher: { id, name, email, status: 'active', createdAt, quizCount: 0 },
  });
});

app.patch('/api/admin/teachers/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT id, name, email, status FROM teachers WHERE id = ?').get(req.params.id) as
    | { id: string; name: string; email: string; status: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Teacher account not found.' });
    return;
  }

  const nextName = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
  const nextEmail =
    req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() : existing.email;
  const nextStatus =
    req.body?.status === 'suspended' || req.body?.status === 'active' ? req.body.status : existing.status;

  if (nextName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
    res.status(400).json({ error: 'Valid name and email are required.' });
    return;
  }

  db.prepare('UPDATE teachers SET name = ?, email = ?, status = ? WHERE id = ?').run(
    nextName,
    nextEmail,
    nextStatus,
    existing.id
  );

  if (req.body?.newPassword && String(req.body.newPassword).length >= 6) {
    const { hash, salt } = hashPassword(String(req.body.newPassword));
    db.prepare('UPDATE teachers SET password_hash = ?, salt = ? WHERE id = ?').run(hash, salt, existing.id);
  }

  res.json({ updated: true });
});

app.delete('/api/admin/teachers/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM teachers WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// --- GLOBAL EVENTS (ADMIN HOSTED, EVERYONE CAN JOIN) ---

app.get('/api/events', (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM events ORDER BY created_at DESC LIMIT 20')
    .all() as Array<Record<string, unknown>>;

  const events = rows.map((r) => {
    const ev = rowToEvent(r);
    const room = getRoom(ev.roomCode);
    return {
      ...ev,
      playerCount: room ? room.participants.size : 0,
      roomActive: Boolean(room),
    };
  });
  res.json({ events });
});

app.post('/api/admin/events', requireAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const title = String(req.body?.title ?? '').trim().slice(0, 80);
    const description = String(req.body?.description ?? '').trim().slice(0, 200);
    const rawMode = String(req.body?.mode ?? '');
    const isTeamScrabble = rawMode === 'scrabble_team';
    const mode = (isTeamScrabble ? 'scrabble' : rawMode) as RoomMode;
    if (!title) {
      res.status(400).json({ error: 'Event title is required.' });
      return;
    }
    if (!['quiz', 'contexto', 'scrabble', 'wordshake'].includes(mode)) {
      res.status(400).json({ error: 'Select a valid event game mode.' });
      return;
    }

    const hostName = req.authUser?.name || 'Admin Host';
    const { room, playerId, playerToken } = createRoom({
      mode,
      hostName,
      title,
      quizId: req.body?.quizId ? String(req.body.quizId) : undefined,
      contextoTier: req.body?.contextoTier,
      customTargetWord: req.body?.customTargetWord ? String(req.body.customTargetWord) : undefined,
      scrabbleVariant: isTeamScrabble ? 'team' : 'normal',
    });

    const id = `evt-${crypto.randomBytes(6).toString('hex')}`;
    const createdAt = Date.now();
    db.prepare(
      `INSERT INTO events (id, title, description, mode, room_code, host_name, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'live', ?)`
    ).run(id, title, description, mode, room.code, hostName, createdAt);

    res.status(201).json({
      event: {
        id,
        title,
        description,
        mode,
        roomCode: room.code,
        hostName,
        status: 'live',
        createdAt,
        playerCount: room.participants.size,
        roomActive: true,
      },
      hostSession: {
        code: room.code,
        playerId,
        playerToken,
        initialState: buildRoomSnapshot(room, playerId),
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to host event.' });
  }
});

app.post('/api/admin/events/:id/end', requireAdmin, (req, res) => {
  db.prepare(`UPDATE events SET status = 'ended' WHERE id = ?`).run(req.params.id);
  res.json({ ended: true });
});

// --- WEB BOOK SEARCH FOR QUIZ CONTEXT ---

app.post('/api/books/lookup', async (req, res) => {
  try {
    const title = String(req.body?.title ?? '').trim();
    if (title.length < 2) {
      res.status(400).json({ error: 'Enter a book title to search on the web.' });
      return;
    }
    const result = await lookupBookContextOnWeb(title);
    res.json(result);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Unable to look up book on the web.' });
  }
});

// --- QUIZ LIBRARY ---

app.get('/api/quizzes', (req: AuthenticatedRequest, res) => {
  const teacherId = req.authUser?.role === 'teacher' ? req.authUser.id : null;
  const rows =
    req.authUser?.role === 'admin'
      ? (db.prepare('SELECT * FROM quizzes ORDER BY created_at DESC LIMIT 80').all() as Array<
          Record<string, unknown>
        >)
      : teacherId
        ? (db
            .prepare('SELECT * FROM quizzes WHERE is_public = 1 OR teacher_id = ? ORDER BY created_at DESC LIMIT 60')
            .all(teacherId) as Array<Record<string, unknown>>)
        : (db.prepare('SELECT * FROM quizzes WHERE is_public = 1 ORDER BY created_at DESC LIMIT 60').all() as Array<
            Record<string, unknown>
          >);

  res.json({ quizzes: rows.map(rowToQuiz) });
});

app.post('/api/quizzes', (req: AuthenticatedRequest, res) => {
  const title = String(req.body?.title ?? '').trim().slice(0, 120);
  const topic = String(req.body?.topic ?? 'English Practice').trim().slice(0, 60);
  const difficulty = (['Beginner', 'Intermediate', 'Advanced'].includes(String(req.body?.difficulty))
    ? String(req.body?.difficulty)
    : 'Intermediate') as DifficultyLevel;
  const contextPassage = String(req.body?.contextPassage ?? '').trim().slice(0, 8000);
  const isPublic = req.body?.isPublic !== false;
  const rawQuestions = Array.isArray(req.body?.questions) ? req.body.questions : [];

  if (title.length < 2) {
    res.status(400).json({ error: 'Quiz title is required.' });
    return;
  }
  if (rawQuestions.length === 0 || rawQuestions.length > 25) {
    res.status(400).json({ error: 'Include between 1 and 25 questions.' });
    return;
  }

  let questions: QuizQuestion[];
  try {
    questions = rawQuestions.map((q: Record<string, unknown>, idx: number) => {
      const options = Array.isArray(q.options) ? q.options.slice(0, 4).map((o) => String(o).trim()) : [];
      if (options.length < 2 || options.some((o) => !o)) {
        throw new Error(`Question ${idx + 1} needs valid answer options.`);
      }
      while (options.length < 4) options.push('None of the above');
      const correctIndex = Number(q.correctIndex);
      return {
        id: String(q.id || `q-${Date.now()}-${idx}`),
        prompt: String(q.prompt || '').trim(),
        options,
        correctIndex: Number.isInteger(correctIndex) && correctIndex >= 0 && correctIndex < 4 ? correctIndex : 0,
        explanation: String(q.explanation || '').trim(),
        timeLimitSec: Number(q.timeLimitSec) || 25,
      };
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid question format.' });
    return;
  }

  if (questions.some((q) => q.prompt.length < 3)) {
    res.status(400).json({ error: 'Every question must have a clear prompt.' });
    return;
  }

  const id = `quiz-${crypto.randomBytes(6).toString('hex')}`;
  const authorName =
    req.authUser?.name || String(req.body?.authorName ?? '').trim().slice(0, 40) || 'Guest Educator';
  const teacherId = req.authUser?.role === 'teacher' ? req.authUser.id : null;
  const createdAt = Date.now();

  db.prepare(
    `INSERT INTO quizzes (id, teacher_id, author_name, title, topic, difficulty, context_passage, questions_json, is_public, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    teacherId,
    authorName,
    title,
    topic,
    difficulty,
    contextPassage,
    JSON.stringify(questions),
    isPublic ? 1 : 0,
    createdAt
  );

  res.status(201).json({
    quiz: {
      id,
      teacherId,
      authorName,
      title,
      topic,
      difficulty,
      contextPassage,
      questions,
      isPublic,
      createdAt,
    },
  });
});

app.delete('/api/quizzes/:id', requireTeacher, (req: AuthenticatedRequest, res) => {
  const row = db.prepare('SELECT id, teacher_id FROM quizzes WHERE id = ?').get(req.params.id) as
    | { id: string; teacher_id: string | null }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Quiz not found.' });
    return;
  }
  if (req.authUser?.role !== 'admin' && row.teacher_id !== req.authUser?.id) {
    res.status(403).json({ error: 'Only the teacher who created this quiz or an admin can delete it.' });
    return;
  }
  db.prepare('DELETE FROM quizzes WHERE id = ?').run(row.id);
  res.json({ deleted: true });
});

// --- SOLO CONTEXTO SERVER STATE ---

interface SoloContextoSession {
  id: string;
  targetWord: string;
  tier: 'Everyday' | 'Academic' | 'Literary';
  guesses: Array<{ word: string; rank: number; tier: 'Exact' | 'Very Close' | 'Warm' | 'Distant'; isHint?: boolean }>;
  solved: boolean;
  gaveUp: boolean;
}

const soloContextoSessions = new Map<string, SoloContextoSession>();

app.post('/api/contexto/solo/start', (req, res) => {
  const tier = (['Everyday', 'Academic', 'Literary'].includes(String(req.body?.tier))
    ? String(req.body?.tier)
    : 'Everyday') as 'Everyday' | 'Academic' | 'Literary';
  const custom = String(req.body?.customTargetWord ?? '').trim().toLowerCase().replace(/[^a-z]/g, '');
  const targetWord =
    custom && custom.length >= 3 && isValidEnglishWord(custom) ? custom : pickRandomContextoWord(tier);

  const id = `ctx-${crypto.randomBytes(6).toString('hex')}`;
  soloContextoSessions.set(id, {
    id,
    targetWord,
    tier,
    guesses: [],
    solved: false,
    gaveUp: false,
  });

  res.json({ sessionId: id, tier });
});

app.post('/api/contexto/solo/guess', (req, res) => {
  try {
    const sessionId = String(req.body?.sessionId ?? '');
    const session = soloContextoSessions.get(sessionId);
    if (!session) {
      res.status(404).json({ error: 'Game session expired. Start a new puzzle.' });
      return;
    }

    const word = String(req.body?.word ?? '').trim().toLowerCase();
    if (!/^[a-z]{2,24}$/.test(word)) {
      res.status(400).json({ error: 'Enter a valid English word (letters A-Z only).' });
      return;
    }
    if (!isValidEnglishWord(word) && word !== session.targetWord) {
      res.status(400).json({ error: `"${word}" was not found in our English dictionary.` });
      return;
    }
    if (session.guesses.some((g) => g.word === word)) {
      res.status(400).json({ error: `You already guessed "${word}".` });
      return;
    }

    const scored = scoreContextoGuess(word, session.targetWord);
    session.guesses.push({ word: scored.word, rank: scored.rank, tier: scored.tier });
    session.guesses.sort((a, b) => a.rank - b.rank);
    if (scored.rank === 1) session.solved = true;

    res.json({
      guess: scored,
      guesses: session.guesses,
      solved: session.solved,
      revealedWord: session.solved ? session.targetWord : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to score guess.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/contexto/solo/hint', (req, res) => {
  try {
    const sessionId = String(req.body?.sessionId ?? '');
    const session = soloContextoSessions.get(sessionId);
    if (!session) {
      res.status(404).json({ error: 'Game session expired.' });
      return;
    }
    const hintWord = pickContextoHintWord(
      session.targetWord,
      session.guesses.map((g) => g.word)
    );
    const scored = scoreContextoGuess(hintWord, session.targetWord);
    session.guesses.push({ word: scored.word, rank: scored.rank, tier: scored.tier, isHint: true });
    session.guesses.sort((a, b) => a.rank - b.rank);

    res.json({
      hint: scored,
      guesses: session.guesses,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to find a hint word.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/contexto/solo/give-up', (req, res) => {
  const session = soloContextoSessions.get(String(req.body?.sessionId ?? ''));
  if (!session) {
    res.status(404).json({ error: 'Game session expired.' });
    return;
  }
  session.gaveUp = true;
  res.json({ revealedWord: session.targetWord });
});

// --- SOLO SCRABBLE VS BOT ---

interface SoloScrabbleSession {
  id: string;
  difficulty: 'Casual' | 'Scholar';
  board: BoardCell[][];
  bag: ScrabbleTile[];
  playerRack: ScrabbleTile[];
  botRack: ScrabbleTile[];
  playerScore: number;
  botScore: number;
  turnNumber: number;
  consecutivePasses: number;
  status: 'PLAYING' | 'FINISHED';
  winner: string | null;
  moveLog: Array<{ actor: string; type: 'play' | 'swap' | 'pass'; words: string[]; score: number; turn: number }>;
}

const soloScrabbleSessions = new Map<string, SoloScrabbleSession>();

function serializeSoloScrabble(s: SoloScrabbleSession) {
  return {
    sessionId: s.id,
    difficulty: s.difficulty,
    board: s.board,
    bagCount: s.bag.length,
    playerRack: s.playerRack,
    botRackCount: s.botRack.length,
    playerScore: s.playerScore,
    botScore: s.botScore,
    turnNumber: s.turnNumber,
    status: s.status,
    winner: s.winner,
    moveLog: s.moveLog.slice(-16),
  };
}

function runBotTurn(s: SoloScrabbleSession) {
  if (s.status !== 'PLAYING') return;
  const botMove = findBestBotMove(s.board, s.botRack, s.difficulty);
  if (botMove) {
    applyPlacementsToBoard(s.board, botMove.placements, 'bot', s.turnNumber);
    const usedIds = new Set(botMove.placements.map((p) => p.tile.id));
    s.botRack = s.botRack.filter((t) => !usedIds.has(t.id));
    s.botRack.push(...drawTiles(s.bag, botMove.placements.length));
    s.botScore += botMove.score;
    s.consecutivePasses = 0;
    s.moveLog.push({
      actor: `${s.difficulty} Bot`,
      type: 'play',
      words: botMove.wordsFormed.map((w) => w.word),
      score: botMove.score,
      turn: s.turnNumber,
    });
  } else if (s.bag.length >= 2 && s.botRack.length > 0) {
    const swapCount = Math.min(3, s.botRack.length, s.bag.length);
    const swapped = s.botRack.splice(0, swapCount);
    s.botRack.push(...drawTiles(s.bag, swapCount));
    s.bag.push(...swapped);
    s.consecutivePasses += 1;
    s.moveLog.push({
      actor: `${s.difficulty} Bot`,
      type: 'swap',
      words: [],
      score: 0,
      turn: s.turnNumber,
    });
  } else {
    s.consecutivePasses += 1;
    s.moveLog.push({
      actor: `${s.difficulty} Bot`,
      type: 'pass',
      words: [],
      score: 0,
      turn: s.turnNumber,
    });
  }
  s.turnNumber += 1;

  if ((s.botRack.length === 0 && s.bag.length === 0) || s.consecutivePasses >= 4) {
    s.status = 'FINISHED';
    s.winner = s.playerScore >= s.botScore ? 'You' : `${s.difficulty} Bot`;
  }
}

app.post('/api/scrabble/solo/start', (req, res) => {
  const difficulty = req.body?.difficulty === 'Scholar' ? 'Scholar' : 'Casual';
  const bag = createTileBag();
  const session: SoloScrabbleSession = {
    id: `scr-${crypto.randomBytes(6).toString('hex')}`,
    difficulty,
    board: createEmptyBoard(),
    bag,
    playerRack: drawTiles(bag, 7),
    botRack: drawTiles(bag, 7),
    playerScore: 0,
    botScore: 0,
    turnNumber: 1,
    consecutivePasses: 0,
    status: 'PLAYING',
    winner: null,
    moveLog: [],
  };
  soloScrabbleSessions.set(session.id, session);
  res.json(serializeSoloScrabble(session));
});

app.post('/api/scrabble/solo/play', (req, res) => {
  const s = soloScrabbleSessions.get(String(req.body?.sessionId ?? ''));
  if (!s) {
    res.status(404).json({ error: 'Scrabble match not found.' });
    return;
  }
  if (s.status !== 'PLAYING') {
    res.status(400).json({ error: 'Match has already finished.' });
    return;
  }

  const placementsRaw = Array.isArray(req.body?.placements) ? (req.body.placements as TilePlacement[]) : [];
  const rackCopy = [...s.playerRack];
  const verified: TilePlacement[] = [];
  for (const p of placementsRaw) {
    const idx = rackCopy.findIndex((t) => t.id === p.tile?.id);
    if (idx === -1) {
      res.status(400).json({ error: 'Invalid tile selection from your rack.' });
      return;
    }
    const [owned] = rackCopy.splice(idx, 1);
    verified.push({
      row: Number(p.row),
      col: Number(p.col),
      tile: {
        ...owned,
        assignedLetter: owned.letter === '?' ? String(p.tile.assignedLetter || 'E').toUpperCase() : undefined,
      },
    });
  }

  const check = validateAndScoreMove(s.board, verified);
  if (!check.valid) {
    res.status(400).json({ error: check.error || 'Invalid move.' });
    return;
  }

  applyPlacementsToBoard(s.board, verified, 'player', s.turnNumber);
  s.playerRack = [...rackCopy, ...drawTiles(s.bag, verified.length)];
  s.playerScore += check.score;
  s.consecutivePasses = 0;
  s.moveLog.push({
    actor: 'You',
    type: 'play',
    words: check.wordsFormed.map((w) => w.word),
    score: check.score,
    turn: s.turnNumber,
  });
  s.turnNumber += 1;

  if (s.playerRack.length === 0 && s.bag.length === 0) {
    s.status = 'FINISHED';
    s.winner = s.playerScore >= s.botScore ? 'You' : `${s.difficulty} Bot`;
  } else {
    runBotTurn(s);
  }

  res.json(serializeSoloScrabble(s));
});

app.post('/api/scrabble/solo/swap', (req, res) => {
  const s = soloScrabbleSessions.get(String(req.body?.sessionId ?? ''));
  if (!s || s.status !== 'PLAYING') {
    res.status(404).json({ error: 'Active match not found.' });
    return;
  }
  const tileIds = Array.isArray(req.body?.tileIds) ? (req.body.tileIds as string[]) : [];
  if (tileIds.length === 0 || s.bag.length < tileIds.length) {
    res.status(400).json({ error: 'Not enough tiles in the bag to swap.' });
    return;
  }
  const idSet = new Set(tileIds);
  const kept: ScrabbleTile[] = [];
  const swapped: ScrabbleTile[] = [];
  for (const t of s.playerRack) {
    if (idSet.has(t.id)) swapped.push(t);
    else kept.push(t);
  }
  if (swapped.length === 0) {
    res.status(400).json({ error: 'Select at least one tile to swap.' });
    return;
  }

  s.playerRack = [...kept, ...drawTiles(s.bag, swapped.length)];
  s.bag.push(...swapped);
  for (let i = s.bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [s.bag[i], s.bag[j]] = [s.bag[j], s.bag[i]];
  }
  s.consecutivePasses += 1;
  s.moveLog.push({ actor: 'You', type: 'swap', words: [], score: 0, turn: s.turnNumber });
  s.turnNumber += 1;
  runBotTurn(s);
  res.json(serializeSoloScrabble(s));
});

app.post('/api/scrabble/solo/pass', (req, res) => {
  const s = soloScrabbleSessions.get(String(req.body?.sessionId ?? ''));
  if (!s || s.status !== 'PLAYING') {
    res.status(404).json({ error: 'Active match not found.' });
    return;
  }
  s.consecutivePasses += 1;
  s.moveLog.push({ actor: 'You', type: 'pass', words: [], score: 0, turn: s.turnNumber });
  s.turnNumber += 1;
  if (s.consecutivePasses >= 4) {
    s.status = 'FINISHED';
    s.winner = s.playerScore >= s.botScore ? 'You' : `${s.difficulty} Bot`;
  } else {
    runBotTurn(s);
  }
  res.json(serializeSoloScrabble(s));
});

app.post('/api/scrabble/solo/admin-pick-letter', requireAdmin, (req: AuthenticatedRequest, res) => {
  const s = soloScrabbleSessions.get(String(req.body?.sessionId ?? ''));
  if (!s || s.status !== 'PLAYING') {
    res.status(404).json({ error: 'Active solo Scrabble match not found.' });
    return;
  }
  const rawLetter = String(req.body?.letter ?? '').trim().toUpperCase();
  if (rawLetter !== '?' && !/^[A-Z]$/.test(rawLetter)) {
    res.status(400).json({ error: 'Select a valid letter A–Z.' });
    return;
  }
  const tileId = typeof req.body?.tileId === 'string' ? req.body.tileId.trim() : '';
  const excludedSet = new Set(
    Array.isArray(req.body?.excludedTileIds)
      ? (req.body.excludedTileIds as unknown[]).map((id) => String(id))
      : []
  );
  const newTile = createCustomTile(rawLetter);
  const idx = tileId ? s.playerRack.findIndex((t) => t.id === tileId && !excludedSet.has(t.id)) : -1;
  if (idx >= 0 && idx < s.playerRack.length) {
    s.playerRack[idx] = newTile;
  } else if (s.playerRack.length < 7) {
    s.playerRack.push(newTile);
  } else {
    const availableIdx = s.playerRack.findIndex((t) => !excludedSet.has(t.id));
    s.playerRack[availableIdx >= 0 ? availableIdx : 0] = newTile;
  }
  res.json({ ...serializeSoloScrabble(s), pickedTileId: newTile.id });
});

app.post('/api/rooms/:code/scrabble/admin-pick-letter', requireAdmin, (req: AuthenticatedRequest, res) => {
  const room = getRoom(String(req.params.code ?? ''));
  if (!room) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  const playerId = String(req.body?.playerId ?? '').trim();
  const playerToken = String(req.body?.playerToken ?? '').trim();
  const participant = room.participants.get(playerId);
  if (!participant || participant.token !== playerToken) {
    res.status(403).json({ error: 'Invalid room session credentials.' });
    return;
  }
  participant.isAdmin = true;

  const tileId = typeof req.body?.tileId === 'string' ? req.body.tileId : undefined;
  const letter = String(req.body?.letter ?? '');
  const excludedTileIds = Array.isArray(req.body?.excludedTileIds)
    ? (req.body.excludedTileIds as unknown[]).map((id) => String(id))
    : undefined;

  const result = adminPickScrabbleLetter(room, playerId, letter, tileId, excludedTileIds);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.json({
    state: buildRoomSnapshot(room, playerId),
    pickedTileId: result.pickedTileId,
  });
});

// --- WORDSHAKE SOLO SPRINT ENDPOINTS ---

interface SoloWordshakeSession {
  id: string;
  grid: string[];
  durationSec: number;
  endsAt: number;
  score: number;
  words: Array<{ word: string; points: number }>;
  status: 'PLAYING' | 'FINISHED';
}

const soloWordshakeSessions = new Map<string, SoloWordshakeSession>();

app.post('/api/wordshake/solo/start', (req, res) => {
  const rawDuration = Number(req.body?.durationSec);
  const durationSec = Number.isFinite(rawDuration)
    ? Math.max(60, Math.min(600, Math.round(rawDuration)))
    : 180;
  const session: SoloWordshakeSession = {
    id: `wsh-${crypto.randomBytes(6).toString('hex')}`,
    grid: generateWordshakeGrid(),
    durationSec,
    endsAt: Date.now() + durationSec * 1000,
    score: 0,
    words: [],
    status: 'PLAYING',
  };
  soloWordshakeSessions.set(session.id, session);
  res.json({
    sessionId: session.id,
    grid: session.grid,
    durationSec: session.durationSec,
    endsAt: session.endsAt,
    score: session.score,
    words: session.words,
    status: session.status,
  });
});

app.post('/api/wordshake/solo/submit', (req, res) => {
  const s = soloWordshakeSessions.get(String(req.body?.sessionId ?? ''));
  if (!s) {
    res.status(404).json({ error: 'Wordshake session not found.' });
    return;
  }
  if (s.status !== 'PLAYING' || Date.now() > s.endsAt + 1200) {
    s.status = 'FINISHED';
    res.status(400).json({ error: 'Time is up! Start a new Wordshake sprint.' });
    return;
  }

  const raw = String(req.body?.word ?? '').trim();
  const lower = raw.toLowerCase();
  const upper = raw.toUpperCase();

  if (!/^[a-z]{3,16}$/.test(lower)) {
    res.status(400).json({ error: 'Words must be 3 to 16 letters long.' });
    return;
  }
  if (!canBuildWordFromGrid(s.grid, upper)) {
    res.status(400).json({ error: `"${upper}" cannot be formed from the current 4×4 grid.` });
    return;
  }
  if (s.words.some((w) => w.word === upper)) {
    res.status(400).json({ error: `You already found "${upper}".` });
    return;
  }
  if (!isValidEnglishWord(lower)) {
    res.status(400).json({ error: `"${upper}" was not found in our English dictionary.` });
    return;
  }

  const points = scoreWordshakeWord(lower);
  const entry = { word: upper, points };
  s.words.unshift(entry);
  s.score += points;

  res.json({
    sessionId: s.id,
    grid: s.grid,
    durationSec: s.durationSec,
    endsAt: s.endsAt,
    score: s.score,
    words: s.words,
    status: s.status,
    accepted: entry,
  });
});

app.post('/api/wordshake/solo/finish', (req, res) => {
  const s = soloWordshakeSessions.get(String(req.body?.sessionId ?? ''));
  if (!s) {
    res.status(404).json({ error: 'Wordshake session not found.' });
    return;
  }
  s.status = 'FINISHED';
  res.json({
    sessionId: s.id,
    grid: s.grid,
    durationSec: s.durationSec,
    endsAt: s.endsAt,
    score: s.score,
    words: s.words,
    status: s.status,
  });
});

// --- MULTIPLAYER ROOM REST ENDPOINTS ---

app.post('/api/rooms/create', (req, res) => {
  try {
    const mode = req.body?.mode as RoomMode;
    if (!['contexto', 'scrabble', 'quiz', 'wordshake'].includes(mode)) {
      res.status(400).json({ error: 'Invalid room mode.' });
      return;
    }
    const hostName = String(req.body?.hostName ?? 'Host').trim() || 'Host';
    const { room, playerId, playerToken } = createRoom({
      mode,
      hostName,
      title: req.body?.title ? String(req.body.title) : undefined,
      contextoTier: req.body?.contextoTier,
      customTargetWord: req.body?.customTargetWord,
      quizId: req.body?.quizId,
      scrabbleVariant: req.body?.scrabbleVariant === 'team' ? 'team' : 'normal',
      teamCount: req.body?.teamCount,
      teamNames: Array.isArray(req.body?.teamNames) ? req.body.teamNames : undefined,
      wordshakeDurationSec: req.body?.wordshakeDurationSec,
    });
    res.status(201).json({
      code: room.code,
      playerId,
      playerToken,
      state: buildRoomSnapshot(room, playerId),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to create room.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/rooms/join', (req, res) => {
  try {
    const code = String(req.body?.code ?? '').trim();
    const playerName = String(req.body?.playerName ?? '').trim();
    const teamId = req.body?.teamId ? String(req.body.teamId) : undefined;
    if (!code) {
      res.status(400).json({ error: 'Enter a 6-character room code.' });
      return;
    }
    if (!playerName) {
      res.status(400).json({ error: 'Please enter your nickname.' });
      return;
    }
    const { room, playerId, playerToken } = joinRoom(code, playerName, teamId);
    res.json({
      code: room.code,
      playerId,
      playerToken,
      state: buildRoomSnapshot(room, playerId),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to join room.';
    res.status(404).json({ error: message });
  }
});

app.post('/api/rooms/:code/leave', (req, res) => {
  const room = getRoom(String(req.params.code ?? ''));
  if (!room) {
    res.json({ ok: true });
    return;
  }
  const playerId = String(req.body?.playerId ?? '').trim();
  const playerToken = String(req.body?.playerToken ?? '').trim();
  const participant = room.participants.get(playerId);
  if (!participant || participant.token !== playerToken) {
    res.status(403).json({ error: 'Invalid room session credentials.' });
    return;
  }
  removeParticipantFromRoom(room, playerId, 'left');
  res.json({ ok: true });
});

// --- HTTP + WEBSOCKET + VITE MIDDLEWARE ---

async function startServer() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let attachedRoom: GameRoom | null = null;
    let attachedPlayerId: string | null = null;

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type: string;
          code?: string;
          playerId?: string;
          token?: string;
          authToken?: string;
          payload?: Record<string, unknown>;
        };

        if (msg.type === 'room:auth') {
          const room = attachSocketToRoom(
            ws,
            String(msg.code || ''),
            String(msg.playerId || ''),
            String(msg.token || ''),
            typeof msg.authToken === 'string' ? msg.authToken : undefined
          );
          if (room) {
            attachedRoom = room;
            attachedPlayerId = String(msg.playerId);
          }
          return;
        }

        if (!attachedRoom || !attachedPlayerId) {
          ws.send(JSON.stringify({ type: 'room:error', message: 'Not connected to a room session.' }));
          return;
        }

        if (msg.type === 'room:leave') {
          const roomToLeave = attachedRoom;
          const pidToLeave = attachedPlayerId;
          attachedRoom = null;
          attachedPlayerId = null;
          removeParticipantFromRoom(roomToLeave, pidToLeave, 'left');
          return;
        }

        await handleRoomMessage(ws, attachedRoom, attachedPlayerId, msg);
      } catch {
        ws.send(JSON.stringify({ type: 'room:error', message: 'Malformed WebSocket message.' }));
      }
    });

    ws.on('close', () => {
      detachSocket(attachedRoom, attachedPlayerId);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Lexicon server listening on http://localhost:${PORT}`);
  });
}

startServer();
