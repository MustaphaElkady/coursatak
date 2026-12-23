export const PAYMENT_VERIFICATION_PORT = Symbol('PAYMENT_VERIFICATION_PORT');

export interface PaymentVerificationCheckInput {
  paymentMethod: string;
  reference: string;
  amount: string;
  currency: string;
}

export interface PaymentVerificationCheckResult {
  autoVerified: boolean;
  providerStatus: 'MANUAL_REQUIRED' | 'VERIFIED' | 'REJECTED';
  note?: string;
}

export interface PaymentVerificationPort {
  verifyReference(input: PaymentVerificationCheckInput): Promise<PaymentVerificationCheckResult>;
}
