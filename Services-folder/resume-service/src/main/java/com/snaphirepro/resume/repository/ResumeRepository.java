package com.snaphirepro.resume.repository;

import com.snaphirepro.resume.model.Resume;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ResumeRepository extends MongoRepository<Resume, String> {
    Optional<Resume> findByResumeId(String resumeId);
    List<Resume> findByCandidateIdOrderByVersionDesc(String candidateId);
    Optional<Resume> findByCandidateIdAndActiveTrue(String candidateId);
    List<Resume> findByCandidateId(String candidateId);
    
    Optional<Resume> findTopByCandidateIdOrderByVersionDesc(String candidateId);
}
