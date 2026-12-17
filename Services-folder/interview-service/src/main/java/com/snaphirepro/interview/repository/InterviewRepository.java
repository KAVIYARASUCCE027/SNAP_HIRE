package com.snaphirepro.interview.repository;

import com.snaphirepro.interview.entity.Interview;
import com.snaphirepro.interview.entity.InterviewStatus;
import com.snaphirepro.interview.entity.InterviewRoundType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public interface InterviewRepository extends MongoRepository<Interview, String> {
    Optional<Interview> findByInterviewId(String interviewId);
    
    Page<Interview> findByCandidateId(String candidateId, Pageable pageable);
    
    Page<Interview> findByApplicationId(String applicationId, Pageable pageable);
    
    @Query("{ 'jobId': ?0, 'status': { $in: ?1 }, 'roundType': { $in: ?2 } }")
    Page<Interview> findByJobIdWithFilters(String jobId, List<InterviewStatus> statuses, List<InterviewRoundType> roundTypes, Pageable pageable);
    
    Page<Interview> findByJobId(String jobId, Pageable pageable);
    
    // Check for overlaps for a specific interviewer
    @Query("{ 'participants': { $elemMatch: { 'userId': ?0, 'role': 'INTERVIEWER' } }, 'status': { $nin: ['CANCELLED', 'NO_SHOW'] }, 'scheduledStart': { $lt: ?2 }, 'scheduledEnd': { $gt: ?1 } }")
    List<Interview> findOverlappingInterviews(String interviewerId, Instant newStart, Instant newEnd);
}
