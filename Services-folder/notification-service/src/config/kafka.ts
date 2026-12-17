import { Kafka, Consumer, logLevel } from 'kafkajs';

let consumer: Consumer;

/**
 * Backs the proctoring-event stream only (see assessment-service's ProctoringEventPublisher /
 * docs/architecture/kafka-topology.md) — every other notification type here still flows over
 * RabbitMQ (config/rabbitmq.ts). Kept as a separate client/consumer group so a Kafka outage can
 * never affect the RabbitMQ-driven notifications, and vice versa.
 */
export const connectKafka = async (): Promise<void> => {
    const brokers = (process.env.KAFKA_BOOTSTRAP_SERVERS || 'localhost:9092').split(',');

    const kafka = new Kafka({
        clientId: 'notification-service',
        brokers,
        retry: { initialRetryTime: 300, retries: 3 },
        // Silent while connecting: with no broker, kafkajs logs several ERROR lines per attempt and
        // server.ts retries in the background, logging one summary line per attempt instead.
        // Normal logging is switched back on below once the consumer is connected.
        logLevel: logLevel.NOTHING,
    });

    const candidate = kafka.consumer({ groupId: 'notification-service-proctoring' });
    try {
        await candidate.connect();
        await candidate.subscribe({ topic: 'proctoring.events', fromBeginning: false });
    } catch (error) {
        // Disconnect before rethrowing so a retry does not leak one consumer per attempt.
        await candidate.disconnect().catch(() => undefined);
        throw error;
    }
    kafka.logger().setLogLevel(logLevel.INFO);
    consumer = candidate;

    console.log('Connected to Kafka and subscribed to proctoring.events');
};

export const getKafkaConsumer = (): Consumer => consumer;
