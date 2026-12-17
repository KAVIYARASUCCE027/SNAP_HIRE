package com.snaphirepro.recruiter.repository;

import com.snaphirepro.recruiter.entity.RecruiterProfile;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface RecruiterRepository extends MongoRepository<RecruiterProfile, String> {

    Optional<RecruiterProfile> findByAuthUserId(String authUserId);

    boolean existsByAuthUserId(String authUserId);
}
