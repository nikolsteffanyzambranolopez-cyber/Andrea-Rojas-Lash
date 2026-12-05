import { useMemo, useState } from 'react';
import { Clock, MessageCircle, Send } from 'lucide-react';
import { isSlotActiveBusy } from '../../services/availabilityEngine';
import {
  expireWaitlistEntryAdmin,
  offerWaitlistSlotAdmin,
} from '../../services/bookingEngine';
import type {
  BusinessPublicSettings,
  BusySlot,
  WaitlistEntry,
} from '../../types/beautyAgenda';
import { buildWhatsAppUrl, formatTime12h } from '../../utils/formatters';

interface AdminWaitlistViewProps {
  waitlist: WaitlistEntry[];
  busySlots: BusySlot[];
  settings: BusinessPublicSettings;
}

export function AdminWaitlistView({
  waitlist,
  busySlots,
  settings,
}: AdminWaitlistViewProps) {
  const [busyEntryId, setBusyEntryId] = useState('');
  const [feedback, setFeedback] = useState('');

  const sortedWaitlist = useMemo(() => {
    return [...waitlist].sort((a, b) => {
      const aSec = (a.createdAt as unknown as { seconds?: number })?.seconds ?? 0;
      const bSec = (b.createdAt as unknown as { seconds?: number })?.seconds ?? 0;
      return aSec - bSec;
    });
  }, [waitlist]);

  const isDesiredSlotFree = (entry: WaitlistEntry): boolean => {
    const nowMs = Date.now();
    const endMin = entry.desiredStartMinutes + entry.serviceDurationMinutes;
    return !busySlots.some(
      (s) =>
        s.date === entry.date &&
        isSlotActiveBusy(s, nowMs) &&
        entry.desiredStartMinutes < s.endMinutes &&
        endMin > s.startMinutes
    );
  };

  const handleOffer = async (entry: WaitlistEntry) => {
    setBusyEntryId(entry.id);
    setFeedback('');
    try {
      const offerToken = await offerWaitlistSlotAdmin({
        entry,
        offerMinutes: settings.waitlistOfferMinutes || 30,
      });
      const offerUrl = `${window.location.origin}${window.location.pathname}?oferta=${offerToken}`;
      setFeedback(
        `Oferta enviada a ${entry.clientName}. Enlace privado de aceptación: ${offerUrl}`
      );
    } finally {
      setBusyEntryId('');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E8E2DC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
            Lista de espera por orden de llegada
          </h3>
          <p className="text-xs text-[#6E6560] mt-0.5">
            Cuando un horario se libera, ofrece el cupo respetando el turno exacto de registro. Plazo configurado: {settings.waitlistOfferMinutes || 30} min.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 break-all">
          {feedback}
        </div>
      )}

      {sortedWaitlist.length === 0 ? (
        <div className="bg-white border border-[#E8E2DC] rounded-xl p-10 text-center text-sm text-[#6E6560]">
          No hay solicitudes en lista de espera en este momento.
        </div>
      ) : (
        <div className="space-y-3">
          {sortedWaitlist.map((entry, idx) => {
            const free = isDesiredSlotFree(entry);
            const offerLink = entry.offerToken
              ? `${window.location.origin}${window.location.pathname}?oferta=${entry.offerToken}`
              : '';

            return (
              <div
                key={entry.id}
                className="bg-white border border-[#E8E2DC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono text-xs text-[#6E6560]">#{idx + 1}</span>
                    <span className="font-semibold text-[#1F1B1A]">{entry.clientName}</span>
                    <span className="text-[#6E6560]">·</span>
                    <span className="font-mono text-xs text-[#6E6560]">{entry.clientPhone}</span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded border ${
                        entry.status === 'ofertado'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : entry.status === 'aceptado'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : entry.status === 'expirado'
                          ? 'bg-stone-100 text-stone-600 border-stone-200'
                          : 'bg-sky-50 text-sky-800 border-sky-200'
                      }`}
                    >
                      {entry.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#6E6560]">
                    {entry.serviceName} · Fecha deseada: <strong className="text-[#1F1B1A]">{entry.date}</strong> a las{' '}
                    <strong className="text-[#1F1B1A]">{formatTime12h(entry.desiredStartMinutes)}</strong>
                  </p>
                  {free && entry.status === 'en_espera' && (
                    <p className="text-xs font-medium text-emerald-700">
                      El espacio deseado ya se encuentra disponible para ofrecer.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {entry.status === 'en_espera' && (
                    <button
                      type="button"
                      disabled={busyEntryId === entry.id}
                      onClick={() => handleOffer(entry)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B]"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Ofrecer cupo
                    </button>
                  )}

                  {entry.status === 'ofertado' && (
                    <>
                      <a
                        href={buildWhatsAppUrl(
                          entry.clientPhone,
                          `Hola ${entry.clientName}, se liberó el horario de ${formatTime12h(entry.desiredStartMinutes)} el ${entry.date} para ${entry.serviceName} en ${settings.businessName}. Acéptalo aquí antes de que expire: ${offerLink}`
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Avisar por WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => expireWaitlistEntryAdmin(entry)}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-[#E8E2DC] rounded-lg text-[#6E6560] hover:text-rose-700"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        Marcar expirada
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
