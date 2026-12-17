package com.snaphirepro.candidate.repository;

import com.snaphirepro.candidate.entity.CandidateProfile;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface CandidateRepository extends MongoRepository<CandidateProfile, String> {
    Optional<CandidateProfile> findByUserId(String userId);
    boolean existsByUserId(String userId);
}
