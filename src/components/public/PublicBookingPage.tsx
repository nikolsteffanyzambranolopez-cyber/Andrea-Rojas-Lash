import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Instagram,
  MapPin,
  MessageCircle,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  computeGeneralSlotsForDate,
  doesServiceFitAtSlot,
  getDayScheduleForDate,
} from '../../services/availabilityEngine';
import {
  createOnlineBooking,
  lookupClientPhoneIndex,
} from '../../services/bookingEngine';
import type {
  BusinessPublicSettings,
  BusySlot,
  ServiceItem,
} from '../../types/beautyAgenda';
import {
  addDaysToDateStr,
  buildGoogleMapsUrl,
  buildPublicAppUrl,
  buildWhatsAppUrl,
  formatCOP,
  formatDateEs,
  formatDurationEs,
  formatShortDateEs,
  formatTime12h,
  getMondayOfWeek,
  getWeekMonToSatDates,
  todayDateStr,
} from '../../utils/formatters';
import { PWAInstallButton } from '../PWAInstallButton';
import { StudioImage } from '../StudioImage';
import { PublicTrackingPanel } from './PublicTrackingPanel';

interface PublicBookingPageProps {
  settings: BusinessPublicSettings;
  services: ServiceItem[];
  busySlots: BusySlot[];
  servicesSeededInDb?: boolean;
  publicAuthError?: string;
  initialTrackingCode?: string;
  initialVerificationToken?: string;
  initialShowTracking?: boolean;
  onBackToWelcome: () => void;
  onOpenAdminLogin: () => void;
}

const WEEKDAYS_MON_SAT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function PublicBookingPage({
  settings,
  services,
  busySlots,
  servicesSeededInDb = true,
  publicAuthError,
  initialTrackingCode = '',
  initialVerificationToken = '',
  initialShowTracking = false,
  onBackToWelcome,
  onOpenAdminLogin,
}: PublicBookingPageProps) {
  const activeServices = useMemo(
    () =>
      services
        .filter((s) => s.active)
        .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)),
    [services]
  );

  const [viewMode, setViewMode] = useState<'booking' | 'tracking'>(
    initialTrackingCode || initialVerificationToken || initialShowTracking
      ? 'tracking'
      : 'booking'
  );
  const [trackingCodeToView, setTrackingCodeToView] = useState(initialTrackingCode);

  useEffect(() => {
    if (initialShowTracking) {
      setViewMode('tracking');
    }
  }, [initialShowTracking]);

  const today = todayDateStr();
  const currentMonday = getMondayOfWeek(today);

  // Simplified 4-step public booking wizard (+ confirmation screen step 5):
  // Step 1: Nombre completo y número de celular
  // Step 2: Agenda semanal de Andrea Rojas (Lunes a Sábado: Disponible vs Ocupado sin datos privados)
  // Step 3: Elegir servicio del catálogo (foto, nombre, descripción, precio y duración) validando cupo real
  // Step 4: Resumen de la reserva y confirmación
  // Step 5: Solicitud confirmada y enlace privado
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [identityStatus, setIdentityStatus] = useState<
    'idle' | 'checking' | 'new' | 'existing'
  >('idle');
  const [identityError, setIdentityError] = useState('');

  const [weekMonday, setWeekMonday] = useState<string>(currentMonday);
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [mobileDayDate, setMobileDayDate] = useState<string>(today);
  const [selectedStartMinutes, setSelectedStartMinutes] = useState<number | null>(null);
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [preselectedServiceId, setPreselectedServiceId] = useState<string>('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [createdResult, setCreatedResult] = useState<{
    appointmentId: string;
    trackingCode: string;
    isNewClient: boolean;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const wizardRef = useRef<HTMLDivElement>(null);

  const selectedService = useMemo(
    () => activeServices.find((s) => s.id === selectedServiceId) || null,
    [activeServices, selectedServiceId]
  );

  const preselectedService = useMemo(
    () => activeServices.find((s) => s.id === preselectedServiceId) || null,
    [activeServices, preselectedServiceId]
  );

  // Compute Monday–Saturday schedule columns for the selected week (zero client PII)
  const weekDays = useMemo(() => {
    return getWeekMonToSatDates(weekMonday).map((dateStr, idx) => {
      const dayCfg = getDayScheduleForDate(dateStr, settings);
      const dayNum = Number.parseInt(dateStr.slice(8, 10), 10);
      const isPast = dateStr < today;
      const general =
        !isPast && dayCfg.enabled
          ? computeGeneralSlotsForDate({
              date: dateStr,
              settings,
              busySlots,
              minDurationMinutes: 30,
              stepMinutes: 30,
            })
          : { dayEnabled: false, dayNote: isPast ? 'Pasado' : dayCfg.note, slots: [] };

      return {
        dateStr,
        dayNum,
        weekday: WEEKDAYS_MON_SAT[idx],
        shortLabel: formatShortDateEs(dateStr),
        isPast,
        enabled: !isPast && general.dayEnabled,
        note: isPast ? 'Pasado' : general.dayNote || dayCfg.note,
        slots: general.slots,
        availableCount: general.slots.filter((s) => s.available).length,
      };
    });
  }, [weekMonday, settings, busySlots, today]);

  // Keep mobile day selector focused on a valid active day of the displayed week
  useEffect(() => {
    const stillInWeek = weekDays.some((d) => d.dateStr === mobileDayDate);
    if (stillInWeek) return;
    const firstEnabled =
      weekDays.find((d) => d.dateStr === today && d.enabled) ||
      weekDays.find((d) => d.enabled) ||
      weekDays[0];
    if (firstEnabled) {
      setMobileDayDate(firstEnabled.dateStr);
    }
  }, [weekDays, mobileDayDate, today]);

  const activeMobileDay = useMemo(
    () => weekDays.find((d) => d.dateStr === mobileDayDate) || weekDays[0],
    [weekDays, mobileDayDate]
  );

  const weekStartLabel = formatShortDateEs(weekDays[0]?.dateStr || weekMonday);
  const weekEndLabel = formatShortDateEs(weekDays[weekDays.length - 1]?.dateStr || weekMonday);

  // Live slot compatibility check for Step 4 summary
  const selectedSlotFit = useMemo(() => {
    if (!selectedService || selectedStartMinutes === null) return null;
    return doesServiceFitAtSlot({
      date: selectedDate,
      startMinutes: selectedStartMinutes,
      service: selectedService,
      settings,
      busySlots,
    });
  }, [selectedDate, selectedStartMinutes, selectedService, settings, busySlots]);

  const scrollToWizard = () => {
    setViewMode('booking');
    setTimeout(() => {
      wizardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleSelectServiceFromCatalog = (serviceId: string) => {
    setPreselectedServiceId(serviceId);
    setBookingError('');
    if (
      (identityStatus === 'new' || identityStatus === 'existing') &&
      selectedStartMinutes !== null
    ) {
      setSelectedServiceId(serviceId);
      setStep(3);
    } else if (identityStatus === 'new' || identityStatus === 'existing') {
      setStep(2);
    } else {
      setStep(1);
    }
    scrollToWizard();
  };

  const handleIdentitySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIdentityError('');
    setBookingError('');

    const trimmedName = clientName.trim();
    if (trimmedName.length < 2) {
      setIdentityError('Por favor ingresa tu nombre completo (mínimo 2 caracteres).');
      return;
    }

    setIdentityStatus('checking');
    try {
      const res = await lookupClientPhoneIndex(clientPhone);
      if (!res.valid) {
        setIdentityStatus('idle');
        setIdentityError('Ingresa un número de celular válido (entre 7 y 15 dígitos).');
        return;
      }

      // Recognize returning phone automatically without creating duplicate client profiles
      setIdentityStatus(res.exists ? 'existing' : 'new');
      setStep(2);
    } catch {
      setIdentityStatus('idle');
      setIdentityError('No pudimos verificar tus datos en este momento. Intenta de nuevo.');
    }
  };

  const handleSelectTimeSlot = (dateStr: string, startMinutes: number) => {
    setSelectedDate(dateStr);
    setSelectedStartMinutes(startMinutes);
    setBookingError('');
    setStep(3);
  };

  const handleConfirmBooking = async () => {
    if (!selectedService || selectedStartMinutes === null) return;
    if (!servicesSeededInDb) {
      setBookingError(
        'La agenda está esperando la activación inicial de Andrea Rojas. Inicia sesión una vez en el Panel profesional para activar los servicios.'
      );
      return;
    }

    const fit = doesServiceFitAtSlot({
      date: selectedDate,
      startMinutes: selectedStartMinutes,
      service: selectedService,
      settings,
      busySlots,
    });
    if (!fit.fits) {
      setBookingError(
        fit.reason || 'Este horario ya no está disponible. Elige otro horario en la agenda semanal.'
      );
      return;
    }

    setSubmitting(true);
    setBookingError('');
    try {
      const res = await createOnlineBooking({
        service: selectedService,
        settings,
        date: selectedDate,
        startMinutes: selectedStartMinutes,
        clientName: identityStatus === 'existing' ? '' : clientName,
        clientPhone,
        notes,
      });

      try {
        const prev = JSON.parse(localStorage.getItem('beauty_agenda_client_bookings') || '[]');
        const list = Array.isArray(prev) ? prev : [];
        const nextEntry = {
          trackingCode: res.trackingCode,
          serviceName: selectedService.name,
          date: selectedDate,
          startTime: formatTime12h(selectedStartMinutes),
        };
        const deduped = [
          nextEntry,
          ...list.filter(
            (item: { trackingCode?: string }) => item.trackingCode !== res.trackingCode
          ),
        ].slice(0, 10);
        localStorage.setItem('beauty_agenda_client_bookings', JSON.stringify(deduped));
      } catch {
        // Ignore localStorage quota failures
      }

      setCreatedResult(res);
      setTrackingCodeToView(res.trackingCode);
      setStep(5);
    } catch (err) {
      if (err instanceof Error && err.message === 'SLOT_UNAVAILABLE') {
        setBookingError(
          'Este horario acaba de ser reservado por otra clienta. Elige otro horario disponible en la agenda semanal.'
        );
      } else if (err instanceof Error && err.message === 'CLIENT_NAME_REQUIRED') {
        setStep(1);
        setIdentityError('Ingresa tu nombre completo para registrar tu perfil.');
      } else if (err instanceof Error && err.message === 'INVALID_PHONE') {
        setStep(1);
        setIdentityError('Verifica que tu número de celular tenga entre 7 y 15 dígitos.');
      } else {
        setBookingError(
          err instanceof Error ? err.message : 'No se pudo procesar tu solicitud. Intenta nuevamente.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const privateShareLink = createdResult
    ? buildPublicAppUrl({ reserva: createdResult.trackingCode })
    : '';

  const directWhatsAppHref = buildWhatsAppUrl(settings.whatsappNumber);
  const mapsUrl = buildGoogleMapsUrl(settings.googleMapsUrl, settings.address);

  return (
    <div className="min-h-screen bg-[#FAF8F6] text-[#1F1B1A]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF8F6]/95 backdrop-blur-sm border-b border-[#E8E2DC]">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToWelcome}
            className="font-editorial text-2xl font-semibold tracking-tight text-[#1F1B1A] whitespace-nowrap shrink-0 text-left"
          >
            Andrea Rojas
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#6E6560]">
            <button
              type="button"
              onClick={onBackToWelcome}
              className="hover:text-[#1F1B1A] transition-colors whitespace-nowrap shrink-0"
            >
              Inicio
            </button>
            <a
              href="#reservar"
              onClick={(e) => {
                e.preventDefault();
                scrollToWizard();
              }}
              className="hover:text-[#1F1B1A] transition-colors whitespace-nowrap shrink-0"
            >
              Agenda semanal
            </a>
            <a
              href="#servicios"
              onClick={() => setViewMode('booking')}
              className="hover:text-[#1F1B1A] transition-colors whitespace-nowrap shrink-0"
            >
              Servicios
            </a>
            <button
              type="button"
              onClick={() => setViewMode('tracking')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'tracking' ? 'text-[#9D5C63] font-semibold' : 'hover:text-[#1F1B1A]'
              }`}
            >
              Mi reserva
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setViewMode(viewMode === 'tracking' ? 'booking' : 'tracking')}
              className="md:hidden px-3 py-2 text-xs font-medium border border-[#E8E2DC] rounded-lg text-[#6E6560]"
            >
              {viewMode === 'tracking' ? 'Agendar' : 'Mi reserva'}
            </button>
            <button
              type="button"
              onClick={scrollToWizard}
              className="px-4 py-2 text-xs sm:text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] transition-colors whitespace-nowrap shrink-0"
            >
              Solicitar cita
            </button>
          </div>
        </div>
      </header>

      {publicAuthError && (
        <div className="max-w-6xl mx-auto px-4 sm:px-8 pt-6">
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-900">
            {publicAuthError}
          </div>
        </div>
      )}

      {viewMode === 'tracking' ? (
        <main className="max-w-4xl mx-auto px-4 sm:px-8 py-10">
          <PublicTrackingPanel
            initialCode={trackingCodeToView}
            initialVerificationToken={initialVerificationToken}
            settings={settings}
            onClose={() => setViewMode('booking')}
          />
        </main>
      ) : (
        <main>
          {/* Hero Section */}
          <section id="inicio" className="max-w-6xl mx-auto px-4 sm:px-8 pt-8 sm:pt-10 pb-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-between bg-white border border-[#E8E2DC] rounded-xl p-6 sm:p-10">
                <div className="space-y-5">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full overflow-hidden border border-[#E8E2DC] shrink-0">
                      <StudioImage
                        src={settings.avatarUrl}
                        alt={settings.professionalName}
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <div className="text-xs text-[#6E6560]">
                      <span className="block font-medium text-[#1F1B1A]">
                        {settings.professionalName}
                      </span>
                      <span>{settings.tagline}</span>
                    </div>
                  </div>

                  <h1 className="font-editorial text-4xl sm:text-5xl font-semibold tracking-tight text-[#1F1B1A] leading-[1.08]">
                    Tus pestañas, tu mejor versión
                  </h1>

                  <p className="text-sm sm:text-base text-[#6E6560] leading-relaxed max-w-xl">
                    {settings.description}
                  </p>
                </div>

                <div className="pt-7 mt-7 border-t border-[#E8E2DC] flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={scrollToWizard}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] transition-colors whitespace-nowrap shrink-0"
                  >
                    Agendar mi cita
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <a
                    href={directWhatsAppHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-white border border-[#E8E2DC] text-[#1F1B1A] rounded-lg hover:border-[#9D5C63] transition-colors whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="w-4 h-4 text-[#9D5C63]" />
                    WhatsApp +57 321 527 8069
                  </a>

                  <button
                    type="button"
                    onClick={() => setViewMode('tracking')}
                    className="px-3 py-2.5 text-sm font-medium text-[#6E6560] hover:text-[#1F1B1A] underline underline-offset-4 whitespace-nowrap shrink-0"
                  >
                    Consultar mi reserva
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 rounded-xl overflow-hidden border border-[#E8E2DC] min-h-[260px] lg:min-h-[400px]">
                <StudioImage
                  src={settings.coverUrl}
                  alt={settings.businessName}
                  className="w-full h-full object-cover"
                  fallbackTitle={settings.businessName}
                />
              </div>
            </div>

            {/* Essentials strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="group bg-white border border-[#E8E2DC] hover:border-[#9D5C63] rounded-xl p-4 transition-colors block"
              >
                <span className="text-xs text-[#6E6560] block">Ubicación del estudio</span>
                <span className="text-sm font-medium text-[#1F1B1A] mt-1 flex items-start gap-1.5">
                  <MapPin className="w-4 h-4 text-[#9D5C63] shrink-0 mt-0.5" />
                  <span>{settings.address}</span>
                </span>
                <span className="text-xs font-medium text-[#9D5C63] group-hover:underline inline-flex items-center gap-1 mt-1.5">
                  <span>Abrir en Google Maps · Cómo llegar</span>
                  <ExternalLink className="w-3 h-3" />
                </span>
              </a>
              <div className="bg-white border border-[#E8E2DC] rounded-xl p-4">
                <span className="text-xs text-[#6E6560] block">Horarios habituales</span>
                <span className="text-sm font-medium text-[#1F1B1A] mt-1 block">
                  Lun – Vie · 9:00 a. m. a 6:30 p. m.
                </span>
                <span className="text-xs text-[#6E6560] mt-0.5 block">
                  Sáb · 9:00 a. m. a 4:00 p. m.
                </span>
              </div>
              <div className="bg-white border border-[#E8E2DC] rounded-xl p-4">
                <span className="text-xs text-[#6E6560] block">WhatsApp directo</span>
                <a
                  href={directWhatsAppHref}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-medium text-[#1F1B1A] hover:text-[#9D5C63] mt-1 block font-mono"
                >
                  +57 321 527 8069
                </a>
                {settings.instagramHandle && (
                  <span className="text-xs text-[#6E6560] mt-0.5 flex items-center gap-1">
                    <Instagram className="w-3.5 h-3.5 text-[#9D5C63]" />
                    {settings.instagramHandle}
                  </span>
                )}
              </div>
              <div className="bg-white border border-[#E8E2DC] rounded-xl p-4">
                <span className="text-xs text-[#6E6560] block">Reserva en línea</span>
                <span className="text-sm font-medium text-[#1F1B1A] mt-1 block">
                  Sin contraseñas ni registro
                </span>
                <span className="text-xs text-[#6E6560] mt-0.5 block">
                  Elige tu horario en segundos
                </span>
              </div>
            </div>
          </section>

          {/* 4-Step Simplified Interactive Booking Wizard */}
          <section
            id="reservar"
            ref={wizardRef}
            className="max-w-6xl mx-auto px-4 sm:px-8 py-10 border-t border-[#E8E2DC]"
          >
            <div className="bg-white border border-[#E8E2DC] rounded-xl p-5 sm:p-9 space-y-7">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E2DC] pb-5">
                <div>
                  <h2 className="font-editorial text-3xl font-semibold text-[#1F1B1A]">
                    Agenda tu cita con Andrea Rojas
                  </h2>
                  <p className="text-sm text-[#6E6560] mt-1">
                    Ingresa tus datos, elige tu horario en la agenda semanal y selecciona tu servicio.
                  </p>
                </div>

                {/* 4-step indicator */}
                <div className="flex items-center gap-1.5 text-xs font-medium tabular-nums">
                  {[
                    { n: 1 as const, label: 'Tus datos' },
                    { n: 2 as const, label: 'Horario' },
                    { n: 3 as const, label: 'Servicio' },
                    { n: 4 as const, label: 'Confirmar' },
                  ].map((item) => {
                    const isDone = step > item.n;
                    const isActive = step === item.n;
                    return (
                      <button
                        key={item.n}
                        type="button"
                        disabled={item.n >= step || step === 5}
                        onClick={() => {
                          if (item.n < step && step !== 5) {
                            setStep(item.n);
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1 transition-colors ${
                          isActive
                            ? 'bg-[#9D5C63] text-white border-[#9D5C63]'
                            : isDone
                            ? 'bg-[#F7ECEE] text-[#7E454B] border-[#DFC5C8]'
                            : 'bg-[#FAF8F6] text-[#6E6560] border-[#E8E2DC]'
                        }`}
                      >
                        {isDone ? <Check className="w-3 h-3" /> : <span>{item.n}.</span>}
                        <span className="hidden sm:inline">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {bookingError && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-900 flex flex-wrap items-center justify-between gap-3">
                  <span>{bookingError}</span>
                  {step === 4 && (
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="text-xs font-semibold underline underline-offset-4"
                    >
                      Cambiar horario
                    </button>
                  )}
                </div>
              )}

              {/* STEP 1: NOMBRE COMPLETO Y CELULAR */}
              {step === 1 && (
                <form onSubmit={handleIdentitySubmit} className="space-y-5 max-w-2xl">
                  <div>
                    <h3 className="text-base font-semibold text-[#1F1B1A]">
                      Paso 1. Ingresa tu nombre completo y celular
                    </h3>
                    <p className="text-xs text-[#6E6560] mt-0.5">
                      Si ya eres clienta registrada, reconoceremos tu perfil automáticamente sin crear registros duplicados.
                    </p>
                  </div>

                  {preselectedService && (
                    <div className="p-3 bg-[#F7ECEE]/60 border border-[#DFC5C8] rounded-lg text-xs text-[#7E454B]">
                      Servicio de interés: <strong>{preselectedService.name}</strong> ·{' '}
                      <strong className="tabular-nums">{formatCOP(preselectedService.price)}</strong> (
                      {formatDurationEs(preselectedService.durationMinutes)})
                    </div>
                  )}

                  {identityError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                      {identityError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#6E6560] mb-1">
                        Nombre completo *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={clientName}
                        onChange={(e) => {
                          setClientName(e.target.value);
                          setIdentityError('');
                        }}
                        placeholder="Ej. Valentina Gómez"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#6E6560] mb-1">
                        Número de celular / WhatsApp *
                      </label>
                      <input
                        type="tel"
                        required
                        minLength={7}
                        value={clientPhone}
                        onChange={(e) => {
                          setClientPhone(e.target.value);
                          if (identityStatus !== 'idle') setIdentityStatus('idle');
                          setIdentityError('');
                        }}
                        placeholder="Ej. 321 527 8069"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63] font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={identityStatus === 'checking'}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-60 transition-colors"
                    >
                      {identityStatus === 'checking'
                        ? 'Consultando agenda...'
                        : 'Ver agenda semanal'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              )}

              {/* STEP 2: AGENDA SEMANAL DE ANDREA ROJAS (LUNES A SÁBADO) */}
              {step === 2 && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-[#1F1B1A]">
                        Paso 2. Agenda semanal de Andrea Rojas (Lunes a Sábado)
                      </h3>
                      <p className="text-xs text-[#6E6560] mt-0.5 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-[#9D5C63]" />
                        {identityStatus === 'existing'
                          ? 'Perfil reconocido con este celular (sin duplicados).'
                          : `Hola ${clientName.trim()}, selecciona directamente el horario disponible que prefieras.`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#6E6560] hover:text-[#1F1B1A]"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Cambiar mis datos
                    </button>
                  </div>

                  {/* Week navigation + legend */}
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={weekMonday <= currentMonday}
                        onClick={() => setWeekMonday(addDaysToDateStr(weekMonday, -7))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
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
                            : 'bg-white border-[#E8E2DC] hover:border-[#9D5C63]'
                        }`}
                      >
                        Semana actual
                      </button>
                      <button
                        type="button"
                        onClick={() => setWeekMonday(addDaysToDateStr(weekMonday, 7))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63] whitespace-nowrap"
                      >
                        Semana siguiente
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <span className="font-semibold text-[#1F1B1A] capitalize">
                        Lun {weekStartLabel} – Sáb {weekEndLabel}
                      </span>
                      <div className="flex items-center gap-3 text-[11px] text-[#6E6560]">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-100 border border-emerald-400" />
                          Disponible
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#F3EFEA] border border-[#D8D0C8]" />
                          Ocupado
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Mobile Day Picker + Selected Day Slots */}
                  <div className="lg:hidden space-y-4">
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {weekDays.map((day) => {
                        const active = activeMobileDay?.dateStr === day.dateStr;
                        return (
                          <button
                            key={day.dateStr}
                            type="button"
                            onClick={() => setMobileDayDate(day.dateStr)}
                            className={`p-2.5 rounded-xl border text-center transition-colors ${
                              active
                                ? 'bg-[#9D5C63] text-white border-[#9D5C63]'
                                : !day.enabled
                                ? 'bg-[#F3EFEA] text-[#A89E98] border-[#E8E2DC]'
                                : 'bg-[#FAF8F6] text-[#1F1B1A] border-[#E8E2DC]'
                            }`}
                          >
                            <span className="block text-[11px] opacity-80">{day.weekday}</span>
                            <span className="block text-base font-semibold tabular-nums">
                              {day.dayNum}
                            </span>
                            <span className="block text-[10px] opacity-80 truncate">
                              {day.enabled ? `${day.availableCount} disp.` : day.note}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {activeMobileDay && (
                      <div className="border border-[#E8E2DC] rounded-xl p-4 bg-[#FAF8F6] space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#1F1B1A] capitalize">
                            {formatDateEs(activeMobileDay.dateStr)}
                          </span>
                          <span className="text-xs text-[#6E6560]">
                            {activeMobileDay.enabled
                              ? `${activeMobileDay.availableCount} disponibles`
                              : activeMobileDay.note}
                          </span>
                        </div>

                        {!activeMobileDay.enabled ? (
                          <p className="py-6 text-center text-xs text-[#6E6560]">
                            {activeMobileDay.isPast
                              ? 'Fecha pasada.'
                              : activeMobileDay.note || 'Sin atención este día.'}
                          </p>
                        ) : activeMobileDay.slots.length === 0 ? (
                          <p className="py-6 text-center text-xs text-[#6E6560]">
                            Sin horarios configurados para este día.
                          </p>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            {activeMobileDay.slots.map((slot) => {
                              const isChosen =
                                selectedDate === activeMobileDay.dateStr &&
                                selectedStartMinutes === slot.startMinutes;
                              return (
                                <button
                                  key={slot.startMinutes}
                                  type="button"
                                  disabled={!slot.available}
                                  onClick={() =>
                                    handleSelectTimeSlot(
                                      activeMobileDay.dateStr,
                                      slot.startMinutes
                                    )
                                  }
                                  className={`px-3 py-2.5 rounded-lg border text-left transition-colors tabular-nums ${
                                    !slot.available
                                      ? 'bg-[#F3EFEA] border-[#E8E2DC] text-[#A89E98] cursor-not-allowed'
                                      : isChosen
                                      ? 'bg-[#9D5C63] border-[#9D5C63] text-white'
                                      : 'bg-white border-emerald-200 hover:border-[#9D5C63] text-[#1F1B1A]'
                                  }`}
                                >
                                  <span className="block text-xs font-semibold">
                                    {formatTime12h(slot.startMinutes)}
                                  </span>
                                  <span
                                    className={`block text-[10px] font-medium ${
                                      !slot.available
                                        ? 'text-[#A89E98]'
                                        : isChosen
                                        ? 'text-white/90'
                                        : 'text-emerald-700'
                                    }`}
                                  >
                                    {slot.available ? 'Disponible' : 'Ocupado'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Desktop 6-Column Mon–Sat Weekly Grid */}
                  <div className="hidden lg:grid lg:grid-cols-6 gap-3">
                    {weekDays.map((day) => {
                      const isToday = day.dateStr === today;
                      return (
                        <div
                          key={day.dateStr}
                          className="border border-[#E8E2DC] rounded-xl bg-[#FAF8F6] flex flex-col overflow-hidden"
                        >
                          <div className="px-3 py-2.5 bg-white border-b border-[#E8E2DC] text-center">
                            <span className="block text-[11px] font-medium text-[#6E6560]">
                              {day.weekday} {isToday ? '· Hoy' : ''}
                            </span>
                            <span className="block text-sm font-semibold text-[#1F1B1A] capitalize">
                              {day.shortLabel}
                            </span>
                          </div>

                          <div className="p-2 space-y-1.5 flex-1">
                            {!day.enabled ? (
                              <div className="py-8 px-2 text-center text-[11px] text-[#A89E98]">
                                {day.isPast ? 'Pasado' : day.note || 'Sin atención'}
                              </div>
                            ) : day.slots.length === 0 ? (
                              <div className="py-8 px-2 text-center text-[11px] text-[#A89E98]">
                                Sin horarios
                              </div>
                            ) : (
                              day.slots.map((slot) => {
                                const isChosen =
                                  selectedDate === day.dateStr &&
                                  selectedStartMinutes === slot.startMinutes;
                                return (
                                  <button
                                    key={slot.startMinutes}
                                    type="button"
                                    disabled={!slot.available}
                                    onClick={() =>
                                      handleSelectTimeSlot(day.dateStr, slot.startMinutes)
                                    }
                                    className={`w-full px-2.5 py-2 rounded-lg border text-left transition-colors tabular-nums ${
                                      !slot.available
                                        ? 'bg-[#F3EFEA] border-[#E8E2DC] text-[#A89E98] cursor-not-allowed'
                                        : isChosen
                                        ? 'bg-[#9D5C63] border-[#9D5C63] text-white'
                                        : 'bg-white border-emerald-200 hover:border-[#9D5C63] text-[#1F1B1A]'
                                    }`}
                                  >
                                    <span className="block text-xs font-semibold">
                                      {formatTime12h(slot.startMinutes)}
                                    </span>
                                    <span
                                      className={`block text-[10px] font-medium ${
                                        !slot.available
                                          ? 'text-[#A89E98]'
                                          : isChosen
                                          ? 'text-white/90'
                                          : 'text-emerald-700'
                                      }`}
                                    >
                                      {slot.available ? 'Disponible' : 'Ocupado'}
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
                </div>
              )}

              {/* STEP 3: ELEGIR SERVICIO EN EL CATÁLOGO (CON FOTO, PRECIO Y DURACIÓN) */}
              {step === 3 && selectedStartMinutes !== null && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-[#1F1B1A]">
                        Paso 3. Elige el servicio que deseas para este horario
                      </h3>
                      <p className="text-xs text-[#6E6560] mt-0.5 capitalize">
                        Horario elegido: <strong className="text-[#1F1B1A]">{formatDateEs(selectedDate)}</strong> ·{' '}
                        <strong className="text-[#9D5C63] tabular-nums">
                          {formatTime12h(selectedStartMinutes)}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#6E6560] hover:text-[#1F1B1A]"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Cambiar horario
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {activeServices.map((srv) => {
                      const fit = doesServiceFitAtSlot({
                        date: selectedDate,
                        startMinutes: selectedStartMinutes,
                        service: srv,
                        settings,
                        busySlots,
                      });
                      const isPreselected = preselectedServiceId === srv.id;
                      const isSelected = selectedServiceId === srv.id;

                      return (
                        <article
                          key={srv.id}
                          className={`rounded-xl border flex flex-col overflow-hidden transition-all ${
                            !fit.fits
                              ? 'bg-[#FAF8F6] border-[#E8E2DC] opacity-80'
                              : isSelected || isPreselected
                              ? 'bg-white border-[#9D5C63] ring-1 ring-[#9D5C63]/30'
                              : 'bg-white border-[#E8E2DC] hover:border-[#9D5C63]'
                          }`}
                        >
                          <div className="aspect-[4/3] w-full overflow-hidden bg-[#F3EFEA]">
                            <StudioImage
                              src={srv.imageUrl}
                              alt={srv.name}
                              fallbackTitle={srv.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs text-[#6E6560]">
                                <span>{srv.category || 'Servicio'}</span>
                                <span className="tabular-nums font-medium">
                                  {formatDurationEs(srv.durationMinutes)}
                                </span>
                              </div>
                              <h4 className="text-base font-semibold text-[#1F1B1A] leading-snug">
                                {srv.name}
                              </h4>
                              <p className="text-xs text-[#6E6560] line-clamp-2 leading-relaxed">
                                {srv.description}
                              </p>
                            </div>

                            <div className="pt-3 border-t border-[#E8E2DC] space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <span className="text-[11px] text-[#6E6560] block">Precio</span>
                                  <span className="text-base font-semibold text-[#1F1B1A] tabular-nums">
                                    {formatCOP(srv.price)}
                                  </span>
                                </div>

                                {fit.fits ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedServiceId(srv.id);
                                      setBookingError('');
                                      setStep(4);
                                    }}
                                    className="px-4 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] transition-colors whitespace-nowrap"
                                  >
                                    Elegir servicio
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setStep(2)}
                                    className="px-3 py-2 text-xs font-medium border border-[#E8E2DC] bg-white text-[#6E6560] rounded-lg hover:border-[#9D5C63] hover:text-[#1F1B1A] whitespace-nowrap"
                                  >
                                    Otro horario
                                  </button>
                                )}
                              </div>

                              {fit.fits ? (
                                <p className="text-[11px] text-emerald-700 tabular-nums">
                                  Disponible hasta las {formatTime12h(fit.endMinutes)}
                                </p>
                              ) : (
                                <p className="text-[11px] text-amber-800">
                                  {fit.reason || 'No alcanza el tiempo disponible en este horario.'}
                                </p>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 4: REVISAR RESUMEN Y CONFIRMAR SOLICITUD */}
              {step === 4 && selectedService && selectedStartMinutes !== null && (
                <div className="space-y-6 max-w-3xl">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <h3 className="text-base font-semibold text-[#1F1B1A]">
                      Paso 4. Revisa el resumen de tu reserva
                    </h3>
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#6E6560] hover:text-[#1F1B1A]"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        Cambiar servicio
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="text-xs font-medium text-[#9D5C63] hover:underline"
                      >
                        Cambiar horario
                      </button>
                    </div>
                  </div>

                  {selectedSlotFit && !selectedSlotFit.fits && (
                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                      {selectedSlotFit.reason} Por favor cambia el horario o elige otro servicio.
                    </div>
                  )}

                  <div className="bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="text-xs text-[#6E6560] block">Servicio seleccionado</span>
                      <span className="font-semibold text-[#1F1B1A]">{selectedService.name}</span>
                      <span className="text-sm font-semibold text-[#9D5C63] block mt-0.5 tabular-nums">
                        Valor del servicio: {formatCOP(selectedService.price)}
                      </span>
                      <span className="text-xs text-[#6E6560] block mt-0.5 tabular-nums">
                        Duración estimada: {formatDurationEs(selectedService.durationMinutes)}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-[#6E6560] block">Fecha y horario</span>
                      <span className="font-semibold text-[#1F1B1A] capitalize">
                        {formatDateEs(selectedDate)}
                      </span>
                      <span className="text-xs text-[#6E6560] block mt-0.5 tabular-nums">
                        {formatTime12h(selectedStartMinutes)} –{' '}
                        {formatTime12h(selectedStartMinutes + selectedService.durationMinutes)}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-[#6E6560] block">Clienta</span>
                      <span className="font-medium text-[#1F1B1A]">
                        {clientName.trim()}
                      </span>
                      <span className="text-xs text-[#6E6560] block font-mono">{clientPhone}</span>
                    </div>
                    <div>
                      <span className="text-xs text-[#6E6560] block">Estado inicial</span>
                      <span className="font-semibold text-[#1F1B1A] block">
                        Solicitud pendiente de confirmación
                      </span>
                      <span className="text-xs text-[#6E6560] block mt-0.5">
                        Andrea Rojas confirmará tu cita y recibirás tu código privado de seguimiento.
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#6E6560] mb-1">
                      Observaciones o preferencias para tu cita (opcional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ej. Tengo extensiones previas, ojos sensibles o prefiero curvatura CC"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
                    />
                  </div>

                  <p className="text-xs text-[#6E6560] leading-relaxed">
                    Política de cancelación: {settings.cancellationPolicy}
                  </p>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={submitting || (selectedSlotFit ? !selectedSlotFit.fits : false)}
                      onClick={handleConfirmBooking}
                      className="px-6 py-3 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-50 transition-colors"
                    >
                      {submitting ? 'Confirmando solicitud...' : 'Confirmar solicitud de cita'}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 5: SOLICITUD CONFIRMADA */}
              {step === 5 && createdResult && selectedService && selectedStartMinutes !== null && (
                <div className="space-y-6 max-w-3xl">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 space-y-2">
                    <div className="flex items-center gap-2 text-emerald-900 font-semibold text-base">
                      <CheckCircle2 className="w-5 h-5" />
                      <span>¡Solicitud de cita recibida!</span>
                    </div>
                    <p className="text-sm text-emerald-800 leading-relaxed">
                      Tu espacio para <strong>{selectedService.name}</strong> el{' '}
                      <span className="capitalize">{formatDateEs(selectedDate)}</span> a las{' '}
                      <strong>{formatTime12h(selectedStartMinutes)}</strong> quedó registrado para confirmación de Andrea Rojas.
                    </p>
                  </div>

                  <div className="bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="text-xs text-[#6E6560] block">
                          Tu código privado de seguimiento
                        </span>
                        <span className="font-mono text-lg font-semibold text-[#1F1B1A]">
                          {createdResult.trackingCode}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(privateShareLink);
                          setCopiedLink(true);
                          setTimeout(() => setCopiedLink(false), 2000);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedLink ? 'Enlace copiado' : 'Copiar enlace privado'}
                      </button>
                    </div>
                    <p className="text-xs text-[#6E6560]">
                      Guarda este enlace privado para consultar el estado de tu cita o cancelar si lo necesitas.
                    </p>
                  </div>

                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="group flex flex-wrap items-center justify-between gap-3 bg-[#FAF8F6] border border-[#E8E2DC] hover:border-[#9D5C63] rounded-xl p-4 transition-colors"
                  >
                    <div className="flex items-start gap-2.5">
                      <MapPin className="w-4 h-4 text-[#9D5C63] shrink-0 mt-0.5" />
                      <div>
                        <span className="text-xs text-[#6E6560] block">Dirección del estudio</span>
                        <span className="text-sm font-medium text-[#1F1B1A]">
                          {settings.address}
                        </span>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9D5C63] group-hover:underline">
                      <span>Cómo llegar en Google Maps</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </span>
                  </a>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setTrackingCodeToView(createdResult.trackingCode);
                          setViewMode('tracking');
                        }}
                        className="px-5 py-2.5 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] transition-colors"
                      >
                        Ver estado de mi reserva
                      </button>

                      <a
                        href={buildWhatsAppUrl(
                          settings.whatsappNumber,
                          `Hola Andrea Rojas, acabo de solicitar una cita (${createdResult.trackingCode}) para ${selectedService.name} el ${selectedDate} a las ${formatTime12h(selectedStartMinutes)}. Soy ${clientName.trim()}.`
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#3A3331] transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        Escribir por WhatsApp
                      </a>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setStep(2);
                        setCreatedResult(null);
                        setSelectedStartMinutes(null);
                      }}
                      className="text-xs font-medium text-[#6E6560] hover:text-[#1F1B1A] underline"
                    >
                      Solicitar otra cita
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Service Catalog (Synced Public Prices) */}
          <section id="servicios" className="max-w-6xl mx-auto px-4 sm:px-8 py-12 border-t border-[#E8E2DC]">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
              <div>
                <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#1F1B1A]">
                  Catálogo de servicios y diseños
                </h2>
                <p className="text-sm text-[#6E6560] mt-1">
                  Consulta cada diseño con su fotografía, duración estimada y precio actualizado.
                </p>
              </div>
              <span className="text-xs text-[#6E6560] tabular-nums">
                {activeServices.length} servicios disponibles
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {activeServices.map((srv) => {
                const isSelected = preselectedServiceId === srv.id || selectedServiceId === srv.id;
                return (
                  <article
                    key={srv.id}
                    className={`bg-white rounded-xl border transition-all flex flex-col overflow-hidden ${
                      isSelected
                        ? 'border-[#9D5C63] ring-1 ring-[#9D5C63]/30'
                        : 'border-[#E8E2DC] hover:border-[#CBBFB7]'
                    }`}
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-[#F3EFEA]">
                      <StudioImage
                        src={srv.imageUrl}
                        alt={srv.name}
                        fallbackTitle={srv.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-xs text-[#6E6560]">
                          <span>{srv.category || 'Servicio'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{formatDurationEs(srv.durationMinutes)}</span>
                        </div>
                        <h3 className="text-base font-semibold text-[#1F1B1A] leading-snug">
                          {srv.name}
                        </h3>
                        <p className="text-sm text-[#6E6560] line-clamp-2 leading-relaxed">
                          {srv.description}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-[#E8E2DC] flex items-center justify-between gap-3">
                        <div>
                          <span className="text-[11px] text-[#6E6560] block">Precio</span>
                          <span className="text-base font-semibold text-[#1F1B1A] tabular-nums">
                            {formatCOP(srv.price)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelectServiceFromCatalog(srv.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] transition-colors whitespace-nowrap shrink-0"
                        >
                          <CalendarDays className="w-3.5 h-3.5" />
                          Agendar este servicio
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Policies Section (Sin referencias a pagos/anticipos) */}
          <section id="politicas" className="max-w-6xl mx-auto px-4 sm:px-8 py-12 border-t border-[#E8E2DC]">
            <h2 className="font-editorial text-3xl font-semibold text-[#1F1B1A] mb-6">
              Políticas de atención
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-2">
                <h3 className="text-sm font-semibold text-[#1F1B1A]">Cancelaciones y cambios</h3>
                <p className="text-sm text-[#6E6560] leading-relaxed">
                  {settings.cancellationPolicy}
                </p>
              </div>
              <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-2">
                <h3 className="text-sm font-semibold text-[#1F1B1A]">Inasistencias</h3>
                <p className="text-sm text-[#6E6560] leading-relaxed">
                  {settings.noShowPolicy}
                </p>
              </div>
            </div>
          </section>
        </main>
      )}

      {/* Footer */}
      <footer className="border-t border-[#E8E2DC] bg-white mt-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-[#6E6560]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-[#9D5C63]" />
            <span>
              <strong className="text-[#1F1B1A]">{settings.businessName}</strong> · Andrea Rojas · WhatsApp +57 321 527 8069
            </span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={onBackToWelcome}
              className="hover:text-[#1F1B1A] transition-colors"
            >
              Inicio
            </button>
            <button
              type="button"
              onClick={() => setViewMode('tracking')}
              className="hover:text-[#1F1B1A] transition-colors"
            >
              Consultar mi reserva
            </button>
            <button
              type="button"
              onClick={onOpenAdminLogin}
              className="font-medium text-[#1F1B1A] hover:text-[#9D5C63] transition-colors"
            >
              Panel de Andrea Rojas
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
