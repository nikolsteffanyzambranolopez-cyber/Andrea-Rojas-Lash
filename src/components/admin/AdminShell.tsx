import { useEffect, useMemo, useState } from 'react';
import { signOut } from 'firebase/auth';
import {
  collection,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Bell,
  Calendar,
  CalendarDays,
  Check,
  Clock,
  ExternalLink,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  Share2,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../../firebase';
import {
  ensureAdminAndInitialData,
  markAllNotificationsRead,
  syncPublicUpdatesAndExpirations,
} from '../../services/bookingEngine';
import {
  APPOINTMENT_STATUS_META,
  type AdminNotification,
  type Appointment,
  type AppointmentStatus,
  type BusinessPublicSettings,
  type BusySlot,
  type ClientProfile,
  type PublicBooking,
  type ServiceItem,
  type WhatsAppVerification,
} from '../../types/beautyAgenda';
import {
  formatShortDateEs,
  formatTime12h,
  getMondayOfWeek,
  todayDateStr,
} from '../../utils/formatters';
import { AppointmentStatusTag } from '../StatusLabel';
import { PWAInstallButton } from '../PWAInstallButton';
import { StudioImage } from '../StudioImage';
import { AdminAvailabilityView } from './AdminAvailabilityView';
import { AdminCalendarView } from './AdminCalendarView';
import { AdminClientsView } from './AdminClientsView';
import { AdminServicesView } from './AdminServicesView';
import { AdminSettingsView } from './AdminSettingsView';
import { AppointmentDetailModal } from './AppointmentDetailModal';
import { ManualAppointmentModal } from './ManualAppointmentModal';
import { WeeklyScheduleShareModal } from './WeeklyScheduleShareModal';

type AdminTab = 'inicio' | 'agenda' | 'clientas' | 'servicios' | 'configuracion';
type AgendaSubTab = 'calendario' | 'citas' | 'horarios';

interface AdminShellProps {
  settings: BusinessPublicSettings;
  services: ServiceItem[];
  busySlots: BusySlot[];
  onRefreshAuth: () => Promise<void>;
  onBackToWelcome: () => void;
  onSwitchToPublic: () => void;
}

const PENDING_CONFIRMATION_STATUSES: AppointmentStatus[] = [
  'solicitud_recibida',
  'pendiente_aprobacion',
  'pendiente_anticipo',
];

export function AdminShell({
  settings,
  services,
  busySlots,
  onRefreshAuth,
  onBackToWelcome,
  onSwitchToPublic,
}: AdminShellProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('inicio');
  const [agendaSubTab, setAgendaSubTab] = useState<AgendaSubTab>('calendario');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  // Live collections
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [publicBookings, setPublicBookings] = useState<PublicBooking[]>([]);
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [whatsappVerifications, setWhatsappVerifications] = useState<WhatsAppVerification[]>([]);

  // Modals
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string | null>(null);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualInitialDate, setManualInitialDate] = useState<string | undefined>(undefined);
  const [manualInitialClientId, setManualInitialClientId] = useState<string | undefined>(undefined);
  const [shareScheduleOpen, setShareScheduleOpen] = useState(false);

  // Appointments list filters inside Agenda -> Citas y solicitudes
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
      unsubNotifs();
      unsubVerifications();
    };
  }, []);

  // Reconcile client actions, returning-client names & WhatsApp verifications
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

  // Simplified Inicio summary metrics
  const homeSummary = useMemo(() => {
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

    const upcomingApts = appointments
      .filter(
        (a) =>
          (a.date > today || (a.date === today && a.startMinutes >= nowMins - 15)) &&
          !['cancelada', 'vencida', 'realizada', 'no_asistio'].includes(a.appointmentStatus)
      )
      .sort((a, b) =>
        a.date === b.date ? a.startMinutes - b.startMinutes : a.date.localeCompare(b.date)
      );

    const nextAppointment = upcomingApts[0] || null;

    const pendingRequests = appointments
      .filter((a) => PENDING_CONFIRMATION_STATUSES.includes(a.appointmentStatus))
      .sort((a, b) =>
        a.date === b.date ? a.startMinutes - b.startMinutes : a.date.localeCompare(b.date)
      );

    return {
      todayApts,
      nextAppointment,
      pendingRequests,
      upcomingApts: upcomingApts.slice(0, 6),
    };
  }, [appointments, today]);

  const filteredAppointments = useMemo(() => {
    const q = aptSearch.trim().toLowerCase();
    return appointments
      .filter((a) => {
        if (aptStatusFilter !== 'todos') {
          if (aptStatusFilter === 'pendientes') {
            if (!PENDING_CONFIRMATION_STATUSES.includes(a.appointmentStatus)) {
              return false;
            }
          } else if (a.appointmentStatus !== aptStatusFilter) {
            return false;
          }
        }
        if (!q) return true;
        const resolvedName = resolveClientName(a).toLowerCase();
        return (
          resolvedName.includes(q) ||
          a.clientPhone.toLowerCase().includes(q) ||
          a.serviceName.toLowerCase().includes(q) ||
          a.trackingCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        a.date === b.date ? b.startMinutes - a.startMinutes : b.date.localeCompare(a.date)
      );
  }, [appointments, aptSearch, aptStatusFilter, clientMap]);

  // Strictly 5 top-level sections
  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'inicio', label: 'Inicio', icon: LayoutDashboard },
    {
      id: 'agenda',
      label: 'Agenda',
      icon: CalendarDays,
      badge: homeSummary.pendingRequests.length,
    },
    {
      id: 'clientas',
      label: 'Clientas',
      icon: Users,
      badge: pendingVerificationsCount,
    },
    { id: 'servicios', label: 'Servicios', icon: Sparkles },
    { id: 'configuracion', label: 'Configuración', icon: Settings },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label || 'Panel';

  const openManualModal = (date?: string, clientId?: string) => {
    setManualInitialDate(date);
    setManualInitialClientId(clientId);
    setManualModalOpen(true);
  };

  const openPendingInAgenda = () => {
    setAptStatusFilter('pendientes');
    setAgendaSubTab('citas');
    setActiveTab('agenda');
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
                        <span className="text-xs font-mono font-semibold text-[#9D5C63]">
                          {item.badge}
                        </span>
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
        <header className="h-16 bg-white border-b border-[#E8E2DC] px-4 sm:px-8 flex items-center justify-between gap-3 sticky top-0 z-20">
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

          <div className="flex items-center gap-2.5 shrink-0 relative">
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] transition-colors whitespace-nowrap shrink-0"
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

        <main className="p-4 sm:p-8 flex-1 max-w-7xl w-full mx-auto">
          {/* 1. INICIO */}
          {activeTab === 'inicio' && (
            <div className="space-y-6">
              {/* Quick Access */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openManualModal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Crear una cita
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAgendaSubTab('calendario');
                    setActiveTab('agenda');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-medium bg-white border border-[#E8E2DC] text-[#1F1B1A] rounded-lg hover:border-[#9D5C63] transition-colors"
                >
                  <CalendarDays className="w-4 h-4 text-[#9D5C63]" />
                  Consultar agenda
                </button>
              </div>

              {/* Essential 3 Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
                <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
                  <span className="text-xs text-[#6E6560] block">Citas del día</span>
                  <span className="text-2xl font-semibold text-[#1F1B1A] mt-1 block">
                    {homeSummary.todayApts.length}
                  </span>
                  <span className="text-[11px] text-[#6E6560] mt-1 block capitalize">
                    Hoy · {formatShortDateEs(today)}
                  </span>
                </div>

                <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
                  <span className="text-xs text-[#6E6560] block">Próxima cita</span>
                  {homeSummary.nextAppointment ? (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedAppointmentId(homeSummary.nextAppointment!.id)
                      }
                      className="text-left w-full group mt-1"
                    >
                      <span className="text-base font-semibold text-[#1F1B1A] group-hover:text-[#9D5C63] block truncate">
                        {resolveClientName(homeSummary.nextAppointment)}
                      </span>
                      <span className="text-xs text-[#6E6560] block truncate">
                        {homeSummary.nextAppointment.serviceName}
                      </span>
                      <span className="text-[11px] font-medium text-[#9D5C63] mt-0.5 block">
                        {homeSummary.nextAppointment.date === today
                          ? 'Hoy'
                          : formatShortDateEs(homeSummary.nextAppointment.date)}{' '}
                        · {formatTime12h(homeSummary.nextAppointment.startMinutes)}
                      </span>
                    </button>
                  ) : (
                    <span className="text-sm text-[#6E6560] mt-2 block">
                      Sin próximas citas activas
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={openPendingInAgenda}
                  className="bg-white border border-[#E8E2DC] hover:border-[#9D5C63] rounded-xl p-5 text-left transition-colors"
                >
                  <span className="text-xs text-[#6E6560] block">
                    Solicitudes pendientes de confirmación
                  </span>
                  <span className="text-2xl font-semibold text-[#9D5C63] mt-1 block">
                    {homeSummary.pendingRequests.length}
                  </span>
                  <span className="text-[11px] text-[#9D5C63] font-medium mt-1 block">
                    {homeSummary.pendingRequests.length > 0
                      ? 'Revisar y confirmar en Agenda →'
                      : 'Todo al día'}
                  </span>
                </button>
              </div>

              {/* Clean 2-Column Agenda Overview: Citas del día + Próximas citas */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E8E2DC] rounded-xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
                      Citas de hoy
                    </h3>
                    <button
                      type="button"
                      onClick={() => openManualModal(today)}
                      className="text-xs font-medium text-[#9D5C63] hover:underline"
                    >
                      + Agendar hoy
                    </button>
                  </div>

                  {homeSummary.todayApts.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#6E6560]">
                      No tienes citas programadas para hoy.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E8E2DC] border border-[#E8E2DC] rounded-lg">
                      {homeSummary.todayApts.map((apt) => (
                        <button
                          key={apt.id}
                          type="button"
                          onClick={() => setSelectedAppointmentId(apt.id)}
                          className="w-full text-left p-3.5 sm:p-4 hover:bg-[#FAF8F6] flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="font-mono text-sm font-semibold text-[#1F1B1A] tabular-nums shrink-0">
                              {formatTime12h(apt.startMinutes)}
                            </span>
                            <div className="min-w-0">
                              <span className="font-medium text-sm text-[#1F1B1A] block truncate">
                                {resolveClientName(apt)}
                              </span>
                              <span className="text-xs text-[#6E6560] block truncate">
                                {apt.serviceName}
                              </span>
                            </div>
                          </div>
                          <AppointmentStatusTag status={apt.appointmentStatus} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-[#E8E2DC] rounded-xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
                      Próximas citas
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setAgendaSubTab('calendario');
                        setActiveTab('agenda');
                      }}
                      className="text-xs font-medium text-[#9D5C63] hover:underline"
                    >
                      Ver agenda semanal
                    </button>
                  </div>

                  {homeSummary.upcomingApts.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#6E6560]">
                      No tienes próximas citas activas registradas.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E8E2DC] border border-[#E8E2DC] rounded-lg">
                      {homeSummary.upcomingApts.map((apt) => (
                        <button
                          key={apt.id}
                          type="button"
                          onClick={() => setSelectedAppointmentId(apt.id)}
                          className="w-full text-left p-3.5 sm:p-4 hover:bg-[#FAF8F6] flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-20 shrink-0 tabular-nums">
                              <span className="text-[11px] text-[#6E6560] block capitalize">
                                {apt.date === today ? 'Hoy' : formatShortDateEs(apt.date)}
                              </span>
                              <span className="font-mono text-xs sm:text-sm font-semibold text-[#1F1B1A]">
                                {formatTime12h(apt.startMinutes)}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <span className="font-medium text-sm text-[#1F1B1A] block truncate">
                                {resolveClientName(apt)}
                              </span>
                              <span className="text-xs text-[#6E6560] block truncate">
                                {apt.serviceName}
                              </span>
                            </div>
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

          {/* 2. AGENDA (Calendario semanal, Citas y solicitudes, Horarios y bloqueos, Compartir imagen) */}
          {activeTab === 'agenda' && (
            <div className="space-y-5">
              <div className="bg-white border border-[#E8E2DC] rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAgendaSubTab('calendario')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors ${
                      agendaSubTab === 'calendario'
                        ? 'bg-[#1F1B1A] text-white'
                        : 'text-[#6E6560] hover:bg-[#FAF8F6] hover:text-[#1F1B1A]'
                    }`}
                  >
                    <Calendar className="w-4 h-4" />
                    Calendario semanal
                  </button>
                  <button
                    type="button"
                    onClick={() => setAgendaSubTab('citas')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors ${
                      agendaSubTab === 'citas'
                        ? 'bg-[#1F1B1A] text-white'
                        : 'text-[#6E6560] hover:bg-[#FAF8F6] hover:text-[#1F1B1A]'
                    }`}
                  >
                    <ListChecks className="w-4 h-4" />
                    Citas y solicitudes
                    {homeSummary.pendingRequests.length > 0 && (
                      <span
                        className={`ml-1 px-1.5 py-0.5 text-[10px] font-mono rounded ${
                          agendaSubTab === 'citas'
                            ? 'bg-white/20 text-white'
                            : 'bg-[#F7ECEE] text-[#7E454B]'
                        }`}
                      >
                        {homeSummary.pendingRequests.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAgendaSubTab('horarios')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors ${
                      agendaSubTab === 'horarios'
                        ? 'bg-[#1F1B1A] text-white'
                        : 'text-[#6E6560] hover:bg-[#FAF8F6] hover:text-[#1F1B1A]'
                    }`}
                  >
                    <Clock className="w-4 h-4" />
                    Horarios y bloqueos
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShareScheduleOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#F7ECEE] text-[#7E454B] border border-[#DFC5C8] rounded-lg hover:bg-[#9D5C63] hover:text-white transition-colors whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Compartir agenda semanal
                </button>
              </div>

              {agendaSubTab === 'calendario' && (
                <AdminCalendarView
                  appointments={appointments}
                  busySlots={busySlots}
                  settings={settings}
                  onSelectAppointment={(apt) => setSelectedAppointmentId(apt.id)}
                  onNewManualAppointment={(date) => openManualModal(date)}
                />
              )}

              {agendaSubTab === 'citas' && (
                <div className="space-y-4">
                  <div className="bg-white border border-[#E8E2DC] rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="relative flex-1 min-w-[200px]">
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
                        <option value="pendientes">Pendientes de confirmación</option>
                        {(
                          [
                            'solicitud_recibida',
                            'pendiente_aprobacion',
                            'confirmada',
                            'reprogramada',
                            'en_atencion',
                            'realizada',
                            'cancelada',
                            'no_asistio',
                          ] as AppointmentStatus[]
                        ).map((st) => (
                          <option key={st} value={st}>
                            {APPOINTMENT_STATUS_META[st]?.label || st}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAptStatusFilter('todos')}
                        className={`px-3 py-1 text-xs rounded-md border ${
                          aptStatusFilter === 'todos'
                            ? 'bg-[#1F1B1A] text-white border-[#1F1B1A]'
                            : 'bg-[#FAF8F6] text-[#6E6560] border-[#E8E2DC]'
                        }`}
                      >
                        Todas ({appointments.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setAptStatusFilter('pendientes')}
                        className={`px-3 py-1 text-xs rounded-md border ${
                          aptStatusFilter === 'pendientes'
                            ? 'bg-[#9D5C63] text-white border-[#9D5C63]'
                            : 'bg-[#FAF8F6] text-[#6E6560] border-[#E8E2DC]'
                        }`}
                      >
                        Pendientes de confirmación ({homeSummary.pendingRequests.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setAptStatusFilter('confirmada')}
                        className={`px-3 py-1 text-xs rounded-md border ${
                          aptStatusFilter === 'confirmada'
                            ? 'bg-[#1F1B1A] text-white border-[#1F1B1A]'
                            : 'bg-[#FAF8F6] text-[#6E6560] border-[#E8E2DC]'
                        }`}
                      >
                        Confirmadas
                      </button>
                    </div>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-2.5">
                    {filteredAppointments.length === 0 ? (
                      <div className="bg-white border border-[#E8E2DC] rounded-xl p-8 text-center text-xs text-[#6E6560]">
                        No hay citas que coincidan con los filtros seleccionados.
                      </div>
                    ) : (
                      filteredAppointments.map((apt) => (
                        <button
                          key={apt.id}
                          type="button"
                          onClick={() => setSelectedAppointmentId(apt.id)}
                          className="w-full text-left bg-white border border-[#E8E2DC] rounded-xl p-4 space-y-2 hover:border-[#9D5C63]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-[#1F1B1A] tabular-nums">
                              {apt.date} · {formatTime12h(apt.startMinutes)}
                            </span>
                            <AppointmentStatusTag status={apt.appointmentStatus} />
                          </div>
                          <div>
                            <span className="font-semibold text-sm text-[#1F1B1A] block">
                              {resolveClientName(apt)}
                            </span>
                            <span className="text-xs text-[#6E6560] block">
                              {apt.serviceName} · <span className="font-mono">{apt.clientPhone}</span>
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>

                  {/* Desktop Table (No payment status, no saldo) */}
                  <div className="hidden md:block bg-white border border-[#E8E2DC] rounded-xl overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-[#FAF8F6] border-b border-[#E8E2DC] text-xs text-[#6E6560]">
                        <tr>
                          <th className="px-4 py-3 font-medium">Fecha y hora</th>
                          <th className="px-4 py-3 font-medium">Clienta</th>
                          <th className="px-4 py-3 font-medium">Servicio</th>
                          <th className="px-4 py-3 font-medium">Estado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8E2DC]">
                        {filteredAppointments.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-10 text-center text-xs text-[#6E6560]">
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
                              <td className="px-4 py-3 text-xs text-[#1F1B1A]">
                                {apt.serviceName}
                              </td>
                              <td className="px-4 py-3">
                                <AppointmentStatusTag status={apt.appointmentStatus} />
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {agendaSubTab === 'horarios' && (
                <AdminAvailabilityView settings={settings} busySlots={busySlots} />
              )}
            </div>
          )}

          {/* 3. CLIENTAS */}
          {activeTab === 'clientas' && (
            <AdminClientsView
              clients={clients}
              appointments={appointments}
              whatsappVerifications={whatsappVerifications}
              onSelectAppointment={(apt) => setSelectedAppointmentId(apt.id)}
              onBookForClient={(clientId) => openManualModal(undefined, clientId)}
            />
          )}

          {/* 4. SERVICIOS */}
          {activeTab === 'servicios' && <AdminServicesView services={services} />}

          {/* 5. CONFIGURACIÓN */}
          {activeTab === 'configuracion' && (
            <AdminSettingsView
              settings={settings}
              busySlots={busySlots}
              onRefreshAuth={onRefreshAuth}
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
