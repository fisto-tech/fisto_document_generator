import React, { useState, useRef, useEffect } from 'react';
import { HexColorPicker, HexColorInput } from 'react-colorful';
import { Pipette } from 'lucide-react';

const PRESET_COLORS = [
  '#111827',
  '#1e293b',
  '#334155',
  '#000000',
  '#1d4ed8',
  '#0369a1',
  '#047857',
  '#65a30d',
  '#b91c1c',
  '#7c3aed',
];

function hexToRgb(hex) {
  const clean = (hex || '#111827').replace('#', '');
  if (clean.length !== 6) return { r: 17, g: 24, b: 39 };
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export default function ColorPicker({ color, onChange }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const rgb = hexToRgb(color);
  const supportsEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window;

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const handleEyeDropper = async () => {
    if (!supportsEyeDropper) return;
    try {
      const eyeDropper = new window.EyeDropper();
      const result = await eyeDropper.open();
      if (result?.sRGBHex) {
        onChange(result.sRGBHex);
      }
    } catch {
      // User cancelled eyedropper
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((prev) => !prev)}
        style={{ height: '1.9vw', borderRadius: '0.35vw', padding: '0 0.45vw', gap: '0.4vw' }}
        className="w-full flex items-center border border-slate-200 bg-slate-50 hover:bg-slate-100 cursor-pointer"
      >
        <span
          style={{ width: '1.1vw', height: '1.1vw', borderRadius: '0.2vw', backgroundColor: color || '#111827' }}
          className="border border-slate-300 shrink-0"
        />
        <span style={{ fontSize: '0.72vw' }} className="font-semibold text-slate-800 uppercase truncate">
          {color || '#111827'}
        </span>
      </button>

      {open && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{ width: '220px', top: 'calc(100% + 6px)', right: 0, zIndex: 60 }}
          className="absolute bg-white rounded-xl shadow-xl border border-slate-200 p-3 space-y-3"
        >
          <HexColorPicker color={color || '#111827'} onChange={onChange} style={{ width: '100%', height: '140px' }} />

          <div className="flex items-center gap-2">
            {supportsEyeDropper && (
              <button
                type="button"
                onClick={handleEyeDropper}
                title="Pick color from screen"
                className="p-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
              >
                <Pipette className="w-3.5 h-3.5" />
              </button>
            )}
            <div className="flex-1 flex items-center border border-slate-200 rounded-md bg-slate-50 px-2 py-1">
              <span className="text-xs text-slate-400 font-semibold mr-1">#</span>
              <HexColorInput
                color={color || '#111827'}
                onChange={onChange}
                className="w-full text-xs font-semibold text-slate-800 bg-transparent outline-none uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="bg-slate-50 border border-slate-200 rounded py-1">
              <div className="text-[10px] font-semibold text-slate-400">R</div>
              <div className="text-xs font-bold text-slate-800">{rgb.r}</div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded py-1">
              <div className="text-[10px] font-semibold text-slate-400">G</div>
              <div className="text-xs font-bold text-slate-800">{rgb.g}</div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded py-1">
              <div className="text-[10px] font-semibold text-slate-400">B</div>
              <div className="text-xs font-bold text-slate-800">{rgb.b}</div>
            </div>
          </div>

          <div>
            <div className="text-[10px] font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Presets</div>
            <div className="grid grid-cols-5 gap-1.5">
              {PRESET_COLORS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange(preset)}
                  title={preset}
                  style={{ backgroundColor: preset }}
                  className={`w-full h-5 rounded border cursor-pointer transition-transform hover:scale-105 ${
                    (color || '').toLowerCase() === preset.toLowerCase()
                      ? 'ring-2 ring-slate-900 ring-offset-1 border-white'
                      : 'border-slate-200'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

