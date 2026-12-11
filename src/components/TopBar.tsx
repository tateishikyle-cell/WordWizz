import type { AuthUser, ClassRecord, NavTab } from '../types';
import wordWizzLogo from '../assets/images/word_wizz_logo_1796651119106.jpg';
import { FairyLightsGarland, HollySprig, SantaHatAccent } from './FestiveDecor';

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
  { id: 'wordshake', label: 'Wordshake' },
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
    <header className="sticky top-0 z-30 bg-[#FFFDF9] border-t-[3px] border-t-[#B91C1C] border-b border-[#E5DFD3] shadow-2xs overflow-visible">
      {/* Left & Right Fairy-Light Garlands matching reference header */}
      <FairyLightsGarland
        side="left"
        className="hidden sm:block absolute left-0 top-0 w-44 md:w-52 h-8 opacity-95 z-0"
      />
      <FairyLightsGarland
        side="right"
        className="hidden sm:block absolute right-0 top-0 w-44 md:w-52 h-8 opacity-95 z-0"
      />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-[#B91C1C] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#B91C1C] rounded"
        >
          <img
            src={wordWizzLogo}
            alt="Word Wizz logo"
            referrerPolicy="no-referrer"
            className="h-9 w-9 object-contain shrink-0 rounded-lg border border-[#E5DFD3] bg-white shadow-2xs"
          />
          <span className="relative flex items-center pr-2">
            <span>Word Wizz</span>
            <SantaHatAccent className="w-6 h-6 -mt-3 -ml-1.5 rotate-12" />
          </span>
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
                className={`py-1.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors border-b-2 focus-visible:outline-2 focus-visible:outline-[#B91C1C] ${
                  active
                    ? 'text-[#1F2937] border-[#D97706]'
                    : 'text-slate-600 border-transparent hover:text-[#1F2937] hover:border-[#D9CFC0]'
                }`}
              >
                {item.label}
              </button>
            );
          })}

          {authUser?.role === 'student' && myClasses.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectTab('my-classes')}
              className={`py-1.5 px-3 text-sm font-bold whitespace-nowrap shrink-0 rounded-full transition-colors border ${
                activeTab === 'my-classes'
                  ? 'bg-[#FFF5F5] text-[#B91C1C] border-[#B91C1C]'
                  : 'bg-[#FFFBEB] text-slate-900 border-[#E2A83B] hover:bg-[#FEF3C7]'
              }`}
            >
              My Classes
            </button>
          )}

          {(authUser?.role === 'teacher' || authUser?.role === 'admin') &&
            myClasses.map((cls) => {
              const active = activeTab === 'classes' && activeClassId === cls.id;
              return (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => onSelectClass(cls)}
                  title={cls.name}
                  className={`py-1.5 px-2.5 text-sm font-bold whitespace-nowrap shrink-0 rounded-full transition-colors border ${
                    active
                      ? 'bg-[#FFF5F5] text-[#B91C1C] border-[#B91C1C]'
                      : 'bg-[#FFFBEB] text-slate-900 border-[#E2A83B] hover:bg-[#FEF3C7]'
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
            className="relative px-4 py-2 text-sm font-bold text-white bg-gradient-to-b from-[#DC2626] via-[#B91C1C] to-[#991B1B] hover:from-[#EF4444] hover:to-[#B91C1C] ring-2 ring-[#E2A83B]/85 rounded-full transition-colors whitespace-nowrap shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_4px_rgba(153,27,27,0.22)]"
          >
            <span
              className="pointer-events-none absolute -top-1 left-2 right-6 h-2 rounded-full bg-white/85 blur-[0.3px]"
              aria-hidden="true"
            />
            <HollySprig className="w-5 h-5 absolute -top-2 -right-2" />
            <span className="relative z-10">{authUser ? `${authUser.name}` : 'Make Account'}</span>
          </button>
        </div>
      </div>

      <nav
        className="md:hidden flex items-center gap-4 px-4 pb-2.5 overflow-x-auto border-t border-[#EFE8DC]"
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
                active ? 'text-[#1F2937] border-[#D97706]' : 'text-slate-600 border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}

        {authUser?.role === 'student' && myClasses.length > 0 && (
          <button
            type="button"
            onClick={() => onSelectTab('my-classes')}
            className={`py-1 px-2.5 text-xs font-bold whitespace-nowrap shrink-0 rounded-full border ${
              activeTab === 'my-classes'
                ? 'bg-[#FFF5F5] text-[#B91C1C] border-[#B91C1C]'
                : 'bg-[#FFFBEB] text-slate-900 border-[#E2A83B]'
            }`}
          >
            My Classes
          </button>
        )}

        {(authUser?.role === 'teacher' || authUser?.role === 'admin') &&
          myClasses.map((cls) => {
            const active = activeTab === 'classes' && activeClassId === cls.id;
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => onSelectClass(cls)}
                className={`py-1 px-2.5 text-xs font-bold whitespace-nowrap shrink-0 rounded-full border ${
                  active
                    ? 'bg-[#FFF5F5] text-[#B91C1C] border-[#B91C1C]'
                    : 'bg-[#FFFBEB] text-slate-900 border-[#E2A83B]'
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
