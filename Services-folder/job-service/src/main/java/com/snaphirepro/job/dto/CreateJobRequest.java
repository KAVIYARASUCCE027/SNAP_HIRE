package com.snaphirepro.job.dto;

import com.snaphirepro.job.entity.EmploymentType;
import com.snaphirepro.job.entity.WorkMode;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.time.Instant;
import java.util.List;

@Data
public class CreateJobRequest {
    
    @NotBlank(message = "Title is required")
    @Size(max = 100)
    private String title;
    
    @NotBlank(message = "Description is required")
    private String description;
    
    @NotBlank(message = "Company name is required")
    @Size(max = 100)
    private String companyName;
    
    @NotNull(message = "Employment type is required")
    private EmploymentType employmentType;
    
    @NotNull(message = "Work mode is required")
    private WorkMode workMode;
    
    @NotBlank(message = "Location is required")
    private String location;
    
    @Min(value = 0, message = "Experience min cannot be negative")
    private Integer experienceMin;
    
    @Min(value = 0, message = "Experience max cannot be negative")
    private Integer experienceMax;
    
    @Min(value = 0, message = "Salary min cannot be negative")
    private Integer salaryMin;
    
    @Min(value = 0, message = "Salary max cannot be negative")
    private Integer salaryMax;
    
    private String currency;
    
    private List<String> skills;
    private List<String> preferredSkills;
    private List<String> responsibilities;
    private List<String> qualifications;
    
    private Instant applicationDeadline;
}
