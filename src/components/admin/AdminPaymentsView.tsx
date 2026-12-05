import React, { useMemo, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import {
  saveBusinessPaymentSettings,
  verifyPaymentRecordAdmin,
} from '../../services/bookingEngine';
import {
  PAYMENT_METHOD_LABELS,
  type Appointment,
  type BusinessPaymentSettings,
  type PaymentRecord,
} from '../../types/beautyAgenda';
import { formatCOP } from '../../utils/formatters';
import { PaymentStatusTag } from '../StatusLabel';

interface AdminPaymentsViewProps {
  payments: PaymentRecord[];
  appointments: Appointment[];
  paymentSettings: BusinessPaymentSettings;
  onSelectAppointment: (apt: Appointment) => void;
}

export function AdminPaymentsView({
  payments,
  appointments,
  paymentSettings,
  onSelectAppointment,
}: AdminPaymentsViewProps) {
  const [subTab, setSubTab] = useState<'verificaciones' | 'historial' | 'cuentas'>(
    'verificaciones'
  );
  const [form, setForm] = useState<BusinessPaymentSettings>(paymentSettings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const aptMap = useMemo(
    () => new Map(appointments.map((a) => [a.id, a])),
    [appointments]
  );

  const pendingReceipts = useMemo(
    () => payments.filter((p) => p.verificationStatus === 'en_verificacion'),
    [payments]
  );

  const pendingBalances = useMemo(
    () =>
      appointments.filter(
        (a) =>
          a.balanceDue > 0 &&
          a.appointmentStatus !== 'cancelada' &&
          a.appointmentStatus !== 'vencida'
      ),
    [appointments]
  );

  const handleDecision = async (
    pay: PaymentRecord,
    decision: 'confirmado' | 'rechazado'
  ) => {
    const apt = aptMap.get(pay.appointmentId);
    if (!apt) return;
    await verifyPaymentRecordAdmin({ payment: pay, appointment: apt, decision });
  };

  const handleSaveAccounts = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      await saveBusinessPaymentSettings(form);
      setSavedMsg('Datos de cuentas y medios de pago actualizados.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E2DC] pb-4">
        <div className="flex items-center gap-1 p-1 bg-white border border-[#E8E2DC] rounded-lg text-xs">
          <button
            type="button"
            onClick={() => setSubTab('verificaciones')}
            className={`px-3.5 py-1.5 rounded-md font-medium ${
              subTab === 'verificaciones'
                ? 'bg-[#1F1B1A] text-white'
                : 'text-[#6E6560] hover:text-[#1F1B1A]'
            }`}
          >
            Comprobantes por verificar ({pendingReceipts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('historial')}
            className={`px-3.5 py-1.5 rounded-md font-medium ${
              subTab === 'historial'
                ? 'bg-[#1F1B1A] text-white'
                : 'text-[#6E6560] hover:text-[#1F1B1A]'
            }`}
          >
            Movimientos y saldos ({payments.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cuentas')}
            className={`px-3.5 py-1.5 rounded-md font-medium ${
              subTab === 'cuentas'
                ? 'bg-[#1F1B1A] text-white'
                : 'text-[#6E6560] hover:text-[#1F1B1A]'
            }`}
          >
            Cuentas de recaudo
          </button>
        </div>
      </div>

      {subTab === 'verificaciones' && (
        <div className="space-y-4">
          {pendingReceipts.length === 0 ? (
            <div className="bg-white border border-[#E8E2DC] rounded-xl p-10 text-center text-sm text-[#6E6560]">
              No hay comprobantes pendientes por verificar en este momento.
            </div>
          ) : (
            pendingReceipts.map((pay) => {
              const apt = aptMap.get(pay.appointmentId);
              return (
                <div
                  key={pay.id}
                  className="bg-white border border-[#E8E2DC] rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-5"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-[#1F1B1A]">{pay.clientName}</span>
                      <span className="text-[#6E6560]">·</span>
                      <span className="font-semibold text-[#9D5C63] tabular-nums">
                        {formatCOP(pay.amount)}
                      </span>
                      <span className="text-[#6E6560]">·</span>
                      <span className="text-xs text-[#6E6560]">
                        {PAYMENT_METHOD_LABELS[pay.method]}
                      </span>
                    </div>
                    {apt && (
                      <p className="text-xs text-[#6E6560]">
                        Cita: {apt.serviceName} ({apt.date} {apt.startTime}) ·{' '}
                        <button
                          type="button"
                          onClick={() => onSelectAppointment(apt)}
                          className="text-[#9D5C63] underline"
                        >
                          Ver cita completa
                        </button>
                      </p>
                    )}
                    {pay.reference && (
                      <p className="text-xs font-mono text-[#1F1B1A]">Ref: {pay.reference}</p>
                    )}
                    {pay.receiptImageUrl && (
                      <img
                        src={pay.receiptImageUrl}
                        alt="Comprobante adjunto"
                        className="max-h-52 rounded-lg border border-[#E8E2DC]"
                      />
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDecision(pay, 'rechazado')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50"
                    >
                      <XCircle className="w-4 h-4" />
                      Rechazar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision(pay, 'confirmado')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Confirmar pago recibido
                    </button>
                  </div>
                </div>
              );
            })
          )}

          {/* Pending Balances */}
          <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
            <h4 className="text-sm font-semibold text-[#1F1B1A]">
              Citas con saldo pendiente por cobrar ({pendingBalances.length})
            </h4>
            {pendingBalances.length === 0 ? (
              <p className="text-xs text-[#6E6560]">Todas las citas activas están al día.</p>
            ) : (
              <div className="divide-y divide-[#E8E2DC] border border-[#E8E2DC] rounded-lg">
                {pendingBalances.map((apt) => (
                  <button
                    key={apt.id}
                    type="button"
                    onClick={() => onSelectAppointment(apt)}
                    className="w-full text-left p-3.5 hover:bg-[#FAF8F6] flex flex-wrap items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <span className="font-medium text-[#1F1B1A]">{apt.clientName}</span>
                      <span className="text-xs text-[#6E6560] block">
                        {apt.serviceName} · {apt.date}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <PaymentStatusTag status={apt.paymentStatus} />
                      <span className="font-semibold text-[#1F1B1A]">
                        Saldo: {formatCOP(apt.balanceDue)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'historial' && (
        <div className="bg-white border border-[#E8E2DC] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#FAF8F6] border-b border-[#E8E2DC] text-xs text-[#6E6560]">
              <tr>
                <th className="px-4 py-3 font-medium">Clienta</th>
                <th className="px-4 py-3 font-medium">Medio</th>
                <th className="px-4 py-3 font-medium">Referencia</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium text-right">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E2DC]">
              {payments.map((p) => (
                <tr key={p.id} className="hover:bg-[#FAF8F6]">
                  <td className="px-4 py-3 font-medium text-[#1F1B1A]">{p.clientName}</td>
                  <td className="px-4 py-3 text-xs text-[#6E6560]">
                    {PAYMENT_METHOD_LABELS[p.method]}
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-[#6E6560]">
                    {p.reference || '—'}
                  </td>
                  <td className="px-4 py-3 text-xs">{p.verificationStatus}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatCOP(p.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'cuentas' && (
        <form
          onSubmit={handleSaveAccounts}
          className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-5 max-w-3xl"
        >
          <div>
            <h4 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
              Configuración de medios de pago
            </h4>
            <p className="text-xs text-[#6E6560] mt-1">
              Estos datos se muestran únicamente a las clientas cuyas citas requieren o permiten anticipo. Nunca solicites ni guardes claves bancarias.
            </p>
          </div>

          {savedMsg && <p className="text-xs text-emerald-700">{savedMsg}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Titular de la cuenta</label>
              <input
                type="text"
                value={form.accountHolder}
                onChange={(e) => setForm({ ...form, accountHolder: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Número de Nequi</label>
              <input
                type="text"
                value={form.nequiNumber}
                onChange={(e) => setForm({ ...form, nequiNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Número de Daviplata</label>
              <input
                type="text"
                value={form.daviplataNumber}
                onChange={(e) => setForm({ ...form, daviplataNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Banco</label>
              <input
                type="text"
                value={form.bankName}
                onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Tipo de cuenta</label>
              <select
                value={form.accountType}
                onChange={(e) => setForm({ ...form, accountType: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              >
                <option value="Ahorros">Ahorros</option>
                <option value="Corriente">Corriente</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Número de cuenta</label>
              <input
                type="text"
                value={form.accountNumber}
                onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-[#6E6560] mb-1">
                Instrucciones para realizar el pago
              </label>
              <textarea
                rows={3}
                value={form.paymentInstructions}
                onChange={(e) => setForm({ ...form, paymentInstructions: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B]"
            >
              {saving ? 'Guardando...' : 'Guardar configuración de pagos'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
