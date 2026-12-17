package com.snaphirepro.assessment.dto;

import lombok.Data;

@Data
public class StartAttemptRequest {
    /** The candidate accepted webcam proctoring and the exam rules. Required to create an attempt. */
    private boolean consentGiven;
}
