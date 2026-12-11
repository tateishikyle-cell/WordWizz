import { useCallback, useEffect, useState } from 'react';
import { Megaphone, X } from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { AssignmentsView } from './components/AssignmentsView';
import { ClassesView } from './components/ClassesView';
import { ContextoView } from './components/ContextoView';
import { JoinRoomModal } from './components/JoinRoomModal';
import { MessagesView } from './components/MessagesView';
import { MyClassesView } from './components/MyClassesView';
import { OverviewPage } from './components/OverviewPage';
import { QuizzesView } from './components/QuizzesView';
import { ScrabbleView } from './components/ScrabbleView';
import { SideRail } from './components/SideRail';
import { TeacherStudioView } from './components/TeacherStudioView';
import { TopBar } from './components/TopBar';
import { WordshakeView } from './components/WordshakeView';
import { WinterBackdropLayer } from './components/FestiveDecor';
import { notifyLeaveRoom } from './lib/useRoomSocket';
import {
  formatBroadcastRemaining,
  getBroadcastFontClass,
  isLightHexColor,
  normalizeHexColor,
} from './lib/broadcastStyles';
import type {
  ActiveRoomSession,
  AuthUser,
  ClassRecord,
  MessageRecord,
  NavTab,
} from './types';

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

  // Site-wide admin broadcast banner state
  const [latestBroadcast, setLatestBroadcast] = useState<MessageRecord | null>(null);
  const [dismissedBroadcastId, setDismissedBroadcastId] = useState<string | null>(null);
  const [, setBroadcastTick] = useState(0);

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

  const refreshSiteBroadcasts = useCallback(async () => {
    try {
      const res = await fetch('/api/broadcasts/site');
      if (res.ok) {
        const data = (await res.json()) as { broadcasts?: MessageRecord[] };
        setLatestBroadcast(data.broadcasts?.[0] ?? null);
      }
    } catch {
      // Ignore transient broadcast poll error
    }
  }, []);

  useEffect(() => {
    refreshMyClasses();
  }, [refreshMyClasses]);

  useEffect(() => {
    refreshSiteBroadcasts();
    const id = window.setInterval(refreshSiteBroadcasts, 3000);
    return () => clearInterval(id);
  }, [refreshSiteBroadcasts]);

  useEffect(() => {
    if (!latestBroadcast?.expiresAt || latestBroadcast.expiresAt <= 0) return;
    const id = window.setInterval(() => {
      if (latestBroadcast.expiresAt && Date.now() >= latestBroadcast.expiresAt) {
        setLatestBroadcast(null);
        refreshSiteBroadcasts();
      } else {
        setBroadcastTick((t) => t + 1);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [latestBroadcast?.id, latestBroadcast?.expiresAt, refreshSiteBroadcasts]);

  useEffect(() => {
    if (!activeRoom) return;
    const handlePageHide = () => {
      notifyLeaveRoom(activeRoom);
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => window.removeEventListener('pagehide', handlePageHide);
  }, [activeRoom]);

  const handleEnterRoom = (session: ActiveRoomSession) => {
    setActiveRoom(session);
    const mode = session.initialState.mode;
    if (mode === 'contexto') setActiveTab('contexto');
    else if (mode === 'scrabble') setActiveTab('scrabble');
    else if (mode === 'wordshake') setActiveTab('wordshake');
    else setActiveTab('quizzes');
  };

  const handleLeaveRoom = () => {
    if (activeRoom) {
      notifyLeaveRoom(activeRoom);
    }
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
    if (activeTab === 'my-classes') {
      setActiveTab('overview');
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col bg-transparent text-slate-900">
      <WinterBackdropLayer />
      <div className="relative z-10 flex flex-col flex-1">
      <TopBar
        activeTab={activeTab}
        authUser={authUser}
        myClasses={myClasses}
        activeClassId={focusedClassId}
        onSelectTab={handleSelectTab}
        onSelectClass={handleSelectClassTab}
        onOpenAccountModal={() => setAccountModalOpen(true)}
      />

      {latestBroadcast &&
        latestBroadcast.id !== dismissedBroadcastId &&
        (!latestBroadcast.expiresAt ||
          latestBroadcast.expiresAt <= 0 ||
          Date.now() < latestBroadcast.expiresAt) && (() => {
          const bgColor = normalizeHexColor(latestBroadcast.broadcastColor);
          const lightBg = isLightHexColor(bgColor);
          const textColor = lightBg ? '#0F172A' : '#FFFFFF';
          const fontClass = getBroadcastFontClass(latestBroadcast.broadcastFontSize, 'banner');
          const hasTimer = Boolean(
            latestBroadcast.expiresAt &&
              latestBroadcast.expiresAt > 0 &&
              latestBroadcast.broadcastDurationSec &&
              latestBroadcast.broadcastDurationSec > 0
          );
          return (
            <div
              role="status"
              style={{
                backgroundColor: bgColor,
                color: textColor,
                borderColor: lightBg ? 'rgba(15, 23, 42, 0.12)' : 'rgba(0, 0, 0, 0.2)',
              }}
              className="border-b transition-colors"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Megaphone
                    className="w-4 h-4 shrink-0"
                    style={{ color: lightBg ? '#B91C1C' : '#FDE047' }}
                  />
                  <p className={`font-semibold break-words ${fontClass}`}>
                    <span className="font-extrabold">Admin Broadcast ({latestBroadcast.senderName}):</span>{' '}
                    {latestBroadcast.body}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {hasTimer && (
                    <span
                      style={{
                        backgroundColor: lightBg ? 'rgba(15, 23, 42, 0.1)' : 'rgba(255, 255, 255, 0.2)',
                      }}
                      className="px-2 py-0.5 rounded-full text-[11px] font-bold font-mono-num"
                    >
                      {formatBroadcastRemaining(
                        latestBroadcast.expiresAt,
                        latestBroadcast.broadcastDurationSec
                      )}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setDismissedBroadcastId(latestBroadcast.id)}
                    aria-label="Dismiss site announcement"
                    className="p-1 rounded-full hover:bg-black/15 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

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
                authUser={authUser}
                authToken={authToken}
                activeRoom={activeRoom}
                onEnterRoom={handleEnterRoom}
                onLeaveRoom={handleLeaveRoom}
              />
            )}

            {activeTab === 'wordshake' && (
              <WordshakeView
                authUser={authUser}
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

            {activeTab === 'my-classes' && (
              <MyClassesView
                authUser={authUser}
                authToken={authToken}
                myClasses={myClasses}
                onOpenClassWorkspace={handleSelectClassTab}
                onOpenClassChat={(classId) => {
                  setMessageClassId(classId);
                  setActiveTab('messages');
                }}
                onNavigate={handleSelectTab}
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
                onBroadcastSent={refreshSiteBroadcasts}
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
                onOpenClassById={(classId) => {
                  setFocusedClassId(classId);
                  setActiveTab('classes');
                }}
                onClassesChanged={refreshMyClasses}
                onBroadcastSent={refreshSiteBroadcasts}
                onEnterRoom={handleEnterRoom}
              />
            )}
          </main>

          <footer className="border-t border-[#E5DFD3] bg-[#FFFDF9] py-5 mt-10">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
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
    </div>
  );
}
