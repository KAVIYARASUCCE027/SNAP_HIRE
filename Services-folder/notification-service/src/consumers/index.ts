import { getChannel } from '../config/rabbitmq.js';
import ProcessedEvent from '../models/ProcessedEvent.js';
import { EventEnvelope } from '../events/EventEnvelope.js';
import { processApplicationEvent, processInterviewEvent, processAssessmentEvent } from '../services/notificationService.js';
import { broadcastNewJob } from '../websocket/socket.js';

export const startConsumers = async () => {
    const channel = getChannel();
    const queue = 'snaphire.notification.events';

    channel.consume(queue, async (msg) => {
        if (!msg) return;

        try {
            const event: EventEnvelope = JSON.parse(msg.content.toString());
            
            // Idempotency check
            const alreadyProcessed = await ProcessedEvent.findOne({ eventId: event.eventId });
            if (alreadyProcessed) {
                console.log(`Event ${event.eventId} already processed, skipping.`);
                channel.ack(msg);
                return;
            }

            console.log(`Processing event ${event.eventId} of type ${event.eventType} from ${event.producer}`);

            if (event.producer === 'application-service') {
                await processApplicationEvent(event);
            } else if (event.producer === 'interview-service') {
                await processInterviewEvent(event);
            } else if (event.producer === 'job-service') {
                await processJobEvent(event);
            } else if (event.producer === 'assessment-service') {
                await processAssessmentEvent(event);
            }

            // Mark as processed (idempotency guard)
            await ProcessedEvent.create({ eventId: event.eventId });
            
            channel.ack(msg);
        } catch (error) {
            console.error('Error processing message:', error);
            // Reject and send to DLQ so unprocessable messages don't block the queue.
            channel.nack(msg, false, false); 
        }
    });
};

/**
 * Handles events published by the job-service.
 * Currently: broadcasts newly published jobs to all connected candidates via Socket.IO.
 */
const processJobEvent = async (event: EventEnvelope) => {
    if (event.eventType === 'JobPublished') {
        const payload = event.payload;
        console.log(`New job published: "${payload.title}" (${payload.jobId}) — broadcasting to candidates`);
        
        // Broadcast the job details directly over Socket.IO to all candidates
        // No notification stored in DB — this is a real-time discovery event, not a personal alert
        broadcastNewJob(payload);
    }
};
