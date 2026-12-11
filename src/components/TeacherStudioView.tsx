import { useEffect, useState, type FormEvent } from 'react';
import {
  BookOpen,
  Check,
  Edit3,
  GraduationCap,
  LogOut,
  Megaphone,
  Plus,
  Radio,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { playTone } from '../lib/audio';
import { BroadcastStyleControls } from './BroadcastStyleControls';
import {
  formatBroadcastRemaining,
  getBroadcastFontClass,
  normalizeHexColor,
  type BroadcastFontSize,
} from '../lib/broadcastStyles';
import type {
  ActiveRoomSession,
  AuthUser,
  ClassRecord,
  GlobalEventRecord,
  MessageRecord,
  QuizRecord,
  RoomSnapshot,
  TeacherAdminRow,
} from '../types';

interface TeacherStudioViewProps {
  authUser: AuthUser | null;
  authToken: string | null;
  onAuthenticated: (user: AuthUser, token: string) => void;
  onLogout: () => void;
  onOpenQuizBuilder: () => void;
  onOpenClasses: () => void;
  onOpenClassById?: (classId: string) => void;
  onClassesChanged?: () => void;
  onBroadcastSent?: () => void;
  onEnterRoom: (session: ActiveRoomSession) => void;
}

export function TeacherStudioView({
  authUser,
  authToken,
  onAuthenticated,
  onLogout,
  onOpenQuizBuilder,
  onOpenClasses,
  onOpenClassById,
  onClassesChanged,
  onBroadcastSent,
  onEnterRoom,
}: TeacherStudioViewProps) {
  // Teacher sign-in (Name + Teacher password)
  const [tchName, setTchName] = useState('');
  const [tchCode, setTchCode] = useState('');
  const [tchLoading, setTchLoading] = useState(false);
  const [tchError, setTchError] = useState<string | null>(null);

  // Admin account creation / unlock (Name + Admin password)
  const [admName, setAdmName] = useState('');
  const [admCode, setAdmCode] = useState('');
  const [admLoading, setAdmLoading] = useState(false);
  const [admError, setAdmError] = useState<string | null>(null);

  // Teacher workspace state
  const [myQuizzes, setMyQuizzes] = useState<QuizRecord[]>([]);
  const [allQuizzes, setAllQuizzes] = useState<QuizRecord[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(false);
  const [customContextoWord, setCustomContextoWord] = useState('');
  const [hostingBusy, setHostingBusy] = useState(false);

  // Admin Panel state
  const [adminTab, setAdminTab] = useState<'teachers' | 'classes' | 'broadcasts' | 'events'>('teachers');
  const [teachersList, setTeachersList] = useState<TeacherAdminRow[]>([]);
  const [adminClasses, setAdminClasses] = useState<Array<ClassRecord & { assignmentCount?: number }>>([]);
  const [siteBroadcasts, setSiteBroadcasts] = useState<MessageRecord[]>([]);
  const [loadingTeachers, setLoadingTeachers] = useState(false);
  const [adminMessage, setAdminMessage] = useState<string | null>(null);
  const [adminActionError, setAdminActionError] = useState<string | null>(null);

  // Admin own-class create & delete state
  const [admClassName, setAdmClassName] = useState('');
  const [admClassCode, setAdmClassCode] = useState('ADM');
  const [admClassDesc, setAdmClassDesc] = useState('');
  const [creatingAdmClass, setCreatingAdmClass] = useState(false);
  const [confirmDeleteClassId, setConfirmDeleteClassId] = useState<string | null>(null);

  // Admin Broadcast state (no text/length restrictions)
  const [broadcastScope, setBroadcastScope] = useState<'site' | 'class'>('site');
  const [broadcastClassId, setBroadcastClassId] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastColor, setBroadcastColor] = useState('#B91C1C');
  const [broadcastFontSize, setBroadcastFontSize] = useState<BroadcastFontSize>('md');
  const [broadcastDurationSec, setBroadcastDurationSec] = useState(0);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  // Admin create teacher form
  const [newTchName, setNewTchName] = useState('');
  const [newTchEmail, setNewTchEmail] = useState('');
  const [newTchPass, setNewTchPass] = useState('');

  // Admin edit teacher inline state
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'suspended'>('active');
  const [editNewPass, setEditNewPass] = useState('');

  // Admin Global Events state
  const [eventsList, setEventsList] = useState<GlobalEventRecord[]>([]);
  const [evtTitle, setEvtTitle] = useState('');
  const [evtDesc, setEvtDesc] = useState('');
  const [evtMode, setEvtMode] = useState<'quiz' | 'contexto' | 'scrabble' | 'scrabble_team'>('quiz');
  const [evtQuizId, setEvtQuizId] = useState('');
  const [evtSecretWord, setEvtSecretWord] = useState('');
  const [launchingEvent, setLaunchingEvent] = useState(false);

  const isTeacherOrAdmin = authUser?.role === 'teacher' || authUser?.role === 'admin';
  const isAdmin = authUser?.role === 'admin';

  const loadQuizzes = async () => {
    setLoadingQuizzes(true);
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const qRes = await fetch('/api/quizzes', { headers });
      if (qRes.ok) {
        const qData = (await qRes.json()) as { quizzes?: QuizRecord[] };
        const list = qData.quizzes || [];
        setAllQuizzes(list);
        if (authUser) {
          setMyQuizzes(list.filter((q) => q.teacherId === authUser.id));
        }
      }
    } finally {
      setLoadingQuizzes(false);
    }
  };

  const loadAdminData = async () => {
    if (!isAdmin || !authToken) return;
    setLoadingTeachers(true);
    try {
      const [tRes, eRes, cRes, bRes] = await Promise.all([
        fetch('/api/admin/teachers', { headers: { Authorization: `Bearer ${authToken}` } }),
        fetch('/api/events'),
        fetch('/api/admin/classes', { headers: { Authorization: `Bearer ${authToken}` } }),
        fetch('/api/broadcasts/site?includeExpired=1', {
          headers: { Authorization: `Bearer ${authToken}` },
        }),
      ]);
      if (tRes.ok) {
        const tData = (await tRes.json()) as { teachers?: TeacherAdminRow[] };
        setTeachersList(tData.teachers || []);
      }
      if (eRes.ok) {
        const eData = (await eRes.json()) as { events?: GlobalEventRecord[] };
        setEventsList(eData.events || []);
      }
      if (cRes.ok) {
        const cData = (await cRes.json()) as {
          classes?: Array<ClassRecord & { assignmentCount?: number }>;
        };
        const clsList = cData.classes || [];
        setAdminClasses(clsList);
        if (!broadcastClassId && clsList.length > 0) {
          setBroadcastClassId(clsList[0].id);
        }
      }
      if (bRes.ok) {
        const bData = (await bRes.json()) as { broadcasts?: MessageRecord[] };
        setSiteBroadcasts(bData.broadcasts || []);
      }
    } finally {
      setLoadingTeachers(false);
    }
  };

  useEffect(() => {
    loadQuizzes();
  }, [authUser?.id, authToken]);

  useEffect(() => {
    if (isAdmin && authToken) {
      loadAdminData();
    }
  }, [isAdmin, authToken]);

  const handleTeacherSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setTchError(null);
    setTchLoading(true);
    try {
      const res = await fetch('/api/auth/teacher-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: tchName, code: tchCode }),
      });
      const data = (await res.json()) as { error?: string; user?: AuthUser; token?: string };
      if (!res.ok || !data.user || !data.token) {
        setTchError(data.error || 'Could not sign in as teacher.');
        return;
      }
      setTchCode('');
      playTone('chime');
      onAuthenticated(data.user, data.token);
    } catch {
      setTchError('Network error while signing in.');
    } finally {
      setTchLoading(false);
    }
  };

  const handleAdminSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setAdmError(null);
    setAdmLoading(true);
    try {
      const res = await fetch('/api/auth/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: admName, code: admCode }),
      });
      const data = (await res.json()) as { error?: string; user?: AuthUser; token?: string };
      if (!res.ok || !data.user || !data.token) {
        setAdmError(data.error || 'Invalid admin credentials.');
        return;
      }
      setAdmCode('');
      playTone('chime');
      onAuthenticated(data.user, data.token);
    } catch {
      setAdmError('Network error while unlocking admin panel.');
    } finally {
      setAdmLoading(false);
    }
  };

  const launchRoom = async (mode: 'contexto' | 'scrabble' | 'quiz', quizId?: string) => {
    setHostingBusy(true);
    try {
      const res = await fetch('/api/rooms/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          hostName: authUser?.name || 'Teacher',
          quizId,
          customTargetWord: mode === 'contexto' ? customContextoWord.trim() || undefined : undefined,
        }),
      });
      const data = (await res.json()) as {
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
      setHostingBusy(false);
    }
  };

  const handleDeleteQuiz = async (quizId: string) => {
    if (!authToken) return;
    const res = await fetch(`/api/quizzes/${quizId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      setMyQuizzes((prev) => prev.filter((q) => q.id !== quizId));
      setAllQuizzes((prev) => prev.filter((q) => q.id !== quizId));
    }
  };

  // Admin Teacher CRUD handlers
  const handleAdminCreateTeacher = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setAdminActionError(null);
    setAdminMessage(null);
    const res = await fetch('/api/admin/teachers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        name: newTchName,
        email: newTchEmail,
        password: newTchPass,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setAdminActionError(data.error || 'Could not create teacher.');
      return;
    }
    setNewTchName('');
    setNewTchEmail('');
    setNewTchPass('');
    setAdminMessage('Teacher account added.');
    await loadAdminData();
  };

  const startEditingTeacher = (t: TeacherAdminRow) => {
    setEditingTeacherId(t.id);
    setEditName(t.name);
    setEditEmail(t.email);
    setEditStatus(t.status);
    setEditNewPass('');
  };

  const handleSaveTeacherEdit = async (teacherId: string) => {
    if (!authToken) return;
    setAdminActionError(null);
    setAdminMessage(null);
    const res = await fetch(`/api/admin/teachers/${teacherId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        name: editName,
        email: editEmail,
        status: editStatus,
        newPassword: editNewPass || undefined,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setAdminActionError(data.error || 'Could not update teacher account.');
      return;
    }
    setEditingTeacherId(null);
    setAdminMessage('Teacher account updated.');
    await loadAdminData();
  };

  const handleDeleteTeacher = async (teacherId: string) => {
    if (!authToken) return;
    setAdminActionError(null);
    const res = await fetch(`/api/admin/teachers/${teacherId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      setAdminMessage('Teacher account removed.');
      await loadAdminData();
    }
  };

  // Admin Class Creation, Pinning & Deletion
  const handleAdminCreateClass = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setAdminActionError(null);
    setAdminMessage(null);
    setCreatingAdmClass(true);
    try {
      const res = await fetch('/api/classes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: admClassName,
          logoText: admClassCode || 'ADM',
          logoColor: 'coral',
          logoIcon: 'award',
          description: admClassDesc,
        }),
      });
      const data = (await res.json()) as { error?: string; classRecord?: ClassRecord };
      if (!res.ok || !data.classRecord) {
        setAdminActionError(data.error || 'Could not create admin class.');
        return;
      }
      setAdmClassName('');
      setAdmClassDesc('');
      setAdminMessage(`Created your class "${data.classRecord.name}" (Join code: ${data.classRecord.joinCode}).`);
      playTone('chime');
      await loadAdminData();
      onClassesChanged?.();
    } finally {
      setCreatingAdmClass(false);
    }
  };

  const handleAdminJoinClass = async (classId: string) => {
    if (!authToken) return;
    setAdminActionError(null);
    const res = await fetch('/api/classes/join', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ classId }),
    });
    const data = (await res.json()) as { error?: string; className?: string };
    if (!res.ok) {
      setAdminActionError(data.error || 'Could not enter class.');
      return;
    }
    setAdminMessage(`Entered "${data.className || 'class'}" and pinned it to your top tabs.`);
    playTone('chime');
    await loadAdminData();
    onClassesChanged?.();
  };

  const handleAdminDeleteClass = async (classId: string) => {
    if (!authToken) return;
    setAdminActionError(null);
    const res = await fetch(`/api/admin/classes/${classId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setAdminActionError(data.error || 'Could not delete class.');
      return;
    }
    setConfirmDeleteClassId(null);
    setAdminMessage('Class and all its assignments/messages deleted.');
    playTone('chime');
    await loadAdminData();
    onClassesChanged?.();
  };

  // Admin Unrestricted Broadcasts
  const handleSendAdminBroadcast = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken || !broadcastBody.trim()) return;
    setAdminActionError(null);
    setAdminMessage(null);
    setSendingBroadcast(true);
    try {
      const res = await fetch('/api/admin/broadcast', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          scope: broadcastScope,
          classId: broadcastScope === 'class' ? broadcastClassId : undefined,
          body: broadcastBody,
          broadcastColor,
          broadcastFontSize,
          broadcastDurationSec,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setAdminActionError(data.error || 'Could not send broadcast.');
        return;
      }
      setBroadcastBody('');
      setAdminMessage(
        broadcastScope === 'site'
          ? 'Broadcast published across the whole site.'
          : 'Broadcast sent into the selected class chat.'
      );
      playTone('success');
      await loadAdminData();
      onBroadcastSent?.();
    } finally {
      setSendingBroadcast(false);
    }
  };

  const handleDeleteBroadcast = async (messageId: string) => {
    if (!authToken) return;
    await fetch(`/api/admin/messages/${messageId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    await loadAdminData();
    onBroadcastSent?.();
  };

  // Admin Global Events handlers
  const handleLaunchGlobalEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setAdminActionError(null);
    setAdminMessage(null);
    setLaunchingEvent(true);
    try {
      const res = await fetch('/api/admin/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title: evtTitle,
          description: evtDesc,
          mode: evtMode,
          quizId: evtMode === 'quiz' ? evtQuizId || undefined : undefined,
          customTargetWord: evtMode === 'contexto' ? evtSecretWord || undefined : undefined,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        event?: GlobalEventRecord;
        hostSession?: ActiveRoomSession;
      };
      if (!res.ok || !data.event) {
        setAdminActionError(data.error || 'Could not launch event.');
        return;
      }
      setEvtTitle('');
      setEvtDesc('');
      setEvtSecretWord('');
      setAdminMessage(`Live Event "${data.event.title}" is now open to everyone on Home (Room ${data.event.roomCode}).`);
      playTone('success');
      await loadAdminData();
    } finally {
      setLaunchingEvent(false);
    }
  };

  const handleJoinHostedEvent = async (roomCode: string) => {
    const res = await fetch('/api/rooms/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: roomCode,
        playerName: authUser?.name || 'Admin Host',
      }),
    });
    const data = (await res.json()) as {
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
  };

  const handleEndEvent = async (eventId: string) => {
    if (!authToken) return;
    await fetch(`/api/admin/events/${eventId}/end`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    await loadAdminData();
  };

  // --- SIGNED OUT / STUDENT VIEW: TEACHER PASSWORD SIGN-IN + ADMIN ACCOUNT CREATION ---
  if (!isTeacherOrAdmin) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-7">
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            Teacher &amp; Admin Studio
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Teachers sign in with their name and teacher password. Admins create or unlock an admin account using their name and admin password.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          {/* Teacher Account Card */}
          <form
            onSubmit={handleTeacherSignIn}
            className="rounded-2xl border-2 border-[#3B6FF5] bg-white p-6 space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#EEF4FF] text-[#3B6FF5] flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Create / Sign In Teacher Account</h2>
                <p className="text-xs text-slate-500">Enter your name and the teacher access password</p>
              </div>
            </div>

            <div>
              <label htmlFor="studio-tch-name" className="block text-xs font-bold text-slate-700 mb-1">
                Teacher Name
              </label>
              <input
                id="studio-tch-name"
                type="text"
                value={tchName}
                onChange={(e) => setTchName(e.target.value)}
                placeholder="e.g. Ms. Alvarez"
                required
                className="w-full px-3.5 py-2.5 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl focus:outline-none focus:border-[#3B6FF5] focus:bg-white"
              />
            </div>

            <div>
              <label htmlFor="studio-tch-code" className="block text-xs font-bold text-slate-700 mb-1">
                Teacher Password
              </label>
              <input
                id="studio-tch-code"
                type="password"
                value={tchCode}
                onChange={(e) => setTchCode(e.target.value)}
                placeholder="Enter teacher password"
                required
                className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-[#F4F7FC] border border-slate-300 rounded-xl focus:outline-none focus:border-[#3B6FF5] focus:bg-white"
              />
            </div>

            {tchError && (
              <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {tchError}
              </p>
            )}

            <button
              type="submit"
              disabled={tchLoading}
              className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full disabled:opacity-60"
            >
              {tchLoading ? 'Signing In…' : 'Open Teacher Studio'}
            </button>
          </form>

          {/* Admin Account Card */}
          <form
            onSubmit={handleAdminSignIn}
            className="rounded-2xl border-2 border-[#FCD34D] bg-[#FEFCE8] p-3"
          >
            <div className="bg-white rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">Create / Open Admin Account</h2>
                  <p className="text-xs text-slate-500">Edit teacher accounts &amp; host live site-wide events</p>
                </div>
              </div>

              <div>
                <label htmlFor="studio-adm-name" className="block text-xs font-bold text-slate-700 mb-1">
                  Admin Name
                </label>
                <input
                  id="studio-adm-name"
                  type="text"
                  value={admName}
                  onChange={(e) => setAdmName(e.target.value)}
                  placeholder="Enter your name"
                  required
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl focus:outline-none focus:border-[#3B6FF5] focus:bg-white"
                />
              </div>

              <div>
                <label htmlFor="studio-adm-code" className="block text-xs font-bold text-slate-700 mb-1">
                  Admin Password
                </label>
                <input
                  id="studio-adm-code"
                  type="password"
                  value={admCode}
                  onChange={(e) => setAdmCode(e.target.value)}
                  placeholder="Enter admin password"
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-[#F4F7FC] border border-slate-300 rounded-xl focus:outline-none focus:border-[#3B6FF5] focus:bg-white"
                />
              </div>

              {admError && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {admError}
                </p>
              )}

              <button
                type="submit"
                disabled={admLoading}
                className="w-full py-2.5 px-4 text-sm font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-full disabled:opacity-60"
              >
                {admLoading ? 'Verifying…' : 'Create / Enter Admin Panel'}
              </button>
            </div>
          </form>
        </div>

        {/* Quick Guest Room Launchers */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">Quick Guest Room Launchers</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              disabled={hostingBusy}
              onClick={() => launchRoom('contexto')}
              className="py-2.5 px-4 text-sm font-bold text-slate-900 bg-[#F4F7FC] hover:bg-slate-200 rounded-xl text-left"
            >
              Host Contexto Room →
            </button>
            <button
              type="button"
              disabled={hostingBusy}
              onClick={() => launchRoom('scrabble')}
              className="py-2.5 px-4 text-sm font-bold text-slate-900 bg-[#F4F7FC] hover:bg-slate-200 rounded-xl text-left"
            >
              Host Scrabble Table →
            </button>
            <button
              type="button"
              onClick={onOpenQuizBuilder}
              className="py-2.5 px-4 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-xl text-left"
            >
              Build a Book Context Quiz →
            </button>
          </div>
        </section>
      </div>
    );
  }

  // --- SIGNED IN AS TEACHER OR ADMIN ---
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-7">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-[#3B6FF5] uppercase tracking-wide">
            {isAdmin ? 'Admin Control Center' : 'Teacher Studio'} · {authUser.name}
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">
            Welcome, {authUser.name}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenClasses}
            className="px-4 py-2 text-xs font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-full"
          >
            Classes &amp; Assignments
          </button>
          <button
            type="button"
            onClick={onOpenQuizBuilder}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Quiz</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-full"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* ADMIN PANEL (VISIBLE WHEN SIGNED IN AS ADMIN) */}
      {isAdmin && (
        <section className="rounded-2xl border-2 border-[#B91C1C] bg-[#FFF5F5] p-3 space-y-4">
          <div className="bg-[#FFFDF9] rounded-xl p-6 space-y-5 border border-[#F3CECD]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE8DC] pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#B91C1C] text-white flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">Admin Panel</h2>
                  <p className="text-xs text-slate-600">
                    Manage teachers, create/delete classes, broadcast without restrictions, and host live events
                  </p>
                </div>
              </div>

              <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-2xl sm:rounded-full gap-1">
                <button
                  type="button"
                  onClick={() => setAdminTab('teachers')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-full transition-colors ${
                    adminTab === 'teachers' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Teachers ({teachersList.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAdminTab('classes')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-full transition-colors ${
                    adminTab === 'classes' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Classes ({adminClasses.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAdminTab('broadcasts')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-full transition-colors ${
                    adminTab === 'broadcasts' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  <span>Broadcasts</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAdminTab('events')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-full transition-colors ${
                    adminTab === 'events' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Events ({eventsList.filter((e) => e.status === 'live').length} Live)</span>
                </button>
              </div>
            </div>

            {adminMessage && (
              <p className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                {adminMessage}
              </p>
            )}
            {adminActionError && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                {adminActionError}
              </p>
            )}

            {adminTab === 'teachers' && (
              <div className="space-y-6">
                {/* Create Teacher Form */}
                <form
                  onSubmit={handleAdminCreateTeacher}
                  className="bg-[#F4F7FC] border border-slate-200 rounded-xl p-4 space-y-3"
                >
                  <p className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-[#3B6FF5]" />
                    <span>Add Teacher Account</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      value={newTchName}
                      onChange={(e) => setNewTchName(e.target.value)}
                      placeholder="Teacher Name"
                      required
                      className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                    />
                    <input
                      type="email"
                      value={newTchEmail}
                      onChange={(e) => setNewTchEmail(e.target.value)}
                      placeholder="teacher@school.edu"
                      required
                      className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                    />
                    <input
                      type="password"
                      value={newTchPass}
                      onChange={(e) => setNewTchPass(e.target.value)}
                      placeholder="Initial password (min 6)"
                      className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                    />
                    <button
                      type="submit"
                      className="py-2 px-4 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-xl"
                    >
                      Add Teacher
                    </button>
                  </div>
                </form>

                {/* Teacher Accounts List */}
                {loadingTeachers ? (
                  <p className="text-xs text-slate-500">Loading teacher accounts…</p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                    {teachersList.map((t) => {
                      const isEditing = editingTeacherId === t.id;
                      return (
                        <div key={t.id} className="p-4 bg-white space-y-3">
                          {isEditing ? (
                            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-center">
                              <input
                                type="text"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                className="px-3 py-1.5 text-xs bg-[#F4F7FC] border border-slate-300 rounded-lg"
                              />
                              <input
                                type="email"
                                value={editEmail}
                                onChange={(e) => setEditEmail(e.target.value)}
                                className="px-3 py-1.5 text-xs bg-[#F4F7FC] border border-slate-300 rounded-lg"
                              />
                              <select
                                value={editStatus}
                                onChange={(e) => setEditStatus(e.target.value as 'active' | 'suspended')}
                                className="px-3 py-1.5 text-xs bg-[#F4F7FC] border border-slate-300 rounded-lg"
                              >
                                <option value="active">Active</option>
                                <option value="suspended">Suspended</option>
                              </select>
                              <input
                                type="password"
                                value={editNewPass}
                                onChange={(e) => setEditNewPass(e.target.value)}
                                placeholder="New password (optional)"
                                className="px-3 py-1.5 text-xs bg-[#F4F7FC] border border-slate-300 rounded-lg"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSaveTeacherEdit(t.id)}
                                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-3 text-xs font-bold text-white bg-emerald-600 rounded-lg"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Save</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTeacherId(null)}
                                  className="py-1.5 px-2.5 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="font-bold text-sm text-slate-900">{t.name}</p>
                                  <span
                                    className={`px-2 py-0.5 text-[11px] font-bold rounded-full ${
                                      t.status === 'active'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-red-50 text-red-700'
                                    }`}
                                  >
                                    {t.status}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500">
                                  {t.email} · {t.quizCount} quizzes
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => startEditingTeacher(t)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-full"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTeacher(t.id)}
                                  aria-label={`Delete ${t.name}`}
                                  className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-full"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {adminTab === 'classes' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleAdminCreateClass}
                  className="bg-[#F4F7FC] border border-slate-200 rounded-xl p-4 space-y-3"
                >
                  <p className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-[#3B6FF5]" />
                    <span>Create Your Own Admin Class</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      value={admClassName}
                      onChange={(e) => setAdmClassName(e.target.value)}
                      placeholder="Class Name"
                      required
                      className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                    />
                    <input
                      type="text"
                      value={admClassCode}
                      onChange={(e) => setAdmClassCode(e.target.value.toUpperCase())}
                      maxLength={6}
                      placeholder="Badge (e.g. ADM)"
                      className="px-3 py-2 text-xs font-mono-num uppercase bg-white border border-slate-300 rounded-xl"
                    />
                    <input
                      type="text"
                      value={admClassDesc}
                      onChange={(e) => setAdmClassDesc(e.target.value)}
                      placeholder="Description (optional)"
                      className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                    />
                    <button
                      type="submit"
                      disabled={creatingAdmClass}
                      className="py-2 px-4 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-xl disabled:opacity-60"
                    >
                      {creatingAdmClass ? 'Creating…' : 'Create My Class'}
                    </button>
                  </div>
                </form>

                {adminClasses.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">No classes created on the site yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                    {adminClasses.map((cls) => (
                      <div key={cls.id} className="p-4 bg-white flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-sm text-slate-900">{cls.name}</p>
                          <p className="text-xs text-slate-500">
                            Owner: {cls.teacherName} · Code{' '}
                            <span className="font-mono-num font-bold text-slate-700">{cls.joinCode}</span> ·{' '}
                            {cls.memberCount} members · {cls.assignmentCount ?? 0} assignments
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenClassById?.(cls.id)}
                            className="px-3.5 py-1.5 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
                          >
                            Open Class
                          </button>
                          {!cls.joined && (
                            <button
                              type="button"
                              onClick={() => handleAdminJoinClass(cls.id)}
                              className="px-3.5 py-1.5 text-xs font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-full"
                            >
                              Pin to Top Tabs
                            </button>
                          )}
                          {confirmDeleteClassId === cls.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleAdminDeleteClass(cls.id)}
                                className="px-3 py-1.5 text-xs font-bold text-white bg-red-600 rounded-full"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteClassId(null)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 rounded-full"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteClassId(cls.id)}
                              aria-label={`Delete class ${cls.name}`}
                              className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-full"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {adminTab === 'broadcasts' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleSendAdminBroadcast}
                  className="bg-[#F4F7FC] border border-slate-200 rounded-xl p-4 space-y-3"
                >
                  <p className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <Megaphone className="w-4 h-4 text-[#FB7150]" />
                    <span>Send Unrestricted Admin Broadcast</span>
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Broadcast Target</label>
                      <select
                        value={broadcastScope}
                        onChange={(e) => setBroadcastScope(e.target.value as 'site' | 'class')}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                      >
                        <option value="site">Whole Site (Everyone)</option>
                        <option value="class">Specific Class Chat</option>
                      </select>
                    </div>
                    {broadcastScope === 'class' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Select Class</label>
                        <select
                          value={broadcastClassId}
                          onChange={(e) => setBroadcastClassId(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                        >
                          {adminClasses.map((cls) => (
                            <option key={cls.id} value={cls.id}>
                              {cls.name} ({cls.teacherName})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <textarea
                    rows={3}
                    value={broadcastBody}
                    onChange={(e) => setBroadcastBody(e.target.value)}
                    placeholder="Write any announcement or message without length or content restrictions…"
                    required
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-[#3B6FF5]"
                  />

                  <BroadcastStyleControls
                    color={broadcastColor}
                    onColorChange={setBroadcastColor}
                    fontSize={broadcastFontSize}
                    onFontSizeChange={setBroadcastFontSize}
                    durationSec={broadcastDurationSec}
                    onDurationSecChange={setBroadcastDurationSec}
                    previewText={broadcastBody}
                    senderName={authUser.name}
                  />

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={sendingBroadcast || (broadcastScope === 'class' && !broadcastClassId)}
                      className="px-5 py-2 text-xs font-bold text-white bg-[#FB7150] hover:bg-[#EA5E3D] rounded-full disabled:opacity-60"
                    >
                      {sendingBroadcast ? 'Broadcasting…' : 'Send Broadcast'}
                    </button>
                  </div>
                </form>

                <div className="space-y-2.5">
                  <p className="text-xs font-extrabold text-slate-700">Recent Site-Wide Broadcasts</p>
                  {siteBroadcasts.length === 0 ? (
                    <p className="text-xs text-slate-500">No site-wide broadcasts posted yet.</p>
                  ) : (
                    siteBroadcasts.map((msg) => {
                      const chipColor = normalizeHexColor(msg.broadcastColor);
                      const remaining = formatBroadcastRemaining(msg.expiresAt, msg.broadcastDurationSec);
                      const isExpired = remaining === 'Expired';
                      return (
                        <div
                          key={msg.id}
                          className={`border rounded-xl p-3.5 bg-white flex items-start justify-between gap-3 ${
                            isExpired ? 'border-slate-200 opacity-70' : 'border-slate-200'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span
                                style={{ backgroundColor: chipColor }}
                                className="w-3 h-3 rounded-full border border-black/15 inline-block shrink-0"
                              />
                              <span className="font-bold text-slate-800">{msg.senderName}</span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-500">{new Date(msg.createdAt).toLocaleString()}</span>
                              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-slate-100 text-slate-700 uppercase">
                                {msg.broadcastFontSize || 'md'}
                              </span>
                              <span
                                className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                                  isExpired
                                    ? 'bg-slate-200 text-slate-600'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {remaining}
                              </span>
                            </div>
                            <p
                              className={`text-slate-800 whitespace-pre-wrap break-words ${getBroadcastFontClass(
                                msg.broadcastFontSize,
                                'card'
                              )}`}
                            >
                              {msg.body}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteBroadcast(msg.id)}
                            aria-label="Delete broadcast"
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-full hover:bg-red-50 shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {adminTab === 'events' && (
              <div className="space-y-6">
                {/* Launch Global Event Form */}
                <form
                  onSubmit={handleLaunchGlobalEvent}
                  className="bg-[#F4F7FC] border border-slate-200 rounded-xl p-5 space-y-4"
                >
                  <p className="text-sm font-extrabold text-slate-900">
                    Launch a Site-Wide Live Event (Everyone Can Join)
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">Event Title</label>
                      <input
                        type="text"
                        value={evtTitle}
                        onChange={(e) => setEvtTitle(e.target.value)}
                        placeholder="e.g. Friday School-Wide English Championship"
                        required
                        className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Game Mode</label>
                      <select
                        value={evtMode}
                        onChange={(e) =>
                          setEvtMode(e.target.value as 'quiz' | 'contexto' | 'scrabble' | 'scrabble_team')
                        }
                        className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                      >
                        <option value="quiz">Big Live Quiz</option>
                        <option value="contexto">Global Contexto</option>
                        <option value="scrabble">Scrabble Table</option>
                        <option value="scrabble_team">Scrabble Team Match (Leaderboards)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Description</label>
                      <input
                        type="text"
                        value={evtDesc}
                        onChange={(e) => setEvtDesc(e.target.value)}
                        placeholder="Everyone on Word Wizz can click Join Event on Home!"
                        className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                      />
                    </div>

                    {evtMode === 'quiz' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Quiz to Host</label>
                        <select
                          value={evtQuizId}
                          onChange={(e) => setEvtQuizId(e.target.value)}
                          className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                        >
                          <option value="">Default Featured Quiz</option>
                          {allQuizzes.map((q) => (
                            <option key={q.id} value={q.id}>
                              {q.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {evtMode === 'contexto' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Custom Secret Word (optional)
                        </label>
                        <input
                          type="text"
                          value={evtSecretWord}
                          onChange={(e) => setEvtSecretWord(e.target.value)}
                          placeholder="e.g. horizon"
                          className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={launchingEvent}
                      className="px-6 py-2.5 text-xs font-bold text-white bg-[#FB7150] hover:bg-[#EA5E3D] rounded-full disabled:opacity-60"
                    >
                      {launchingEvent ? 'Launching Event…' : 'Launch Global Event'}
                    </button>
                  </div>
                </form>

                {/* Active & Past Events */}
                <div className="space-y-2.5">
                  {eventsList.map((ev) => (
                    <div
                      key={ev.id}
                      className="border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 bg-white"
                    >
                      <div>
                        <p className="text-xs font-bold text-[#FB7150] uppercase">
                          {ev.status === 'live' ? 'LIVE' : 'ENDED'} · {ev.mode} · Room {ev.roomCode}
                        </p>
                        <p className="font-bold text-sm text-slate-900">{ev.title}</p>
                        <p className="text-xs text-slate-500">
                          {ev.playerCount ?? 0} players currently in room
                        </p>
                      </div>
                      {ev.status === 'live' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleJoinHostedEvent(ev.roomCode)}
                            className="px-4 py-1.5 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
                          >
                            Enter Event Room
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEndEvent(ev.id)}
                            className="px-3.5 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-full"
                          >
                            End Event
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Teacher quick classroom game launchers */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">Host Classroom Contexto</h2>
          <p className="text-sm text-slate-600">
            Set a custom vocabulary word from today&rsquo;s reading or use a random word, then share the room code.
          </p>
          <div className="flex gap-2.5">
            <input
              type="text"
              value={customContextoWord}
              onChange={(e) => setCustomContextoWord(e.target.value)}
              placeholder="Optional target word (e.g. metaphor)"
              className="flex-1 px-3.5 py-2 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl"
            />
            <button
              type="button"
              disabled={hostingBusy}
              onClick={() => launchRoom('contexto')}
              className="px-5 py-2 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full whitespace-nowrap shrink-0"
            >
              Launch Room
            </button>
          </div>
        </div>

        <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Host Scrabble Table or Team Match</h2>
            <p className="text-sm text-slate-600 mt-1">
              Open a live multiplayer Scrabble table or Team Match with real-time leaderboards.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={hostingBusy}
              onClick={() => launchRoom('scrabble')}
              className="px-4 py-2 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full"
            >
              Host Scrabble
            </button>
            <button
              type="button"
              disabled={hostingBusy}
              onClick={async () => {
                setHostingBusy(true);
                try {
                  const res = await fetch('/api/rooms/create', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      mode: 'scrabble',
                      scrabbleVariant: 'team',
                      hostName: authUser?.name || 'Teacher',
                    }),
                  });
                  const data = (await res.json()) as {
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
                  setHostingBusy(false);
                }
              }}
              className="px-4 py-2 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-full"
            >
              Host Team Match
            </button>
          </div>
        </div>
      </section>

      {/* Saved Teacher Quizzes */}
      <section className="space-y-4">
        <h2 className="text-xl font-extrabold text-slate-900">Your Saved Quizzes</h2>
        {loadingQuizzes ? (
          <p className="text-sm text-slate-500">Loading your quizzes…</p>
        ) : myQuizzes.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
            <p className="text-sm text-slate-600">You haven&rsquo;t saved any quizzes under your account yet.</p>
            <button
              type="button"
              onClick={onOpenQuizBuilder}
              className="px-5 py-2.5 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
            >
              Create Your First Quiz
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {myQuizzes.map((quiz) => (
              <article
                key={quiz.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <p className="text-xs text-slate-500">
                    {quiz.topic} · {quiz.difficulty} · {quiz.questions.length} Qs
                  </p>
                  <h3 className="text-lg font-extrabold text-slate-900 mt-1">{quiz.title}</h3>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={hostingBusy}
                    onClick={() => launchRoom('quiz', quiz.id)}
                    className="flex-1 py-2 px-3 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
                  >
                    Host Live Room
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteQuiz(quiz.id)}
                    aria-label={`Delete ${quiz.title}`}
                    className="p-2 text-slate-500 hover:text-red-600 rounded-full hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* If currently signed in as Teacher (not yet Admin), offer quick Admin unlock box */}
      {!isAdmin && (
        <form
          onSubmit={handleAdminSignIn}
          className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-end gap-3"
        >
          <div className="flex-1">
            <p className="text-xs font-extrabold text-slate-800 mb-1">Switch to Admin Account</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={admName}
                onChange={(e) => setAdmName(e.target.value)}
                placeholder="Your admin name"
                required
                className="px-3.5 py-2 text-xs bg-[#F4F7FC] border border-slate-300 rounded-xl"
              />
              <input
                type="password"
                value={admCode}
                onChange={(e) => setAdmCode(e.target.value)}
                placeholder="Admin password"
                required
                className="px-3.5 py-2 text-xs font-mono-num bg-[#F4F7FC] border border-slate-300 rounded-xl"
              />
            </div>
            {admError && <p className="text-xs text-red-600 mt-1">{admError}</p>}
          </div>
          <button
            type="submit"
            disabled={admLoading}
            className="px-5 py-2 text-xs font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-full whitespace-nowrap shrink-0"
          >
            {admLoading ? 'Unlocking…' : 'Create / Enter Admin'}
          </button>
        </form>
      )}
    </div>
  );
}
