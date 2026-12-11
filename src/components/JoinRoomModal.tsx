import { useState, type FormEvent } from 'react';
import { X, ArrowRight } from 'lucide-react';
import type { ActiveRoomSession, RoomSnapshot } from '../types';

interface JoinRoomModalProps {
  open: boolean;
  initialCode?: string;
  onClose: () => void;
  onJoined: (session: ActiveRoomSession) => void;
}

export function JoinRoomModal({ open, initialCode = '', onClose, onJoined }: JoinRoomModalProps) {
  const [code, setCode] = useState(initialCode);
  const [playerName, setPlayerName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanCode = code.trim().toUpperCase();
    const cleanName = playerName.trim();
    if (cleanCode.length < 4) {
      setError('Enter the 6-character room code provided by your host.');
      return;
    }
    if (!cleanName) {
      setError('Please enter your nickname before joining.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanCode, playerName: cleanName }),
      });
      const data = (await res.json()) as {
        error?: string;
        code: string;
        playerId: string;
        playerToken: string;
        state: RoomSnapshot;
      };
      if (!res.ok) {
        setError(data.error || 'Could not join room.');
        return;
      }
      onJoined({
        code: data.code,
        playerId: data.playerId,
        playerToken: data.playerToken,
        initialState: data.state,
      });
      onClose();
    } catch {
      setError('Network error while connecting to the room.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-room-title"
    >
      <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-lg p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 id="join-room-title" className="font-display text-2xl font-bold text-slate-900">
              Join a Live Room
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              No account needed. Enter a room code for Contexto, Scrabble, Wordshake, or a live quiz.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close join room dialog"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="modal-room-code" className="block text-sm font-medium text-slate-800 mb-1.5">
              Room Code
            </label>
            <input
              id="modal-room-code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. LEX482"
              maxLength={8}
              required
              className="w-full px-3.5 py-2.5 text-base font-mono-num tracking-widest uppercase bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
              autoFocus
            />
          </div>

          <div>
            <label htmlFor="modal-player-name" className="block text-sm font-medium text-slate-800 mb-1.5">
              Nickname <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              id="modal-player-name"
              type="text"
              value={playerName}
              onChange={(e) => {
                setPlayerName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Your nickname (required)"
              maxLength={28}
              required
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              <span>{loading ? 'Joining…' : 'Enter Room'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
