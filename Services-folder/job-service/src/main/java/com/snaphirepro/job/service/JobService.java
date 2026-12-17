package com.snaphirepro.job.service;

import com.snaphirepro.job.dto.CreateJobRequest;
import com.snaphirepro.job.dto.JobResponse;
import com.snaphirepro.job.dto.PageResponse;
import com.snaphirepro.job.entity.Job;
import com.snaphirepro.job.entity.JobStatus;
import com.snaphirepro.job.exception.ResourceNotFoundException;
import com.snaphirepro.job.repository.JobRepository;
import com.snaphirepro.job.service.parser.QualificationExtractor;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class JobService {

    private final JobRepository jobRepository;
    private final JobMapper jobMapper;
    private final QualificationExtractor qualificationExtractor;

    public JobResponse createJob(String recruiterId, CreateJobRequest request) {
        validateExperience(request.getExperienceMin(), request.getExperienceMax());
        validateSalary(request.getSalaryMin(), request.getSalaryMax());

        List<String> qualifications = request.getQualifications();
        QualificationExtractor.QualificationSignals signals = qualificationExtractor.extract(qualifications);

        Job job = Job.builder()
                .jobId(UUID.randomUUID().toString())
                .recruiterId(recruiterId)
                .title(request.getTitle())
                .description(request.getDescription())
                .companyName(request.getCompanyName())
                .employmentType(request.getEmploymentType())
                .workMode(request.getWorkMode())
                .location(request.getLocation())
                .experienceMin(request.getExperienceMin())
                .experienceMax(request.getExperienceMax())
                .salaryMin(request.getSalaryMin())
                .salaryMax(request.getSalaryMax())
                .currency(request.getCurrency())
                .skills(normalizeList(request.getSkills()))
                .preferredSkills(normalizeList(request.getPreferredSkills()))
                .responsibilities(request.getResponsibilities())
                .qualifications(qualifications)
                .requiredDegrees(signals.degrees())
                .requiredBranches(signals.branches())
                .status(JobStatus.DRAFT)
                .applicationDeadline(request.getApplicationDeadline())
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build();
                
        job = jobRepository.save(job);
        log.info("Created job: {} by recruiter: {}", job.getJobId(), recruiterId);
        return jobMapper.toResponse(job, true);
    }

    public JobResponse updateJob(String jobId, String recruiterId, boolean isAdmin, CreateJobRequest request) {
        Job job = getJobEntity(jobId);
        
        if (!isAdmin && !job.getRecruiterId().equals(recruiterId)) {
            throw new AccessDeniedException("You do not have permission to modify this job");
        }
        
        validateExperience(request.getExperienceMin(), request.getExperienceMax());
        validateSalary(request.getSalaryMin(), request.getSalaryMax());
        
        job.setTitle(request.getTitle());
        job.setDescription(request.getDescription());
        job.setCompanyName(request.getCompanyName());
        job.setEmploymentType(request.getEmploymentType());
        job.setWorkMode(request.getWorkMode());
        job.setLocation(request.getLocation());
        job.setExperienceMin(request.getExperienceMin());
        job.setExperienceMax(request.getExperienceMax());
        job.setSalaryMin(request.getSalaryMin());
        job.setSalaryMax(request.getSalaryMax());
        job.setCurrency(request.getCurrency());
        job.setSkills(normalizeList(request.getSkills()));
        job.setPreferredSkills(normalizeList(request.getPreferredSkills()));
        job.setResponsibilities(request.getResponsibilities());
        job.setQualifications(request.getQualifications());

        QualificationExtractor.QualificationSignals signals = qualificationExtractor.extract(request.getQualifications());
        job.setRequiredDegrees(signals.degrees());
        job.setRequiredBranches(signals.branches());

        job.setApplicationDeadline(request.getApplicationDeadline());
        
        job.setUpdatedAt(Instant.now());
        
        job = jobRepository.save(job);
        log.info("Updated job: {}", jobId);
        return jobMapper.toResponse(job, true);
    }

    public JobResponse getJob(String jobId, String currentUserId, boolean isAdmin) {
        Job job = getJobEntity(jobId);
        
        boolean isOwner = currentUserId != null && currentUserId.equals(job.getRecruiterId());
        
        if (job.getStatus() == JobStatus.PUBLISHED) {
            // Public discovery: recruiterId stays hidden from everyone except the owner and admins,
            // who need it to prove ownership (e.g. application-service authorising the applicant list)
            return jobMapper.toResponse(job, isOwner || isAdmin);
        }
        
        // Private discovery requires ownership or admin
        if (!isAdmin && !isOwner) {
            throw new ResourceNotFoundException("Job not found"); // Prevents enumeration
        }
        
        return jobMapper.toResponse(job, true);
    }
    
    public PageResponse<JobResponse> getMyJobs(String recruiterId, JobStatus status, Pageable pageable) {
        Page<Job> page;
        if (status != null) {
            page = jobRepository.findByRecruiterIdAndStatus(recruiterId, status, pageable);
        } else {
            page = jobRepository.findByRecruiterId(recruiterId, pageable);
        }
        
        return PageResponse.<JobResponse>builder()
                .content(page.getContent().stream().map(j -> jobMapper.toResponse(j, true)).collect(Collectors.toList()))
                .page(page.getNumber())
                .size(page.getSize())
                .totalElements(page.getTotalElements())
                .totalPages(page.getTotalPages())
                .build();
    }

    public Job getJobEntity(String jobId) {
        return jobRepository.findByJobId(jobId)
                .or(() -> jobRepository.findById(jobId))
                .orElseThrow(() -> new ResourceNotFoundException("Job not found with id: " + jobId));
    }
    
    private void validateExperience(Integer min, Integer max) {
        if (min != null && max != null && max < min) {
            throw new IllegalArgumentException("Experience max cannot be less than experience min");
        }
    }
    
    private void validateSalary(Integer min, Integer max) {
        if (min != null && max != null && max < min) {
            throw new IllegalArgumentException("Salary max cannot be less than salary min");
        }
    }
    
    private List<String> normalizeList(List<String> input) {
        if (input == null) return null;
        return input.stream()
                .filter(s -> s != null && !s.trim().isEmpty())
                .map(String::trim)
                // Using exact casing for now, but frontend/search will be case insensitive. 
                // Alternatively, could lowercase them all here. For now just trim and distinct.
                .distinct()
                .collect(Collectors.toList());
    }
}
