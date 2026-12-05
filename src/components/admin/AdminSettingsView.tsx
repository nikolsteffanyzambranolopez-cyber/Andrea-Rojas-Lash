import React, { useEffect, useMemo, useState } from 'react';
import { Copy, ExternalLink, MapPin, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import {
  batchUpdateServiceTariffsAdmin,
  saveBusinessPublicSettings,
  syncDefaultEffectsCatalogAdmin,
} from '../../services/bookingEngine';
import { GENERATED_IMAGES } from '../../services/defaultData';
import type {
  BeautySpecialty,
  BusinessPublicSettings,
  DepositType,
  ServiceItem,
} from '../../types/beautyAgenda';
import { buildGoogleMapsUrl } from '../../utils/formatters';
import { StudioImage } from '../StudioImage';

interface AdminSettingsViewProps {
  settings: BusinessPublicSettings;
  services: ServiceItem[];
  onOpenServicesTab?: () => void;
  onOpenSecurityTab?: () => void;
}

export function AdminSettingsView({
  settings,
  services,
  onOpenServicesTab,
  onOpenSecurityTab,
}: AdminSettingsViewProps) {
  const [form, setForm] = useState<BusinessPublicSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [copied, setCopied] = useState(false);

  // Quick private tariff editor inside Andrea Rojas's profile
  const [tariffDrafts, setTariffDrafts] = useState<
    Array<{ id: string; name: string; price: number; durationMinutes: number; active: boolean }>
  >([]);
  const [savingTariffs, setSavingTariffs] = useState(false);
  const [tariffFeedback, setTariffFeedback] = useState('');

  const orderedServices = useMemo(
    () => [...services].sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)),
    [services]
  );

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    setTariffDrafts(
      orderedServices.map((s) => ({
        id: s.id,
        name: s.name,
        price: s.price,
        durationMinutes: s.durationMinutes,
        active: s.active,
      }))
    );
  }, [orderedServices]);

  const handleSaveTariffs = async () => {
    setSavingTariffs(true);
    setTariffFeedback('');
    try {
      await batchUpdateServiceTariffsAdmin(tariffDrafts);
      setTariffFeedback('Tarifas privadas y servicios actualizados correctamente.');
    } finally {
      setSavingTariffs(false);
    }
  };

  const handleApplyOfficialPrices = async () => {
    setSavingTariffs(true);
    setTariffFeedback('');
    try {
      await syncDefaultEffectsCatalogAdmin(true);
      setTariffFeedback('Catálogo base actualizado (Retoques primero y precios privados en COP).');
    } finally {
      setSavingTariffs(false);
    }
  };

  const publicLink = `${window.location.origin}${window.location.pathname}?estudio=${form.bookingSlug || 'andrea-rojas-lash-studio'}`;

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
      setSavedMsg('Configuración del negocio y perfil de Andrea Rojas actualizados.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      {/* Public link banner */}
      <div className="bg-white border border-[#E8E2DC] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs text-[#6E6560] block">
            Enlace público de Andrea Rojas para compartir en WhatsApp e Instagram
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
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg"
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

      {/* Business & Provider identity */}
      <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
              Perfil profesional de Andrea Rojas y del negocio
            </h3>
            <p className="text-xs text-[#6E6560] mt-0.5">
              Esta información se muestra en la pantalla de bienvenida y en tu página pública de reservas.
            </p>
          </div>
          {onOpenSecurityTab && (
            <button
              type="button"
              onClick={onOpenSecurityTab}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#DFC5C8] text-[#9D5C63] rounded-lg hover:bg-[#F7ECEE] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Seguridad y acceso
            </button>
          )}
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

      {/* Deposit & Time Limits */}
      <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
        <h4 className="text-base font-semibold text-[#1F1B1A]">
          Reglas predeterminadas de anticipos y tiempos
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[#6E6560] mb-1">Anticipo en reservas web</label>
            <select
              value={form.defaultDepositType}
              onChange={(e) =>
                setForm({ ...form, defaultDepositType: e.target.value as DepositType })
              }
              className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
            >
              <option value="sin_anticipo">Sin anticipo</option>
              <option value="anticipo_opcional">Anticipo opcional</option>
              <option value="anticipo_obligatorio">Anticipo obligatorio</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#6E6560] mb-1">Cálculo predeterminado</label>
            <select
              value={form.defaultDepositCalculation}
              onChange={(e) =>
                setForm({
                  ...form,
                  defaultDepositCalculation: e.target.value as 'fijo' | 'porcentaje',
                })
              }
              className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
            >
              <option value="porcentaje">Porcentaje (%)</option>
              <option value="fijo">Valor fijo (COP)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#6E6560] mb-1">
              {form.defaultDepositCalculation === 'porcentaje' ? 'Porcentaje (%)' : 'Monto fijo (COP)'}
            </label>
            <input
              type="number"
              min={0}
              value={form.defaultDepositValue}
              onChange={(e) =>
                setForm({ ...form, defaultDepositValue: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-[#6E6560] mb-1">
              Plazo bloqueo temporal para pago (min)
            </label>
            <input
              type="number"
              min={5}
              max={1440}
              value={form.paymentHoldMinutes}
              onChange={(e) =>
                setForm({ ...form, paymentHoldMinutes: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-[#6E6560] mb-1">
              Tiempo para aceptar lista de espera (min)
            </label>
            <input
              type="number"
              min={5}
              max={1440}
              value={form.waitlistOfferMinutes}
              onChange={(e) =>
                setForm({ ...form, waitlistOfferMinutes: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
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
          <div>
            <label className="block text-xs text-[#6E6560] mb-1">Condiciones generales de anticipos</label>
            <textarea
              rows={2}
              value={form.depositPolicy}
              onChange={(e) => setForm({ ...form, depositPolicy: e.target.value })}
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

      {/* Inline Services & Private Pricing Editor inside Provider Profile */}
      <div className="bg-white border border-[#E8E2DC] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="text-base font-semibold text-[#1F1B1A] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#9D5C63]" />
              Lista privada de servicios y tarifas internas
            </h4>
            <p className="text-xs text-[#6E6560] mt-0.5">
              Estos precios son exclusivos de tu gestión interna y contable (no se muestran en el catálogo público).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingTariffs}
              onClick={handleApplyOfficialPrices}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63] whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${savingTariffs ? 'animate-spin' : ''}`} />
              Restablecer orden y tarifas base
            </button>
            {onOpenServicesTab && (
              <button
                type="button"
                onClick={onOpenServicesTab}
                className="px-3 py-1.5 text-xs font-medium text-[#9D5C63] border border-[#DFC5C8] rounded-lg hover:bg-[#F7ECEE] whitespace-nowrap"
              >
                Abrir catálogo completo
              </button>
            )}
          </div>
        </div>

        {tariffFeedback && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
            {tariffFeedback}
          </div>
        )}

        <div className="overflow-x-auto border border-[#E8E2DC] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F6] border-b border-[#E8E2DC] text-[#6E6560]">
              <tr>
                <th className="px-3 py-2.5 font-medium">Servicio / Efecto</th>
                <th className="px-3 py-2.5 font-medium">Tarifa interna (COP)</th>
                <th className="px-3 py-2.5 font-medium">Duración (min)</th>
                <th className="px-3 py-2.5 font-medium text-center">Visible</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E2DC]">
              {tariffDrafts.map((item, idx) => (
                <tr key={item.id}>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) => {
                        const next = [...tariffDrafts];
                        next[idx] = { ...item, name: e.target.value };
                        setTariffDrafts(next);
                      }}
                      className="w-full min-w-[160px] px-2.5 py-1.5 text-xs bg-[#FAF8F6] border border-[#E8E2DC] rounded-md"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={item.price}
                      onChange={(e) => {
                        const next = [...tariffDrafts];
                        next[idx] = { ...item, price: Number(e.target.value) };
                        setTariffDrafts(next);
                      }}
                      className="w-28 px-2.5 py-1.5 text-xs font-mono font-semibold bg-[#FAF8F6] border border-[#E8E2DC] rounded-md tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={10}
                      max={600}
                      value={item.durationMinutes}
                      onChange={(e) => {
                        const next = [...tariffDrafts];
                        next[idx] = { ...item, durationMinutes: Number(e.target.value) };
                        setTariffDrafts(next);
                      }}
                      className="w-20 px-2.5 py-1.5 text-xs font-mono bg-[#FAF8F6] border border-[#E8E2DC] rounded-md tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-2 text-center">
                    <input
                      type="checkbox"
                      checked={item.active}
                      onChange={(e) => {
                        const next = [...tariffDrafts];
                        next[idx] = { ...item, active: e.target.checked };
                        setTariffDrafts(next);
                      }}
                      className="rounded border-[#E8E2DC]"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={savingTariffs || tariffDrafts.length === 0}
            onClick={handleSaveTariffs}
            className="px-5 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {savingTariffs ? 'Guardando tarifas...' : 'Guardar lista de precios'}
          </button>
        </div>
      </div>
    </form>
  );
}
