import {
  BookOpen,
  ClipboardList,
  Compass,
  GraduationCap,
  Grid3X3,
  Home,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import type { NavTab } from '../types';

interface SideRailProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenJoinRoom: () => void;
}

const RAIL_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: 'overview', label: 'Home', icon: Home },
  { id: 'contexto', label: 'Contexto', icon: Compass },
  { id: 'scrabble', label: 'Scrabble', icon: Grid3X3 },
  { id: 'quizzes', label: 'Quizzes', icon: BookOpen },
  { id: 'classes', label: 'Teachers & Classes', icon: GraduationCap },
  { id: 'assignments', label: 'Assignments', icon: ClipboardList },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'teacher', label: 'Teacher & Admin Studio', icon: ShieldCheck },
];

export function SideRail({ activeTab, onSelectTab, onOpenJoinRoom }: SideRailProps) {
  return (
    <aside
      className="hidden lg:flex flex-col items-center justify-between w-16 bg-white border-r border-slate-200/90 py-5 shrink-0"
      aria-label="Workspace quick navigation"
    >
      <div className="flex flex-col items-center gap-2.5">
        {RAIL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              title={item.label}
              aria-label={item.label}
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                active
                  ? 'bg-[#FEF3C7] text-[#D97706]'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-5 h-5" />
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onOpenJoinRoom}
        title="Join Room by Code"
        aria-label="Join Room by Code"
        className="w-10 h-10 rounded-xl bg-[#EEF4FF] text-[#3B6FF5] hover:bg-[#DCE7FE] flex items-center justify-center font-mono-num text-xs font-bold transition-colors"
      >
        #
      </button>
    </aside>
  );
}
