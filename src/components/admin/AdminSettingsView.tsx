import React, { useEffect, useState } from 'react';
import { Clock, Copy, ExternalLink, LogOut, MapPin, ShieldCheck, User } from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../../firebase';
import { saveBusinessPublicSettings } from '../../services/bookingEngine';
import { GENERATED_IMAGES } from '../../services/defaultData';
import type {
  BeautySpecialty,
  BusinessPublicSettings,
  BusySlot,
} from '../../types/beautyAgenda';
import { buildGoogleMapsUrl, buildPublicAppUrl } from '../../utils/formatters';
import { StudioImage } from '../StudioImage';
import { AdminAvailabilityView } from './AdminAvailabilityView';
import { AdminSecurityView } from './AdminSecurityView';

type SettingsSubTab = 'perfil' | 'horarios' | 'seguridad';

interface AdminSettingsViewProps {
  settings: BusinessPublicSettings;
  busySlots: BusySlot[];
  onRefreshAuth: () => Promise<void>;
}

export function AdminSettingsView({
  settings,
  busySlots,
  onRefreshAuth,
}: AdminSettingsViewProps) {
  const [subTab, setSubTab] = useState<SettingsSubTab>('perfil');
  const [form, setForm] = useState<BusinessPublicSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const publicLink = buildPublicAppUrl();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      await saveBusinessPublicSettings({
        ...form,
        googleMapsUrl: (form.googleMapsUrl || '').trim().slice(0, 500),
        avatarUrl: (form.avatarUrl || '').slice(0, 500),
        coverUrl: (form.coverUrl || '').slice(0, 500),
      });
      setSavedMsg('Perfil profesional y datos del negocio actualizados.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Sub-navigation + quick Cerrar sesión */}
      <div className="bg-white border border-[#E8E2DC] rounded-xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('perfil')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors ${
              subTab === 'perfil'
                ? 'bg-[#1F1B1A] text-white'
                : 'text-[#6E6560] hover:bg-[#FAF8F6] hover:text-[#1F1B1A]'
            }`}
          >
            <User className="w-4 h-4" />
            Perfil y negocio
          </button>
          <button
            type="button"
            onClick={() => setSubTab('horarios')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors ${
              subTab === 'horarios'
                ? 'bg-[#1F1B1A] text-white'
                : 'text-[#6E6560] hover:bg-[#FAF8F6] hover:text-[#1F1B1A]'
            }`}
          >
            <Clock className="w-4 h-4" />
            Horarios generales
          </button>
          <button
            type="button"
            onClick={() => setSubTab('seguridad')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors ${
              subTab === 'seguridad'
                ? 'bg-[#1F1B1A] text-white'
                : 'text-[#6E6560] hover:bg-[#FAF8F6] hover:text-[#1F1B1A]'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            Seguridad y acceso
          </button>
        </div>

        <button
          type="button"
          onClick={() => void signOut(auth)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          Cerrar sesión
        </button>
      </div>

      {subTab === 'perfil' && (
        <form onSubmit={handleSave} className="space-y-6">
          {/* Official public link banner */}
          <div className="bg-white border border-[#E8E2DC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <span className="text-xs text-[#6E6560] block">
                Enlace público de Beauty Agenda para compartir con tus clientas
              </span>
              <span className="font-mono text-sm font-medium text-[#1F1B1A] break-all">
                {publicLink}
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(publicLink);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              {copied ? 'Copiado' : 'Copiar enlace'}
            </button>
          </div>

          {savedMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
              {savedMsg}
            </div>
          )}

          {/* Profile & business identity */}
          <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
            <div>
              <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
                Perfil profesional de Andrea Rojas y del negocio
              </h3>
              <p className="text-xs text-[#6E6560] mt-0.5">
                Esta información se muestra en la pantalla de bienvenida y en tu página pública de reservas.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#6E6560] mb-1">Nombre del estudio</label>
                <input
                  type="text"
                  value={form.businessName}
                  onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-[#6E6560] mb-1">Nombre de la profesional</label>
                <input
                  type="text"
                  value={form.professionalName}
                  onChange={(e) => setForm({ ...form, professionalName: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-[#6E6560] mb-1">Especialidad principal</label>
                <select
                  value={form.specialty}
                  onChange={(e) =>
                    setForm({ ...form, specialty: e.target.value as BeautySpecialty })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                >
                  <option value="lashista">Lashista (Extensiones de pestañas)</option>
                  <option value="cejas">Especialista en cejas</option>
                  <option value="manicurista">Manicurista</option>
                  <option value="maquilladora">Maquilladora</option>
                  <option value="estilista">Estilista</option>
                  <option value="integral">Estudio de belleza integral</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#6E6560] mb-1">Identificador del enlace</label>
                <input
                  type="text"
                  value={form.bookingSlug}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      bookingSlug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[#6E6560] mb-1">Número de WhatsApp (con código país)</label>
                <input
                  type="text"
                  value={form.whatsappNumber}
                  onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[#6E6560] mb-1">Dirección del estudio</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Ej. Indianápolis, Manzana 3, Casa 22 · Popayán, Cauca"
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="text-xs text-[#6E6560] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#9D5C63]" />
                    <span>Enlace de Google Maps (Cómo llegar)</span>
                  </label>
                  <a
                    href={buildGoogleMapsUrl(form.googleMapsUrl, form.address)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#9D5C63] hover:underline"
                  >
                    <span>Probar en Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <input
                  type="url"
                  maxLength={500}
                  value={form.googleMapsUrl || ''}
                  onChange={(e) => setForm({ ...form, googleMapsUrl: e.target.value })}
                  placeholder="https://goo.gl/maps/..."
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[#6E6560] mb-1">Instagram</label>
                <input
                  type="text"
                  value={form.instagramHandle}
                  onChange={(e) => setForm({ ...form, instagramHandle: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-[#6E6560] mb-1">TikTok (opcional)</label>
                <input
                  type="text"
                  value={form.tiktokHandle}
                  onChange={(e) => setForm({ ...form, tiktokHandle: e.target.value })}
                  placeholder="@tuusuario"
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs text-[#6E6560] mb-1">Frase de presentación</label>
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
              </div>

              <div className="bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg p-3.5 space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full overflow-hidden border border-[#E8E2DC] shrink-0">
                    <StudioImage
                      src={form.avatarUrl}
                      alt={form.professionalName}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <label className="block text-xs font-medium text-[#1F1B1A] mb-1">
                      Foto de perfil de Andrea Rojas
                    </label>
                    <select
                      value={
                        [
                          GENERATED_IMAGES.proAvatar,
                          GENERATED_IMAGES.heroStudio,
                          '',
                        ].includes(form.avatarUrl)
                          ? form.avatarUrl
                          : 'custom'
                      }
                      onChange={(e) => {
                        if (e.target.value !== 'custom') {
                          setForm({ ...form, avatarUrl: e.target.value });
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E8E2DC] rounded-lg"
                    >
                      <option value={GENERATED_IMAGES.proAvatar}>Foto oficial de Andrea Rojas (Lashista)</option>
                      <option value={GENERATED_IMAGES.heroStudio}>Imagen del estudio</option>
                      <option value="">Inicial tipográfica</option>
                      <option value="custom">URL externa personalizada</option>
                    </select>
                  </div>
                </div>
                <input
                  type="url"
                  maxLength={500}
                  value={form.avatarUrl}
                  onChange={(e) => setForm({ ...form, avatarUrl: e.target.value })}
                  placeholder="O pega un enlace https:// de tu foto"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E8E2DC] rounded-lg font-mono"
                />
              </div>

              <div className="bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg p-3.5 space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-16 h-11 rounded-md overflow-hidden border border-[#E8E2DC] shrink-0">
                    <StudioImage
                      src={form.coverUrl}
                      alt={form.businessName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <label className="block text-xs font-medium text-[#1F1B1A] mb-1">
                      Imagen de portada principal
                    </label>
                    <select
                      value={
                        [
                          GENERATED_IMAGES.heroStudio,
                          GENERATED_IMAGES.lashClassic,
                          GENERATED_IMAGES.lashHybrid,
                          GENERATED_IMAGES.lashVolume,
                          GENERATED_IMAGES.priceFlyer,
                        ].includes(form.coverUrl)
                          ? form.coverUrl
                          : 'custom'
                      }
                      onChange={(e) => {
                        if (e.target.value !== 'custom') {
                          setForm({ ...form, coverUrl: e.target.value });
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E8E2DC] rounded-lg"
                    >
                      <option value={GENERATED_IMAGES.heroStudio}>Cabina / Estudio principal</option>
                      <option value={GENERATED_IMAGES.priceFlyer}>Flyer oficial · Andrea Rojas Lash Studio</option>
                      <option value={GENERATED_IMAGES.lashClassic}>Detalle efecto natural</option>
                      <option value={GENERATED_IMAGES.lashHybrid}>Detalle efecto diseño</option>
                      <option value={GENERATED_IMAGES.lashVolume}>Detalle volumen</option>
                      <option value="custom">URL externa personalizada</option>
                    </select>
                  </div>
                </div>
                <input
                  type="url"
                  maxLength={500}
                  value={form.coverUrl}
                  onChange={(e) => setForm({ ...form, coverUrl: e.target.value })}
                  placeholder="O pega un enlace https:// de tu portada"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E8E2DC] rounded-lg font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs text-[#6E6560] mb-1">Descripción del negocio</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Policies */}
          <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
            <h4 className="text-base font-semibold text-[#1F1B1A]">Políticas visibles al público</h4>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-[#6E6560] mb-1">Política de cancelación</label>
                <textarea
                  rows={2}
                  value={form.cancellationPolicy}
                  onChange={(e) => setForm({ ...form, cancellationPolicy: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-[#6E6560] mb-1">Política de inasistencia</label>
                <textarea
                  rows={2}
                  value={form.noShowPolicy}
                  onChange={(e) => setForm({ ...form, noShowPolicy: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 text-sm font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B]"
            >
              {saving ? 'Guardando...' : 'Guardar configuración del perfil'}
            </button>
          </div>
        </form>
      )}

      {subTab === 'horarios' && (
        <AdminAvailabilityView settings={settings} busySlots={busySlots} />
      )}

      {subTab === 'seguridad' && (
        <AdminSecurityView onRefreshAuth={onRefreshAuth} />
      )}
    </div>
  );
}
