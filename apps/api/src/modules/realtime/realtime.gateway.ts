import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { JwtPayload } from '../../common/auth/decorators';
import { RequestCtx } from '../../common/context/request-context';
import { env } from '../../common/env';
import { PrismaService } from '../../common/prisma/prisma.service';

/** Room naming helpers — every room is tenant-prefixed so events never cross tenants. */
export const rooms = {
  user: (tenantId: string, userId: string) => `t:${tenantId}:user:${userId}`,
  role: (tenantId: string, role: string) => `t:${tenantId}:role:${role}`,
  ticket: (tenantId: string, ticketId: string) => `t:${tenantId}:ticket:${ticketId}`,
};

/**
 * Socket.IO endpoint: ws(s)://host/realtime
 * Auth: `io(url + '/realtime', { auth: { token: accessToken } })`
 * Server → client events: ticket.created, ticket.updated, ticket.commented, notification.new
 * Client → server: `ticket.subscribe` / `ticket.unsubscribe` with { ticketId }
 */
@WebSocketGateway({
  namespace: '/realtime',
  cors: { origin: env.corsOrigins.length ? env.corsOrigins : true, credentials: true },
})
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);
  @WebSocketServer() server: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(socket: Socket) {
    try {
      const raw = (socket.handshake.auth?.token as string) ?? String(socket.handshake.headers.authorization ?? '').replace(/^Bearer /, '');
      const p = await this.jwt.verifyAsync<JwtPayload>(raw);
      socket.data.user = { id: p.sub, tenantId: p.tid, role: p.role };
      await socket.join([rooms.user(p.tid, p.sub), rooms.role(p.tid, p.role)]);
    } catch {
      socket.emit('error', { code: 'unauthorized' });
      socket.disconnect(true);
    }
  }

  @SubscribeMessage('ticket.subscribe')
  async subscribe(@ConnectedSocket() socket: Socket, @MessageBody() body: { ticketId?: string }) {
    const u = socket.data.user as { id: string; tenantId: string; role: string } | undefined;
    if (!u || !body?.ticketId) return { ok: false };
    const allowed = await RequestCtx.asTenant(u.tenantId, async () => {
      const t = await this.prisma.db.ticket.findUnique({ where: { id: body.ticketId }, select: { reporterId: true, assigneeId: true } });
      if (!t) return false;
      if (['SUPERVISOR', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'].includes(u.role)) return true;
      return t.reporterId === u.id || t.assigneeId === u.id;
    });
    if (allowed) await socket.join(rooms.ticket(u.tenantId, body.ticketId));
    return { ok: allowed };
  }

  @SubscribeMessage('ticket.unsubscribe')
  async unsubscribe(@ConnectedSocket() socket: Socket, @MessageBody() body: { ticketId?: string }) {
    const u = socket.data.user as { tenantId: string } | undefined;
    if (u && body?.ticketId) await socket.leave(rooms.ticket(u.tenantId, body.ticketId));
    return { ok: true };
  }

  toUser(tenantId: string, userId: string, event: string, data: unknown) {
    this.server?.to(rooms.user(tenantId, userId)).emit(event, data);
  }

  toRooms(roomNames: string[], event: string, data: unknown) {
    if (roomNames.length) this.server?.to(roomNames).emit(event, data);
  }
}
