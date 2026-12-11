import {
  BookOpen,
  ClipboardList,
  Compass,
  GraduationCap,
  Grid3X3,
  Home,
  MessageSquare,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { NavTab } from '../types';
import { HollySprig } from './FestiveDecor';

interface SideRailProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenJoinRoom: () => void;
}

const RAIL_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: 'overview', label: 'Home', icon: Home },
  { id: 'contexto', label: 'Contexto', icon: Compass },
  { id: 'scrabble', label: 'Scrabble', icon: Grid3X3 },
  { id: 'wordshake', label: 'Wordshake', icon: Sparkles },
  { id: 'quizzes', label: 'Quizzes', icon: BookOpen },
  { id: 'classes', label: 'Teachers & Classes', icon: GraduationCap },
  { id: 'assignments', label: 'Assignments', icon: ClipboardList },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'teacher', label: 'Teacher & Admin Studio', icon: ShieldCheck },
];

export function SideRail({ activeTab, onSelectTab, onOpenJoinRoom }: SideRailProps) {
  return (
    <aside
      className="hidden lg:flex flex-col items-center justify-between w-16 bg-[#FFFDF9]/95 border-r border-[#E5DFD3] py-5 shrink-0"
      aria-label="Workspace quick navigation"
    >
      <div className="flex flex-col items-center gap-3">
        {RAIL_ITEMS.map((item, idx) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const showSprig = active || idx === 2 || idx === 4 || idx === 6;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              title={item.label}
              aria-label={item.label}
              className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                active
                  ? 'bg-[#FFF3CC] text-[#D97706] ring-1 ring-[#E2A83B] shadow-2xs'
                  : 'text-[#2E6F40] hover:bg-[#FAF7F0] hover:text-[#B91C1C]'
              }`}
            >
              {showSprig && (
                <HollySprig className="w-4 h-4 absolute -top-1.5 -right-1.5" />
              )}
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
        className="w-10 h-10 rounded-xl bg-[#EAF2FB] text-[#2563EB] hover:bg-[#D6E6F9] border border-[#C6DCF5] flex items-center justify-center font-mono-num text-xs font-bold transition-colors"
      >
        #
      </button>
    </aside>
  );
}
