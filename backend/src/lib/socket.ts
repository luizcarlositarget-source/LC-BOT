import { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { verifyToken } from './auth';
import { config } from './config';
import { query } from './db';

let io: Server | undefined;

export function initSocket(server: HttpServer) {
  io = new Server(server, { cors: { origin: config.frontendUrl } });
  io.use((socket, next) => {
    try {
      socket.data.user = verifyToken(String(socket.handshake.auth?.token || ''));
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });
  io.on('connection', async socket => {
    const user = socket.data.user;
    socket.join('agents');
    socket.join(`user:${user.id}`);
    await query('UPDATE users SET online=true WHERE id=$1', [user.id]);
    emit('user:status', { id: user.id, online: true });
    socket.on('ticket:join', (id: number) => socket.join(`ticket:${id}`));
    socket.on('ticket:leave', (id: number) => socket.leave(`ticket:${id}`));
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

export function emit(event: string, payload: unknown, room = 'agents') {
  io?.to(room).emit(event, payload);
}
