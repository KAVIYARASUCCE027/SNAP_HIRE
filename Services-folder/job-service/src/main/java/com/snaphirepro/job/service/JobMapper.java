package com.snaphirepro.job.service;

import com.snaphirepro.job.dto.JobResponse;
import com.snaphirepro.job.entity.Job;
import org.springframework.stereotype.Component;

import java.util.stream.Collectors;

@Component
public class JobMapper {

    public JobResponse toResponse(Job job, boolean includeRecruiterId) {
        return JobResponse.builder()
                .jobId(job.getJobId())
                .recruiterId(includeRecruiterId ? job.getRecruiterId() : null)
                .title(job.getTitle())
                .description(job.getDescription())
                .companyName(job.getCompanyName())
                .employmentType(job.getEmploymentType())
                .workMode(job.getWorkMode())
                .location(job.getLocation())
                .experienceMin(job.getExperienceMin())
                .experienceMax(job.getExperienceMax())
                .salaryMin(job.getSalaryMin())
                .salaryMax(job.getSalaryMax())
                .currency(job.getCurrency())
                .skills(job.getSkills())
                .preferredSkills(job.getPreferredSkills())
                .responsibilities(job.getResponsibilities())
                .qualifications(job.getQualifications())
                .requiredDegrees(job.getRequiredDegrees())
                .requiredBranches(job.getRequiredBranches())
                .status(job.getStatus())
                .applicationDeadline(job.getApplicationDeadline())
                .createdAt(job.getCreatedAt())
                .updatedAt(job.getUpdatedAt())
                .publishedAt(job.getPublishedAt())
                .closedAt(job.getClosedAt())
                .build();
    }
}
