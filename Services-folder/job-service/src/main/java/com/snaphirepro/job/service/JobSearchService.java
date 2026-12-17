package com.snaphirepro.job.service;

import com.snaphirepro.job.dto.JobResponse;
import com.snaphirepro.job.dto.PageResponse;
import com.snaphirepro.job.entity.EmploymentType;
import com.snaphirepro.job.entity.Job;
import com.snaphirepro.job.entity.JobStatus;
import com.snaphirepro.job.entity.WorkMode;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class JobSearchService {

    private final MongoTemplate mongoTemplate;
    private final JobMapper jobMapper;

    public PageResponse<JobResponse> searchJobs(
            String keyword,
            String location,
            List<String> skills,
            WorkMode workMode,
            EmploymentType employmentType,
            Integer experienceMin,
            Integer experienceMax,
            Pageable pageable) {
            
        Query query = new Query();
        
        // 1. Base Criteria: Must be PUBLISHED and Deadline > NOW
        query.addCriteria(Criteria.where("status").is(JobStatus.PUBLISHED));
        query.addCriteria(Criteria.where("applicationDeadline").gt(Instant.now()));
        
        // 2. Keyword Search (Title or CompanyName - case insensitive regex)
        if (keyword != null && !keyword.trim().isEmpty()) {
            String escapedKeyword = Pattern.quote(keyword.trim());
            Criteria keywordCriteria = new Criteria().orOperator(
                Criteria.where("title").regex(escapedKeyword, "i"),
                Criteria.where("companyName").regex(escapedKeyword, "i")
            );
            query.addCriteria(keywordCriteria);
        }
        
        // 3. Location (Exact match for now, could be regex later)
        if (location != null && !location.trim().isEmpty()) {
            String escapedLocation = Pattern.quote(location.trim());
            query.addCriteria(Criteria.where("location").regex(escapedLocation, "i"));
        }
        
        // 4. Skills (Case-insensitive matching for any skill in the list)
        if (skills != null && !skills.isEmpty()) {
            List<Pattern> skillPatterns = skills.stream()
                .filter(s -> s != null && !s.trim().isEmpty())
                .map(s -> Pattern.compile("^" + Pattern.quote(s.trim()) + "$", Pattern.CASE_INSENSITIVE))
                .collect(Collectors.toList());
                
            if (!skillPatterns.isEmpty()) {
                query.addCriteria(Criteria.where("skills").in(skillPatterns));
            }
        }
        
        // 5. WorkMode & EmploymentType
        if (workMode != null) {
            query.addCriteria(Criteria.where("workMode").is(workMode));
        }
        if (employmentType != null) {
            query.addCriteria(Criteria.where("employmentType").is(employmentType));
        }
        
        // 6. Experience Range
        // We want jobs that overlap with the candidate's requested range
        // Or simpler: candidates want jobs that require at most 'experienceMax' 
        // and at least 'experienceMin'.
        // For Phase 7 standard behavior: we filter jobs where:
        // job.experienceMin <= search.experienceMax AND job.experienceMax >= search.experienceMin
        if (experienceMin != null || experienceMax != null) {
            Criteria expCriteria = new Criteria();
            if (experienceMin != null) {
                expCriteria.and("experienceMax").gte(experienceMin);
            }
            if (experienceMax != null) {
                expCriteria.and("experienceMin").lte(experienceMax);
            }
            query.addCriteria(expCriteria);
        }

        // Execute count before applying pagination
        long total = mongoTemplate.count(query, Job.class);
        
        // Apply Pagination & Sorting
        query.with(pageable);
        
        // Execute Query
        List<Job> jobs = mongoTemplate.find(query, Job.class);
        
        List<JobResponse> responses = jobs.stream()
                .map(job -> jobMapper.toResponse(job, false)) // Do not leak recruiterId for public discovery
                .collect(Collectors.toList());
                
        int totalPages = pageable.getPageSize() == 0 ? 1 : (int) Math.ceil((double) total / (double) pageable.getPageSize());
        
        return PageResponse.<JobResponse>builder()
                .content(responses)
                .page(pageable.getPageNumber())
                .size(pageable.getPageSize())
                .totalElements(total)
                .totalPages(totalPages)
                .build();
    }
}
