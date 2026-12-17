package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.client.dto.JobValidationResponse;
import com.snaphirepro.assessment.dto.AssessmentAssignmentResponse;
import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import org.springframework.stereotype.Component;

@Component
public class AssessmentAssignmentMapper {

    public AssessmentAssignmentResponse toResponse(AssessmentAssignment assignment, AssessmentTemplate template, JobValidationResponse job) {
        return AssessmentAssignmentResponse.builder()
                .assignmentId(assignment.getAssignmentId())
                .templateId(assignment.getTemplateId())
                .templateTitle(template != null ? template.getTitle() : null)
                .jobId(assignment.getJobId())
                .jobTitle(job != null ? job.getTitle() : null)
                .applicationId(assignment.getApplicationId())
                .candidateId(assignment.getCandidateId())
                .status(assignment.getStatus())
                .scheduledStart(assignment.getScheduledStart())
                .expiryTime(assignment.getExpiryTime())
                .maxAttempts(assignment.getMaxAttempts())
                .attemptsUsed(assignment.getAttemptsUsed())
                .resultReleased(assignment.isResultReleased())
                .durationMinutes(template != null ? template.getDurationMinutes() : null)
                .questionCount(template != null ? template.totalQuestionCount() : null)
                .allowedLanguages(template != null ? template.getAllowedLanguages() : null)
                .instructions(template != null ? template.getInstructions() : null)
                .createdAt(assignment.getCreatedAt())
                .build();
    }
}
