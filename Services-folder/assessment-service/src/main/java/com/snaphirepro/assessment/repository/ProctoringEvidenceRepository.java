package com.snaphirepro.assessment.repository;

import com.snaphirepro.assessment.entity.ProctoringEvidence;
import org.springframework.data.mongodb.repository.MongoRepository;

/** Keyed by evidenceId (the document @Id). */
public interface ProctoringEvidenceRepository extends MongoRepository<ProctoringEvidence, String> {
}
