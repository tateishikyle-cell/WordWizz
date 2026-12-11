import { useState } from 'react';
import { Check, Clock, Megaphone, Palette, Type } from 'lucide-react';
import {
  BROADCAST_COLOR_PRESETS,
  BROADCAST_DURATION_OPTIONS,
  BROADCAST_FONT_SIZE_OPTIONS,
  getBroadcastFontClass,
  isLightHexColor,
  normalizeHexColor,
  type BroadcastFontSize,
} from '../lib/broadcastStyles';

interface BroadcastStyleControlsProps {
  color: string;
  onColorChange: (hex: string) => void;
  fontSize: BroadcastFontSize;
  onFontSizeChange: (size: BroadcastFontSize) => void;
  durationSec: number;
  onDurationSecChange: (sec: number) => void;
  previewText?: string;
  senderName?: string;
  compact?: boolean;
}

function formatDurationLabel(sec: number): string {
  if (!sec || sec <= 0) return 'Always active';
  const preset = BROADCAST_DURATION_OPTIONS.find((o) => o.value === sec);
  if (preset) return preset.label;
  if (sec < 60) return `${sec}s`;
  if (sec % 3600 === 0) return `${sec / 3600}h`;
  if (sec % 60 === 0) return `${sec / 60}m`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}m ${rem}s`;
}

export function BroadcastStyleControls({
  color,
  onColorChange,
  fontSize,
  onFontSizeChange,
  durationSec,
  onDurationSecChange,
  previewText,
  senderName = 'Admin',
  compact = false,
}: BroadcastStyleControlsProps) {
  const isPresetDuration = BROADCAST_DURATION_OPTIONS.some((o) => o.value === durationSec);
  const [customMode, setCustomMode] = useState(!isPresetDuration);
  const [customAmount, setCustomAmount] = useState(() =>
    durationSec > 0 && durationSec % 60 === 0 ? String(durationSec / 60) : String(Math.max(10, durationSec || 45))
  );
  const [customUnit, setCustomUnit] = useState<'sec' | 'min'>(() =>
    durationSec > 0 && durationSec % 60 === 0 ? 'min' : 'sec'
  );

  const resolvedColor = normalizeHexColor(color);
  const lightBg = isLightHexColor(resolvedColor);
  const textColor = lightBg ? '#0F172A' : '#FFFFFF';

  const applyCustomDuration = (rawVal: string, unit: 'sec' | 'min') => {
    setCustomAmount(rawVal);
    setCustomUnit(unit);
    const num = Math.max(1, Math.round(Number(rawVal) || 0));
    const totalSec = unit === 'min' ? num * 60 : num;
    onDurationSecChange(Math.min(604800, totalSec));
  };

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white ${
        compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3.5'
      }`}
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Background Color */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700 uppercase tracking-wide">
            <Palette className="w-3.5 h-3.5 text-[#B91C1C]" />
            <span>Banner Color</span>
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {BROADCAST_COLOR_PRESETS.map((preset) => {
              const active = resolvedColor.toUpperCase() === preset.hex.toUpperCase();
              return (
                <button
                  key={preset.hex}
                  type="button"
                  title={preset.label}
                  aria-label={`Broadcast color ${preset.label}`}
                  onClick={() => onColorChange(preset.hex)}
                  style={{ backgroundColor: preset.hex }}
                  className={`w-7 h-7 rounded-lg flex items-center justify-center border transition-transform ${
                    active
                      ? 'ring-2 ring-offset-1 ring-slate-900 scale-105 border-white'
                      : 'border-black/15 hover:scale-105'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5 text-white drop-shadow-2xs" />}
                </button>
              );
            })}

            <label
              title="Pick custom color"
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-300 bg-[#FAF7F0] hover:bg-slate-100 cursor-pointer text-[11px] font-bold text-slate-700"
            >
              <input
                type="color"
                value={resolvedColor}
                onChange={(e) => onColorChange(e.target.value)}
                aria-label="Custom broadcast hex color"
                className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
              />
              <span className="font-mono-num uppercase">{resolvedColor}</span>
            </label>
          </div>
        </div>

        {/* Font Size */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700 uppercase tracking-wide">
            <Type className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Font Size</span>
          </label>
          <div className="grid grid-cols-4 gap-1 bg-[#FAF7F0] p-1 rounded-xl border border-[#E5DFD3]">
            {BROADCAST_FONT_SIZE_OPTIONS.map((opt) => {
              const active = fontSize === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onFontSizeChange(opt.value)}
                  className={`py-1.5 px-1 text-[11px] font-bold rounded-lg transition-colors ${
                    active
                      ? 'bg-[#2563EB] text-white shadow-2xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {opt.value === 'sm'
                    ? 'Small'
                    : opt.value === 'md'
                      ? 'Med'
                      : opt.value === 'lg'
                        ? 'Large'
                        : 'XL'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Duration */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700 uppercase tracking-wide">
            <Clock className="w-3.5 h-3.5 text-[#D97706]" />
            <span>How Long It Lasts</span>
          </label>
          <div className="flex items-center gap-1.5">
            <select
              value={customMode ? 'custom' : String(durationSec)}
              onChange={(e) => {
                if (e.target.value === 'custom') {
                  setCustomMode(true);
                  applyCustomDuration(customAmount, customUnit);
                } else {
                  setCustomMode(false);
                  onDurationSecChange(Number(e.target.value));
                }
              }}
              aria-label="Broadcast duration"
              className="flex-1 px-2.5 py-1.5 text-xs font-semibold bg-[#FAF7F0] border border-[#E5DFD3] rounded-xl text-slate-800"
            >
              {BROADCAST_DURATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={String(opt.value)}>
                  {opt.label}
                </option>
              ))}
              <option value="custom">Custom duration…</option>
            </select>

            {customMode && (
              <div className="flex items-center gap-1 shrink-0">
                <input
                  type="number"
                  min={1}
                  max={10080}
                  value={customAmount}
                  onChange={(e) => applyCustomDuration(e.target.value, customUnit)}
                  className="w-16 px-2 py-1.5 text-xs font-mono-num bg-white border border-slate-300 rounded-lg"
                />
                <select
                  value={customUnit}
                  onChange={(e) => applyCustomDuration(customAmount, e.target.value as 'sec' | 'min')}
                  className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="sec">sec</option>
                  <option value="min">min</option>
                </select>
              </div>
            )}
          </div>
        </div>
      </div>

      {!compact && (
        <div className="space-y-1">
          <p className="text-[11px] font-bold text-slate-500">Live Banner Preview</p>
          <div
            style={{ backgroundColor: resolvedColor, color: textColor }}
            className="rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 border border-black/10"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Megaphone
                className="w-4 h-4 shrink-0"
                style={{ color: lightBg ? '#B91C1C' : '#FDE047' }}
              />
              <p className={`truncate font-semibold ${getBroadcastFontClass(fontSize, 'banner')}`}>
                <span className="font-extrabold">Admin Broadcast ({senderName}):</span>{' '}
                {previewText?.trim() || 'Your announcement preview will look like this!'}
              </p>
            </div>
            <span
              style={{
                backgroundColor: lightBg ? 'rgba(15, 23, 42, 0.1)' : 'rgba(255, 255, 255, 0.2)',
              }}
              className="px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0"
            >
              {formatDurationLabel(durationSec)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
