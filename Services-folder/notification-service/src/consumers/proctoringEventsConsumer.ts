import { getKafkaConsumer } from '../config/kafka.js';
import ProcessedEvent from '../models/ProcessedEvent.js';
import { EventEnvelope } from '../events/EventEnvelope.js';
import { processProctoringEvent } from '../services/notificationService.js';

/**
 * Consumes assessment-service's proctoring-event stream (topic proctoring.events). Uses the same
 * ProcessedEvent idempotency guard as the RabbitMQ consumer (consumers/index.ts) — eventId is
 * unique regardless of transport, so one dedup collection covers both.
 */
export const startProctoringEventsConsumer = async () => {
    const consumer = getKafkaConsumer();

    await consumer.run({
        eachMessage: async ({ message }) => {
            if (!message.value) return;

            try {
                const event: EventEnvelope = JSON.parse(message.value.toString());

                const alreadyProcessed = await ProcessedEvent.findOne({ eventId: event.eventId });
                if (alreadyProcessed) {
                    console.log(`Proctoring event ${event.eventId} already processed, skipping.`);
                    return;
                }

                console.log(`Processing proctoring event ${event.eventId} (${event.eventType})`);
                await processProctoringEvent(event);
                await ProcessedEvent.create({ eventId: event.eventId });
            } catch (error) {
                // Kafka has no per-message nack/DLQ the way the RabbitMQ consumer does, and this
                // stream is already best-effort by design (see ProctoringEventPublisher) — the
                // authoritative ProctoringEvent record always exists in assessment-service's
                // Mongo, so logging and moving on beats throwing, which would stall the whole
                // partition over one bad message.
                console.error('Error processing proctoring event:', error);
            }
        },
    });
};
