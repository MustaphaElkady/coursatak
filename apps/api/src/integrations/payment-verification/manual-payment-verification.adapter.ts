import { Injectable } from '@nestjs/common';
import {
  PaymentVerificationCheckInput,
  PaymentVerificationCheckResult,
  PaymentVerificationPort,
} from './payment-verification.port';

/**
 * Default Egypt/MENA EdTech workflow: payments are submitted with reference/receipt
 * and manually verified by an authorized ADMIN / SUPER_ADMIN before enrollment activation.
 */
@Injectable()
export class ManualPaymentVerificationAdapter implements PaymentVerificationPort {
  async verifyReference(_input: PaymentVerificationCheckInput): Promise<PaymentVerificationCheckResult> {
    return {
      autoVerified: false,
      providerStatus: 'MANUAL_REQUIRED',
      note: 'Requires manual admin verification.',
    };
  }
}
