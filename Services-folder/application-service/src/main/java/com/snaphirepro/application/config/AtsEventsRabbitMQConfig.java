package com.snaphirepro.application.config;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Declares this service's FIRST-EVER inbound binding — application-service has only ever
 * published events (via {@link com.snaphirepro.application.outbox.OutboxPublisher} on the
 * separate {@code snaphire.events} exchange declared in {@link RabbitMQConfig}) until now.
 * `snaphire.ats.events` is a different exchange, owned and published to by ats-service; this
 * service only ever binds a queue to it, never declares an exchange bean it publishes on.
 */
@Configuration
public class AtsEventsRabbitMQConfig {

    public static final String ATS_EVENTS_EXCHANGE = "snaphire.ats.events";
    public static final String ATS_SCORING_COMPLETED_QUEUE = "snaphire.application.ats-scoring-completed";
    public static final String ATS_SCORING_COMPLETED_ROUTING_KEY = "ats.scoring.completed";

    @Bean
    public TopicExchange atsEventsExchange() {
        return new TopicExchange(ATS_EVENTS_EXCHANGE, true, false);
    }

    @Bean
    public Queue atsScoringCompletedQueue() {
        return new Queue(ATS_SCORING_COMPLETED_QUEUE, true);
    }

    @Bean
    public Binding atsScoringCompletedBinding(Queue atsScoringCompletedQueue, TopicExchange atsEventsExchange) {
        return BindingBuilder.bind(atsScoringCompletedQueue).to(atsEventsExchange).with(ATS_SCORING_COMPLETED_ROUTING_KEY);
    }
}
