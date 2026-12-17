package com.snaphirepro.application.entity;

import lombok.Builder;
import lombok.Data;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Data
@Builder
@Document(collection = "applications")
@CompoundIndexes({
    @CompoundIndex(name = "job_candidate_unique_idx", def = "{'jobId': 1, 'candidateId': 1}", unique = true)
})
public class Application {

    @Id
    private String id;

    @Indexed(unique = true)
    private String applicationId;

    @Indexed
    private String jobId;

    @Indexed
    private String candidateId; // Extracted from JWT.sub of candidate

    private String resumeId; // Optional reference to resume service

    @Indexed
    private ApplicationStatus status;

    private String coverLetter;

    private ApplicationSource source;

    @Builder.Default
    private List<ApplicationStatusHistory> statusHistory = new ArrayList<>();

    @CreatedDate
    private Instant createdAt;

    @LastModifiedDate
    private Instant updatedAt;

    private Instant submittedAt;
    private Instant withdrawnAt;
    private Instant rejectedAt;
    private Instant shortlistedAt;

    // ATS scoring — deliberately ORTHOGONAL to `status` above (see AtsStatus's doc comment).
    // Populated by ApplicationService.applyAtsResult() when ats-service's scoring event arrives;
    // never touched by ApplicationLifecycleService's status transitions.
    @Indexed
    private AtsStatus atsStatus;
    private Integer atsScore;
    private String atsCategory;
    private Instant atsScoredAt;
}
