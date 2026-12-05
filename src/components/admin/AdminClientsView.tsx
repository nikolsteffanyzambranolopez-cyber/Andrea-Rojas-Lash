import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, CheckCircle2, MessageCircle, Plus, Search, User } from 'lucide-react';
import {
  approveWhatsAppVerificationAdmin,
  saveClientProfileAdmin,
} from '../../services/bookingEngine';
import type {
  Appointment,
  ClientProfile,
  PaymentRecord,
  WhatsAppVerification,
} from '../../types/beautyAgenda';
import {
  formatCOP,
  formatTime12h,
  normalizePhoneKey,
  todayDateStr,
} from '../../utils/formatters';
import { AppointmentStatusTag, PaymentStatusTag } from '../StatusLabel';

interface AdminClientsViewProps {
  clients: ClientProfile[];
  appointments: Appointment[];
  payments: PaymentRecord[];
  whatsappVerifications: WhatsAppVerification[];
  onSelectAppointment: (apt: Appointment) => void;
  onBookForClient: (clientId: string) => void;
}

export function AdminClientsView({
  clients,
  appointments,
  payments,
  whatsappVerifications,
  onSelectAppointment,
  onBookForClient,
}: AdminClientsViewProps) {
  const [search, setSearch] = useState('');
  const [clientTypeFilter, setClientTypeFilter] = useState<'todas' | 'nueva' | 'recurrente'>('todas');
  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || '');
  const [showNewForm, setShowNewForm] = useState(false);

  // Create / Edit state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [preferences, setPreferences] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [approvingToken, setApprovingToken] = useState<string | null>(null);
  const [wvFeedback, setWvFeedback] = useState('');

  const clientClassificationMap = useMemo(() => {
    const map = new Map<string, { count: number; isReturning: boolean }>();
    for (const c of clients) {
      const norm = normalizePhoneKey(c.phoneKey || c.phone || '');
      const validApts = appointments.filter(
        (a) =>
          (a.clientId === c.id || (norm.length >= 7 && normalizePhoneKey(a.clientPhone) === norm)) &&
          a.appointmentStatus !== 'cancelada' &&
          a.appointmentStatus !== 'vencida'
      ).length;
      const count = Math.max(validApts, c.totalAppointments || 0);
      map.set(c.id, { count, isReturning: count >= 2 });
    }
    return map;
  }, [clients, appointments]);

  const clientTypeCounts = useMemo(() => {
    let nuevas = 0;
    let recurrentes = 0;
    for (const c of clients) {
      if (clientClassificationMap.get(c.id)?.isReturning) {
        recurrentes++;
      } else {
        nuevas++;
      }
    }
    return { nuevas, recurrentes };
  }, [clients, clientClassificationMap]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = normalizePhoneKey(search);
    return clients.filter((c) => {
      if (clientTypeFilter !== 'todas') {
        const isReturning = Boolean(clientClassificationMap.get(c.id)?.isReturning);
        if (clientTypeFilter === 'recurrente' && !isReturning) return false;
        if (clientTypeFilter === 'nueva' && isReturning) return false;
      }
      if (!q) return true;
      const nameMatch = c.fullName.toLowerCase().includes(q);
      const phoneMatch = c.phone.toLowerCase().includes(q);
      const normMatch =
        qDigits.length >= 3 &&
        normalizePhoneKey(c.phoneKey || c.phone || '').includes(qDigits);
      return nameMatch || phoneMatch || normMatch;
    });
  }, [clients, search, clientTypeFilter, clientClassificationMap]);

  const selectedClient = useMemo(
    () => filteredClients.find((c) => c.id === selectedClientId) || filteredClients[0] || null,
    [selectedClientId, filteredClients]
  );

  // Keep editable form fields synced whenever selectedClient changes
  useEffect(() => {
    if (showNewForm || !selectedClient) return;
    setFullName(selectedClient.fullName);
    setPhone(selectedClient.phone);
    setNotes(selectedClient.notes || '');
    setPreferences(selectedClient.preferences || '');
  }, [selectedClient?.id, showNewForm]);

  const clientAppointments = useMemo(() => {
    if (!selectedClient) return [];
    const norm = normalizePhoneKey(selectedClient.phoneKey || selectedClient.phone);
    return appointments
      .filter(
        (a) =>
          a.clientId === selectedClient.id ||
          (norm.length >= 7 && normalizePhoneKey(a.clientPhone) === norm)
      )
      .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
  }, [selectedClient, appointments]);

  const today = todayDateStr();

  const upcomingAppointments = useMemo(
    () =>
      clientAppointments
        .filter(
          (a) =>
            a.date >= today &&
            !['realizada', 'cancelada', 'no_asistio', 'vencida'].includes(
              a.appointmentStatus
            )
        )
        .sort((a, b) =>
          a.date === b.date ? a.startMinutes - b.startMinutes : a.date.localeCompare(b.date)
        ),
    [clientAppointments, today]
  );

  const pastAppointments = useMemo(() => {
    const upcomingIds = new Set(upcomingAppointments.map((a) => a.id));
    return clientAppointments.filter((a) => !upcomingIds.has(a.id));
  }, [clientAppointments, upcomingAppointments]);

  const clientPayments = useMemo(() => {
    const aptIds = new Set(clientAppointments.map((a) => a.id));
    return payments.filter((p) => aptIds.has(p.appointmentId));
  }, [clientAppointments, payments]);

  const stats = useMemo(() => {
    const completed = clientAppointments.filter((a) => a.appointmentStatus === 'realizada').length;
    const cancelled = clientAppointments.filter((a) => a.appointmentStatus === 'cancelada').length;
    const noShows = clientAppointments.filter((a) => a.appointmentStatus === 'no_asistio').length;
    const paid = clientAppointments.reduce((acc, a) => acc + (a.paidAmount || 0), 0);
    return {
      total: clientAppointments.length,
      completed,
      cancelled,
      noShows,
      paid,
    };
  }, [clientAppointments]);

  const pendingVerifications = useMemo(() => {
    const now = Date.now();
    return whatsappVerifications
      .filter((wv) => wv.status === 'pendiente' && wv.expiresAtMs > now)
      .sort((a, b) => b.expiresAtMs - a.expiresAtMs);
  }, [whatsappVerifications]);

  const startEdit = (c: ClientProfile) => {
    setShowNewForm(false);
    setSelectedClientId(c.id);
    setFullName(c.fullName);
    setPhone(c.phone);
    setNotes(c.notes || '');
    setPreferences(c.preferences || '');
    setFeedback('');
    setErrorMsg('');
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await saveClientProfileAdmin({
        id: showNewForm ? undefined : selectedClient?.id,
        fullName,
        phone,
        notes,
        preferences,
      });
      setShowNewForm(false);
      setFeedback('Perfil de clienta guardado correctamente.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar el perfil.';
      setErrorMsg(
        msg.replace('CLIENT_DUPLICATE:', '').replace('CLIENT_VALIDATION:', '')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleApproveWhatsApp = async (wv: WhatsAppVerification) => {
    setApprovingToken(wv.token);
    setWvFeedback('');
    try {
      const res = await approveWhatsAppVerificationAdmin({
        verification: wv,
        clients,
        appointments,
      });
      setWvFeedback(
        res.foundClient
          ? `Acceso temporal habilitado para ${res.clientName}. Ya puede ver su historial en su enlace.`
          : `Verificación aprobada para el número terminado en •••${wv.phoneKey.slice(-4)} (sin historial previo).`
      );
    } finally {
      setApprovingToken(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Pending WhatsApp Verifications Banner */}
      {(pendingVerifications.length > 0 || wvFeedback) && (
        <div className="bg-white border border-[#9D5C63]/35 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-[#9D5C63]" />
              <h3 className="text-sm font-semibold text-[#1F1B1A]">
                Solicitudes de verificación por WhatsApp ({pendingVerifications.length})
              </h3>
            </div>
            <span className="text-xs text-[#6E6560]">
              Aprueba para liberar temporalmente el historial y actualización de perfil de la clienta.
            </span>
          </div>

          {wvFeedback && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{wvFeedback}</span>
            </div>
          )}

          <div className="divide-y divide-[#E8E2DC] border border-[#E8E2DC] rounded-lg">
            {pendingVerifications.map((wv) => {
              const match = clients.find(
                (c) => normalizePhoneKey(c.phoneKey || c.phone || '') === wv.phoneKey
              );
              return (
                <div
                  key={wv.token}
                  className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <span className="text-sm font-medium text-[#1F1B1A] block">
                      {match ? match.fullName : 'Celular sin perfil previo'} ·{' '}
                      <span className="font-mono text-xs text-[#6E6560]">
                        {match ? match.phone : `•••${wv.phoneKey.slice(-4)}`}
                      </span>
                    </span>
                    <span className="text-[11px] text-[#6E6560] font-mono">
                      Token: {wv.token}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={approvingToken === wv.token}
                    onClick={() => void handleApproveWhatsApp(wv)}
                    className="px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    {approvingToken === wv.token
                      ? 'Aprobando...'
                      : 'Aprobar acceso temporal'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left directory */}
        <div className="lg:col-span-5 bg-white border border-[#E8E2DC] rounded-xl flex flex-col overflow-hidden">
          <div className="p-4 border-b border-[#E8E2DC] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#1F1B1A]">
                Mis clientas ({clients.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowNewForm(true);
                  setFullName('');
                  setPhone('');
                  setNotes('');
                  setPreferences('');
                  setFeedback('');
                  setErrorMsg('');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Nueva clienta
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-[#6E6560] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre o celular..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg text-[11px]">
              {[
                { id: 'todas', label: `Todas (${clients.length})` },
                { id: 'nueva', label: `Nuevas (${clientTypeCounts.nuevas})` },
                { id: 'recurrente', label: `Recurrentes (${clientTypeCounts.recurrentes})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setClientTypeFilter(tab.id as typeof clientTypeFilter)}
                  className={`flex-1 py-1.5 px-2 rounded-md font-medium transition-colors whitespace-nowrap ${
                    clientTypeFilter === tab.id
                      ? 'bg-white text-[#1F1B1A] shadow-sm'
                      : 'text-[#6E6560] hover:text-[#1F1B1A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#E8E2DC] max-h-[580px] overflow-y-auto">
            {filteredClients.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#6E6560]">
                No se encontraron clientas con ese criterio.
              </p>
            ) : (
              filteredClients.map((c) => {
                const isSel = !showNewForm && selectedClient?.id === c.id;
                const meta = clientClassificationMap.get(c.id) || {
                  count: c.totalAppointments || 0,
                  isReturning: (c.totalAppointments || 0) >= 2,
                };
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => startEdit(c)}
                    className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                      isSel ? 'bg-[#F7ECEE]/60' : 'hover:bg-[#FAF8F6]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[#1F1B1A] truncate">
                          {c.fullName}
                        </span>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-medium rounded-md border shrink-0 ${
                            meta.isReturning
                              ? 'bg-[#F7ECEE] text-[#7E454B] border-[#DFC5C8]'
                              : 'bg-sky-50 text-sky-800 border-sky-200'
                          }`}
                        >
                          {meta.isReturning ? 'Recurrente' : 'Nueva'}
                        </span>
                      </div>
                      <span className="text-xs text-[#6E6560] font-mono">{c.phone}</span>
                    </div>
                    <span className="text-xs text-[#6E6560] tabular-nums shrink-0">
                      {meta.count} {meta.count === 1 ? 'cita' : 'citas'}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right profile & history */}
        <div className="lg:col-span-7 space-y-6">
          {showNewForm ? (
            <form
              onSubmit={handleSaveClient}
              className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4"
            >
              <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
                Registrar nueva clienta
              </h3>
              {errorMsg && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                  {errorMsg}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#6E6560] mb-1">Nombre completo *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6E6560] mb-1">Número de celular *</label>
                  <input
                    type="tel"
                    required
                    minLength={7}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Ej. 300 456 7890"
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[#6E6560] mb-1">Preferencias de atención</label>
                  <input
                    type="text"
                    value={preferences}
                    onChange={(e) => setPreferences(e.target.value)}
                    placeholder="Ej. Curvatura D, longitud 11-13mm, adhesivo sensible..."
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[#6E6560] mb-1">Observaciones</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowNewForm(false)}
                  className="px-4 py-2 text-xs font-medium border border-[#E8E2DC] rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B]"
                >
                  {saving ? 'Guardando...' : 'Guardar clienta'}
                </button>
              </div>
            </form>
          ) : selectedClient ? (
            <>
              <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8E2DC] pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-[#F7ECEE] text-[#9D5C63] flex items-center justify-center shrink-0">
                      <User className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
                          {selectedClient.fullName}
                        </h3>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-medium rounded-md border ${
                            clientClassificationMap.get(selectedClient.id)?.isReturning
                              ? 'bg-[#F7ECEE] text-[#7E454B] border-[#DFC5C8]'
                              : 'bg-sky-50 text-sky-800 border-sky-200'
                          }`}
                        >
                          {clientClassificationMap.get(selectedClient.id)?.isReturning
                            ? 'Clienta recurrente'
                            : 'Clienta nueva'}
                        </span>
                      </div>
                      <p className="text-xs text-[#6E6560] font-mono">
                        {selectedClient.phone}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onBookForClient(selectedClient.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] transition-colors whitespace-nowrap shrink-0"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    Agendar nueva cita
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm tabular-nums bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-4">
                  <div>
                    <span className="text-[11px] text-[#6E6560] block">Citas</span>
                    <span className="font-semibold text-[#1F1B1A]">{stats.total}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[#6E6560] block">Realizadas</span>
                    <span className="font-semibold text-emerald-700">{stats.completed}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[#6E6560] block">Canceladas</span>
                    <span className="font-semibold text-rose-700">{stats.cancelled}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[#6E6560] block">Inasistencias</span>
                    <span className="font-semibold text-amber-700">{stats.noShows}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[#6E6560] block">Total abonado</span>
                    <span className="font-semibold text-[#1F1B1A]">{formatCOP(stats.paid)}</span>
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                    {errorMsg}
                  </div>
                )}

                {feedback && (
                  <p className="text-xs text-emerald-700">{feedback}</p>
                )}

                <form onSubmit={handleSaveClient} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[#6E6560] mb-1">Nombre completo *</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#6E6560] mb-1">Número de celular *</label>
                      <input
                        type="tel"
                        required
                        minLength={7}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-[#6E6560] mb-1">Preferencias de atención</label>
                    <input
                      type="text"
                      value={preferences}
                      onChange={(e) => setPreferences(e.target.value)}
                      placeholder="Curvatura, mapping, adhesivo preferido..."
                      className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#6E6560] mb-1">Observaciones</label>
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
                      className="px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] transition-colors"
                    >
                      {saving ? 'Guardando...' : 'Actualizar ficha'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Upcoming Appointments */}
              <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
                <h4 className="text-sm font-semibold text-[#1F1B1A]">
                  Próximas reservas ({upcomingAppointments.length})
                </h4>
                {upcomingAppointments.length === 0 ? (
                  <p className="text-xs text-[#6E6560]">
                    No tiene próximas reservas activas en agenda.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E8E2DC] border border-[#E8E2DC] rounded-lg">
                    {upcomingAppointments.map((apt) => (
                      <button
                        key={apt.id}
                        type="button"
                        onClick={() => onSelectAppointment(apt)}
                        className="w-full text-left p-3.5 hover:bg-[#FAF8F6] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <span className="text-sm font-medium text-[#1F1B1A] block">
                            {apt.serviceName}
                          </span>
                          <span className="text-xs text-[#6E6560] tabular-nums">
                            {apt.date} · {formatTime12h(apt.startMinutes)} · {formatCOP(apt.servicePrice)}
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

              {/* Appointment & Payment history */}
              <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
                <h4 className="text-sm font-semibold text-[#1F1B1A]">
                  Historial de citas y servicios ({pastAppointments.length})
                </h4>
                {pastAppointments.length === 0 ? (
                  <p className="text-xs text-[#6E6560]">Sin historial de citas anteriores aún.</p>
                ) : (
                  <div className="divide-y divide-[#E8E2DC] border border-[#E8E2DC] rounded-lg">
                    {pastAppointments.map((apt) => (
                      <button
                        key={apt.id}
                        type="button"
                        onClick={() => onSelectAppointment(apt)}
                        className="w-full text-left p-3.5 hover:bg-[#FAF8F6] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <span className="text-sm font-medium text-[#1F1B1A] block">
                            {apt.serviceName}
                          </span>
                          <span className="text-xs text-[#6E6560] tabular-nums">
                            {apt.date} · {formatTime12h(apt.startMinutes)} · {formatCOP(apt.servicePrice)}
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

                {clientPayments.length > 0 && (
                  <div className="pt-2 space-y-2">
                    <h5 className="text-xs font-semibold text-[#6E6560]">
                      Historial de pagos y anticipos
                    </h5>
                    <div className="divide-y divide-[#E8E2DC] border border-[#E8E2DC] rounded-lg">
                      {clientPayments.map((p) => (
                        <div key={p.id} className="p-3 flex items-center justify-between text-xs tabular-nums">
                          <span>
                            {p.method.toUpperCase()} {p.reference ? `· Ref ${p.reference}` : ''}
                          </span>
                          <span className="font-semibold text-[#1F1B1A]">
                            {formatCOP(p.amount)} · {p.verificationStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="bg-white border border-[#E8E2DC] rounded-xl p-10 text-center text-sm text-[#6E6560]">
              Selecciona una clienta o registra una nueva para ver su ficha completa.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
