package com.snaphirepro.assessment.repository;

import com.snaphirepro.assessment.entity.AssessmentTemplate;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface AssessmentTemplateRepository extends MongoRepository<AssessmentTemplate, String> {
    Optional<AssessmentTemplate> findByTemplateId(String templateId);
    Page<AssessmentTemplate> findByRecruiterId(String recruiterId, Pageable pageable);
    List<AssessmentTemplate> findByTemplateIdIn(Collection<String> templateIds);
}
