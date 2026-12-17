package com.snaphirepro.assessment.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.mongodb.MongoDatabaseFactory;
import org.springframework.data.mongodb.MongoTransactionManager;
import org.springframework.data.mongodb.config.EnableMongoAuditing;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Without the transaction-manager bean, every {@code @Transactional} annotation in this service
 * is a silent no-op — Spring Boot's Mongo starter does not auto-configure one, so
 * {@code @EnableTransactionManagement}'s proxy has nothing to bind to and the annotation is
 * effectively decorative (confirmed missing during the Phase 3 verification pass: every
 * `@Transactional` here had never actually done anything). Real multi-document ACID transactions
 * via this manager require the target MongoDB to be a replica set — true of the shared Atlas
 * cluster this project already uses everywhere via {@code MONGODB_ATLAS_URI}, but NOT true of a
 * bare standalone `mongod`. The one place this service relies on that (AssessmentAssignmentService
 * atomically locking a template while creating its first assignment) is written to degrade
 * safely even without transactions — see AssessmentTemplate.locked's Javadoc — so this bean makes
 * `@Transactional` genuinely functional without making it a hard requirement for correctness.
 *
 * {@code @EnableMongoAuditing} was a second, separately-discovered gap in this same live
 * verification pass: without it, every `@CreatedDate`/`@LastModifiedDate` field in this service
 * (AssessmentTemplate.createdAt/updatedAt, AssessmentAssignment's, AssessmentAttempt's) silently
 * stays null forever — confirmed by actually creating a template through the real running stack
 * and observing `"createdAt":null` in the response. resume-service already has this exact fix
 * (see its own MongoConfig) for the identical reason.
 */
@Configuration
@EnableMongoAuditing
public class MongoConfig {

    @Bean
    MongoTransactionManager transactionManager(MongoDatabaseFactory dbFactory) {
        return new MongoTransactionManager(dbFactory);
    }

    /**
     * Exposed so AssessmentAssignmentService can retry a transaction programmatically on a
     * MongoDB TransientTransactionError (see its Javadoc) — something the declarative
     * {@code @Transactional} annotation cannot do on its own, and which real-MongoDB testing
     * during the Phase 3/4 closure pass proved is not just theoretical: two genuinely concurrent
     * first-assignments to the same template legitimately race on the same lock-flip write, and
     * MongoDB's transaction concurrency control aborts one of them with a retryable conflict
     * rather than silently serializing the two.
     */
    @Bean
    TransactionTemplate transactionTemplate(PlatformTransactionManager transactionManager) {
        return new TransactionTemplate(transactionManager);
    }
}
