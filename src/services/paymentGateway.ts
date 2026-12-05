import type { PaymentMethod, PaymentVerificationStatus } from '../types/beautyAgenda';

/**
 * Arquitectura extensible para pasarelas de pago futuras (Wompi, Nequi Business API).
 * En esta primera versión se opera únicamente con verificación manual real por la profesional,
 * sin simular aprobaciones bancarias automáticas.
 */
export interface PaymentTransactionIntent {
  transactionId: string;
  appointmentId: string;
  trackingCode: string;
  amount: number;
  currency: 'COP';
  provider: 'manual' | 'wompi' | 'nequi_api';
  method: PaymentMethod;
  externalReference?: string;
}

export interface WebhookVerificationPayload {
  provider: 'wompi' | 'nequi_api';
  externalTransactionId: string;
  appointmentId: string;
  amount: number;
  status: 'APPROVED' | 'DECLINED' | 'VOIDED' | 'EXPIRED';
  signature: string;
  rawTimestamp: number;
}

export interface PaymentProviderAdapter {
  readonly providerId: 'manual' | 'wompi' | 'nequi_api';
  readonly isConfigured: boolean;
  createIntent(input: {
    appointmentId: string;
    trackingCode: string;
    amount: number;
    method: PaymentMethod;
  }): PaymentTransactionIntent;
  mapExternalStatusToVerification(
    status: WebhookVerificationPayload['status']
  ): PaymentVerificationStatus;
}

export const ManualTransferAdapter: PaymentProviderAdapter = {
  providerId: 'manual',
  isConfigured: true,
  createIntent({ appointmentId, trackingCode, amount, method }) {
    return {
      transactionId: `MAN-${appointmentId}-${Date.now().toString(36)}`,
      appointmentId,
      trackingCode,
      amount,
      currency: 'COP',
      provider: 'manual',
      method,
    };
  },
  mapExternalStatusToVerification(status) {
    if (status === 'APPROVED') return 'confirmado';
    if (status === 'DECLINED' || status === 'VOIDED' || status === 'EXPIRED') {
      return 'rechazado';
    }
    return 'en_verificacion';
  },
};
