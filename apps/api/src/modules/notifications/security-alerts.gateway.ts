import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { RoleName, UserStatus } from '@prisma/client';
import { Server, Socket } from 'socket.io';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { JwtAccessPayload } from '../../common/types/authenticated-user.type';

@WebSocketGateway({
  namespace: '/ws/security',
  cors: { origin: '*' },
})
export class SecurityAlertsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(SecurityAlertsGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.extractToken(client);
      if (!token) {
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: this.config.get('JWT_ACCESS_SECRET'),
      });

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          status: true,
          deletedAt: true,
          userRoles: { include: { role: { select: { name: true } } } },
        },
      });

      const roles = user?.userRoles.map((r) => r.role.name) ?? [];
      const isAdmin =
        roles.includes(RoleName.SUPER_ADMIN) || roles.includes(RoleName.ADMIN);

      if (!user || user.deletedAt !== null || user.status !== UserStatus.ACTIVE || !isAdmin) {
        client.disconnect(true);
        return;
      }

      await client.join('admins:security');
      this.logger.log(`Admin ${user.id} connected to /ws/security`);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`Client disconnected from /ws/security: ${client.id}`);
  }

  emitAlertCreated(payload: Record<string, unknown>): void {
    this.server?.to('admins:security').emit('security.alert.created', payload);
  }

  emitAlertResolved(payload: Record<string, unknown>): void {
    this.server?.to('admins:security').emit('security.alert.resolved', payload);
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.length > 0) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }
    const header = client.handshake.headers?.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice('Bearer '.length).trim();
    }
    return null;
  }
}
