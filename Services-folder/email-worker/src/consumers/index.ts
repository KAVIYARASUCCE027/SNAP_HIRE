import { Channel } from 'amqplib';
import { EventEnvelope } from '../events/EventEnvelope';
import { processEmailEvent } from '../services/emailService';

// In-memory idempotency for this example. 
// A real worker would use Redis or MongoDB for distributed idempotency.
const processedEvents = new Set<string>();

export const startConsumers = (channel: Channel, queue: string) => {
    channel.consume(queue, async (msg) => {
        if (!msg) return;

        try {
            const event: EventEnvelope = JSON.parse(msg.content.toString());
            
            if (processedEvents.has(event.eventId)) {
                console.log(`Email event ${event.eventId} already processed, skipping.`);
                channel.ack(msg);
                return;
            }

            console.log(`Processing email for event ${event.eventId} of type ${event.eventType}`);

            await processEmailEvent(event);
            
            processedEvents.add(event.eventId);
            channel.ack(msg);
            
        } catch (error) {
            console.error('Error processing email message:', error);
            channel.nack(msg, false, false); 
        }
    });
};
