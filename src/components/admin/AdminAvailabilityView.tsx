import React, { useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import {
  createAdminTimeBlock,
  releaseAdminTimeBlock,
  saveBusinessPublicSettings,
} from '../../services/bookingEngine';
import type { BusinessPublicSettings, BusySlot } from '../../types/beautyAgenda';
import { formatTime12h, timeToMinutes, todayDateStr } from '../../utils/formatters';

interface AdminAvailabilityViewProps {
  settings: BusinessPublicSettings;
  busySlots: BusySlot[];
}

const DAY_LABELS: Array<{ key: string; name: string }> = [
  { key: '1', name: 'Lunes' },
  { key: '2', name: 'Martes' },
  { key: '3', name: 'Miércoles' },
  { key: '4', name: 'Jueves' },
  { key: '5', name: 'Viernes' },
  { key: '6', name: 'Sábado' },
  { key: '0', name: 'Domingo' },
];

export function AdminAvailabilityView({
  settings,
  busySlots,
}: AdminAvailabilityViewProps) {
  const [draft, setDraft] = useState<BusinessPublicSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  // Special date form
  const [specialDate, setSpecialDate] = useState(todayDateStr());
  const [specialClosed, setSpecialClosed] = useState(true);
  const [specialStart, setSpecialStart] = useState('09:00');
  const [specialEnd, setSpecialEnd] = useState('16:00');
  const [specialNote, setSpecialNote] = useState('');

  // Manual time block form
  const [blockDate, setBlockDate] = useState(todayDateStr());
  const [blockStart, setBlockStart] = useState('12:00');
  const [blockEnd, setBlockEnd] = useState('13:00');

  const manualBlocks = busySlots.filter((b) => b.status === 'blocked');

  const updateDay = (key: string, patch: Partial<BusinessPublicSettings['weeklySchedule'][string]>) => {
    setDraft((prev) => ({
      ...prev,
      weeklySchedule: {
        ...prev.weeklySchedule,
        [key]: {
          ...prev.weeklySchedule[key],
          ...patch,
        },
      },
    }));
  };

  const addBreak = (key: string) => {
    const existing = draft.weeklySchedule[key]?.breaks || [];
    updateDay(key, { breaks: [...existing, { start: '13:00', end: '14:00' }] });
  };

  const removeBreak = (key: string, idx: number) => {
    const existing = draft.weeklySchedule[key]?.breaks || [];
    updateDay(key, { breaks: existing.filter((_, i) => i !== idx) });
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      await saveBusinessPublicSettings(draft);
      setSavedMsg('Horarios y disponibilidad actualizados en tiempo real.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSpecialDate = async () => {
    if (!specialDate) return;
    const nextSpecials = {
      ...draft.specialDates,
      [specialDate]: {
        closed: specialClosed,
        start: specialClosed ? undefined : specialStart,
        end: specialClosed ? undefined : specialEnd,
        note: specialNote || (specialClosed ? 'Día no disponible' : 'Horario especial'),
      },
    };
    const updated = { ...draft, specialDates: nextSpecials };
    setDraft(updated);
    await saveBusinessPublicSettings(updated);
    setSpecialNote('');
  };

  const handleRemoveSpecialDate = async (dateKey: string) => {
    const copy = { ...draft.specialDates };
    delete copy[dateKey];
    const updated = { ...draft, specialDates: copy };
    setDraft(updated);
    await saveBusinessPublicSettings(updated);
  };

  const handleCreateBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = timeToMinutes(blockStart);
    const end = timeToMinutes(blockEnd);
    if (end <= s) return;
    await createAdminTimeBlock({ date: blockDate, startMinutes: s, endMinutes: end });
  };

  return (
    <div className="space-y-6">
      {/* Weekly Schedule */}
      <form
        onSubmit={handleSaveSchedule}
        className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E2DC] pb-4">
          <div>
            <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
              Jornada semanal y pausas
            </h3>
            <p className="text-xs text-[#6E6560]">
              Define los días de atención, horas de inicio/cierre, descansos y tiempo entre citas.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-xs text-[#6E6560]">
              Tiempo adicional entre citas (min):
              <input
                type="number"
                min={0}
                max={120}
                value={draft.defaultBufferMinutes}
                onChange={(e) =>
                  setDraft({ ...draft, defaultBufferMinutes: Number(e.target.value) })
                }
                className="ml-2 w-16 px-2 py-1 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
              />
            </label>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B]"
            >
              {saving ? 'Guardando...' : 'Guardar horarios'}
            </button>
          </div>
        </div>

        {savedMsg && <p className="text-xs text-emerald-700">{savedMsg}</p>}

        <div className="divide-y divide-[#E8E2DC]">
          {DAY_LABELS.map(({ key, name }) => {
            const cfg = draft.weeklySchedule[key] || {
              enabled: false,
              start: '09:00',
              end: '18:00',
              breaks: [],
            };
            return (
              <div key={key} className="py-3.5 flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3 w-36">
                  <input
                    type="checkbox"
                    checked={cfg.enabled}
                    onChange={(e) => updateDay(key, { enabled: e.target.checked })}
                    className="rounded border-[#E8E2DC]"
                  />
                  <span className="text-sm font-medium text-[#1F1B1A]">{name}</span>
                </div>

                {cfg.enabled ? (
                  <div className="flex-1 flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2 text-xs">
                      <input
                        type="time"
                        value={cfg.start}
                        onChange={(e) => updateDay(key, { start: e.target.value })}
                        className="px-2.5 py-1.5 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                      />
                      <span className="text-[#6E6560]">a</span>
                      <input
                        type="time"
                        value={cfg.end}
                        onChange={(e) => updateDay(key, { end: e.target.value })}
                        className="px-2.5 py-1.5 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(cfg.breaks || []).map((br, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-1.5 px-2.5 py-1 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg text-xs"
                        >
                          <span className="text-[#6E6560]">Pausa:</span>
                          <input
                            type="time"
                            value={br.start}
                            onChange={(e) => {
                              const next = [...cfg.breaks];
                              next[idx] = { ...br, start: e.target.value };
                              updateDay(key, { breaks: next });
                            }}
                            className="bg-transparent"
                          />
                          <span>–</span>
                          <input
                            type="time"
                            value={br.end}
                            onChange={(e) => {
                              const next = [...cfg.breaks];
                              next[idx] = { ...br, end: e.target.value };
                              updateDay(key, { breaks: next });
                            }}
                            className="bg-transparent"
                          />
                          <button
                            type="button"
                            onClick={() => removeBreak(key, idx)}
                            className="text-rose-700 ml-1"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() => addBreak(key)}
                        className="text-xs font-medium text-[#9D5C63] hover:underline"
                      >
                        + Agregar pausa
                      </button>
                    </div>
                  </div>
                ) : (
                  <span className="text-xs text-[#6E6560] flex-1">Cerrado / Sin atención</span>
                )}
              </div>
            );
          })}
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Special Dates / Exceptions */}
        <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
          <h4 className="text-base font-semibold text-[#1F1B1A]">
            Fechas especiales y días no disponibles
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <input
              type="date"
              value={specialDate}
              onChange={(e) => setSpecialDate(e.target.value)}
              className="px-3 py-2 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg text-sm"
            />
            <select
              value={specialClosed ? 'closed' : 'custom'}
              onChange={(e) => setSpecialClosed(e.target.value === 'closed')}
              className="px-3 py-2 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg text-sm"
            >
              <option value="closed">Día no disponible (cerrado)</option>
              <option value="custom">Horario excepcional</option>
            </select>
            {!specialClosed && (
              <>
                <input
                  type="time"
                  value={specialStart}
                  onChange={(e) => setSpecialStart(e.target.value)}
                  className="px-3 py-2 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg text-sm"
                />
                <input
                  type="time"
                  value={specialEnd}
                  onChange={(e) => setSpecialEnd(e.target.value)}
                  className="px-3 py-2 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg text-sm"
                />
              </>
            )}
            <input
              type="text"
              value={specialNote}
              onChange={(e) => setSpecialNote(e.target.value)}
              placeholder="Motivo o nota (ej. Festivo, capacitación)"
              className="sm:col-span-2 px-3 py-2 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg text-sm"
            />
          </div>
          <button
            type="button"
            onClick={handleAddSpecialDate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Aplicar excepción de fecha
          </button>

          <div className="divide-y divide-[#E8E2DC] border-t border-[#E8E2DC] pt-2">
            {Object.entries(draft.specialDates || {}).map(([dKey, cfg]) => (
              <div key={dKey} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-mono font-medium text-[#1F1B1A]">{dKey}</span>
                  <span className="ml-2 text-[#6E6560]">
                    {cfg.closed
                      ? `Cerrado (${cfg.note || ''})`
                      : `${cfg.start} – ${cfg.end} (${cfg.note || ''})`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveSpecialDate(dKey)}
                  className="text-rose-700 hover:underline"
                >
                  Quitar
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Specific Time Blocks */}
        <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
          <h4 className="text-base font-semibold text-[#1F1B1A]">
            Bloquear horarios específicos
          </h4>
          <form onSubmit={handleCreateBlock} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="date"
              value={blockDate}
              onChange={(e) => setBlockDate(e.target.value)}
              className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
            />
            <input
              type="time"
              value={blockStart}
              onChange={(e) => setBlockStart(e.target.value)}
              className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
            />
            <input
              type="time"
              value={blockEnd}
              onChange={(e) => setBlockEnd(e.target.value)}
              className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
            />
            <button
              type="submit"
              className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63]"
            >
              <Lock className="w-3.5 h-3.5" />
              Bloquear franja horaria
            </button>
          </form>

          <div className="divide-y divide-[#E8E2DC] border-t border-[#E8E2DC] pt-2">
            {manualBlocks.length === 0 ? (
              <p className="text-xs text-[#6E6560] py-3">Sin bloqueos manuales activos.</p>
            ) : (
              manualBlocks.map((blk) => (
                <div key={blk.id} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="tabular-nums text-[#1F1B1A]">
                    <strong className="font-mono">{blk.date}</strong> · {formatTime12h(blk.startMinutes)} –{' '}
                    {formatTime12h(blk.endMinutes)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      releaseAdminTimeBlock(blk.id, blk.date, blk.startMinutes, blk.endMinutes)
                    }
                    className="text-rose-700 hover:underline"
                  >
                    Liberar
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
