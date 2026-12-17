export interface EventEnvelope {
    eventId: string;
    eventType: string;
    eventVersion: number;
    occurredAt: string;
    producer: string;
    correlationId: string;
    actorId: string;
    payload: any;
}
