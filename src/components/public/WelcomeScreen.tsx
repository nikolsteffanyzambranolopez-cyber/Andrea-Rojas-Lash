import {
  ArrowRight,
  CalendarCheck2,
  ExternalLink,
  Lock,
  MapPin,
  MessageCircle,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { BusinessPublicSettings } from '../../types/beautyAgenda';
import { buildGoogleMapsUrl, buildWhatsAppUrl } from '../../utils/formatters';
import { PWAInstallButton } from '../PWAInstallButton';
import { StudioImage } from '../StudioImage';

interface WelcomeScreenProps {
  settings: BusinessPublicSettings;
  publicAuthError?: string;
  onSelectClient: () => void;
  onSelectClientTracking: () => void;
  onSelectProfessional: () => void;
}

export function WelcomeScreen({
  settings,
  publicAuthError,
  onSelectClient,
  onSelectClientTracking,
  onSelectProfessional,
}: WelcomeScreenProps) {
  const whatsappDirectUrl = buildWhatsAppUrl(settings.whatsappNumber || '573215278069');
  const mapsUrl = buildGoogleMapsUrl(settings.googleMapsUrl, settings.address);

  return (
    <div className="min-h-screen bg-[#FAF8F6] text-[#1F1B1A] flex flex-col">
      {/* Subtle Top Identity Bar */}
      <header className="border-b border-[#E8E2DC] bg-white/80 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-[#9D5C63] shrink-0" />
            <span className="font-editorial text-2xl font-semibold tracking-tight text-[#1F1B1A] truncate">
              Beauty Agenda
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <a
              href={whatsappDirectUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#FAF8F6] border border-[#E8E2DC] text-[#1F1B1A] rounded-lg hover:border-[#9D5C63] transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#9D5C63]" />
              <span className="hidden sm:inline">WhatsApp · +57 321 527 8069</span>
              <span className="sm:hidden">WhatsApp</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main Welcome Card */}
      <main className="flex-1 flex flex-col items-center justify-center px-5 sm:px-8 py-10 gap-4">
        {publicAuthError && (
          <div className="w-full max-w-5xl p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs sm:text-sm text-rose-800">
            {publicAuthError}
          </div>
        )}
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left: Brand Welcome & Role Selection */}
          <div className="lg:col-span-7 bg-white border border-[#E8E2DC] rounded-2xl p-7 sm:p-10 flex flex-col justify-between gap-8">
            <div className="space-y-6">
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-full overflow-hidden border border-[#E8E2DC] shrink-0">
                  <StudioImage
                    src={settings.avatarUrl}
                    alt="Andrea Rojas"
                    fallbackTitle="Andrea Rojas"
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div>
                  <span className="text-xs font-medium text-[#9D5C63] block">
                    {settings.businessName || 'Andrea Rojas · Lash Studio'}
                  </span>
                  <h2 className="font-editorial text-2xl font-semibold text-[#1F1B1A] leading-tight">
                    Andrea Rojas
                  </h2>
                  <span className="text-xs text-[#6E6560]">
                    {settings.tagline || 'Tus pestañas, tu mejor versión'}
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                <h1 className="font-editorial text-4xl sm:text-5xl font-semibold tracking-tight text-[#1F1B1A] leading-[1.08]">
                  Bienvenida a Beauty Agenda
                </h1>
                <p className="text-sm sm:text-base text-[#6E6560] leading-relaxed">
                  Plataforma oficial de reservas y gestión de citas de{' '}
                  <strong className="font-semibold text-[#1F1B1A]">Andrea Rojas</strong>. Elige cómo
                  deseas ingresar para continuar.
                </p>
              </div>

              {/* Two clear differentiated primary choices */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <button
                  type="button"
                  onClick={onSelectClient}
                  className="group text-left p-5 rounded-xl bg-[#9D5C63] text-white border border-[#9D5C63] hover:bg-[#7E454B] transition-colors flex flex-col justify-between gap-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center">
                      <UserCheck className="w-4 h-4 text-white" />
                    </span>
                    <ArrowRight className="w-4 h-4 opacity-80 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold tracking-wider uppercase opacity-90 block">
                      Reservar cita
                    </span>
                    <span className="text-lg font-semibold block mt-0.5">
                      SOY CLIENTA
                    </span>
                    <span className="text-xs opacity-90 block mt-1 leading-relaxed">
                      Agenda tu cita rápido con tu nombre y celular, sin contraseñas.
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={onSelectProfessional}
                  className="group text-left p-5 rounded-xl bg-[#FAF8F6] text-[#1F1B1A] border border-[#E8E2DC] hover:border-[#9D5C63] hover:bg-white transition-colors flex flex-col justify-between gap-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="w-9 h-9 rounded-lg bg-[#F7ECEE] flex items-center justify-center">
                      <Lock className="w-4 h-4 text-[#9D5C63]" />
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#6E6560] group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold tracking-wider uppercase text-[#9D5C63] block">
                      Panel administrativo
                    </span>
                    <span className="text-lg font-semibold block mt-0.5">
                      SOY PROFESIONAL
                    </span>
                    <span className="text-xs text-[#6E6560] block mt-1 leading-relaxed">
                      Acceso privado de Andrea Rojas con correo y contraseña.
                    </span>
                  </div>
                </button>
              </div>
            </div>

            <div className="pt-5 border-t border-[#E8E2DC] flex flex-wrap items-center justify-between gap-3 text-xs text-[#6E6560]">
              <button
                type="button"
                onClick={onSelectClientTracking}
                className="inline-flex items-center gap-1.5 font-medium text-[#1F1B1A] hover:text-[#9D5C63] transition-colors"
              >
                <CalendarCheck2 className="w-3.5 h-3.5 text-[#9D5C63]" />
                <span>¿Ya solicitaste una cita? Consultar mi reserva</span>
              </button>

              <a
                href={whatsappDirectUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-[#9D5C63] hover:underline"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Escribir por WhatsApp</span>
              </a>
            </div>
          </div>

          {/* Right: Preserved Brand Visual */}
          <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-[#E8E2DC] bg-white flex flex-col min-h-[320px]">
            <div className="flex-1 min-h-[260px] bg-[#F3EFEA]">
              <StudioImage
                src={settings.coverUrl}
                alt="Andrea Rojas · Lash Studio"
                fallbackTitle="Andrea Rojas · Lash Studio"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-5 border-t border-[#E8E2DC] space-y-2.5">
              <span className="text-xs font-semibold text-[#1F1B1A] block">
                Andrea Rojas · Especialista en extensiones de pestañas
              </span>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="group flex items-start justify-between gap-3 p-3 rounded-xl bg-[#FAF8F6] border border-[#E8E2DC] hover:border-[#9D5C63] transition-colors"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <MapPin className="w-4 h-4 text-[#9D5C63] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="text-xs font-medium text-[#1F1B1A] block leading-snug">
                      {settings.address || 'Indianápolis, Manzana 3, Casa 22 · Popayán, Cauca'}
                    </span>
                    <span className="text-[11px] font-medium text-[#9D5C63] group-hover:underline inline-flex items-center gap-1 mt-0.5">
                      <span>Abrir en Google Maps · Cómo llegar</span>
                      <ExternalLink className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </a>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
