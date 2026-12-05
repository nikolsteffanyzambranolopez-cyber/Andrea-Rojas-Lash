import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Copy,
  CreditCard,
  History,
  MessageCircle,
  X,
  XCircle,
} from 'lucide-react';
import { computeAvailableSlotsForDate } from '../../services/availabilityEngine';
import {
  registerManualPaymentAdmin,
  rescheduleAppointmentAdmin,
  updateAppointmentDetailsAdmin,
  updateAppointmentStatusAdmin,
  verifyPaymentRecordAdmin,
} from '../../services/bookingEngine';
import {
  APPOINTMENT_STATUS_META,
  PAYMENT_METHOD_LABELS,
  SOURCE_LABELS,
  type Appointment,
  type AppointmentStatus,
  type BusinessPublicSettings,
  type BusySlot,
  type DepositCalculation,
  type DepositType,
  type PaymentMethod,
  type PaymentRecord,
  type ServiceItem,
} from '../../types/beautyAgenda';
import {
  buildWhatsAppUrl,
  calculateDepositAmount,
  formatCOP,
  formatDateEs,
  formatDurationEs,
  formatTime12h,
} from '../../utils/formatters';
import { AppointmentStatusTag, PaymentStatusTag } from '../StatusLabel';

interface AppointmentDetailModalProps {
  appointment: Appointment;
  services: ServiceItem[];
  settings: BusinessPublicSettings;
  busySlots: BusySlot[];
  payments: PaymentRecord[];
  onClose: () => void;
}

export function AppointmentDetailModal({
  appointment,
  services,
  settings,
  busySlots,
  payments,
  onClose,
}: AppointmentDetailModalProps) {
  const [tab, setTab] = useState<'resumen' | 'pagos' | 'reprogramar' | 'historial'>('resumen');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Edit notes & deposit conditions
  const [notes, setNotes] = useState(appointment.notes || '');
  const [depositType, setDepositType] = useState<DepositType>(appointment.depositType);
  const [depositCalc, setDepositCalc] = useState<DepositCalculation>(appointment.depositCalculation);
  const [depositValue, setDepositValue] = useState<number>(appointment.depositValue);
  const [holdMinutes, setHoldMinutes] = useState<number>(settings.paymentHoldMinutes || 20);

  // Register payment form
  const [payAmount, setPayAmount] = useState<string>(
    String(appointment.balanceDue > 0 ? appointment.balanceDue : '')
  );
  const [payMethod, setPayMethod] = useState<PaymentMethod>('nequi');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Reschedule state
  const [newDate, setNewDate] = useState(appointment.date);
  const [newStartMinutes, setNewStartMinutes] = useState<number>(appointment.startMinutes);

  const aptPayments = useMemo(
    () => payments.filter((p) => p.appointmentId === appointment.id),
    [payments, appointment.id]
  );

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

  const previewDeposit = calculateDepositAmount(
    appointment.servicePrice,
    depositType,
    depositCalc,
    depositValue
  );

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

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      await updateAppointmentDetailsAdmin({
        appointment,
        notes,
        depositType,
        depositCalculation: depositCalc,
        depositValue,
        holdMinutes,
      });
      setFeedback('Condiciones del anticipo y observaciones guardadas.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando cambios.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegisterPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number.parseInt(payAmount.replace(/\D/g, ''), 10);
    if (!amt || amt <= 0) {
      setError('Ingresa un valor válido mayor a 0.');
      return;
    }
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      await registerManualPaymentAdmin({
        appointment,
        amount: amt,
        method: payMethod,
        reference: payRef,
        notes: payNotes,
      });
      setPayRef('');
      setPayNotes('');
      setFeedback(`Abono de ${formatCOP(amt)} registrado y saldo actualizado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar pago.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyPayment = async (
    payment: PaymentRecord,
    decision: 'confirmado' | 'rechazado'
  ) => {
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      await verifyPaymentRecordAdmin({
        payment,
        appointment,
        decision,
      });
      setFeedback(
        decision === 'confirmado'
          ? 'Comprobante confirmado y aplicado al saldo de la cita.'
          : 'Comprobante rechazado.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al verificar pago.');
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

  const trackingUrl = `${window.location.origin}${window.location.pathname}?reserva=${appointment.trackingCode}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-[#E8E2DC] rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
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
            { id: 'resumen', label: 'Resumen y anticipo' },
            { id: 'pagos', label: `Pagos y abonos (${aptPayments.length})` },
            { id: 'reprogramar', label: 'Reprogramar' },
            { id: 'historial', label: 'Historial de cambios' },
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
            <div className="space-y-6">
              {/* Info & statuses */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-4 text-sm">
                <div>
                  <span className="text-xs text-[#6E6560] block">Fecha y hora</span>
                  <span className="font-medium text-[#1F1B1A] capitalize">
                    {formatDateEs(appointment.date)}
                  </span>
                  <span className="block text-xs text-[#6E6560] tabular-nums mt-0.5">
                    {formatTime12h(appointment.startMinutes)} –{' '}
                    {formatTime12h(appointment.startMinutes + appointment.serviceDurationMinutes)} ·{' '}
                    {formatDurationEs(appointment.serviceDurationMinutes)} (+{appointment.prepBufferMinutes} min prep.)
                  </span>
                </div>
                <div>
                  <span className="text-xs text-[#6E6560] block mb-1">Estado de la cita</span>
                  <AppointmentStatusTag status={appointment.appointmentStatus} />
                </div>
                <div>
                  <span className="text-xs text-[#6E6560] block mb-1">Estado del pago</span>
                  <PaymentStatusTag status={appointment.paymentStatus} />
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
                      'pendiente_anticipo',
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
                      `Hola ${appointment.clientName}, te escribimos de ${settings.businessName} sobre tu cita de ${appointment.serviceName} el ${appointment.date} a las ${formatTime12h(appointment.startMinutes)}. Consulta tu estado aquí: ${trackingUrl}`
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

              {/* Flexible deposit & notes editor */}
              <form
                onSubmit={handleSaveDetails}
                className="border border-[#E8E2DC] rounded-xl p-5 space-y-4"
              >
                <h4 className="text-sm font-semibold text-[#1F1B1A]">
                  Condiciones individuales de anticipo y observaciones
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-[#6E6560] mb-1">Tipo de anticipo</label>
                    <select
                      value={depositType}
                      onChange={(e) => setDepositType(e.target.value as DepositType)}
                      className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                    >
                      <option value="sin_anticipo">Sin anticipo</option>
                      <option value="anticipo_obligatorio">Anticipo obligatorio</option>
                      <option value="anticipo_opcional">Anticipo opcional</option>
                    </select>
                  </div>

                  {depositType !== 'sin_anticipo' && (
                    <>
                      <div>
                        <label className="block text-xs text-[#6E6560] mb-1">Cálculo</label>
                        <select
                          value={depositCalc}
                          onChange={(e) => setDepositCalc(e.target.value as DepositCalculation)}
                          className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                        >
                          <option value="porcentaje">Porcentaje (%)</option>
                          <option value="fijo">Valor fijo (COP)</option>
                          <option value="personalizado">Valor personalizado</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#6E6560] mb-1">
                          {depositCalc === 'porcentaje' ? 'Porcentaje (%)' : 'Valor (COP)'}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={depositValue}
                          onChange={(e) => setDepositValue(Number(e.target.value))}
                          className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
                        />
                      </div>
                    </>
                  )}
                </div>

                {depositType === 'anticipo_obligatorio' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[#6E6560] mb-1">
                        Bloqueo temporal para pago (minutos)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={1440}
                        value={holdMinutes}
                        onChange={(e) => setHoldMinutes(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
                      />
                    </div>
                    <div className="flex items-end pb-2 text-xs text-[#6E6560] tabular-nums">
                      Anticipo calculado: <strong className="ml-1 text-[#1F1B1A]">{formatCOP(previewDeposit)}</strong>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs text-[#6E6560] mb-1">
                    Observaciones internas / de atención
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-60"
                  >
                    Guardar condiciones
                  </button>
                </div>
              </form>
            </div>
          )}

          {tab === 'pagos' && (
            <div className="space-y-6">
              {/* Balance summary */}
              <div className="grid grid-cols-3 gap-4 bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-4 text-sm tabular-nums">
                <div>
                  <span className="text-xs text-[#6E6560] block">Valor del servicio</span>
                  <span className="text-base font-semibold text-[#1F1B1A]">
                    {formatCOP(appointment.servicePrice)}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-[#6E6560] block">Pagos confirmados</span>
                  <span className="text-base font-semibold text-emerald-700">
                    {formatCOP(appointment.paidAmount)}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-[#6E6560] block">Saldo pendiente</span>
                  <span className="text-base font-semibold text-[#9D5C63]">
                    {formatCOP(appointment.balanceDue)}
                  </span>
                </div>
              </div>

              {/* Existing payments & receipts */}
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-[#1F1B1A]">
                  Comprobantes y abonos registrados
                </h4>
                {aptPayments.length === 0 ? (
                  <p className="text-xs text-[#6E6560] py-3">
                    Aún no hay abonos o comprobantes registrados para esta cita.
                  </p>
                ) : (
                  aptPayments.map((pay) => (
                    <div
                      key={pay.id}
                      className="border border-[#E8E2DC] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#1F1B1A] tabular-nums">
                          <span>{formatCOP(pay.amount)}</span>
                          <span className="text-xs font-normal text-[#6E6560]">
                            · {PAYMENT_METHOD_LABELS[pay.method]}
                          </span>
                          <span
                            className={`text-xs px-2 py-0.5 rounded border ${
                              pay.verificationStatus === 'confirmado'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : pay.verificationStatus === 'rechazado'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {pay.verificationStatus === 'confirmado'
                              ? 'Confirmado'
                              : pay.verificationStatus === 'rechazado'
                              ? 'Rechazado'
                              : 'Pendiente de verificar'}
                          </span>
                        </div>
                        {pay.reference && (
                          <p className="text-xs text-[#6E6560] font-mono">Ref: {pay.reference}</p>
                        )}
                        {pay.notes && <p className="text-xs text-[#6E6560]">{pay.notes}</p>}
                        {pay.receiptImageUrl && (
                          <img
                            src={pay.receiptImageUrl}
                            alt="Comprobante de pago"
                            className="mt-2 max-h-40 rounded-lg border border-[#E8E2DC]"
                          />
                        )}
                      </div>

                      {pay.verificationStatus === 'en_verificacion' && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleVerifyPayment(pay, 'rechazado')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Rechazar
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleVerifyPayment(pay, 'confirmado')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Aprobar pago
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Register new payment / installment */}
              {appointment.balanceDue > 0 && (
                <form
                  onSubmit={handleRegisterPayment}
                  className="border border-[#E8E2DC] rounded-xl p-5 space-y-4"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#1F1B1A]">
                    <CreditCard className="w-4 h-4 text-[#9D5C63]" />
                    <span>Registrar nuevo abono o pago total</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-[#6E6560] mb-1">Valor recibido (COP)</label>
                      <input
                        type="number"
                        required
                        min={1}
                        max={appointment.balanceDue}
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#6E6560] mb-1">Medio de pago</label>
                      <select
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                        className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                      >
                        {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                          <option key={m} value={m}>
                            {PAYMENT_METHOD_LABELS[m]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#6E6560] mb-1">Referencia</label>
                      <input
                        type="text"
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder="Opcional"
                        className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder="Observaciones del pago (opcional)"
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] disabled:opacity-60"
                    >
                      Registrar pago
                    </button>
                  </div>
                </form>
              )}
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
                Al confirmar, el horario anterior ({appointment.date} {formatTime12h(appointment.startMinutes)}) se liberará automáticamente para las demás clientas.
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
                <span>Historial de cambios sin pérdida de trazabilidad</span>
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
