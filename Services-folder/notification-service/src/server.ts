console.log("=== NOTIFICATION SERVICE STARTING ===");
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import http from 'http';
import { connectDatabase } from './config/database.js';
import { connectRabbitMQ } from './config/rabbitmq.js';
import { connectKafka } from './config/kafka.js';
import { initWebSocket } from './websocket/socket.js';
import { startConsumers } from './consumers/index.js';
import { startProctoringEventsConsumer } from './consumers/proctoringEventsConsumer.js';
import { authenticateJwt } from './middleware/authMiddleware.js';
import { getJwtKey } from './config/jwt.js';
import { getNotifications, getUnreadCount, markRead, markAllRead } from './controllers/notificationController.js';

dotenv.config({ path: '../../.env' }); // Load from root if needed, or rely on docker-compose env

const app = express();
const server = http.createServer(app);

app.use(cors());
app.use(express.json());

// Routes
const router = express.Router();
router.use(authenticateJwt);

router.get('/', getNotifications);
router.get('/unread-count', getUnreadCount);
router.patch('/read-all', markAllRead);
router.patch('/:notificationId/read', markRead);

app.use('/api/v1/notifications', router);

app.get('/health', (req, res) => {
    res.json({ status: 'UP' });
});

const PORT = process.env.PORT || 8087;

const KAFKA_RETRY_MAX_DELAY_MS = 120_000;

/**
 * Kafka backs only the supplementary proctoring-alert stream, so it must never block or take down
 * the service. It used to be attempted exactly once at startup: if the broker was not up yet, the
 * alerts stayed off until someone restarted the service. Now it keeps retrying in the background
 * (5 s, doubling, capped at 2 minutes) until it connects.
 */
const startKafkaWithRetry = async (attempt = 1): Promise<void> => {
    try {
        await connectKafka();
        await startProctoringEventsConsumer();
        if (attempt > 1) {
            console.log(`Kafka connected after ${attempt} attempts — proctoring real-time alerts enabled`);
        }
    } catch (error) {
        const delayMs = Math.min(KAFKA_RETRY_MAX_DELAY_MS, 5_000 * 2 ** (attempt - 1));
        console.error(
            `Kafka unavailable — proctoring real-time alerts disabled for now (all other notifications unaffected); retrying in ${delayMs / 1000}s:`,
            error instanceof Error ? error.message : error,
        );
        setTimeout(() => { void startKafkaWithRetry(attempt + 1); }, delayMs);
    }
};

const startServer = async () => {
    try {
        getJwtKey(); // fail fast if unset or too short
        await connectDatabase();
        await connectRabbitMQ();
        
        initWebSocket(server);
        await startConsumers();

        // Kafka backs only the supplementary proctoring-alert stream — unlike RabbitMQ above,
        // losing it must never take the whole service down. Candidate/application/interview/
        // assessment-assignment notifications all keep working over RabbitMQ regardless.
        // Not awaited: the HTTP server must not wait for an optional broker (the first attempt
        // alone takes several seconds when Kafka is down). Failures are handled inside.
        void startKafkaWithRetry();

        server.on('error', (err) => {
            console.error('Fatal Server Error:', err);
            process.exit(1);
        });

        server.listen(PORT, () => {
            console.log(`Notification Service running on port ${PORT}`);
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        // exit(), not exitCode: when MongoDB connected but RabbitMQ did not, the open Mongo
        // connection keeps the event loop alive, so the process would otherwise stay up forever
        // without listening. Exiting lets the supervisor (Docker's restart policy) retry.
        process.exit(1);
    }
};

startServer();
