import { RoleName } from '@prisma/client';

export interface AuthenticatedUser {
  id: string;
  roles: RoleName[];
  jti: string;
  sessionFamilyId: string;
  deviceBindingId: string | null;
  instructorId: string | null;
  ipAddress: string;
  requestId: string;
}

export interface JwtAccessPayload {
  sub: string;
  roles: RoleName[];
  jti: string;
  sid: string;
  did?: string | null;
}
