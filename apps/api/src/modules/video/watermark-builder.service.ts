import { Injectable } from '@nestjs/common';
import { SignedWatermarkPayload } from '@coursatak/shared-types';
import { maskPhoneNumber } from '@coursatak/validation';
import { AppConfigService } from '../../config/app-config.service';
import { hmacSha256Hex } from '../../common/utils/crypto.util';

@Injectable()
export class WatermarkBuilderService {
  constructor(private readonly config: AppConfigService) {}

  buildSignedWatermark(input: {
    displayName: string;
    phone: string;
    studentCode: string;
    sessionTag: string;
    expiresAt: Date;
    maskPhone: boolean;
  }): SignedWatermarkPayload {
    const issuedAt = new Date().toISOString();
    const expiresAtIso = input.expiresAt.toISOString();
    const maskedPhone = input.maskPhone ? maskPhoneNumber(input.phone) : input.phone;

    const canonical = [
      input.displayName,
      maskedPhone,
      input.studentCode,
      input.sessionTag,
      issuedAt,
      expiresAtIso,
    ].join('|');

    const signature = hmacSha256Hex(this.config.get('WATERMARK_SIGNING_SECRET'), canonical);

    return {
      displayName: input.displayName,
      maskedPhone,
      studentCode: input.studentCode,
      sessionTag: input.sessionTag,
      issuedAt,
      expiresAt: expiresAtIso,
      signature,
    };
  }
}
