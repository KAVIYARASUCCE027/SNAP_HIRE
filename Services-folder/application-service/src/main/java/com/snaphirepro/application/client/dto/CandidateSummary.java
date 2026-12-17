package com.snaphirepro.application.client.dto;

import lombok.Builder;
import lombok.Data;

/**
 * Identity of the person behind an application, resolved from user-service.
 * Only ever attached to recruiter/admin views of an application.
 */
@Data
@Builder
public class CandidateSummary {
    private String candidateId;
    private String name;
    private String email;
    private String phone;
    private String location;
    private String profileImageUrl;
}
