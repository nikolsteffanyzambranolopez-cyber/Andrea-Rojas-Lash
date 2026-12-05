import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'sidebar';
}

export function PWAInstallButton({ variant = 'compact' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonClasses =
    variant === 'sidebar'
      ? 'w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-[#FAF8F6] border border-[#E8E2DC] text-[#1F1B1A] rounded-lg hover:border-[#9D5C63] transition-colors whitespace-nowrap'
      : 'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#FAF8F6] border border-[#E8E2DC] text-[#1F1B1A] rounded-lg hover:border-[#9D5C63] transition-colors whitespace-nowrap shrink-0';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClasses}>
        {isIOS ? (
          <Smartphone className="w-3.5 h-3.5 text-[#9D5C63]" />
        ) : (
          <Download className="w-3.5 h-3.5 text-[#9D5C63]" />
        )}
        <span>Instalar app</span>
      </button>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-5">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-[#E8E2DC] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-editorial text-2xl font-semibold text-[#1F1B1A]">
                  Instalar Beauty Agenda
                </h3>
                <p className="text-xs text-[#6E6560] mt-1">
                  Agrégala a tu pantalla de inicio en iPhone o iPad para abrirla como aplicación.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 text-[#6E6560] hover:text-[#1F1B1A]"
                aria-label="Cerrar guía de instalación"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-2.5 text-xs text-[#1F1B1A] bg-[#FAF8F6] border border-[#E8E2DC] rounded-xl p-4">
              <li className="flex items-start gap-2">
                <span className="font-semibold text-[#9D5C63]">1.</span>
                <span className="flex items-center gap-1 flex-wrap">
                  Toca el botón <Share className="w-3.5 h-3.5 inline text-[#9D5C63]" />{' '}
                  <strong>Compartir</strong> en la barra inferior de Safari.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-semibold text-[#9D5C63]">2.</span>
                <span>
                  Desliza y selecciona <strong>Agregar a inicio</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-semibold text-[#9D5C63]">3.</span>
                <span>
                  Pulsa <strong>Agregar</strong> arriba a la derecha.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 text-xs font-medium bg-[#1F1B1A] text-white rounded-lg hover:bg-[#9D5C63] transition-colors"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
}
