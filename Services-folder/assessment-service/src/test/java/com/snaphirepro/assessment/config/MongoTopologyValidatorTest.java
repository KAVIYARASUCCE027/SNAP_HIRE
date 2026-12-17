package com.snaphirepro.assessment.config;

import com.mongodb.client.MongoDatabase;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.MongoTemplate;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * Unit-level coverage for the FAIL-FAST path specifically — the pass-fast path (a real replica
 * set accepting the check) is already proven for real by every AssessmentAssignmentTransactionIT
 * run, which boots this exact validator against a genuine MongoDB replica set on every execution.
 * What that never exercises is the failure branch: if this validator's own logic for recognizing
 * "not a replica set, not a mongos" were ever subtly wrong, nothing would ever prove it, since the
 * only real MongoDB this project's tests (or its actual Atlas deployment) ever connect to already
 * is a replica set. A mocked `hello` response is the only practical way to exercise that branch.
 */
@ExtendWith(MockitoExtension.class)
class MongoTopologyValidatorTest {

    @Mock private MongoTemplate mongoTemplate;
    @Mock private MongoDatabase mongoDatabase;

    private void stubHelloResponse(Document response) {
        when(mongoTemplate.getDb()).thenReturn(mongoDatabase);
        when(mongoDatabase.runCommand(any(Document.class))).thenReturn(response);
    }

    @Test
    void passesOnAGenuineReplicaSet() {
        stubHelloResponse(new Document("setName", "rs0").append("ismaster", true));

        assertDoesNotThrow(() -> new MongoTopologyValidator(mongoTemplate).run(null));
    }

    @Test
    void passesOnAShardedClusterMongos() {
        stubHelloResponse(new Document("msg", "isdbgrid"));

        assertDoesNotThrow(() -> new MongoTopologyValidator(mongoTemplate).run(null));
    }

    @Test
    void failsFastOnAStandaloneInstanceWithNeitherSetNameNorMongosMarker() {
        stubHelloResponse(new Document("ismaster", true)); // a real standalone mongod's actual hello shape: no setName, no isdbgrid msg

        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> new MongoTopologyValidator(mongoTemplate).run(null));
        assertTrue(ex.getMessage().contains("replica set"), "the failure message must explain why, not just fail silently");
    }
}
