package com.snaphirepro.interview.dto;

import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.Instant;

@Data
public class RescheduleInterviewRequest {

    @NotNull(message = "Scheduled start time is required")
    @Future(message = "Scheduled start time must be in the future")
    private Instant scheduledStart;

    @NotNull(message = "Scheduled end time is required")
    @Future(message = "Scheduled end time must be in the future")
    private Instant scheduledEnd;

    @NotBlank(message = "Timezone is required")
    private String timezone;
    
    private String reason;
}
