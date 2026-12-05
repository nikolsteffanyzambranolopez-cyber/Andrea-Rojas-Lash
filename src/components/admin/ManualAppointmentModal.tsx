import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { computeAvailableSlotsForDate } from '../../services/availabilityEngine';
import { createManualAppointment } from '../../services/bookingEngine';
import type {
  AppointmentSource,
  AppointmentStatus,
  BusinessPublicSettings,
  BusySlot,
  ClientProfile,
  ServiceItem,
} from '../../types/beautyAgenda';
import {
  formatCOP,
  formatDurationEs,
  formatTime12h,
  todayDateStr,
} from '../../utils/formatters';

interface ManualAppointmentModalProps {
  services: ServiceItem[];
  clients: ClientProfile[];
  settings: BusinessPublicSettings;
  busySlots: BusySlot[];
  initialDate?: string;
  initialClientId?: string;
  onClose: () => void;
}

export function ManualAppointmentModal({
  services,
  clients,
  settings,
  busySlots,
  initialDate,
  initialClientId,
  onClose,
}: ManualAppointmentModalProps) {
  const activeServices = useMemo(
    () =>
      services
        .filter((s) => s.active)
        .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)),
    [services]
  );

  const [clientMode, setClientMode] = useState<'existing' | 'new'>(
    initialClientId || clients.length > 0 ? 'existing' : 'new'
  );
  const [selectedClientId, setSelectedClientId] = useState(
    initialClientId || clients[0]?.id || ''
  );
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');

  const [serviceId, setServiceId] = useState(activeServices[0]?.id || '');
  const [date, setDate] = useState(initialDate || todayDateStr());
  const [source, setSource] = useState<AppointmentSource>('manual_whatsapp');
  const [status, setStatus] = useState<AppointmentStatus>('confirmada');
  const [notes, setNotes] = useState('');

  const selectedService = useMemo(
    () => activeServices.find((s) => s.id === serviceId) || activeServices[0],
    [activeServices, serviceId]
  );

  const slotResult = useMemo(() => {
    if (!selectedService) return { dayEnabled: false, slots: [] };
    return computeAvailableSlotsForDate({
      date,
      service: selectedService,
      settings,
      busySlots,
      stepMinutes: 30,
    });
  }, [date, selectedService, settings, busySlots]);

  const availableSlots = useMemo(
    () => slotResult.slots.filter((s) => s.available),
    [slotResult.slots]
  );

  const [startMinutes, setStartMinutes] = useState<number>(
    availableSlots[0]?.startMinutes ?? 540
  );

  const effectiveStartMinutes = useMemo(() => {
    if (availableSlots.some((s) => s.startMinutes === startMinutes)) {
      return startMinutes;
    }
    return availableSlots[0]?.startMinutes ?? null;
  }, [availableSlots, startMinutes]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedService) return;
    if (effectiveStartMinutes === null) {
      setError('No hay horarios disponibles en esa fecha. Ajusta la disponibilidad o elige otro día.');
      return;
    }

    const existingClient = clients.find((c) => c.id === selectedClientId);
    const resolvedName = clientMode === 'existing' ? existingClient?.fullName || '' : clientName;
    const resolvedPhone = clientMode === 'existing' ? existingClient?.phone || '' : clientPhone;

    if (!resolvedName.trim() || !resolvedPhone.trim()) {
      setError('Debes indicar el nombre y número de celular de la clienta.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await createManualAppointment({
        service: selectedService,
        settings,
        date,
        startMinutes: effectiveStartMinutes,
        clientId: clientMode === 'existing' ? existingClient?.id : undefined,
        clientName: resolvedName,
        clientPhone: resolvedPhone,
        notes,
        source,
        appointmentStatus: status,
        depositType: 'sin_anticipo',
        depositCalculation: 'fijo',
        depositValue: 0,
        initialPaidAmount: 0,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error && err.message === 'SLOT_UNAVAILABLE'
          ? 'Ese horario ya está ocupado. Selecciona otro horario.'
          : err instanceof Error
          ? err.message
          : 'Error al guardar la cita.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-[#E8E2DC] rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E8E2DC] flex items-center justify-between">
          <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
            Nueva cita
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#6E6560] hover:text-[#1F1B1A]"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
              {error}
            </div>
          )}

          {/* Client selection */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1F1B1A]">Clienta</span>
              {clients.length > 0 && (
                <div className="flex items-center gap-1 bg-[#FAF8F6] p-1 rounded-lg border border-[#E8E2DC] text-xs">
                  <button
                    type="button"
                    onClick={() => setClientMode('existing')}
                    className={`px-2.5 py-1 rounded-md font-medium ${
                      clientMode === 'existing' ? 'bg-white text-[#1F1B1A]' : 'text-[#6E6560]'
                    }`}
                  >
                    Existente
                  </button>
                  <button
                    type="button"
                    onClick={() => setClientMode('new')}
                    className={`px-2.5 py-1 rounded-md font-medium ${
                      clientMode === 'new' ? 'bg-white text-[#1F1B1A]' : 'text-[#6E6560]'
                    }`}
                  >
                    Nueva clienta
                  </button>
                </div>
              )}
            </div>

            {clientMode === 'existing' && clients.length > 0 ? (
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} · {c.phone}
                  </option>
                ))}
              </select>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Nombre completo *"
                  className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
                <input
                  type="tel"
                  required
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="Número de celular *"
                  className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
              </div>
            )}
          </div>

          {/* Service, Date, Time & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Servicio</label>
              <select
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              >
                {activeServices.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({formatDurationEs(s.durationMinutes)} · {formatCOP(s.price)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Estado inicial</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              >
                <option value="confirmada">Confirmada</option>
                <option value="pendiente_aprobacion">Pendiente de confirmación</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Fecha</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Horario disponible</label>
              {availableSlots.length > 0 ? (
                <select
                  value={effectiveStartMinutes ?? ''}
                  onChange={(e) => setStartMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
                >
                  {availableSlots.map((slot) => (
                    <option key={slot.startMinutes} value={slot.startMinutes}>
                      {formatTime12h(slot.startMinutes)} – {formatTime12h(slot.endMinutes)}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="px-3 py-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
                  Sin cupos disponibles en esta fecha
                </div>
              )}
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-[#6E6560] mb-1">Canal de origen</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as AppointmentSource)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              >
                <option value="manual_whatsapp">WhatsApp</option>
                <option value="manual_instagram">Instagram</option>
                <option value="manual_llamada">Llamada telefónica</option>
                <option value="manual_presencial">Presencial</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#6E6560] mb-1">Observaciones internas</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas sobre diseño, sensibilidad o preferencias..."
              className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-[#E8E2DC]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#6E6560] border border-[#E8E2DC] rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || effectiveStartMinutes === null}
              className="px-5 py-2 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-50"
            >
              {saving ? 'Guardando...' : 'Agendar cita'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
