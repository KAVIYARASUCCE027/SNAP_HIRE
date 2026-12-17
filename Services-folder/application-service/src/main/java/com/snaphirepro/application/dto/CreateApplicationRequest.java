package com.snaphirepro.application.dto;

import com.snaphirepro.application.entity.ApplicationSource;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class CreateApplicationRequest {
    
    @NotBlank(message = "Job ID is required")
    private String jobId;
    
    private String resumeId;
    
    @Size(max = 2000, message = "Cover letter cannot exceed 2000 characters")
    private String coverLetter;
    
    private ApplicationSource source = ApplicationSource.DIRECT;
}
