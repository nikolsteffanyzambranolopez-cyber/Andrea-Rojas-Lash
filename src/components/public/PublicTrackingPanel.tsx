import React, { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import {
  cancelClientBooking,
  createWhatsAppVerificationRequest,
  submitWhatsAppProfileNameUpdate,
} from '../../services/bookingEngine';
import type {
  BusinessPublicSettings,
  PublicBooking,
  WhatsAppVerification,
} from '../../types/beautyAgenda';
import {
  buildGoogleMapsUrl,
  buildPublicAppUrl,
  buildWhatsAppUrl,
  formatCOP,
  formatDateEs,
  formatDurationEs,
  formatTime12h,
  todayDateStr,
} from '../../utils/formatters';
import { AppointmentStatusTag } from '../StatusLabel';

interface PublicTrackingPanelProps {
  initialCode?: string;
  initialVerificationToken?: string;
  settings: BusinessPublicSettings;
  onClose?: () => void;
}

export function PublicTrackingPanel({
  initialCode = '',
  initialVerificationToken = '',
  settings,
  onClose,
}: PublicTrackingPanelProps) {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [activeCode, setActiveCode] = useState(initialCode);
  const [booking, setBooking] = useState<PublicBooking | null>(null);
  const [loading, setLoading] = useState(Boolean(initialCode));
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);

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
    const timer = setInterval(() => setNowMs(Date.now()), 10000);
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
          setBooking(snap.data() as PublicBooking);
          setNotFound(false);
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

  const handleCancelBooking = async () => {
    if (!booking) return;
    setCancelling(true);
    setErrorMsg('');
    try {
      await cancelClientBooking(booking, 'Cancelada por la clienta desde enlace privado.');
      setConfirmCancelOpen(false);
      setFeedbackMsg('Tu reserva fue cancelada y el horario quedó liberado en la agenda.');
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
              Ingresa tu código privado para ver el estado de tu cita en tiempo real o cancelarla si lo necesitas.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-[#6E6560] border border-[#E8E2DC] rounded-lg hover:text-[#1F1B1A] transition-colors whitespace-nowrap shrink-0"
            >
              Volver a la agenda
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
                  <span className="block text-xs text-[#6E6560]">Valor del servicio</span>
                  <span className="font-semibold text-[#1F1B1A] tabular-nums">
                    {formatCOP(booking.servicePrice)}
                  </span>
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
            </div>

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
              <div className="min-w-0">
                <span className="text-xs font-semibold text-[#1F1B1A] block">
                  Solicitud temporal creada · Expira en {wvRemainingMins} min
                </span>
                <span className="text-xs text-[#6E6560] font-mono block mt-0.5 break-all">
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
                        <AppointmentStatusTag status={apt.appointmentStatus} />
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
                        <AppointmentStatusTag status={apt.appointmentStatus} />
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
