import type { Timestamp } from 'firebase/firestore';

export type BeautySpecialty =
  | 'lashista'
  | 'manicurista'
  | 'estilista'
  | 'maquilladora'
  | 'cejas'
  | 'integral';

export type AppointmentSource =
  | 'online'
  | 'manual_whatsapp'
  | 'manual_instagram'
  | 'manual_llamada'
  | 'manual_presencial';

export type AppointmentStatus =
  | 'solicitud_recibida'
  | 'pendiente_aprobacion'
  | 'pendiente_anticipo'
  | 'confirmada'
  | 'reprogramada'
  | 'cancelada'
  | 'en_atencion'
  | 'realizada'
  | 'no_asistio'
  | 'vencida';

export type PaymentStatus =
  | 'no_requiere_anticipo'
  | 'anticipo_opcional'
  | 'anticipo_pendiente'
  | 'comprobante_enviado'
  | 'en_verificacion'
  | 'anticipo_confirmado'
  | 'pago_rechazado'
  | 'pago_vencido'
  | 'pago_parcial'
  | 'pagado_completamente'
  | 'saldo_pendiente';

export type DepositType =
  | 'sin_anticipo'
  | 'anticipo_obligatorio'
  | 'anticipo_opcional';

export type DepositCalculation = 'fijo' | 'porcentaje' | 'personalizado';

export type PaymentMethod =
  | 'nequi'
  | 'daviplata'
  | 'transferencia'
  | 'efectivo'
  | 'otro';

export type PaymentVerificationStatus =
  | 'en_verificacion'
  | 'confirmado'
  | 'rechazado';

export type WaitlistStatus =
  | 'en_espera'
  | 'ofertado'
  | 'aceptado'
  | 'expirado'
  | 'cancelado';

export type NotificationType =
  | 'nueva_solicitud'
  | 'comprobante_enviado'
  | 'cita_cancelada'
  | 'cita_proxima'
  | 'anticipo_pendiente'
  | 'solicitud_por_vencer'
  | 'horario_liberado'
  | 'pago_registrado'
  | 'lista_espera'
  | 'verificacion_whatsapp';

export interface DayBreak {
  start: string; // "12:30"
  end: string;   // "13:30"
}

export interface DaySchedule {
  enabled: boolean;
  start: string; // "09:00"
  end: string;   // "18:00"
  breaks: DayBreak[];
  customSlots?: string[]; // Exact appointment start times, e.g. ["10:00", "12:30", "15:00", "19:45"]
}

export interface SpecialDateConfig {
  closed: boolean;
  start?: string;
  end?: string;
  breaks?: DayBreak[];
  customSlots?: string[];
  note?: string;
}

export interface BusinessPublicSettings {
  kind: 'public';
  businessName: string;
  professionalName: string;
  specialty: BeautySpecialty;
  tagline: string;
  description: string;
  address: string;
  googleMapsUrl?: string;
  whatsappNumber: string;
  instagramHandle: string;
  tiktokHandle: string;
  bookingSlug: string;
  logoUrl: string;
  coverUrl: string;
  avatarUrl: string;
  cancellationPolicy: string;
  noShowPolicy: string;
  depositPolicy: string;
  defaultDepositType: DepositType;
  defaultDepositCalculation: 'fijo' | 'porcentaje';
  defaultDepositValue: number;
  paymentHoldMinutes: number;
  defaultBufferMinutes: number;
  waitlistOfferMinutes: number;
  requireManualConfirmation: boolean;
  weeklySchedule: Record<string, DaySchedule>; // "0" (Sun) .. "6" (Sat)
  specialDates: Record<string, SpecialDateConfig>; // "YYYY-MM-DD"
  updatedAt?: Timestamp;
}

export interface BusinessPaymentSettings {
  kind: 'payment_methods';
  accountHolder: string;
  nequiNumber: string;
  daviplataNumber: string;
  bankName: string;
  accountType: string;
  accountNumber: string;
  paymentInstructions: string;
  updatedAt?: Timestamp;
}

export interface ServiceItem {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  price: number;
  durationMinutes: number;
  prepBufferMinutes: number;
  active: boolean;
  category: string;
  specialty: BeautySpecialty;
  displayOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ClientProfile {
  id: string;
  fullName: string;
  phone: string;
  phoneKey?: string;
  email?: string;
  notes?: string;
  preferences?: string;
  totalAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  noShowCount: number;
  totalPaid: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppointmentHistoryEntry {
  at: string;
  actor: 'clienta' | 'profesional' | 'sistema';
  action: string;
  detail: string;
}

export interface Appointment {
  id: string;
  trackingCode: string;
  clientId?: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  notes?: string;
  serviceId: string;
  serviceName: string;
  servicePrice: number;
  serviceDurationMinutes: number;
  prepBufferMinutes: number;
  totalBlockMinutes: number;
  date: string;
  startMinutes: number;
  endMinutes: number;
  startTime: string;
  endTime: string;
  source: AppointmentSource;
  appointmentStatus: AppointmentStatus;
  depositType: DepositType;
  depositCalculation: DepositCalculation;
  depositValue: number;
  depositRequiredAmount: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: PaymentStatus;
  holdExpiresAtMs?: number;
  history?: AppointmentHistoryEntry[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PublicBooking {
  trackingCode: string;
  appointmentId: string;
  clientFirstName: string;
  serviceId: string;
  serviceName: string;
  servicePrice: number;
  serviceDurationMinutes: number;
  date: string;
  startMinutes: number;
  endMinutes: number;
  startTime: string;
  endTime: string;
  appointmentStatus: AppointmentStatus;
  depositType: DepositType;
  depositRequiredAmount: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: PaymentStatus;
  holdExpiresAtMs?: number;
  receiptImageUrl?: string;
  receiptMethod?: string;
  receiptReference?: string;
  statusNote?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BusySlot {
  id: string;
  appointmentId: string;
  date: string;
  startMinutes: number;
  endMinutes: number;
  status: 'hold' | 'confirmed' | 'blocked' | 'released';
  expiresAtMs?: number;
  releaseToken?: string;
  updatedAt?: Timestamp;
}

export interface PaymentRecord {
  id: string;
  appointmentId: string;
  trackingCode: string;
  clientName: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  receiptImageUrl?: string;
  notes?: string;
  verificationStatus: PaymentVerificationStatus;
  paidAt?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WaitlistEntry {
  id: string;
  date: string;
  desiredStartMinutes: number;
  desiredTime: string;
  serviceId: string;
  serviceName: string;
  serviceDurationMinutes: number;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  status: WaitlistStatus;
  offerToken?: string;
  offerExpiresAtMs?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WaitlistOffer {
  offerToken: string;
  waitlistId: string;
  date: string;
  desiredStartMinutes: number;
  desiredTime: string;
  serviceId: string;
  serviceName: string;
  serviceDurationMinutes: number;
  clientFirstName: string;
  status: 'ofertado' | 'aceptado' | 'expirado' | 'cancelado';
  expiresAtMs: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AdminNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  appointmentId?: string;
  read: boolean;
  createdAt?: Timestamp;
}

export interface WhatsAppVerificationAppointmentSummary {
  id: string;
  trackingCode: string;
  serviceName: string;
  date: string;
  startTime: string;
  endTime: string;
  appointmentStatus: AppointmentStatus;
  paymentStatus: PaymentStatus;
  servicePrice: number;
  paidAmount: number;
  balanceDue: number;
}

export interface WhatsAppVerification {
  token: string;
  phoneKey: string;
  status: 'pendiente' | 'verificado' | 'expirado';
  clientId: string;
  clientName: string;
  pendingProfileName: string;
  verifiedAppointments: WhatsAppVerificationAppointmentSummary[];
  expiresAtMs: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const APPOINTMENT_STATUS_META: Record<
  AppointmentStatus,
  { label: string; toneClass: string; calendarBg: string; calendarBorder: string }
> = {
  solicitud_recibida: {
    label: 'Solicitud recibida',
    toneClass: 'bg-sky-50 text-sky-800 border-sky-200',
    calendarBg: 'bg-sky-50',
    calendarBorder: 'border-sky-300',
  },
  pendiente_aprobacion: {
    label: 'Pendiente de aprobación',
    toneClass: 'bg-amber-50 text-amber-800 border-amber-200',
    calendarBg: 'bg-amber-50',
    calendarBorder: 'border-amber-300',
  },
  pendiente_anticipo: {
    label: 'Pendiente de anticipo',
    toneClass: 'bg-orange-50 text-orange-800 border-orange-200',
    calendarBg: 'bg-orange-50',
    calendarBorder: 'border-orange-300',
  },
  confirmada: {
    label: 'Confirmada',
    toneClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    calendarBg: 'bg-emerald-50',
    calendarBorder: 'border-emerald-300',
  },
  reprogramada: {
    label: 'Reprogramada',
    toneClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    calendarBg: 'bg-indigo-50',
    calendarBorder: 'border-indigo-300',
  },
  en_atencion: {
    label: 'En atención',
    toneClass: 'bg-[#F7ECEE] text-[#7E454B] border-[#DFC5C8]',
    calendarBg: 'bg-[#F7ECEE]',
    calendarBorder: 'border-[#9D5C63]',
  },
  realizada: {
    label: 'Realizada',
    toneClass: 'bg-stone-100 text-stone-800 border-stone-300',
    calendarBg: 'bg-stone-100',
    calendarBorder: 'border-stone-300',
  },
  cancelada: {
    label: 'Cancelada',
    toneClass: 'bg-rose-50 text-rose-800 border-rose-200',
    calendarBg: 'bg-rose-50/70',
    calendarBorder: 'border-rose-200',
  },
  no_asistio: {
    label: 'No asistió',
    toneClass: 'bg-red-50 text-red-900 border-red-200',
    calendarBg: 'bg-red-50',
    calendarBorder: 'border-red-300',
  },
  vencida: {
    label: 'Vencida',
    toneClass: 'bg-neutral-100 text-neutral-600 border-neutral-300',
    calendarBg: 'bg-neutral-100',
    calendarBorder: 'border-neutral-300',
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; toneClass: string }
> = {
  no_requiere_anticipo: {
    label: 'No requiere anticipo',
    toneClass: 'text-stone-600 bg-stone-100 border-stone-200',
  },
  anticipo_opcional: {
    label: 'Anticipo opcional',
    toneClass: 'text-sky-800 bg-sky-50 border-sky-200',
  },
  anticipo_pendiente: {
    label: 'Anticipo pendiente',
    toneClass: 'text-amber-800 bg-amber-50 border-amber-200',
  },
  comprobante_enviado: {
    label: 'Comprobante enviado',
    toneClass: 'text-indigo-800 bg-indigo-50 border-indigo-200',
  },
  en_verificacion: {
    label: 'En verificación',
    toneClass: 'text-orange-800 bg-orange-50 border-orange-200',
  },
  anticipo_confirmado: {
    label: 'Anticipo confirmado',
    toneClass: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  },
  pago_rechazado: {
    label: 'Pago rechazado',
    toneClass: 'text-rose-800 bg-rose-50 border-rose-200',
  },
  pago_vencido: {
    label: 'Pago vencido',
    toneClass: 'text-neutral-700 bg-neutral-100 border-neutral-300',
  },
  pago_parcial: {
    label: 'Pago parcial',
    toneClass: 'text-teal-800 bg-teal-50 border-teal-200',
  },
  pagado_completamente: {
    label: 'Pagado completamente',
    toneClass: 'text-emerald-900 bg-emerald-100 border-emerald-300',
  },
  saldo_pendiente: {
    label: 'Saldo pendiente',
    toneClass: 'text-amber-900 bg-amber-50 border-amber-200',
  },
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  transferencia: 'Transferencia bancaria',
  efectivo: 'Efectivo',
  otro: 'Otro medio',
};

export const SOURCE_LABELS: Record<AppointmentSource, string> = {
  online: 'Reserva web',
  manual_whatsapp: 'Manual · WhatsApp',
  manual_instagram: 'Manual · Instagram',
  manual_llamada: 'Manual · Llamada',
  manual_presencial: 'Manual · Presencial',
};
