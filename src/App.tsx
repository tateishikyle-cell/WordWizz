import { useCallback, useEffect, useState } from 'react';
import { AccountModal } from './components/AccountModal';
import { AssignmentsView } from './components/AssignmentsView';
import { ClassesView } from './components/ClassesView';
import { ContextoView } from './components/ContextoView';
import { JoinRoomModal } from './components/JoinRoomModal';
import { MessagesView } from './components/MessagesView';
import { OverviewPage } from './components/OverviewPage';
import { QuizzesView } from './components/QuizzesView';
import { ScrabbleView } from './components/ScrabbleView';
import { SideRail } from './components/SideRail';
import { TeacherStudioView } from './components/TeacherStudioView';
import { TopBar } from './components/TopBar';
import type { ActiveRoomSession, AuthUser, ClassRecord, NavTab } from './types';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [quizInitialView, setQuizInitialView] = useState<'browse' | 'create'>('browse');
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  // Authenticated student, teacher, or admin session stored strictly in React memory
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);

  // User's real enrolled/owned classes for dynamic TopBar class tabs
  const [myClasses, setMyClasses] = useState<ClassRecord[]>([]);
  const [focusedClassId, setFocusedClassId] = useState<string | null>(null);
  const [messageClassId, setMessageClassId] = useState<string | null>(null);

  // Active multiplayer room session (Contexto, Scrabble, or Quiz)
  const [activeRoom, setActiveRoom] = useState<ActiveRoomSession | null>(null);

  const refreshMyClasses = useCallback(async () => {
    if (!authToken || !authUser) {
      setMyClasses([]);
      return;
    }
    try {
      const res = await fetch('/api/my/classes', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { classes?: ClassRecord[] };
        setMyClasses(data.classes || []);
      }
    } catch {
      // Ignore network errors while refreshing class tabs
    }
  }, [authToken, authUser]);

  useEffect(() => {
    refreshMyClasses();
  }, [refreshMyClasses]);

  const handleEnterRoom = (session: ActiveRoomSession) => {
    setActiveRoom(session);
    const mode = session.initialState.mode;
    if (mode === 'contexto') setActiveTab('contexto');
    else if (mode === 'scrabble') setActiveTab('scrabble');
    else setActiveTab('quizzes');
  };

  const handleLeaveRoom = () => {
    setActiveRoom(null);
  };

  const handleSelectTab = (tab: NavTab) => {
    if (tab === 'quizzes') setQuizInitialView('browse');
    if (tab === 'classes') setFocusedClassId(null);
    if (tab !== 'messages') setMessageClassId(null);
    setActiveTab(tab);
  };

  const handleSelectClassTab = (cls: ClassRecord) => {
    setFocusedClassId(cls.id);
    setActiveTab('classes');
  };

  const handleLogout = () => {
    setAuthUser(null);
    setAuthToken(null);
    setMyClasses([]);
    setFocusedClassId(null);
    setMessageClassId(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7FC] text-slate-900">
      <TopBar
        activeTab={activeTab}
        authUser={authUser}
        myClasses={myClasses}
        activeClassId={focusedClassId}
        onSelectTab={handleSelectTab}
        onSelectClass={handleSelectClassTab}
        onOpenAccountModal={() => setAccountModalOpen(true)}
      />

      <div className="flex-1 flex">
        <SideRail
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onOpenJoinRoom={() => setJoinModalOpen(true)}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <main className="flex-1">
            {activeTab === 'overview' && (
              <OverviewPage
                authUser={authUser}
                onNavigate={handleSelectTab}
                onJoinedRoom={handleEnterRoom}
                onOpenAccountModal={() => setAccountModalOpen(true)}
              />
            )}

            {activeTab === 'contexto' && (
              <ContextoView
                activeRoom={activeRoom}
                onEnterRoom={handleEnterRoom}
                onLeaveRoom={handleLeaveRoom}
              />
            )}

            {activeTab === 'scrabble' && (
              <ScrabbleView
                activeRoom={activeRoom}
                onEnterRoom={handleEnterRoom}
                onLeaveRoom={handleLeaveRoom}
              />
            )}

            {activeTab === 'quizzes' && (
              <QuizzesView
                authUser={authUser}
                authToken={authToken}
                activeRoom={activeRoom}
                onEnterRoom={handleEnterRoom}
                onLeaveRoom={handleLeaveRoom}
                initialView={quizInitialView}
              />
            )}

            {activeTab === 'classes' && (
              <ClassesView
                authUser={authUser}
                authToken={authToken}
                selectedClassId={focusedClassId}
                onSelectClassId={setFocusedClassId}
                onClassesChanged={refreshMyClasses}
                onOpenClassChat={(classId) => {
                  setMessageClassId(classId);
                  setActiveTab('messages');
                }}
                onOpenAccountModal={() => setAccountModalOpen(true)}
              />
            )}

            {activeTab === 'assignments' && (
              <AssignmentsView
                authUser={authUser}
                authToken={authToken}
                myClasses={myClasses}
                onOpenAccountModal={() => setAccountModalOpen(true)}
                onNavigate={handleSelectTab}
              />
            )}

            {activeTab === 'messages' && (
              <MessagesView
                authUser={authUser}
                authToken={authToken}
                initialClassId={messageClassId}
                onOpenAccountModal={() => setAccountModalOpen(true)}
                onNavigate={handleSelectTab}
              />
            )}

            {activeTab === 'teacher' && (
              <TeacherStudioView
                authUser={authUser}
                authToken={authToken}
                onAuthenticated={(user, token) => {
                  setAuthUser(user);
                  setAuthToken(token);
                }}
                onLogout={handleLogout}
                onOpenQuizBuilder={() => {
                  setQuizInitialView('create');
                  setActiveTab('quizzes');
                }}
                onOpenClasses={() => handleSelectTab('classes')}
                onEnterRoom={handleEnterRoom}
              />
            )}
          </main>

          <footer className="border-t border-slate-200 bg-white py-5 mt-10">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
              <span>Word Wizz — English Word Games, Quizzes &amp; Classroom Studio</span>
              <span>Play solo or join live rooms &amp; classes anytime</span>
            </div>
          </footer>
        </div>
      </div>

      <AccountModal
        open={accountModalOpen}
        authUser={authUser}
        onClose={() => setAccountModalOpen(false)}
        onAuthenticated={(user, token) => {
          setAuthUser(user);
          setAuthToken(token);
        }}
        onLogout={handleLogout}
        onNavigate={handleSelectTab}
      />

      <JoinRoomModal
        open={joinModalOpen}
        onClose={() => setJoinModalOpen(false)}
        onJoined={handleEnterRoom}
      />
    </div>
  );
}
