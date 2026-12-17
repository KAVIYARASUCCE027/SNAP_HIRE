package com.snaphirepro.assessment.integration;

import com.snaphirepro.assessment.client.JobServiceClient;
import com.snaphirepro.assessment.client.dto.ApplicationValidationResponse;
import com.snaphirepro.assessment.dto.AssessmentTemplateResponse;
import com.snaphirepro.assessment.dto.AssignAssessmentRequest;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.AssessmentTemplateStatus;
import com.snaphirepro.assessment.exception.AssessmentNotEligibleException;
import com.snaphirepro.assessment.repository.AssessmentAssignmentRepository;
import com.snaphirepro.assessment.repository.AssessmentTemplateRepository;
import com.snaphirepro.assessment.service.AssessmentAssignmentService;
import com.snaphirepro.assessment.service.AssessmentEligibilityService;
import com.snaphirepro.assessment.service.AssessmentTemplateService;
import com.snaphirepro.assessment.service.EligibleAssignmentContext;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/**
 * REAL MongoDB integration tests — everything here runs against an actual, ephemeral, isolated
 * MongoDB instance: a single-node replica set (transactions require replica-set/mongos topology —
 * the same requirement MongoTopologyValidator enforces at application startup) started and torn
 * down by scripts/run-integration-tests.sh via the plain `docker` CLI, NOT by the Testcontainers
 * library. This is deliberately separate from the plain Mockito unit tests
 * (AssessmentAssignmentServiceTest, etc.), which mock every repository and therefore prove
 * nothing about whether MongoDB itself actually enforces the atomicity this service depends on.
 *
 * Why not Testcontainers, given it's the standard tool for exactly this job: on this project's
 * Windows development machine, Testcontainers' Java Docker client (docker-java) cannot complete
 * its handshake with Docker Desktop's npipe API — verified across 3 named pipes
 * (docker_engine/docker_cli/dockerDesktopLinuxEngine) and two docker-java versions (the one
 * Spring Boot 3.3.0 manages, and an explicit upgrade to 1.20.4/docker-java-3.4.0), all failing
 * identically with a malformed/empty `docker info` response, while the plain `docker` CLI works
 * throughout every one of those attempts. This is a client-library-to-daemon protocol
 * incompatibility, not "Docker unavailable." Running the ephemeral replica set via the CLI
 * directly sidesteps that broken code path entirely while still providing the real thing this
 * class needs: a genuine, isolated, disposable MongoDB replica set. See
 * scripts/run-integration-tests.sh for the exact start/init/teardown sequence.
 *
 * Never touches the project's real Atlas cluster or the local dev docker-compose Mongo (a
 * differently-named container, on a different port, with no --replSet — see
 * docs/development/mongodb-atlas.md) — the replica set this class connects to is created fresh
 * and destroyed by the wrapper script around every run.
 *
 * AssessmentEligibilityService and JobServiceClient are mocked here (not because they don't
 * matter, but because they only make HTTP calls to other services — completely orthogonal to
 * whether MongoDB's own transaction/optimistic-locking guarantees hold, which is what this class
 * exists to prove).
 */
@SpringBootTest
class AssessmentAssignmentTransactionIT {

    /**
     * scripts/run-integration-tests.sh passes this as -Dit.mongo.uri=... after starting and
     * initiating the ephemeral replica set; it always includes ?replicaSet=rs0 so the driver uses
     * full replica-set discovery (matching how every real deployment of this service — the shared
     * Atlas cluster — is actually configured), not directConnection mode. The hardcoded fallback
     * exists only so this class fails with a clear connection error (rather than an NPE) if it is
     * ever run without the wrapper script, e.g. directly from an IDE.
     */
    @DynamicPropertySource
    static void mongoProperties(DynamicPropertyRegistry registry) {
        String uri = System.getProperty("it.mongo.uri", "mongodb://localhost:27118/assessment_it?replicaSet=rs0");
        registry.add("spring.mongodb.uri", () -> uri);
    }

    @Autowired private AssessmentAssignmentService assignmentService;
    @Autowired private AssessmentTemplateService templateService;
    @Autowired private AssessmentTemplateRepository templateRepository;
    @Autowired private MongoTemplate mongoTemplate;

    @MockitoSpyBean private AssessmentAssignmentRepository assignmentRepository;
    @MockitoBean private AssessmentEligibilityService eligibilityService;
    @MockitoBean private JobServiceClient jobServiceClient;

    private static final String RECRUITER_ID = "recruiter-1";

    private AssessmentTemplate freshPublishedTemplate() {
        AssessmentTemplate template = AssessmentTemplate.builder()
                .templateId(UUID.randomUUID().toString())
                .recruiterId(RECRUITER_ID)
                .status(AssessmentTemplateStatus.PUBLISHED)
                .title("IT Template")
                .defaultMaxAttempts(1)
                .sections(new java.util.ArrayList<>())
                .locked(false)
                .build();
        return templateRepository.save(template);
    }

    private ApplicationValidationResponse shortlistedApplication(String candidateId) {
        ApplicationValidationResponse app = new ApplicationValidationResponse();
        app.setApplicationId("app-" + candidateId);
        app.setJobId("job-1");
        app.setCandidateId(candidateId);
        app.setStatus("SHORTLISTED");
        app.setAtsStatus("SCORED");
        return app;
    }

    private AssignAssessmentRequest requestFor(String templateId, String applicationId) {
        AssignAssessmentRequest request = new AssignAssessmentRequest();
        request.setTemplateId(templateId);
        request.setApplicationId(applicationId);
        request.setScheduledStart(Instant.now());
        request.setExpiryTime(Instant.now().plusSeconds(3600));
        return request;
    }

    @BeforeEach
    void resetSpy() {
        reset(assignmentRepository);
    }

    // ---------- Transaction commit ----------

    @Test
    void happyPath_lockAndAssignmentCommitTogether() {
        AssessmentTemplate template = freshPublishedTemplate();
        String applicationId = "app-1";
        when(eligibilityService.checkEligibleForAssignment(eq(template.getTemplateId()), eq(applicationId), eq(RECRUITER_ID), eq(false)))
                .thenReturn(EligibleAssignmentContext.builder().template(template).application(shortlistedApplication("candidate-1")).build());
        when(jobServiceClient.getJob(anyString())).thenThrow(new RuntimeException("job enrichment is best-effort, not under test"));

        assignmentService.assignSingle(requestFor(template.getTemplateId(), applicationId), RECRUITER_ID, false);

        AssessmentTemplate reloaded = templateRepository.findByTemplateId(template.getTemplateId()).orElseThrow();
        assertTrue(reloaded.isLocked(), "lock must be committed");
        long assignmentCount = mongoTemplate.count(
                org.springframework.data.mongodb.core.query.Query.query(org.springframework.data.mongodb.core.query.Criteria.where("templateId").is(template.getTemplateId())),
                com.snaphirepro.assessment.entity.AssessmentAssignment.class);
        assertEquals(1, assignmentCount, "assignment must be committed");
    }

    // ---------- Transaction rollback: the exact bug the closure pass called out ----------

    @Test
    void assignmentInsertFailure_rollsBackTheLockFlipToo() {
        AssessmentTemplate template = freshPublishedTemplate();
        String applicationId = "app-2";
        when(eligibilityService.checkEligibleForAssignment(eq(template.getTemplateId()), eq(applicationId), eq(RECRUITER_ID), eq(false)))
                .thenReturn(EligibleAssignmentContext.builder().template(template).application(shortlistedApplication("candidate-2")).build());
        doThrow(new RuntimeException("simulated failure after the lock-flip, before commit"))
                .when(assignmentRepository).save(any());

        assertThrows(RuntimeException.class, () -> assignmentService.assignSingle(requestFor(template.getTemplateId(), applicationId), RECRUITER_ID, false));

        AssessmentTemplate reloaded = templateRepository.findByTemplateId(template.getTemplateId()).orElseThrow();
        assertFalse(reloaded.isLocked(),
                "THE closure-pass invariant: if assignment creation fails, the template must not be left locked with no assignment behind it — " +
                "the transaction must have rolled back the lock-flip along with the failed insert");
        long assignmentCount = mongoTemplate.count(
                org.springframework.data.mongodb.core.query.Query.query(org.springframework.data.mongodb.core.query.Criteria.where("templateId").is(template.getTemplateId())),
                com.snaphirepro.assessment.entity.AssessmentAssignment.class);
        assertEquals(0, assignmentCount, "no partial assignment record should exist either");
    }

    // ---------- The opposite race: stale editor save loses to a concurrent lock ----------

    @Test
    void staleTemplateSave_afterConcurrentLock_failsWithOptimisticLock_notSilentOverwrite() {
        AssessmentTemplate template = freshPublishedTemplate();
        // Simulate an editor that read the template before the lock happened.
        AssessmentTemplate staleCopy = templateRepository.findByTemplateId(template.getTemplateId()).orElseThrow();

        String applicationId = "app-3";
        when(eligibilityService.checkEligibleForAssignment(eq(template.getTemplateId()), eq(applicationId), eq(RECRUITER_ID), eq(false)))
                .thenReturn(EligibleAssignmentContext.builder().template(template).application(shortlistedApplication("candidate-3")).build());
        // Concurrent assignment creation locks the template first.
        assignmentService.assignSingle(requestFor(template.getTemplateId(), applicationId), RECRUITER_ID, false);

        // The stale editor now tries to save using its outdated in-memory copy (version 0, locked=false).
        staleCopy.setTitle("Edited concurrently, should be rejected");
        OptimisticLockingFailureException ex = assertThrows(OptimisticLockingFailureException.class,
                () -> templateRepository.save(staleCopy));
        assertNotNull(ex);

        AssessmentTemplate reloaded = templateRepository.findByTemplateId(template.getTemplateId()).orElseThrow();
        assertTrue(reloaded.isLocked(), "the stale save's rejection must not have overwritten locked=true back to false");
        assertNotEquals("Edited concurrently, should be rejected", reloaded.getTitle(), "the stale edit's content must never have been persisted");
    }

    // ---------- Two simultaneous FIRST assignments against the same template ----------

    @Test
    void twoSimultaneousFirstAssignments_bothSucceed_lockFlipIsIdempotent() throws Exception {
        AssessmentTemplate template = freshPublishedTemplate();
        when(eligibilityService.checkEligibleForAssignment(eq(template.getTemplateId()), eq("app-a"), eq(RECRUITER_ID), eq(false)))
                .thenReturn(EligibleAssignmentContext.builder().template(template).application(shortlistedApplication("candidate-a")).build());
        when(eligibilityService.checkEligibleForAssignment(eq(template.getTemplateId()), eq("app-b"), eq(RECRUITER_ID), eq(false)))
                .thenReturn(EligibleAssignmentContext.builder().template(template).application(shortlistedApplication("candidate-b")).build());

        Runnable assignA = () -> assignmentService.assignSingle(requestFor(template.getTemplateId(), "app-a"), RECRUITER_ID, false);
        Runnable assignB = () -> assignmentService.assignSingle(requestFor(template.getTemplateId(), "app-b"), RECRUITER_ID, false);

        Thread t1 = new Thread(assignA);
        Thread t2 = new Thread(assignB);
        t1.start(); t2.start();
        t1.join(10_000); t2.join(10_000);

        AssessmentTemplate reloaded = templateRepository.findByTemplateId(template.getTemplateId()).orElseThrow();
        assertTrue(reloaded.isLocked(), "template must be locked after either (or both) assignments");
        long assignmentCount = mongoTemplate.count(
                org.springframework.data.mongodb.core.query.Query.query(org.springframework.data.mongodb.core.query.Criteria.where("templateId").is(template.getTemplateId())),
                com.snaphirepro.assessment.entity.AssessmentAssignment.class);
        assertEquals(2, assignmentCount, "both genuinely different candidates' assignments must have been created — the lock-flip being idempotent must not have blocked the second one");
    }

    // ---------- Auditing ----------

    @Test
    void mongoAuditing_populatesCreatedAndUpdatedAt() {
        AssessmentTemplate template = freshPublishedTemplate();
        assertNotNull(template.getCreatedAt(), "@EnableMongoAuditing must populate createdAt on insert — this was silently broken before the Phase 3 verification pass");
        assertNotNull(template.getUpdatedAt());

        template.setTitle("Updated");
        AssessmentTemplate saved = templateRepository.save(template);
        assertTrue(saved.getUpdatedAt().isAfter(template.getCreatedAt()) || saved.getUpdatedAt().equals(template.getCreatedAt()));
    }

    // ---------- Tenant-scoped repository behavior ----------

    // ---------- Full lifecycle, end to end, against real MongoDB (Phase 3/4 closure pass #10) ----------

    @Test
    void endToEnd_createEditPublishAssignLockedEditRejectedClone() {
        // 1. Create — a real service call, not a repository shortcut like freshPublishedTemplate().
        com.snaphirepro.assessment.dto.CreateTemplateRequest createRequest = new com.snaphirepro.assessment.dto.CreateTemplateRequest();
        createRequest.setTitle("E2E Backend Round");
        createRequest.setDurationMinutes(45);
        String templateId = templateService.createTemplate(createRequest, RECRUITER_ID).getTemplateId();

        // 2. Edit — add a section and a question, exactly as the real builder UI would.
        com.snaphirepro.assessment.dto.SectionRequest sectionRequest = new com.snaphirepro.assessment.dto.SectionRequest();
        sectionRequest.setTitle("Round 1");
        String sectionId = templateService.addSection(templateId, sectionRequest, RECRUITER_ID, false)
                .getSections().get(0).getSectionId();

        com.snaphirepro.assessment.dto.QuestionRequest questionRequest = new com.snaphirepro.assessment.dto.QuestionRequest();
        questionRequest.setType(com.snaphirepro.assessment.entity.QuestionType.DESCRIPTIVE);
        questionRequest.setTitle("Explain CAP theorem");
        questionRequest.setMarks(10.0);
        templateService.addQuestion(templateId, sectionId, questionRequest, RECRUITER_ID, false);

        // 3. Publish — real structural validation runs here; this template satisfies it.
        AssessmentTemplateResponse published = templateService.publishTemplate(templateId, RECRUITER_ID, false);
        assertEquals(AssessmentTemplateStatus.PUBLISHED, published.getStatus());
        assertFalse(published.isLocked(), "must not be locked immediately after publish — only an actual assignment locks it");

        // 4. Assign — locks the template as a side effect (the atomicity this whole class exists to prove).
        AssessmentTemplate templateEntity = templateRepository.findByTemplateId(templateId).orElseThrow();
        when(eligibilityService.checkEligibleForAssignment(eq(templateId), eq("app-e2e"), eq(RECRUITER_ID), eq(false)))
                .thenReturn(EligibleAssignmentContext.builder().template(templateEntity).application(shortlistedApplication("candidate-e2e")).build());
        assignmentService.assignSingle(requestFor(templateId, "app-e2e"), RECRUITER_ID, false);

        AssessmentTemplate lockedEntity = templateRepository.findByTemplateId(templateId).orElseThrow();
        assertTrue(lockedEntity.isLocked(), "template must be locked after its first real assignment");

        // 5. Locked edit rejected — the real service call throws, exactly as the running API would 409.
        com.snaphirepro.assessment.dto.SectionRequest secondSection = new com.snaphirepro.assessment.dto.SectionRequest();
        secondSection.setTitle("Round 2");
        assertThrows(AssessmentNotEligibleException.class,
                () -> templateService.addSection(templateId, secondSection, RECRUITER_ID, false),
                "editing a locked, already-assigned template must be rejected end to end");

        // 6. Clone — still available on a locked template, producing an independent, unlocked draft.
        AssessmentTemplateResponse clone = templateService.cloneTemplate(templateId, RECRUITER_ID, false);
        assertNotEquals(templateId, clone.getTemplateId(), "a clone must have its own fresh identity");
        assertEquals(AssessmentTemplateStatus.DRAFT, clone.getStatus());
        assertFalse(clone.isLocked(), "a fresh clone must start fully editable regardless of the source's lock state");
        assertEquals(1, clone.getSections().get(0).getQuestions().size(), "the clone must carry over the source's real content");
    }

    @Test
    void findByRecruiterId_onlyReturnsThatRecruitersTemplates() {
        AssessmentTemplate mine = templateRepository.save(AssessmentTemplate.builder()
                .templateId(UUID.randomUUID().toString()).recruiterId("recruiter-mine").status(AssessmentTemplateStatus.DRAFT)
                .title("Mine").sections(new java.util.ArrayList<>()).build());
        templateRepository.save(AssessmentTemplate.builder()
                .templateId(UUID.randomUUID().toString()).recruiterId("recruiter-other").status(AssessmentTemplateStatus.DRAFT)
                .title("Not mine").sections(new java.util.ArrayList<>()).build());

        var page = templateRepository.findByRecruiterId("recruiter-mine", org.springframework.data.domain.PageRequest.of(0, 20));

        assertEquals(1, page.getTotalElements());
        assertEquals(mine.getTemplateId(), page.getContent().get(0).getTemplateId());
    }
}
