import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, User, Users } from 'lucide-react';
import { playTone } from '../lib/audio';
import type { AuthUser, MessageRecord, MessageThread, NavTab } from '../types';

interface MessagesViewProps {
  authUser: AuthUser | null;
  authToken: string | null;
  initialClassId?: string | null;
  onOpenAccountModal: () => void;
  onNavigate: (tab: NavTab) => void;
}

export function MessagesView({
  authUser,
  authToken,
  initialClassId,
  onOpenAccountModal,
  onNavigate,
}: MessagesViewProps) {
  const [threads, setThreads] = useState<MessageThread[]>([]);
  const [selectedThread, setSelectedThread] = useState<MessageThread | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [draft, setDraft] = useState('');
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadThreads = async () => {
    if (!authToken || !authUser) {
      setThreads([]);
      setSelectedThread(null);
      return;
    }
    setLoadingThreads(true);
    try {
      const res = await fetch('/api/messages/threads', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { threads?: MessageThread[] };
      if (res.ok && data.threads) {
        setThreads(data.threads);
        if (initialClassId) {
          const match = data.threads.find(
            (t) => t.channelType === 'class' && t.classId === initialClassId
          );
          if (match) {
            setSelectedThread(match);
            return;
          }
        }
        if (!selectedThread && data.threads.length > 0) {
          setSelectedThread(data.threads[0]);
        } else if (selectedThread) {
          const refreshed = data.threads.find((t) => t.id === selectedThread.id);
          if (refreshed) setSelectedThread(refreshed);
        }
      }
    } finally {
      setLoadingThreads(false);
    }
  };

  const loadMessages = async (thread: MessageThread) => {
    if (!authToken) return;
    const params =
      thread.channelType === 'class'
        ? `channelType=class&classId=${encodeURIComponent(thread.classId || '')}`
        : `channelType=dm&peerId=${encodeURIComponent(thread.peerId || '')}`;
    try {
      const res = await fetch(`/api/messages?${params}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { messages?: MessageRecord[] };
      if (res.ok && data.messages) {
        setMessages(data.messages);
      }
    } catch {
      // Ignore transient poll error
    }
  };

  useEffect(() => {
    loadThreads();
  }, [authUser?.id, authToken, initialClassId]);

  useEffect(() => {
    if (!selectedThread || !authToken) {
      setMessages([]);
      return;
    }
    loadMessages(selectedThread);
    const id = window.setInterval(() => loadMessages(selectedThread), 3000);
    return () => clearInterval(id);
  }, [selectedThread?.id, authToken]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedThread || !authToken || !draft.trim()) return;
    setError(null);
    setSending(true);
    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          channelType: selectedThread.channelType,
          classId: selectedThread.classId,
          peerId: selectedThread.peerId,
          body: draft.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string; message?: MessageRecord };
      if (!res.ok || !data.message) {
        setError(data.error || 'Could not send message.');
        return;
      }
      setDraft('');
      setMessages((prev) => [...prev, data.message!]);
      playTone('tile');
    } finally {
      setSending(false);
    }
  };

  if (!authUser) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <div className="bg-white border-2 border-[#3B6FF5] rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#EEF4FF] text-[#3B6FF5] flex items-center justify-center mx-auto">
            <MessageSquare className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">Inbuilt Messaging</h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Sign in or make a student or teacher account to chat in your class channels and message teachers or classmates directly.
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

  const classThreads = threads.filter((t) => t.channelType === 'class');
  const dmThreads = threads.filter((t) => t.channelType === 'dm');

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Messages</h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Class discussions and direct teacher–student messaging.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('classes')}
          className="px-4 py-2 text-xs font-bold text-[#3B6FF5] bg-[#EEF4FF] hover:bg-[#DCE7FE] rounded-full"
        >
          Teachers &amp; Classes
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Thread List */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-5">
          {loadingThreads ? (
            <p className="text-xs text-slate-500 p-2">Loading conversations…</p>
          ) : threads.length === 0 ? (
            <div className="text-center py-6 space-y-2">
              <p className="text-xs text-slate-600">
                No class chats or contacts yet. Join or create a class to start messaging!
              </p>
            </div>
          ) : (
            <>
              {classThreads.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold text-slate-500 uppercase px-2">
                    Class Chats
                  </p>
                  {classThreads.map((t) => {
                    const active = selectedThread?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedThread(t)}
                        className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition-colors ${
                          active
                            ? 'bg-[#3B6FF5] text-white'
                            : 'hover:bg-[#F4F7FC] text-slate-900'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center font-extrabold text-xs shrink-0 ${
                            active ? 'bg-white/20 text-white' : 'bg-[#EEF4FF] text-[#3B6FF5]'
                          }`}
                        >
                          {t.logoText || <Users className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{t.title}</p>
                          <p
                            className={`text-[11px] truncate ${
                              active ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {t.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {dmThreads.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold text-slate-500 uppercase px-2">
                    Direct Messages
                  </p>
                  {dmThreads.map((t) => {
                    const active = selectedThread?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedThread(t)}
                        className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition-colors ${
                          active
                            ? 'bg-[#3B6FF5] text-white'
                            : 'hover:bg-[#F4F7FC] text-slate-900'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                            active ? 'bg-white/20 text-white' : 'bg-[#FEF3C7] text-[#D97706]'
                          }`}
                        >
                          <User className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{t.title}</p>
                          <p
                            className={`text-[11px] truncate ${
                              active ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {t.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </aside>

        {/* Right Conversation Pane */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl flex flex-col min-h-[460px] max-h-[600px]">
          {selectedThread ? (
            <>
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">{selectedThread.title}</h2>
                  <p className="text-xs text-slate-500">{selectedThread.subtitle}</p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#F4F7FC]">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-12">
                    No messages yet. Say hello to start the conversation!
                  </p>
                ) : (
                  messages.map((m) => {
                    const isMe = m.senderId === authUser.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-1 px-1">
                          <span className="font-bold text-slate-700">{isMe ? 'You' : m.senderName}</span>
                          <span className="capitalize">({m.senderRole})</span>
                        </div>
                        <div
                          className={`max-w-[80%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                            isMe
                              ? 'bg-[#3B6FF5] text-white rounded-br-sm'
                              : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm'
                          }`}
                        >
                          {m.body}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {error && (
                <p className="text-xs text-red-700 bg-red-50 px-4 py-2 border-t border-red-200">
                  {error}
                </p>
              )}

              <form onSubmit={handleSend} className="p-4 border-t border-slate-100 flex items-center gap-2.5">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message ${selectedThread.title}…`}
                  maxLength={2000}
                  className="flex-1 px-4 py-2.5 text-sm bg-[#F4F7FC] border border-slate-200 rounded-full focus:outline-none focus:border-[#3B6FF5] focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
              Select a class chat or contact on the left to start messaging.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
