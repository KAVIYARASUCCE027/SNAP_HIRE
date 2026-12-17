package com.snaphirepro.assessment.repository;

import com.snaphirepro.assessment.entity.AssessmentAttempt;
import com.snaphirepro.assessment.entity.AttemptStatus;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface AssessmentAttemptRepository extends MongoRepository<AssessmentAttempt, String> {
    Optional<AssessmentAttempt> findByAttemptId(String attemptId);
    List<AssessmentAttempt> findByAssignmentId(String assignmentId);

    /** Used to enforce "only one active attempt per assignment unless explicitly configured
     * otherwise" — a live query, not a unique index, since ACTIVE is a transient status many
     * historical (SUBMITTED/EVALUATED/TERMINATED) attempts may have passed through. */
    List<AssessmentAttempt> findByAssignmentIdAndStatusIn(String assignmentId, List<AttemptStatus> statuses);

    Optional<AssessmentAttempt> findFirstByAssignmentIdAndStatusInOrderByAttemptNumberDesc(String assignmentId, Collection<AttemptStatus> statuses);

    /** The live monitor's batch load — one query for every assignment on a template. */
    List<AssessmentAttempt> findByAssignmentIdIn(Collection<String> assignmentIds);

    /** AttemptExpiryScheduler's sweep for attempts whose server-side deadline has passed. */
    List<AssessmentAttempt> findByStatusAndScheduledDeadlineBefore(AttemptStatus status, Instant cutoff);
}
