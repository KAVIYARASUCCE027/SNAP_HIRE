import { Server, Socket } from 'socket.io';
import { decryptToken } from '../config/jwt.js';

let io: Server;

/** CORS_ALLOWED_ORIGINS is comma-separated, the same format the gateway reads. */
const allowedOrigins = (): string[] => {
    const origins = (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:5173')
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0);
    return origins.length > 0 ? origins : ['http://localhost:5173'];
};

/** The room name that all connected candidates join automatically. */
const CANDIDATES_ROOM = 'candidates';

export const initWebSocket = (server: any) => {
    io = new Server(server, {
        path: '/ws/notifications/socket.io',
        cors: {
            origin: allowedOrigins(),
            methods: ['GET', 'POST'],
            credentials: true
        }
    });

    io.use(async (socket, next) => {
        const token = socket.handshake.auth.token;
        if (!token) {
            return next(new Error('Authentication error'));
        }

        try {
            const decoded = await decryptToken(token);
            socket.data.userId = decoded.sub;
            // Store the role so we know which room to assign
            socket.data.role = (decoded.role as string | undefined) || 'UNKNOWN';
            next();
        } catch (err) {
            next(new Error('Authentication error'));
        }
    });

    io.on('connection', (socket: Socket) => {
        const userId = socket.data.userId;
        const role: string = socket.data.role;
        console.log(`User connected: ${userId} (role: ${role}, socket: ${socket.id})`);
        
        // Join a room specific to this user for targeted notifications
        socket.join(`user:${userId}`);

        // Candidates also join the shared 'candidates' room to receive
        // real-time job broadcast events (new_job_posted)
        if (role === 'CANDIDATE') {
            socket.join(CANDIDATES_ROOM);
            console.log(`Candidate ${userId} joined the '${CANDIDATES_ROOM}' room`);
        }

        socket.on('disconnect', () => {
            console.log(`User disconnected: ${userId}`);
        });
    });
};

/**
 * Send a targeted notification to a single user.
 * Used for application / interview notifications.
 */
export const sendNotificationToUser = (userId: string, notification: any) => {
    if (io) {
        io.to(`user:${userId}`).emit('notification', notification);
    }
};

/**
 * Broadcast a newly published job to ALL connected candidates instantly.
 * The event name 'new_job_posted' is listened for in the frontend's useJobSocket hook.
 */
export const broadcastNewJob = (job: any) => {
    if (io) {
        console.log(`Broadcasting new_job_posted to '${CANDIDATES_ROOM}' room:`, job.jobId || job.title);
        io.to(CANDIDATES_ROOM).emit('new_job_posted', job);
    }
};
