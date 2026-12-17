package com.snaphirepro.application.service;

import com.snaphirepro.application.client.dto.CandidateSummary;
import com.snaphirepro.application.client.dto.JobValidationResponse;
import com.snaphirepro.application.dto.ApplicationResponse;
import com.snaphirepro.application.entity.Application;
import org.springframework.stereotype.Component;

@Component
public class ApplicationMapper {

    public ApplicationResponse toResponse(Application application, boolean isRecruiterOrAdmin) {
        return toResponse(application, isRecruiterOrAdmin, null, null);
    }

    /**
     * @param candidate identity of the applicant, attached only for recruiter/admin views; may be null
     *                  when the candidate has no profile yet or user-service could not be reached
     * @param job       the posting applied to, used to label the row; may be null
     */
    public ApplicationResponse toResponse(Application application, boolean isRecruiterOrAdmin,
                                          CandidateSummary candidate, JobValidationResponse job) {
        ApplicationResponse.ApplicationResponseBuilder builder = ApplicationResponse.builder()
                .applicationId(application.getApplicationId())
                .jobId(application.getJobId())
                // Generally Candidate already knows their ID, but Recruiter needs it to know who applied
                .candidateId(isRecruiterOrAdmin ? application.getCandidateId() : null)
                .resumeId(application.getResumeId())
                .status(application.getStatus())
                .coverLetter(application.getCoverLetter())
                .source(application.getSource())
                .statusHistory(isRecruiterOrAdmin ? application.getStatusHistory() : null)
                .createdAt(application.getCreatedAt())
                .updatedAt(application.getUpdatedAt())
                .submittedAt(application.getSubmittedAt())
                .withdrawnAt(application.getWithdrawnAt())
                .rejectedAt(application.getRejectedAt())
                .shortlistedAt(application.getShortlistedAt());

        if (isRecruiterOrAdmin && candidate != null) {
            builder.candidateName(candidate.getName())
                    .candidateEmail(candidate.getEmail())
                    .candidatePhone(candidate.getPhone())
                    .candidateLocation(candidate.getLocation())
                    .candidateProfileImageUrl(candidate.getProfileImageUrl());
        }

        if (job != null) {
            builder.jobTitle(job.getTitle())
                    .companyName(job.getCompanyName());
        }

        if (isRecruiterOrAdmin) {
            // Ranking/screening data a candidate must never see (they know their own resume and
            // application already; the ATS's internal read on it is a recruiter-facing signal).
            builder.atsStatus(application.getAtsStatus())
                    .atsScore(application.getAtsScore())
                    .atsCategory(application.getAtsCategory())
                    .atsScoredAt(application.getAtsScoredAt());
        }

        return builder.build();
    }
}
