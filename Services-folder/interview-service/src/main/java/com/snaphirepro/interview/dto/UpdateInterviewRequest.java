package com.snaphirepro.interview.dto;

import com.snaphirepro.interview.entity.InterviewLocationType;
import com.snaphirepro.interview.entity.InterviewRoundType;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.Instant;
import java.util.List;

@Data
public class UpdateInterviewRequest {

    private InterviewRoundType roundType;
    private String title;
    private String description;
    
    @Future(message = "Scheduled start time must be in the future")
    private Instant scheduledStart;

    @Future(message = "Scheduled end time must be in the future")
    private Instant scheduledEnd;

    private String timezone;
    private InterviewLocationType locationType;
    private String location;
    private String meetingUrl;

    private List<CreateInterviewRequest.ParticipantDto> participants;
}
