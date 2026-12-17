package com.snaphirepro.interview.entity;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class InterviewParticipant {
    private String userId;
    private ParticipantRole role;
}
