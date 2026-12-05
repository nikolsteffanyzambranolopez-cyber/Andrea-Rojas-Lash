import { useMemo, useState } from 'react';
import type { Appointment, ClientProfile, ServiceItem } from '../../types/beautyAgenda';
import { addDaysToDateStr, formatCOP, normalizePhoneKey, todayDateStr } from '../../utils/formatters';

interface AdminReportsViewProps {
  appointments: Appointment[];
  services: ServiceItem[];
  clients: ClientProfile[];
}

export function AdminReportsView({ appointments, services, clients }: AdminReportsViewProps) {
  const today = todayDateStr();
  const [range, setRange] = useState<'semana' | 'mes' | '30d' | 'todo' | 'personalizado'>('mes');
  const [customStart, setCustomStart] = useState<string>(`${today.slice(0, 7)}-01`);
  const [customEnd, setCustomEnd] = useState<string>(today);
  const [serviceFilter, setServiceFilter] = useState<string>('todos');

  const dateBounds = useMemo(() => {
    if (range === 'semana') {
      return { start: addDaysToDateStr(today, -6), end: '9999-12-31' };
    }
    if (range === '30d') {
      return { start: addDaysToDateStr(today, -29), end: '9999-12-31' };
    }
    if (range === 'mes') {
      return { start: `${today.slice(0, 7)}-01`, end: '9999-12-31' };
    }
    if (range === 'personalizado') {
      const s = customStart || '2000-01-01';
      const e = customEnd || '9999-12-31';
      return s <= e ? { start: s, end: e } : { start: e, end: s };
    }
    return { start: '2000-01-01', end: '9999-12-31' };
  }, [range, customStart, customEnd, today]);

  const filtered = useMemo(() => {
    return appointments.filter((a) => {
      if (a.date < dateBounds.start || a.date > dateBounds.end) return false;
      if (serviceFilter !== 'todos' && a.serviceId !== serviceFilter) return false;
      return true;
    });
  }, [appointments, dateBounds, serviceFilter]);

  const metrics = useMemo(() => {
    const total = filtered.length;
    const completed = filtered.filter((a) => a.appointmentStatus === 'realizada').length;
    const cancelled = filtered.filter((a) => a.appointmentStatus === 'cancelada').length;
    const noShows = filtered.filter((a) => a.appointmentStatus === 'no_asistio').length;

    // Scheduled value excludes cancelled / expired / no-show
    const activeForBilling = filtered.filter(
      (a) =>
        a.appointmentStatus !== 'cancelada' &&
        a.appointmentStatus !== 'vencida' &&
        a.appointmentStatus !== 'no_asistio'
    );
    const scheduledValue = activeForBilling.reduce((s, a) => s + a.servicePrice, 0);
    // Actual received money (paidAmount already includes deposits + installments without double counting)
    const receivedRevenue = filtered.reduce((s, a) => s + (a.paidAmount || 0), 0);
    const depositsReceived = filtered
      .filter((a) => a.depositType !== 'sin_anticipo' && a.paidAmount > 0)
      .reduce((s, a) => s + Math.min(a.depositRequiredAmount || a.paidAmount, a.paidAmount), 0);
    const pendingBalances = activeForBilling.reduce((s, a) => s + (a.balanceDue || 0), 0);

    // Client classification: new vs returning across entire directory and selected period
    const earliestDateByClient = new Map<string, string>();
    const totalNonCancelledByClient = new Map<string, number>();

    for (const a of appointments) {
      if (a.appointmentStatus === 'cancelada' || a.appointmentStatus === 'vencida') continue;
      const key = a.clientId || normalizePhoneKey(a.clientPhone) || a.clientPhone;
      const prevEarliest = earliestDateByClient.get(key);
      if (!prevEarliest || a.date < prevEarliest) {
        earliestDateByClient.set(key, a.date);
      }
      totalNonCancelledByClient.set(key, (totalNonCancelledByClient.get(key) || 0) + 1);
    }

    const periodClientKeys = new Set<string>();
    for (const a of filtered) {
      if (a.appointmentStatus === 'cancelada' || a.appointmentStatus === 'vencida') continue;
      const key = a.clientId || normalizePhoneKey(a.clientPhone) || a.clientPhone;
      periodClientKeys.add(key);
    }

    let newClientsInPeriod = 0;
    let returningClientsInPeriod = 0;
    for (const key of periodClientKeys) {
      const earliest = earliestDateByClient.get(key) || '';
      const totalCount = totalNonCancelledByClient.get(key) || 0;
      const hadVisitBeforePeriod = earliest !== '' && earliest < dateBounds.start;
      if (hadVisitBeforePeriod || totalCount >= 2) {
        returningClientsInPeriod++;
      } else {
        newClientsInPeriod++;
      }
    }

    let directoryNewClients = 0;
    let directoryReturningClients = 0;
    for (const c of clients) {
      const norm = normalizePhoneKey(c.phoneKey || c.phone || '');
      const countById = totalNonCancelledByClient.get(c.id) || 0;
      const countByPhone = norm ? totalNonCancelledByClient.get(norm) || 0 : 0;
      const effectiveTotal = Math.max(countById, countByPhone, c.totalAppointments || 0);
      if (effectiveTotal >= 2) {
        directoryReturningClients++;
      } else {
        directoryNewClients++;
      }
    }

    // Top services
    const byService = new Map<string, { name: string; count: number; revenue: number }>();
    for (const a of activeForBilling) {
      const prev = byService.get(a.serviceId) || { name: a.serviceName, count: 0, revenue: 0 };
      prev.count += 1;
      prev.revenue += a.paidAmount || 0;
      byService.set(a.serviceId, prev);
    }
    const topServices = [...byService.values()].sort((a, b) => b.count - a.count).slice(0, 5);

    // Frequent clients
    const byClient = new Map<string, { name: string; phone: string; count: number; paid: number }>();
    for (const a of filtered) {
      if (a.appointmentStatus === 'cancelada' || a.appointmentStatus === 'vencida') continue;
      const key = a.clientPhone;
      const prev = byClient.get(key) || { name: a.clientName, phone: a.clientPhone, count: 0, paid: 0 };
      prev.count += 1;
      prev.paid += a.paidAmount || 0;
      byClient.set(key, prev);
    }
    const topClients = [...byClient.values()].sort((a, b) => b.count - a.count).slice(0, 5);

    // Daily chart (last 7 days up to end date or today)
    const chartAnchor =
      range === 'personalizado' && customEnd && customEnd <= today ? customEnd : today;
    const dailyMap = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      dailyMap.set(addDaysToDateStr(chartAnchor, -i), 0);
    }
    for (const a of filtered) {
      if (dailyMap.has(a.date)) {
        dailyMap.set(a.date, (dailyMap.get(a.date) || 0) + (a.paidAmount || 0));
      }
    }
    const dailySeries = [...dailyMap.entries()].map(([date, amount]) => ({ date, amount }));

    return {
      total,
      completed,
      cancelled,
      noShows,
      scheduledValue,
      receivedRevenue,
      depositsReceived,
      pendingBalances,
      newClientsInPeriod,
      returningClientsInPeriod,
      directoryNewClients,
      directoryReturningClients,
      topServices,
      topClients,
      dailySeries,
    };
  }, [appointments, clients, filtered, dateBounds.start, range, customEnd, today]);

  const maxDaily = Math.max(1, ...metrics.dailySeries.map((d) => d.amount));

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="bg-white border border-[#E8E2DC] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg text-xs">
            {[
              { id: 'semana', label: 'Últimos 7 días' },
              { id: 'mes', label: 'Este mes' },
              { id: '30d', label: 'Últimos 30 días' },
              { id: 'todo', label: 'Todo el historial' },
              { id: 'personalizado', label: 'Rango personalizado' },
            ].map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id as typeof range)}
                className={`px-3 py-1.5 rounded-md font-medium ${
                  range === r.id ? 'bg-white text-[#1F1B1A] shadow-sm' : 'text-[#6E6560]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <select
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
          >
            <option value="todos">Todos los servicios</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {range === 'personalizado' && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#E8E2DC] text-xs">
            <label className="flex items-center gap-2 text-[#6E6560]">
              <span>Desde:</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1.5 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg text-[#1F1B1A] font-mono"
              />
            </label>
            <label className="flex items-center gap-2 text-[#6E6560]">
              <span>Hasta:</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1.5 bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg text-[#1F1B1A] font-mono"
              />
            </label>
          </div>
        )}
      </div>

      {/* Financial Clarity & Client Breakdown Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 tabular-nums">
        <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
          <span className="text-xs text-[#6E6560] block">Dinero efectivamente recibido</span>
          <span className="text-2xl font-semibold text-emerald-700 mt-1 block">
            {formatCOP(metrics.receivedRevenue)}
          </span>
          <span className="text-[11px] text-[#6E6560] mt-1 block">
            Incluye {formatCOP(metrics.depositsReceived)} en anticipos (sin duplicar)
          </span>
        </div>

        <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
          <span className="text-xs text-[#6E6560] block">Valor total citas programadas</span>
          <span className="text-2xl font-semibold text-[#1F1B1A] mt-1 block">
            {formatCOP(metrics.scheduledValue)}
          </span>
          <span className="text-[11px] text-[#6E6560] mt-1 block">
            Facturación esperada del periodo
          </span>
        </div>

        <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
          <span className="text-xs text-[#6E6560] block">Saldos por cobrar</span>
          <span className="text-2xl font-semibold text-[#9D5C63] mt-1 block">
            {formatCOP(metrics.pendingBalances)}
          </span>
          <span className="text-[11px] text-[#6E6560] mt-1 block">
            Pendiente el día de cada cita
          </span>
        </div>

        <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
          <span className="text-xs text-[#6E6560] block">Resumen de asistencia</span>
          <span className="text-2xl font-semibold text-[#1F1B1A] mt-1 block">
            {metrics.total} citas
          </span>
          <span className="text-[11px] text-[#6E6560] mt-1 block">
            {metrics.completed} realizadas · {metrics.cancelled} canceladas · {metrics.noShows} inasistencias
          </span>
        </div>

        <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
          <span className="text-xs text-[#6E6560] block">Clientas nuevas en el periodo</span>
          <span className="text-2xl font-semibold text-[#1F1B1A] mt-1 block">
            {metrics.newClientsInPeriod}
          </span>
          <span className="text-[11px] text-[#6E6560] mt-1 block">
            Total en tu base: {metrics.directoryNewClients} nuevas
          </span>
        </div>

        <div className="bg-white border border-[#E8E2DC] rounded-xl p-5">
          <span className="text-xs text-[#6E6560] block">Clientas recurrentes en el periodo</span>
          <span className="text-2xl font-semibold text-[#9D5C63] mt-1 block">
            {metrics.returningClientsInPeriod}
          </span>
          <span className="text-[11px] text-[#6E6560] mt-1 block">
            Total en tu base: {metrics.directoryReturningClients} recurrentes
          </span>
        </div>
      </div>

      {/* Revenue Chart + Top Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
          <h4 className="text-sm font-semibold text-[#1F1B1A]">
            Ingresos recibidos (7 días)
          </h4>
          <div className="h-52 flex items-end justify-between gap-3 pt-4">
            {metrics.dailySeries.map((item) => {
              const pct = Math.max(4, Math.round((item.amount / maxDaily) * 100));
              return (
                <div key={item.date} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <span className="text-[10px] font-mono text-[#6E6560] tabular-nums">
                    {item.amount > 0 ? `${Math.round(item.amount / 1000)}k` : '0'}
                  </span>
                  <div className="w-full bg-[#FAF8F6] rounded-md h-36 flex items-end overflow-hidden border border-[#E8E2DC]">
                    <div
                      className="w-full bg-[#9D5C63] rounded-t-sm transition-all"
                      style={{ height: `${item.amount > 0 ? pct : 0}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono text-[#6E6560]">
                    {item.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-3 bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-3">
          <h4 className="text-sm font-semibold text-[#1F1B1A]">Servicios más solicitados</h4>
          {metrics.topServices.length === 0 ? (
            <p className="text-xs text-[#6E6560]">Sin datos en este rango.</p>
          ) : (
            <div className="divide-y divide-[#E8E2DC]">
              {metrics.topServices.map((s) => (
                <div key={s.name} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#1F1B1A] truncate">{s.name}</span>
                  <span className="font-semibold tabular-nums shrink-0">{s.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-3 bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-3">
          <h4 className="text-sm font-semibold text-[#1F1B1A]">Clientas frecuentes</h4>
          {metrics.topClients.length === 0 ? (
            <p className="text-xs text-[#6E6560]">Sin datos en este rango.</p>
          ) : (
            <div className="divide-y divide-[#E8E2DC]">
              {metrics.topClients.map((c) => (
                <div key={c.phone} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="text-[#1F1B1A] block truncate">{c.name}</span>
                    <span className="text-[11px] text-[#6E6560] tabular-nums">
                      {formatCOP(c.paid)}
                    </span>
                  </div>
                  <span className="font-semibold tabular-nums shrink-0">{c.count} citas</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
