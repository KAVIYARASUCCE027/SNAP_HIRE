package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.dto.*;
import com.snaphirepro.assessment.entity.*;
import com.snaphirepro.assessment.exception.AssessmentNotEligibleException;
import com.snaphirepro.assessment.exception.ResourceNotFoundException;
import com.snaphirepro.assessment.repository.AssessmentTemplateRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Everything a recruiter does to design an assessment: create/edit/publish/archive/clone the
 * template itself, and add/edit/delete/reorder its sections, questions, and (for coding
 * questions) test cases. One rule underlies almost every method here: once a template has ANY
 * AssessmentAssignment against it, its content and settings are frozen (see #assertMutable) —
 * "Published assessments with existing attempts cannot be silently changed" from the spec is
 * enforced at this single choke point, not re-implemented per-endpoint.
 *
 * DRAFT is intentionally permissive: a template, section, or question may be saved in an
 * incomplete state at any point (a builder UI needs to autosave partial work). Structural
 * completeness — every question type's specific requirements (an MCQ needs a correct option, a
 * coding question needs a test case, etc.) — is checked exactly once, at #publishTemplate.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AssessmentTemplateService {

    private final AssessmentTemplateRepository templateRepository;
    private final MongoTemplate mongoTemplate;
    private final CodeExecutionService codeExecutionService;

    // ============================================================
    // Template-level
    // ============================================================

    @Transactional
    public AssessmentTemplateResponse createTemplate(CreateTemplateRequest request, String recruiterId) {
        AssessmentTemplate template = AssessmentTemplate.builder()
                .templateId(UUID.randomUUID().toString())
                .recruiterId(recruiterId)
                .jobId(request.getJobId())
                .title(request.getTitle())
                .description(request.getDescription())
                .instructions(request.getInstructions())
                .status(AssessmentTemplateStatus.DRAFT)
                .durationMinutes(request.getDurationMinutes())
                .allowedLanguages(request.getAllowedLanguages() != null ? new ArrayList<>(request.getAllowedLanguages()) : new ArrayList<>())
                .randomizeQuestions(request.isRandomizeQuestions())
                .randomizeMcqOptions(request.isRandomizeMcqOptions())
                .defaultMaxAttempts(Math.max(1, request.getDefaultMaxAttempts()))
                .sections(new ArrayList<>())
                .statusHistory(new ArrayList<>(List.of(TemplateStatusHistory.builder()
                        .from(null).to(AssessmentTemplateStatus.DRAFT).changedBy(recruiterId).changedAt(Instant.now()).build())))
                .createdBy(recruiterId)
                .build();

        templateRepository.save(template);
        log.info("Assessment template {} created by recruiter {}", template.getTemplateId(), recruiterId);
        return toResponse(template);
    }

    public AssessmentTemplateResponse getTemplate(String templateId, String recruiterId, boolean isAdmin) {
        return toResponse(getOwnedTemplate(templateId, recruiterId, isAdmin));
    }

    /**
     * Real, backend-driven filtering and pagination — replaces an earlier frontend approach that
     * fetched one 100-row page and filtered/searched client-side (flagged during the Phase 3/4
     * closure pass as a scaling gap: a recruiter's 101st template was simply unreachable). Every
     * criterion is applied server-side against the actual dataset, so the totals and page count
     * returned here are always correct regardless of how many templates a recruiter has.
     *
     * recruiterId scoping is mandatory and applied first, unconditionally — status/search are
     * strictly additive filters on top of it, never a substitute for it (mirrors the base-criteria
     * pattern already established in job-service's JobSearchService). The search term is escaped
     * with Pattern.quote before being used as a case-insensitive regex, so a title containing
     * regex metacharacters (e.g. "C++ (Advanced)") is matched literally rather than being
     * interpreted as a pattern.
     */
    public PageResponse<AssessmentTemplateSummaryResponse> listMyTemplates(
            String recruiterId, String search, AssessmentTemplateStatus status, Pageable pageable) {
        Query query = new Query();
        query.addCriteria(Criteria.where("recruiterId").is(recruiterId));
        if (status != null) {
            query.addCriteria(Criteria.where("status").is(status));
        }
        if (StringUtils.hasText(search)) {
            query.addCriteria(Criteria.where("title").regex(Pattern.quote(search.trim()), "i"));
        }

        long total = mongoTemplate.count(query, AssessmentTemplate.class);
        query.with(pageable);
        List<AssessmentTemplate> templates = mongoTemplate.find(query, AssessmentTemplate.class);

        List<AssessmentTemplateSummaryResponse> content = templates.stream().map(t -> AssessmentTemplateSummaryResponse.builder()
                        .templateId(t.getTemplateId())
                        .title(t.getTitle())
                        .jobId(t.getJobId())
                        .status(t.getStatus())
                        .totalQuestionCount(t.totalQuestionCount())
                        .totalMarks(t.totalMarks())
                        .durationMinutes(t.getDurationMinutes())
                        .hasAssignments(t.isLocked())
                        .createdAt(t.getCreatedAt())
                        .updatedAt(t.getUpdatedAt())
                        .build())
                .toList();

        int totalPages = pageable.getPageSize() == 0 ? 1 : (int) Math.ceil((double) total / (double) pageable.getPageSize());

        return PageResponse.<AssessmentTemplateSummaryResponse>builder()
                .content(content).page(pageable.getPageNumber()).size(pageable.getPageSize())
                .totalElements(total).totalPages(totalPages)
                .build();
    }

    @Transactional
    public AssessmentTemplateResponse updateTemplate(String templateId, UpdateTemplateRequest request, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        template.setTitle(request.getTitle());
        template.setDescription(request.getDescription());
        template.setInstructions(request.getInstructions());
        template.setJobId(request.getJobId());
        template.setDurationMinutes(request.getDurationMinutes());
        template.setAllowedLanguages(request.getAllowedLanguages() != null ? new ArrayList<>(request.getAllowedLanguages()) : new ArrayList<>());
        template.setRandomizeQuestions(request.isRandomizeQuestions());
        template.setRandomizeMcqOptions(request.isRandomizeMcqOptions());
        template.setDefaultMaxAttempts(Math.max(1, request.getDefaultMaxAttempts()));

        templateRepository.save(template);
        return toResponse(template);
    }

    @Transactional
    public AssessmentTemplateResponse publishTemplate(String templateId, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);

        if (template.getStatus() != AssessmentTemplateStatus.DRAFT) {
            throw new AssessmentNotEligibleException("Only a DRAFT template can be published; this template is " + template.getStatus());
        }
        validateForPublish(template);

        transitionStatus(template, AssessmentTemplateStatus.PUBLISHED, recruiterId);
        template.setPublishedAt(Instant.now());
        templateRepository.save(template);
        log.info("Assessment template {} published by {}", templateId, recruiterId);
        return toResponse(template);
    }

    @Transactional
    public AssessmentTemplateResponse archiveTemplate(String templateId, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);

        if (template.getStatus() == AssessmentTemplateStatus.ARCHIVED) {
            throw new AssessmentNotEligibleException("This template is already archived");
        }

        transitionStatus(template, AssessmentTemplateStatus.ARCHIVED, recruiterId);
        template.setArchivedAt(Instant.now());
        templateRepository.save(template);
        log.info("Assessment template {} archived by {}", templateId, recruiterId);
        return toResponse(template);
    }

    /**
     * Deep-copies a template into a brand-new DRAFT owned by the SAME recruiter (ADMIN cloning
     * someone else's template keeps their original ownership, so it lands in their own library —
     * an admin acting on a recruiter's behalf shouldn't quietly take ownership of the copy).
     * Every section/question/test-case/option gets a fresh server-generated id — this is a new,
     * independent aggregate, not an alias of the original. With a fresh templateId and no
     * AssessmentAssignment rows of its own yet, the clone is fully mutable from the start,
     * exactly like a template freshly created by hand.
     */
    @Transactional
    public AssessmentTemplateResponse cloneTemplate(String templateId, String recruiterId, boolean isAdmin) {
        AssessmentTemplate source = getOwnedTemplate(templateId, recruiterId, isAdmin);

        List<AssessmentSection> clonedSections = new ArrayList<>();
        for (AssessmentSection section : source.getSections()) {
            List<AssessmentQuestion> clonedQuestions = new ArrayList<>();
            for (AssessmentQuestion q : section.getQuestions()) {
                clonedQuestions.add(cloneQuestion(q));
            }
            clonedSections.add(AssessmentSection.builder()
                    .sectionId(UUID.randomUUID().toString())
                    .title(section.getTitle())
                    .description(section.getDescription())
                    .order(section.getOrder())
                    .questions(clonedQuestions)
                    .build());
        }

        AssessmentTemplate clone = AssessmentTemplate.builder()
                .templateId(UUID.randomUUID().toString())
                .recruiterId(source.getRecruiterId())
                .jobId(source.getJobId())
                .title(source.getTitle() + " (Copy)")
                .description(source.getDescription())
                .instructions(source.getInstructions())
                .status(AssessmentTemplateStatus.DRAFT)
                .durationMinutes(source.getDurationMinutes())
                .allowedLanguages(new ArrayList<>(source.getAllowedLanguages()))
                .randomizeQuestions(source.isRandomizeQuestions())
                .randomizeMcqOptions(source.isRandomizeMcqOptions())
                .defaultMaxAttempts(source.getDefaultMaxAttempts())
                .sections(clonedSections)
                .statusHistory(new ArrayList<>(List.of(TemplateStatusHistory.builder()
                        .from(null).to(AssessmentTemplateStatus.DRAFT).changedBy(recruiterId).changedAt(Instant.now()).build())))
                .createdBy(recruiterId)
                .build();

        templateRepository.save(clone);
        log.info("Assessment template {} cloned from {} by {}", clone.getTemplateId(), templateId, recruiterId);
        return toResponse(clone);
    }

    // ============================================================
    // Section-level
    // ============================================================

    @Transactional
    public AssessmentTemplateResponse addSection(String templateId, SectionRequest request, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        template.getSections().add(AssessmentSection.builder()
                .sectionId(UUID.randomUUID().toString())
                .title(request.getTitle())
                .description(request.getDescription())
                .order(template.getSections().size())
                .questions(new ArrayList<>())
                .build());

        templateRepository.save(template);
        return toResponse(template);
    }

    @Transactional
    public AssessmentTemplateResponse updateSection(String templateId, String sectionId, SectionRequest request, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        AssessmentSection section = findSection(template, sectionId);
        section.setTitle(request.getTitle());
        section.setDescription(request.getDescription());

        templateRepository.save(template);
        return toResponse(template);
    }

    @Transactional
    public AssessmentTemplateResponse deleteSection(String templateId, String sectionId, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        findSection(template, sectionId); // 404 if missing, before mutating
        template.getSections().removeIf(s -> s.getSectionId().equals(sectionId));
        renumber(template.getSections(), AssessmentSection::setOrder);

        templateRepository.save(template);
        return toResponse(template);
    }

    @Transactional
    public AssessmentTemplateResponse reorderSections(String templateId, ReorderRequest request, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        Map<String, AssessmentSection> byId = new HashMap<>();
        template.getSections().forEach(s -> byId.put(s.getSectionId(), s));
        assertSameIdSet(byId.keySet(), request.getOrderedIds(), "section");

        List<AssessmentSection> reordered = new ArrayList<>();
        for (String id : request.getOrderedIds()) {
            reordered.add(byId.get(id));
        }
        renumber(reordered, AssessmentSection::setOrder);
        template.setSections(reordered);

        templateRepository.save(template);
        return toResponse(template);
    }

    // ============================================================
    // Question-level
    // ============================================================

    @Transactional
    public AssessmentTemplateResponse addQuestion(String templateId, String sectionId, QuestionRequest request, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        AssessmentSection section = findSection(template, sectionId);
        AssessmentQuestion question = buildQuestion(request, null);
        question.setOrder(section.getQuestions().size());
        section.getQuestions().add(question);

        templateRepository.save(template);
        return toResponse(template);
    }

    @Transactional
    public AssessmentTemplateResponse updateQuestion(String templateId, String sectionId, String questionId, QuestionRequest request, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        AssessmentSection section = findSection(template, sectionId);
        AssessmentQuestion existing = findQuestion(section, questionId);
        AssessmentQuestion updated = buildQuestion(request, existing);
        updated.setOrder(existing.getOrder());

        int index = section.getQuestions().indexOf(existing);
        section.getQuestions().set(index, updated);

        templateRepository.save(template);
        return toResponse(template);
    }

    @Transactional
    public AssessmentTemplateResponse deleteQuestion(String templateId, String sectionId, String questionId, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        AssessmentSection section = findSection(template, sectionId);
        findQuestion(section, questionId); // 404 if missing
        section.getQuestions().removeIf(q -> q.getQuestionId().equals(questionId));
        renumber(section.getQuestions(), AssessmentQuestion::setOrder);

        templateRepository.save(template);
        return toResponse(template);
    }

    @Transactional
    public AssessmentTemplateResponse reorderQuestions(String templateId, String sectionId, ReorderRequest request, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        AssessmentSection section = findSection(template, sectionId);
        Map<String, AssessmentQuestion> byId = new HashMap<>();
        section.getQuestions().forEach(q -> byId.put(q.getQuestionId(), q));
        assertSameIdSet(byId.keySet(), request.getOrderedIds(), "question");

        List<AssessmentQuestion> reordered = new ArrayList<>();
        for (String id : request.getOrderedIds()) {
            reordered.add(byId.get(id));
        }
        renumber(reordered, AssessmentQuestion::setOrder);
        section.setQuestions(reordered);

        templateRepository.save(template);
        return toResponse(template);
    }

    // ============================================================
    // Test-case-level (CODING / DEBUGGING questions only)
    // ============================================================

    @Transactional
    public AssessmentTemplateResponse addTestCase(String templateId, String sectionId, String questionId, TestCaseRequest request, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        AssessmentQuestion question = findQuestion(findSection(template, sectionId), questionId);
        CodingProblem problem = requireCodingProblem(question);
        problem.getTestCases().add(TestCase.builder()
                .testCaseId(UUID.randomUUID().toString())
                .hidden(Boolean.TRUE.equals(request.getHidden()))
                .input(request.getInput())
                .expectedOutput(request.getExpectedOutput())
                .explanation(request.getExplanation())
                .marks(request.getMarks() != null ? request.getMarks() : 0.0)
                .build());

        templateRepository.save(template);
        return toResponse(template);
    }

    /** Same null-means-unchanged merge convention as buildQuestion — a request that only sets
     * `marks` (say) leaves this test case's input/output/explanation exactly as they were. */
    @Transactional
    public AssessmentTemplateResponse updateTestCase(String templateId, String sectionId, String questionId, String testCaseId, TestCaseRequest request, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        AssessmentQuestion question = findQuestion(findSection(template, sectionId), questionId);
        CodingProblem problem = requireCodingProblem(question);
        TestCase testCase = findTestCase(problem, testCaseId);

        if (request.getHidden() != null) {
            testCase.setHidden(request.getHidden());
        }
        if (request.getInput() != null) {
            testCase.setInput(request.getInput());
        }
        if (request.getExpectedOutput() != null) {
            testCase.setExpectedOutput(request.getExpectedOutput());
        }
        if (request.getExplanation() != null) {
            testCase.setExplanation(request.getExplanation());
        }
        if (request.getMarks() != null) {
            testCase.setMarks(request.getMarks());
        }

        templateRepository.save(template);
        return toResponse(template);
    }

    @Transactional
    public AssessmentTemplateResponse deleteTestCase(String templateId, String sectionId, String questionId, String testCaseId, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        assertMutable(template);

        AssessmentQuestion question = findQuestion(findSection(template, sectionId), questionId);
        CodingProblem problem = requireCodingProblem(question);
        findTestCase(problem, testCaseId); // 404 if missing
        problem.getTestCases().removeIf(tc -> tc.getTestCaseId().equals(testCaseId));

        templateRepository.save(template);
        return toResponse(template);
    }

    /**
     * Runs the recruiter's own solution against every test case, hidden ones included, exactly as a
     * candidate's submission would be judged: checks that the expected outputs, time and memory
     * limits are right before candidates see the question. Any supported language may be used, and
     * nothing is stored. Allowed on published templates too.
     */
    public CodeEvaluation testRunCode(String templateId, String sectionId, String questionId, CodeRunRequest request,
                                      String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = getOwnedTemplate(templateId, recruiterId, isAdmin);
        AssessmentQuestion question = findQuestion(findSection(template, sectionId), questionId);
        if (!CodeExecutionService.isJudged(question)) {
            throw new IllegalArgumentException("Only coding and debugging questions can be test-run.");
        }
        CodeLanguage language = CodeLanguage.fromId(request.getLanguage())
                .orElseThrow(() -> new IllegalArgumentException("Unsupported language: " + request.getLanguage()));
        codeExecutionService.checkSizes(request.getCode(), null);
        if (question.getCodingProblem().getTestCases() == null || question.getCodingProblem().getTestCases().isEmpty()) {
            throw new IllegalArgumentException("Add at least one test case first.");
        }
        return codeExecutionService.evaluate(question.getCodingProblem(), language, request.getCode());
    }

    // ============================================================
    // Helpers
    // ============================================================

    private AssessmentTemplate getOwnedTemplate(String templateId, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = templateRepository.findByTemplateId(templateId)
                .orElseThrow(() -> new ResourceNotFoundException("Assessment template not found: " + templateId));
        if (!isAdmin && !template.getRecruiterId().equals(recruiterId)) {
            // 403, matching this codebase's existing convention for recruiter-to-recruiter
            // ownership checks (see ApplicationLifecycleService.getAuthorizedApplicationForRecruiter).
            throw new AccessDeniedException("You do not have permission to manage this assessment template");
        }
        return template;
    }

    /**
     * Checks the `locked` field directly — safe to trust here because it's now maintained by an
     * atomic, race-free conditional update (see AssessmentTemplate.locked's Javadoc), not by
     * remembering to keep a cache in sync. This method only catches the COMMON case (the template
     * was already locked before this request even started); the race where a lock-flip happens
     * concurrently WITH this request's own in-flight edit is caught downstream instead, by
     * @Version optimistic locking throwing OptimisticLockingFailureException on the eventual
     * `templateRepository.save()` (handled centrally in GlobalExceptionHandler as a 409). Both
     * checks are needed — this one for a fast, clear rejection in the ordinary case, the version
     * check for the narrow window this one can't see.
     */
    private void assertMutable(AssessmentTemplate template) {
        if (template.getStatus() == AssessmentTemplateStatus.ARCHIVED) {
            throw new AssessmentNotEligibleException("This assessment template is archived and can no longer be edited; clone it to make changes.");
        }
        if (template.isLocked()) {
            throw new AssessmentNotEligibleException("This assessment template already has candidate assignments and can no longer be edited; clone it to make changes.");
        }
    }

    private AssessmentSection findSection(AssessmentTemplate template, String sectionId) {
        return template.getSections().stream()
                .filter(s -> s.getSectionId().equals(sectionId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Section not found: " + sectionId));
    }

    private AssessmentQuestion findQuestion(AssessmentSection section, String questionId) {
        return section.getQuestions().stream()
                .filter(q -> q.getQuestionId().equals(questionId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Question not found: " + questionId));
    }

    private TestCase findTestCase(CodingProblem problem, String testCaseId) {
        return problem.getTestCases().stream()
                .filter(tc -> tc.getTestCaseId().equals(testCaseId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Test case not found: " + testCaseId));
    }

    private CodingProblem requireCodingProblem(AssessmentQuestion question) {
        if (question.getType() != QuestionType.CODING && question.getType() != QuestionType.DEBUGGING) {
            throw new AssessmentNotEligibleException("Test cases can only be added to CODING or DEBUGGING questions");
        }
        if (question.getCodingProblem() == null) {
            question.setCodingProblem(CodingProblem.builder().testCases(new ArrayList<>()).build());
        }
        return question.getCodingProblem();
    }

    private <T> void renumber(List<T> items, java.util.function.ObjIntConsumer<T> setOrder) {
        for (int i = 0; i < items.size(); i++) {
            setOrder.accept(items.get(i), i);
        }
    }

    private void assertSameIdSet(Set<String> existingIds, List<String> proposedOrder, String noun) {
        Set<String> proposedSet = new HashSet<>(proposedOrder);
        if (!existingIds.equals(proposedSet) || proposedOrder.size() != proposedSet.size()) {
            throw new AssessmentNotEligibleException(
                    "Reorder request must include every existing " + noun + " id exactly once, with none added or removed");
        }
    }

    private void transitionStatus(AssessmentTemplate template, AssessmentTemplateStatus to, String changedBy) {
        AssessmentTemplateStatus from = template.getStatus();
        template.setStatus(to);
        template.getStatusHistory().add(TemplateStatusHistory.builder()
                .from(from).to(to).changedBy(changedBy).changedAt(Instant.now()).build());
    }

    private AssessmentQuestion cloneQuestion(AssessmentQuestion source) {
        AssessmentQuestion.AssessmentQuestionBuilder builder = AssessmentQuestion.builder()
                .questionId(UUID.randomUUID().toString())
                .type(source.getType())
                .order(source.getOrder())
                .title(source.getTitle())
                .description(source.getDescription())
                .marks(source.getMarks())
                .negativeMarks(source.getNegativeMarks())
                .difficulty(source.getDifficulty())
                .tags(new ArrayList<>(source.getTags()))
                .gradingGuidance(source.getGradingGuidance());

        if (source.getCodingProblem() != null) {
            CodingProblem cp = source.getCodingProblem();
            List<TestCase> clonedTestCases = new ArrayList<>();
            for (TestCase tc : cp.getTestCases()) {
                clonedTestCases.add(TestCase.builder()
                        .testCaseId(UUID.randomUUID().toString())
                        .hidden(tc.isHidden()).input(tc.getInput()).expectedOutput(tc.getExpectedOutput())
                        .explanation(tc.getExplanation()).marks(tc.getMarks()).build());
            }
            builder.codingProblem(CodingProblem.builder()
                    .problemStatement(cp.getProblemStatement()).inputFormat(cp.getInputFormat())
                    .outputFormat(cp.getOutputFormat()).constraints(cp.getConstraints())
                    .examples(new ArrayList<>(cp.getExamples())).explanation(cp.getExplanation())
                    .difficulty(cp.getDifficulty()).tags(new ArrayList<>(cp.getTags()))
                    .executionMode(cp.getExecutionMode()).starterCode(new HashMap<>(cp.getStarterCode()))
                    .allowedLanguages(new ArrayList<>(cp.getAllowedLanguages())).testCases(clonedTestCases)
                    .timeLimitMs(cp.getTimeLimitMs()).memoryLimitMb(cp.getMemoryLimitMb())
                    .partialScoringEnabled(cp.isPartialScoringEnabled()).build());
        }

        if (source.getSqlProblem() != null) {
            SqlProblem sp = source.getSqlProblem();
            builder.sqlProblem(SqlProblem.builder()
                    .problemStatement(sp.getProblemStatement()).schemaScript(sp.getSchemaScript())
                    .seedDataScript(sp.getSeedDataScript()).expectedResultQuery(sp.getExpectedResultQuery())
                    .resultOrderMatters(sp.isResultOrderMatters()).timeLimitMs(sp.getTimeLimitMs()).build());
        }

        List<QuestionOption> clonedOptions = new ArrayList<>();
        for (QuestionOption opt : source.getOptions()) {
            clonedOptions.add(QuestionOption.builder()
                    .optionId(UUID.randomUUID().toString()).text(opt.getText())
                    .correct(opt.isCorrect()).order(opt.getOrder()).build());
        }
        builder.options(clonedOptions);

        return builder.build();
    }

    /**
     * Builds (create, existing=null) or merges (update, existing=non-null) a question. The merge
     * rule, applied uniformly: a `null` field in the request means "the recruiter didn't touch
     * this", so the existing value carries forward untouched; a non-null field (including an
     * explicitly empty list, or 0) means "set it to exactly this". This is what makes it safe for
     * a builder UI to send a partial update (e.g. "just change the time limit") without silently
     * wiping every other field — see QuestionRequest/CodingProblemRequest's Javadoc for why the
     * request DTOs use boxed types and no field initializers specifically to make this possible.
     * Test cases are the one exception with no "null means unchanged" question at all: they have
     * no field on this request in the first place (dedicated endpoints own them exclusively), so
     * they are unconditionally carried forward from `existing`.
     */
    private AssessmentQuestion buildQuestion(QuestionRequest request, AssessmentQuestion existing) {
        String questionId = existing != null ? existing.getQuestionId() : UUID.randomUUID().toString();

        AssessmentQuestion.AssessmentQuestionBuilder builder = AssessmentQuestion.builder()
                .questionId(questionId)
                .type(request.getType())
                .order(existing != null ? existing.getOrder() : 0)
                .title(request.getTitle())
                .description(request.getDescription())
                .marks(orElseExisting(request.getMarks(), existing, AssessmentQuestion::getMarks, 0.0))
                .negativeMarks(orElseExisting(request.getNegativeMarks(), existing, AssessmentQuestion::getNegativeMarks, 0.0))
                .difficulty(request.getDifficulty() != null ? request.getDifficulty() : (existing != null ? existing.getDifficulty() : null))
                .tags(request.getTags() != null ? new ArrayList<>(request.getTags())
                        : (existing != null ? new ArrayList<>(existing.getTags()) : new ArrayList<>()))
                .gradingGuidance(request.getGradingGuidance() != null ? request.getGradingGuidance()
                        : (existing != null ? existing.getGradingGuidance() : null));

        CodingProblem existingCodingProblem = existing != null ? existing.getCodingProblem() : null;
        if (request.getCodingProblem() != null) {
            builder.codingProblem(mergeCodingProblem(request.getCodingProblem(), existingCodingProblem));
        } else if (existingCodingProblem != null) {
            builder.codingProblem(existingCodingProblem);
        }

        SqlProblem existingSqlProblem = existing != null ? existing.getSqlProblem() : null;
        if (request.getSqlProblem() != null) {
            builder.sqlProblem(mergeSqlProblem(request.getSqlProblem(), existingSqlProblem));
        } else if (existingSqlProblem != null) {
            builder.sqlProblem(existingSqlProblem);
        }

        if (request.getOptions() != null) {
            List<QuestionOption> options = new ArrayList<>();
            int i = 0;
            for (QuestionOptionRequest opt : request.getOptions()) {
                options.add(QuestionOption.builder()
                        .optionId(StringUtils.hasText(opt.getOptionId()) ? opt.getOptionId() : UUID.randomUUID().toString())
                        .text(opt.getText())
                        .correct(opt.isCorrect())
                        .order(i++)
                        .build());
            }
            builder.options(options);
        } else {
            builder.options(existing != null ? existing.getOptions() : new ArrayList<>());
        }

        return builder.build();
    }

    private CodingProblem mergeCodingProblem(CodingProblemRequest cpr, CodingProblem existing) {
        // Test cases have no field on CodingProblemRequest at all — always carried forward,
        // unconditionally, regardless of whether the rest of the problem changed.
        List<TestCase> preservedTestCases = existing != null ? existing.getTestCases() : new ArrayList<>();
        return CodingProblem.builder()
                .problemStatement(cpr.getProblemStatement() != null ? cpr.getProblemStatement() : orExisting(existing, CodingProblem::getProblemStatement))
                .inputFormat(cpr.getInputFormat() != null ? cpr.getInputFormat() : orExisting(existing, CodingProblem::getInputFormat))
                .outputFormat(cpr.getOutputFormat() != null ? cpr.getOutputFormat() : orExisting(existing, CodingProblem::getOutputFormat))
                .constraints(cpr.getConstraints() != null ? cpr.getConstraints() : orExisting(existing, CodingProblem::getConstraints))
                .examples(cpr.getExamples() != null ? new ArrayList<>(cpr.getExamples())
                        : (existing != null ? new ArrayList<>(existing.getExamples()) : new ArrayList<>()))
                .explanation(cpr.getExplanation() != null ? cpr.getExplanation() : orExisting(existing, CodingProblem::getExplanation))
                .difficulty(cpr.getDifficulty() != null ? cpr.getDifficulty() : orExisting(existing, CodingProblem::getDifficulty))
                .tags(cpr.getTags() != null ? new ArrayList<>(cpr.getTags())
                        : (existing != null ? new ArrayList<>(existing.getTags()) : new ArrayList<>()))
                .executionMode(cpr.getExecutionMode() != null ? cpr.getExecutionMode() : orExisting(existing, CodingProblem::getExecutionMode))
                .starterCode(cpr.getStarterCode() != null ? new HashMap<>(cpr.getStarterCode())
                        : (existing != null ? new HashMap<>(existing.getStarterCode()) : new HashMap<>()))
                .allowedLanguages(cpr.getAllowedLanguages() != null ? new ArrayList<>(cpr.getAllowedLanguages())
                        : (existing != null ? new ArrayList<>(existing.getAllowedLanguages()) : new ArrayList<>()))
                .testCases(preservedTestCases)
                .timeLimitMs(cpr.getTimeLimitMs() != null ? cpr.getTimeLimitMs() : orExisting(existing, CodingProblem::getTimeLimitMs))
                .memoryLimitMb(cpr.getMemoryLimitMb() != null ? cpr.getMemoryLimitMb() : orExisting(existing, CodingProblem::getMemoryLimitMb))
                .partialScoringEnabled(cpr.getPartialScoringEnabled() != null ? cpr.getPartialScoringEnabled()
                        : (existing != null && existing.isPartialScoringEnabled()))
                .build();
    }

    private SqlProblem mergeSqlProblem(SqlProblemRequest spr, SqlProblem existing) {
        return SqlProblem.builder()
                .problemStatement(spr.getProblemStatement() != null ? spr.getProblemStatement() : orExisting(existing, SqlProblem::getProblemStatement))
                .schemaScript(spr.getSchemaScript() != null ? spr.getSchemaScript() : orExisting(existing, SqlProblem::getSchemaScript))
                .seedDataScript(spr.getSeedDataScript() != null ? spr.getSeedDataScript() : orExisting(existing, SqlProblem::getSeedDataScript))
                .expectedResultQuery(spr.getExpectedResultQuery() != null ? spr.getExpectedResultQuery() : orExisting(existing, SqlProblem::getExpectedResultQuery))
                .resultOrderMatters(spr.getResultOrderMatters() != null ? spr.getResultOrderMatters()
                        : (existing != null && existing.isResultOrderMatters()))
                .timeLimitMs(spr.getTimeLimitMs() != null ? spr.getTimeLimitMs() : orExisting(existing, SqlProblem::getTimeLimitMs))
                .build();
    }

    /** Null-safe field extraction: returns null (rather than throwing) when there's no existing
     * question/problem to fall back to at all — the create (existing=null) path. */
    private <S, T> T orExisting(S existing, java.util.function.Function<S, T> extractor) {
        return existing != null ? extractor.apply(existing) : null;
    }

    private double orElseExisting(Double requested, AssessmentQuestion existing, java.util.function.ToDoubleFunction<AssessmentQuestion> extractor, double fallback) {
        if (requested != null) {
            return requested;
        }
        return existing != null ? extractor.applyAsDouble(existing) : fallback;
    }

    private void validateForPublish(AssessmentTemplate template) {
        List<String> errors = new ArrayList<>();

        if (template.getDurationMinutes() == null || template.getDurationMinutes() <= 0) {
            errors.add("Assessment duration must be set to a positive number of minutes.");
        }
        if (template.getSections().isEmpty()) {
            errors.add("At least one section is required.");
        }

        boolean hasAnyQuestion = false;
        for (AssessmentSection section : template.getSections()) {
            if (section.getQuestions().isEmpty()) {
                errors.add("Section '" + section.getTitle() + "' has no questions.");
                continue;
            }
            for (AssessmentQuestion q : section.getQuestions()) {
                hasAnyQuestion = true;
                if (q.getMarks() <= 0) {
                    errors.add("Question '" + q.getTitle() + "' must have marks greater than zero.");
                }
                validateQuestionForPublish(q, template, errors);
            }
        }
        if (!hasAnyQuestion) {
            errors.add("At least one question is required.");
        }

        if (!errors.isEmpty()) {
            throw new AssessmentNotEligibleException("Cannot publish this template: " + String.join(" ", errors));
        }
    }

    private void validateQuestionForPublish(AssessmentQuestion q, AssessmentTemplate template, List<String> errors) {
        switch (q.getType()) {
            case CODING, DEBUGGING -> {
                CodingProblem cp = q.getCodingProblem();
                if (cp == null || !StringUtils.hasText(cp.getProblemStatement())) {
                    errors.add("Question '" + q.getTitle() + "' is missing its problem statement.");
                    return;
                }
                if (cp.getTestCases().isEmpty()) {
                    errors.add("Question '" + q.getTitle() + "' has no test cases.");
                }
                List<String> effectiveLanguages = !cp.getAllowedLanguages().isEmpty() ? cp.getAllowedLanguages() : template.getAllowedLanguages();
                if (effectiveLanguages == null || effectiveLanguages.isEmpty()) {
                    errors.add("Question '" + q.getTitle() + "' has no allowed programming languages (set on the question or the template).");
                }
            }
            case SQL -> {
                SqlProblem sp = q.getSqlProblem();
                if (sp == null || !StringUtils.hasText(sp.getSchemaScript()) || !StringUtils.hasText(sp.getSeedDataScript())
                        || !StringUtils.hasText(sp.getExpectedResultQuery())) {
                    errors.add("Question '" + q.getTitle() + "' is missing its SQL schema, seed data, or expected-result query.");
                }
            }
            case SINGLE_CHOICE -> {
                long correctCount = q.getOptions().stream().filter(QuestionOption::isCorrect).count();
                if (q.getOptions().size() < 2) {
                    errors.add("Question '" + q.getTitle() + "' needs at least two options.");
                } else if (correctCount != 1) {
                    errors.add("Question '" + q.getTitle() + "' must have exactly one correct option.");
                }
            }
            case MULTIPLE_SELECT -> {
                long correctCount = q.getOptions().stream().filter(QuestionOption::isCorrect).count();
                if (q.getOptions().size() < 2) {
                    errors.add("Question '" + q.getTitle() + "' needs at least two options.");
                } else if (correctCount < 1) {
                    errors.add("Question '" + q.getTitle() + "' must have at least one correct option.");
                }
            }
            case DESCRIPTIVE -> {
                // No structural requirement beyond title/description, already checked above.
            }
        }
    }

    private AssessmentTemplateResponse toResponse(AssessmentTemplate template) {
        boolean hasAssignments = template.isLocked();
        boolean locked = template.getStatus() == AssessmentTemplateStatus.ARCHIVED || hasAssignments;
        return AssessmentTemplateResponse.builder()
                .templateId(template.getTemplateId())
                .recruiterId(template.getRecruiterId())
                .jobId(template.getJobId())
                .title(template.getTitle())
                .description(template.getDescription())
                .instructions(template.getInstructions())
                .status(template.getStatus())
                .durationMinutes(template.getDurationMinutes())
                .allowedLanguages(template.getAllowedLanguages())
                .randomizeQuestions(template.isRandomizeQuestions())
                .randomizeMcqOptions(template.isRandomizeMcqOptions())
                .defaultMaxAttempts(template.getDefaultMaxAttempts())
                .sections(template.getSections())
                .totalMarks(template.totalMarks())
                .totalQuestionCount(template.totalQuestionCount())
                .hasAssignments(hasAssignments)
                .locked(locked)
                .createdAt(template.getCreatedAt())
                .updatedAt(template.getUpdatedAt())
                .publishedAt(template.getPublishedAt())
                .archivedAt(template.getArchivedAt())
                .build();
    }
}
