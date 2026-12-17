import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { connectDatabase } from './config/database.js';
import { connectRedis } from './config/redis.js';
import { connectRabbitMQ } from './config/rabbitmq.js';
import aiRoutes from './routes/index.js';
import { errorHandler } from './middleware/errorMiddleware.js';
import { startWorkers } from './workers/aiWorker.js';
import { getJwtKey } from './config/jwt.js';

dotenv.config({ path: '../../.env' }); // Load from root if needed

const app = express();

app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
    res.json({ status: 'UP', service: 'ai-service' });
});

app.use('/api/v1/ai', aiRoutes);

// Global Error Handler
app.use(errorHandler);

const PORT = process.env.PORT || 8089;

const startServer = async () => {
    try {
        getJwtKey(); // fail fast if unset or too short
        await connectDatabase();
        connectRedis();
        await connectRabbitMQ();
        
        // Start workers
        await startWorkers();

        app.listen(PORT, () => {
            console.log(`AI Service running on port ${PORT}`);
        });
    } catch (error) {
        console.error('Failed to start server', error);
        process.exit(1);
    }
};

startServer();
