import { useState, type FormEvent } from 'react';
import { LogOut, ShieldCheck, X } from 'lucide-react';
import type { AuthUser, NavTab } from '../types';

interface AccountModalProps {
  open: boolean;
  authUser: AuthUser | null;
  onClose: () => void;
  onAuthenticated: (user: AuthUser, token: string) => void;
  onLogout: () => void;
  onNavigate: (tab: NavTab) => void;
}

type AccountTab = 'student-signup' | 'student-login' | 'teacher' | 'admin';

export function AccountModal({
  open,
  authUser,
  onClose,
  onAuthenticated,
  onLogout,
  onNavigate,
}: AccountModalProps) {
  const [tab, setTab] = useState<AccountTab>('student-signup');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      let endpoint = '/api/auth/student-register';
      let body: Record<string, string> = { name, password };

      if (tab === 'student-login') {
        endpoint = '/api/auth/student-login';
        body = { name, password };
      } else if (tab === 'teacher') {
        endpoint = '/api/auth/teacher-code';
        body = { name, code: password };
      } else if (tab === 'admin') {
        endpoint = '/api/auth/admin-login';
        body = { name, code: password };
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { error?: string; user?: AuthUser; token?: string };
      if (!res.ok || !data.user || !data.token) {
        setError(data.error || 'Could not sign in.');
        return;
      }
      setPassword('');
      onAuthenticated(data.user, data.token);
      if (data.user.role === 'teacher' || data.user.role === 'admin') {
        onNavigate('teacher');
      }
      onClose();
    } catch {
      setError('Network error while connecting.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border-2 border-blue-100 shadow-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="account-modal-title" className="text-2xl font-extrabold text-slate-900">
              {authUser ? 'Your Account' : 'Make an Account'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {authUser
                ? `Signed in as ${authUser.name} (${authUser.role}).`
                : 'Students use their name and create a password. Teachers & admins sign in with their access password.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {authUser ? (
          <div className="space-y-3">
            <div className="bg-[#F4F7FC] border border-slate-200 rounded-xl p-4 text-sm space-y-1">
              <p className="font-bold text-slate-900">{authUser.name}</p>
              <p className="text-xs font-bold text-[#3B6FF5] capitalize">{authUser.role} account</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onNavigate(authUser.role === 'student' ? 'classes' : 'teacher');
                  onClose();
                }}
                className="py-2.5 px-4 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full"
              >
                {authUser.role === 'student'
                  ? 'My Classes'
                  : authUser.role === 'admin'
                    ? 'Admin Panel'
                    : 'Teacher Studio'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-full"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { id: 'student-signup', label: 'Student' },
                  { id: 'student-login', label: 'Login' },
                  { id: 'teacher', label: 'Teacher' },
                  { id: 'admin', label: 'Admin' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setError(null);
                    setPassword('');
                  }}
                  className={`py-1.5 text-xs font-bold rounded-lg transition-colors ${
                    tab === item.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {tab === 'admin' && (
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 bg-[#FEF3C7] border border-[#FCD34D] rounded-xl px-3 py-2">
                  <ShieldCheck className="w-4 h-4 text-[#D97706] shrink-0" />
                  <span>Enter your name and the admin access password to create an admin account.</span>
                </div>
              )}

              <div>
                <label htmlFor="acc-name" className="block text-xs font-bold text-slate-700 mb-1">
                  Your Name
                </label>
                <input
                  id="acc-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    tab === 'teacher'
                      ? 'Your teacher name'
                      : tab === 'admin'
                        ? 'Your admin name'
                        : 'Your student name'
                  }
                  required
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F4F7FC] border border-slate-300 rounded-xl focus:outline-none focus:border-[#3B6FF5] focus:bg-white"
                />
              </div>

              <div>
                <label htmlFor="acc-pass" className="block text-xs font-bold text-slate-700 mb-1">
                  {tab === 'student-signup'
                    ? 'Create Your Password'
                    : tab === 'student-login'
                      ? 'Your Password'
                      : tab === 'teacher'
                        ? 'Teacher Password'
                        : 'Admin Password'}
                </label>
                <input
                  id="acc-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    tab === 'student-signup'
                      ? 'Create a password (min 4 chars)'
                      : tab === 'student-login'
                        ? 'Enter your password'
                        : tab === 'teacher'
                          ? 'Enter teacher password'
                          : 'Enter admin password'
                  }
                  required
                  minLength={4}
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-[#F4F7FC] border border-slate-300 rounded-xl focus:outline-none focus:border-[#3B6FF5] focus:bg-white"
                />
              </div>

              {error && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-bold text-white bg-[#3B6FF5] hover:bg-[#2E5CE0] rounded-full disabled:opacity-60 transition-colors"
              >
                {loading
                  ? 'Please wait…'
                  : tab === 'student-signup'
                    ? 'Make Student Account'
                    : tab === 'student-login'
                      ? 'Student Sign In'
                      : tab === 'teacher'
                        ? 'Create / Sign In as Teacher'
                        : 'Create / Open Admin Account'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
