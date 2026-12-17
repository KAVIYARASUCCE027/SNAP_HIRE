package com.snaphirepro.interview.service;

import com.snaphirepro.interview.dto.InterviewResponse;
import com.snaphirepro.interview.entity.Interview;
import com.snaphirepro.interview.entity.ParticipantRole;
import org.springframework.stereotype.Component;

@Component
public class InterviewMapper {

    public InterviewResponse toResponse(Interview interview, boolean includeInternalData) {
        return InterviewResponse.builder()
                .interviewId(interview.getInterviewId())
                .applicationId(interview.getApplicationId())
                .jobId(interview.getJobId())
                .candidateId(interview.getCandidateId())
                .roundNumber(interview.getRoundNumber())
                .roundType(interview.getRoundType())
                .title(interview.getTitle())
                .description(interview.getDescription())
                .scheduledStart(interview.getScheduledStart())
                .scheduledEnd(interview.getScheduledEnd())
                .timezone(interview.getTimezone())
                .status(interview.getStatus())
                .locationType(interview.getLocationType())
                .location(interview.getLocation())
                .meetingUrl(interview.getMeetingUrl())
                .participants(interview.getParticipants())
                // Internal data
                .statusHistory(includeInternalData ? interview.getStatusHistory() : null)
                .feedback(includeInternalData ? interview.getFeedback() : null)
                .createdBy(interview.getCreatedBy())
                .createdAt(interview.getCreatedAt())
                .updatedAt(interview.getUpdatedAt())
                .cancelledAt(interview.getCancelledAt())
                .completedAt(interview.getCompletedAt())
                .build();
    }
}
