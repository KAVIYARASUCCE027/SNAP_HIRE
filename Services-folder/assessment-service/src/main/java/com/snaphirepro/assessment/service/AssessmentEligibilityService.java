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
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * THE authoritative eligibility gate. Every one of the six conditions in the spec's
 * ats_eligibility_rule is independently re-verified here against live data from
 * application-service/job-service — nothing about candidate identity, application status, ATS
 * outcome, or job ownership is ever taken from the caller's request body. A frontend that shows
 * the "wrong" candidate as assignable changes nothing about whether this method lets the
 * assignment through: this is the single source of truth, called from exactly one place
 * (AssessmentAssignmentService), so there is no second, divergent copy of this logic anywhere
 * else in the service to drift out of sync.
 *
 * Condition-by-condition mapping to the spec:
 *  1. "Candidate applied for the relevant job"      -> the application must exist at all (a 404
 *                                                       if applicationId is bogus or belongs to a
 *                                                       different tenant boundary this recruiter
 *                                                       can't see — same enumeration-prevention
 *                                                       shape every other cross-service lookup in
 *                                                       this codebase already uses).
 *  2. "ATS scan was completed"                       -> application.atsStatus reached ANY
 *                                                       terminal outcome (SCORED/FAILED/NO_RESUME),
 *                                                       not still PENDING.
 *  3. "ATS status is exactly SHORTLISTED"            -> application.status == SHORTLISTED — the
 *                                                       real, existing, recruiter-driven decision
 *                                                       (see ApplicationLifecycleService); there
 *                                                       is no literal AtsStatus.SHORTLISTED value
 *                                                       in this codebase (documented in the Phase
 *                                                       1 analysis as Assumption #1).
 *  4. "Candidate belongs to the correct organization" -> this platform has no multi-tenant model
 *                                                       (documented as Assumption #2); the
 *                                                       equivalent, existing check is "the caller
 *                                                       recruiter owns the job this application
 *                                                       belongs to", enforced below exactly like
 *                                                       ApplicationLifecycleService already does
 *                                                       for review/shortlist/reject/hire.
 *  5. "Has not exceeded allowed attempts"            -> not meaningful at assignment-CREATION
 *                                                       time (a fresh assignment always starts at
 *                                                       attemptsUsed=0); enforced instead at
 *                                                       attempt-START time in
 *                                                       AttemptLifecycleService (Phase 7, not yet
 *                                                       implemented) against the assignment's own
 *                                                       maxAttempts/attemptsUsed counters.
 *  6. "No invalid duplicate assignment"              -> no non-terminal (not
 *                                                       EXPIRED/CANCELLED/EVALUATED) assignment
 *                                                       already exists for this exact
 *                                                       template+candidate pair.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AssessmentEligibilityService {

    private static final List<AssignmentStatus> TERMINAL_ASSIGNMENT_STATUSES =
            List.of(AssignmentStatus.EXPIRED, AssignmentStatus.CANCELLED, AssignmentStatus.EVALUATED);

    private final AssessmentTemplateRepository templateRepository;
    private final AssessmentAssignmentRepository assignmentRepository;
    private final ApplicationServiceClient applicationServiceClient;
    private final JobServiceClient jobServiceClient;

    /**
     * @param templateId   the assessment template the recruiter wants to assign
     * @param applicationId the candidate's job application it should be assigned against
     * @param recruiterId  the authenticated caller's own id (never trusted for WHO they claim the
     *                     candidate/job to be — only used for the ownership comparisons below)
     * @param isAdmin      ADMIN bypasses ownership checks, exactly like every other lifecycle
     *                     method in this codebase (see ApplicationLifecycleService)
     * @return the validated template + application, ready for AssessmentAssignmentService to
     *         actually persist the assignment
     * @throws ResourceNotFoundException    template or application doesn't exist (404)
     * @throws AccessDeniedException        recruiter doesn't own the template, or doesn't own the
     *                                      job the application belongs to (403)
     * @throws AssessmentNotEligibleException any ATS-eligibility condition fails (409)
     */
    public EligibleAssignmentContext checkEligibleForAssignment(
            String templateId, String applicationId, String recruiterId, boolean isAdmin) {

        AssessmentTemplate template = templateRepository.findByTemplateId(templateId)
                .orElseThrow(() -> new ResourceNotFoundException("Assessment template not found: " + templateId));

        if (!isAdmin && !template.getRecruiterId().equals(recruiterId)) {
            throw new AccessDeniedException("You do not have permission to assign this assessment template");
        }

        if (template.getStatus() != AssessmentTemplateStatus.PUBLISHED) {
            throw new AssessmentNotEligibleException(
                    "Only PUBLISHED assessment templates can be assigned; this template is " + template.getStatus());
        }

        // Condition 1: the application must exist. ApplicationServiceClient already collapses a
        // 401/403 from application-service into this same ResourceNotFoundException, so a
        // recruiter probing applicationIds they can't see gets an identical 404 either way.
        ApplicationValidationResponse application = applicationServiceClient.getApplication(applicationId);

        // Condition 4 (this platform's equivalent of tenant isolation): recruiter must own the
        // job the application belongs to — independent of, and in addition to, owning the template.
        if (!isAdmin) {
            JobValidationResponse job = jobServiceClient.getJob(application.getJobId());
            if (job.getRecruiterId() == null || !job.getRecruiterId().equals(recruiterId)) {
                throw new AccessDeniedException("You do not have permission to manage this application");
            }
        }

        // Condition 2.
        if (!application.isAtsScanCompleted()) {
            throw new AssessmentNotEligibleException(
                    "The ATS scan for this application has not completed yet (atsStatus=" + application.getAtsStatus() + ")");
        }

        // Condition 3.
        if (!application.isShortlisted()) {
            throw new AssessmentNotEligibleException(
                    "Only SHORTLISTED candidates can be assigned an assessment; this application is " + application.getStatus());
        }

        // Condition 6.
        assertNoDuplicateActiveAssignment(templateId, application.getCandidateId());

        log.info("Eligibility confirmed: template={} application={} candidate={} assignedBy={}",
                templateId, applicationId, application.getCandidateId(), recruiterId);

        return EligibleAssignmentContext.builder().template(template).application(application).build();
    }

    private void assertNoDuplicateActiveAssignment(String templateId, String candidateId) {
        List<AssessmentAssignment> existing = assignmentRepository
                .findByTemplateIdAndCandidateIdAndStatusNotIn(templateId, candidateId, TERMINAL_ASSIGNMENT_STATUSES);
        if (!existing.isEmpty()) {
            throw new AssessmentNotEligibleException(
                    "This candidate already has an active assignment for this assessment template");
        }
    }
}
