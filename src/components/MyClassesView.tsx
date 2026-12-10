import { useEffect, useState, type FormEvent } from 'react';
import {
  BookOpen,
  ClipboardList,
  FileText,
  GraduationCap,
  MessageSquare,
  Puzzle,
  Users,
  X,
} from 'lucide-react';
import { playTone } from '../lib/audio';
import type {
  AssignmentRecord,
  AuthUser,
  ClassRecord,
  ContextoGuess,
  NavTab,
  QuizRecord,
} from '../types';

interface MyClassesViewProps {
  authUser: AuthUser | null;
  authToken: string | null;
  myClasses: ClassRecord[];
  onOpenClassWorkspace: (cls: ClassRecord) => void;
  onOpenClassChat: (classId: string) => void;
  onNavigate: (tab: NavTab) => void;
}

function getLogoBadgeClass(color: string) {
  switch (color) {
    case 'amber':
      return 'bg-[#E5AD40] text-slate-900';
    case 'coral':
      return 'bg-[#B91C1C] text-white';
    case 'emerald':
      return 'bg-[#2E6F40] text-white';
    case 'violet':
      return 'bg-indigo-600 text-white';
    default:
      return 'bg-[#2563EB] text-white';
  }
}

function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
}

export function MyClassesView({
  authUser,
  authToken,
  myClasses,
  onOpenClassWorkspace,
  onOpenClassChat,
  onNavigate,
}: MyClassesViewProps) {
  const [selectedClassId, setSelectedClassId] = useState<string>('ALL');
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // Essay writer modal state
  const [essayAssignment, setEssayAssignment] = useState<AssignmentRecord | null>(null);
  const [essayDraft, setEssayDraft] = useState('');
  const [submittingEssay, setSubmittingEssay] = useState(false);
  const [essayError, setEssayError] = useState<string | null>(null);

  // Puzzle runner modal state
  const [puzzleAssignment, setPuzzleAssignment] = useState<AssignmentRecord | null>(null);
  const [ctxSessionId, setCtxSessionId] = useState<string | null>(null);
  const [ctxGuesses, setCtxGuesses] = useState<ContextoGuess[]>([]);
  const [ctxGuessInput, setCtxGuessInput] = useState('');
  const [ctxSolved, setCtxSolved] = useState(false);
  const [ctxError, setCtxError] = useState<string | null>(null);
  const [ctxBusy, setCtxBusy] = useState(false);

  const [quizRunnerQuiz, setQuizRunnerQuiz] = useState<QuizRecord | null>(null);
  const [quizRunnerIdx, setQuizRunnerIdx] = useState(0);
  const [quizRunnerPicked, setQuizRunnerPicked] = useState<number | null>(null);
  const [quizRunnerCorrectCount, setQuizRunnerCorrectCount] = useState(0);
  const [quizRunnerDone, setQuizRunnerDone] = useState(false);
  const [submittingPuzzle, setSubmittingPuzzle] = useState(false);

  const loadMyAssignments = async () => {
    if (!authToken || !authUser) {
      setAssignments([]);
      return;
    }
    setLoading(true);
    try {
      const [aRes, qRes] = await Promise.all([
        fetch('/api/my/assignments', { headers: { Authorization: `Bearer ${authToken}` } }),
        fetch('/api/quizzes', { headers: { Authorization: `Bearer ${authToken}` } }),
      ]);
      if (aRes.ok) {
        const aData = (await aRes.json()) as { assignments?: AssignmentRecord[] };
        setAssignments(aData.assignments || []);
      }
      if (qRes.ok) {
        const qData = (await qRes.json()) as { quizzes?: QuizRecord[] };
        setQuizzes(qData.quizzes || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMyAssignments();
  }, [authUser?.id, authToken, myClasses.length]);

  const handleSubmitEssay = async (e: FormEvent) => {
    e.preventDefault();
    if (!essayAssignment || !authToken) return;
    setEssayError(null);
    setSubmittingEssay(true);
    try {
      const res = await fetch(`/api/assignments/${essayAssignment.id}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ essayText: essayDraft }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setEssayError(data.error || 'Could not submit essay.');
        return;
      }
      playTone('success');
      setEssayAssignment(null);
      await loadMyAssignments();
    } finally {
      setSubmittingEssay(false);
    }
  };

  const openPuzzleRunner = async (asg: AssignmentRecord) => {
    setPuzzleAssignment(asg);
    setCtxError(null);

    if (asg.kind === 'contexto') {
      setCtxGuesses([]);
      setCtxSolved(false);
      setCtxGuessInput('');
      setCtxBusy(true);
      try {
        const res = await fetch('/api/contexto/solo/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tier: 'Everyday',
            customTargetWord: asg.targetSecretWord || undefined,
          }),
        });
        const data = (await res.json()) as { sessionId?: string; error?: string };
        if (res.ok && data.sessionId) setCtxSessionId(data.sessionId);
        else setCtxError(data.error || 'Could not start Contexto puzzle.');
      } finally {
        setCtxBusy(false);
      }
    } else if (asg.kind === 'quiz') {
      const found = quizzes.find((q) => q.id === asg.quizId) || quizzes[0] || null;
      setQuizRunnerQuiz(found);
      setQuizRunnerIdx(0);
      setQuizRunnerPicked(null);
      setQuizRunnerCorrectCount(0);
      setQuizRunnerDone(false);
    }
  };

  const handleContextoGuess = async (e: FormEvent) => {
    e.preventDefault();
    if (!ctxSessionId || !ctxGuessInput.trim() || ctxSolved) return;
    setCtxError(null);
    setCtxBusy(true);
    try {
      const res = await fetch('/api/contexto/solo/guess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: ctxSessionId, word: ctxGuessInput.trim() }),
      });
      const data = (await res.json()) as {
        error?: string;
        guesses?: ContextoGuess[];
        solved?: boolean;
      };
      if (!res.ok) {
        setCtxError(data.error || 'Guess rejected.');
        return;
      }
      setCtxGuessInput('');
      if (data.guesses) setCtxGuesses(data.guesses);
      if (data.solved) {
        setCtxSolved(true);
        playTone('success');
      } else {
        playTone('tile');
      }
    } finally {
      setCtxBusy(false);
    }
  };

  const handleContextoHint = async () => {
    if (!ctxSessionId || ctxSolved) return;
    setCtxBusy(true);
    try {
      const res = await fetch('/api/contexto/solo/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: ctxSessionId }),
      });
      const data = (await res.json()) as { error?: string; guesses?: ContextoGuess[] };
      if (!res.ok) setCtxError(data.error || 'Hint unavailable.');
      else if (data.guesses) setCtxGuesses(data.guesses);
    } finally {
      setCtxBusy(false);
    }
  };

  const submitPuzzleResult = async (score: number, summary: string) => {
    if (!puzzleAssignment || !authToken) return;
    setSubmittingPuzzle(true);
    try {
      const res = await fetch(`/api/assignments/${puzzleAssignment.id}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ puzzleScore: score, puzzleSummary: summary }),
      });
      if (res.ok) {
        playTone('success');
        setPuzzleAssignment(null);
        await loadMyAssignments();
      }
    } finally {
      setSubmittingPuzzle(false);
    }
  };

  const visibleAssignments =
    selectedClassId === 'ALL'
      ? assignments
      : assignments.filter((a) => a.classId === selectedClassId);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-6">
      <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center shrink-0">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">My Classes</h1>
            <p className="text-sm text-slate-600 mt-0.5">
              View your joined classes and complete essays, quizzes, and word puzzles.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('classes')}
          className="px-5 py-2.5 text-xs font-bold text-slate-900 bg-[#E5AD40] hover:bg-[#D4982A] rounded-full whitespace-nowrap shrink-0"
        >
          Find More Classes
        </button>
      </div>

      {/* Enrolled Classes Cards */}
      {myClasses.length === 0 ? (
        <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-10 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-[#2563EB] mx-auto" />
          <p className="text-base font-bold text-slate-900">You have not joined any classes yet</p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Browse Teachers &amp; Classes or enter a join code from your teacher to see your classes and assignments here.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('classes')}
            className="px-6 py-2.5 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full"
          >
            Browse Teachers &amp; Classes
          </button>
        </div>
      ) : (
        <>
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">
                Enrolled Classes ({myClasses.length})
              </h2>
              {selectedClassId !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedClassId('ALL')}
                  className="text-xs font-bold text-[#2563EB] hover:underline"
                >
                  Show all class assignments
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {myClasses.map((cls) => {
                const classAssignmentCount = assignments.filter((a) => a.classId === cls.id).length;
                const isSelected = selectedClassId === cls.id;
                return (
                  <article
                    key={cls.id}
                    className={`rounded-2xl border-2 p-2.5 transition-colors ${
                      isSelected
                        ? 'border-[#2563EB] bg-[#EEF4FF]'
                        : 'border-[#E5AD40] bg-[#FEFCE8]'
                    }`}
                  >
                    <div className="bg-[#FFFDF9] rounded-xl p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center font-extrabold text-xs shrink-0 ${getLogoBadgeClass(
                            cls.logoColor
                          )}`}
                        >
                          {cls.logoText}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-extrabold text-slate-900 text-base truncate">{cls.name}</h3>
                          <p className="text-xs text-slate-500 truncate">
                            {cls.teacherName} · {classAssignmentCount}{' '}
                            {classAssignmentCount === 1 ? 'assignment' : 'assignments'}
                          </p>
                          <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Users className="w-3 h-3" />
                            <span>{cls.memberCount} students</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedClassId((prev) => (prev === cls.id ? 'ALL' : cls.id))
                          }
                          className={`flex-1 py-2 px-3 text-xs font-bold rounded-full ${
                            isSelected
                              ? 'bg-[#2563EB] text-white'
                              : 'bg-[#FAF7F0] text-slate-800 hover:bg-[#EFE9DC]'
                          }`}
                        >
                          {isSelected ? 'Showing Assignments' : 'Filter Assignments'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenClassChat(cls.id)}
                          title="Open Class Chat"
                          className="p-2 text-[#2563EB] bg-[#EEF4FF] hover:bg-[#DCE7FE] rounded-full"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenClassWorkspace(cls)}
                          className="py-2 px-3 text-xs font-bold text-[#2563EB] hover:underline"
                        >
                          Open
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Assignments for Student's Classes */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-[#3B6FF5]" />
                <span>
                  {selectedClassId === 'ALL'
                    ? 'Class Assignments'
                    : `${myClasses.find((c) => c.id === selectedClassId)?.name || 'Class'} Assignments`}
                </span>
              </h2>
              <span className="text-xs font-bold text-slate-500">
                {visibleAssignments.length} {visibleAssignments.length === 1 ? 'task' : 'tasks'}
              </span>
            </div>

            {loading ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-sm text-slate-500">
                Loading your class assignments…
              </div>
            ) : visibleAssignments.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
                No assignments posted in {selectedClassId === 'ALL' ? 'your classes' : 'this class'} yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {visibleAssignments.map((asg) => {
                  const isEssay = asg.kind === 'essay';
                  const sub = asg.mySubmission;
                  return (
                    <article
                      key={asg.id}
                      className={`rounded-2xl border-2 p-3 flex flex-col justify-between gap-3 ${
                        isEssay
                          ? 'border-[#E5AD40] bg-[#FEFCE8]'
                          : 'border-[#B91C1C]/40 bg-[#FFF5F5]'
                      }`}
                    >
                      <div className="bg-[#FFFDF9] rounded-xl p-5 flex-1 flex flex-col justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full ${
                                isEssay
                                  ? 'bg-[#FEF3C7] text-[#B45309]'
                                  : 'bg-[#FEE2E2] text-[#B91C1C]'
                              }`}
                            >
                              {isEssay ? (
                                <FileText className="w-3.5 h-3.5" />
                              ) : (
                                <Puzzle className="w-3.5 h-3.5" />
                              )}
                              <span className="capitalize">{asg.kind} Assignment</span>
                            </span>
                            <span className="text-xs font-bold text-[#2563EB]">
                              {asg.className || 'Class'} · Due {asg.dueDate}
                            </span>
                          </div>

                          <h3 className="text-lg font-extrabold text-slate-900 mt-3">{asg.title}</h3>
                          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                            {asg.instructions}
                          </p>

                          {isEssay && asg.targetWordCount > 0 && (
                            <p className="text-xs font-semibold text-slate-500 mt-2">
                              Target length: ~{asg.targetWordCount} words
                            </p>
                          )}

                          {sub && (
                            <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
                              <p className="font-bold text-emerald-900">
                                {sub.status === 'graded'
                                  ? `Graded: ${sub.grade || 'Reviewed'}`
                                  : 'Submitted'}
                              </p>
                              {isEssay ? (
                                <p className="text-emerald-800">{sub.wordCount} words submitted</p>
                              ) : (
                                <p className="text-emerald-800">
                                  {sub.puzzleSummary} · Score {sub.puzzleScore}
                                </p>
                              )}
                              {sub.teacherFeedback && (
                                <p className="text-emerald-900 italic">
                                  &ldquo;{sub.teacherFeedback}&rdquo;
                                </p>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                          {isEssay ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEssayAssignment(asg);
                                setEssayDraft(asg.mySubmission?.essayText || '');
                                setEssayError(null);
                              }}
                              className="flex-1 py-2.5 px-4 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full"
                            >
                              {sub ? 'Edit / View Essay' : 'Write Essay'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openPuzzleRunner(asg)}
                              className="flex-1 py-2.5 px-4 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full"
                            >
                              {sub ? 'Replay Puzzle' : 'Start & Submit Puzzle'}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* Essay Modal */}
      {essayAssignment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitEssay}
            className="w-full max-w-2xl bg-white rounded-2xl border-2 border-[#3B6FF5] shadow-xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-[#3B6FF5] uppercase">Essay Assignment</p>
                <h3 className="text-xl font-extrabold text-slate-900">{essayAssignment.title}</h3>
                <p className="text-sm text-slate-600 mt-1">{essayAssignment.instructions}</p>
              </div>
              <button
                type="button"
                onClick={() => setEssayAssignment(null)}
                className="p-2 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                <span className="text-slate-700">Your Essay</span>
                <span className="font-mono-num text-slate-600">
                  {countWords(essayDraft)} / {essayAssignment.targetWordCount || 100} words
                </span>
              </div>
              <textarea
                rows={10}
                value={essayDraft}
                onChange={(e) => setEssayDraft(e.target.value)}
                placeholder="Write your essay here…"
                required
                className="w-full px-4 py-3 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl focus:outline-none focus:border-[#3B6FF5]"
              />
            </div>
            {essayError && (
              <p className="text-xs text-red-700 bg-red-50 rounded-xl px-3 py-2">{essayError}</p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEssayAssignment(null)}
                className="px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 rounded-full"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingEssay}
                className="px-6 py-2 text-sm font-bold text-white bg-[#3B6FF5] rounded-full disabled:opacity-60"
              >
                {submittingEssay ? 'Submitting…' : 'Submit Essay'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Puzzle Modal */}
      {puzzleAssignment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl border-2 border-[#FB7150] shadow-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-[#FB7150] uppercase">
                  {puzzleAssignment.kind} Assignment
                </p>
                <h3 className="text-xl font-extrabold text-slate-900">{puzzleAssignment.title}</h3>
                <p className="text-sm text-slate-600 mt-1">{puzzleAssignment.instructions}</p>
              </div>
              <button
                type="button"
                onClick={() => setPuzzleAssignment(null)}
                className="p-2 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {puzzleAssignment.kind === 'contexto' && (
              <div className="space-y-4">
                <form onSubmit={handleContextoGuess} className="flex gap-2">
                  <input
                    type="text"
                    value={ctxGuessInput}
                    onChange={(e) => setCtxGuessInput(e.target.value)}
                    disabled={ctxSolved || ctxBusy}
                    placeholder="Type a word guess…"
                    className="flex-1 px-4 py-2.5 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
                  />
                  <button
                    type="submit"
                    disabled={ctxSolved || ctxBusy}
                    className="px-5 py-2.5 text-sm font-bold text-white bg-[#3B6FF5] rounded-xl disabled:opacity-60"
                  >
                    Guess
                  </button>
                  <button
                    type="button"
                    disabled={ctxSolved || ctxBusy}
                    onClick={handleContextoHint}
                    className="px-4 py-2.5 text-sm font-bold text-slate-900 bg-[#FDE047] rounded-xl disabled:opacity-60"
                  >
                    Hint
                  </button>
                </form>

                {ctxError && (
                  <p className="text-xs text-red-700 bg-red-50 rounded-xl px-3 py-2">{ctxError}</p>
                )}

                {ctxSolved && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between gap-3">
                    <p className="text-sm font-extrabold text-emerald-900">
                      Solved in {ctxGuesses.length} guesses!
                    </p>
                    <button
                      type="button"
                      disabled={submittingPuzzle}
                      onClick={() =>
                        submitPuzzleResult(
                          Math.max(40, 100 - Math.max(0, ctxGuesses.length - 1) * 4),
                          `Solved Contexto puzzle in ${ctxGuesses.length} guesses`
                        )
                      }
                      className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 rounded-full"
                    >
                      {submittingPuzzle ? 'Submitting…' : 'Submit Score'}
                    </button>
                  </div>
                )}

                <div className="max-h-60 overflow-y-auto space-y-2">
                  {ctxGuesses.map((g, idx) => (
                    <div
                      key={`${g.word}-${idx}`}
                      className="flex items-center justify-between px-3.5 py-2 rounded-xl border border-slate-200 bg-[#F4F7FC] text-sm"
                    >
                      <span className="font-bold text-slate-900">{g.word}</span>
                      <span className="font-mono-num text-xs font-bold text-slate-700">
                        #{g.rank} · {g.tier}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {puzzleAssignment.kind === 'quiz' && quizRunnerQuiz && (
              <div className="space-y-4">
                {quizRunnerDone ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 text-center space-y-3">
                    <p className="text-lg font-extrabold text-emerald-950">
                      Score: {quizRunnerCorrectCount} / {quizRunnerQuiz.questions.length}
                    </p>
                    <button
                      type="button"
                      disabled={submittingPuzzle}
                      onClick={() =>
                        submitPuzzleResult(
                          Math.round(
                            (quizRunnerCorrectCount / quizRunnerQuiz.questions.length) * 100
                          ),
                          `${quizRunnerCorrectCount}/${quizRunnerQuiz.questions.length} correct on ${quizRunnerQuiz.title}`
                        )
                      }
                      className="px-6 py-2.5 text-sm font-bold text-white bg-emerald-600 rounded-full"
                    >
                      {submittingPuzzle ? 'Submitting…' : 'Submit Quiz Result'}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between text-xs font-bold text-slate-500">
                      <span>{quizRunnerQuiz.title}</span>
                      <span className="font-mono-num">
                        Q{quizRunnerIdx + 1} / {quizRunnerQuiz.questions.length}
                      </span>
                    </div>
                    <p className="text-base font-bold text-slate-900">
                      {quizRunnerQuiz.questions[quizRunnerIdx].prompt}
                    </p>
                    <div className="space-y-2">
                      {quizRunnerQuiz.questions[quizRunnerIdx].options.map((opt, idx) => {
                        const q = quizRunnerQuiz.questions[quizRunnerIdx];
                        const revealed = quizRunnerPicked !== null;
                        const isCorrect = revealed && q.correctIndex === idx;
                        const isWrong = revealed && quizRunnerPicked === idx && q.correctIndex !== idx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={revealed}
                            onClick={() => {
                              setQuizRunnerPicked(idx);
                              if (idx === q.correctIndex) {
                                setQuizRunnerCorrectCount((c) => c + 1);
                                playTone('success');
                              } else {
                                playTone('error');
                              }
                            }}
                            className={`w-full text-left px-4 py-2.5 rounded-xl border text-sm font-medium ${
                              isCorrect
                                ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                                : isWrong
                                  ? 'bg-red-50 border-red-400 text-red-950'
                                  : 'bg-[#F4F7FC] border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {String.fromCharCode(65 + idx)}. {opt}
                          </button>
                        );
                      })}
                    </div>
                    {quizRunnerPicked !== null && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (quizRunnerIdx + 1 >= quizRunnerQuiz.questions.length) {
                              setQuizRunnerDone(true);
                            } else {
                              setQuizRunnerIdx((i) => i + 1);
                              setQuizRunnerPicked(null);
                            }
                          }}
                          className="px-5 py-2 text-xs font-bold text-white bg-[#3B6FF5] rounded-full"
                        >
                          {quizRunnerIdx + 1 >= quizRunnerQuiz.questions.length ? 'Finish' : 'Next'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
