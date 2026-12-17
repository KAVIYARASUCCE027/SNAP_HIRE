package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.AssessmentAttempt;
import com.snaphirepro.assessment.entity.AssignmentStatus;
import com.snaphirepro.assessment.entity.AssignmentStatusHistory;
import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.SubmissionType;
import com.snaphirepro.assessment.repository.AssessmentAttemptRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;

/**
 * Backstop for time-based transitions nobody's request would otherwise trigger — a candidate who
 * closes the tab mid-exam still gets their answers submitted at the deadline, and the candidate's
 * Assessments page shows AVAILABLE/EXPIRED without waiting for someone to open it. Every request
 * path also applies the deadline lazily (AssessmentAttemptService#refreshIfExpired), so this
 * running late never lets anyone work past their time.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AttemptExpiryScheduler {

    private final AssessmentAttemptRepository attemptRepository;
    private final AssessmentAttemptService attemptService;
    private final MongoTemplate mongoTemplate;

    @Scheduled(fixedDelayString = "${assessment.expiry-sweep-interval-ms:30000}",
            initialDelayString = "${assessment.expiry-sweep-initial-delay-ms:30000}")
    public void sweep() {
        Instant now = Instant.now();
        try {
            for (AssessmentAttempt attempt : attemptRepository.findByStatusAndScheduledDeadlineBefore(AttemptStatus.ACTIVE, now)) {
                attemptService.finalizeAttempt(attempt.getAttemptId(), SubmissionType.TIME_EXPIRED, AssessmentAttemptService.SYSTEM_ACTOR, null);
            }
            moveAssignments(AssignmentStatus.ASSIGNED, AssignmentStatus.AVAILABLE, Criteria.where("scheduledStart").lte(now), now);
            for (AssignmentStatus open : List.of(AssignmentStatus.ASSIGNED, AssignmentStatus.AVAILABLE, AssignmentStatus.VERIFICATION_PENDING)) {
                moveAssignments(open, AssignmentStatus.EXPIRED, Criteria.where("expiryTime").lte(now), now);
            }
        } catch (RuntimeException e) {
            log.warn("Assessment expiry sweep failed, will retry next cycle: {}", e.getMessage());
        }
    }

    private void moveAssignments(AssignmentStatus from, AssignmentStatus to, Criteria condition, Instant now) {
        Query query = Query.query(Criteria.where("status").is(from).andOperator(condition));
        Update update = new Update()
                .set("status", to)
                .set("updatedAt", now)
                .push("statusHistory", AssignmentStatusHistory.builder()
                        .from(from).to(to).changedBy(AssessmentAttemptService.SYSTEM_ACTOR).changedAt(now).build());
        long moved = mongoTemplate.updateMulti(query, update, AssessmentAssignment.class).getModifiedCount();
        if (moved > 0) {
            log.info("Moved {} assignment(s) from {} to {}", moved, from, to);
        }
    }
}
