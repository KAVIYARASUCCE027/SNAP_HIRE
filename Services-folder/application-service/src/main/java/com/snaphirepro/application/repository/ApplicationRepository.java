package com.snaphirepro.application.repository;

import com.snaphirepro.application.entity.Application;
import com.snaphirepro.application.entity.ApplicationStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.Optional;

@Repository
public interface ApplicationRepository extends MongoRepository<Application, String> {
    Optional<Application> findByApplicationId(String applicationId);
    
    Page<Application> findByCandidateId(String candidateId, Pageable pageable);
    
    Page<Application> findByJobId(String jobId, Pageable pageable);
    Page<Application> findByJobIdAndStatus(String jobId, ApplicationStatus status, Pageable pageable);
    
    // Recruiter-wide applicant list: every application against the jobs a recruiter owns
    Page<Application> findByJobIdIn(Collection<String> jobIds, Pageable pageable);
    Page<Application> findByJobIdInAndStatus(Collection<String> jobIds, ApplicationStatus status, Pageable pageable);
    
    boolean existsByJobIdAndCandidateId(String jobId, String candidateId);
}
