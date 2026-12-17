package com.snaphirepro.interview.dto;

import com.snaphirepro.interview.entity.InterviewLocationType;
import com.snaphirepro.interview.entity.InterviewRoundType;
import com.snaphirepro.interview.entity.ParticipantRole;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.Instant;
import java.util.List;

@Data
public class CreateInterviewRequest {

    @NotBlank(message = "Application ID is required")
    private String applicationId;

    @NotNull(message = "Round number is required")
    @Min(value = 1, message = "Round number must be at least 1")
    private Integer roundNumber;

    @NotNull(message = "Round type is required")
    private InterviewRoundType roundType;

    @NotBlank(message = "Title is required")
    private String title;

    private String description;

    @NotNull(message = "Scheduled start time is required")
    @Future(message = "Scheduled start time must be in the future")
    private Instant scheduledStart;

    @NotNull(message = "Scheduled end time is required")
    @Future(message = "Scheduled end time must be in the future")
    private Instant scheduledEnd;

    @NotBlank(message = "Timezone is required")
    private String timezone;

    @NotNull(message = "Location type is required")
    private InterviewLocationType locationType;

    private String location;

    private String meetingUrl;

    @NotEmpty(message = "Participants list cannot be empty")
    private List<ParticipantDto> participants;

    @Data
    public static class ParticipantDto {
        @NotBlank(message = "User ID is required")
        private String userId;

        @NotNull(message = "Role is required")
        private ParticipantRole role;
    }
}
