package com.snaphirepro.interview.dto;

import com.snaphirepro.interview.entity.InterviewFeedback;
import com.snaphirepro.interview.entity.InterviewLocationType;
import com.snaphirepro.interview.entity.InterviewParticipant;
import com.snaphirepro.interview.entity.InterviewRoundType;
import com.snaphirepro.interview.entity.InterviewStatus;
import com.snaphirepro.interview.entity.InterviewStatusHistory;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;

@Data
@Builder
public class InterviewResponse {
    private String interviewId;
    private String applicationId;
    private String jobId;
    private String candidateId;
    private Integer roundNumber;
    private InterviewRoundType roundType;
    private String title;
    private String description;
    private Instant scheduledStart;
    private Instant scheduledEnd;
    private String timezone;
    private InterviewStatus status;
    private InterviewLocationType locationType;
    private String location;
    private String meetingUrl;
    private List<InterviewParticipant> participants;
    
    // Only exposed to Recruiters/Admins, or specific Interviewers. Never to Candidates.
    private List<InterviewStatusHistory> statusHistory;
    private List<InterviewFeedback> feedback;
    
    private String createdBy;
    private Instant createdAt;
    private Instant updatedAt;
    private Instant cancelledAt;
    private Instant completedAt;
}
