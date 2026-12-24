import { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { currentUser } from './auth';
import { config } from './config';
import { query } from './db';

let io: Server | undefined;

export function initSocket(server: HttpServer) {
  io = new Server(server, { cors: { origin: config.frontendUrl } });
  io.use(async (socket, next) => {
    try {
      socket.data.user = await currentUser(String(socket.handshake.auth?.token || ''));
      if (!socket.data.user) return next(new Error('unauthorized'));
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });
  io.on('connection', async socket => {
    const user = socket.data.user;
    socket.join('agents');
    socket.join(`user:${user.id}`);
    if (user.role !== 'agent') socket.join('managers');
    await query('UPDATE users SET online=true WHERE id=$1', [user.id]);
    emit('user:status', { id: user.id, online: true });
    socket.on('disconnect', async () => {
      const sockets = await io!.in(`user:${user.id}`).fetchSockets();
      if (sockets.length === 0) {
        await query('UPDATE users SET online=false WHERE id=$1', [user.id]);
        emit('user:status', { id: user.id, online: false });
      }
    });
  });
  return io;
}

/** Envia só para estas pessoas. */
export function emitTo(userIds: number[], event: string, payload: unknown) {
  if (userIds.length) io?.to(userIds.map(id => `user:${id}`)).emit(event, payload);
}

/** Envia para todas as pessoas conectadas, menos estas. */
export function emitExcept(userIds: number[], event: string, payload: unknown) {
  io?.to('agents').except(userIds.map(id => `user:${id}`)).emit(event, payload);
}

export function emit(event: string, payload: unknown, room = 'agents') {
  io?.to(room).emit(event, payload);
}
