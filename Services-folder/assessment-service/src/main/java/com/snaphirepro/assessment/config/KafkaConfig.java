package com.snaphirepro.assessment.config;

import org.apache.kafka.clients.admin.AdminClientConfig;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.common.serialization.StringSerializer;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.core.ProducerFactory;

import java.util.HashMap;
import java.util.Map;

/**
 * Declares the proctoring-event stream topic and its own String/String KafkaTemplate — built
 * explicitly here (rather than relying on Spring Boot's auto-configured KafkaTemplate&lt;Object,
 * Object&gt; bean) so ProctoringEventPublisher can depend on a properly typed
 * KafkaTemplate&lt;String, String&gt; without any generic-matching ambiguity at injection time.
 *
 * The KafkaAdmin is declared here too. Spring Boot 4 moved Kafka auto-configuration into its own
 * module (spring-boot-kafka), which this service does not depend on, so no KafkaAdmin existed and
 * the NewTopic bean below was silently ignored: the broker auto-created the topic with 1 partition
 * instead of 6. This one creates (or widens) the topic at startup and, when no broker is reachable,
 * only logs an error after a few seconds — a missing Kafka must never block startup or exams.
 */
@Configuration
public class KafkaConfig {

    public static final String PROCTORING_EVENTS_TOPIC = "proctoring.events";

    @Value("${spring.kafka.bootstrap-servers:localhost:9092}")
    private String bootstrapServers;

    /** Six partitions keyed by attemptId (see ProctoringEventPublisher) is enough parallelism for
     * notification-service's single consumer group while still preserving per-attempt ordering. */
    @Bean
    public NewTopic proctoringEventsTopic() {
        return TopicBuilder.name(PROCTORING_EVENTS_TOPIC).partitions(6).replicas(1).build();
    }

    @Bean
    public KafkaAdmin kafkaAdmin() {
        Map<String, Object> config = new HashMap<>();
        config.put(AdminClientConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers);
        config.put(AdminClientConfig.REQUEST_TIMEOUT_MS_CONFIG, 5000);
        config.put(AdminClientConfig.DEFAULT_API_TIMEOUT_MS_CONFIG, 5000);
        KafkaAdmin admin = new KafkaAdmin(config);
        admin.setFatalIfBrokerNotAvailable(false);
        admin.setOperationTimeout(5);
        admin.setCloseTimeout(2);
        return admin;
    }

    @Bean
    public ProducerFactory<String, String> proctoringProducerFactory() {
        Map<String, Object> config = new HashMap<>();
        config.put(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers);
        config.put(ProducerConfig.KEY_SERIALIZER_CLASS_CONFIG, StringSerializer.class);
        config.put(ProducerConfig.VALUE_SERIALIZER_CLASS_CONFIG, StringSerializer.class);
        config.put(ProducerConfig.ACKS_CONFIG, "1");
        // Bounded so an unreachable broker can only ever add a small, fixed delay to whichever
        // candidate request triggered this event — see ProctoringEventPublisher's Javadoc.
        config.put(ProducerConfig.MAX_BLOCK_MS_CONFIG, 2000);
        return new DefaultKafkaProducerFactory<>(config);
    }

    @Bean
    public KafkaTemplate<String, String> kafkaTemplate(ProducerFactory<String, String> proctoringProducerFactory) {
        return new KafkaTemplate<>(proctoringProducerFactory);
    }
}
