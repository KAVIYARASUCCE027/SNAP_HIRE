package com.snaphirepro.candidate.dto;

import lombok.Builder;
import lombok.Data;

import java.util.List;

@Data
@Builder
public class ProfileCompletenessResponse {
    private int percentage;
    private List<String> missingSections;
}
