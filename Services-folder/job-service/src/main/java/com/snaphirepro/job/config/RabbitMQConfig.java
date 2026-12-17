package com.snaphirepro.job.config;

import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.support.converter.JacksonJsonMessageConverter;
import org.springframework.amqp.support.converter.MessageConverter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class RabbitMQConfig {

    /** The shared topic exchange used across all SnapHire services. */
    public static final String EXCHANGE = "snaphire.events";

    /** Routing key used when a job is published. Notification service binds 'job.#' to consume these. */
    public static final String JOB_PUBLISHED_ROUTING_KEY = "job.published";

    @Bean
    public TopicExchange eventExchange() {
        return new TopicExchange(EXCHANGE, true, false);
    }

    @Bean
    public MessageConverter jsonMessageConverter() {
        // Jackson 3, like the rest of this Spring Boot 4 codebase. Jackson2JsonMessageConverter is
        // deprecated for removal and only worked because jjwt happens to pull in Jackson 2.
        return new JacksonJsonMessageConverter();
    }
}
