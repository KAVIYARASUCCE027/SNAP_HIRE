import * as amqp from 'amqplib';

let connection: any;
let channel: amqp.Channel;

export const connectRabbitMQ = async (): Promise<void> => {
    const host = process.env.RABBITMQ_HOST || 'localhost';
    const port = process.env.RABBITMQ_PORT || '5672';
    const user = process.env.RABBITMQ_USERNAME || 'guest';
    const pass = process.env.RABBITMQ_PASSWORD || 'guest';

    const rabbitUrl = `amqp://${user}:${pass}@${host}:${port}`;

    try {
        connection = await amqp.connect(rabbitUrl);
        channel = await connection.createChannel();

        // amqplib never reconnects by itself. Without this, a broker restart leaves the service
        // running (and answering /health) with no consumers at all. Exiting hands recovery to the
        // supervisor (Docker's restart policy), which starts a fresh process that reconnects.
        connection.on('error', (err: Error) => {
            console.error('RabbitMQ connection error:', err.message);
        });
        connection.on('close', () => {
            console.error('RabbitMQ connection closed — exiting so the service restarts and reconnects');
            process.exit(1);
        });

        const exchange = 'snaphire.events';
        await channel.assertExchange(exchange, 'topic', { durable: true });

        // DLQ Exchange and Queue
        const dlxExchange = 'snaphire.events.dlx';
        await channel.assertExchange(dlxExchange, 'topic', { durable: true });
        
        const dlqQueue = 'snaphire.events.dlq';
        await channel.assertQueue(dlqQueue, { durable: true });
        await channel.bindQueue(dlqQueue, dlxExchange, '#');

        // Main Notification Queue
        const notificationQueue = 'snaphire.notification.events';
        await channel.assertQueue(notificationQueue, { 
            durable: true,
            arguments: {
                'x-dead-letter-exchange': dlxExchange,
                'x-dead-letter-routing-key': 'dead.notification'
            }
        });

        // Bind Notification Queue to application, interview, job, and assessment events
        await channel.bindQueue(notificationQueue, exchange, 'application.#');
        await channel.bindQueue(notificationQueue, exchange, 'interview.#');
        await channel.bindQueue(notificationQueue, exchange, 'job.#');
        await channel.bindQueue(notificationQueue, exchange, 'assessment.#');

        console.log('Connected to RabbitMQ and queues asserted');
    } catch (error) {
        throw new Error(`Error connecting to RabbitMQ: ${error}`);
    }
};

export const getChannel = (): amqp.Channel => channel;
