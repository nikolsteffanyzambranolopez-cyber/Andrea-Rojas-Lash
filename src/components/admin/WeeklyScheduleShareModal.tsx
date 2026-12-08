import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  Appointment,
  BusinessPublicSettings,
  BusySlot,
} from '../../types/beautyAgenda';
import {
  addDaysToDateStr,
  buildPublicAppUrl,
  buildWhatsAppUrl,
  formatShortDateEs,
  getMondayOfWeek,
  getWeekMonToSatDates,
  todayDateStr,
} from '../../utils/formatters';
import {
  buildWeeklyScheduleData,
  renderWeeklySchedulePng,
} from '../../utils/weeklyScheduleImage';

interface WeeklyScheduleShareModalProps {
  initialWeekMonday: string;
  settings: BusinessPublicSettings;
  appointments: Appointment[];
  busySlots: BusySlot[];
  onClose: () => void;
}

export function WeeklyScheduleShareModal({
  initialWeekMonday,
  settings,
  appointments,
  busySlots,
  onClose,
}: WeeklyScheduleShareModalProps) {
  const currentMonday = getMondayOfWeek(todayDateStr());
  const [weekMonday, setWeekMonday] = useState(initialWeekMonday);
  const [slotStepMinutes, setSlotStepMinutes] = useState<30 | 60>(60);
  const [includeAvailable, setIncludeAvailable] = useState(true);
  const [includeOccupied, setIncludeOccupied] = useState(true);

  const [previewUrl, setPreviewUrl] = useState('');
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);
  const [pngFilename, setPngFilename] = useState('agenda-semanal-andrea-rojas.png');
  const [rendering, setRendering] = useState(true);

  const [shareFeedback, setShareFeedback] = useState('');
  const [fallbackWhatsAppUrl, setFallbackWhatsAppUrl] = useState('');
  const [copiedMessage, setCopiedMessage] = useState(false);

  const weekDays = useMemo(() => getWeekMonToSatDates(weekMonday), [weekMonday]);
  const weekStartLabel = formatShortDateEs(weekDays[0]);
  const weekEndLabel = formatShortDateEs(weekDays[weekDays.length - 1]);

  const publicBookingLink = buildPublicAppUrl();
  const defaultAutoMessage = useMemo(
    () =>
      `¡Hola mis lindas clientas! ✨💖\nLes comparto la *Agenda semanal de Andrea Rojas · Lash Studio* (Lunes ${weekStartLabel} al Sábado ${weekEndLabel}) para que puedan ver los horarios disponibles y apartar su cita a tiempo.\n\n📲 Agenda fácil aquí: ${publicBookingLink}\n💬 WhatsApp directo: https://wa.me/573215278069`,
    [weekStartLabel, weekEndLabel, publicBookingLink]
  );

  const [shareMessage, setShareMessage] = useState(defaultAutoMessage);

  useEffect(() => {
    setShareMessage(defaultAutoMessage);
  }, [defaultAutoMessage]);

  const scheduleData = useMemo(
    () =>
      buildWeeklyScheduleData({
        weekMonday,
        settings,
        busySlots,
        appointments,
        slotStepMinutes,
        includeAvailable,
        includeOccupied,
      }),
    [weekMonday, settings, busySlots, appointments, slotStepMinutes, includeAvailable, includeOccupied]
  );

  useEffect(() => {
    let cancelled = false;
    setRendering(true);
    setFallbackWhatsAppUrl('');

    const generate = async () => {
      try {
        const res = await renderWeeklySchedulePng({
          schedule: scheduleData,
          professionalDisplayName: 'Andrea Rojas',
          businessName: settings.businessName || 'Andrea Rojas · Lash Studio',
          whatsappPhone: '+57 321 527 8069',
          address: settings.address || 'Indianápolis, Manzana 3, Casa 22 · Popayán, Cauca',
        });
        if (!cancelled) {
          setPreviewUrl(res.dataUrl);
          setPngBlob(res.blob);
          setPngFilename(res.filename);
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    };

    void generate();

    return () => {
      cancelled = true;
    };
  }, [scheduleData, settings.businessName, settings.address]);

  const triggerDownload = (blobToSave: Blob, filename: string) => {
    const url = URL.createObjectURL(blobToSave);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleDownloadPng = () => {
    if (!pngBlob) return;
    triggerDownload(pngBlob, pngFilename);
    setShareFeedback('Imagen PNG descargada con éxito.');
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(shareMessage);
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 2000);
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  };

  const handleShareWhatsApp = async () => {
    if (!pngBlob) return;
    setShareFeedback('');
    setFallbackWhatsAppUrl('');

    const file = new File([pngBlob], pngFilename, { type: 'image/png' });
    const sharePayload: ShareData = {
      title: `Agenda semanal · Andrea Rojas (${weekStartLabel} – ${weekEndLabel})`,
      text: shareMessage,
      files: [file],
    };

    const canNativeShareFile =
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] });

    if (canNativeShareFile) {
      try {
        await navigator.share(sharePayload);
        setShareFeedback('Agenda compartida correctamente.');
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    // Fallback when device/browser cannot directly attach files via Web Share
    triggerDownload(pngBlob, pngFilename);
    try {
      await navigator.clipboard.writeText(shareMessage);
    } catch {
      // Ignore clipboard failures
    }
    const waShareUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
    setFallbackWhatsAppUrl(waShareUrl);
    setShareFeedback(
      'Imagen PNG descargada y mensaje automático copiado. Ahora abre WhatsApp para adjuntar la imagen y enviarla.'
    );
  };

  const occupiedCount = useMemo(
    () =>
      scheduleData.days.reduce(
        (acc, d) => acc + d.slots.filter((s) => s.state === 'busy').length,
        0
      ),
    [scheduleData]
  );

  const availableCount = useMemo(
    () =>
      scheduleData.days.reduce(
        (acc, d) => acc + d.slots.filter((s) => s.state === 'available').length,
        0
      ),
    [scheduleData]
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-5xl bg-white border border-[#E8E2DC] rounded-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-[#E8E2DC] bg-[#FAF8F6] flex items-center justify-between gap-4 shrink-0">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#9D5C63]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Andrea Rojas · Agenda pública sin datos privados</span>
            </div>
            <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
              Compartir agenda semanal
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#6E6560] hover:text-[#1F1B1A] rounded-lg hover:bg-white"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Controls & Automatic WhatsApp Message */}
          <div className="lg:col-span-5 space-y-5">
            {/* Week selector */}
            <div className="bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-4 space-y-3">
              <span className="text-xs font-semibold text-[#1F1B1A] block">
                Semana a generar (Lunes a Sábado)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWeekMonday(addDaysToDateStr(weekMonday, -7))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Anterior
                </button>
                <button
                  type="button"
                  onClick={() => setWeekMonday(currentMonday)}
                  className={`px-2.5 py-1.5 text-xs font-medium border rounded-lg ${
                    weekMonday === currentMonday
                      ? 'bg-[#1F1B1A] text-white border-[#1F1B1A]'
                      : 'bg-white border-[#E8E2DC] hover:border-[#9D5C63]'
                  }`}
                >
                  Actual
                </button>
                <button
                  type="button"
                  onClick={() => setWeekMonday(addDaysToDateStr(weekMonday, 7))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
                >
                  Siguiente
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs font-medium text-[#9D5C63] capitalize">
                Lunes {weekStartLabel} – Sábado {weekEndLabel}
              </p>
              <div className="flex items-center gap-4 text-xs text-[#6E6560] tabular-nums">
                <span>
                  Disponibles: <strong className="text-emerald-700">{availableCount}</strong>
                </span>
                <span>
                  Ocupados: <strong className="text-[#9D5C63]">{occupiedCount}</strong>
                </span>
              </div>
            </div>

            {/* Display options */}
            <div className="bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-4 space-y-3">
              <span className="text-xs font-semibold text-[#1F1B1A] block">
                Opciones de visualización
              </span>

              {Object.values(settings.weeklySchedule || {}).some(
                (d) => d?.enabled && Array.isArray(d.customSlots) && d.customSlots.length > 0
              ) ? (
                <p className="text-xs text-[#6E6560]">
                  Se muestran exactamente los turnos configurados para cada día de la semana.
                </p>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSlotStepMinutes(60)}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-lg border ${
                      slotStepMinutes === 60
                        ? 'bg-[#1F1B1A] text-white border-[#1F1B1A]'
                        : 'bg-white border-[#E8E2DC] text-[#6E6560]'
                    }`}
                  >
                    Cada 1 hora
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlotStepMinutes(30)}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-lg border ${
                      slotStepMinutes === 30
                        ? 'bg-[#1F1B1A] text-white border-[#1F1B1A]'
                        : 'bg-white border-[#E8E2DC] text-[#6E6560]'
                    }`}
                  >
                    Cada 30 min
                  </button>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-[#1F1B1A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAvailable}
                  onChange={(e) => setIncludeAvailable(e.target.checked)}
                  className="rounded border-[#E8E2DC]"
                />
                <span>Mostrar horarios disponibles</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-[#1F1B1A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeOccupied}
                  onChange={(e) => setIncludeOccupied(e.target.checked)}
                  className="rounded border-[#E8E2DC]"
                />
                <span>Mostrar horarios ocupados (como «OCUPADO»)</span>
              </label>
            </div>

            {/* Privacy Assurance */}
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-xs text-emerald-900">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              <span>
                <strong>Privacidad protegida:</strong> esta imagen nunca incluye nombres de clientas, celulares, notas ni datos de pagos.
              </span>
            </div>

            {/* Automatic WhatsApp message */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#1F1B1A]">
                  Mensaje automático para compartir
                </label>
                <button
                  type="button"
                  onClick={() => void handleCopyMessage()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#9D5C63] hover:underline"
                >
                  {copiedMessage ? (
                    <>
                      <Check className="w-3 h-3" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copiar texto
                    </>
                  )}
                </button>
              </div>
              <textarea
                rows={5}
                value={shareMessage}
                onChange={(e) => setShareMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg focus:outline-none focus:border-[#9D5C63] leading-relaxed"
              />
            </div>

            {/* Primary Share Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={rendering || !pngBlob}
                onClick={handleDownloadPng}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#3A3331] disabled:opacity-50 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Descargar imagen</span>
              </button>

              <button
                type="button"
                disabled={rendering || !pngBlob}
                onClick={() => void handleShareWhatsApp()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] disabled:opacity-50 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Compartir por WhatsApp</span>
              </button>
            </div>

            {shareFeedback && (
              <div className="p-3 bg-[#F7ECEE] border border-[#DFC5C8] rounded-lg text-xs text-[#6E3B41] space-y-2">
                <p>{shareFeedback}</p>
                {fallbackWhatsAppUrl && (
                  <a
                    href={fallbackWhatsAppUrl || buildWhatsAppUrl('', shareMessage)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Abrir WhatsApp con el mensaje
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Right Live PNG Preview */}
          <div className="lg:col-span-7 bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-4 flex flex-col items-center justify-center min-h-[420px]">
            {rendering || !previewUrl ? (
              <div className="text-xs text-[#6E6560] py-16">
                Generando imagen de la agenda semanal...
              </div>
            ) : (
              <img
                src={previewUrl}
                alt={`Agenda semanal Andrea Rojas ${weekStartLabel} – ${weekEndLabel}`}
                className="w-full max-w-[520px] rounded-xl border border-[#E8E2DC] shadow-sm"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
