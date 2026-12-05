import React, { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  Search,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import {
  cancelClientBooking,
  createWhatsAppVerificationRequest,
  submitClientReceipt,
  submitWhatsAppProfileNameUpdate,
} from '../../services/bookingEngine';
import {
  PAYMENT_METHOD_LABELS,
  type BusinessPaymentSettings,
  type BusinessPublicSettings,
  type PaymentMethod,
  type PublicBooking,
  type WhatsAppVerification,
} from '../../types/beautyAgenda';
import {
  buildGoogleMapsUrl,
  buildPublicAppUrl,
  buildWhatsAppUrl,
  compressReceiptImage,
  formatCOP,
  formatDateEs,
  formatDurationEs,
  formatTime12h,
  todayDateStr,
} from '../../utils/formatters';
import { AppointmentStatusTag, PaymentStatusTag } from '../StatusLabel';

interface PublicTrackingPanelProps {
  initialCode?: string;
  initialVerificationToken?: string;
  settings: BusinessPublicSettings;
  paymentSettings: BusinessPaymentSettings;
  onClose?: () => void;
}

export function PublicTrackingPanel({
  initialCode = '',
  initialVerificationToken = '',
  settings,
  paymentSettings,
  onClose,
}: PublicTrackingPanelProps) {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [activeCode, setActiveCode] = useState(initialCode);
  const [booking, setBooking] = useState<PublicBooking | null>(null);
  const [loading, setLoading] = useState(Boolean(initialCode));
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);

  // Receipt upload state
  const [method, setMethod] = useState<PaymentMethod>('nequi');
  const [reference, setReference] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [receiptPreview, setReceiptPreview] = useState('');
  const [submittingReceipt, setSubmittingReceipt] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [recentBookings] = useState<
    Array<{ trackingCode: string; serviceName: string; date: string; startTime: string }>
  >(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('beauty_agenda_client_bookings') || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // WhatsApp temporary verification state (history & profile updates)
  const [wvPhone, setWvPhone] = useState('');
  const [wvToken, setWvToken] = useState(initialVerificationToken);
  const [wvData, setWvData] = useState<WhatsAppVerification | null>(null);
  const [wvCreating, setWvCreating] = useState(false);
  const [wvError, setWvError] = useState('');
  const [wvNameInput, setWvNameInput] = useState('');
  const [wvSavingName, setWvSavingName] = useState(false);
  const [wvNameFeedback, setWvNameFeedback] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!activeCode || activeCode.trim().length < 12) {
      setBooking(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setNotFound(false);
    const cleanCode = activeCode.trim();
    const unsub = onSnapshot(
      doc(db, 'public_bookings', cleanCode),
      (snap) => {
        setLoading(false);
        if (!snap.exists()) {
          setBooking(null);
          setNotFound(true);
        } else {
          const data = snap.data() as PublicBooking;
          setBooking(data);
          setNotFound(false);
          if (!amountInput) {
            const suggested =
              data.depositRequiredAmount > 0 ? data.depositRequiredAmount : data.balanceDue;
            setAmountInput(String(suggested || data.servicePrice));
          }
        }
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.GET, `public_bookings/${cleanCode}`);
      }
    );

    return () => unsub();
  }, [activeCode]);

  useEffect(() => {
    if (!wvToken || wvToken.trim().length < 12) {
      setWvData(null);
      return;
    }
    const cleanToken = wvToken.trim();
    const unsub = onSnapshot(
      doc(db, 'whatsapp_verifications', cleanToken),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as WhatsAppVerification;
          setWvData(data);
          if (data.clientName && !wvNameInput) {
            setWvNameInput(data.clientName);
          }
        } else {
          setWvData(null);
          setWvError('El enlace temporal de verificación no existe o ha expirado.');
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `whatsapp_verifications/${cleanToken}`)
    );
    return () => unsub();
  }, [wvToken]);

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedbackMsg('');
    const trimmed = codeInput.trim();
    if (trimmed.length < 12) {
      setErrorMsg('Ingresa tu código completo de reserva (ej. BA-xxxxxxxxxxxxxx).');
      return;
    }
    setActiveCode(trimmed);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptPreview(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error procesando la imagen.');
    }
  };

  const handleSendReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking) return;
    if (!receiptPreview && !reference.trim()) {
      setErrorMsg('Adjunta la imagen del comprobante o escribe el número de referencia.');
      return;
    }
    setSubmittingReceipt(true);
    setErrorMsg('');
    setFeedbackMsg('');
    try {
      const parsedAmount =
        Number.parseInt(amountInput.replace(/\D/g, ''), 10) ||
        booking.depositRequiredAmount ||
        booking.servicePrice;
      await submitClientReceipt({
        booking,
        method,
        reference,
        receiptImageUrl: receiptPreview,
        amount: parsedAmount,
      });
      setFeedbackMsg(
        'Comprobante enviado correctamente. La profesional lo verificará manualmente antes de confirmar tu pago.'
      );
      setReceiptPreview('');
      setReference('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo enviar el comprobante.');
    } finally {
      setSubmittingReceipt(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!booking) return;
    setCancelling(true);
    setErrorMsg('');
    try {
      await cancelClientBooking(booking, 'Cancelada por la clienta desde enlace privado.');
      setConfirmCancelOpen(false);
      setFeedbackMsg('Tu reserva fue cancelada y el horario quedó liberado.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No fue posible cancelar la cita.');
    } finally {
      setCancelling(false);
    }
  };

  const handleRequestWhatsAppVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setWvError('');
    setWvNameFeedback('');
    setWvCreating(true);
    try {
      const res = await createWhatsAppVerificationRequest(wvPhone);
      setWvToken(res.token);
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_PHONE') {
        setWvError('Ingresa un número de celular válido (entre 7 y 15 dígitos).');
      } else {
        setWvError(
          err instanceof Error ? err.message : 'No pudimos iniciar la verificación por WhatsApp.'
        );
      }
    } finally {
      setWvCreating(false);
    }
  };

  const handleUpdateVerifiedName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wvData) return;
    setWvSavingName(true);
    setWvNameFeedback('');
    setWvError('');
    try {
      await submitWhatsAppProfileNameUpdate(wvData.token, wvNameInput);
      setWvNameFeedback('Solicitud de cambio de nombre guardada en tu perfil.');
    } catch (err) {
      setWvError(err instanceof Error ? err.message : 'No pudimos actualizar tu nombre.');
    } finally {
      setWvSavingName(false);
    }
  };

  const shareLink = booking
    ? buildPublicAppUrl({ reserva: booking.trackingCode })
    : '';

  const copyTrackingLink = async () => {
    if (!shareLink) return;
    await navigator.clipboard.writeText(shareLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const canModify =
    booking &&
    ['solicitud_recibida', 'pendiente_aprobacion', 'pendiente_anticipo', 'confirmada', 'reprogramada'].includes(
      booking.appointmentStatus
    );

  const showPaymentSection =
    booking &&
    booking.depositType !== 'sin_anticipo' &&
    booking.balanceDue > 0 &&
    booking.appointmentStatus !== 'cancelada' &&
    booking.appointmentStatus !== 'vencida';

  const holdRemainingMs =
    booking?.holdExpiresAtMs && booking.appointmentStatus === 'pendiente_anticipo'
      ? Math.max(0, booking.holdExpiresAtMs - nowMs)
      : 0;
  const holdMins = Math.floor(holdRemainingMs / 60000);
  const holdSecs = Math.floor((holdRemainingMs % 60000) / 1000);

  const today = todayDateStr();
  const wvActive = Boolean(wvData && wvData.expiresAtMs > nowMs);
  const wvRemainingMins = wvData ? Math.max(0, Math.ceil((wvData.expiresAtMs - nowMs) / 60000)) : 0;
  const wvVerifyUrl = wvData
    ? buildPublicAppUrl({ verificacion: wvData.token })
    : '';

  const wvUpcoming = useMemo(() => {
    if (!wvData) return [];
    return wvData.verifiedAppointments.filter(
      (a) =>
        a.date >= today &&
        !['realizada', 'cancelada', 'no_asistio', 'vencida'].includes(a.appointmentStatus)
    );
  }, [wvData, today]);

  const wvPast = useMemo(() => {
    if (!wvData) return [];
    const upIds = new Set(wvUpcoming.map((a) => a.id));
    return wvData.verifiedAppointments.filter((a) => !upIds.has(a.id));
  }, [wvData, wvUpcoming]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8E2DC] pb-5">
          <div>
            <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
              Consulta y gestión de tu reserva
            </h3>
            <p className="text-sm text-[#6E6560] mt-1">
              Ingresa tu código privado para ver el estado en tiempo real, adjuntar tu comprobante o cancelar.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-[#6E6560] border border-[#E8E2DC] rounded-lg hover:text-[#1F1B1A] transition-colors whitespace-nowrap shrink-0"
            >
              Volver al catálogo
            </button>
          )}
        </div>

        <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6E6560] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Código privado (ej. BA-8f3k9m2p7q4x1z)"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63] font-mono"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#3A3331] transition-colors whitespace-nowrap shrink-0"
          >
            Consultar reserva
          </button>
        </form>

        {recentBookings.length > 0 && (
          <div className="space-y-2">
            <span className="text-xs font-medium text-[#6E6560] block">
              Mis reservas recientes en este dispositivo
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {recentBookings.map((item) => {
                const isCurrent = activeCode === item.trackingCode;
                return (
                  <button
                    key={item.trackingCode}
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setFeedbackMsg('');
                      setCodeInput(item.trackingCode);
                      setActiveCode(item.trackingCode);
                    }}
                    className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                      isCurrent
                        ? 'border-[#9D5C63] bg-[#F7ECEE]/50'
                        : 'border-[#E8E2DC] bg-[#FAF8F6] hover:border-[#9D5C63]/60'
                    }`}
                  >
                    <span className="text-xs font-semibold text-[#1F1B1A] block truncate">
                      {item.serviceName}
                    </span>
                    <span className="text-[11px] text-[#6E6560] block tabular-nums">
                      {item.date} · {item.startTime} · <span className="font-mono">{item.trackingCode}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {loading && (
          <div className="py-10 text-center text-sm text-[#6E6560]">
            Consultando tu reserva en tiempo real...
          </div>
        )}

        {notFound && !loading && (
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800">
            No encontramos una reserva con ese código privado. Verifica que esté completo e inténtalo nuevamente.
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800">
            {errorMsg}
          </div>
        )}

        {feedbackMsg && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedbackMsg}</span>
          </div>
        )}

        {booking && !loading && (
          <div className="space-y-6">
            {/* Header summary */}
            <div className="bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[#6E6560]">
                    Hola, {booking.clientFirstName} · Código{' '}
                    <span className="font-mono text-[#1F1B1A]">{booking.trackingCode}</span>
                  </p>
                  <h4 className="font-editorial text-xl font-semibold text-[#1F1B1A] mt-0.5">
                    {booking.serviceName}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={copyTrackingLink}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg text-[#1F1B1A] hover:border-[#9D5C63] transition-colors whitespace-nowrap shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copied ? 'Enlace copiado' : 'Copiar enlace privado'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#E8E2DC] text-sm">
                <div>
                  <span className="block text-xs text-[#6E6560]">Fecha y horario</span>
                  <span className="font-medium text-[#1F1B1A] capitalize">
                    {formatDateEs(booking.date)}
                  </span>
                  <span className="block text-xs text-[#6E6560] tabular-nums mt-0.5">
                    {formatTime12h(booking.startMinutes)} – {formatTime12h(booking.startMinutes + booking.serviceDurationMinutes)} · {formatDurationEs(booking.serviceDurationMinutes)}
                  </span>
                </div>

                <div>
                  <span className="block text-xs text-[#6E6560] mb-1">Estado de la cita</span>
                  <AppointmentStatusTag status={booking.appointmentStatus} />
                </div>

                <div>
                  <span className="block text-xs text-[#6E6560] mb-1">Estado del pago</span>
                  <PaymentStatusTag status={booking.paymentStatus} />
                </div>
              </div>

              <a
                href={buildGoogleMapsUrl(settings.googleMapsUrl, settings.address)}
                target="_blank"
                rel="noreferrer"
                className="group flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E8E2DC] hover:border-[#9D5C63] rounded-lg px-4 py-3 transition-colors"
              >
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-[#9D5C63] shrink-0 mt-0.5" />
                  <div>
                    <span className="block text-[11px] text-[#6E6560]">Ubicación del estudio</span>
                    <span className="text-xs sm:text-sm font-medium text-[#1F1B1A]">
                      {settings.address}
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9D5C63] group-hover:underline whitespace-nowrap">
                  <span>Abrir en Google Maps · Cómo llegar</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </span>
              </a>

              {booking.statusNote && (
                <p className="text-sm text-[#1F1B1A] bg-white border border-[#E8E2DC] rounded-lg px-4 py-2.5">
                  {booking.statusNote}
                </p>
              )}

              {booking.appointmentStatus === 'pendiente_anticipo' &&
                booking.holdExpiresAtMs && (
                  <div className="flex items-center gap-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 tabular-nums">
                    <Clock className="w-4 h-4 shrink-0" />
                    {holdRemainingMs > 0 ? (
                      <span>
                        Tu horario está reservado temporalmente. Tiempo restante para enviar el comprobante:{' '}
                        <strong>
                          {String(holdMins).padStart(2, '0')}:{String(holdSecs).padStart(2, '0')}
                        </strong>
                      </span>
                    ) : (
                      <span>
                        El plazo temporal para realizar el anticipo finalizó. Verifica si el horario sigue disponible.
                      </span>
                    )}
                  </div>
                )}

              {/* Locked-in service value & optional payment balance */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#E8E2DC] text-sm tabular-nums">
                <div>
                  <span className="block text-xs text-[#6E6560]">Valor del servicio</span>
                  <span className="font-semibold text-[#1F1B1A]">
                    {formatCOP(booking.servicePrice)}
                  </span>
                </div>
                {(showPaymentSection || booking.paidAmount > 0) && (
                  <>
                    <div>
                      <span className="block text-xs text-[#6E6560]">Abonado confirmado</span>
                      <span className="font-semibold text-emerald-700">
                        {formatCOP(booking.paidAmount)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs text-[#6E6560]">Saldo pendiente</span>
                      <span className="font-semibold text-[#1F1B1A]">
                        {formatCOP(booking.balanceDue)}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Payment instructions & Receipt upload */}
            {showPaymentSection && (
              <div className="border border-[#E8E2DC] rounded-xl p-5 space-y-5">
                <div>
                  <h5 className="font-semibold text-base text-[#1F1B1A]">
                    {booking.depositType === 'anticipo_obligatorio'
                      ? `Datos para realizar tu anticipo (${formatCOP(booking.depositRequiredAmount)})`
                      : `Anticipo opcional (${formatCOP(booking.depositRequiredAmount)} sugerido)`}
                  </h5>
                  <p className="text-xs text-[#6E6560] mt-1">
                    {paymentSettings.paymentInstructions}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg p-4">
                  <div>
                    <span className="text-xs text-[#6E6560] block">Titular de la cuenta</span>
                    <span className="font-medium text-[#1F1B1A]">
                      {paymentSettings.accountHolder}
                    </span>
                  </div>
                  {paymentSettings.nequiNumber && (
                    <div>
                      <span className="text-xs text-[#6E6560] block">Nequi</span>
                      <span className="font-mono font-medium text-[#1F1B1A]">
                        {paymentSettings.nequiNumber}
                      </span>
                    </div>
                  )}
                  {paymentSettings.daviplataNumber && (
                    <div>
                      <span className="text-xs text-[#6E6560] block">Daviplata</span>
                      <span className="font-mono font-medium text-[#1F1B1A]">
                        {paymentSettings.daviplataNumber}
                      </span>
                    </div>
                  )}
                  {paymentSettings.bankName && (
                    <div>
                      <span className="text-xs text-[#6E6560] block">
                        {paymentSettings.bankName} · {paymentSettings.accountType}
                      </span>
                      <span className="font-mono font-medium text-[#1F1B1A]">
                        {paymentSettings.accountNumber}
                      </span>
                    </div>
                  )}
                </div>

                {booking.paymentStatus !== 'anticipo_confirmado' &&
                  booking.paymentStatus !== 'pagado_completamente' && (
                    <form onSubmit={handleSendReceipt} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-[#6E6560] mb-1">
                            Medio utilizado
                          </label>
                          <select
                            value={method}
                            onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                            className="w-full px-3 py-2 text-sm bg-white border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
                          >
                            {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                              <option key={m} value={m}>
                                {PAYMENT_METHOD_LABELS[m]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#6E6560] mb-1">
                            Valor transferido (COP)
                          </label>
                          <input
                            type="number"
                            min={1000}
                            value={amountInput}
                            onChange={(e) => setAmountInput(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-white border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63] tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#6E6560] mb-1">
                            Número de referencia
                          </label>
                          <input
                            type="text"
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                            placeholder="Opcional si subes foto"
                            className="w-full px-3 py-2 text-sm bg-white border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4">
                        <label className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg cursor-pointer hover:border-[#9D5C63] transition-colors">
                          <Upload className="w-4 h-4 text-[#9D5C63]" />
                          <span>
                            {receiptPreview ? 'Cambiar imagen del comprobante' : 'Adjuntar comprobante (foto)'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleFileChange}
                            className="sr-only"
                          />
                        </label>

                        <button
                          type="submit"
                          disabled={submittingReceipt}
                          className="px-5 py-2 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                        >
                          {submittingReceipt ? 'Enviando...' : 'Enviar comprobante para verificación'}
                        </button>
                      </div>

                      {receiptPreview && (
                        <div className="mt-2">
                          <img
                            src={receiptPreview}
                            alt="Vista previa del comprobante"
                            className="max-h-48 rounded-lg border border-[#E8E2DC]"
                          />
                        </div>
                      )}
                    </form>
                  )}
              </div>
            )}

            {/* Client actions: WhatsApp + Cancel */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <a
                href={buildWhatsAppUrl(
                  settings.whatsappNumber,
                  `Hola ${settings.businessName}, te escribo sobre mi reserva (${booking.trackingCode}) para ${booking.serviceName} el ${booking.date} a las ${formatTime12h(booking.startMinutes)}.`
                )}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#3A3331] transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-4 h-4" />
                Escribir por WhatsApp
              </a>

              {canModify && !confirmCancelOpen && (
                <button
                  type="button"
                  onClick={() => setConfirmCancelOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <XCircle className="w-4 h-4" />
                  Cancelar reserva
                </button>
              )}
            </div>

            {confirmCancelOpen && (
              <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
                <p className="text-sm text-rose-900">
                  ¿Confirmas que deseas cancelar esta reserva? El horario se liberará inmediatamente.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmCancelOpen(false)}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg text-[#1F1B1A]"
                  >
                    Mantener cita
                  </button>
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={handleCancelBooking}
                    className="px-3 py-1.5 text-xs font-medium bg-rose-700 text-white rounded-lg hover:bg-rose-800 disabled:opacity-60"
                  >
                    {cancelling ? 'Cancelando...' : 'Sí, cancelar cita'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* WhatsApp Verification Portal for Client History & Profile Updates */}
      <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 sm:p-8 space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-[#9D5C63]">
            <ShieldCheck className="w-4 h-4" />
            <span>Privacidad protegida · Acceso temporal por WhatsApp</span>
          </div>
          <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
            Consultar mi historial o actualizar mi nombre
          </h3>
          <p className="text-xs sm:text-sm text-[#6E6560] leading-relaxed">
            Para proteger tu privacidad, nadie puede ver tus citas ni modificar tu perfil ingresando solo tu celular. Solicita un enlace temporal y confírmalo por WhatsApp con Andrea Rojas.
          </p>
        </div>

        {wvError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
            {wvError}
          </div>
        )}

        {!wvData ? (
          <form onSubmit={handleRequestWhatsAppVerification} className="flex flex-col sm:flex-row gap-3">
            <input
              type="tel"
              required
              minLength={7}
              value={wvPhone}
              onChange={(e) => setWvPhone(e.target.value)}
              placeholder="Ingresa tu número de celular registrado"
              className="flex-1 px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63] font-mono"
            />
            <button
              type="submit"
              disabled={wvCreating}
              className="px-5 py-2.5 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {wvCreating ? 'Generando enlace...' : 'Solicitar verificación por WhatsApp'}
            </button>
          </form>
        ) : !wvActive || wvData.status === 'expirado' ? (
          <div className="p-4 bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#6E6560]">
              Este enlace temporal de verificación expiró. Solicita uno nuevo cuando lo necesites.
            </span>
            <button
              type="button"
              onClick={() => {
                setWvToken('');
                setWvData(null);
                setWvError('');
              }}
              className="px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg"
            >
              Solicitar nuevo enlace
            </button>
          </div>
        ) : wvData.status === 'pendiente' ? (
          <div className="p-5 bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-semibold text-[#1F1B1A] block">
                  Solicitud temporal creada · Expira en {wvRemainingMins} min
                </span>
                <span className="text-xs text-[#6E6560] font-mono block mt-0.5">
                  Enlace: {wvVerifyUrl}
                </span>
              </div>
              <a
                href={buildWhatsAppUrl(
                  settings.whatsappNumber,
                  `Hola ${settings.professionalName}, por favor aprueba mi enlace temporal de verificación (${wvData.token}) para consultar mi historial en Beauty Agenda.`
                )}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-4 h-4" />
                Confirmar por WhatsApp con el estudio
              </a>
            </div>
            <p className="text-xs text-[#6E6560]">
              Esta pantalla se actualizará automáticamente apenas la profesional confirme tu solicitud.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm text-emerald-900 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Identidad verificada{wvData.clientName ? ` · ${wvData.clientName}` : ''} (acceso temporal válido por {wvRemainingMins} min)
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWvToken('');
                  setWvData(null);
                }}
                className="text-xs text-emerald-900 underline"
              >
                Cerrar acceso temporal
              </button>
            </div>

            {wvData.clientId && (
              <form
                onSubmit={handleUpdateVerifiedName}
                className="p-4 bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl space-y-3"
              >
                <label className="block text-xs font-medium text-[#1F1B1A]">
                  Actualizar mi nombre completo en el perfil
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={wvNameInput}
                    onChange={(e) => setWvNameInput(e.target.value)}
                    placeholder="Tu nombre completo"
                    className="flex-1 px-3.5 py-2 text-sm bg-white border border-[#E8E2DC] rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={wvSavingName}
                    className="px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {wvSavingName ? 'Guardando...' : 'Actualizar nombre'}
                  </button>
                </div>
                {wvNameFeedback && (
                  <p className="text-xs text-emerald-700">{wvNameFeedback}</p>
                )}
              </form>
            )}

            <div className="space-y-4">
              <div>
                <h4 className="text-sm font-semibold text-[#1F1B1A] mb-2">
                  Próximas reservas ({wvUpcoming.length})
                </h4>
                {wvUpcoming.length === 0 ? (
                  <p className="text-xs text-[#6E6560]">No tienes próximas reservas activas.</p>
                ) : (
                  <div className="divide-y divide-[#E8E2DC] border border-[#E8E2DC] rounded-lg">
                    {wvUpcoming.map((apt) => (
                      <button
                        key={apt.id}
                        type="button"
                        onClick={() => {
                          setCodeInput(apt.trackingCode);
                          setActiveCode(apt.trackingCode);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="w-full text-left p-3.5 hover:bg-[#FAF8F6] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <span className="text-sm font-medium text-[#1F1B1A] block">
                            {apt.serviceName}
                          </span>
                          <span className="text-xs text-[#6E6560] tabular-nums">
                            {apt.date} · {apt.startTime}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <AppointmentStatusTag status={apt.appointmentStatus} />
                          <PaymentStatusTag status={apt.paymentStatus} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-sm font-semibold text-[#1F1B1A] mb-2">
                  Historial de citas ({wvPast.length})
                </h4>
                {wvPast.length === 0 ? (
                  <p className="text-xs text-[#6E6560]">Sin historial de citas anteriores.</p>
                ) : (
                  <div className="divide-y divide-[#E8E2DC] border border-[#E8E2DC] rounded-lg">
                    {wvPast.map((apt) => (
                      <button
                        key={apt.id}
                        type="button"
                        onClick={() => {
                          setCodeInput(apt.trackingCode);
                          setActiveCode(apt.trackingCode);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="w-full text-left p-3.5 hover:bg-[#FAF8F6] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <span className="text-sm font-medium text-[#1F1B1A] block">
                            {apt.serviceName}
                          </span>
                          <span className="text-xs text-[#6E6560] tabular-nums">
                            {apt.date} · {apt.startTime}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <AppointmentStatusTag status={apt.appointmentStatus} />
                          <PaymentStatusTag status={apt.paymentStatus} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
