import { useEffect, useState, type FormEvent } from 'react';
import { ClipboardList, FileText, Plus, Puzzle, X } from 'lucide-react';
import { playTone } from '../lib/audio';
import type {
  AssignmentRecord,
  AuthUser,
  ClassRecord,
  ContextoGuess,
  NavTab,
  QuizRecord,
  SubmissionRecord,
} from '../types';

interface AssignmentsViewProps {
  authUser: AuthUser | null;
  authToken: string | null;
  myClasses: ClassRecord[];
  onOpenAccountModal: () => void;
  onNavigate: (tab: NavTab) => void;
}

function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
}

export function AssignmentsView({
  authUser,
  authToken,
  myClasses,
  onOpenAccountModal,
  onNavigate,
}: AssignmentsViewProps) {
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterClassId, setFilterClassId] = useState<string>('ALL');
  const [error, setError] = useState<string | null>(null);

  // Teacher create assignment form
  const [showCreate, setShowCreate] = useState(false);
  const [targetClassId, setTargetClassId] = useState('');
  const [asgTitle, setAsgTitle] = useState('');
  const [asgKind, setAsgKind] = useState<AssignmentRecord['kind']>('essay');
  const [asgInstructions, setAsgInstructions] = useState('');
  const [asgTargetWords, setAsgTargetWords] = useState(120);
  const [asgSecretWord, setAsgSecretWord] = useState('');
  const [asgQuizId, setAsgQuizId] = useState('');
  const [asgDueDate, setAsgDueDate] = useState('Next Friday');
  const [creating, setCreating] = useState(false);

  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);

  // Student essay modal
  const [essayAssignment, setEssayAssignment] = useState<AssignmentRecord | null>(null);
  const [essayDraft, setEssayDraft] = useState('');
  const [submittingEssay, setSubmittingEssay] = useState(false);
  const [essayError, setEssayError] = useState<string | null>(null);

  // Student inline puzzle runner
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

  // Teacher grading modal
  const [gradingAssignment, setGradingAssignment] = useState<AssignmentRecord | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [gradeInputs, setGradeInputs] = useState<Record<string, { grade: string; feedback: string }>>({});
  const [savingGradeId, setSavingGradeId] = useState<string | null>(null);

  const isEducator = authUser?.role === 'teacher' || authUser?.role === 'admin';

  const loadAssignments = async () => {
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
    loadAssignments();
  }, [authUser?.id, authToken, myClasses.length]);

  useEffect(() => {
    if (!targetClassId && myClasses.length > 0) {
      setTargetClassId(myClasses[0].id);
    }
  }, [myClasses]);

  const handleCreateAssignment = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken || !targetClassId) {
      setError('Create a class first in Teachers & Classes before posting an assignment.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/classes/${targetClassId}/assignments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title: asgTitle,
          kind: asgKind,
          instructions: asgInstructions,
          targetWordCount: asgKind === 'essay' ? asgTargetWords : 0,
          targetSecretWord: asgKind === 'contexto' ? asgSecretWord : '',
          quizId: asgKind === 'quiz' ? asgQuizId : '',
          dueDate: asgDueDate,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not post assignment.');
        return;
      }
      setAsgTitle('');
      setAsgInstructions('');
      setAsgSecretWord('');
      setShowCreate(false);
      playTone('chime');
      await loadAssignments();
    } finally {
      setCreating(false);
    }
  };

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
      await loadAssignments();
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
      const data = (await res.json()) as { error?: string; guesses?: ContextoGuess[]; solved?: boolean };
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
        await loadAssignments();
      }
    } finally {
      setSubmittingPuzzle(false);
    }
  };

  const openSubmissionsReview = async (asg: AssignmentRecord) => {
    if (!authToken) return;
    setGradingAssignment(asg);
    setLoadingSubmissions(true);
    try {
      const res = await fetch(`/api/assignments/${asg.id}/submissions`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { submissions?: SubmissionRecord[] };
      if (res.ok && data.submissions) {
        setSubmissions(data.submissions);
        const init: Record<string, { grade: string; feedback: string }> = {};
        for (const s of data.submissions) {
          init[s.id] = { grade: s.grade || '', feedback: s.teacherFeedback || '' };
        }
        setGradeInputs(init);
      }
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const handleSaveGrade = async (subId: string) => {
    if (!authToken || !gradingAssignment) return;
    const vals = gradeInputs[subId] || { grade: '', feedback: '' };
    setSavingGradeId(subId);
    try {
      const res = await fetch(`/api/submissions/${subId}/grade`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ grade: vals.grade, teacherFeedback: vals.feedback }),
      });
      if (res.ok) {
        playTone('chime');
        await openSubmissionsReview(gradingAssignment);
      }
    } finally {
      setSavingGradeId(null);
    }
  };

  if (!authUser) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <div className="bg-white border-2 border-[#FCD34D] rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center mx-auto">
            <ClipboardList className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">Assignments</h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Sign in or make a student or teacher account to view class essays, puzzles, and grades.
          </p>
          <button
            type="button"
            onClick={onOpenAccountModal}
            className="px-6 py-2.5 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
          >
            Make Account / Sign In
          </button>
        </div>
      </div>
    );
  }

  const visibleAssignments =
    filterClassId === 'ALL'
      ? assignments
      : assignments.filter((a) => a.classId === filterClassId);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Assignments</h1>
          <p className="text-sm text-slate-600 mt-1">
            {isEducator
              ? 'Post essays and word puzzles across your classes and grade student work.'
              : 'All essays and puzzles assigned across your enrolled classes.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {myClasses.length > 0 && (
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              aria-label="Filter assignments by class"
              className="px-4 py-2 text-xs font-bold bg-[#F4F7FC] border border-slate-300 rounded-full"
            >
              <option value="ALL">All My Classes ({myClasses.length})</option>
              {myClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          {isEducator && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-full"
            >
              <Plus className="w-4 h-4" />
              <span>Post Assignment</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {error}
        </p>
      )}

      {isEducator && showCreate && (
        <form
          onSubmit={handleCreateAssignment}
          className="bg-white border-2 border-[#3B6FF5] rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-slate-900">New Assignment</h2>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-xs font-bold text-slate-500 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>

          {myClasses.length === 0 ? (
            <div className="text-sm text-slate-600 flex items-center justify-between gap-3 bg-[#F4F7FC] rounded-xl p-4">
              <span>You have no classes yet. Create a class first to post assignments.</span>
              <button
                type="button"
                onClick={() => onNavigate('classes')}
                className="px-4 py-1.5 text-xs font-bold text-white bg-[#3B6FF5] rounded-full shrink-0"
              >
                Create Class
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Class</label>
                  <select
                    value={targetClassId}
                    onChange={(e) => setTargetClassId(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
                  >
                    {myClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Title</label>
                  <input
                    type="text"
                    value={asgTitle}
                    onChange={(e) => setAsgTitle(e.target.value)}
                    placeholder="Assignment title"
                    required
                    className="w-full px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Type</label>
                  <select
                    value={asgKind}
                    onChange={(e) => setAsgKind(e.target.value as AssignmentRecord['kind'])}
                    className="w-full px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
                  >
                    <option value="essay">Essay Writing</option>
                    <option value="contexto">Contexto Puzzle</option>
                    <option value="quiz">English Quiz</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Instructions</label>
                <textarea
                  rows={3}
                  value={asgInstructions}
                  onChange={(e) => setAsgInstructions(e.target.value)}
                  placeholder="Describe the essay prompt or puzzle goal…"
                  className="w-full px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {asgKind === 'essay' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Target Word Count</label>
                    <input
                      type="number"
                      min={10}
                      max={3000}
                      value={asgTargetWords}
                      onChange={(e) => setAsgTargetWords(Number(e.target.value))}
                      className="w-full px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
                    />
                  </div>
                )}
                {asgKind === 'contexto' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Secret Word (optional)</label>
                    <input
                      type="text"
                      value={asgSecretWord}
                      onChange={(e) => setAsgSecretWord(e.target.value)}
                      placeholder="e.g. lantern"
                      className="w-full px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
                    />
                  </div>
                )}
                {asgKind === 'quiz' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Linked Quiz</label>
                    <select
                      value={asgQuizId}
                      onChange={(e) => setAsgQuizId(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
                    >
                      <option value="">First available quiz</option>
                      {quizzes.map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="text"
                    value={asgDueDate}
                    onChange={(e) => setAsgDueDate(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={creating}
                  className="px-6 py-2.5 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full disabled:opacity-60"
                >
                  {creating ? 'Posting…' : 'Publish Assignment'}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-sm text-slate-500">
          Loading assignments…
        </div>
      ) : visibleAssignments.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-600">
            {myClasses.length === 0
              ? isEducator
                ? 'You have not created a class or posted any assignments yet.'
                : 'You have not joined any classes yet. Join a class to see your assignments.'
              : 'No assignments have been posted in your classes yet.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('classes')}
            className="px-5 py-2 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
          >
            Go to Teachers &amp; Classes
          </button>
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
                  isEssay ? 'border-[#FCD34D] bg-[#FEFCE8]' : 'border-[#FB7150] bg-[#FFF5F2]'
                }`}
              >
                <div className="bg-white rounded-xl p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full ${
                          isEssay ? 'bg-[#FEF3C7] text-[#B45309]' : 'bg-[#FFE4DE] text-[#C2410C]'
                        }`}
                      >
                        {isEssay ? <FileText className="w-3.5 h-3.5" /> : <Puzzle className="w-3.5 h-3.5" />}
                        <span className="capitalize">{asg.kind}</span>
                      </span>
                      <span className="text-xs font-bold text-[#3B6FF5]">
                        {asg.className || 'Class'} · Due {asg.dueDate}
                      </span>
                    </div>

                    <h2 className="text-lg font-extrabold text-slate-900 mt-3">{asg.title}</h2>
                    <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{asg.instructions}</p>

                    {sub && (
                      <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
                        <p className="font-bold text-emerald-900">
                          {sub.status === 'graded' ? `Graded: ${sub.grade || 'Reviewed'}` : 'Submitted'}
                        </p>
                        {isEssay ? (
                          <p className="text-emerald-800">{sub.wordCount} words submitted</p>
                        ) : (
                          <p className="text-emerald-800">
                            {sub.puzzleSummary} · Score {sub.puzzleScore}
                          </p>
                        )}
                        {sub.teacherFeedback && (
                          <p className="text-emerald-900 italic">&ldquo;{sub.teacherFeedback}&rdquo;</p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    {!isEducator &&
                      (isEssay ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEssayAssignment(asg);
                            setEssayDraft(asg.mySubmission?.essayText || '');
                            setEssayError(null);
                          }}
                          className="flex-1 py-2.5 px-4 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
                        >
                          {sub ? 'Edit / View Essay' : 'Write Essay'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openPuzzleRunner(asg)}
                          className="flex-1 py-2.5 px-4 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
                        >
                          {sub ? 'Replay Puzzle' : 'Start & Submit Puzzle'}
                        </button>
                      ))}

                    {isEducator && (
                      <button
                        type="button"
                        onClick={() => openSubmissionsReview(asg)}
                        className="flex-1 py-2.5 px-4 text-xs font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-full"
                      >
                        View &amp; Grade Submissions
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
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
            {essayError && <p className="text-xs text-red-700 bg-red-50 rounded-xl px-3 py-2">{essayError}</p>}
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
                <p className="text-xs font-bold text-[#FB7150] uppercase">{puzzleAssignment.kind} Assignment</p>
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

                {ctxError && <p className="text-xs text-red-700 bg-red-50 rounded-xl px-3 py-2">{ctxError}</p>}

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
                          Math.round((quizRunnerCorrectCount / quizRunnerQuiz.questions.length) * 100),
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
                            if (quizRunnerIdx + 1 >= quizRunnerQuiz.questions.length) setQuizRunnerDone(true);
                            else {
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

      {/* Grading Modal */}
      {gradingAssignment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl max-h-[88vh] overflow-y-auto bg-white rounded-2xl border-2 border-[#FACC15] shadow-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-[#B45309] uppercase">Student Submissions</p>
                <h3 className="text-xl font-extrabold text-slate-900">{gradingAssignment.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setGradingAssignment(null)}
                className="p-2 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingSubmissions ? (
              <p className="text-sm text-slate-500">Loading submissions…</p>
            ) : submissions.length === 0 ? (
              <p className="text-sm text-slate-600 bg-[#F4F7FC] rounded-xl p-6 text-center">
                No students have submitted work for this assignment yet.
              </p>
            ) : (
              <div className="space-y-4">
                {submissions.map((sub) => (
                  <div key={sub.id} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-[#F4F7FC]">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-slate-900 text-sm">{sub.studentName}</p>
                      <span className="text-xs font-semibold text-slate-600">
                        {gradingAssignment.kind === 'essay'
                          ? `${sub.wordCount} words`
                          : `${sub.puzzleSummary} (Score: ${sub.puzzleScore})`}
                      </span>
                    </div>
                    {sub.essayText && (
                      <div className="bg-white border border-slate-200 rounded-xl p-3 text-sm text-slate-800 whitespace-pre-wrap">
                        {sub.essayText}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-center">
                      <input
                        type="text"
                        value={gradeInputs[sub.id]?.grade ?? ''}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [sub.id]: { ...(prev[sub.id] || { feedback: '' }), grade: e.target.value },
                          }))
                        }
                        placeholder="Grade (e.g. A)"
                        className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                      />
                      <input
                        type="text"
                        value={gradeInputs[sub.id]?.feedback ?? ''}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [sub.id]: { ...(prev[sub.id] || { grade: '' }), feedback: e.target.value },
                          }))
                        }
                        placeholder="Teacher feedback…"
                        className="sm:col-span-2 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                      />
                      <button
                        type="button"
                        disabled={savingGradeId === sub.id}
                        onClick={() => handleSaveGrade(sub.id)}
                        className="py-2 px-4 text-xs font-bold text-white bg-[#3B6FF5] rounded-xl"
                      >
                        {savingGradeId === sub.id ? 'Saving…' : 'Save Grade'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
