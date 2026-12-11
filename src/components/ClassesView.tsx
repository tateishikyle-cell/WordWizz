import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  Compass,
  Feather,
  FileText,
  GraduationCap,
  HelpCircle,
  Megaphone,
  MessageSquare,
  Plus,
  Puzzle,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { playTone } from '../lib/audio';
import { BroadcastStyleControls } from './BroadcastStyleControls';
import type { BroadcastFontSize } from '../lib/broadcastStyles';
import type {
  AssignmentRecord,
  AuthUser,
  ClassRecord,
  ContextoGuess,
  QuizRecord,
  SubmissionRecord,
  TeacherDirectoryEntry,
} from '../types';

interface ClassesViewProps {
  authUser: AuthUser | null;
  authToken: string | null;
  selectedClassId?: string | null;
  onSelectClassId?: (id: string | null) => void;
  onClassesChanged?: () => void;
  onOpenClassChat?: (classId: string) => void;
  onOpenAccountModal: () => void;
}

const LOGO_COLORS: Array<{ id: ClassRecord['logoColor']; label: string; cls: string }> = [
  { id: 'blue', label: 'Winter Blue', cls: 'bg-[#2563EB] text-white' },
  { id: 'amber', label: 'Warm Gold', cls: 'bg-[#E5AD40] text-slate-900' },
  { id: 'coral', label: 'Holly Crimson', cls: 'bg-[#B91C1C] text-white' },
  { id: 'emerald', label: 'Evergreen', cls: 'bg-[#2E6F40] text-white' },
  { id: 'violet', label: 'Indigo', cls: 'bg-indigo-600 text-white' },
];

const LOGO_ICONS: Array<{ id: string; label: string; Icon: typeof BookOpen }> = [
  { id: 'book', label: 'Book', Icon: BookOpen },
  { id: 'quill', label: 'Quill', Icon: Feather },
  { id: 'compass', label: 'Compass', Icon: Compass },
  { id: 'award', label: 'Award', Icon: Award },
  { id: 'sparkles', label: 'Spark', Icon: Sparkles },
];

function getLogoBadgeClass(color: string) {
  return LOGO_COLORS.find((c) => c.id === color)?.cls || LOGO_COLORS[0].cls;
}

function getLogoIconComponent(iconId: string) {
  return LOGO_ICONS.find((i) => i.id === iconId)?.Icon || BookOpen;
}

function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
}

export function ClassesView({
  authUser,
  authToken,
  selectedClassId,
  onSelectClassId,
  onClassesChanged,
  onOpenClassChat,
  onOpenAccountModal,
}: ClassesViewProps) {
  const [teachers, setTeachers] = useState<TeacherDirectoryEntry[]>([]);
  const [allClasses, setAllClasses] = useState<ClassRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [directoryMessage, setDirectoryMessage] = useState<string | null>(null);
  const [directoryError, setDirectoryError] = useState<string | null>(null);

  // Selected class workspace
  const [selectedClass, setSelectedClass] = useState<ClassRecord | null>(null);
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [confirmDeleteClassId, setConfirmDeleteClassId] = useState<string | null>(null);
  const [deletingClass, setDeletingClass] = useState(false);
  const [confirmDeleteAssignmentId, setConfirmDeleteAssignmentId] = useState<string | null>(null);
  const [deletingAssignment, setDeletingAssignment] = useState(false);
  const [showClassBroadcast, setShowClassBroadcast] = useState(false);
  const [classBroadcastBody, setClassBroadcastBody] = useState('');
  const [classBroadcastColor, setClassBroadcastColor] = useState('#B91C1C');
  const [classBroadcastFontSize, setClassBroadcastFontSize] = useState<BroadcastFontSize>('md');
  const [classBroadcastDurationSec, setClassBroadcastDurationSec] = useState(0);
  const [sendingClassBroadcast, setSendingClassBroadcast] = useState(false);

  // Teacher create class form
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [clsName, setClsName] = useState('');
  const [clsLogoText, setClsLogoText] = useState('');
  const [clsLogoColor, setClsLogoColor] = useState<ClassRecord['logoColor']>('blue');
  const [clsLogoIcon, setClsLogoIcon] = useState('book');
  const [clsDesc, setClsDesc] = useState('');
  const [creatingClass, setCreatingClass] = useState(false);

  // Teacher create assignment form
  const [showCreateAssignment, setShowCreateAssignment] = useState(false);
  const [asgTitle, setAsgTitle] = useState('');
  const [asgKind, setAsgKind] = useState<AssignmentRecord['kind']>('essay');
  const [asgInstructions, setAsgInstructions] = useState('');
  const [asgTargetWords, setAsgTargetWords] = useState(120);
  const [asgSecretWord, setAsgSecretWord] = useState('');
  const [asgQuizId, setAsgQuizId] = useState('');
  const [asgDueDate, setAsgDueDate] = useState('Next Friday');
  const [creatingAssignment, setCreatingAssignment] = useState(false);

  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);

  // Student essay drawer
  const [essayAssignment, setEssayAssignment] = useState<AssignmentRecord | null>(null);
  const [essayDraft, setEssayDraft] = useState('');
  const [submittingEssay, setSubmittingEssay] = useState(false);
  const [essayError, setEssayError] = useState<string | null>(null);

  // Student inline puzzle runner (Contexto & Quiz)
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

  // Teacher submissions & grading view
  const [gradingAssignment, setGradingAssignment] = useState<AssignmentRecord | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [gradeInputs, setGradeInputs] = useState<Record<string, { grade: string; feedback: string }>>({});
  const [savingGradeId, setSavingGradeId] = useState<string | null>(null);

  const isEducator = authUser?.role === 'teacher' || authUser?.role === 'admin';
  const canManageSelectedClass =
    Boolean(selectedClass && authUser) &&
    (authUser?.role === 'admin' || selectedClass?.teacherId === authUser?.id);

  const fetchDirectory = async () => {
    setLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/directory/teachers', { headers });
      const data = (await res.json()) as { teachers?: TeacherDirectoryEntry[]; classes?: ClassRecord[] };
      if (res.ok && data.teachers) {
        setTeachers(data.teachers);
        setAllClasses(data.classes || []);
        if (selectedClass && data.classes) {
          const updated = data.classes.find((c) => c.id === selectedClass.id);
          if (updated) setSelectedClass(updated);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const fetchResources = async () => {
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const qRes = await fetch('/api/quizzes', { headers });
      if (qRes.ok) {
        const qData = (await qRes.json()) as { quizzes?: QuizRecord[] };
        setQuizzes(qData.quizzes || []);
      }
    } catch {
      // Ignore secondary fetch errors
    }
  };

  useEffect(() => {
    fetchDirectory();
    fetchResources();
  }, [authToken, authUser?.id]);

  useEffect(() => {
    if (!selectedClassId) {
      setSelectedClass(null);
      return;
    }
    const match = allClasses.find((c) => c.id === selectedClassId);
    if (match && selectedClass?.id !== match.id) {
      setSelectedClass(match);
      loadAssignments(match.id);
    }
  }, [selectedClassId, allClasses]);

  const loadAssignments = async (classId: string) => {
    setLoadingAssignments(true);
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch(`/api/classes/${classId}/assignments`, { headers });
      const data = (await res.json()) as { assignments?: AssignmentRecord[] };
      if (res.ok && data.assignments) {
        setAssignments(data.assignments);
      }
    } finally {
      setLoadingAssignments(false);
    }
  };

  const openClassWorkspace = (cls: ClassRecord) => {
    setSelectedClass(cls);
    onSelectClassId?.(cls.id);
    setDirectoryError(null);
    setDirectoryMessage(null);
    loadAssignments(cls.id);
  };

  const handleJoinClass = async (payload: { classId?: string; joinCode?: string }) => {
    setDirectoryError(null);
    setDirectoryMessage(null);

    if (!authUser || !authToken || (authUser.role !== 'student' && authUser.role !== 'admin')) {
      setDirectoryError('Make or sign in to a Student or Admin account first to join a class.');
      onOpenAccountModal();
      return;
    }

    try {
      const res = await fetch('/api/classes/join', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string; className?: string };
      if (!res.ok) {
        setDirectoryError(data.error || 'Could not join class.');
        return;
      }
      setJoinCodeInput('');
      setDirectoryMessage(`Entered ${data.className || 'class'}! Open the class below or from your top tabs.`);
      playTone('chime');
      await fetchDirectory();
      onClassesChanged?.();
    } catch {
      setDirectoryError('Network error while joining class.');
    }
  };

  const handleDeleteClass = async (classId: string) => {
    if (!authToken) return;
    setDeletingClass(true);
    setDirectoryError(null);
    try {
      const res = await fetch(`/api/classes/${classId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setDirectoryError(data.error || 'Could not delete class.');
        return;
      }
      setConfirmDeleteClassId(null);
      if (selectedClass?.id === classId) {
        setSelectedClass(null);
        onSelectClassId?.(null);
      }
      setDirectoryMessage('Class deleted.');
      playTone('chime');
      await fetchDirectory();
      onClassesChanged?.();
    } catch {
      setDirectoryError('Network error while deleting class.');
    } finally {
      setDeletingClass(false);
    }
  };

  const handleDeleteAssignment = async (assignmentId: string) => {
    if (!authToken || !selectedClass) return;
    setDeletingAssignment(true);
    setDirectoryError(null);
    try {
      const res = await fetch(`/api/assignments/${assignmentId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setDirectoryError(data.error || 'Could not delete assignment.');
        return;
      }
      setConfirmDeleteAssignmentId(null);
      setDirectoryMessage('Assignment deleted.');
      playTone('chime');
      await loadAssignments(selectedClass.id);
    } catch {
      setDirectoryError('Network error while deleting assignment.');
    } finally {
      setDeletingAssignment(false);
    }
  };

  const handleSendClassBroadcast = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken || !selectedClass || !classBroadcastBody.trim()) return;
    setSendingClassBroadcast(true);
    setDirectoryError(null);
    setDirectoryMessage(null);
    try {
      const res = await fetch('/api/admin/broadcast', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          scope: 'class',
          classId: selectedClass.id,
          body: classBroadcastBody.trim(),
          broadcastColor: classBroadcastColor,
          broadcastFontSize: classBroadcastFontSize,
          broadcastDurationSec: classBroadcastDurationSec,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setDirectoryError(data.error || 'Could not send class broadcast.');
        return;
      }
      setClassBroadcastBody('');
      setShowClassBroadcast(false);
      setDirectoryMessage(`Broadcast posted to ${selectedClass.name}.`);
      playTone('chime');
    } catch {
      setDirectoryError('Network error while broadcasting to class.');
    } finally {
      setSendingClassBroadcast(false);
    }
  };

  const handleCreateClass = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setDirectoryError(null);
    setCreatingClass(true);
    try {
      const res = await fetch('/api/classes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: clsName,
          logoText: clsLogoText,
          logoColor: clsLogoColor,
          logoIcon: clsLogoIcon,
          description: clsDesc,
        }),
      });
      const data = (await res.json()) as { error?: string; classRecord?: ClassRecord };
      if (!res.ok || !data.classRecord) {
        setDirectoryError(data.error || 'Could not create class.');
        return;
      }
      setClsName('');
      setClsDesc('');
      setShowCreateClass(false);
      setDirectoryMessage(`Created ${data.classRecord.name} (${data.classRecord.logoText}). Join code: ${data.classRecord.joinCode}`);
      playTone('chime');
      await fetchDirectory();
      onClassesChanged?.();
    } finally {
      setCreatingClass(false);
    }
  };

  const handleCreateAssignment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedClass || !authToken) return;
    setCreatingAssignment(true);
    setDirectoryError(null);
    try {
      const res = await fetch(`/api/classes/${selectedClass.id}/assignments`, {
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
      const data = (await res.json()) as { error?: string; assignment?: AssignmentRecord };
      if (!res.ok || !data.assignment) {
        setDirectoryError(data.error || 'Could not post assignment.');
        return;
      }
      setAsgTitle('');
      setAsgInstructions('');
      setAsgSecretWord('');
      setShowCreateAssignment(false);
      playTone('chime');
      await loadAssignments(selectedClass.id);
    } finally {
      setCreatingAssignment(false);
    }
  };

  const openEssayWriter = (asg: AssignmentRecord) => {
    if (!authUser || (authUser.role !== 'student' && authUser.role !== 'admin')) {
      onOpenAccountModal();
      return;
    }
    setEssayAssignment(asg);
    setEssayDraft(asg.mySubmission?.essayText || '');
    setEssayError(null);
  };

  const handleSubmitEssay = async (e: FormEvent) => {
    e.preventDefault();
    if (!essayAssignment || !authToken || !selectedClass) return;
    setEssayError(null);
    setSubmittingEssay(true);
    try {
      const res = await fetch(`/api/assignments/${essayAssignment.id}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          essayText: essayDraft,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setEssayError(data.error || 'Could not submit essay.');
        return;
      }
      playTone('success');
      setEssayAssignment(null);
      await loadAssignments(selectedClass.id);
    } catch {
      setEssayError('Network error while submitting essay.');
    } finally {
      setSubmittingEssay(false);
    }
  };

  const openPuzzleRunner = async (asg: AssignmentRecord) => {
    if (!authUser || (authUser.role !== 'student' && authUser.role !== 'admin')) {
      onOpenAccountModal();
      return;
    }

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
        if (res.ok && data.sessionId) {
          setCtxSessionId(data.sessionId);
        } else {
          setCtxError(data.error || 'Could not start Contexto puzzle.');
        }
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

  const handleAssignmentContextoGuess = async (e: FormEvent) => {
    e.preventDefault();
    if (!ctxSessionId || !ctxGuessInput.trim() || ctxSolved) return;
    setCtxError(null);
    setCtxBusy(true);
    try {
      const res = await fetch('/api/contexto/solo/guess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: ctxSessionId,
          word: ctxGuessInput.trim(),
        }),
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

  const handleAssignmentContextoHint = async () => {
    if (!ctxSessionId || ctxSolved) return;
    setCtxBusy(true);
    setCtxError(null);
    try {
      const res = await fetch('/api/contexto/solo/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: ctxSessionId }),
      });
      const data = (await res.json()) as { error?: string; guesses?: ContextoGuess[] };
      if (!res.ok) {
        setCtxError(data.error || 'Could not load hint.');
        return;
      }
      if (data.guesses) setCtxGuesses(data.guesses);
    } finally {
      setCtxBusy(false);
    }
  };

  const submitPuzzleResult = async (score: number, summary: string) => {
    if (!puzzleAssignment || !authToken || !selectedClass) return;
    setSubmittingPuzzle(true);
    try {
      const res = await fetch(`/api/assignments/${puzzleAssignment.id}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          puzzleScore: score,
          puzzleSummary: summary,
        }),
      });
      if (res.ok) {
        playTone('success');
        setPuzzleAssignment(null);
        await loadAssignments(selectedClass.id);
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
        const initGrades: Record<string, { grade: string; feedback: string }> = {};
        for (const s of data.submissions) {
          initGrades[s.id] = { grade: s.grade || '', feedback: s.teacherFeedback || '' };
        }
        setGradeInputs(initGrades);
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
        body: JSON.stringify({
          grade: vals.grade,
          teacherFeedback: vals.feedback,
        }),
      });
      if (res.ok) {
        playTone('chime');
        await openSubmissionsReview(gradingAssignment);
      }
    } finally {
      setSavingGradeId(null);
    }
  };

  const filteredTeachers = teachers
    .map((t) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return t;
      const teacherMatch = t.name.toLowerCase().includes(q);
      const matchingClasses = t.classes.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.logoText.toLowerCase().includes(q) ||
          c.joinCode.toLowerCase().includes(q)
      );
      if (teacherMatch) return t;
      if (matchingClasses.length > 0) return { ...t, classes: matchingClasses };
      return null;
    })
    .filter((t): t is TeacherDirectoryEntry => Boolean(t));

  // --- SELECTED CLASS WORKSPACE ---
  if (selectedClass) {
    const LogoIcon = getLogoIconComponent(selectedClass.logoIcon);
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-6">
        <button
          type="button"
          onClick={() => {
            setSelectedClass(null);
            onSelectClassId?.(null);
          }}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-[#2563EB] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Teachers &amp; Classes</span>
        </button>

        {/* Class Hero Card */}
        <section className="bg-[#FFFDF9] border-2 border-[#E5DFD3] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-xs">
          <div className="flex items-center gap-4">
            <div
              className={`w-16 h-16 rounded-2xl flex flex-col items-center justify-center font-extrabold shrink-0 shadow-xs ${getLogoBadgeClass(
                selectedClass.logoColor
              )}`}
            >
              <LogoIcon className="w-5 h-5 mb-0.5" />
              <span className="text-xs tracking-wider">{selectedClass.logoText}</span>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500">
                {selectedClass.teacherName} · {selectedClass.memberCount} students · Code{' '}
                <span className="font-mono-num text-slate-900">{selectedClass.joinCode}</span>
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">{selectedClass.name}</h1>
              {selectedClass.description && (
                <p className="text-sm text-slate-600 mt-1">{selectedClass.description}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {selectedClass.joined ? (
              <span className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-full">
                <CheckCircle2 className="w-4 h-4" />
                <span>{authUser?.role === 'admin' ? 'Entered Class' : 'Enrolled Student'}</span>
              </span>
            ) : !isEducator ? (
              <button
                type="button"
                onClick={() => handleJoinClass({ classId: selectedClass.id })}
                className="px-5 py-2.5 text-sm font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full"
              >
                Join This Class
              </button>
            ) : authUser?.role === 'admin' ? (
              <button
                type="button"
                onClick={() => handleJoinClass({ classId: selectedClass.id })}
                className="px-5 py-2.5 text-sm font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full"
              >
                Enter / Pin Class
              </button>
            ) : null}

            {(selectedClass.joined || canManageSelectedClass) && onOpenClassChat && (
              <button
                type="button"
                onClick={() => onOpenClassChat(selectedClass.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold text-[#2563EB] bg-[#EEF4FF] hover:bg-[#DCE7FE] rounded-full"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Class Chat</span>
              </button>
            )}

            {authUser?.role === 'admin' && (
              <button
                type="button"
                onClick={() => setShowClassBroadcast((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-full"
              >
                <Megaphone className="w-4 h-4" />
                <span>Broadcast to Class</span>
              </button>
            )}

            {canManageSelectedClass && (
              <>
                <button
                  type="button"
                  onClick={() => setShowCreateAssignment((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-bold text-slate-900 bg-[#E5AD40] hover:bg-[#D4982A] rounded-full"
                >
                  <Plus className="w-4 h-4" />
                  <span>Post Assignment</span>
                </button>

                {confirmDeleteClassId === selectedClass.id ? (
                  <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-full px-3 py-1">
                    <button
                      type="button"
                      disabled={deletingClass}
                      onClick={() => handleDeleteClass(selectedClass.id)}
                      className="text-xs font-bold text-red-700 hover:text-red-900"
                    >
                      {deletingClass ? 'Deleting…' : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteClassId(null)}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteClassId(selectedClass.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-full"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Class</span>
                  </button>
                )}
              </>
            )}
          </div>
        </section>

        {directoryMessage && (
          <p className="text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
            {directoryMessage}
          </p>
        )}
        {directoryError && (
          <p className="text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
            {directoryError}
          </p>
        )}

        {/* Admin Direct Class Broadcast Composer */}
        {authUser?.role === 'admin' && showClassBroadcast && (
          <form
            onSubmit={handleSendClassBroadcast}
            className="bg-[#FFFDF9] border-2 border-[#B91C1C] rounded-2xl p-5 space-y-3 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#B91C1C]" />
                <h2 className="text-base font-extrabold text-slate-900">
                  Broadcast to {selectedClass.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowClassBroadcast(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>
            <textarea
              rows={3}
              value={classBroadcastBody}
              onChange={(e) => setClassBroadcastBody(e.target.value)}
              placeholder={`Write an unrestricted announcement for ${selectedClass.name}…`}
              required
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F0] border border-[#E5DFD3] rounded-xl focus:outline-none focus:border-[#B91C1C]"
            />
            <BroadcastStyleControls
              color={classBroadcastColor}
              onColorChange={setClassBroadcastColor}
              fontSize={classBroadcastFontSize}
              onFontSizeChange={setClassBroadcastFontSize}
              durationSec={classBroadcastDurationSec}
              onDurationSecChange={setClassBroadcastDurationSec}
              previewText={classBroadcastBody}
              senderName={authUser?.name || 'Admin'}
            />
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                disabled={sendingClassBroadcast || !classBroadcastBody.trim()}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-full disabled:opacity-60"
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>{sendingClassBroadcast ? 'Sending…' : 'Send Class Broadcast'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Teacher Post Assignment Form */}
        {canManageSelectedClass && showCreateAssignment && (
          <form
            onSubmit={handleCreateAssignment}
            className="bg-[#FFFDF9] border-2 border-[#2563EB] rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">New Class Assignment</h2>
              <button
                type="button"
                onClick={() => setShowCreateAssignment(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">Assignment Title</label>
                <input
                  type="text"
                  value={asgTitle}
                  onChange={(e) => setAsgTitle(e.target.value)}
                  placeholder="e.g. Descriptive Essay: City at Dawn"
                  required
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F0] border border-[#E5DFD3] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Assignment Type</label>
                <select
                  value={asgKind}
                  onChange={(e) => setAsgKind(e.target.value as AssignmentRecord['kind'])}
                  className="w-full px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
                >
                  <option value="essay">Essay Writing</option>
                  <option value="contexto">Contexto Word Puzzle</option>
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
                placeholder="Explain what students should write or solve…"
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
                disabled={creatingAssignment}
                className="px-6 py-2.5 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full disabled:opacity-60"
              >
                {creatingAssignment ? 'Posting…' : 'Publish Assignment'}
              </button>
            </div>
          </form>
        )}

        {/* Assignments List */}
        <section className="space-y-4">
          <h2 className="text-xl font-extrabold text-slate-900">Class Assignments (Essays &amp; Puzzles)</h2>

          {loadingAssignments ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-sm text-slate-500">
              Loading class assignments…
            </div>
          ) : assignments.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
              No assignments posted in this class yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {assignments.map((asg) => {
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
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full ${
                              isEssay
                                ? 'bg-[#FEF3C7] text-[#B45309]'
                                : 'bg-[#FEE2E2] text-[#B91C1C]'
                            }`}
                          >
                            {isEssay ? <FileText className="w-3.5 h-3.5" /> : <Puzzle className="w-3.5 h-3.5" />}
                            <span className="capitalize">{asg.kind} Assignment</span>
                          </span>
                          <span className="text-xs font-medium text-slate-500">Due: {asg.dueDate}</span>
                        </div>

                        <h3 className="text-lg font-extrabold text-slate-900 mt-3">{asg.title}</h3>
                        <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{asg.instructions}</p>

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
                              <p className="text-emerald-900 italic">&ldquo;{sub.teacherFeedback}&rdquo;</p>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                        {isEssay ? (
                          <button
                            type="button"
                            onClick={() => openEssayWriter(asg)}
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

                        {canManageSelectedClass && (
                          <>
                            <button
                              type="button"
                              onClick={() => openSubmissionsReview(asg)}
                              className="py-2.5 px-4 text-xs font-bold text-slate-900 bg-[#E5AD40] hover:bg-[#D4982A] rounded-full"
                            >
                              Grade Work
                            </button>
                            {confirmDeleteAssignmentId === asg.id ? (
                              <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-full px-2.5 py-1">
                                <button
                                  type="button"
                                  disabled={deletingAssignment}
                                  onClick={() => handleDeleteAssignment(asg.id)}
                                  className="text-[11px] font-bold text-red-700 hover:text-red-900"
                                >
                                  {deletingAssignment ? 'Deleting…' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAssignmentId(null)}
                                  className="text-[11px] font-semibold text-slate-600"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAssignmentId(asg.id)}
                                title="Delete Assignment"
                                className="p-2 text-slate-500 hover:text-red-600 rounded-full hover:bg-red-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* STUDENT ESSAY WRITER MODAL */}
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
                  <span
                    className={`font-mono-num ${
                      countWords(essayDraft) >= (essayAssignment.targetWordCount || 0)
                        ? 'text-emerald-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {countWords(essayDraft)} / {essayAssignment.targetWordCount || 100} words
                  </span>
                </div>
                <textarea
                  rows={10}
                  value={essayDraft}
                  onChange={(e) => setEssayDraft(e.target.value)}
                  placeholder="Write your English essay here…"
                  required
                  className="w-full px-4 py-3 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl focus:outline-none focus:border-[#3B6FF5] focus:bg-white leading-relaxed"
                />
              </div>

              {essayError && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {essayError}
                </p>
              )}

              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEssayAssignment(null)}
                  className="px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-full"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingEssay}
                  className="px-6 py-2 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full disabled:opacity-60"
                >
                  {submittingEssay ? 'Submitting…' : 'Submit Essay'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* STUDENT INLINE PUZZLE RUNNER MODAL (CONTEXTO OR QUIZ) */}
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
                    {puzzleAssignment.kind} Puzzle Assignment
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
                  <form onSubmit={handleAssignmentContextoGuess} className="flex gap-2">
                    <input
                      type="text"
                      value={ctxGuessInput}
                      onChange={(e) => setCtxGuessInput(e.target.value)}
                      disabled={ctxSolved || ctxBusy}
                      placeholder="Type an English word guess…"
                      className="flex-1 px-4 py-2.5 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl focus:outline-none focus:border-[#3B6FF5]"
                    />
                    <button
                      type="submit"
                      disabled={ctxSolved || ctxBusy}
                      className="px-5 py-2.5 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-xl disabled:opacity-60"
                    >
                      Guess
                    </button>
                    <button
                      type="button"
                      disabled={ctxSolved || ctxBusy}
                      onClick={handleAssignmentContextoHint}
                      className="px-4 py-2.5 text-sm font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-xl disabled:opacity-60"
                    >
                      Hint
                    </button>
                  </form>

                  {ctxError && (
                    <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                      {ctxError}
                    </p>
                  )}

                  {ctxSolved && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-extrabold text-emerald-900">
                          Solved in {ctxGuesses.length} guesses!
                        </p>
                        <p className="text-xs text-emerald-800">
                          Click submit to send your puzzle score to {selectedClass.teacherName}.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={submittingPuzzle}
                        onClick={() =>
                          submitPuzzleResult(
                            Math.max(40, 100 - Math.max(0, ctxGuesses.length - 1) * 4),
                            `Solved Contexto puzzle in ${ctxGuesses.length} guesses`
                          )
                        }
                        className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-full"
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
                        <span className="font-bold text-slate-900">
                          {g.word} {g.isHint ? '· Hint' : ''}
                        </span>
                        <span className="font-mono-num text-xs font-bold text-slate-700">
                          #{g.rank} · {g.tier}
                        </span>
                      </div>
                    ))}
                  </div>

                  {!ctxSolved && ctxGuesses.length >= 3 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={submittingPuzzle}
                        onClick={() =>
                          submitPuzzleResult(
                            Math.max(20, 70 - Math.min(40, Math.floor((ctxGuesses[0]?.rank ?? 500) / 20))),
                            `Attempted (${ctxGuesses.length} guesses, best rank #${ctxGuesses[0]?.rank ?? '?'})`
                          )
                        }
                        className="text-xs font-bold text-[#3B6FF5] hover:underline"
                      >
                        Submit Best Attempt (#{ctxGuesses[0]?.rank})
                      </button>
                    </div>
                  )}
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
                        className="px-6 py-2.5 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-full"
                      >
                        {submittingPuzzle ? 'Submitting…' : 'Submit Quiz Result'}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs font-bold text-slate-500">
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

        {/* TEACHER GRADING SUBMISSIONS MODAL */}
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
                        <div className="bg-white border border-slate-200 rounded-xl p-3 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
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
                          placeholder="Grade (e.g. A- or 92%)"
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
                          className="py-2 px-4 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-xl"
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

  // --- TEACHERS & CLASSES DIRECTORY VIEW (TEACHERS ONLY, NEVER ADMINS) ---
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Teachers &amp; Classes</h1>
          <p className="text-sm text-slate-600 mt-1">
            Find your English teacher, join a class with a code, and complete essays or word puzzles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (joinCodeInput.trim()) handleJoinClass({ joinCode: joinCodeInput.trim() });
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter class code"
              maxLength={12}
              className="w-44 px-3.5 py-2 text-xs font-mono-num uppercase bg-[#F4F7FC] border border-slate-300 rounded-full focus:outline-none focus:border-[#3B6FF5]"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full whitespace-nowrap shrink-0"
            >
              Join by Code
            </button>
          </form>

          {isEducator ? (
            <button
              type="button"
              onClick={() => setShowCreateClass((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-full whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Create Class &amp; Logo</span>
            </button>
          ) : !authUser ? (
            <button
              type="button"
              onClick={onOpenAccountModal}
              className="px-4 py-2 text-xs font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-full whitespace-nowrap shrink-0"
            >
              Make Student Account
            </button>
          ) : null}
        </div>
      </div>

      {directoryMessage && (
        <p className="text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
          {directoryMessage}
        </p>
      )}
      {directoryError && (
        <p className="text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {directoryError}
        </p>
      )}

      {/* Teacher Create Class & Custom Logo Form */}
      {isEducator && showCreateClass && (
        <form
          onSubmit={handleCreateClass}
          className="bg-white border-2 border-[#3B6FF5] rounded-2xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Create a Class with Custom Logo</h2>
              <p className="text-xs text-slate-500">
                Customize your class name and short badge logo so students can find and join your room.
              </p>
            </div>
            <div
              className={`w-14 h-14 rounded-2xl flex flex-col items-center justify-center font-extrabold shadow-xs ${getLogoBadgeClass(
                clsLogoColor
              )}`}
            >
              {(() => {
                const PreviewIcon = getLogoIconComponent(clsLogoIcon);
                return <PreviewIcon className="w-4 h-4 mb-0.5" />;
              })()}
              <span className="text-[11px] tracking-wider">{clsLogoText || 'CLS'}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Class Name</label>
              <input
                type="text"
                value={clsName}
                onChange={(e) => setClsName(e.target.value)}
                placeholder="Class name"
                required
                className="w-full px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Logo Code (max 6)</label>
              <input
                type="text"
                value={clsLogoText}
                onChange={(e) => setClsLogoText(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="Short code"
                required
                className="w-full px-3.5 py-2 text-sm font-mono-num uppercase bg-[#F4F7FC] border border-slate-300 rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Logo Color</label>
              <div className="flex flex-wrap gap-2">
                {LOGO_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setClsLogoColor(c.id)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-full border-2 ${c.cls} ${
                      clsLogoColor === c.id ? 'border-slate-900' : 'border-transparent opacity-80'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Logo Icon</label>
              <div className="flex flex-wrap gap-2">
                {LOGO_ICONS.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setClsLogoIcon(id)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-full border ${
                      clsLogoIcon === id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-[#F4F7FC] text-slate-700 border-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Description</label>
            <input
              type="text"
              value={clsDesc}
              onChange={(e) => setClsDesc(e.target.value)}
              placeholder="Weekly essay prompts, vocabulary puzzles, and reading quizzes."
              className="w-full px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateClass(false)}
              className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 rounded-full"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingClass}
              className="px-6 py-2 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
            >
              {creatingClass ? 'Creating…' : 'Create Class'}
            </button>
          </div>
        </form>
      )}

      {/* Admin Own & Entered Classes Section */}
      {authUser?.role === 'admin' && (() => {
        const adminClasses = allClasses.filter(
          (c) => c.teacherId === authUser.id || c.joined
        );
        if (adminClasses.length === 0) return null;
        return (
          <section className="bg-[#FFFDF9] border-2 border-[#B91C1C]/40 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">My Admin Classes</h2>
                <p className="text-xs text-slate-500">
                  Classes you created or entered — pinned directly to your top navigation tabs.
                </p>
              </div>
              <span className="text-xs font-bold text-[#B91C1C]">
                {adminClasses.length} {adminClasses.length === 1 ? 'class' : 'classes'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {adminClasses.map((cls) => {
                const BadgeIcon = getLogoIconComponent(cls.logoIcon);
                return (
                  <article
                    key={cls.id}
                    className="rounded-2xl border border-[#E5DFD3] bg-[#FFF5F5]/70 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center font-extrabold shrink-0 ${getLogoBadgeClass(
                          cls.logoColor
                        )}`}
                      >
                        <BadgeIcon className="w-4 h-4" />
                        <span className="text-[10px] tracking-wider">{cls.logoText}</span>
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-extrabold text-slate-900 text-base leading-snug truncate">
                          {cls.name}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {cls.teacherName} · {cls.memberCount} members ·{' '}
                          <span className="font-mono-num font-bold">{cls.joinCode}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5DFD3]">
                      <button
                        type="button"
                        onClick={() => openClassWorkspace(cls)}
                        className="flex-1 py-2 px-3 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full"
                      >
                        Open My Class
                      </button>
                      {onOpenClassChat && (
                        <button
                          type="button"
                          onClick={() => onOpenClassChat(cls.id)}
                          className="p-2 text-[#2563EB] bg-[#EEF4FF] hover:bg-[#DCE7FE] rounded-full"
                          title="Class Chat"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>
                      )}
                      {confirmDeleteClassId === cls.id ? (
                        <button
                          type="button"
                          disabled={deletingClass}
                          onClick={() => handleDeleteClass(cls.id)}
                          className="px-3 py-1.5 text-xs font-bold text-white bg-red-600 rounded-full"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteClassId(cls.id)}
                          className="p-2 text-slate-500 hover:text-red-600 rounded-full hover:bg-red-50"
                          title="Delete Class"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search teachers or classes by name or code…"
          className="w-full pl-11 pr-4 py-2.5 text-sm bg-[#FFFDF9] border border-[#E5DFD3] rounded-full focus:outline-none focus:border-[#2563EB]"
        />
      </div>

      {/* Teachers Directory (Strictly Teachers, No Admins) */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2].map((i) => (
            <div key={i} className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl h-44 animate-pulse" />
          ))}
        </div>
      ) : filteredTeachers.length === 0 ? (
        <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-10 text-center text-sm text-slate-600">
          {searchQuery.trim()
            ? 'No matching teachers or classes found.'
            : 'No teachers or classes exist yet. Teachers can sign in to create the first class.'}
        </div>
      ) : (
        <div className="space-y-6">
          {filteredTeachers.map((teacher) => (
            <section
              key={teacher.id}
              className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center">
                    <GraduationCap className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">{teacher.name}</h2>
                    <p className="text-xs text-slate-500">
                      English Teacher · {teacher.classes.length}{' '}
                      {teacher.classes.length === 1 ? 'class' : 'classes'}
                    </p>
                  </div>
                </div>
              </div>

              {teacher.classes.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  This teacher has not opened a class yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {teacher.classes.map((cls) => {
                    const BadgeIcon = getLogoIconComponent(cls.logoIcon);
                    return (
                      <article
                        key={cls.id}
                        className="rounded-2xl border-2 border-[#E5AD40] bg-[#FEFCE8] p-2.5 flex flex-col justify-between gap-2.5"
                      >
                        <div className="bg-[#FFFDF9] rounded-xl p-4 flex-1 flex flex-col justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div
                              className={`w-12 h-12 rounded-xl flex flex-col items-center justify-center font-extrabold shrink-0 ${getLogoBadgeClass(
                                cls.logoColor
                              )}`}
                            >
                              <BadgeIcon className="w-4 h-4" />
                              <span className="text-[10px] tracking-wider">{cls.logoText}</span>
                            </div>
                            <div className="min-w-0">
                              <h3 className="font-extrabold text-slate-900 text-base leading-snug">
                                {cls.name}
                              </h3>
                              <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                                <Users className="w-3.5 h-3.5" />
                                <span>{cls.memberCount} students</span>
                                <span>·</span>
                                <span className="font-mono-num font-bold">{cls.joinCode}</span>
                              </p>
                            </div>
                          </div>

                          {cls.description && (
                            <p className="text-xs text-slate-600 leading-relaxed">{cls.description}</p>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => openClassWorkspace(cls)}
                              className="flex-1 py-2 px-3 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full"
                            >
                              Open Assignments
                            </button>
                            {!cls.joined && (!isEducator || authUser?.role === 'admin') && (
                              <button
                                type="button"
                                onClick={() => handleJoinClass({ classId: cls.id })}
                                className="py-2 px-3.5 text-xs font-bold text-slate-900 bg-[#E5AD40] hover:bg-[#D4982A] rounded-full"
                              >
                                {authUser?.role === 'admin' ? 'Enter' : 'Join'}
                              </button>
                            )}
                            {cls.joined && (
                              <span className="px-2.5 py-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 rounded-full">
                                Joined
                              </span>
                            )}
                            {authUser?.role === 'admin' && (
                              confirmDeleteClassId === cls.id ? (
                                <button
                                  type="button"
                                  disabled={deletingClass}
                                  onClick={() => handleDeleteClass(cls.id)}
                                  className="px-2.5 py-1.5 text-[11px] font-bold text-white bg-red-600 rounded-full"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteClassId(cls.id)}
                                  className="p-1.5 text-slate-500 hover:text-red-600 rounded-full hover:bg-red-50"
                                  title="Delete Class"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Helpful tip */}
      <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-4 flex items-center gap-3 text-xs text-slate-600">
        <HelpCircle className="w-4 h-4 text-[#2563EB] shrink-0" />
        <span>
          Only Teacher accounts and their classes appear here. Students can join with one click after creating a student account.
        </span>
      </div>
    </div>
  );
}
