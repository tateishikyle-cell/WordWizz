import type { ReactNode } from 'react';

export function HollySprig({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      className={`pointer-events-none select-none shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path
        d="M5 19 C8 10, 15 8, 19 14 C14 17, 10 21, 5 19 Z"
        fill="#2E6F40"
        stroke="#1E4D2B"
        strokeWidth="0.7"
      />
      <path
        d="M17 5 C24 9, 26 16, 19 19 C17 14, 15 10, 17 5 Z"
        fill="#3F8453"
        stroke="#1E4D2B"
        strokeWidth="0.7"
      />
      <path
        d="M20 20 C26 18, 31 22, 29 27 C24 26, 21 24, 20 20 Z"
        fill="#2E6F40"
        stroke="#1E4D2B"
        strokeWidth="0.7"
      />
      <circle cx="17.5" cy="17.5" r="3.4" fill="#B91C1C" />
      <circle cx="13" cy="19.5" r="2.7" fill="#DC2626" />
      <circle cx="19.5" cy="13.5" r="2.5" fill="#991B1B" />
      <circle cx="16.5" cy="16.4" r="0.9" fill="#FCA5A5" opacity="0.8" />
    </svg>
  );
}

export function SantaHatAccent({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 44 40"
      className={`pointer-events-none select-none shrink-0 ${className}`}
      aria-hidden="true"
    >
      {/* Hat red crown */}
      <path
        d="M6 26 C8 11, 22 4, 34 14 C37 16.5, 38 20, 36 23 C33 21, 29 20, 26 23 L7 28 Z"
        fill="#C82323"
        stroke="#8E1B1B"
        strokeWidth="1"
      />
      {/* Highlight */}
      <path
        d="M12 20 C14 13, 21 9, 28 12"
        stroke="#EF6464"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
        opacity="0.65"
      />
      {/* Pom-pom */}
      <circle cx="36.5" cy="21.5" r="4.8" fill="#FFFDF9" stroke="#CBD5E1" strokeWidth="1" />
      {/* Fluffy trim */}
      <path
        d="M4 26 C4 23.5, 9 22, 13 23 C17 21.5, 22 21.5, 26 23 C28.5 23, 30 25, 29 27.5 C27 30, 22 30.5, 17 29.5 C12 31, 5 30, 4 26 Z"
        fill="#FFFDF9"
        stroke="#CBD5E1"
        strokeWidth="1"
      />
    </svg>
  );
}

export function FairyLightsGarland({
  side = 'left',
  className = '',
}: {
  side?: 'left' | 'right';
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 220 34"
      className={`pointer-events-none select-none ${side === 'right' ? 'scale-x-[-1]' : ''} ${className}`}
      aria-hidden="true"
    >
      {/* Evergreen swag & wire */}
      <path
        d="M0 4 Q55 24, 110 8 Q165 22, 220 4"
        fill="none"
        stroke="#2E6F40"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M12 10 L18 3 M26 14 L30 7 M46 18 L52 11 M74 16 L77 9 M102 10 L107 4 M136 14 L141 7 M168 15 L173 8 M196 10 L201 3"
        stroke="#3F8453"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Bulbs with soft glow */}
      {[
        { cx: 22, cy: 17, fill: '#E11D48', glow: 'rgba(225,29,72,0.35)' },
        { cx: 52, cy: 22, fill: '#F59E0B', glow: 'rgba(245,158,11,0.4)' },
        { cx: 84, cy: 18, fill: '#3B82F6', glow: 'rgba(59,130,246,0.35)' },
        { cx: 118, cy: 14, fill: '#10B981', glow: 'rgba(16,185,129,0.35)' },
        { cx: 152, cy: 21, fill: '#F59E0B', glow: 'rgba(245,158,11,0.4)' },
        { cx: 184, cy: 17, fill: '#E11D48', glow: 'rgba(225,29,72,0.35)' },
        { cx: 208, cy: 11, fill: '#3B82F6', glow: 'rgba(59,130,246,0.35)' },
      ].map((b, i) => (
        <g key={i}>
          <circle cx={b.cx} cy={b.cy} r="7.5" fill={b.glow} />
          <rect x={b.cx - 1.5} y={b.cy - 6} width="3" height="2.6" rx="0.6" fill="#475569" />
          <ellipse cx={b.cx} cy={b.cy} rx="3.4" ry="4.4" fill={b.fill} />
          <circle cx={b.cx - 1} cy={b.cy - 1.3} r="1" fill="#FFFFFF" opacity="0.8" />
        </g>
      ))}
    </svg>
  );
}

export function SnowCapOverlay({ variant = 'standard' }: { variant?: 'standard' | 'compact' }) {
  if (variant === 'compact') {
    return (
      <svg
        viewBox="0 0 320 22"
        preserveAspectRatio="none"
        className="w-full h-4 pointer-events-none select-none absolute -top-[4px] left-0 right-0 z-10"
        aria-hidden="true"
      >
        <path
          d="M0 8 C18 0, 44 1, 64 7 C80 12, 92 4, 114 4 C134 4, 146 11, 165 6 C188 1, 214 9, 238 5 C262 1, 294 0, 320 8 L320 0 L0 0 Z"
          fill="#FFFFFF"
          stroke="#DCE7F5"
          strokeWidth="1.2"
        />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 360 28"
      preserveAspectRatio="none"
      className="w-full h-6 pointer-events-none select-none absolute -top-[6px] left-0 right-0 z-10"
      aria-hidden="true"
    >
      <path
        d="M0 14 C18 2, 46 2, 68 10 C82 15, 96 7, 116 6 C140 5, 152 14, 174 8 C196 3, 218 11, 244 7 C270 3, 294 2, 322 10 C338 14, 350 9, 360 12 L360 0 L0 0 Z"
        fill="#FFFFFF"
        stroke="#D4E2F2"
        strokeWidth="1.4"
      />
      <path
        d="M8 7 C26 3, 46 3, 66 8 M250 6 C280 3, 304 3, 336 9"
        stroke="#EFF6FF"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function CandyCaneAccent({ className = 'w-8 h-10' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 46"
      className={`pointer-events-none select-none shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path
        d="M12 40 L12 16 C12 8, 24 8, 24 16 C24 19, 22 21, 20 21"
        fill="none"
        stroke="#FFFDF9"
        strokeWidth="7.5"
        strokeLinecap="round"
      />
      <path
        d="M12 40 L12 16 C12 8, 24 8, 24 16 C24 19, 22 21, 20 21"
        fill="none"
        stroke="#C82323"
        strokeWidth="7.5"
        strokeDasharray="5 6"
        strokeLinecap="butt"
      />
      <path
        d="M12 40 L12 16 C12 8, 24 8, 24 16 C24 19, 22 21, 20 21"
        fill="none"
        stroke="#991B1B"
        strokeWidth="0.9"
        strokeLinecap="round"
        opacity="0.35"
      />
    </svg>
  );
}

export function GiftBoxAccent({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={`pointer-events-none select-none shrink-0 ${className}`}
      aria-hidden="true"
    >
      {/* Box body */}
      <rect x="8" y="18" width="32" height="24" rx="3" fill="#C82323" stroke="#8E1B1B" strokeWidth="1.2" />
      {/* Box lid */}
      <rect x="6" y="13" width="36" height="7" rx="2" fill="#DC2626" stroke="#8E1B1B" strokeWidth="1.2" />
      {/* Gold vertical & horizontal ribbon */}
      <rect x="21" y="13" width="6" height="29" fill="#F4B942" />
      <rect x="8" y="27" width="32" height="5" fill="#F4B942" />
      {/* Bow */}
      <path
        d="M24 13 C18 6, 12 10, 17 13 Z M24 13 C30 6, 36 10, 31 13 Z"
        fill="#F6C453"
        stroke="#B45309"
        strokeWidth="1"
      />
      <circle cx="24" cy="13" r="2.6" fill="#F4B942" stroke="#B45309" strokeWidth="0.8" />
    </svg>
  );
}

export function CardHeaderSnowOverlay() {
  return (
    <svg
      viewBox="0 0 300 72"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none select-none opacity-40"
      aria-hidden="true"
    >
      <circle cx="28" cy="18" r="2" fill="#FFFFFF" />
      <circle cx="88" cy="52" r="1.5" fill="#FFFFFF" />
      <circle cx="152" cy="14" r="2.2" fill="#FFFFFF" />
      <circle cx="215" cy="48" r="1.8" fill="#FFFFFF" />
      <circle cx="268" cy="20" r="2.5" fill="#FFFFFF" />
      <g stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity="0.8">
        <path d="M240 16 L240 28 M234 22 L246 22 M236 18 L244 26 M244 18 L236 26" />
        <path d="M188 38 L188 46 M184 42 L192 42" />
      </g>
    </svg>
  );
}

export function WinterPlayButton({
  children,
  onClick,
  disabled = false,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`relative overflow-hidden w-full py-2.5 px-4 text-sm font-bold text-white rounded-full bg-gradient-to-b from-[#558EF7] via-[#3B77EE] to-[#2159D4] hover:from-[#659AF9] hover:to-[#2963E0] border border-[#1E4FBC] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_6px_rgba(37,99,235,0.28)] transition-all disabled:opacity-60 ${className}`}
    >
      <span
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 opacity-35"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-full h-full stroke-white" fill="none" strokeWidth="1.4">
          <path d="M12 2v20M2 12h20M5 5l14 14M19 5L5 19" strokeLinecap="round" />
        </svg>
      </span>
      <span
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 opacity-30"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-full h-full stroke-white" fill="none" strokeWidth="1.5">
          <path d="M12 3v18M3 12h18M6 6l12 12M18 6L6 18" strokeLinecap="round" />
        </svg>
      </span>
      <span className="relative z-10">{children}</span>
    </button>
  );
}

export function WinterBackdropLayer() {
  const flakes = [
    { x: '4%', y: '14%', size: 32, opacity: 0.55 },
    { x: '93%', y: '18%', size: 36, opacity: 0.5 },
    { x: '7%', y: '44%', size: 22, opacity: 0.45 },
    { x: '96%', y: '52%', size: 28, opacity: 0.48 },
    { x: '3%', y: '78%', size: 38, opacity: 0.55 },
    { x: '91%', y: '84%', size: 34, opacity: 0.52 },
    { x: '16%', y: '92%', size: 20, opacity: 0.4 },
    { x: '82%', y: '91%', size: 22, opacity: 0.42 },
  ];

  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden z-0"
      aria-hidden="true"
    >
      {flakes.map((flake, idx) => (
        <svg
          key={idx}
          viewBox="0 0 32 32"
          style={{
            left: flake.x,
            top: flake.y,
            width: flake.size,
            height: flake.size,
            opacity: flake.opacity,
          }}
          className="absolute text-white drop-shadow-[0_1px_1px_rgba(148,163,184,0.2)]"
        >
          <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none">
            <path d="M16 3v26M3 16h26M6.8 6.8l18.4 18.4M25.2 6.8L6.8 25.2" />
            <path d="M13 6l3 3 3-3M13 26l3-3 3 3M6 13l3 3-3 3M26 13l-3 3 3 3" />
          </g>
        </svg>
      ))}
    </div>
  );
}
