import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, Plus, Share2, Trash2 } from 'lucide-react';
import { releaseAdminTimeBlock } from '../../services/bookingEngine';
import {
  APPOINTMENT_STATUS_META,
  type Appointment,
  type BusinessPublicSettings,
  type BusySlot,
} from '../../types/beautyAgenda';
import {
  addDaysToDateStr,
  formatShortDateEs,
  formatTime12h,
  getMondayOfWeek,
  getWeekMonToSatDates,
  todayDateStr,
} from '../../utils/formatters';
import { WeeklyScheduleShareModal } from './WeeklyScheduleShareModal';

interface AdminCalendarViewProps {
  appointments: Appointment[];
  busySlots: BusySlot[];
  settings: BusinessPublicSettings;
  onSelectAppointment: (apt: Appointment) => void;
  onNewManualAppointment: (date: string) => void;
}

const WEEKDAYS_MON_SAT = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export function AdminCalendarView({
  appointments,
  busySlots,
  settings,
  onSelectAppointment,
  onNewManualAppointment,
}: AdminCalendarViewProps) {
  const today = todayDateStr();
  const currentMonday = getMondayOfWeek(today);
  const [weekMonday, setWeekMonday] = useState(currentMonday);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const activeAppointments = useMemo(
    () =>
      [...appointments].sort((a, b) =>
        a.date === b.date
          ? a.startMinutes - b.startMinutes
          : a.date.localeCompare(b.date)
      ),
    [appointments]
  );

  const manualBlocks = useMemo(
    () => busySlots.filter((b) => b.status === 'blocked'),
    [busySlots]
  );

  // Strictly Monday through Saturday (6 days, NO Sunday)
  const weekDays = useMemo(() => getWeekMonToSatDates(weekMonday), [weekMonday]);
  const weekStartLabel = formatShortDateEs(weekDays[0]);
  const weekEndLabel = formatShortDateEs(weekDays[weekDays.length - 1]);

  return (
    <div className="space-y-5">
      {/* Weekly Mon-Sat Toolbar */}
      <div className="bg-white border border-[#E8E2DC] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWeekMonday(addDaysToDateStr(weekMonday, -7))}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63] whitespace-nowrap"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Semana anterior
          </button>
          <button
            type="button"
            onClick={() => setWeekMonday(currentMonday)}
            className={`px-3 py-1.5 text-xs font-medium border rounded-lg whitespace-nowrap ${
              weekMonday === currentMonday
                ? 'bg-[#1F1B1A] text-white border-[#1F1B1A]'
                : 'border-[#E8E2DC] hover:border-[#9D5C63]'
            }`}
          >
            Semana actual
          </button>
          <button
            type="button"
            onClick={() => setWeekMonday(addDaysToDateStr(weekMonday, 7))}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63] whitespace-nowrap"
          >
            Semana siguiente
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <span className="ml-2 text-sm font-semibold text-[#1F1B1A] capitalize">
            Lunes {weekStartLabel} – Sábado {weekEndLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#3A3331] whitespace-nowrap shrink-0"
          >
            <Share2 className="w-3.5 h-3.5" />
            Compartir agenda semanal
          </button>
          <button
            type="button"
            onClick={() => onNewManualAppointment(today)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Nueva cita
          </button>
        </div>
      </div>

      {/* 6-Column Monday to Saturday Weekly Calendar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        {weekDays.map((dayStr, index) => {
          const dayNum = Number.parseInt(dayStr.slice(8, 10), 10);
          const isToday = dayStr === today;
          const items = activeAppointments.filter((a) => a.date === dayStr);
          const blocks = manualBlocks.filter((b) => b.date === dayStr);

          return (
            <div
              key={dayStr}
              className={`bg-white border rounded-xl flex flex-col min-h-[360px] ${
                isToday ? 'border-[#9D5C63]' : 'border-[#E8E2DC]'
              }`}
            >
              <div
                className={`px-3.5 py-3 border-b border-[#E8E2DC] flex items-center justify-between ${
                  isToday ? 'bg-[#F7ECEE]/60' : 'bg-[#FAF8F6]'
                }`}
              >
                <div>
                  <span className="text-xs text-[#6E6560] block">
                    {WEEKDAYS_MON_SAT[index]}
                  </span>
                  <span className="text-sm font-semibold text-[#1F1B1A] tabular-nums">
                    {dayNum} · {formatShortDateEs(dayStr).split(' ')[1]}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNewManualAppointment(dayStr)}
                  className="p-1.5 text-[#6E6560] hover:text-[#9D5C63] rounded-md hover:bg-white"
                  title="Agendar este día"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-2.5 space-y-2 flex-1">
                {blocks.map((blk) => (
                  <div
                    key={blk.id}
                    className="p-2 rounded-lg bg-stone-100 border border-stone-200 text-[11px] text-[#6E6560] flex items-start justify-between gap-2"
                  >
                    <div>
                      <span className="font-medium flex items-center gap-1 text-[#1F1B1A]">
                        <Lock className="w-3 h-3" />
                        Bloqueado
                      </span>
                      <span className="tabular-nums block mt-0.5">
                        {formatTime12h(blk.startMinutes)} – {formatTime12h(blk.endMinutes)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void releaseAdminTimeBlock(
                          blk.id,
                          blk.date,
                          blk.startMinutes,
                          blk.endMinutes
                        )
                      }
                      className="text-rose-700 hover:text-rose-900 p-0.5"
                      title="Liberar bloqueo"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}

                {items.length === 0 && blocks.length === 0 ? (
                  <p className="text-[11px] text-[#A89E98] text-center py-8">Sin citas</p>
                ) : (
                  items.map((apt) => {
                    const meta = APPOINTMENT_STATUS_META[apt.appointmentStatus];
                    return (
                      <button
                        key={apt.id}
                        type="button"
                        onClick={() => onSelectAppointment(apt)}
                        className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors hover:brightness-95 ${meta.calendarBg} ${meta.calendarBorder}`}
                      >
                        <span className="font-semibold text-[#1F1B1A] tabular-nums block">
                          {formatTime12h(apt.startMinutes)}
                        </span>
                        <span className="font-medium text-[#1F1B1A] block truncate mt-0.5">
                          {apt.clientName}
                        </span>
                        <span className="text-[11px] text-[#6E6560] block truncate">
                          {apt.serviceName}
                        </span>
                        <span className="text-[10px] text-[#6E6560] block mt-1">
                          {meta.label}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      {shareModalOpen && (
        <WeeklyScheduleShareModal
          initialWeekMonday={weekMonday}
          settings={settings}
          appointments={appointments}
          busySlots={busySlots}
          onClose={() => setShareModalOpen(false)}
        />
      )}
    </div>
  );
}
