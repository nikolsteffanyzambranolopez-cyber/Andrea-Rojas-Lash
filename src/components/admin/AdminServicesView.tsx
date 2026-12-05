import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  deleteServiceAdmin,
  reorderServicesAdmin,
  saveServiceAdmin,
  syncDefaultEffectsCatalogAdmin,
} from '../../services/bookingEngine';
import { GENERATED_IMAGES } from '../../services/defaultData';
import type { BeautySpecialty, ServiceItem } from '../../types/beautyAgenda';
import { compressServiceImage, formatCOP, formatDurationEs } from '../../utils/formatters';
import { StudioImage } from '../StudioImage';

interface AdminServicesViewProps {
  services: ServiceItem[];
}

export function AdminServicesView({ services }: AdminServicesViewProps) {
  const [editing, setEditing] = useState<Partial<ServiceItem> | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [quickPrices, setQuickPrices] = useState<Record<string, number>>({});
  const [quickNames, setQuickNames] = useState<Record<string, string>>({});
  const [savingQuickId, setSavingQuickId] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const orderedServices = useMemo(
    () => [...services].sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)),
    [services]
  );

  const handleSyncEffects = async () => {
    setSyncingCatalog(true);
    setSyncMsg('');
    try {
      await syncDefaultEffectsCatalogAdmin(true);
      setQuickPrices({});
      setQuickNames({});
      setConfirmResetOpen(false);
      setSyncMsg('Catálogo base restablecido (Retoques primero y precios actualizados en COP).');
    } finally {
      setSyncingCatalog(false);
    }
  };

  const openNew = () => {
    setUploadError('');
    setEditing({
      name: '',
      description: '',
      imageUrl: GENERATED_IMAGES.lashClassic,
      price: 65000,
      durationMinutes: 120,
      prepBufferMinutes: 15,
      active: true,
      category: 'Set completo',
      specialty: 'lashista',
      displayOrder: orderedServices.length + 1,
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    setUploadError('');
    try {
      const compressedDataUrl = await compressServiceImage(file);
      setEditing({ ...editing, imageUrl: compressedDataUrl });
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'No pudimos cargar la fotografía seleccionada.'
      );
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name) return;
    setSaving(true);
    try {
      await saveServiceAdmin(editing);
      setEditing(null);
      setUploadError('');
      setSyncMsg('Servicio guardado correctamente.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveQuickUpdate = async (srv: ServiceItem) => {
    const nextPrice = quickPrices[srv.id] ?? srv.price;
    const nextName = (quickNames[srv.id] ?? srv.name).trim();
    if (!nextName || (nextPrice === srv.price && nextName === srv.name)) return;
    setSavingQuickId(srv.id);
    setSyncMsg('');
    try {
      await saveServiceAdmin({
        ...srv,
        name: nextName,
        price: Math.max(0, Math.round(nextPrice)),
      });
      setQuickPrices((prev) => {
        const copy = { ...prev };
        delete copy[srv.id];
        return copy;
      });
      setQuickNames((prev) => {
        const copy = { ...prev };
        delete copy[srv.id];
        return copy;
      });
      setSyncMsg(`"${nextName}" actualizado. El catálogo público ya muestra este cambio.`);
    } finally {
      setSavingQuickId(null);
    }
  };

  const handleMoveOrder = async (index: number, dir: -1 | 1) => {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= orderedServices.length) return;
    const copy = [...orderedServices];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    const updates = copy.map((item, idx) => ({
      id: item.id,
      displayOrder: idx + 1,
    }));
    await reorderServicesAdmin(updates);
  };

  const handleToggleActive = async (srv: ServiceItem) => {
    await saveServiceAdmin({ ...srv, active: !srv.active });
  };

  const handleDelete = async (id: string) => {
    await deleteServiceAdmin(id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
            Catálogo de servicios y precios
          </h3>
          <p className="text-xs text-[#6E6560] mt-0.5">
            Administra nombres, fotografías, descripciones, precios, duraciones y orden. Los cambios se reflejan automáticamente en el catálogo de tus clientas sin alterar citas anteriores.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!confirmResetOpen ? (
            <button
              type="button"
              disabled={syncingCatalog}
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E8E2DC] text-[#1F1B1A] rounded-lg hover:border-[#9D5C63] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingCatalog ? 'animate-spin' : ''}`} />
              Restablecer catálogo base
            </button>
          ) : (
            <div className="flex items-center gap-1.5 bg-[#FAF8F6] border border-[#DFC5C8] rounded-lg px-2.5 py-1.5">
              <span className="text-[11px] text-[#7E454B]">¿Restablecer catálogo?</span>
              <button
                type="button"
                disabled={syncingCatalog}
                onClick={() => void handleSyncEffects()}
                className="px-2 py-1 text-[11px] font-medium bg-[#9D5C63] text-white rounded"
              >
                {syncingCatalog ? 'Aplicando...' : 'Confirmar'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-2 py-1 text-[11px] text-[#6E6560]"
              >
                Cancelar
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg hover:bg-[#7E454B] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Agregar servicio
          </button>
        </div>
      </div>

      {syncMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
          {syncMsg}
        </div>
      )}

      {editing && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-[#9D5C63]/50 rounded-xl p-6 space-y-4"
        >
          <h4 className="text-base font-semibold text-[#1F1B1A]">
            {editing.id ? 'Modificar servicio' : 'Nuevo servicio'}
          </h4>

          {uploadError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
              {uploadError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs text-[#6E6560] mb-1">Nombre del servicio *</label>
              <input
                type="text"
                required
                value={editing.name || ''}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Especialidad</label>
              <select
                value={editing.specialty || 'lashista'}
                onChange={(e) =>
                  setEditing({ ...editing, specialty: e.target.value as BeautySpecialty })
                }
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              >
                <option value="lashista">Extensiones de pestañas</option>
                <option value="cejas">Cejas y laminado</option>
                <option value="manicurista">Manicure y uñas</option>
                <option value="maquilladora">Maquillaje</option>
                <option value="estilista">Estilismo</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Precio del servicio (COP) *</label>
              <input
                type="number"
                required
                min={0}
                step={1000}
                value={editing.price ?? 0}
                onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Duración (minutos) *</label>
              <input
                type="number"
                required
                min={10}
                max={600}
                value={editing.durationMinutes ?? 60}
                onChange={(e) =>
                  setEditing({ ...editing, durationMinutes: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[#6E6560] mb-1">
                Tiempo limpieza / preparación (min)
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={editing.prepBufferMinutes ?? 15}
                onChange={(e) =>
                  setEditing({ ...editing, prepBufferMinutes: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Categoría</label>
              <input
                type="text"
                value={editing.category || ''}
                onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs text-[#6E6560] mb-1">Orden visible</label>
              <input
                type="number"
                min={1}
                value={editing.displayOrder ?? 1}
                onChange={(e) =>
                  setEditing({ ...editing, displayOrder: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg tabular-nums"
              />
            </div>

            <div className="flex items-center gap-2 pt-5">
              <input
                id="srv-active"
                type="checkbox"
                checked={Boolean(editing.active)}
                onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                className="rounded border-[#E8E2DC]"
              />
              <label htmlFor="srv-active" className="text-sm text-[#1F1B1A]">
                Servicio activo para reservas
              </label>
            </div>

            {/* Image Upload + Preset Picker */}
            <div className="sm:col-span-2 lg:col-span-3 bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-3 aspect-[4/3] rounded-lg overflow-hidden border border-[#E8E2DC] bg-white">
                <StudioImage
                  src={editing.imageUrl}
                  alt={editing.name || 'Vista previa'}
                  fallbackTitle={editing.name || 'Servicio'}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="sm:col-span-9 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg cursor-pointer hover:bg-[#9D5C63] transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Subir foto desde mi dispositivo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="sr-only"
                    />
                  </label>

                  <select
                    value={
                      [
                        '',
                        GENERATED_IMAGES.lashClassic,
                        GENERATED_IMAGES.lashHybrid,
                        GENERATED_IMAGES.lashVolume,
                        GENERATED_IMAGES.priceFlyer,
                      ].includes(editing.imageUrl || '')
                        ? editing.imageUrl || ''
                        : 'custom'
                    }
                    onChange={(e) => {
                      if (e.target.value !== 'custom') {
                        setEditing({ ...editing, imageUrl: e.target.value });
                      }
                    }}
                    className="px-3 py-2 text-xs bg-white border border-[#E8E2DC] rounded-lg"
                  >
                    <option value="">Sin fotografía (tarjeta tipográfica)</option>
                    <option value={GENERATED_IMAGES.lashClassic}>Foto estudio · Efecto natural</option>
                    <option value={GENERATED_IMAGES.lashHybrid}>Foto estudio · Efecto diseño</option>
                    <option value={GENERATED_IMAGES.lashVolume}>Foto estudio · Volumen</option>
                    <option value={GENERATED_IMAGES.priceFlyer}>Flyer oficial Andrea Rojas</option>
                    <option value="custom">Imagen subida o enlace personalizado</option>
                  </select>
                </div>

                <input
                  type="text"
                  value={
                    editing.imageUrl?.startsWith('data:image/')
                      ? ''
                      : editing.imageUrl || ''
                  }
                  onChange={(e) => setEditing({ ...editing, imageUrl: e.target.value })}
                  placeholder={
                    editing.imageUrl?.startsWith('data:image/')
                      ? 'Imagen personalizada cargada correctamente (pega aquí un enlace https:// si deseas reemplazarla)'
                      : 'O pega un enlace https:// de la fotografía'
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-[#E8E2DC] rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs text-[#6E6560] mb-1">Descripción</label>
              <textarea
                rows={2}
                value={editing.description || ''}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#E8E2DC] rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setUploadError('');
              }}
              className="px-4 py-2 text-xs font-medium border border-[#E8E2DC] rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-medium bg-[#9D5C63] text-white rounded-lg"
            >
              {saving ? 'Guardando...' : 'Guardar servicio'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {orderedServices.map((srv, idx) => {
          const draftPrice = quickPrices[srv.id] ?? srv.price;
          const draftName = quickNames[srv.id] ?? srv.name;
          const priceChanged = quickPrices[srv.id] !== undefined && quickPrices[srv.id] !== srv.price;
          const nameChanged =
            quickNames[srv.id] !== undefined && quickNames[srv.id].trim() !== srv.name;
          const quickChanged = priceChanged || nameChanged;
          return (
            <div
              key={srv.id}
              className="bg-white border border-[#E8E2DC] rounded-xl overflow-hidden flex flex-col"
            >
              <div className="aspect-[4/3] bg-[#F3EFEA] relative">
                <StudioImage
                  src={srv.imageUrl}
                  alt={srv.name}
                  fallbackTitle={srv.name}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-white/95 backdrop-blur-sm border border-[#E8E2DC] rounded-lg p-1 shadow-sm">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => void handleMoveOrder(idx, -1)}
                    className="p-1 text-[#6E6560] hover:text-[#1F1B1A] disabled:opacity-30"
                    title="Subir orden"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono text-[#6E6560] px-1 tabular-nums">
                    #{idx + 1}
                  </span>
                  <button
                    type="button"
                    disabled={idx === orderedServices.length - 1}
                    onClick={() => void handleMoveOrder(idx, 1)}
                    className="p-1 text-[#6E6560] hover:text-[#1F1B1A] disabled:opacity-30"
                    title="Bajar orden"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#6E6560]">
                    <span>{srv.category}</span>
                    <span
                      className={`px-2 py-0.5 rounded border ${
                        srv.active
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-stone-100 text-stone-600 border-stone-200'
                      }`}
                    >
                      {srv.active ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>
                  <input
                    type="text"
                    aria-label={`Nombre de ${srv.name}`}
                    value={draftName}
                    onChange={(e) =>
                      setQuickNames((prev) => ({
                        ...prev,
                        [srv.id]: e.target.value,
                      }))
                    }
                    className="w-full px-2 py-1 -mx-2 font-semibold text-base text-[#1F1B1A] bg-transparent border border-transparent hover:border-[#E8E2DC] focus:bg-[#FAF8F6] focus:border-[#9D5C63] rounded-md focus:outline-none"
                  />
                  <p className="text-xs text-[#6E6560] line-clamp-2">{srv.description}</p>
                  <p className="text-xs text-[#6E6560] tabular-nums pt-1">
                    {formatDurationEs(srv.durationMinutes)} + {srv.prepBufferMinutes} min prep.
                  </p>
                </div>

                <div className="pt-3 border-t border-[#E8E2DC] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs text-[#6E6560]">$</span>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        aria-label={`Precio de ${srv.name}`}
                        value={draftPrice}
                        onChange={(e) =>
                          setQuickPrices((prev) => ({
                            ...prev,
                            [srv.id]: Number(e.target.value),
                          }))
                        }
                        className="w-24 px-2 py-1 text-sm font-semibold text-[#1F1B1A] bg-[#FAF8F6] border border-[#E8E2DC] rounded-md tabular-nums focus:outline-none focus:border-[#9D5C63]"
                      />
                      {quickChanged ? (
                        <button
                          type="button"
                          disabled={savingQuickId === srv.id}
                          onClick={() => void handleSaveQuickUpdate(srv)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-[#1F1B1A] text-white rounded-md hover:bg-[#9D5C63] whitespace-nowrap"
                        >
                          <Check className="w-3 h-3" />
                          {savingQuickId === srv.id ? '...' : 'Aplicar'}
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#6E6560] tabular-nums hidden sm:inline">
                          {formatCOP(srv.price)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(srv)}
                        className="px-2.5 py-1.5 text-xs border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
                      >
                        {srv.active ? 'Pausar' : 'Activar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUploadError('');
                          setEditing(srv);
                        }}
                        className="p-1.5 border border-[#E8E2DC] rounded-lg hover:border-[#9D5C63]"
                        title="Editar completo"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(srv.id)}
                        className="p-1.5 border border-rose-200 text-rose-700 rounded-lg hover:bg-rose-50"
                        title="Eliminar"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
