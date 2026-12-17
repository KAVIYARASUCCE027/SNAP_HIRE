package com.snaphirepro.job.service;

import com.snaphirepro.job.dto.JobResponse;
import com.snaphirepro.job.entity.Job;
import com.snaphirepro.job.entity.JobStatus;
import com.snaphirepro.job.exception.InvalidJobStateException;
import com.snaphirepro.job.repository.JobRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.time.Instant;

@Slf4j
@Service
@RequiredArgsConstructor
public class JobLifecycleService {

    private final JobService jobService;
    private final JobRepository jobRepository;
    private final JobMapper jobMapper;
    private final JobEventPublisher jobEventPublisher;

    public JobResponse publishJob(String jobId, String recruiterId, boolean isAdmin) {
        Job job = getAuthorizedJob(jobId, recruiterId, isAdmin);
        
        if (job.getStatus() != JobStatus.DRAFT && job.getStatus() != JobStatus.PAUSED) {
            throw new InvalidJobStateException("Only DRAFT or PAUSED jobs can be published");
        }
        
        if (job.getApplicationDeadline() == null || job.getApplicationDeadline().isBefore(Instant.now())) {
            throw new InvalidJobStateException("Cannot publish a job with an invalid or expired application deadline");
        }
        
        job.setStatus(JobStatus.PUBLISHED);
        if (job.getPublishedAt() == null) {
            job.setPublishedAt(Instant.now());
        }
        job.setUpdatedAt(Instant.now());
        
        job = jobRepository.save(job);
        log.info("Job {} published by {}", jobId, recruiterId);

        // Broadcast the new job to all connected candidates via Socket.IO
        jobEventPublisher.publishJobPublishedEvent(job);

        return jobMapper.toResponse(job, true);
    }
    
    public JobResponse pauseJob(String jobId, String recruiterId, boolean isAdmin) {
        Job job = getAuthorizedJob(jobId, recruiterId, isAdmin);
        
        if (job.getStatus() != JobStatus.PUBLISHED) {
            throw new InvalidJobStateException("Only PUBLISHED jobs can be paused");
        }
        
        job.setStatus(JobStatus.PAUSED);
        job.setUpdatedAt(Instant.now());
        
        job = jobRepository.save(job);
        log.info("Job {} paused by {}", jobId, recruiterId);
        return jobMapper.toResponse(job, true);
    }

    public JobResponse closeJob(String jobId, String recruiterId, boolean isAdmin) {
        Job job = getAuthorizedJob(jobId, recruiterId, isAdmin);
        
        if (job.getStatus() != JobStatus.PUBLISHED && job.getStatus() != JobStatus.PAUSED) {
            throw new InvalidJobStateException("Only PUBLISHED or PAUSED jobs can be closed");
        }
        
        job.setStatus(JobStatus.CLOSED);
        job.setClosedAt(Instant.now());
        job.setUpdatedAt(Instant.now());
        
        job = jobRepository.save(job);
        log.info("Job {} closed by {}", jobId, recruiterId);
        return jobMapper.toResponse(job, true);
    }
    
    public JobResponse archiveJob(String jobId, String recruiterId, boolean isAdmin) {
        Job job = getAuthorizedJob(jobId, recruiterId, isAdmin);
        
        if (job.getStatus() != JobStatus.CLOSED) {
            throw new InvalidJobStateException("Only CLOSED jobs can be archived");
        }
        
        job.setStatus(JobStatus.ARCHIVED);
        job.setUpdatedAt(Instant.now());
        
        job = jobRepository.save(job);
        log.info("Job {} archived by {}", jobId, recruiterId);
        return jobMapper.toResponse(job, true);
    }
    
    private Job getAuthorizedJob(String jobId, String recruiterId, boolean isAdmin) {
        Job job = jobService.getJobEntity(jobId);
        if (!isAdmin && !job.getRecruiterId().equals(recruiterId)) {
            throw new AccessDeniedException("You do not have permission to manage this job's lifecycle");
        }
        return job;
    }
}
