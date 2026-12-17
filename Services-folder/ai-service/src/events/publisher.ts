import { getChannel } from '../config/rabbitmq.js';

export const publishEvent = async (routingKey: string, message: any): Promise<void> => {
    try {
        const channel = getChannel();
        const exchange = 'snaphire.ai.events';
        const msgBuffer = Buffer.from(JSON.stringify(message));
        
        channel.publish(exchange, routingKey, msgBuffer, {
            persistent: true
        });
        
        console.log(`Published event: ${routingKey} for job ${message.aiJobId}`);
    } catch (error) {
        console.error(`Failed to publish event ${routingKey}:`, error);
        throw error;
    }
};
