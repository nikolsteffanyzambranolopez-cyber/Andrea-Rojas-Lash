export function formatCOP(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function timeToMinutes(timeStr: string): number {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number.parseInt(hStr || '0', 10);
  const m = Number.parseInt(mStr || '0', 10);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(timeOrMinutes: string | number): string {
  const mins =
    typeof timeOrMinutes === 'number'
      ? timeOrMinutes
      : timeToMinutes(timeOrMinutes);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'p. m.' : 'a. m.';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatDurationEs(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return h === 1 ? '1 hora' : `${h} horas`;
  return `${h} h ${m} min`;
}

export function todayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map((v) => Number.parseInt(v, 10));
  const dt = new Date(y, m - 1, d + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatDateEs(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map((v) => Number.parseInt(v, 10));
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function formatShortDateEs(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map((v) => Number.parseInt(v, 10));
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

export function generateSecureCode(prefix: string, length = 14): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix}-${out}`;
}

export function generateDocId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${generateSecureCode('', 8).replace('-', '')}`;
}

export function calculateDepositAmount(
  price: number,
  depositType: 'sin_anticipo' | 'anticipo_obligatorio' | 'anticipo_opcional',
  calc: 'fijo' | 'porcentaje' | 'personalizado',
  value: number
): number {
  if (depositType === 'sin_anticipo') return 0;
  if (calc === 'porcentaje') {
    const pct = Math.max(0, Math.min(100, value));
    return Math.round((price * pct) / 100);
  }
  return Math.max(0, Math.min(price, Math.round(value)));
}

export function getMondayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map((v) => Number.parseInt(v, 10));
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  return addDaysToDateStr(dateStr, diffToMon);
}

export function getWeekMonToSatDates(mondayStr: string): string[] {
  return Array.from({ length: 6 }, (_, i) => addDaysToDateStr(mondayStr, i));
}

export const PUBLIC_APP_URL = 'https://andrea-rojas-lash.vercel.app';

export function buildPublicAppUrl(query?: Record<string, string>): string {
  const base = PUBLIC_APP_URL.replace(/\/+$/, '');
  if (!query || Object.keys(query).length === 0) {
    return `${base}/`;
  }
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v) params.set(k, v);
  }
  const qs = params.toString();
  return qs ? `${base}/?${qs}` : `${base}/`;
}

export function buildWhatsAppUrl(rawPhone: string, message?: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  const normalized =
    digits.length === 10 && digits.startsWith('3') ? `57${digits}` : digits;
  if (!message || !message.trim()) {
    return `https://wa.me/${normalized}`;
  }
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function normalizePhoneKey(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length === 10 && digits.startsWith('3')) {
    digits = `57${digits}`;
  }
  if (digits.length > 15) {
    digits = digits.slice(-15);
  }
  return digits;
}

export function normalizeClientNameForComparison(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export async function computeClientNameHash(
  phoneKey: string,
  fullName: string
): Promise<string> {
  const normalized = normalizeClientNameForComparison(fullName);
  const payload = `${phoneKey}:${normalized}`;
  const data = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function compressImageDataUrl(file: File, maxDim: number, quality: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No pudimos leer el archivo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error('El archivo seleccionado no es una imagen válida.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No fue posible procesar la imagen.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        if (compressed.length > 335000) {
          resolve(canvas.toDataURL('image/jpeg', 0.52));
        } else {
          resolve(compressed);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function compressReceiptImage(file: File): Promise<string> {
  return compressImageDataUrl(file, 840, 0.74);
}

export async function compressServiceImage(file: File): Promise<string> {
  return compressImageDataUrl(file, 900, 0.78);
}

export function sanitizeExternalUrl(url?: string): string | null {
  if (!url) return null;
  if (url.startsWith('/src/assets/') || url.startsWith('/assets/')) return url;
  if (url.startsWith('data:image/jpeg;base64,') || url.startsWith('data:image/png;base64,')) {
    return url;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function buildGoogleMapsUrl(rawUrl?: string, fallbackAddress?: string): string {
  const safe = sanitizeExternalUrl(rawUrl?.trim());
  if (safe) return safe;
  const query = (fallbackAddress || 'Indianápolis, Manzana 3, Casa 22, Popayán, Cauca').trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
