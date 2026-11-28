import { Injectable } from '@nestjs/common';
import { userRoom } from '@digimart/shared';

/** The part of a Socket.io server the rest of the API needs: emit into a room. */
export interface RoomEmitter {
  to(room: string): { emit(event: string, payload: unknown): unknown };
}

/**
 * Lets any module push an event to a user's open sessions (ADR-0026) without knowing about
 * sockets. The gateway attaches the server on start; until then, and when no socket is open,
 * emitting is a harmless no-op, because REST remains the source of truth.
 */
@Injectable()
export class RealtimeService {
  private server?: RoomEmitter;

  attach(server: RoomEmitter): void {
    this.server = server;
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    this.server?.to(userRoom(userId)).emit(event, payload);
  }
}
