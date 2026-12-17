package com.snaphirepro.assessment.repository;

import com.snaphirepro.assessment.entity.ProctoringEvent;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface ProctoringEventRepository extends MongoRepository<ProctoringEvent, String> {
    List<ProctoringEvent> findByAttemptIdOrderByOccurredAtDesc(String attemptId, Pageable pageable);
}
