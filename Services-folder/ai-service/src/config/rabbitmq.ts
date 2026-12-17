import amqplib from 'amqplib';

let connection: any = null;
let channel: any = null;

export const connectRabbitMQ = async (): Promise<void> => {
    const host = process.env.RABBITMQ_HOST || 'localhost';
    const port = process.env.RABBITMQ_PORT || '5672';
    const user = process.env.RABBITMQ_USERNAME || 'guest';
    const password = process.env.RABBITMQ_PASSWORD || 'guest';

    const url = `amqp://${user}:${password}@${host}:${port}`;

    try {
        connection = await amqplib.connect(url);
        channel = await connection.createChannel();
        console.log('Connected to RabbitMQ');

        // amqplib never reconnects by itself. Without this, a broker restart leaves the service
        // running (and answering /health) with no consumer on snaphire.ai.jobs. Exiting hands
        // recovery to the supervisor (Docker's restart policy), which starts a fresh process.
        connection.on('error', (err: Error) => {
            console.error('RabbitMQ connection error:', err.message);
        });
        connection.on('close', () => {
            console.error('RabbitMQ connection closed — exiting so the service restarts and reconnects');
            process.exit(1);
        });

        // Setup AI exchanges
        await channel.assertExchange('snaphire.ai.events', 'topic', { durable: true });
        
        // Setup AI work queue
        await channel.assertQueue('snaphire.ai.jobs', { durable: true });
        await channel.bindQueue('snaphire.ai.jobs', 'snaphire.ai.events', 'ai.*.requested');
        
    } catch (error) {
        console.error('Error connecting to RabbitMQ:', error);
        throw error;
    }
};

export const getChannel = (): any => {
    if (!channel) {
        throw new Error('RabbitMQ channel not initialized');
    }
    return channel;
};
