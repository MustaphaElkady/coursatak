import { Global, Module } from '@nestjs/common';
import { ManualPaymentVerificationAdapter } from './manual-payment-verification.adapter';
import { PAYMENT_VERIFICATION_PORT } from './payment-verification.port';

@Global()
@Module({
  providers: [
    ManualPaymentVerificationAdapter,
    {
      provide: PAYMENT_VERIFICATION_PORT,
      useExisting: ManualPaymentVerificationAdapter,
    },
  ],
  exports: [PAYMENT_VERIFICATION_PORT],
})
export class PaymentVerificationModule {}
