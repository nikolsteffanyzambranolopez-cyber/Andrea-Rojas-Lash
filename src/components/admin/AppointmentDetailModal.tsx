import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Copy,
  History,
  MessageCircle,
  X,
} from 'lucide-react';
import { computeAvailableSlotsForDate } from '../../services/availabilityEngine';
import {
  rescheduleAppointmentAdmin,
  updateAppointmentDetailsAdmin,
  updateAppointmentStatusAdmin,
} from '../../services/bookingEngine';
import {
  APPOINTMENT_STATUS_META,
  SOURCE_LABELS,
  type Appointment,
  type AppointmentStatus,
  type BusinessPublicSettings,
  type BusySlot,
  type ServiceItem,
} from '../../types/beautyAgenda';
import {
  buildPublicAppUrl,
  buildWhatsAppUrl,
  formatCOP,
  formatDateEs,
  formatDurationEs,
  formatTime12h,
} from '../../utils/formatters';
import { AppointmentStatusTag } from '../StatusLabel';

interface AppointmentDetailModalProps {
  appointment: Appointment;
  services: ServiceItem[];
  settings: BusinessPublicSettings;
  busySlots: BusySlot[];
  onClose: () => void;
}

export function AppointmentDetailModal({
  appointment,
  services,
  settings,
  busySlots,
  onClose,
}: AppointmentDetailModalProps) {
  const [tab, setTab] = useState<'resumen' | 'reprogramar' | 'historial'>('resumen');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const [notes, setNotes] = useState(appointment.notes || '');

  // Reschedule state
  const [newDate, setNewDate] = useState(appointment.date);
  const [newStartMinutes, setNewStartMinutes] = useState<number>(appointment.startMinutes);

  const serviceObj = useMemo<ServiceItem>(
    () =>
      services.find((s) => s.id === appointment.serviceId) || {
        id: appointment.serviceId,
        name: appointment.serviceName,
        description: '',
        imageUrl: '',
        price: appointment.servicePrice,
        durationMinutes: appointment.serviceDurationMinutes,
        prepBufferMinutes: appointment.prepBufferMinutes,
        active: true,
        category: '',
        specialty: 'lashista',
        displayOrder: 1,
      },
    [services, appointment]
  );

  const availableRescheduleSlots = useMemo(() => {
    return computeAvailableSlotsForDate({
      date: newDate,
      service: serviceObj,
      settings,
      busySlots,
      ignoreAppointmentId: appointment.id,
      stepMinutes: 30,
    });
  }, [newDate, serviceObj, settings, busySlots, appointment.id]);

  const handleStatusChange = async (newStatus: AppointmentStatus) => {
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      await updateAppointmentStatusAdmin({ appointment, newStatus });
      setFeedback(`Estado actualizado a "${APPOINTMENT_STATUS_META[newStatus].label}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cambiar estado.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      await updateAppointmentDetailsAdmin({
        appointment,
        notes,
        depositType: appointment.depositType,
        depositCalculation: appointment.depositCalculation,
        depositValue: appointment.depositValue,
        holdMinutes: settings.paymentHoldMinutes || 20,
      });
      setFeedback('Observaciones guardadas correctamente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando cambios.');
    } finally {
      setSaving(false);
    }
  };

  const handleReschedule = async () => {
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      await rescheduleAppointmentAdmin({
        appointment,
        newDate,
        newStartMinutes,
      });
      setFeedback('Cita reprogramada correctamente. Horario anterior liberado.');
    } catch (err) {
      setError(
        err instanceof Error && err.message === 'SLOT_UNAVAILABLE'
          ? 'El nuevo horario seleccionado ya está ocupado.'
          : err instanceof Error
          ? err.message
          : 'No se pudo reprogramar la cita.'
      );
    } finally {
      setSaving(false);
    }
  };

  const trackingUrl = buildPublicAppUrl({ reserva: appointment.trackingCode });

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-[#E8E2DC] rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E8E2DC] flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E6560]">
              <span className="font-mono">{appointment.trackingCode}</span>
              <span aria-hidden="true">·</span>
              <span>{SOURCE_LABELS[appointment.source]}</span>
            </div>
            <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A] mt-0.5">
              {appointment.clientName} — {appointment.serviceName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#6E6560] hover:text-[#1F1B1A] rounded-lg hover:bg-[#FAF8F6]"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-nav tabs */}
        <div className="px-6 pt-3 border-b border-[#E8E2DC] flex items-center gap-6 text-sm overflow-x-auto">
          {[
            { id: 'resumen', label: 'Resumen y estado' },
            { id: 'reprogramar', label: 'Reprogramar' },
            { id: 'historial', label: 'Historial' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`pb-3 font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'border-[#9D5C63] text-[#9D5C63]'
                  : 'border-transparent text-[#6E6560] hover:text-[#1F1B1A]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
              {error}
            </div>
          )}
          {feedback && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
              {feedback}
            </div>
          )}

          {tab === 'resumen' && (
            <div className="space-y-5">
              {/* Info & Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-4 text-sm">
                <div>
                  <span className="text-xs text-[#6E6560] block">Fecha y hora</span>
                  <span className="font-medium text-[#1F1B1A] capitalize">
                    {formatDateEs(appointment.date)}
                  </span>
                  <span className="block text-xs text-[#6E6560] tabular-nums mt-0.5">
                    {formatTime12h(appointment.startMinutes)} –{' '}
                    {formatTime12h(appointment.startMinutes + appointment.serviceDurationMinutes)} ·{' '}
                    {formatDurationEs(appointment.serviceDurationMinutes)}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-[#6E6560] block">Valor del servicio</span>
                  <span className="font-semibold text-[#1F1B1A] tabular-nums">
                    {formatCOP(appointment.servicePrice)}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-[#6E6560] block mb-1">Estado de la cita</span>
                  <AppointmentStatusTag status={appointment.appointmentStatus} />
                </div>
              </div>

              {/* Quick status actions */}
              <div className="space-y-2">
                <span className="text-xs font-medium text-[#6E6560] block">
                  Cambiar estado de la cita
                </span>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      'confirmada',
                      'en_atencion',
                      'realizada',
                      'pendiente_aprobacion',
                      'cancelada',
                      'no_asistio',
                    ] as AppointmentStatus[]
                  ).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={saving || appointment.appointmentStatus === st}
                      onClick={() => handleStatusChange(st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        appointment.appointmentStatus === st
                          ? 'bg-[#1F1B1A] text-white border-[#1F1B1A]'
                          : 'bg-white text-[#1F1B1A] border-[#E8E2DC] hover:border-[#9D5C63]'
                      }`}
                    >
                      {APPOINTMENT_STATUS_META[st].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Contact & private link */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 border border-[#E8E2DC] rounded-xl">
                <div className="text-sm">
                  <span className="font-medium text-[#1F1B1A] block">
                    Celular: {appointment.clientPhone}
                  </span>
                  {appointment.clientEmail && (
                    <span className="text-xs text-[#6E6560]">{appointment.clientEmail}</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(trackingUrl);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedCode ? 'Enlace copiado' : 'Copiar enlace clienta'}
                  </button>
                  <a
                    href={buildWhatsAppUrl(
                      appointment.clientPhone,
                      `Hola ${appointment.clientName}, te escribimos de ${settings.businessName} sobre tu cita de ${appointment.serviceName} el ${appointment.date} a las ${formatTime12h(appointment.startMinutes)}. Consulta tu reserva aquí: ${trackingUrl}`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#3A3331]"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                </div>
              </div>

              {/* Internal notes */}
              <form
                onSubmit={handleSaveNotes}
                className="border border-[#E8E2DC] rounded-xl p-5 space-y-3"
              >
                <label className="block text-sm font-semibold text-[#1F1B1A]">
                  Observaciones internas
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notas de diseño, curvatura, sensibilidad o preferencias..."
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-60"
                  >
                    Guardar observaciones
                  </button>
                </div>
              </form>
            </div>
          )}

          {tab === 'reprogramar' && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1F1B1A]">
                <CalendarClock className="w-4 h-4 text-[#9D5C63]" />
                <span>Reprogramar fecha y horario</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#6E6560] mb-1">Nueva fecha</label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6E6560] mb-1">
                    Horario disponible
                  </label>
                  <select
                    value={newStartMinutes}
                    onChange={(e) => setNewStartMinutes(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
                  >
                    {availableRescheduleSlots.slots
                      .filter((s) => s.available)
                      .map((s) => (
                        <option key={s.startMinutes} value={s.startMinutes}>
                          {formatTime12h(s.startMinutes)} – {formatTime12h(s.endMinutes)}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <p className="text-xs text-[#6E6560]">
                Al confirmar, el horario anterior ({appointment.date} {formatTime12h(appointment.startMinutes)}) se liberará automáticamente.
              </p>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={
                    saving ||
                    availableRescheduleSlots.slots.filter((s) => s.available).length === 0
                  }
                  onClick={handleReschedule}
                  className="px-5 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-50"
                >
                  Confirmar reprogramación
                </button>
              </div>
            </div>
          )}

          {tab === 'historial' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1F1B1A]">
                <History className="w-4 h-4 text-[#9D5C63]" />
                <span>Historial de cambios</span>
              </div>
              <div className="divide-y divide-[#E8E2DC] border border-[#E8E2DC] rounded-xl">
                {(appointment.history || []).map((entry, idx) => (
                  <div key={idx} className="p-3.5 flex items-start justify-between gap-4 text-xs">
                    <div>
                      <span className="font-semibold text-[#1F1B1A]">{entry.action}</span>
                      <p className="text-[#6E6560] mt-0.5">{entry.detail}</p>
                    </div>
                    <span className="font-mono text-[#6E6560] shrink-0">
                      {new Date(entry.at).toLocaleString('es-CO', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
