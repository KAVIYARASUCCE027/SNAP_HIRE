package com.snaphirepro.job.repository;

import com.snaphirepro.job.entity.Job;
import com.snaphirepro.job.entity.JobStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface JobRepository extends MongoRepository<Job, String> {
    Optional<Job> findByJobId(String jobId);
    
    // For /mine endpoint
    Page<Job> findByRecruiterId(String recruiterId, Pageable pageable);
    Page<Job> findByRecruiterIdAndStatus(String recruiterId, JobStatus status, Pageable pageable);
    
    // Existence checks
    boolean existsByJobId(String jobId);
}
