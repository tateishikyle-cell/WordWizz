import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Megaphone, MessageSquare, Send, Trash2, User, Users } from 'lucide-react';
import { playTone } from '../lib/audio';
import { BroadcastStyleControls } from './BroadcastStyleControls';
import {
  formatBroadcastRemaining,
  getBroadcastFontClass,
  isLightHexColor,
  normalizeHexColor,
  type BroadcastFontSize,
} from '../lib/broadcastStyles';
import type { AuthUser, MessageRecord, MessageThread, NavTab } from '../types';

interface MessagesViewProps {
  authUser: AuthUser | null;
  authToken: string | null;
  initialClassId?: string | null;
  onOpenAccountModal: () => void;
  onNavigate: (tab: NavTab) => void;
  onBroadcastSent?: () => void;
}

export function MessagesView({
  authUser,
  authToken,
  initialClassId,
  onOpenAccountModal,
  onNavigate,
  onBroadcastSent,
}: MessagesViewProps) {
  const [threads, setThreads] = useState<MessageThread[]>([]);
  const [selectedThread, setSelectedThread] = useState<MessageThread | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [draft, setDraft] = useState('');
  const [sendAsBroadcast, setSendAsBroadcast] = useState(false);
  const [broadcastColor, setBroadcastColor] = useState('#B91C1C');
  const [broadcastFontSize, setBroadcastFontSize] = useState<BroadcastFontSize>('md');
  const [broadcastDurationSec, setBroadcastDurationSec] = useState(0);
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const isAdmin = authUser?.role === 'admin';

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
      thread.channelType === 'site'
        ? 'channelType=site'
        : thread.channelType === 'class'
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
          isBroadcast: selectedThread.channelType === 'site' || (isAdmin && sendAsBroadcast),
          body: draft.trim(),
          ...(selectedThread.channelType === 'site' || (isAdmin && sendAsBroadcast)
            ? { broadcastColor, broadcastFontSize, broadcastDurationSec }
            : {}),
        }),
      });
      const data = (await res.json()) as { error?: string; message?: MessageRecord };
      if (!res.ok || !data.message) {
        setError(data.error || 'Could not send message.');
        return;
      }
      setDraft('');
      setMessages((prev) => [...prev, data.message!]);
      if (selectedThread.channelType === 'site') {
        onBroadcastSent?.();
      }
      playTone('tile');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!authToken || !isAdmin) return;
    const res = await fetch(`/api/admin/messages/${msgId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
      onBroadcastSent?.();
    }
  };

  if (!authUser) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <div className="bg-[#FFFDF9] border-2 border-[#2563EB] rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center mx-auto">
            <MessageSquare className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">Inbuilt Messaging</h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Sign in or make a student or teacher account to chat in your class channels, see announcements, and message teachers or classmates directly.
          </p>
          <button
            type="button"
            onClick={onOpenAccountModal}
            className="px-6 py-2.5 text-sm font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full"
          >
            Make Account / Sign In
          </button>
        </div>
      </div>
    );
  }

  const siteThreads = threads.filter((t) => t.channelType === 'site');
  const classThreads = threads.filter((t) => t.channelType === 'class');
  const dmThreads = threads.filter((t) => t.channelType === 'dm');
  const canCompose = selectedThread ? selectedThread.channelType !== 'site' || isAdmin : false;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-5">
      <div className="bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-5 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Messages</h1>
          <p className="text-xs text-slate-600 mt-0.5">
            {isAdmin
              ? 'Full admin messaging privileges — broadcast to the whole site, any class, or message anyone directly.'
              : 'Site announcements, class discussions, and direct teacher–student messaging.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('classes')}
          className="px-4 py-2 text-xs font-bold text-[#2563EB] bg-[#EEF4FF] hover:bg-[#DCE7FE] rounded-full"
        >
          Teachers &amp; Classes
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Thread List */}
        <aside className="lg:col-span-4 bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl p-4 space-y-5 max-h-[600px] overflow-y-auto">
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
              {siteThreads.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold text-[#B91C1C] uppercase px-2">
                    Announcements
                  </p>
                  {siteThreads.map((t) => {
                    const active = selectedThread?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedThread(t)}
                        className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition-colors ${
                          active
                            ? 'bg-[#B91C1C] text-white'
                            : 'hover:bg-[#FFF5F5] text-slate-900'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            active ? 'bg-white/20 text-white' : 'bg-[#FEE2E2] text-[#B91C1C]'
                          }`}
                        >
                          <Megaphone className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{t.title}</p>
                          <p
                            className={`text-[11px] truncate ${
                              active ? 'text-red-100' : 'text-slate-500'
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
                            ? 'bg-[#2563EB] text-white'
                            : 'hover:bg-[#FAF7F0] text-slate-900'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center font-extrabold text-xs shrink-0 ${
                            active ? 'bg-white/20 text-white' : 'bg-[#EEF4FF] text-[#2563EB]'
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
                            ? 'bg-[#2563EB] text-white'
                            : 'hover:bg-[#FAF7F0] text-slate-900'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                            active ? 'bg-white/20 text-white' : 'bg-[#FEF3C7] text-[#B45309]'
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
        <section className="lg:col-span-8 bg-[#FFFDF9] border border-[#E5DFD3] rounded-2xl flex flex-col min-h-[460px] max-h-[600px]">
          {selectedThread ? (
            <>
              <div className="px-5 py-4 border-b border-[#E5DFD3] flex items-center justify-between">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">{selectedThread.title}</h2>
                  <p className="text-xs text-slate-500">{selectedThread.subtitle}</p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#FAF7F0]">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-12">
                    {selectedThread.channelType === 'site'
                      ? 'No site-wide announcements posted yet.'
                      : 'No messages yet. Say hello to start the conversation!'}
                  </p>
                ) : (
                  messages.map((m) => {
                    const isMe = m.senderId === authUser.id;
                    const isBroadcastMsg = Boolean(m.isBroadcast || m.channelType === 'site');
                    const bColor = isBroadcastMsg ? normalizeHexColor(m.broadcastColor) : '';
                    const bLight = bColor ? isLightHexColor(bColor) : false;
                    const bFontClass = isBroadcastMsg
                      ? getBroadcastFontClass(m.broadcastFontSize, 'card')
                      : 'text-sm';
                    const bRemaining = isBroadcastMsg
                      ? formatBroadcastRemaining(m.expiresAt, m.broadcastDurationSec)
                      : '';
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-1 px-1">
                          <span className="font-bold text-slate-700">{isMe ? 'You' : m.senderName}</span>
                          <span className="capitalize">({m.senderRole})</span>
                          {isBroadcastMsg && (
                            <span
                              style={{
                                backgroundColor: bColor,
                                color: bLight ? '#0F172A' : '#FFFFFF',
                              }}
                              className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-full border border-black/10"
                            >
                              BROADCAST{bRemaining && bRemaining !== 'Always active' ? ` · ${bRemaining}` : ''}
                            </span>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMessage(m.id)}
                              title="Delete message"
                              className="p-0.5 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div
                          style={
                            isBroadcastMsg
                              ? {
                                  backgroundColor: bColor,
                                  color: bLight ? '#0F172A' : '#FFFFFF',
                                  borderColor: bLight ? 'rgba(15, 23, 42, 0.15)' : 'rgba(0, 0, 0, 0.2)',
                                }
                              : undefined
                          }
                          className={`max-w-[80%] px-4 py-2.5 rounded-2xl leading-relaxed whitespace-pre-wrap ${bFontClass} ${
                            isBroadcastMsg
                              ? 'border-2 shadow-2xs'
                              : isMe
                                ? 'bg-[#2563EB] text-white rounded-br-sm'
                                : 'bg-[#FFFDF9] border border-[#E5DFD3] text-slate-900 rounded-bl-sm'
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

              {canCompose ? (
                <form onSubmit={handleSend} className="p-4 border-t border-[#E5DFD3] space-y-2.5 bg-[#FFFDF9]">
                  {isAdmin && selectedThread.channelType === 'class' && (
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-[#B91C1C] cursor-pointer px-1">
                      <input
                        type="checkbox"
                        checked={sendAsBroadcast}
                        onChange={(e) => setSendAsBroadcast(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>Send as Class Broadcast (Highlighted Admin Announcement)</span>
                    </label>
                  )}
                  {isAdmin && (selectedThread.channelType === 'site' || sendAsBroadcast) && (
                    <BroadcastStyleControls
                      color={broadcastColor}
                      onColorChange={setBroadcastColor}
                      fontSize={broadcastFontSize}
                      onFontSizeChange={setBroadcastFontSize}
                      durationSec={broadcastDurationSec}
                      onDurationSecChange={setBroadcastDurationSec}
                      compact
                    />
                  )}
                  <div className="flex items-end gap-2.5">
                    <textarea
                      rows={2}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          if (!sending && draft.trim()) {
                            handleSend(e as unknown as FormEvent);
                          }
                        }
                      }}
                      placeholder={
                        selectedThread.channelType === 'site'
                          ? 'Broadcast any message to the whole site… (Shift+Enter for new line)'
                          : `Message ${selectedThread.title}… (Shift+Enter for new line)`
                      }
                      maxLength={isAdmin ? undefined : 2000}
                      className="flex-1 px-4 py-2.5 text-sm bg-[#FAF7F0] border border-[#E5DFD3] rounded-2xl focus:outline-none focus:border-[#2563EB] focus:bg-[#FFFDF9] resize-y min-h-[44px] max-h-40"
                    />
                    <button
                      type="submit"
                      disabled={sending || !draft.trim()}
                      className={`inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold text-white rounded-full disabled:opacity-50 shrink-0 ${
                        selectedThread.channelType === 'site' || (isAdmin && sendAsBroadcast)
                          ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
                          : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                      }`}
                    >
                      {selectedThread.channelType === 'site' || (isAdmin && sendAsBroadcast) ? (
                        <Megaphone className="w-3.5 h-3.5" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {selectedThread.channelType === 'site'
                          ? 'Broadcast'
                          : isAdmin && sendAsBroadcast
                            ? 'Broadcast'
                            : 'Send'}
                      </span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="px-4 py-3 border-t border-[#E5DFD3] text-xs text-slate-500 text-center">
                  Only site admins can post site-wide broadcasts.
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
              Select a channel or contact on the left to start messaging.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
