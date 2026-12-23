import { HttpException, HttpStatus } from '@nestjs/common';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { getErrorMessage } from '@coursatak/localization';

export class DomainException extends HttpException {
  public readonly code: ApiErrorCode;
  public readonly messageEn: string;
  public readonly messageAr: string;
  public readonly details?: unknown;

  constructor(
    code: ApiErrorCode,
    status: HttpStatus,
    details?: unknown,
    customMessage?: { en: string; ar: string },
  ) {
    const localized = customMessage ?? getErrorMessage(code);
    super(
      {
        code,
        message: localized.en,
        messageAr: localized.ar,
        details,
      },
      status,
    );
    this.code = code;
    this.messageEn = localized.en;
    this.messageAr = localized.ar;
    this.details = details;
  }
}
