package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.client.JobServiceClient;
import com.snaphirepro.assessment.client.dto.ApplicationValidationResponse;
import com.snaphirepro.assessment.dto.ApplicationAssignmentSummaryResponse;
import com.snaphirepro.assessment.dto.AssessmentAssignmentResponse;
import com.snaphirepro.assessment.dto.AssignAssessmentRequest;
import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.AssessmentTemplateStatus;
import com.snaphirepro.assessment.entity.AssignmentStatus;
import com.snaphirepro.assessment.exception.ResourceNotFoundException;
import com.snaphirepro.assessment.outbox.OutboxEventFactory;
import com.snaphirepro.assessment.repository.AssessmentAssignmentRepository;
import com.snaphirepro.assessment.repository.AssessmentTemplateRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AssessmentAssignmentServiceTest {

    @Mock private AssessmentEligibilityService eligibilityService;
    @Mock private AssessmentAssignmentRepository assignmentRepository;
    @Mock private AssessmentTemplateRepository templateRepository;
    @Mock private JobServiceClient jobServiceClient;
    @Mock private AssessmentAssignmentMapper mapper;
    @Mock private MongoTemplate mongoTemplate;
    @Mock private TransactionTemplate transactionTemplate;
    @Mock private OutboxEventFactory outboxEventFactory;

    @InjectMocks
    private AssessmentAssignmentService assignmentService;

    /** assignSingle now runs its body inside transactionTemplate.execute(...) rather than under a
     * declarative @Transactional (see the service's Javadoc for why) — a bare mock would return
     * null without ever invoking the callback, so every test needs this stub to actually run the
     * lambda it's given. `lenient()` because not every test in this class calls assignSingle. */
    @BeforeEach
    void runTransactionTemplateCallbacksForReal() {
        lenient().when(transactionTemplate.execute(any())).thenAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(null);
        });
    }

    /** Spec requirement: "A candidate must not be able to access another candidate's assessment
     * by changing an ID in the URL or API request." This must be a 404 (ResourceNotFoundException),
     * not a 403 — a 403 would confirm the assignmentId exists at all, which is exactly the
     * enumeration this codebase's IDOR-prevention convention avoids everywhere else. */
    @Test
    void candidateCannotFetchAnotherCandidatesAssignment() {
        AssessmentAssignment someoneElses = AssessmentAssignment.builder()
                .assignmentId("assignment-1")
                .candidateId("candidate-victim")
                .status(AssignmentStatus.AVAILABLE)
                .build();
        when(assignmentRepository.findByAssignmentId("assignment-1")).thenReturn(Optional.of(someoneElses));

        ResourceNotFoundException ex = assertThrows(ResourceNotFoundException.class, () ->
                assignmentService.getAssignmentForCandidate("assignment-1", "candidate-attacker"));
        assertTrue(ex.getMessage().contains("not found"));
        verify(mapper, never()).toResponse(any(), any(), any());
    }

    @Test
    void candidateCanFetchTheirOwnAssignment() {
        AssessmentAssignment own = AssessmentAssignment.builder()
                .assignmentId("assignment-1")
                .templateId("template-1")
                .candidateId("candidate-1")
                .status(AssignmentStatus.AVAILABLE)
                .build();
        when(assignmentRepository.findByAssignmentId("assignment-1")).thenReturn(Optional.of(own));
        when(templateRepository.findByTemplateId("template-1")).thenReturn(Optional.empty());
        when(mapper.toResponse(eq(own), isNull(), any()))
                .thenReturn(AssessmentAssignmentResponse.builder().assignmentId("assignment-1").build());

        AssessmentAssignmentResponse response = assignmentService.getAssignmentForCandidate("assignment-1", "candidate-1");

        assertEquals("assignment-1", response.getAssignmentId());
    }

    @Test
    void unknownAssignmentIdIs404() {
        when(assignmentRepository.findByAssignmentId("nope")).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () ->
                assignmentService.getAssignmentForCandidate("nope", "candidate-1"));
    }

    /**
     * Verifies the CODE PATH for the Phase 3 verification's concurrency fix: the atomic
     * conditional lock-flip runs, with the right query/update shape, strictly BEFORE the
     * assignment is persisted. This is a Mockito unit test — it confirms this service calls
     * `mongoTemplate.updateFirst` correctly and in the right order, but it CANNOT prove MongoDB
     * actually applies that update atomically under real concurrent load (a mock has no
     * concurrency semantics of its own, and transactionTemplate.execute is stubbed to just run its
     * callback inline — no real transaction/session is ever involved here). That guarantee comes
     * from MongoDB's own documented single-document-operation atomicity, and is proven under real
     * concurrent writes (including the transient-transaction-conflict retry this service now
     * does) by AssessmentAssignmentTransactionIT, a real-MongoDB integration test added in the
     * Phase 3/4 closure pass — see its class Javadoc for how it runs without Testcontainers.
     */
    @Test
    void assignSingle_locksTemplateBeforeCreatingTheAssignment() {
        AssessmentTemplate template = AssessmentTemplate.builder()
                .templateId("template-1").status(AssessmentTemplateStatus.PUBLISHED).build();
        ApplicationValidationResponse application = new ApplicationValidationResponse();
        application.setApplicationId("app-1"); application.setJobId("job-1"); application.setCandidateId("candidate-1");
        application.setStatus("SHORTLISTED"); application.setAtsStatus("SCORED");
        EligibleAssignmentContext context = EligibleAssignmentContext.builder().template(template).application(application).build();

        when(eligibilityService.checkEligibleForAssignment("template-1", "app-1", "recruiter-1", false)).thenReturn(context);
        when(mapper.toResponse(any(), any(), any())).thenReturn(AssessmentAssignmentResponse.builder().build());

        AssignAssessmentRequest request = new AssignAssessmentRequest();
        request.setTemplateId("template-1");
        request.setApplicationId("app-1");
        request.setScheduledStart(Instant.now());
        request.setExpiryTime(Instant.now().plusSeconds(3600));

        assignmentService.assignSingle(request, "recruiter-1", false);

        InOrder order = inOrder(mongoTemplate, assignmentRepository);
        ArgumentCaptor<Query> queryCaptor = ArgumentCaptor.forClass(Query.class);
        ArgumentCaptor<Update> updateCaptor = ArgumentCaptor.forClass(Update.class);
        order.verify(mongoTemplate).updateFirst(queryCaptor.capture(), updateCaptor.capture(), eq(AssessmentTemplate.class));
        order.verify(assignmentRepository).save(any(AssessmentAssignment.class));

        org.bson.Document queryDoc = queryCaptor.getValue().getQueryObject();
        assertEquals("template-1", queryDoc.get("templateId"));
        assertEquals(false, queryDoc.get("locked"), "the lock-flip's own precondition must require locked:false — that's what makes it idempotent and race-free");

        org.bson.Document updateDoc = updateCaptor.getValue().getUpdateObject();
        assertEquals(true, ((org.bson.Document) updateDoc.get("$set")).get("locked"));
    }

    /** notification-service's candidate-facing "assessment assigned" notification depends
     * entirely on this event being written — same transaction as the assignment itself (see
     * OutboxEventFactory's Javadoc), so this must fire on every successful assignSingle call,
     * never as an afterthought that could be skipped by an early return. */
    @Test
    void assignSingle_savesAssessmentAssignedOutboxEvent() {
        AssessmentTemplate template = AssessmentTemplate.builder()
                .templateId("template-1").title("Backend Round").status(AssessmentTemplateStatus.PUBLISHED).build();
        ApplicationValidationResponse application = new ApplicationValidationResponse();
        application.setApplicationId("app-1"); application.setJobId("job-1"); application.setCandidateId("candidate-1");
        application.setCandidateName("Asha Rao"); application.setCandidateEmail("asha@example.com");
        application.setStatus("SHORTLISTED"); application.setAtsStatus("SCORED");
        EligibleAssignmentContext context = EligibleAssignmentContext.builder().template(template).application(application).build();

        when(eligibilityService.checkEligibleForAssignment("template-1", "app-1", "recruiter-1", false)).thenReturn(context);
        when(mapper.toResponse(any(), any(), any())).thenReturn(AssessmentAssignmentResponse.builder().build());

        AssignAssessmentRequest request = new AssignAssessmentRequest();
        request.setTemplateId("template-1");
        request.setApplicationId("app-1");
        request.setScheduledStart(Instant.now());
        request.setExpiryTime(Instant.now().plusSeconds(3600));

        assignmentService.assignSingle(request, "recruiter-1", false);

        ArgumentCaptor<AssessmentAssignment> assignmentCaptor = ArgumentCaptor.forClass(AssessmentAssignment.class);
        verify(outboxEventFactory).saveAssessmentAssignedEvent(
                assignmentCaptor.capture(), eq("Backend Round"), isNull(), any(), eq("recruiter-1"));
        AssessmentAssignment saved = assignmentCaptor.getValue();
        assertEquals("candidate-1", saved.getCandidateId());
        assertEquals("Asha Rao", saved.getCandidateName());
        assertEquals("template-1", saved.getTemplateId());

        InOrder order = inOrder(assignmentRepository, outboxEventFactory);
        order.verify(assignmentRepository).save(any());
        order.verify(outboxEventFactory).saveAssessmentAssignedEvent(any(), any(), any(), any(), any());
    }

    // ============================================================
    // getAssignmentSummariesForApplications — the Applications list's "Test Assigned" indicator
    // ============================================================

    private static AssessmentAssignment assignmentFor(String applicationId, String assignedBy, Instant createdAt) {
        return AssessmentAssignment.builder()
                .assignmentId("as-" + applicationId).applicationId(applicationId).templateId("template-1")
                .assignedByRecruiterId(assignedBy).status(AssignmentStatus.AVAILABLE).createdAt(createdAt).build();
    }

    @Test
    void onlyReturnsAssignmentsTheCallingRecruiterThemselvesAssigned() {
        when(assignmentRepository.findByApplicationIdIn(List.of("app-1", "app-2"))).thenReturn(List.of(
                assignmentFor("app-1", "recruiter-1", Instant.now()),
                assignmentFor("app-2", "recruiter-OTHER", Instant.now())));
        when(templateRepository.findByTemplateIdIn(any())).thenReturn(List.of(
                AssessmentTemplate.builder().templateId("template-1").title("Java Screening").build()));

        List<ApplicationAssignmentSummaryResponse> results =
                assignmentService.getAssignmentSummariesForApplications(List.of("app-1", "app-2"), "recruiter-1", false);

        assertEquals(1, results.size());
        assertEquals("app-1", results.get(0).getApplicationId());
        assertEquals("Java Screening", results.get(0).getTemplateTitle());
    }

    @Test
    void adminSeesAssignmentsFromAnyRecruiter() {
        when(assignmentRepository.findByApplicationIdIn(List.of("app-1"))).thenReturn(
                List.of(assignmentFor("app-1", "recruiter-someone-else", Instant.now())));
        when(templateRepository.findByTemplateIdIn(any())).thenReturn(List.of());

        List<ApplicationAssignmentSummaryResponse> results =
                assignmentService.getAssignmentSummariesForApplications(List.of("app-1"), "admin-1", true);

        assertEquals(1, results.size());
    }

    @Test
    void mostRecentAssignmentWinsWhenAnApplicationHasBeenAssignedMoreThanOnce() {
        Instant older = Instant.now().minusSeconds(3600);
        Instant newer = Instant.now();
        AssessmentAssignment first = assignmentFor("app-1", "recruiter-1", older);
        first.setAssignmentId("as-old");
        AssessmentAssignment second = assignmentFor("app-1", "recruiter-1", newer);
        second.setAssignmentId("as-new");
        when(assignmentRepository.findByApplicationIdIn(List.of("app-1"))).thenReturn(List.of(first, second));
        when(templateRepository.findByTemplateIdIn(any())).thenReturn(List.of());

        List<ApplicationAssignmentSummaryResponse> results =
                assignmentService.getAssignmentSummariesForApplications(List.of("app-1"), "recruiter-1", false);

        assertEquals(1, results.size());
        assertEquals("as-new", results.get(0).getAssignmentId());
    }

    @Test
    void emptyApplicationIdListShortCircuitsWithoutQueryingTheRepository() {
        List<ApplicationAssignmentSummaryResponse> results =
                assignmentService.getAssignmentSummariesForApplications(List.of(), "recruiter-1", false);

        assertEquals(List.of(), results);
        verify(assignmentRepository, never()).findByApplicationIdIn(any());
    }
}
