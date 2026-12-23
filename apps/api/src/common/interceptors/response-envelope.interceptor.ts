import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, map } from 'rxjs';
import { API_HEADERS, ApiSuccessResponse } from '@coursatak/api-contracts';
import { generateUuidV7 } from '../utils/uuid.util';

export interface WrappedPayload<T> {
  __wrapped: true;
  data: T;
  meta?: Record<string, unknown>;
}

export function withMeta<T>(data: T, meta: Record<string, unknown>): WrappedPayload<T> {
  return { __wrapped: true, data, meta };
}

@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<Request & { requestId?: string }>();
    const response = http.getResponse<Response>();

    const requestId =
      (request.headers[API_HEADERS.REQUEST_ID] as string) || `req_${generateUuidV7()}`;
    request.requestId = requestId;
    response.setHeader(API_HEADERS.REQUEST_ID, requestId);

    return next.handle().pipe(
      map((result): ApiSuccessResponse<unknown> => {
        const timestamp = new Date().toISOString();
        if (result && typeof result === 'object' && '__wrapped' in result && result.__wrapped === true) {
          const wrapped = result as WrappedPayload<unknown>;
          return {
            success: true,
            data: wrapped.data,
            meta: {
              ...(wrapped.meta ?? {}),
              requestId,
              timestamp,
            },
          };
        }

        return {
          success: true,
          data: result ?? null,
          meta: {
            requestId,
            timestamp,
          },
        };
      }),
    );
  }
}
