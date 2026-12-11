import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Copy, Globe, Plus, Trash2, Users } from 'lucide-react';
import { playTone } from '../lib/audio';
import { useRoomSocket } from '../lib/useRoomSocket';
import type {
  ActiveRoomSession,
  AuthUser,
  DifficultyLevel,
  QuizQuestion,
  QuizRecord,
  RoomSnapshot,
} from '../types';

interface QuizzesViewProps {
  authUser: AuthUser | null;
  authToken: string | null;
  activeRoom: ActiveRoomSession | null;
  onEnterRoom: (session: ActiveRoomSession) => void;
  onLeaveRoom: () => void;
  initialView?: 'browse' | 'create';
}

export function QuizzesView({
  authUser,
  authToken,
  activeRoom,
  onEnterRoom,
  onLeaveRoom,
  initialView = 'browse',
}: QuizzesViewProps) {
  const isQuizRoom = activeRoom?.initialState.mode === 'quiz';
  const [subView, setSubView] = useState<'browse' | 'create' | 'solo'>(initialView);
  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(true);
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | DifficultyLevel>('All');

  // Solo player state
  const [activeQuiz, setActiveQuiz] = useState<QuizRecord | null>(null);
  const [soloIdx, setSoloIdx] = useState(0);
  const [soloPicked, setSoloPicked] = useState<number | null>(null);
  const [soloScore, setSoloScore] = useState(0);
  const [soloFinished, setSoloFinished] = useState(false);

  // Quiz Builder & Web Book Lookup state
  const [bookLookupTitle, setBookLookupTitle] = useState('');
  const [lookingUpBook, setLookingUpBook] = useState(false);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftTopic, setDraftTopic] = useState('Reading Comprehension');
  const [draftDifficulty, setDraftDifficulty] = useState<DifficultyLevel>('Intermediate');
  const [draftContext, setDraftContext] = useState('');
  const [draftQuestions, setDraftQuestions] = useState<QuizQuestion[]>([
    {
      id: 'draft-1',
      prompt: '',
      options: ['', '', '', ''],
      correctIndex: 0,
      explanation: '',
      timeLimitSec: 25,
    },
  ]);
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [builderError, setBuilderError] = useState<string | null>(null);
  const [builderSuccess, setBuilderSuccess] = useState<string | null>(null);

  // Host room state
  const [hostingQuizId, setHostingQuizId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const { roomState, connected, errorMsg: wsError, roomNotice, clearNotice, sendAction } = useRoomSocket(
    isQuizRoom ? activeRoom : null
  );

  const fetchQuizzes = async () => {
    setLoadingQuizzes(true);
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/quizzes', { headers });
      const data = (await res.json()) as { quizzes?: QuizRecord[] };
      if (res.ok && data.quizzes) {
        setQuizzes(data.quizzes);
      }
    } finally {
      setLoadingQuizzes(false);
    }
  };

  useEffect(() => {
    fetchQuizzes();
  }, [authToken]);

  useEffect(() => {
    setSubView(initialView);
  }, [initialView]);

  // Live countdown timer for quiz questions
  useEffect(() => {
    const endsAt = roomState?.quiz?.questionEndsAt;
    if (!endsAt) {
      setSecondsLeft(0);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const id = window.setInterval(update, 250);
    return () => clearInterval(id);
  }, [roomState?.quiz?.questionEndsAt, roomState?.quiz?.phase]);

  const startSoloQuiz = (quiz: QuizRecord) => {
    setActiveQuiz(quiz);
    setSoloIdx(0);
    setSoloPicked(null);
    setSoloScore(0);
    setSoloFinished(false);
    setSubView('solo');
  };

  const handleSoloSelectOption = (idx: number) => {
    if (soloPicked !== null || !activeQuiz) return;
    setSoloPicked(idx);
    if (idx === activeQuiz.questions[soloIdx].correctIndex) {
      setSoloScore((s) => s + 1);
      playTone('success');
    } else {
      playTone('error');
    }
  };

  const handleSoloNext = () => {
    if (!activeQuiz) return;
    if (soloIdx + 1 >= activeQuiz.questions.length) {
      setSoloFinished(true);
    } else {
      setSoloIdx((i) => i + 1);
      setSoloPicked(null);
    }
  };

  const handleHostQuizRoom = async (quiz: QuizRecord) => {
    setHostingQuizId(quiz.id);
    try {
      const res = await fetch('/api/rooms/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'quiz',
          quizId: quiz.id,
          hostName: authUser?.name || 'Quiz Host',
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        code: string;
        playerId: string;
        playerToken: string;
        state: RoomSnapshot;
      };
      if (res.ok) {
        onEnterRoom({
          code: data.code,
          playerId: data.playerId,
          playerToken: data.playerToken,
          initialState: data.state,
        });
      }
    } finally {
      setHostingQuizId(null);
    }
  };

  const handleLookupBookForQuiz = async () => {
    setBuilderError(null);
    setBuilderSuccess(null);
    if (bookLookupTitle.trim().length < 2) {
      setBuilderError('Enter a book title first to look it up on the web.');
      return;
    }
    setLookingUpBook(true);
    try {
      const res = await fetch('/api/books/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: bookLookupTitle.trim() }),
      });
      const data = (await res.json()) as {
        resolvedTitle?: string;
        subjects?: string[];
        sourceName?: string;
        contextText?: string;
        error?: string;
      };
      if (!res.ok || !data.contextText) {
        setBuilderError(data.error || 'Could not find that book title on the web.');
        return;
      }
      setDraftContext(data.contextText);
      if (!draftTitle.trim()) {
        setDraftTitle(`${data.resolvedTitle || bookLookupTitle.trim()} Quiz`);
      }
      if (data.subjects && data.subjects.length > 0 && draftTopic === 'Reading Comprehension') {
        setDraftTopic(data.subjects[0].slice(0, 60));
      }
      setBuilderSuccess(
        `Loaded book context for "${data.resolvedTitle || bookLookupTitle.trim()}"${
          data.sourceName ? ` from ${data.sourceName}` : ''
        }. Write your questions below, then save.`
      );
      playTone('chime');
    } catch {
      setBuilderError('Network error while searching for book on the web.');
    } finally {
      setLookingUpBook(false);
    }
  };

  const handleSaveQuiz = async (andHost = false) => {
    setBuilderError(null);
    setBuilderSuccess(null);
    setSavingQuiz(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/quizzes', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: draftTitle,
          topic: draftTopic,
          difficulty: draftDifficulty,
          contextPassage: draftContext,
          questions: draftQuestions,
          isPublic: true,
        }),
      });
      const data = (await res.json()) as { error?: string; quiz?: QuizRecord };
      if (!res.ok || !data.quiz) {
        setBuilderError(data.error || 'Unable to save quiz.');
        return;
      }

      await fetchQuizzes();
      setBuilderSuccess('Quiz saved to the library.');
      if (andHost) {
        await handleHostQuizRoom(data.quiz);
      } else {
        setSubView('browse');
      }
    } catch {
      setBuilderError('Network error while saving quiz.');
    } finally {
      setSavingQuiz(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  // --- RENDER LIVE MULTIPLAYER QUIZ ROOM ---
  if (isQuizRoom && roomState?.quiz) {
    const qRoom = roomState.quiz;
    const isHost = roomState.hostId === roomState.myPlayerId;
    const currentQ = qRoom.currentQuestion;

    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500">
              Live Quiz Room · {qRoom.topic} · {qRoom.difficulty} · {connected ? 'Live' : 'Reconnecting'}
            </p>
            <h1 className="font-display text-2xl font-bold text-slate-900 mt-0.5">{qRoom.quizTitle}</h1>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono-num text-base font-bold text-slate-900 tracking-wider">
              {roomState.code}
            </span>
            <button
              type="button"
              onClick={() => handleCopyCode(roomState.code)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
            </button>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-red-700"
            >
              Exit Room
            </button>
          </div>
        </div>

        {wsError && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">{wsError}</p>
        )}

        {roomNotice && (
          <div
            role="status"
            className="bg-blue-50 border border-blue-200 text-blue-900 rounded-lg px-3.5 py-2 flex items-center justify-between gap-3 text-sm font-medium"
          >
            <span>{roomNotice}</span>
            <button type="button" onClick={clearNotice} className="text-xs font-semibold underline">
              Dismiss
            </button>
          </div>
        )}

        {/* LOBBY */}
        {qRoom.phase === 'LOBBY' && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">Waiting for Players</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Share room code <span className="font-mono-num font-bold text-slate-900">{roomState.code}</span> so students can join without creating an account.
                </p>
              </div>
              {isHost && (
                <button
                  type="button"
                  onClick={() => sendAction('quiz:start')}
                  className="px-6 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0"
                >
                  Start Live Quiz ({qRoom.totalQuestions} Questions)
                </button>
              )}
            </div>

            <div className="border-t border-slate-200 pt-5">
              <p className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-500" />
                <span>Joined Participants ({roomState.participants.length})</span>
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {roomState.participants.map((p) => (
                  <div key={p.id} className="border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-medium text-slate-900">
                    {p.name}
                    {p.isHost ? ' · Host' : ''}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* QUESTION / REVEAL */}
        {(qRoom.phase === 'QUESTION' || qRoom.phase === 'REVEAL') && currentQ && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-5">
              {qRoom.contextPassage && (
                <details className="bg-white border border-slate-200 rounded-xl p-4" open>
                  <summary className="text-xs font-semibold text-slate-700 cursor-pointer">
                    Reading Context Passage
                  </summary>
                  <p className="text-sm text-slate-700 leading-relaxed mt-3 whitespace-pre-wrap">
                    {qRoom.contextPassage}
                  </p>
                </details>
              )}

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span className="font-mono-num">
                    Question {qRoom.questionIndex + 1} / {qRoom.totalQuestions}
                  </span>
                  {qRoom.phase === 'QUESTION' ? (
                    <span className="font-mono-num text-sm font-bold text-blue-700">{secondsLeft}s remaining</span>
                  ) : (
                    <span className="font-semibold text-slate-900">Answer Revealed</span>
                  )}
                </div>

                <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
                  {currentQ.prompt}
                </h2>

                <div className="grid grid-cols-1 gap-3">
                  {currentQ.options.map((opt, idx) => {
                    const isSelected = qRoom.mySelectedOption === idx;
                    const isCorrect = qRoom.phase === 'REVEAL' && currentQ.correctIndex === idx;
                    const isWrongSelected =
                      qRoom.phase === 'REVEAL' && isSelected && currentQ.correctIndex !== idx;

                    let cardCls = 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-slate-100';
                    if (qRoom.phase === 'QUESTION' && isSelected) {
                      cardCls = 'bg-blue-50 border-blue-600 text-blue-950';
                    } else if (isCorrect) {
                      cardCls = 'bg-emerald-50 border-emerald-500 text-emerald-950';
                    } else if (isWrongSelected) {
                      cardCls = 'bg-red-50 border-red-400 text-red-950';
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={qRoom.phase !== 'QUESTION' || qRoom.mySelectedOption !== null}
                        onClick={() => sendAction('quiz:answer', { optionIndex: idx })}
                        className={`w-full text-left px-4 py-3.5 rounded-lg border text-sm font-medium flex items-center justify-between gap-3 transition-colors ${cardCls}`}
                      >
                        <span>
                          <span className="font-mono-num font-bold mr-2.5">
                            {String.fromCharCode(65 + idx)}.
                          </span>
                          {opt}
                        </span>
                        {isCorrect && <span className="text-xs font-bold text-emerald-700">Correct</span>}
                        {isWrongSelected && <span className="text-xs font-bold text-red-700">Incorrect</span>}
                        {qRoom.phase === 'QUESTION' && isSelected && (
                          <span className="text-xs font-semibold text-blue-700">Locked In</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {qRoom.phase === 'REVEAL' && currentQ.explanation && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-sm text-slate-700">
                    <span className="font-semibold text-slate-900">Explanation: </span>
                    {currentQ.explanation}
                  </div>
                )}

                {isHost && (
                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => sendAction('quiz:next')}
                      className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                    >
                      {qRoom.phase === 'QUESTION'
                        ? 'Reveal Answer Now'
                        : qRoom.questionIndex + 1 >= qRoom.totalQuestions
                          ? 'Show Final Standings'
                          : 'Next Question'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Live Leaderboard */}
            <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-lg font-bold text-slate-900">Leaderboard</h3>
              <div className="divide-y divide-slate-100">
                {roomState.participants.map((p, idx) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {idx + 1}. {p.name}
                        {p.id === roomState.myPlayerId ? ' (You)' : ''}
                      </p>
                      <p className="text-xs text-slate-500">
                        {qRoom.phase === 'QUESTION'
                          ? p.answeredCurrent
                            ? 'Answered'
                            : 'Thinking…'
                          : p.lastAnswerCorrect
                            ? `+${p.lastPointsEarned} pts`
                            : 'No points'}
                      </p>
                    </div>
                    <span className="font-mono-num font-bold text-slate-900">{p.score}</span>
                  </div>
                ))}
              </div>
            </aside>
          </div>
        )}

        {/* FINISHED */}
        {qRoom.phase === 'FINISHED' && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl mx-auto space-y-6">
            <div className="text-center">
              <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">Quiz Complete</p>
              <h2 className="font-display text-3xl font-bold text-slate-900 mt-1">Final Classroom Standings</h2>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {roomState.participants.map((p, idx) => (
                <div key={p.id} className="px-5 py-3.5 flex items-center justify-between bg-white">
                  <span className="font-semibold text-slate-900 text-sm">
                    #{idx + 1} · {p.name}
                    {p.id === roomState.myPlayerId ? ' (You)' : ''}
                  </span>
                  <span className="font-mono-num text-base font-bold text-slate-900">{p.score} pts</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-center gap-3">
              {isHost && (
                <button
                  type="button"
                  onClick={() => sendAction('quiz:start')}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                >
                  Run Quiz Again
                </button>
              )}
              <button
                type="button"
                onClick={onLeaveRoom}
                className="px-5 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Back to Quizzes
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- MAIN QUIZZES VIEW (BROWSE, SOLO PLAY, BOOK CONTEXT CREATE) ---
  const filteredQuizzes =
    difficultyFilter === 'All' ? quizzes : quizzes.filter((q) => q.difficulty === difficultyFilter);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900">English Quizzes &amp; Book Builder</h1>
          <p className="text-sm text-slate-600 mt-1">
            Practice solo, host live multiplayer quiz rooms, or look up a book on the web to build custom reading quizzes.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-200/75 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setSubView('browse')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subView === 'browse' || subView === 'solo'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Quiz Library
          </button>
          <button
            type="button"
            onClick={() => setSubView('create')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subView === 'create' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Create Quiz
          </button>
        </div>
      </div>

      {/* SOLO QUIZ PLAYER */}
      {subView === 'solo' && activeQuiz && (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => setSubView('browse')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Quiz Library</span>
          </button>

          {soloFinished ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-xl mx-auto text-center space-y-5">
              <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">Practice Complete</p>
              <h2 className="font-display text-3xl font-bold text-slate-900">{activeQuiz.title}</h2>
              <p className="font-mono-num text-4xl font-bold text-slate-900">
                {soloScore} / {activeQuiz.questions.length}
              </p>
              <p className="text-sm text-slate-600">
                You answered {Math.round((soloScore / activeQuiz.questions.length) * 100)}% of questions accurately.
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => startSoloQuiz(activeQuiz)}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                >
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={() => handleHostQuizRoom(activeQuiz)}
                  className="px-5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Host Live Room
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {activeQuiz.contextPassage && (
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Reading Context</p>
                  <h2 className="font-display text-xl font-bold text-slate-900">{activeQuiz.title}</h2>
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {activeQuiz.contextPassage}
                  </p>
                </div>
              )}

              <div
                className={`${
                  activeQuiz.contextPassage ? 'lg:col-span-7' : 'lg:col-span-8 lg:col-start-3'
                } bg-white border border-slate-200 rounded-xl p-6 space-y-5`}
              >
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>
                    {activeQuiz.topic} · {activeQuiz.difficulty}
                  </span>
                  <span className="font-mono-num">
                    Question {soloIdx + 1} / {activeQuiz.questions.length}
                  </span>
                </div>

                <h3 className="font-display text-xl font-bold text-slate-900 leading-snug">
                  {activeQuiz.questions[soloIdx].prompt}
                </h3>

                <div className="space-y-2.5">
                  {activeQuiz.questions[soloIdx].options.map((opt, idx) => {
                    const q = activeQuiz.questions[soloIdx];
                    const revealed = soloPicked !== null;
                    const isCorrect = revealed && q.correctIndex === idx;
                    const isWrong = revealed && soloPicked === idx && q.correctIndex !== idx;

                    let cls = 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-slate-100';
                    if (isCorrect) cls = 'bg-emerald-50 border-emerald-500 text-emerald-950';
                    else if (isWrong) cls = 'bg-red-50 border-red-400 text-red-950';

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={revealed}
                        onClick={() => handleSoloSelectOption(idx)}
                        className={`w-full text-left px-4 py-3 rounded-lg border text-sm font-medium flex items-center justify-between gap-3 transition-colors ${cls}`}
                      >
                        <span>
                          <span className="font-mono-num font-bold mr-2.5">
                            {String.fromCharCode(65 + idx)}.
                          </span>
                          {opt}
                        </span>
                        {isCorrect && <span className="text-xs font-bold text-emerald-700">Correct</span>}
                        {isWrong && <span className="text-xs font-bold text-red-700">Incorrect</span>}
                      </button>
                    );
                  })}
                </div>

                {soloPicked !== null && (
                  <div className="space-y-4 pt-2">
                    {activeQuiz.questions[soloIdx].explanation && (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-sm text-slate-700">
                        <span className="font-semibold text-slate-900">Explanation: </span>
                        {activeQuiz.questions[soloIdx].explanation}
                      </div>
                    )}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleSoloNext}
                        className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                      >
                        {soloIdx + 1 >= activeQuiz.questions.length ? 'Finish Quiz' : 'Next Question'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* BROWSE QUIZ LIBRARY */}
      {subView === 'browse' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(['All', 'Beginner', 'Intermediate', 'Advanced'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDifficultyFilter(lvl)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    difficultyFilter === lvl
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSubView('create')}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Quiz</span>
            </button>
          </div>

          {loadingQuizzes ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white border border-slate-200 rounded-2xl p-6 h-52 animate-pulse" />
              ))}
            </div>
          ) : filteredQuizzes.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-600">
              No quizzes found for this difficulty filter yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredQuizzes.map((quiz) => (
                <article
                  key={quiz.id}
                  className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5"
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-500">
                      {quiz.topic} · {quiz.difficulty} · {quiz.questions.length} Qs
                    </p>
                    <h2 className="text-xl font-extrabold text-slate-900 mt-1.5 leading-snug">
                      {quiz.title}
                    </h2>
                    <p className="text-xs text-slate-500 mt-2">
                      By {quiz.authorName}
                      {quiz.contextPassage ? ' · Includes reading passage' : ''}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => startSoloQuiz(quiz)}
                      className="py-2 px-3 text-xs font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-full"
                    >
                      Play Solo
                    </button>
                    <button
                      type="button"
                      disabled={hostingQuizId === quiz.id}
                      onClick={() => handleHostQuizRoom(quiz)}
                      className="py-2 px-3 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full disabled:opacity-60"
                    >
                      {hostingQuizId === quiz.id ? 'Starting…' : 'Host Live Room'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CREATE QUIZ BUILDER WITH WEB BOOK LOOKUP */}
      {subView === 'create' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Build an English Quiz ({draftQuestions.length} {draftQuestions.length === 1 ? 'Question' : 'Questions'})
              </h2>
              <p className="text-xs text-slate-500">
                Look up a real book on the web to fill your reading passage, then write your questions below.
              </p>
            </div>
            <p className="text-xs text-slate-500">
              {authUser ? `Saving as ${authUser.name}` : 'No account needed — saves directly to public library'}
            </p>
          </div>

          {builderError && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{builderError}</p>
          )}
          {builderSuccess && (
            <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3">
              {builderSuccess}
            </p>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="bg-[#F4F7FC] border border-slate-200 rounded-xl p-4 space-y-2">
              <label htmlFor="quiz-book-lookup" className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Globe className="w-3.5 h-3.5 text-[#3B6FF5]" />
                <span>Look Up a Book on the Web (auto-fills title &amp; reading context below)</span>
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="quiz-book-lookup"
                  type="text"
                  value={bookLookupTitle}
                  onChange={(e) => setBookLookupTitle(e.target.value)}
                  placeholder="Enter a book title (e.g. To Kill a Mockingbird or The Hobbit)…"
                  className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-[#3B6FF5]"
                />
                <button
                  type="button"
                  disabled={lookingUpBook}
                  onClick={handleLookupBookForQuiz}
                  className="px-4 py-2 text-xs font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-xl whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {lookingUpBook ? 'Searching Web…' : 'Search Book & Fill Context'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label htmlFor="draft-title" className="block text-sm font-medium text-slate-800 mb-1">
                  Quiz Title
                </label>
                <input
                  id="draft-title"
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="e.g. Short Story Comprehension"
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="draft-diff" className="block text-sm font-medium text-slate-800 mb-1">
                  Difficulty
                </label>
                <select
                  id="draft-diff"
                  value={draftDifficulty}
                  onChange={(e) => setDraftDifficulty(e.target.value as DifficultyLevel)}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="draft-topic" className="block text-sm font-medium text-slate-800 mb-1">
                  Topic Label
                </label>
                <input
                  id="draft-topic"
                  type="text"
                  value={draftTopic}
                  onChange={(e) => setDraftTopic(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="draft-context" className="block text-sm font-medium text-slate-800 mb-1">
                  Attached Reading Passage / Book Context (optional)
                </label>
                <textarea
                  id="draft-context"
                  rows={4}
                  value={draftContext}
                  onChange={(e) => setDraftContext(e.target.value)}
                  placeholder="Search a book above or paste a reading passage for students to read while answering"
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

              <div className="space-y-4 border-t border-slate-200 pt-5">
                {draftQuestions.map((q, qIdx) => (
                  <div key={q.id} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">Question {qIdx + 1}</span>
                      {draftQuestions.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftQuestions((prev) => prev.filter((_, idx) => idx !== qIdx))
                          }
                          className="inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      value={q.prompt}
                      onChange={(e) =>
                        setDraftQuestions((prev) =>
                          prev.map((item, idx) => (idx === qIdx ? { ...item, prompt: e.target.value } : item))
                        )
                      }
                      placeholder="Question prompt"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {q.options.map((opt, oIdx) => (
                        <div key={oIdx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-${q.id}`}
                            checked={q.correctIndex === oIdx}
                            onChange={() =>
                              setDraftQuestions((prev) =>
                                prev.map((item, idx) =>
                                  idx === qIdx ? { ...item, correctIndex: oIdx } : item
                                )
                              )
                            }
                            aria-label={`Mark option ${oIdx + 1} as correct`}
                          />
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) =>
                              setDraftQuestions((prev) =>
                                prev.map((item, idx) =>
                                  idx === qIdx
                                    ? {
                                        ...item,
                                        options: item.options.map((o, j) => (j === oIdx ? e.target.value : o)),
                                      }
                                    : item
                                )
                              )
                            }
                            placeholder={`Option ${String.fromCharCode(65 + oIdx)}`}
                            className="flex-1 px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      ))}
                    </div>

                    <input
                      type="text"
                      value={q.explanation}
                      onChange={(e) =>
                        setDraftQuestions((prev) =>
                          prev.map((item, idx) =>
                            idx === qIdx ? { ...item, explanation: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Brief explanation shown after answering (optional)"
                      className="w-full px-3.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    setDraftQuestions((prev) => [
                      ...prev,
                      {
                        id: `draft-${Date.now()}`,
                        prompt: '',
                        options: ['', '', '', ''],
                        correctIndex: 0,
                        explanation: '',
                        timeLimitSec: 25,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Question</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  disabled={savingQuiz}
                  onClick={() => handleSaveQuiz(false)}
                  className="px-5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-60"
                >
                  {savingQuiz ? 'Saving…' : 'Save to Library'}
                </button>
                <button
                  type="button"
                  disabled={savingQuiz}
                  onClick={() => handleSaveQuiz(true)}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60"
                >
                  Save &amp; Host Live Room
                </button>
              </div>
            </div>
        </div>
      )}
    </div>
  );
}
