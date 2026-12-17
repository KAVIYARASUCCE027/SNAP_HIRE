package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.client.ApplicationServiceClient;
import com.snaphirepro.assessment.client.JobServiceClient;
import com.snaphirepro.assessment.client.dto.ApplicationValidationResponse;
import com.snaphirepro.assessment.client.dto.JobValidationResponse;
import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.AssessmentTemplateStatus;
import com.snaphirepro.assessment.entity.AssignmentStatus;
import com.snaphirepro.assessment.exception.AssessmentNotEligibleException;
import com.snaphirepro.assessment.exception.ResourceNotFoundException;
import com.snaphirepro.assessment.repository.AssessmentAssignmentRepository;
import com.snaphirepro.assessment.repository.AssessmentTemplateRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * The single most important test class in this feature: every scenario here corresponds directly
 * to a required item in the spec's test checklist (non-shortlisted rejection, shortlisted
 * success, cross-recruiter rejection, direct-API-bypass rejection, duplicate-assignment
 * rejection). If any of these regress, the ATS-eligibility gate itself has a real hole.
 */
@ExtendWith(MockitoExtension.class)
class AssessmentEligibilityServiceTest {

    @Mock private AssessmentTemplateRepository templateRepository;
    @Mock private AssessmentAssignmentRepository assignmentRepository;
    @Mock private ApplicationServiceClient applicationServiceClient;
    @Mock private JobServiceClient jobServiceClient;

    @InjectMocks
    private AssessmentEligibilityService eligibilityService;

    private static final String RECRUITER_ID = "recruiter-1";
    private static final String OTHER_RECRUITER_ID = "recruiter-2";
    private static final String CANDIDATE_ID = "candidate-1";
    private static final String TEMPLATE_ID = "template-1";
    private static final String APPLICATION_ID = "application-1";
    private static final String JOB_ID = "job-1";

    private AssessmentTemplate publishedTemplate() {
        return AssessmentTemplate.builder()
                .templateId(TEMPLATE_ID)
                .recruiterId(RECRUITER_ID)
                .status(AssessmentTemplateStatus.PUBLISHED)
                .title("Backend Coding Round")
                .build();
    }

    private ApplicationValidationResponse shortlistedApplication() {
        ApplicationValidationResponse app = new ApplicationValidationResponse();
        app.setApplicationId(APPLICATION_ID);
        app.setJobId(JOB_ID);
        app.setCandidateId(CANDIDATE_ID);
        app.setStatus("SHORTLISTED");
        app.setAtsStatus("SCORED");
        return app;
    }

    private JobValidationResponse ownedJob(String recruiterId) {
        JobValidationResponse job = new JobValidationResponse();
        job.setJobId(JOB_ID);
        job.setRecruiterId(recruiterId);
        job.setTitle("Backend Engineer");
        return job;
    }

    @BeforeEach
    void setUp() {
        // lenient: the one test that looks up a different ("does-not-exist") templateId never
        // touches this stub, which is correct for that test, not a sign of a real bug here.
        lenient().when(templateRepository.findByTemplateId(TEMPLATE_ID)).thenReturn(Optional.of(publishedTemplate()));
    }

    @Test
    void shortlistedCandidateIsEligible() {
        when(applicationServiceClient.getApplication(APPLICATION_ID)).thenReturn(shortlistedApplication());
        when(jobServiceClient.getJob(JOB_ID)).thenReturn(ownedJob(RECRUITER_ID));
        when(assignmentRepository.findByTemplateIdAndCandidateIdAndStatusNotIn(eq(TEMPLATE_ID), eq(CANDIDATE_ID), anyList()))
                .thenReturn(List.of());

        EligibleAssignmentContext context = eligibilityService.checkEligibleForAssignment(
                TEMPLATE_ID, APPLICATION_ID, RECRUITER_ID, false);

        assertEquals(CANDIDATE_ID, context.getApplication().getCandidateId());
        assertEquals(TEMPLATE_ID, context.getTemplate().getTemplateId());
    }

    @Test
    void nonShortlistedCandidateIsRejected() {
        ApplicationValidationResponse app = shortlistedApplication();
        app.setStatus("UNDER_REVIEW");
        when(applicationServiceClient.getApplication(APPLICATION_ID)).thenReturn(app);
        when(jobServiceClient.getJob(JOB_ID)).thenReturn(ownedJob(RECRUITER_ID));

        AssessmentNotEligibleException ex = assertThrows(AssessmentNotEligibleException.class, () ->
                eligibilityService.checkEligibleForAssignment(TEMPLATE_ID, APPLICATION_ID, RECRUITER_ID, false));
        assertTrue(ex.getMessage().contains("SHORTLISTED"));
        verify(assignmentRepository, never()).save(any());
    }

    @Test
    void atsScanNotYetCompletedIsRejectedEvenIfSomehowShortlisted() {
        // Defense in depth: SHORTLISTED requires UNDER_REVIEW first in application-service's own
        // state machine, so this exact combination shouldn't occur in practice — but the gate
        // must not silently trust `status` alone if `atsStatus` still reports PENDING.
        ApplicationValidationResponse app = shortlistedApplication();
        app.setAtsStatus("PENDING");
        when(applicationServiceClient.getApplication(APPLICATION_ID)).thenReturn(app);
        when(jobServiceClient.getJob(JOB_ID)).thenReturn(ownedJob(RECRUITER_ID));

        assertThrows(AssessmentNotEligibleException.class, () ->
                eligibilityService.checkEligibleForAssignment(TEMPLATE_ID, APPLICATION_ID, RECRUITER_ID, false));
    }

    @Test
    void recruiterCannotAssignAnotherRecruitersTemplate() {
        AccessDeniedException ex = assertThrows(AccessDeniedException.class, () ->
                eligibilityService.checkEligibleForAssignment(TEMPLATE_ID, APPLICATION_ID, OTHER_RECRUITER_ID, false));
        assertTrue(ex.getMessage().toLowerCase().contains("permission"));
        verifyNoInteractions(applicationServiceClient);
    }

    @Test
    void recruiterCannotAssignForAJobTheyDoNotOwn_evenWithAnOwnedTemplate() {
        // The template belongs to RECRUITER_ID, but the underlying job belongs to someone else —
        // e.g. a stale/borrowed applicationId. Both ownership checks must hold independently.
        when(applicationServiceClient.getApplication(APPLICATION_ID)).thenReturn(shortlistedApplication());
        when(jobServiceClient.getJob(JOB_ID)).thenReturn(ownedJob(OTHER_RECRUITER_ID));

        assertThrows(AccessDeniedException.class, () ->
                eligibilityService.checkEligibleForAssignment(TEMPLATE_ID, APPLICATION_ID, RECRUITER_ID, false));
    }

    @Test
    void adminBypassesOwnershipChecksButNotAtsEligibility() {
        AssessmentTemplate someoneElsesTemplate = AssessmentTemplate.builder()
                .templateId(TEMPLATE_ID).recruiterId(OTHER_RECRUITER_ID).status(AssessmentTemplateStatus.PUBLISHED).build();
        when(templateRepository.findByTemplateId(TEMPLATE_ID)).thenReturn(Optional.of(someoneElsesTemplate));

        ApplicationValidationResponse notShortlisted = shortlistedApplication();
        notShortlisted.setStatus("SUBMITTED");
        when(applicationServiceClient.getApplication(APPLICATION_ID)).thenReturn(notShortlisted);

        // ADMIN skips the ownership check (no jobServiceClient call happens at all for the
        // ownership gate) but still must be rejected on the ATS-eligibility condition.
        assertThrows(AssessmentNotEligibleException.class, () ->
                eligibilityService.checkEligibleForAssignment(TEMPLATE_ID, APPLICATION_ID, "admin-1", true));
        verify(jobServiceClient, never()).getJob(anyString());
    }

    @Test
    void draftTemplateCannotBeAssigned() {
        AssessmentTemplate draft = AssessmentTemplate.builder()
                .templateId(TEMPLATE_ID).recruiterId(RECRUITER_ID).status(AssessmentTemplateStatus.DRAFT).build();
        when(templateRepository.findByTemplateId(TEMPLATE_ID)).thenReturn(Optional.of(draft));

        assertThrows(AssessmentNotEligibleException.class, () ->
                eligibilityService.checkEligibleForAssignment(TEMPLATE_ID, APPLICATION_ID, RECRUITER_ID, false));
        verifyNoInteractions(applicationServiceClient);
    }

    @Test
    void archivedTemplateCannotBeAssigned() {
        AssessmentTemplate archived = AssessmentTemplate.builder()
                .templateId(TEMPLATE_ID).recruiterId(RECRUITER_ID).status(AssessmentTemplateStatus.ARCHIVED).build();
        when(templateRepository.findByTemplateId(TEMPLATE_ID)).thenReturn(Optional.of(archived));

        assertThrows(AssessmentNotEligibleException.class, () ->
                eligibilityService.checkEligibleForAssignment(TEMPLATE_ID, APPLICATION_ID, RECRUITER_ID, false));
    }

    @Test
    void unknownTemplateIs404NotFound() {
        when(templateRepository.findByTemplateId("does-not-exist")).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () ->
                eligibilityService.checkEligibleForAssignment("does-not-exist", APPLICATION_ID, RECRUITER_ID, false));
    }

    @Test
    void unknownApplicationBubblesUpAs404() {
        when(applicationServiceClient.getApplication(APPLICATION_ID))
                .thenThrow(new ResourceNotFoundException("Application not found with id: " + APPLICATION_ID));

        assertThrows(ResourceNotFoundException.class, () ->
                eligibilityService.checkEligibleForAssignment(TEMPLATE_ID, APPLICATION_ID, RECRUITER_ID, false));
    }

    @Test
    void duplicateActiveAssignmentIsRejected() {
        when(applicationServiceClient.getApplication(APPLICATION_ID)).thenReturn(shortlistedApplication());
        when(jobServiceClient.getJob(JOB_ID)).thenReturn(ownedJob(RECRUITER_ID));

        AssessmentAssignment existingActive = AssessmentAssignment.builder()
                .assignmentId("existing-1").templateId(TEMPLATE_ID).candidateId(CANDIDATE_ID)
                .status(AssignmentStatus.IN_PROGRESS).build();
        when(assignmentRepository.findByTemplateIdAndCandidateIdAndStatusNotIn(eq(TEMPLATE_ID), eq(CANDIDATE_ID), anyList()))
                .thenReturn(List.of(existingActive));

        AssessmentNotEligibleException ex = assertThrows(AssessmentNotEligibleException.class, () ->
                eligibilityService.checkEligibleForAssignment(TEMPLATE_ID, APPLICATION_ID, RECRUITER_ID, false));
        assertTrue(ex.getMessage().toLowerCase().contains("already has an active assignment"));
    }

    @Test
    void aPriorCancelledAssignmentDoesNotBlockReAssignment() {
        // A CANCELLED assignment is terminal — it must never permanently lock a candidate out of
        // ever being assigned this template again (see AssessmentAssignment's Javadoc on why
        // there's no static unique index here).
        when(applicationServiceClient.getApplication(APPLICATION_ID)).thenReturn(shortlistedApplication());
        when(jobServiceClient.getJob(JOB_ID)).thenReturn(ownedJob(RECRUITER_ID));
        when(assignmentRepository.findByTemplateIdAndCandidateIdAndStatusNotIn(eq(TEMPLATE_ID), eq(CANDIDATE_ID), anyList()))
                .thenReturn(List.of()); // repository query itself already excludes CANCELLED/EXPIRED/EVALUATED

        assertDoesNotThrow(() ->
                eligibilityService.checkEligibleForAssignment(TEMPLATE_ID, APPLICATION_ID, RECRUITER_ID, false));
    }
}
