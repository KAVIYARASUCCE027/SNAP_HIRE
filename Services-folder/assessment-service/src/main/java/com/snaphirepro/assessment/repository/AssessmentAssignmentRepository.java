package com.snaphirepro.assessment.repository;

import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.AssignmentStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface AssessmentAssignmentRepository extends MongoRepository<AssessmentAssignment, String> {
    Optional<AssessmentAssignment> findByAssignmentId(String assignmentId);

    /** A candidate's own Assessments page — ownership is enforced by this query itself, not just
     * a route guard, so no candidate can ever fetch another candidate's assignment by id alone. */
    Page<AssessmentAssignment> findByCandidateId(String candidateId, Pageable pageable);

    List<AssessmentAssignment> findByTemplateIdAndCandidateId(String templateId, String candidateId);

    List<AssessmentAssignment> findByTemplateIdAndCandidateIdAndStatusNotIn(
            String templateId, String candidateId, List<AssignmentStatus> excludedStatuses);

    boolean existsByTemplateId(String templateId);

    /** Every candidate assigned a template — the recruiter's live proctoring monitor. */
    List<AssessmentAssignment> findByTemplateIdOrderByCreatedAtDesc(String templateId);

    /** Backs the Applications list's "Test Assigned" indicator — one lookup per page of
     * applicants rather than one call per row. Ownership (only the assigning recruiter, or an
     * ADMIN, may see these) is enforced by the caller, not this query. */
    List<AssessmentAssignment> findByApplicationIdIn(Collection<String> applicationIds);
}
