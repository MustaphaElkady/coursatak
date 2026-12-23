import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import { API_HEADERS, ApiErrorCode, ApiErrorResponse } from '@coursatak/api-contracts';
import { getErrorMessage } from '@coursatak/localization';
import { DomainException } from '../exceptions/domain.exception';
import { generateUuidV7 } from '../utils/uuid.util';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();
    const requestId =
      request.requestId ||
      (request.headers[API_HEADERS.REQUEST_ID] as string) ||
      `req_${generateUuidV7()}`;
    const timestamp = new Date().toISOString();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ApiErrorCode = ApiErrorCode.INTERNAL_SERVER_ERROR;
    let message = getErrorMessage(ApiErrorCode.INTERNAL_SERVER_ERROR).en;
    let messageAr = getErrorMessage(ApiErrorCode.INTERNAL_SERVER_ERROR).ar;
    let details: unknown = undefined;

    if (exception instanceof DomainException) {
      status = exception.getStatus();
      code = exception.code;
      message = exception.messageEn;
      messageAr = exception.messageAr;
      details = exception.details;
    } else if (exception instanceof ThrottlerException) {
      status = HttpStatus.TOO_MANY_REQUESTS;
      code = ApiErrorCode.RATE_LIMIT_EXCEEDED;
      const msg = getErrorMessage(code);
      message = msg.en;
      messageAr = msg.ar;
    } else if (exception instanceof BadRequestException) {
      status = HttpStatus.BAD_REQUEST;
      code = ApiErrorCode.VALIDATION_FAILED;
      const msg = getErrorMessage(code);
      message = msg.en;
      messageAr = msg.ar;
      const body = exception.getResponse() as Record<string, unknown>;
      details = body?.message ?? body;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (status === HttpStatus.UNAUTHORIZED) {
        code = ApiErrorCode.AUTH_TOKEN_INVALID;
      } else if (status === HttpStatus.FORBIDDEN) {
        code = ApiErrorCode.AUTH_FORBIDDEN_ROLE;
      } else if (status === HttpStatus.NOT_FOUND) {
        code = ApiErrorCode.RESOURCE_NOT_FOUND;
      } else if (status === HttpStatus.CONFLICT) {
        code = ApiErrorCode.CONFLICT_RESOURCE;
      }
      const msg = getErrorMessage(code);
      message = typeof body === 'object' && body && 'message' in body ? String((body as { message: unknown }).message) : msg.en;
      messageAr = msg.ar;
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = ApiErrorCode.CONFLICT_RESOURCE;
        const msg = getErrorMessage(code);
        message = msg.en;
        messageAr = msg.ar;
        details = { target: exception.meta?.target };
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = ApiErrorCode.RESOURCE_NOT_FOUND;
        const msg = getErrorMessage(code);
        message = msg.en;
        messageAr = msg.ar;
      } else if (exception.code === 'P2003') {
        status = HttpStatus.BAD_REQUEST;
        code = ApiErrorCode.VALIDATION_FAILED;
        const msg = getErrorMessage(code);
        message = 'Referenced entity does not exist.';
        messageAr = msg.ar;
      } else {
        this.logger.error(`Unhandled Prisma error [${exception.code}]`, exception.stack);
      }
    } else {
      this.logger.error(
        `Unhandled exception on ${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const payload: ApiErrorResponse = {
      success: false,
      error: {
        code,
        message,
        messageAr,
        ...(details !== undefined ? { details } : {}),
        requestId,
        timestamp,
      },
    };

    response.setHeader(API_HEADERS.REQUEST_ID, requestId);
    response.status(status).json(payload);
  }
}
