import {
  APPOINTMENT_STATUS_META,
  PAYMENT_STATUS_META,
  type AppointmentStatus,
  type PaymentStatus,
} from '../types/beautyAgenda';

export function AppointmentStatusTag({ status }: { status: AppointmentStatus }) {
  const meta = APPOINTMENT_STATUS_META[status] || {
    label: status,
    toneClass: 'bg-stone-100 text-stone-700 border-stone-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${meta.toneClass}`}
    >
      {meta.label}
    </span>
  );
}

export function PaymentStatusTag({ status }: { status: PaymentStatus }) {
  const meta = PAYMENT_STATUS_META[status] || {
    label: status,
    toneClass: 'bg-stone-100 text-stone-700 border-stone-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${meta.toneClass}`}
    >
      {meta.label}
    </span>
  );
}
