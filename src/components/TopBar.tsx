import type { AuthUser, ClassRecord, NavTab } from '../types';

interface TopBarProps {
  activeTab: NavTab;
  authUser: AuthUser | null;
  myClasses: ClassRecord[];
  activeClassId: string | null;
  onSelectTab: (tab: NavTab) => void;
  onSelectClass: (cls: ClassRecord) => void;
  onOpenAccountModal: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'overview', label: 'Home' },
  { id: 'contexto', label: 'Contexto' },
  { id: 'scrabble', label: 'Scrabble' },
  { id: 'quizzes', label: 'Quizzes' },
  { id: 'classes', label: 'Teachers & Classes' },
  { id: 'assignments', label: 'Assignments' },
  { id: 'messages', label: 'Messages' },
];

export function TopBar({
  activeTab,
  authUser,
  myClasses,
  activeClassId,
  onSelectTab,
  onSelectClass,
  onOpenAccountModal,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200/90">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          className="text-xl font-extrabold tracking-tight text-[#3B6FF5] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3B6FF5] rounded"
        >
          Word Wizz
        </button>

        <nav
          className="hidden md:flex items-center gap-4 overflow-x-auto no-scrollbar"
          aria-label="Primary navigation"
        >
          {NAV_ITEMS.map((item) => {
            const active =
              activeTab === item.id && !(item.id === 'classes' && activeClassId);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-1.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors border-b-2 focus-visible:outline-2 focus-visible:outline-[#3B6FF5] ${
                  active
                    ? 'text-slate-900 border-[#FACC15]'
                    : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}

          {myClasses.map((cls) => {
            const active = activeTab === 'classes' && activeClassId === cls.id;
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => onSelectClass(cls)}
                title={cls.name}
                className={`py-1.5 px-2.5 text-sm font-bold whitespace-nowrap shrink-0 rounded-full transition-colors border ${
                  active
                    ? 'bg-[#EEF4FF] text-[#3B6FF5] border-[#3B6FF5]'
                    : 'bg-[#FEFCE8] text-slate-900 border-[#FCD34D] hover:bg-[#FEF3C7]'
                } max-w-[160px] truncate`}
              >
                {cls.name}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenAccountModal}
            className="px-4 py-2 text-sm font-bold text-slate-900 bg-[#FDE047] hover:bg-[#FACC15] rounded-full transition-colors whitespace-nowrap shrink-0 shadow-2xs"
          >
            {authUser ? `${authUser.name}` : 'Make Account'}
          </button>
        </div>
      </div>

      <nav
        className="md:hidden flex items-center gap-4 px-4 pb-2.5 overflow-x-auto border-t border-slate-100"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const active =
            activeTab === item.id && !(item.id === 'classes' && activeClassId);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 border-b-2 ${
                active ? 'text-slate-900 border-[#FACC15]' : 'text-slate-600 border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}

        {myClasses.map((cls) => {
          const active = activeTab === 'classes' && activeClassId === cls.id;
          return (
            <button
              key={cls.id}
              type="button"
              onClick={() => onSelectClass(cls)}
              className={`py-1 px-2.5 text-xs font-bold whitespace-nowrap shrink-0 rounded-full border ${
                active
                  ? 'bg-[#EEF4FF] text-[#3B6FF5] border-[#3B6FF5]'
                  : 'bg-[#FEFCE8] text-slate-900 border-[#FCD34D]'
              }`}
            >
              {cls.name}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
