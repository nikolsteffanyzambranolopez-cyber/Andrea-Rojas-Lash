import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Instagram,
  MapPin,
  MessageCircle,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { computeAvailableSlotsForDate, getDayScheduleForDate } from '../../services/availabilityEngine';
import {
  createOnlineBooking,
  joinWaitlist,
  lookupClientPhoneIndex,
  respondWaitlistOfferClient,
} from '../../services/bookingEngine';
import type {
  BusinessPaymentSettings,
  BusinessPublicSettings,
  BusySlot,
  ServiceItem,
  WaitlistOffer,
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
  paymentSettings: BusinessPaymentSettings;
  services: ServiceItem[];
  busySlots: BusySlot[];
  servicesSeededInDb?: boolean;
  publicAuthError?: string;
  initialTrackingCode?: string;
  initialOfferToken?: string;
  initialVerificationToken?: string;
  initialShowTracking?: boolean;
  onBackToWelcome: () => void;
  onOpenAdminLogin: () => void;
}

const WEEKDAYS_MON_SAT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function PublicBookingPage({
  settings,
  paymentSettings,
  services,
  busySlots,
  servicesSeededInDb = true,
  publicAuthError,
  initialTrackingCode = '',
  initialOfferToken = '',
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
    initialTrackingCode || initialVerificationToken || initialShowTracking ? 'tracking' : 'booking'
  );
  const [trackingCodeToView, setTrackingCodeToView] = useState(initialTrackingCode);

  useEffect(() => {
    if (initialShowTracking) {
      setViewMode('tracking');
    }
  }, [initialShowTracking]);

  const today = todayDateStr();
  const currentMonday = getMondayOfWeek(today);

  // 6-step wizard state:
  // Step 1: Client identification (Full name + Phone)
  // Step 2: Select service (Retoques first, synced public prices)
  // Step 3: Weekly Monday–Saturday calendar (current week default, NO Sunday)
  // Step 4: Available time slot (+ optional waitlist)
  // Step 5: Review request, locked-in service price & optional notes
  // Step 6: Request received confirmation & private tracking code
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [identityStatus, setIdentityStatus] = useState<'idle' | 'checking' | 'new' | 'existing'>('idle');
  const [identityError, setIdentityError] = useState('');

  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [weekMonday, setWeekMonday] = useState<string>(currentMonday);
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [selectedStartMinutes, setSelectedStartMinutes] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [slotConflictPrompt, setSlotConflictPrompt] = useState(false);
  const [createdResult, setCreatedResult] = useState<{
    appointmentId: string;
    trackingCode: string;
    holdExpiresAtMs?: number;
    isNewClient: boolean;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Waitlist state
  const [waitlistSlotMinutes, setWaitlistSlotMinutes] = useState<number | null>(null);
  const [waitlistName, setWaitlistName] = useState('');
  const [waitlistPhone, setWaitlistPhone] = useState('');
  const [waitlistSubmitting, setWaitlistSubmitting] = useState(false);
  const [waitlistSuccess, setWaitlistSuccess] = useState('');
  const [showBusyForWaitlist, setShowBusyForWaitlist] = useState(false);

  // Waitlist offer token state (?oferta=WL-...)
  const [offerData, setOfferData] = useState<WaitlistOffer | null>(null);
  const [offerMessage, setOfferMessage] = useState('');

  const wizardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!initialOfferToken) return;
    const unsub = onSnapshot(
      doc(db, 'waitlist_offers', initialOfferToken),
      (snap) => {
        if (snap.exists()) {
          setOfferData(snap.data() as WaitlistOffer);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `waitlist_offers/${initialOfferToken}`)
    );
    return () => unsub();
  }, [initialOfferToken]);

  const selectedService = useMemo(
    () => activeServices.find((s) => s.id === selectedServiceId) || null,
    [activeServices, selectedServiceId]
  );

  // Weekly Mon–Sat dates for Step 3 (NO Sunday)
  const weekDays = useMemo(() => {
    return getWeekMonToSatDates(weekMonday).map((dateStr, idx) => {
      const dayCfg = getDayScheduleForDate(dateStr, settings);
      const dayNum = Number.parseInt(dateStr.slice(8, 10), 10);
      const isPast = dateStr < today;
      return {
        dateStr,
        dayNum,
        weekday: WEEKDAYS_MON_SAT[idx],
        shortLabel: formatShortDateEs(dateStr),
        isPast,
        enabled: !isPast && dayCfg.enabled,
        note: isPast ? 'Pasado' : dayCfg.note,
      };
    });
  }, [weekMonday, settings, today]);

  const weekStartLabel = formatShortDateEs(weekDays[0]?.dateStr || weekMonday);
  const weekEndLabel = formatShortDateEs(weekDays[weekDays.length - 1]?.dateStr || weekMonday);

  const slotResult = useMemo(() => {
    if (!selectedService) {
      return { dayEnabled: false, slots: [] };
    }
    return computeAvailableSlotsForDate({
      date: selectedDate,
      service: selectedService,
      settings,
      busySlots,
      stepMinutes: 30,
    });
  }, [selectedDate, selectedService, settings, busySlots]);

  const availableSlots = useMemo(
    () => slotResult.slots.filter((s) => s.available),
    [slotResult.slots]
  );

  const occupiedSlots = useMemo(
    () => slotResult.slots.filter((s) => !s.available && s.reason === 'Ocupado'),
    [slotResult.slots]
  );

  const scrollToWizard = () => {
    setViewMode('booking');
    setTimeout(() => {
      wizardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleSelectServiceFromCatalog = (serviceId: string) => {
    setSelectedServiceId(serviceId);
    setSelectedStartMinutes(null);
    setBookingError('');
    setSlotConflictPrompt(false);
    // Keep client identification as Step 1 if not yet completed
    if (identityStatus === 'new' || identityStatus === 'existing') {
      setStep(3);
    } else {
      setStep(1);
    }
    scrollToWizard();
  };

  const handleVerifyIdentityStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setIdentityError('');

    // If this phone was already confirmed as a new client, validate full name and continue
    if (identityStatus === 'new') {
      const trimmedName = clientName.trim();
      if (trimmedName.length < 2) {
        setIdentityError('Por favor ingresa tu nombre completo (mínimo 2 caracteres).');
        return;
      }
      setWaitlistName(trimmedName);
      setWaitlistPhone(clientPhone.trim());
      setStep(selectedServiceId ? 3 : 2);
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

      setWaitlistPhone(clientPhone.trim());

      if (res.exists) {
        // Returning client: do NOT ask for name or show personal data; continue booking directly
        setClientName('');
        setWaitlistName('');
        setIdentityStatus('existing');
        setStep(selectedServiceId ? 3 : 2);
        return;
      }

      // First-time phone: ask for full name without advancing yet
      setIdentityStatus('new');
    } catch {
      setIdentityStatus('idle');
      setIdentityError('No pudimos verificar tus datos en este momento. Intenta de nuevo.');
    }
  };

  const handleConfirmBooking = async () => {
    if (!selectedService || selectedStartMinutes === null) return;
    if (!servicesSeededInDb) {
      setBookingError(
        'La agenda está esperando la activación inicial de Andrea Rojas. Inicia sesión una vez en el Panel profesional para activar los servicios.'
      );
      return;
    }
    setSubmitting(true);
    setBookingError('');
    setSlotConflictPrompt(false);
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
          ...list.filter((item: { trackingCode?: string }) => item.trackingCode !== res.trackingCode),
        ].slice(0, 10);
        localStorage.setItem('beauty_agenda_client_bookings', JSON.stringify(deduped));
      } catch {
        // Ignore localStorage quota failures
      }
      setCreatedResult(res);
      setTrackingCodeToView(res.trackingCode);
      setStep(6);
    } catch (err) {
      if (err instanceof Error && err.message === 'SLOT_UNAVAILABLE') {
        setSlotConflictPrompt(true);
        setWaitlistSlotMinutes(selectedStartMinutes);
        setWaitlistName(clientName);
        setWaitlistPhone(clientPhone);
        setBookingError(
          'Este horario acaba de ser solicitado por otra clienta instantes antes. Puedes elegir otro horario disponible o unirte a la lista de espera.'
        );
      } else if (err instanceof Error && err.message === 'CLIENT_NAME_REQUIRED') {
        setIdentityStatus('new');
        setStep(1);
        setIdentityError('Ingresa tu nombre completo para registrar tu perfil por primera vez.');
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

  const handleJoinWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedService || waitlistSlotMinutes === null) return;
    setWaitlistSubmitting(true);
    setWaitlistSuccess('');
    setBookingError('');
    try {
      await joinWaitlist({
        date: selectedDate,
        desiredStartMinutes: waitlistSlotMinutes,
        service: selectedService,
        clientName: waitlistName || clientName,
        clientPhone: waitlistPhone || clientPhone,
      });
      setWaitlistSuccess(
        `¡Listo! Quedaste registrada en la lista de espera para el ${formatShortDateEs(selectedDate)} a las ${formatTime12h(waitlistSlotMinutes)}. Te contactaremos si se libera el espacio.`
      );
      setWaitlistSlotMinutes(null);
      setShowBusyForWaitlist(false);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Error al registrar en lista de espera.');
    } finally {
      setWaitlistSubmitting(false);
    }
  };

  const handleAcceptWaitlistOffer = async () => {
    if (!offerData) return;
    await respondWaitlistOfferClient(offerData.offerToken, 'aceptado');
    setSelectedServiceId(offerData.serviceId);
    setSelectedDate(offerData.date);
    setWeekMonday(getMondayOfWeek(offerData.date));
    setSelectedStartMinutes(offerData.desiredStartMinutes);
    setOfferMessage('Oferta aceptada. Confirma tus datos en el Paso 1 para finalizar tu solicitud.');
    setStep(identityStatus === 'new' || identityStatus === 'existing' ? 5 : 1);
    scrollToWizard();
  };

  const handleDeclineWaitlistOffer = async () => {
    if (!offerData) return;
    await respondWaitlistOfferClient(offerData.offerToken, 'cancelado');
    setOfferMessage('Has declinado el cupo ofrecido. ¡Gracias por avisarnos!');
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
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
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
              href="#servicios"
              onClick={() => setViewMode('booking')}
              className="hover:text-[#1F1B1A] transition-colors whitespace-nowrap shrink-0"
            >
              Servicios
            </a>
            <a
              href="#reservar"
              onClick={(e) => {
                e.preventDefault();
                scrollToWizard();
              }}
              className="hover:text-[#1F1B1A] transition-colors whitespace-nowrap shrink-0"
            >
              Reservar
            </a>
            <a
              href="#politicas"
              onClick={() => setViewMode('booking')}
              className="hover:text-[#1F1B1A] transition-colors whitespace-nowrap shrink-0"
            >
              Políticas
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
              onClick={onBackToWelcome}
              className="md:hidden px-3 py-2 text-xs font-medium border border-[#E8E2DC] rounded-lg text-[#6E6560]"
            >
              Inicio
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

      {/* Waitlist Offer Banner */}
      {publicAuthError && (
        <div className="max-w-6xl mx-auto px-5 sm:px-8 pt-6">
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-900">
            {publicAuthError}
          </div>
        </div>
      )}

      {offerData && (
        <div className="max-w-6xl mx-auto px-5 sm:px-8 pt-6">
          <div className="bg-white border border-[#9D5C63]/40 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#9D5C63]">
                Cupo disponible de lista de espera · {offerData.clientFirstName}
              </p>
              <p className="text-sm font-semibold text-[#1F1B1A]">
                Se liberó un espacio para {offerData.serviceName} el {formatDateEs(offerData.date)} a las{' '}
                {formatTime12h(offerData.desiredStartMinutes)}
              </p>
              {offerMessage && <p className="text-xs text-emerald-700">{offerMessage}</p>}
            </div>
            {offerData.status === 'ofertado' && offerData.expiresAtMs > Date.now() ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDeclineWaitlistOffer}
                  className="px-3.5 py-2 text-xs font-medium border border-[#E8E2DC] rounded-lg text-[#6E6560] hover:text-[#1F1B1A]"
                >
                  Declinar
                </button>
                <button
                  type="button"
                  onClick={handleAcceptWaitlistOffer}
                  className="px-4 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B]"
                >
                  Aceptar y reservar
                </button>
              </div>
            ) : (
              <span className="text-xs font-medium text-[#6E6560]">
                Estado de oferta: {offerData.status}
              </span>
            )}
          </div>
        </div>
      )}

      {viewMode === 'tracking' ? (
        <main className="max-w-4xl mx-auto px-5 sm:px-8 py-10">
          <PublicTrackingPanel
            initialCode={trackingCodeToView}
            initialVerificationToken={initialVerificationToken}
            settings={settings}
            paymentSettings={paymentSettings}
            onClose={() => setViewMode('booking')}
          />
        </main>
      ) : (
        <main>
          {/* Hero Section */}
          <section id="inicio" className="max-w-6xl mx-auto px-5 sm:px-8 pt-10 pb-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-between bg-white border border-[#E8E2DC] rounded-xl p-7 sm:p-10">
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

                <div className="pt-8 mt-8 border-t border-[#E8E2DC] flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={scrollToWizard}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] transition-colors whitespace-nowrap shrink-0"
                  >
                    Solicitar cita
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

              <div className="lg:col-span-6 rounded-xl overflow-hidden border border-[#E8E2DC] min-h-[300px] lg:min-h-[420px]">
                <StudioImage
                  src={settings.coverUrl}
                  alt={settings.businessName}
                  className="w-full h-full lg:h-full object-cover"
                  fallbackTitle={settings.businessName}
                />
              </div>
            </div>

            {/* 4-column essentials strip */}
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
                  Solo nombre completo y celular
                </span>
              </div>
            </div>
          </section>

          {/* Service Catalog (Synced Public Prices) */}
          <section id="servicios" className="max-w-6xl mx-auto px-5 sm:px-8 py-12 border-t border-[#E8E2DC]">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
              <div>
                <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#1F1B1A]">
                  Servicios y efectos de pestañas
                </h2>
                <p className="text-sm text-[#6E6560] mt-1">
                  Conoce cada diseño, su duración estimada y tarifa vigente antes de solicitar tu cita con Andrea Rojas.
                </p>
              </div>
              <span className="text-xs text-[#6E6560] tabular-nums">
                {activeServices.length} servicios disponibles
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {activeServices.map((srv) => {
                const isSelected = selectedServiceId === srv.id;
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
                          <span className="text-[11px] text-[#6E6560] block">Valor del servicio</span>
                          <span className="text-base font-semibold text-[#1F1B1A] tabular-nums">
                            {formatCOP(srv.price)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelectServiceFromCatalog(srv.id)}
                          className="px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] transition-colors whitespace-nowrap shrink-0"
                        >
                          Seleccionar
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* 6-Step Interactive Booking Wizard */}
          <section
            id="reservar"
            ref={wizardRef}
            className="max-w-5xl mx-auto px-5 sm:px-8 py-12 border-t border-[#E8E2DC]"
          >
            <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 sm:p-10 space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E2DC] pb-6">
                <div>
                  <h2 className="font-editorial text-3xl font-semibold text-[#1F1B1A]">
                    Solicita tu cita con Andrea Rojas
                  </h2>
                  <p className="text-sm text-[#6E6560] mt-1">
                    Proceso sencillo en 6 pasos · Agenda semanal de Lunes a Sábado.
                  </p>
                </div>

                {/* Step indicator */}
                <div className="flex items-center gap-1.5 text-xs font-medium tabular-nums">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={n > step && n !== 6}
                      onClick={() => {
                        if (n < step && step !== 6) setStep(n as 1 | 2 | 3 | 4 | 5 | 6);
                      }}
                      className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors ${
                        step === n
                          ? 'bg-[#9D5C63] text-white border-[#9D5C63]'
                          : step > n
                          ? 'bg-[#F7ECEE] text-[#7E454B] border-[#DFC5C8]'
                          : 'bg-[#FAF8F6] text-[#6E6560] border-[#E8E2DC]'
                      }`}
                    >
                      {step > n ? <Check className="w-3.5 h-3.5" /> : n}
                    </button>
                  ))}
                </div>
              </div>

              {bookingError && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-900 space-y-2">
                  <p>{bookingError}</p>
                  {slotConflictPrompt && (
                    <button
                      type="button"
                      onClick={() => setStep(4)}
                      className="text-xs font-semibold underline underline-offset-4 text-rose-900"
                    >
                      Volver a horarios o unirme a lista de espera
                    </button>
                  )}
                </div>
              )}

              {waitlistSuccess && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{waitlistSuccess}</span>
                </div>
              )}

              {/* STEP 1: CLIENT PHONE NUMBER (+ FULL NAME ONLY IF NEW) */}
              {step === 1 && (
                <form onSubmit={handleVerifyIdentityStep} className="space-y-5">
                  <div>
                    <h3 className="text-base font-semibold text-[#1F1B1A]">
                      {identityStatus === 'new'
                        ? 'Paso 1. Completa tu nombre completo para crear tu perfil'
                        : 'Paso 1. Ingresa tu número de celular'}
                    </h3>
                    <p className="text-xs text-[#6E6560] mt-0.5">
                      No necesitas contraseña ni correo electrónico. Si ya nos has visitado, continuaremos directamente con tu reserva sin mostrar datos personales.
                    </p>
                  </div>

                  {selectedService && (
                    <div className="p-3 bg-[#F7ECEE]/60 border border-[#DFC5C8] rounded-lg text-xs text-[#7E454B]">
                      Servicio preseleccionado: <strong>{selectedService.name}</strong> ·{' '}
                      <strong className="tabular-nums">{formatCOP(selectedService.price)}</strong> (
                      {formatDurationEs(selectedService.durationMinutes)})
                    </div>
                  )}

                  {identityError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                      {identityError}
                    </div>
                  )}

                  <div className={`grid grid-cols-1 ${identityStatus === 'new' ? 'sm:grid-cols-2' : ''} gap-4`}>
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
                          setClientName('');
                          setIdentityStatus('idle');
                          setIdentityError('');
                        }}
                        placeholder="Ej. 321 527 8069"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63] font-mono"
                      />
                    </div>

                    {identityStatus === 'new' && (
                      <div>
                        <label className="block text-xs font-medium text-[#6E6560] mb-1">
                          Nombre completo *
                        </label>
                        <input
                          type="text"
                          required
                          minLength={2}
                          autoFocus
                          value={clientName}
                          onChange={(e) => {
                            setClientName(e.target.value);
                            setIdentityError('');
                          }}
                          placeholder="Ej. Valentina Gómez"
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={identityStatus === 'checking'}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-60 transition-colors"
                    >
                      {identityStatus === 'checking' ? 'Verificando celular...' : 'Continuar'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              )}

              {/* STEP 2: SELECT SERVICE (SYNCED PUBLIC PRICES) */}
              {step === 2 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-[#1F1B1A]">
                        Paso 2. Selecciona el servicio que deseas realizarte
                      </h3>
                      <p className="text-xs text-[#6E6560] mt-0.5 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-[#9D5C63]" />
                        {identityStatus === 'existing'
                          ? 'Perfil reconocido con este celular (sin duplicados).'
                          : `Bienvenida, ${clientName.trim()}. Crearemos tu perfil automáticamente al confirmar.`}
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activeServices.map((srv) => {
                      const active = selectedServiceId === srv.id;
                      return (
                        <button
                          key={srv.id}
                          type="button"
                          onClick={() => {
                            setSelectedServiceId(srv.id);
                            setSelectedStartMinutes(null);
                            setStep(3);
                          }}
                          className={`text-left p-4 rounded-xl border transition-colors flex items-center justify-between gap-4 ${
                            active
                              ? 'border-[#9D5C63] bg-[#F7ECEE]/50'
                              : 'border-[#E8E2DC] hover:border-[#9D5C63]/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-sm text-[#1F1B1A] block truncate">
                              {srv.name}
                            </span>
                            <span className="text-xs text-[#6E6560] block mt-0.5 tabular-nums">
                              {formatDurationEs(srv.durationMinutes)} · {srv.category}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-sm font-semibold text-[#1F1B1A] tabular-nums">
                              {formatCOP(srv.price)}
                            </span>
                            <ArrowRight className="w-4 h-4 text-[#9D5C63]" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 3: WEEKLY MONDAY–SATURDAY CALENDAR (NO SUNDAY) */}
              {step === 3 && selectedService && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-[#1F1B1A]">
                        Paso 3. Selecciona un día de la semana (Lunes a Sábado)
                      </h3>
                      <p className="text-xs text-[#6E6560] mt-0.5">
                        Servicio elegido: <strong>{selectedService.name}</strong> ·{' '}
                        <strong className="tabular-nums">{formatCOP(selectedService.price)}</strong> (
                        {formatDurationEs(selectedService.durationMinutes)})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#6E6560] hover:text-[#1F1B1A]"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Cambiar servicio
                    </button>
                  </div>

                  {/* Week navigation toolbar */}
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

                    <span className="text-xs font-semibold text-[#1F1B1A] capitalize">
                      Lun {weekStartLabel} – Sáb {weekEndLabel}
                    </span>
                  </div>

                  {/* 6-Column Mon–Sat Week Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                    {weekDays.map((day) => {
                      const isSel = selectedDate === day.dateStr;
                      const isToday = day.dateStr === today;
                      return (
                        <button
                          key={day.dateStr}
                          type="button"
                          disabled={!day.enabled}
                          onClick={() => {
                            setSelectedDate(day.dateStr);
                            setSelectedStartMinutes(null);
                            setStep(4);
                          }}
                          className={`p-3.5 rounded-xl border text-center transition-colors ${
                            !day.enabled
                              ? 'bg-[#F3EFEA]/70 text-[#A89E98] border-[#E8E2DC] cursor-not-allowed'
                              : isSel
                              ? 'bg-[#9D5C63] text-white border-[#9D5C63]'
                              : 'bg-[#FAF8F6] text-[#1F1B1A] border-[#E8E2DC] hover:border-[#9D5C63]'
                          }`}
                        >
                          <span className="block text-[11px] opacity-80">
                            {day.weekday} {isToday ? '· Hoy' : ''}
                          </span>
                          <span className="block text-xl font-semibold tabular-nums mt-0.5">
                            {day.dayNum}
                          </span>
                          <span className="block text-[11px] opacity-80 truncate">
                            {day.enabled
                              ? day.shortLabel.split(' ')[1]
                              : day.isPast
                              ? 'Pasado'
                              : 'Cerrado'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 4: SELECT TIME */}
              {step === 4 && selectedService && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-[#1F1B1A]">
                        Paso 4. Selecciona un horario disponible
                      </h3>
                      <p className="text-xs text-[#6E6560] mt-0.5 capitalize">
                        {formatDateEs(selectedDate)} · {selectedService.name} ·{' '}
                        <span className="font-semibold text-[#1F1B1A] tabular-nums">
                          {formatCOP(selectedService.price)}
                        </span>{' '}
                        ({formatDurationEs(selectedService.durationMinutes)})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#6E6560] hover:text-[#1F1B1A]"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Cambiar fecha
                    </button>
                  </div>

                  {!slotResult.dayEnabled ? (
                    <div className="p-6 bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl text-center space-y-2">
                      <CalendarDays className="w-6 h-6 text-[#9D5C63] mx-auto" />
                      <p className="text-sm font-medium text-[#1F1B1A]">
                        {slotResult.dayNote || 'No hay atención programada para esta fecha.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="text-xs font-medium text-[#9D5C63] underline"
                      >
                        Elegir otro día
                      </button>
                    </div>
                  ) : availableSlots.length === 0 ? (
                    <div className="p-6 bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl text-center space-y-3">
                      <Clock className="w-6 h-6 text-[#9D5C63] mx-auto" />
                      <p className="text-sm font-medium text-[#1F1B1A]">
                        Todos los horarios disponibles para este servicio en esta fecha están ocupados.
                      </p>
                      {occupiedSlots.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowBusyForWaitlist(true)}
                          className="px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] transition-colors"
                        >
                          Unirme a la lista de espera para este día
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                        {availableSlots.map((slot) => {
                          const active = selectedStartMinutes === slot.startMinutes;
                          return (
                            <button
                              key={slot.startMinutes}
                              type="button"
                              onClick={() => {
                                setSelectedStartMinutes(slot.startMinutes);
                                setWaitlistSlotMinutes(null);
                                setStep(5);
                              }}
                              className={`py-2.5 px-3 rounded-lg border text-sm font-medium tabular-nums transition-colors ${
                                active
                                  ? 'bg-[#9D5C63] text-white border-[#9D5C63]'
                                  : 'bg-[#FAF8F6] text-[#1F1B1A] border-[#E8E2DC] hover:border-[#9D5C63]'
                              }`}
                            >
                              {formatTime12h(slot.startMinutes)}
                            </button>
                          );
                        })}
                      </div>

                      {occupiedSlots.length > 0 && (
                        <div className="pt-3 border-t border-[#E8E2DC] flex items-center justify-between gap-4">
                          <span className="text-xs text-[#6E6560]">
                            ¿Necesitas un horario específico que aparece ocupado?
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowBusyForWaitlist((v) => !v)}
                            className="text-xs font-medium text-[#9D5C63] hover:underline whitespace-nowrap shrink-0"
                          >
                            {showBusyForWaitlist ? 'Ocultar lista de espera' : 'Ver lista de espera'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Optional Waitlist Box */}
                  {(showBusyForWaitlist || waitlistSlotMinutes !== null) && occupiedSlots.length > 0 && (
                    <div className="bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-5 space-y-4">
                      <div>
                        <h4 className="text-sm font-semibold text-[#1F1B1A]">
                          Lista de espera opcional (orden de llegada)
                        </h4>
                        <p className="text-xs text-[#6E6560] mt-0.5">
                          Selecciona el horario ocupado que prefieres y Andrea Rojas te avisará si se libera.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {occupiedSlots.map((slot) => (
                          <button
                            key={slot.startMinutes}
                            type="button"
                            onClick={() => setWaitlistSlotMinutes(slot.startMinutes)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border tabular-nums ${
                              waitlistSlotMinutes === slot.startMinutes
                                ? 'bg-[#1F1B1A] text-white border-[#1F1B1A]'
                                : 'bg-white text-[#6E6560] border-[#E8E2DC]'
                            }`}
                          >
                            {formatTime12h(slot.startMinutes)} (Ocupado)
                          </button>
                        ))}
                      </div>

                      {waitlistSlotMinutes !== null && (
                        <form onSubmit={handleJoinWaitlist} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                          <input
                            type="text"
                            required
                            value={waitlistName}
                            onChange={(e) => setWaitlistName(e.target.value)}
                            placeholder="Tu nombre completo"
                            className="px-3 py-2 text-sm bg-white border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
                          />
                          <input
                            type="tel"
                            required
                            value={waitlistPhone}
                            onChange={(e) => setWaitlistPhone(e.target.value)}
                            placeholder="Tu celular / WhatsApp"
                            className="px-3 py-2 text-sm bg-white border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
                          />
                          <button
                            type="submit"
                            disabled={waitlistSubmitting}
                            className="px-4 py-2 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-60"
                          >
                            {waitlistSubmitting ? 'Registrando...' : 'Entrar a lista de espera'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 5: REVIEW REQUEST, SERVICE PRICE & NOTES */}
              {step === 5 && selectedService && selectedStartMinutes !== null && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-base font-semibold text-[#1F1B1A]">
                      Paso 5. Revisa tu solicitud de cita
                    </h3>
                    <button
                      type="button"
                      onClick={() => setStep(4)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#6E6560] hover:text-[#1F1B1A]"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Cambiar horario
                    </button>
                  </div>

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
                        {formatTime12h(selectedStartMinutes)} – {formatTime12h(selectedStartMinutes + selectedService.durationMinutes)}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-[#6E6560] block">Clienta</span>
                      <span className="font-medium text-[#1F1B1A]">
                        {identityStatus === 'existing'
                          ? 'Perfil reconocido (privado)'
                          : clientName}
                      </span>
                      <span className="text-xs text-[#6E6560] block font-mono">{clientPhone}</span>
                    </div>
                    <div>
                      <span className="text-xs text-[#6E6560] block">Confirmación de cita</span>
                      <span className="font-semibold text-[#1F1B1A] block">
                        Pendiente de aprobación por Andrea Rojas
                      </span>
                      <span className="text-xs text-[#6E6560] block mt-0.5">
                        {settings.defaultDepositType === 'anticipo_obligatorio'
                          ? `Tendrás ${settings.paymentHoldMinutes} min para enviar tu comprobante si aplica anticipo.`
                          : 'Recibirás tu código privado para hacer seguimiento en línea.'}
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
                    Al enviar tu solicitud aceptas nuestras políticas de cancelación ({settings.cancellationPolicy}) e inasistencia.
                  </p>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleConfirmBooking}
                      className="px-6 py-3 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-60 transition-colors"
                    >
                      {submitting ? 'Enviando solicitud...' : 'Enviar solicitud de reserva'}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 6: REQUEST RECEIVED & PRIVATE TRACKING LINK */}
              {step === 6 && createdResult && selectedService && selectedStartMinutes !== null && (
                <div className="space-y-6">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 space-y-2">
                    <div className="flex items-center gap-2 text-emerald-900 font-semibold text-base">
                      <CheckCircle2 className="w-5 h-5" />
                      <span>
                        {settings.defaultDepositType === 'anticipo_obligatorio'
                          ? 'Solicitud recibida · Horario bloqueado temporalmente'
                          : '¡Solicitud de reserva recibida!'}
                      </span>
                    </div>
                    <p className="text-sm text-emerald-800 leading-relaxed">
                      {settings.defaultDepositType === 'anticipo_obligatorio'
                        ? `Tu solicitud quedó pendiente de confirmación por Andrea Rojas. El espacio permanece apartado temporalmente por ${settings.paymentHoldMinutes} minutos.`
                        : 'Tu solicitud quedó registrada como pendiente de confirmación por Andrea Rojas. Puedes consultar el estado en cualquier momento desde tu enlace privado.'}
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
                      Guarda este enlace privado para consultar tu confirmación o cancelar si lo necesitas sin exponer tus datos a nadie más.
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
                          `Hola Andrea Rojas, acabo de enviar mi solicitud de cita (${createdResult.trackingCode}) para ${selectedService.name} el ${selectedDate} a las ${formatTime12h(selectedStartMinutes)}.${clientName.trim() ? ` Mi nombre es ${clientName.trim()}.` : ''}`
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
                        setStep(1);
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

          {/* Policies Section */}
          <section id="politicas" className="max-w-6xl mx-auto px-5 sm:px-8 py-12 border-t border-[#E8E2DC]">
            <h2 className="font-editorial text-3xl font-semibold text-[#1F1B1A] mb-6">
              Políticas de atención
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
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
              <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-2">
                <h3 className="text-sm font-semibold text-[#1F1B1A]">Confirmación y anticipos</h3>
                <p className="text-sm text-[#6E6560] leading-relaxed">
                  {settings.depositPolicy}
                </p>
              </div>
            </div>
          </section>
        </main>
      )}

      {/* Footer */}
      <footer className="border-t border-[#E8E2DC] bg-white mt-8">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-[#6E6560]">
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
