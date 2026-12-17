import amqp from 'amqplib';
import dotenv from 'dotenv';
import { startConsumers } from './consumers';

dotenv.config({ path: '../../.env' });

const startWorker = async () => {
    try {
        const host = process.env.RABBITMQ_HOST || 'localhost';
        const port = process.env.RABBITMQ_PORT || '5672';
        const user = process.env.RABBITMQ_USERNAME || 'guest';
        const pass = process.env.RABBITMQ_PASSWORD || 'guest';

        const rabbitUrl = `amqp://${user}:${pass}@${host}:${port}`;
        const connection = await amqp.connect(rabbitUrl);
        const channel = await connection.createChannel();

        const exchange = 'snaphire.events';
        await channel.assertExchange(exchange, 'topic', { durable: true });

        const dlxExchange = 'snaphire.events.dlx';
        await channel.assertExchange(dlxExchange, 'topic', { durable: true });

        const emailQueue = 'snaphire.email.events';
        await channel.assertQueue(emailQueue, { 
            durable: true,
            arguments: {
                'x-dead-letter-exchange': dlxExchange,
                'x-dead-letter-routing-key': 'dead.email'
            }
        });

        await channel.bindQueue(emailQueue, exchange, 'application.#');
        await channel.bindQueue(emailQueue, exchange, 'interview.#');

        console.log('Email Worker connected to RabbitMQ');
        
        startConsumers(channel, emailQueue);
        
    } catch (error) {
        console.error('Failed to start email worker', error);
        process.exit(1);
    }
};

startWorker();
