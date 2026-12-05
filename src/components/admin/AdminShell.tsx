import { useEffect, useMemo, useState } from 'react';
import { signOut } from 'firebase/auth';
import {
  collection,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  Calendar,
  CalendarDays,
  Check,
  Clock,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../../firebase';
import { computeAvailableSlotsForDate } from '../../services/availabilityEngine';
import {
  ensureAdminAndInitialData,
  markAllNotificationsRead,
  syncPublicUpdatesAndExpirations,
} from '../../services/bookingEngine';
import type {
  AdminNotification,
  Appointment,
  AppointmentStatus,
  BusinessPaymentSettings,
  BusinessPublicSettings,
  BusySlot,
  ClientProfile,
  PaymentRecord,
  PublicBooking,
  ServiceItem,
  WaitlistEntry,
  WhatsAppVerification,
} from '../../types/beautyAgenda';
import {
  addDaysToDateStr,
  formatCOP,
  formatTime12h,
  getMondayOfWeek,
  todayDateStr,
} from '../../utils/formatters';
import { AppointmentStatusTag, PaymentStatusTag } from '../StatusLabel';
import { PWAInstallButton } from '../PWAInstallButton';
import { StudioImage } from '../StudioImage';
import { AdminAvailabilityView } from './AdminAvailabilityView';
import { AdminCalendarView } from './AdminCalendarView';
import { AdminClientsView } from './AdminClientsView';
import { AdminPaymentsView } from './AdminPaymentsView';
import { AdminReportsView } from './AdminReportsView';
import { AdminSecurityView } from './AdminSecurityView';
import { AdminServicesView } from './AdminServicesView';
import { AdminSettingsView } from './AdminSettingsView';
import { AdminWaitlistView } from './AdminWaitlistView';
import { AppointmentDetailModal } from './AppointmentDetailModal';
import { ManualAppointmentModal } from './ManualAppointmentModal';
import { WeeklyScheduleShareModal } from './WeeklyScheduleShareModal';

type AdminTab =
  | 'dashboard'
  | 'citas'
  | 'calendario'
  | 'clientas'
  | 'servicios'
  | 'disponibilidad'
  | 'pagos'
  | 'espera'
  | 'reportes'
  | 'seguridad'
  | 'configuracion';

interface AdminShellProps {
  settings: BusinessPublicSettings;
  paymentSettings: BusinessPaymentSettings;
  services: ServiceItem[];
  busySlots: BusySlot[];
  onRefreshAuth: () => Promise<void>;
  onBackToWelcome: () => void;
  onSwitchToPublic: () => void;
}

export function AdminShell({
  settings,
  paymentSettings,
  services,
  busySlots,
  onRefreshAuth,
  onBackToWelcome,
  onSwitchToPublic,
}: AdminShellProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  // Live collections
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [publicBookings, setPublicBookings] = useState<PublicBooking[]>([]);
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [whatsappVerifications, setWhatsappVerifications] = useState<WhatsAppVerification[]>([]);

  // Modals
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string | null>(null);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualInitialDate, setManualInitialDate] = useState<string | undefined>(undefined);
  const [manualInitialClientId, setManualInitialClientId] = useState<string | undefined>(undefined);
  const [shareScheduleOpen, setShareScheduleOpen] = useState(false);

  // Appointments list filters
  const [aptSearch, setAptSearch] = useState('');
  const [aptStatusFilter, setAptStatusFilter] = useState<string>('todos');

  useEffect(() => {
    void ensureAdminAndInitialData();

    const unsubApts = onSnapshot(
      query(collection(db, 'appointments'), orderBy('date', 'desc')),
      (snap) => {
        setAppointments(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Appointment, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'appointments')
    );

    const unsubPub = onSnapshot(
      collection(db, 'public_bookings'),
      (snap) => {
        setPublicBookings(snap.docs.map((d) => d.data() as PublicBooking));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'public_bookings')
    );

    const unsubClients = onSnapshot(
      query(collection(db, 'clients'), orderBy('fullName', 'asc')),
      (snap) => {
        setClients(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClientProfile, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'clients')
    );

    const unsubPayments = onSnapshot(
      query(collection(db, 'payments'), orderBy('createdAt', 'desc')),
      (snap) => {
        setPayments(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
    );

    const unsubWaitlist = onSnapshot(
      collection(db, 'waitlist'),
      (snap) => {
        setWaitlist(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WaitlistEntry, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'waitlist')
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), orderBy('createdAt', 'desc')),
      (snap) => {
        setNotifications(
          snap.docs
            .slice(0, 30)
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AdminNotification, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const unsubVerifications = onSnapshot(
      collection(db, 'whatsapp_verifications'),
      (snap) => {
        setWhatsappVerifications(
          snap.docs.map((d) => d.data() as WhatsAppVerification)
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'whatsapp_verifications')
    );

    return () => {
      unsubApts();
      unsubPub();
      unsubClients();
      unsubPayments();
      unsubWaitlist();
      unsubNotifs();
      unsubVerifications();
    };
  }, []);

  // Reconcile client actions, returning-client names, profile edits & expired holds in real time
  useEffect(() => {
    if (appointments.length === 0 && whatsappVerifications.length === 0) return;
    void syncPublicUpdatesAndExpirations(
      appointments,
      publicBookings,
      clients,
      whatsappVerifications
    );
  }, [appointments, publicBookings, clients, whatsappVerifications]);

  const clientMap = useMemo(
    () => new Map(clients.map((c) => [c.id, c])),
    [clients]
  );

  const resolveClientName = (apt: Appointment) => {
    if (apt.clientId) {
      const c = clientMap.get(apt.clientId);
      if (c && c.fullName) return c.fullName;
    }
    return apt.clientName;
  };

  const selectedAppointment = useMemo(
    () => appointments.find((a) => a.id === selectedAppointmentId) || null,
    [appointments, selectedAppointmentId]
  );

  const unreadNotifs = useMemo(
    () => notifications.filter((n) => !n.read),
    [notifications]
  );

  const pendingVerificationsCount = useMemo(() => {
    const now = Date.now();
    return whatsappVerifications.filter(
      (wv) => wv.status === 'pendiente' && wv.expiresAtMs > now
    ).length;
  }, [whatsappVerifications]);

  const today = todayDateStr();

  // Dashboard computed metrics
  const dashboardStats = useMemo(() => {
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();

    const todayApts = appointments
      .filter(
        (a) =>
          a.date === today &&
          a.appointmentStatus !== 'cancelada' &&
          a.appointmentStatus !== 'vencida'
      )
      .sort((a, b) => a.startMinutes - b.startMinutes);

    const nextClient =
      todayApts.find((a) => a.startMinutes >= nowMins - 15) ||
      appointments
        .filter(
          (a) =>
            a.date > today &&
            a.appointmentStatus !== 'cancelada' &&
            a.appointmentStatus !== 'vencida'
        )
        .sort((a, b) =>
          a.date === b.date ? a.startMinutes - b.startMinutes : a.date.localeCompare(b.date)
        )[0] ||
      null;

    const pendingCount = appointments.filter((a) =>
      ['solicitud_recibida', 'pendiente_aprobacion', 'pendiente_anticipo'].includes(
        a.appointmentStatus
      )
    ).length;
    const confirmedCount = appointments.filter(
      (a) => a.appointmentStatus === 'confirmada' || a.appointmentStatus === 'reprogramada'
    ).length;
    const newRequestsCount = appointments.filter(
      (a) => a.appointmentStatus === 'solicitud_recibida'
    ).length;
    const cancelledCount = appointments.filter(
      (a) => a.appointmentStatus === 'cancelada'
    ).length;
    const pendingDepositsCount = appointments.filter(
      (a) =>
        a.paymentStatus === 'anticipo_pendiente' &&
        a.appointmentStatus !== 'cancelada' &&
        a.appointmentStatus !== 'vencida'
    ).length;
    const receiptsToVerifyCount = payments.filter(
      (p) => p.verificationStatus === 'en_verificacion'
    ).length;
    const totalRevenue = appointments.reduce((sum, a) => sum + (a.paidAmount || 0), 0);

    const weekEnd = addDaysToDateStr(today, 6);
    const weekApts = appointments.filter(
      (a) =>
        a.date >= today &&
        a.date <= weekEnd &&
        a.appointmentStatus !== 'cancelada' &&
        a.appointmentStatus !== 'vencida'
    );

    const referenceService = services.find((s) => s.active) || services[0];
    const todaySlots = referenceService
      ? computeAvailableSlotsForDate({
          date: today,
          service: referenceService,
          settings,
          busySlots,
          stepMinutes: 60,
        })
      : { dayEnabled: false, slots: [] };

    const upcomingApts = appointments
      .filter(
        (a) =>
          (a.date > today || (a.date === today && a.startMinutes >= nowMins - 15)) &&
          !['cancelada', 'vencida', 'realizada', 'no_asistio'].includes(a.appointmentStatus)
      )
      .sort((a, b) =>
        a.date === b.date ? a.startMinutes - b.startMinutes : a.date.localeCompare(b.date)
      )
      .slice(0, 6);

    const availableTodaySlots = todaySlots.slots.filter((s) => s.available);

    return {
      todayApts,
      upcomingApts,
      nextClient,
      pendingCount,
      confirmedCount,
      newRequestsCount,
      cancelledCount,
      pendingDepositsCount,
      receiptsToVerifyCount,
      totalRevenue,
      weekCount: weekApts.length,
      todayFreeSlots: availableTodaySlots.length,
      todayBusySlots: todaySlots.slots.filter((s) => !s.available).length,
      availableTodaySlots,
      todayDayEnabled: todaySlots.dayEnabled,
    };
  }, [appointments, payments, services, settings, busySlots, today]);

  const filteredAppointments = useMemo(() => {
    const q = aptSearch.trim().toLowerCase();
    return appointments.filter((a) => {
      if (aptStatusFilter !== 'todos') {
        if (aptStatusFilter === 'nuevas') {
          if (!['solicitud_recibida', 'pendiente_aprobacion', 'pendiente_anticipo'].includes(a.appointmentStatus)) {
            return false;
          }
        } else if (a.appointmentStatus !== aptStatusFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        a.clientName.toLowerCase().includes(q) ||
        a.clientPhone.toLowerCase().includes(q) ||
        a.serviceName.toLowerCase().includes(q) ||
        a.trackingCode.toLowerCase().includes(q)
      );
    });
  }, [appointments, aptSearch, aptStatusFilter]);

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard; badge?: number }> = [
    { id: 'dashboard', label: 'Inicio', icon: LayoutDashboard },
    { id: 'citas', label: 'Citas y solicitudes', icon: ListChecks, badge: dashboardStats.newRequestsCount },
    { id: 'calendario', label: 'Calendario', icon: Calendar },
    { id: 'clientas', label: 'Mis clientas', icon: Users, badge: pendingVerificationsCount },
    { id: 'servicios', label: 'Servicios', icon: Sparkles },
    { id: 'disponibilidad', label: 'Disponibilidad', icon: Clock },
    { id: 'pagos', label: 'Pagos y anticipos', icon: CreditCard, badge: dashboardStats.receiptsToVerifyCount },
    { id: 'espera', label: 'Lista de espera', icon: CalendarDays, badge: waitlist.filter((w) => w.status === 'en_espera').length },
    { id: 'reportes', label: 'Reportes', icon: BarChart3 },
    { id: 'seguridad', label: 'Seguridad y acceso', icon: ShieldCheck },
    { id: 'configuracion', label: 'Mi perfil y ajustes', icon: Settings },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label || 'Panel';

  const openManualModal = (date?: string, clientId?: string) => {
    setManualInitialDate(date);
    setManualInitialClientId(clientId);
    setManualModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#F9F7F5] text-[#1F1B1A] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 bg-white border-r border-[#E8E2DC] flex-col justify-between shrink-0">
        <div>
          <div className="px-6 h-16 border-b border-[#E8E2DC] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#9D5C63] shrink-0" />
            <span className="font-editorial text-xl font-semibold tracking-tight text-[#1F1B1A] truncate">
              Beauty Agenda
            </span>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm rounded-lg transition-colors ${
                    active
                      ? 'bg-[#F7ECEE] text-[#7E454B] font-semibold'
                      : 'text-[#6E6560] hover:bg-[#FAF8F6] hover:text-[#1F1B1A]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="text-xs font-mono font-semibold text-[#9D5C63] tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#E8E2DC] space-y-3">
          <div className="flex items-center gap-2.5 px-1">
            <div className="w-9 h-9 rounded-full overflow-hidden border border-[#E8E2DC] shrink-0">
              <StudioImage
                src={settings.avatarUrl}
                alt={settings.professionalName}
                fallbackTitle={settings.professionalName}
                className="w-full h-full object-cover object-top"
              />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-semibold text-[#1F1B1A] block truncate">
                {settings.professionalName}
              </span>
              <span className="text-[11px] text-[#6E6560] block truncate">
                {auth.currentUser?.email || 'Administradora'}
              </span>
            </div>
          </div>
          <div className="space-y-2">
            <PWAInstallButton variant="sidebar" />
            <button
              type="button"
              onClick={onSwitchToPublic}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Ver página de reservas
            </button>
            <button
              type="button"
              onClick={onBackToWelcome}
              className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-[#6E6560] hover:text-[#1F1B1A]"
            >
              Ir a bienvenida
            </button>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#6E6560] hover:text-rose-700"
            >
              <LogOut className="w-3.5 h-3.5" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-white h-full flex flex-col justify-between border-r border-[#E8E2DC]">
            <div>
              <div className="px-5 h-16 border-b border-[#E8E2DC] flex items-center justify-between">
                <span className="font-editorial text-xl font-semibold">Beauty Agenda</span>
                <button type="button" onClick={() => setMobileMenuOpen(false)}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="p-3 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-sm rounded-lg ${
                        activeTab === item.id
                          ? 'bg-[#F7ECEE] text-[#7E454B] font-semibold'
                          : 'text-[#6E6560]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4" />
                        {item.label}
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="text-xs font-mono">{item.badge}</span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="p-4 border-t border-[#E8E2DC] space-y-2.5">
              <div className="px-1">
                <span className="text-xs font-semibold text-[#1F1B1A] block truncate">
                  {settings.professionalName}
                </span>
                <span className="text-[11px] text-[#6E6560] block truncate">
                  {auth.currentUser?.email || 'Administradora'}
                </span>
              </div>
              <PWAInstallButton variant="sidebar" />
              <button
                type="button"
                onClick={onSwitchToPublic}
                className="w-full py-2 text-xs font-medium border border-[#E8E2DC] rounded-lg"
              >
                Página pública
              </button>
              <button
                type="button"
                onClick={onBackToWelcome}
                className="w-full py-1.5 text-xs text-[#6E6560]"
              >
                Ir a bienvenida
              </button>
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="w-full py-2 text-xs text-rose-700"
              >
                Cerrar sesión
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-[#E8E2DC] px-5 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 border border-[#E8E2DC] rounded-lg"
              aria-label="Abrir menú"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <span className="text-xs text-[#6E6560] hidden sm:inline">
                {settings.businessName} /{' '}
              </span>
              <span className="text-sm font-semibold text-[#1F1B1A] truncate">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative p-2 border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63] transition-colors"
              aria-label="Notificaciones"
            >
              <Bell className="w-4 h-4 text-[#1F1B1A]" />
              {unreadNotifs.length > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#9D5C63] text-white text-[10px] font-mono flex items-center justify-center">
                  {unreadNotifs.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => openManualModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nueva cita
            </button>

            {/* Notifications popover */}
            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 bg-white border border-[#E8E2DC] rounded-xl shadow-lg z-40 overflow-hidden">
                <div className="px-4 py-3 border-b border-[#E8E2DC] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1F1B1A]">
                    Notificaciones ({unreadNotifs.length} sin leer)
                  </span>
                  {unreadNotifs.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void markAllNotificationsRead(unreadNotifs.map((n) => n.id))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9D5C63] hover:underline"
                    >
                      <Check className="w-3 h-3" />
                      Marcar leídas
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[#E8E2DC]">
                  {notifications.length === 0 ? (
                    <p className="p-6 text-center text-xs text-[#6E6560]">
                      No hay notificaciones recientes.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`p-3.5 text-xs ${n.read ? 'bg-white' : 'bg-[#F7ECEE]/40'}`}
                      >
                        <span className="font-semibold text-[#1F1B1A] block">
                          {n.title}
                        </span>
                        <span className="text-[#6E6560] block mt-0.5">{n.message}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="p-5 sm:p-8 flex-1 max-w-7xl w-full mx-auto">
          {/* DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Quick Actions */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openManualModal()}
                  className="px-3.5 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63]"
                >
                  + Agendar cita manual
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('clientas')}
                  className="px-3.5 py-2 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
                >
                  Registrar clienta
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('calendario')}
                  className="px-3.5 py-2 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
                >
                  Consultar calendario
                </button>
                <button
                  type="button"
                  onClick={() => setShareScheduleOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#F7ECEE] text-[#7E454B] border border-[#DFC5C8] rounded-lg hover:bg-[#9D5C63] hover:text-white transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Compartir agenda semanal
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('servicios')}
                  className="px-3.5 py-2 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
                >
                  Administrar servicios
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAptStatusFilter('nuevas');
                    setActiveTab('citas');
                  }}
                  className="px-3.5 py-2 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
                >
                  Revisar solicitudes ({dashboardStats.newRequestsCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('pagos')}
                  className="px-3.5 py-2 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
                >
                  Consultar pagos ({dashboardStats.receiptsToVerifyCount} por verificar)
                </button>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 tabular-nums">
                <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
                  <span className="text-xs text-[#6E6560] block">Citas hoy</span>
                  <span className="text-2xl font-semibold text-[#1F1B1A] mt-1 block">
                    {dashboardStats.todayApts.length}
                  </span>
                  <span className="text-[11px] text-[#6E6560] mt-1 block">
                    {dashboardStats.todayFreeSlots} libres · {dashboardStats.todayBusySlots} ocupados
                  </span>
                </div>

                <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
                  <span className="text-xs text-[#6E6560] block">Próxima clienta</span>
                  {dashboardStats.nextClient ? (
                    <>
                      <span className="text-base font-semibold text-[#1F1B1A] mt-1 block truncate">
                        {resolveClientName(dashboardStats.nextClient)}
                      </span>
                      <span className="text-[11px] text-[#9D5C63] mt-0.5 block">
                        {dashboardStats.nextClient.date === today
                          ? 'Hoy'
                          : dashboardStats.nextClient.date}{' '}
                        · {formatTime12h(dashboardStats.nextClient.startMinutes)}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm text-[#6E6560] mt-2 block">Sin próximas citas</span>
                  )}
                </div>

                <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
                  <span className="text-xs text-[#6E6560] block">Ingresos registrados</span>
                  <span className="text-2xl font-semibold text-emerald-700 mt-1 block">
                    {formatCOP(dashboardStats.totalRevenue)}
                  </span>
                  <span className="text-[11px] text-[#6E6560] mt-1 block">
                    Semana: {dashboardStats.weekCount} citas activas
                  </span>
                </div>

                <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
                  <span className="text-xs text-[#6E6560] block">Comprobantes / anticipos</span>
                  <span className="text-2xl font-semibold text-[#9D5C63] mt-1 block">
                    {dashboardStats.receiptsToVerifyCount} / {dashboardStats.pendingDepositsCount}
                  </span>
                  <span className="text-[11px] text-[#6E6560] mt-1 block">
                    Por verificar / anticipo pendiente
                  </span>
                </div>
              </div>

              {/* Status Counters Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-white border border-[#E8E2DC] rounded-xl p-4 text-sm tabular-nums">
                <div>
                  <span className="text-xs text-[#6E6560] block">Solicitudes nuevas</span>
                  <span className="font-semibold text-[#1F1B1A]">{dashboardStats.newRequestsCount}</span>
                </div>
                <div>
                  <span className="text-xs text-[#6E6560] block">Citas pendientes</span>
                  <span className="font-semibold text-amber-700">{dashboardStats.pendingCount}</span>
                </div>
                <div>
                  <span className="text-xs text-[#6E6560] block">Citas confirmadas</span>
                  <span className="font-semibold text-emerald-700">{dashboardStats.confirmedCount}</span>
                </div>
                <div>
                  <span className="text-xs text-[#6E6560] block">Citas canceladas</span>
                  <span className="font-semibold text-rose-700">{dashboardStats.cancelledCount}</span>
                </div>
              </div>

              {/* Today's Agenda + Upcoming + Available Slots */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
                      Próximas citas
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('calendario')}
                      className="text-xs font-medium text-[#9D5C63] hover:underline"
                    >
                      Calendario semanal
                    </button>
                  </div>

                  {dashboardStats.upcomingApts.length === 0 ? (
                    <div className="py-8 text-center text-sm text-[#6E6560]">
                      No tienes próximas citas activas registradas.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E8E2DC] border border-[#E8E2DC] rounded-lg">
                      {dashboardStats.upcomingApts.map((apt) => (
                        <button
                          key={apt.id}
                          type="button"
                          onClick={() => setSelectedAppointmentId(apt.id)}
                          className="w-full text-left p-4 hover:bg-[#FAF8F6] flex flex-wrap items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-4">
                            <div className="w-24 shrink-0 tabular-nums">
                              <span className="font-mono text-xs text-[#6E6560] block">
                                {apt.date === today ? 'Hoy' : apt.date}
                              </span>
                              <span className="font-mono text-sm font-semibold text-[#1F1B1A]">
                                {formatTime12h(apt.startMinutes)}
                              </span>
                            </div>
                            <div>
                              <span className="font-medium text-sm text-[#1F1B1A] block">
                                {resolveClientName(apt)}
                              </span>
                              <span className="text-xs text-[#6E6560]">{apt.serviceName}</span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <AppointmentStatusTag status={apt.appointmentStatus} />
                            <PaymentStatusTag status={apt.paymentStatus} />
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
                      Horarios disponibles hoy
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('disponibilidad')}
                      className="text-xs font-medium text-[#9D5C63] hover:underline"
                    >
                      Ajustar horario
                    </button>
                  </div>

                  {!dashboardStats.todayDayEnabled ? (
                    <div className="py-6 text-center text-xs text-[#6E6560] bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg">
                      Hoy figura como día sin atención programada (Lunes a Sábado según tu disponibilidad).
                    </div>
                  ) : dashboardStats.availableTodaySlots.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[#6E6560] bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg">
                      Todos los espacios de hoy están cubiertos.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-xs text-[#6E6560]">
                        Haz clic en cualquier espacio libre para registrar una cita manual:
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {dashboardStats.availableTodaySlots.map((slot) => (
                          <button
                            key={slot.startMinutes}
                            type="button"
                            onClick={() => openManualModal(today)}
                            className="py-2 px-3 rounded-lg border border-[#E8E2DC] bg-[#FAF8F6] text-xs font-medium text-[#1F1B1A] hover:border-[#9D5C63] hover:bg-[#F7ECEE]/50 tabular-nums transition-colors"
                          >
                            {formatTime12h(slot.startMinutes)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* APPOINTMENTS TABLE */}
          {activeTab === 'citas' && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E8E2DC] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-[#6E6560] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={aptSearch}
                    onChange={(e) => setAptSearch(e.target.value)}
                    placeholder="Buscar por clienta, celular, servicio o código..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                  />
                </div>

                <select
                  value={aptStatusFilter}
                  onChange={(e) => setAptStatusFilter(e.target.value)}
                  className="px-3 py-2 text-xs bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                >
                  <option value="todos">Todos los estados</option>
                  <option value="nuevas">Solicitudes y pendientes</option>
                  {(
                    [
                      'solicitud_recibida',
                      'pendiente_anticipo',
                      'confirmada',
                      'reprogramada',
                      'realizada',
                      'cancelada',
                      'no_asistio',
                      'vencida',
                    ] as AppointmentStatus[]
                  ).map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-white border border-[#E8E2DC] rounded-xl overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#FAF8F6] border-b border-[#E8E2DC] text-xs text-[#6E6560]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Fecha y hora</th>
                      <th className="px-4 py-3 font-medium">Clienta</th>
                      <th className="px-4 py-3 font-medium">Servicio</th>
                      <th className="px-4 py-3 font-medium">Estado cita</th>
                      <th className="px-4 py-3 font-medium">Estado pago</th>
                      <th className="px-4 py-3 font-medium text-right">Saldo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E2DC]">
                    {filteredAppointments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-xs text-[#6E6560]">
                          No hay citas que coincidan con los filtros seleccionados.
                        </td>
                      </tr>
                    ) : (
                      filteredAppointments.map((apt) => (
                        <tr
                          key={apt.id}
                          onClick={() => setSelectedAppointmentId(apt.id)}
                          className="hover:bg-[#FAF8F6] cursor-pointer"
                        >
                          <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                            <span className="font-mono text-xs text-[#1F1B1A] block">
                              {apt.date}
                            </span>
                            <span className="text-xs text-[#6E6560]">
                              {formatTime12h(apt.startMinutes)}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-medium text-[#1F1B1A] block">
                              {resolveClientName(apt)}
                            </span>
                            <span className="text-xs text-[#6E6560] font-mono">
                              {apt.clientPhone}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-[#1F1B1A]">{apt.serviceName}</td>
                          <td className="px-4 py-3">
                            <AppointmentStatusTag status={apt.appointmentStatus} />
                          </td>
                          <td className="px-4 py-3">
                            <PaymentStatusTag status={apt.paymentStatus} />
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {formatCOP(apt.balanceDue)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'calendario' && (
            <AdminCalendarView
              appointments={appointments}
              busySlots={busySlots}
              settings={settings}
              onSelectAppointment={(apt) => setSelectedAppointmentId(apt.id)}
              onNewManualAppointment={(date) => openManualModal(date)}
            />
          )}

          {activeTab === 'clientas' && (
            <AdminClientsView
              clients={clients}
              appointments={appointments}
              payments={payments}
              whatsappVerifications={whatsappVerifications}
              onSelectAppointment={(apt) => setSelectedAppointmentId(apt.id)}
              onBookForClient={(clientId) => openManualModal(undefined, clientId)}
            />
          )}

          {activeTab === 'servicios' && <AdminServicesView services={services} />}

          {activeTab === 'disponibilidad' && (
            <AdminAvailabilityView settings={settings} busySlots={busySlots} />
          )}

          {activeTab === 'pagos' && (
            <AdminPaymentsView
              payments={payments}
              appointments={appointments}
              paymentSettings={paymentSettings}
              onSelectAppointment={(apt) => setSelectedAppointmentId(apt.id)}
            />
          )}

          {activeTab === 'espera' && (
            <AdminWaitlistView
              waitlist={waitlist}
              busySlots={busySlots}
              settings={settings}
            />
          )}

          {activeTab === 'reportes' && (
            <AdminReportsView appointments={appointments} services={services} clients={clients} />
          )}

          {activeTab === 'seguridad' && (
            <AdminSecurityView onRefreshAuth={onRefreshAuth} />
          )}

          {activeTab === 'configuracion' && (
            <AdminSettingsView
              settings={settings}
              services={services}
              onOpenServicesTab={() => setActiveTab('servicios')}
              onOpenSecurityTab={() => setActiveTab('seguridad')}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      {selectedAppointment && (
        <AppointmentDetailModal
          appointment={selectedAppointment}
          services={services}
          settings={settings}
          busySlots={busySlots}
          payments={payments}
          onClose={() => setSelectedAppointmentId(null)}
        />
      )}

      {manualModalOpen && (
        <ManualAppointmentModal
          services={services}
          clients={clients}
          settings={settings}
          busySlots={busySlots}
          initialDate={manualInitialDate}
          initialClientId={manualInitialClientId}
          onClose={() => setManualModalOpen(false)}
        />
      )}

      {shareScheduleOpen && (
        <WeeklyScheduleShareModal
          initialWeekMonday={getMondayOfWeek(today)}
          settings={settings}
          appointments={appointments}
          busySlots={busySlots}
          onClose={() => setShareScheduleOpen(false)}
        />
      )}
    </div>
  );
}
