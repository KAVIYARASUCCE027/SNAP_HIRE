package com.snaphirepro.assessment.repository;

import com.snaphirepro.assessment.entity.ProctoringSession;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Collection;
import java.util.List;

/** Keyed by attemptId (the document @Id). Writes go through ProctoringRecorder's atomic updates. */
public interface ProctoringSessionRepository extends MongoRepository<ProctoringSession, String> {
    List<ProctoringSession> findByAttemptIdIn(Collection<String> attemptIds);
}
