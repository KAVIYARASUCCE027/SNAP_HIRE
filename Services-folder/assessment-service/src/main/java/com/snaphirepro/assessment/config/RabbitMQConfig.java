package com.snaphirepro.assessment.config;

import org.springframework.amqp.core.TopicExchange;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Declares the same shared `snaphire.events` topic exchange every other domain service
 * (application/job/interview/resume) already declares — RabbitMQ's declare is idempotent for an
 * identical name/type/durability, so this is additive, not a second competing exchange.
 * notification-service binds its existing queue to `assessment.#` to consume what this service's
 * OutboxPublisher sends here. */
@Configuration
public class RabbitMQConfig {

    public static final String EXCHANGE = "snaphire.events";

    @Bean
    public TopicExchange eventExchange() {
        return new TopicExchange(EXCHANGE, true, false);
    }
}
