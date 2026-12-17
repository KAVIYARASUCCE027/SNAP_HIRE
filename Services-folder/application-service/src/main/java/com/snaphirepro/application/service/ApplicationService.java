package com.snaphirepro.application.service;

import com.snaphirepro.application.client.JobServiceClient;
import com.snaphirepro.application.client.UserServiceClient;
import com.snaphirepro.application.client.dto.CandidateSummary;
import com.snaphirepro.application.client.dto.JobValidationResponse;
import com.snaphirepro.application.dto.ApplicationResponse;
import com.snaphirepro.application.dto.CreateApplicationRequest;
import com.snaphirepro.application.dto.PageResponse;
import com.snaphirepro.application.entity.Application;
import com.snaphirepro.application.entity.ApplicationStatus;
import com.snaphirepro.application.entity.ApplicationStatusHistory;
import com.snaphirepro.application.entity.AtsStatus;
import com.snaphirepro.application.exception.DuplicateApplicationException;
import com.snaphirepro.application.exception.JobApplicationClosedException;
import com.snaphirepro.application.exception.ResourceNotFoundException;
import com.snaphirepro.application.repository.ApplicationRepository;
import com.snaphirepro.application.outbox.OutboxEventFactory;
import org.springframework.transaction.annotation.Transactional;
import org.slf4j.MDC;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class ApplicationService {

    private final ApplicationRepository applicationRepository;
    private final JobServiceClient jobServiceClient;
    private final UserServiceClient userServiceClient;
    private final ApplicationMapper applicationMapper;
    private final OutboxEventFactory outboxEventFactory;

    @Transactional
    public ApplicationResponse createApplication(String candidateId, CreateApplicationRequest request) {

        // Check for duplicate locally before network call (fast-fail)
        if (applicationRepository.existsByJobIdAndCandidateId(request.getJobId(), candidateId)) {
            throw new DuplicateApplicationException("You have already applied for this job");
        }

        // Validate Job constraints synchronously via internal API
        JobValidationResponse job = jobServiceClient.getJob(request.getJobId());

        if (!"PUBLISHED".equals(job.getStatus())) {
            throw new JobApplicationClosedException("Job is not accepting applications");
        }

        if (job.getApplicationDeadline() != null && job.getApplicationDeadline().isBefore(Instant.now())) {
            throw new JobApplicationClosedException("Application deadline has passed");
        }

        // Who to tell about the new applicant. The candidate's token sees neither the job's owner
        // nor the candidate summary, so both lookups run as this service; they are best-effort and
        // done before the save so the window between saving and writing the outbox event stays short.
        String recruiterId = job.getRecruiterId() != null
                ? job.getRecruiterId()
                : jobServiceClient.findRecruiterId(request.getJobId());
        String candidateName = recruiterId != null ? userServiceClient.findCandidateName(candidateId) : null;

        // A candidate can submit without picking a resume (resumeId isn't @NotBlank on the
        // request) — there's nothing for the ATS pipeline to score in that case, so it's marked
        // NO_RESUME up front rather than silently sitting in PENDING forever.
        boolean hasResume = request.getResumeId() != null && !request.getResumeId().isBlank();

        Application application = Application.builder()
                .applicationId(UUID.randomUUID().toString())
                .jobId(request.getJobId())
                .candidateId(candidateId)
                .resumeId(request.getResumeId())
                .status(ApplicationStatus.SUBMITTED)
                .coverLetter(request.getCoverLetter())
                .source(request.getSource())
                .atsStatus(hasResume ? AtsStatus.PENDING : AtsStatus.NO_RESUME)
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .submittedAt(Instant.now())
                .build();

        // Initialize status history
        application.getStatusHistory().add(ApplicationStatusHistory.builder()
                .from(null)
                .to(ApplicationStatus.SUBMITTED)
                .changedBy(candidateId)
                .changedAt(Instant.now())
                .build());

        // Note: MongoDB duplicate key index catches race condition duplicates here
        application = applicationRepository.save(application);

        // Create Outbox event
        String correlationId = MDC.get("X-Correlation-ID") != null ? MDC.get("X-Correlation-ID") : UUID.randomUUID().toString();
        outboxEventFactory.saveApplicationSubmittedEvent(application, job.getTitle(), recruiterId, candidateName,
                correlationId, candidateId);

        log.info("Application {} created by candidate {} for job {}", application.getApplicationId(), candidateId, request.getJobId());

        return applicationMapper.toResponse(application, false, null, job);
    }

    public ApplicationResponse getApplication(String applicationId, String userId, boolean isAdmin, boolean isCandidate) {
        Application application = applicationRepository.findByApplicationId(applicationId)
                .orElseThrow(() -> new ResourceNotFoundException("Application not found"));

        if (isAdmin) {
            return applicationMapper.toResponse(application, true,
                    userServiceClient.getCandidateSummary(application.getCandidateId()), null);
        }

        if (isCandidate) {
            if (!application.getCandidateId().equals(userId)) {
                throw new ResourceNotFoundException("Application not found"); // IDOR prevention
            }
            return applicationMapper.toResponse(application, false);
        }

        // Recruiter flow - check job ownership. job-service only returns recruiterId to the
        // owner, so a null here means the caller does not own the posting.
        JobValidationResponse job = jobServiceClient.getJob(application.getJobId());
        if (!userId.equals(job.getRecruiterId())) {
            throw new ResourceNotFoundException("Application not found"); // IDOR prevention
        }

        return applicationMapper.toResponse(application, true,
                userServiceClient.getCandidateSummary(application.getCandidateId()), job);
    }

    public PageResponse<ApplicationResponse> getCandidateApplications(String candidateId, Pageable pageable) {
        Page<Application> page = applicationRepository.findByCandidateId(candidateId, pageable);
        List<ApplicationResponse> responses = page.getContent().stream()
                .map(a -> applicationMapper.toResponse(a, false))
                .collect(Collectors.toList());

        return buildPageResponse(responses, page);
    }

    public PageResponse<ApplicationResponse> getJobApplications(String jobId, String recruiterId, boolean isAdmin, ApplicationStatus status, Pageable pageable) {

        Map<String, JobValidationResponse> jobsById = new HashMap<>();

        if (!isAdmin) {
            JobValidationResponse job = jobServiceClient.getJob(jobId);
            if (!recruiterId.equals(job.getRecruiterId())) {
                throw new AccessDeniedException("You do not have permission to view applications for this job");
            }
            jobsById.put(jobId, job);
        }

        Page<Application> page;
        if (status != null) {
            page = applicationRepository.findByJobIdAndStatus(jobId, status, pageable);
        } else {
            page = applicationRepository.findByJobId(jobId, pageable);
        }

        return buildPageResponse(enrich(page.getContent(), jobsById), page);
    }

    /**
     * Every application against every job the recruiter owns, newest first. This is the
     * applicant inbox behind the recruiter's Applications screen, so a candidate applying
     * to any of their postings shows up in one list.
     */
    public PageResponse<ApplicationResponse> getRecruiterApplications(String recruiterId, ApplicationStatus status, Pageable pageable) {

        Map<String, JobValidationResponse> jobsById = jobServiceClient.getMyJobs().stream()
                .filter(j -> j.getJobId() != null)
                .collect(Collectors.toMap(JobValidationResponse::getJobId, Function.identity(), (a, b) -> a));

        if (jobsById.isEmpty()) {
            return buildEmptyPageResponse(pageable);
        }

        Page<Application> page;
        if (status != null) {
            page = applicationRepository.findByJobIdInAndStatus(jobsById.keySet(), status, pageable);
        } else {
            page = applicationRepository.findByJobIdIn(jobsById.keySet(), pageable);
        }

        log.debug("Recruiter {} has {} applications across {} jobs", recruiterId, page.getTotalElements(), jobsById.size());

        return buildPageResponse(enrich(page.getContent(), jobsById), page);
    }

    public Application getApplicationEntity(String applicationId) {
        return applicationRepository.findByApplicationId(applicationId)
                .orElseThrow(() -> new ResourceNotFoundException("Application not found with id: " + applicationId));
    }

    public void saveApplication(Application application) {
        applicationRepository.save(application);
    }

    /**
     * Applies ats-service's scoring result as a plain field update — deliberately NOT a call
     * through {@link com.snaphirepro.application.service.ApplicationLifecycleService}'s state
     * machine, since ATS scoring must never gate or replace a recruiter-driven status transition
     * (see AtsStatus's doc comment). Idempotent: this is the first event this service has ever
     * consumed from a queue, so it must tolerate RabbitMQ's at-least-once redelivery without
     * double-applying — a no-op once already SCORED or FAILED.
     */
    @Transactional
    public void applyAtsResult(String applicationId, AtsStatus status, Integer score, String category) {
        Application application = applicationRepository.findByApplicationId(applicationId).orElse(null);
        if (application == null) {
            log.warn("Received ATS result for unknown applicationId {}", applicationId);
            return;
        }
        if (application.getAtsStatus() == AtsStatus.SCORED || application.getAtsStatus() == AtsStatus.FAILED) {
            log.debug("Application {} already has a terminal ATS status ({}) — ignoring redelivered result",
                    applicationId, application.getAtsStatus());
            return;
        }

        application.setAtsStatus(status);
        application.setAtsScore(score);
        application.setAtsCategory(category);
        application.setAtsScoredAt(Instant.now());
        applicationRepository.save(application);

        log.info("Application {} ATS result applied: {} ({}, {})", applicationId, status, score, category);
    }

    /** Attaches applicant identity and the job label to a page of recruiter-visible applications. */
    private List<ApplicationResponse> enrich(List<Application> applications, Map<String, JobValidationResponse> jobsById) {
        if (applications.isEmpty()) {
            return Collections.emptyList();
        }

        List<String> candidateIds = applications.stream()
                .map(Application::getCandidateId)
                .collect(Collectors.toList());

        Map<String, CandidateSummary> candidates = userServiceClient.getCandidateSummaries(candidateIds);

        return applications.stream()
                .map(a -> applicationMapper.toResponse(a, true, candidates.get(a.getCandidateId()), jobsById.get(a.getJobId())))
                .collect(Collectors.toList());
    }

    private PageResponse<ApplicationResponse> buildEmptyPageResponse(Pageable pageable) {
        return PageResponse.<ApplicationResponse>builder()
                .content(Collections.emptyList())
                .page(pageable.getPageNumber())
                .size(pageable.getPageSize())
                .totalElements(0L)
                .totalPages(0)
                .build();
    }

    private <T> PageResponse<T> buildPageResponse(List<T> content, Page<?> page) {
        return PageResponse.<T>builder()
                .content(content)
                .page(page.getNumber())
                .size(page.getSize())
                .totalElements(page.getTotalElements())
                .totalPages(page.getTotalPages())
                .build();
    }
}
