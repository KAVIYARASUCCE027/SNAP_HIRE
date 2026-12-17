package com.snaphirepro.interview.entity;

import lombok.Builder;
import lombok.Data;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Data
@Builder
@Document(collection = "interviews")
@CompoundIndexes({
    @CompoundIndex(name = "app_round_unique_idx", def = "{'applicationId': 1, 'roundNumber': 1}", unique = true)
})
public class Interview {

    @Id
    private String id;

    @Indexed(unique = true)
    private String interviewId;

    @Indexed
    private String applicationId;

    @Indexed
    private String jobId;

    @Indexed
    private String candidateId;

    private Integer roundNumber;
    
    private InterviewRoundType roundType;
    
    private String title;
    
    private String description;

    @Indexed
    private Instant scheduledStart;
    
    private Instant scheduledEnd;
    
    private String timezone;

    @Indexed
    private InterviewStatus status;
    
    private InterviewLocationType locationType;
    
    private String location;
    
    private String meetingUrl;

    @Builder.Default
    private List<InterviewParticipant> participants = new ArrayList<>();

    @Builder.Default
    private List<InterviewStatusHistory> statusHistory = new ArrayList<>();
    
    @Builder.Default
    private List<InterviewFeedback> feedback = new ArrayList<>();

    private String createdBy;

    @CreatedDate
    private Instant createdAt;

    @LastModifiedDate
    private Instant updatedAt;

    private Instant cancelledAt;
    
    private Instant completedAt;
}
