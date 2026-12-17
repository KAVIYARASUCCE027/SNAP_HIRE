package com.snaphirepro.assessment.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.bson.Document;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Component;

/**
 * Fails application startup clearly if the connected MongoDB cannot support multi-document
 * transactions — rather than the alternative this codebase actually shipped once already
 * (assuming a MongoTransactionManager bean means transactions work, confirmed during the Phase 3
 * verification pass to be a bad assumption on its own for `@CreatedDate` auditing and unverified
 * for transactions themselves). AssessmentAssignmentService's assignment-creation flow is
 * genuinely transactional (see its Javadoc) — a standalone `mongod` would silently downgrade that
 * to non-atomic behavior with no error at the point of use, which is worse than refusing to start.
 *
 * Verified against this project's real topology: the shared Atlas cluster every service already
 * points at via MONGODB_ATLAS_URI is a genuine 3-node replica set (confirmed via a live `hello`
 * command — `setName` present, three real hosts) — this check passes there today. The local
 * docker-compose `mongodb` service is a bare standalone `mongo:7.0` with no `--replSet`, but per
 * this project's own docs (docs/development/mongodb-atlas.md: "A local MongoDB instance is NOT
 * supported for development"), no service — including this one — is ever actually pointed at it;
 * every `application.yml` requires MONGODB_ATLAS_URI specifically. This check exists to catch the
 * case where that assumption is ever violated (e.g. a future deployment target, or a developer
 * pointing this service at some other standalone instance) rather than to fix a compose file
 * nothing here uses.
 */
@Slf4j
@Component
@RequiredArgsConstructor
@Order(Ordered.HIGHEST_PRECEDENCE)
public class MongoTopologyValidator implements ApplicationRunner {

    private final MongoTemplate mongoTemplate;

    @Override
    public void run(ApplicationArguments args) {
        Document hello = mongoTemplate.getDb().runCommand(new Document("hello", 1));
        boolean isReplicaSetMember = hello.get("setName") != null;
        boolean isMongos = "isdbgrid".equals(hello.getString("msg"));

        if (!isReplicaSetMember && !isMongos) {
            throw new IllegalStateException(
                    "assessment-service requires a MongoDB replica set or sharded cluster to support the " +
                    "multi-document transactions AssessmentAssignmentService relies on for atomic " +
                    "template-lock + assignment-creation (see its Javadoc). The connected MongoDB instance " +
                    "reports neither a replica set name nor a mongos router in its 'hello' response, meaning " +
                    "it is a standalone instance with no transaction support. Refusing to start rather than " +
                    "silently running with a weaker atomicity guarantee than the code assumes. " +
                    "Fix: point MONGODB_ATLAS_URI at a replica-set-capable deployment (this project's shared " +
                    "Atlas cluster already is one), or run a local replica set for testing " +
                    "(see scripts/run-integration-tests.sh, which starts and initiates one via the plain " +
                    "docker CLI before running AssessmentAssignmentTransactionIT).");
        }

        log.info("MongoDB topology check passed: {}", isMongos ? "sharded cluster (mongos)" : "replica set '" + hello.getString("setName") + "'");
    }
}
