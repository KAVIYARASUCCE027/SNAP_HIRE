package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.dto.*;
import com.snaphirepro.assessment.entity.*;
import com.snaphirepro.assessment.exception.AssessmentNotEligibleException;
import com.snaphirepro.assessment.exception.ResourceNotFoundException;
import com.snaphirepro.assessment.repository.AssessmentTemplateRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.function.Executable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AssessmentTemplateServiceTest {

    @Mock private AssessmentTemplateRepository templateRepository;
    @Mock private MongoTemplate mongoTemplate;

    @InjectMocks
    private AssessmentTemplateService templateService;

    private static final String RECRUITER_ID = "recruiter-1";
    private static final String OTHER_RECRUITER_ID = "recruiter-2";

    private void stubTemplate(AssessmentTemplate template) {
        lenient().when(templateRepository.findByTemplateId(template.getTemplateId())).thenReturn(Optional.of(template));
    }

    private AssessmentTemplate draftTemplate() {
        return AssessmentTemplate.builder()
                .templateId("template-1").recruiterId(RECRUITER_ID).status(AssessmentTemplateStatus.DRAFT)
                .title("Backend Round").durationMinutes(60).defaultMaxAttempts(1)
                .allowedLanguages(new java.util.ArrayList<>(List.of("python", "java")))
                .sections(new java.util.ArrayList<>())
                .statusHistory(new java.util.ArrayList<>())
                .build();
    }

    // ---------- Create ----------

    @Test
    void createTemplate_startsAsDraft() {
        CreateTemplateRequest request = new CreateTemplateRequest();
        request.setTitle("Frontend Round");
        request.setDurationMinutes(45);

        AssessmentTemplateResponse response = templateService.createTemplate(request, RECRUITER_ID);

        assertEquals(AssessmentTemplateStatus.DRAFT, response.getStatus());
        assertEquals(RECRUITER_ID, response.getRecruiterId());
        assertTrue(response.getSections().isEmpty());
        assertFalse(response.isLocked());
        verify(templateRepository).save(any(AssessmentTemplate.class));
    }

    // ---------- Sections & Questions ----------

    @Test
    void addSection_appendsAtEndWithCorrectOrder() {
        AssessmentTemplate template = draftTemplate();
        stubTemplate(template);

        SectionRequest req1 = new SectionRequest(); req1.setTitle("MCQ Round");
        templateService.addSection("template-1", req1, RECRUITER_ID, false);
        SectionRequest req2 = new SectionRequest(); req2.setTitle("Coding Round");
        AssessmentTemplateResponse response = templateService.addSection("template-1", req2, RECRUITER_ID, false);

        assertEquals(2, response.getSections().size());
        assertEquals(0, response.getSections().get(0).getOrder());
        assertEquals(1, response.getSections().get(1).getOrder());
        assertEquals("Coding Round", response.getSections().get(1).getTitle());
    }

    @Test
    void updateQuestion_preservesExistingTestCasesWhenOnlyMetadataChanges() {
        // Regression test for a real bug caught during implementation: CodingProblemRequest has
        // no `testCases` field (test cases are managed by their own endpoints), so naively
        // rebuilding the CodingProblem from the update request would silently wipe out every test
        // case already added the moment a recruiter edited the problem statement.
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion existing = AssessmentQuestion.builder()
                .questionId("q1").type(QuestionType.CODING).title("Reverse a string").marks(10).order(0)
                .codingProblem(CodingProblem.builder()
                        .problemStatement("Old statement")
                        .testCases(new java.util.ArrayList<>(List.of(
                                TestCase.builder().testCaseId("t1").hidden(false).input("a").expectedOutput("a").build())))
                        .build())
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("Coding").questions(new java.util.ArrayList<>(List.of(existing))).build());
        stubTemplate(template);

        QuestionRequest update = new QuestionRequest();
        update.setType(QuestionType.CODING);
        update.setTitle("Reverse a string (updated)");
        update.setMarks(10.0);
        CodingProblemRequest cpr = new CodingProblemRequest();
        cpr.setProblemStatement("New, clearer statement");
        update.setCodingProblem(cpr);

        AssessmentTemplateResponse response = templateService.updateQuestion("template-1", "s1", "q1", update, RECRUITER_ID, false);

        AssessmentQuestion updated = response.getSections().get(0).getQuestions().get(0);
        assertEquals("New, clearer statement", updated.getCodingProblem().getProblemStatement());
        assertEquals(1, updated.getCodingProblem().getTestCases().size(), "existing test case must survive a metadata-only edit");
        assertEquals("t1", updated.getCodingProblem().getTestCases().get(0).getTestCaseId());
    }

    @Test
    void addTestCase_rejectedForNonCodingQuestion() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion mcq = AssessmentQuestion.builder().questionId("q1").type(QuestionType.SINGLE_CHOICE).title("Pick one").build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("MCQ").questions(new java.util.ArrayList<>(List.of(mcq))).build());
        stubTemplate(template);

        TestCaseRequest tc = new TestCaseRequest();
        tc.setHidden(false); tc.setInput("x"); tc.setExpectedOutput("y");

        assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.addTestCase("template-1", "s1", "q1", tc, RECRUITER_ID, false));
    }

    @Test
    void deleteTestCase_removesOnlyTheTargetedOne() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion coding = AssessmentQuestion.builder().questionId("q1").type(QuestionType.CODING).title("Sum")
                .codingProblem(CodingProblem.builder().testCases(new java.util.ArrayList<>(List.of(
                        TestCase.builder().testCaseId("t1").hidden(false).build(),
                        TestCase.builder().testCaseId("t2").hidden(true).build()
                ))).build())
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("Coding").questions(new java.util.ArrayList<>(List.of(coding))).build());
        stubTemplate(template);

        AssessmentTemplateResponse response = templateService.deleteTestCase("template-1", "s1", "q1", "t1", RECRUITER_ID, false);

        List<TestCase> remaining = response.getSections().get(0).getQuestions().get(0).getCodingProblem().getTestCases();
        assertEquals(1, remaining.size());
        assertEquals("t2", remaining.get(0).getTestCaseId());
    }

    @Test
    void reorderSections_rejectsAnIdSetThatDoesNotMatch() {
        AssessmentTemplate template = draftTemplate();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("A").questions(new java.util.ArrayList<>()).build());
        template.getSections().add(AssessmentSection.builder().sectionId("s2").title("B").questions(new java.util.ArrayList<>()).build());
        stubTemplate(template);

        ReorderRequest badRequest = new ReorderRequest();
        badRequest.setOrderedIds(List.of("s1")); // missing s2 — must be rejected, not silently applied

        assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.reorderSections("template-1", badRequest, RECRUITER_ID, false));
    }

    @Test
    void reorderSections_appliesValidNewOrder() {
        AssessmentTemplate template = draftTemplate();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("A").order(0).questions(new java.util.ArrayList<>()).build());
        template.getSections().add(AssessmentSection.builder().sectionId("s2").title("B").order(1).questions(new java.util.ArrayList<>()).build());
        stubTemplate(template);

        ReorderRequest request = new ReorderRequest();
        request.setOrderedIds(List.of("s2", "s1"));

        AssessmentTemplateResponse response = templateService.reorderSections("template-1", request, RECRUITER_ID, false);

        assertEquals("s2", response.getSections().get(0).getSectionId());
        assertEquals(0, response.getSections().get(0).getOrder());
        assertEquals("s1", response.getSections().get(1).getSectionId());
        assertEquals(1, response.getSections().get(1).getOrder());
    }

    @Test
    void deleteSection_renumbersRemainingSections() {
        AssessmentTemplate template = draftTemplate();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("A").order(0).questions(new java.util.ArrayList<>()).build());
        template.getSections().add(AssessmentSection.builder().sectionId("s2").title("B").order(1).questions(new java.util.ArrayList<>()).build());
        template.getSections().add(AssessmentSection.builder().sectionId("s3").title("C").order(2).questions(new java.util.ArrayList<>()).build());
        stubTemplate(template);

        AssessmentTemplateResponse response = templateService.deleteSection("template-1", "s2", RECRUITER_ID, false);

        assertEquals(2, response.getSections().size());
        assertEquals("s1", response.getSections().get(0).getSectionId());
        assertEquals(0, response.getSections().get(0).getOrder());
        assertEquals("s3", response.getSections().get(1).getSectionId());
        assertEquals(1, response.getSections().get(1).getOrder(), "remaining sections must be renumbered contiguously");
    }

    // ---------- Publish validation ----------

    @Test
    void publish_failsWithNoSections() {
        AssessmentTemplate template = draftTemplate();
        stubTemplate(template);

        AssessmentNotEligibleException ex = assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.publishTemplate("template-1", RECRUITER_ID, false));
        assertTrue(ex.getMessage().contains("At least one section"));
        verify(templateRepository, never()).save(argThat(t -> t.getStatus() == AssessmentTemplateStatus.PUBLISHED));
    }

    @Test
    void publish_failsWhenCodingQuestionHasNoTestCases() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion coding = AssessmentQuestion.builder().questionId("q1").type(QuestionType.CODING).title("Sum").marks(10)
                .codingProblem(CodingProblem.builder().problemStatement("Sum two numbers").testCases(new java.util.ArrayList<>()).allowedLanguages(List.of("python")).build())
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("Coding").questions(new java.util.ArrayList<>(List.of(coding))).build());
        stubTemplate(template);

        AssessmentNotEligibleException ex = assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.publishTemplate("template-1", RECRUITER_ID, false));
        assertTrue(ex.getMessage().contains("no test cases"));
    }

    @Test
    void publish_failsWhenSingleChoiceHasNoCorrectOption() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion mcq = AssessmentQuestion.builder().questionId("q1").type(QuestionType.SINGLE_CHOICE).title("Pick one").marks(5)
                .options(List.of(
                        QuestionOption.builder().optionId("o1").text("A").correct(false).build(),
                        QuestionOption.builder().optionId("o2").text("B").correct(false).build()))
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("MCQ").questions(new java.util.ArrayList<>(List.of(mcq))).build());
        stubTemplate(template);

        AssessmentNotEligibleException ex = assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.publishTemplate("template-1", RECRUITER_ID, false));
        assertTrue(ex.getMessage().contains("exactly one correct option"));
    }

    @Test
    void publish_failsWhenSingleChoiceHasTwoCorrectOptions() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion mcq = AssessmentQuestion.builder().questionId("q1").type(QuestionType.SINGLE_CHOICE).title("Pick one").marks(5)
                .options(List.of(
                        QuestionOption.builder().optionId("o1").text("A").correct(true).build(),
                        QuestionOption.builder().optionId("o2").text("B").correct(true).build()))
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("MCQ").questions(new java.util.ArrayList<>(List.of(mcq))).build());
        stubTemplate(template);

        assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.publishTemplate("template-1", RECRUITER_ID, false));
    }

    @Test
    void publish_failsWhenSqlMissingExpectedResultQuery() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion sql = AssessmentQuestion.builder().questionId("q1").type(QuestionType.SQL).title("Top earners").marks(10)
                .sqlProblem(SqlProblem.builder().schemaScript("CREATE TABLE t (...)").seedDataScript("INSERT ...").expectedResultQuery(null).build())
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("SQL").questions(new java.util.ArrayList<>(List.of(sql))).build());
        stubTemplate(template);

        AssessmentNotEligibleException ex = assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.publishTemplate("template-1", RECRUITER_ID, false));
        assertTrue(ex.getMessage().contains("schema, seed data, or expected-result query"));
    }

    @Test
    void publish_succeedsWithACompleteValidTemplate() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion coding = AssessmentQuestion.builder().questionId("q1").type(QuestionType.CODING).title("Sum").marks(10)
                .codingProblem(CodingProblem.builder().problemStatement("Sum two numbers")
                        .testCases(List.of(TestCase.builder().testCaseId("t1").hidden(true).input("1 2").expectedOutput("3").build()))
                        .allowedLanguages(List.of("python")).build())
                .build();
        AssessmentQuestion mcq = AssessmentQuestion.builder().questionId("q2").type(QuestionType.SINGLE_CHOICE).title("Pick one").marks(5)
                .options(List.of(
                        QuestionOption.builder().optionId("o1").text("A").correct(true).build(),
                        QuestionOption.builder().optionId("o2").text("B").correct(false).build()))
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("Mixed")
                .questions(new java.util.ArrayList<>(List.of(coding, mcq))).build());
        stubTemplate(template);

        AssessmentTemplateResponse response = templateService.publishTemplate("template-1", RECRUITER_ID, false);

        assertEquals(AssessmentTemplateStatus.PUBLISHED, response.getStatus());
        assertNotNull(response.getPublishedAt());
    }

    @Test
    void publish_failsWhenTemplateIsNotDraft() {
        AssessmentTemplate template = draftTemplate();
        template.setStatus(AssessmentTemplateStatus.PUBLISHED);
        stubTemplate(template);

        assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.publishTemplate("template-1", RECRUITER_ID, false));
    }

    // ---------- Archive / lock / clone ----------

    @Test
    void archive_transitionsFromPublishedAndRecordsHistory() {
        AssessmentTemplate template = draftTemplate();
        template.setStatus(AssessmentTemplateStatus.PUBLISHED);
        stubTemplate(template);

        AssessmentTemplateResponse response = templateService.archiveTemplate("template-1", RECRUITER_ID, false);

        assertEquals(AssessmentTemplateStatus.ARCHIVED, response.getStatus());
        assertNotNull(response.getArchivedAt());
    }

    @Test
    void cannotEditAnArchivedTemplate() {
        AssessmentTemplate template = draftTemplate();
        template.setStatus(AssessmentTemplateStatus.ARCHIVED);
        stubTemplate(template);

        SectionRequest request = new SectionRequest();
        request.setTitle("New section");

        assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.addSection("template-1", request, RECRUITER_ID, false));
    }

    @Test
    void cannotEditATemplateThatAlreadyHasAssignments() {
        AssessmentTemplate template = draftTemplate();
        template.setStatus(AssessmentTemplateStatus.PUBLISHED);
        // Set directly rather than mocking a repository call: `locked` is now maintained by
        // AssessmentAssignmentService's atomic conditional update (see AssessmentTemplate.locked's
        // Javadoc), not read live from AssessmentAssignmentRepository — assertMutable just checks
        // this field on whatever template it's handed.
        template.setLocked(true);
        stubTemplate(template);

        SectionRequest request = new SectionRequest();
        request.setTitle("New section");

        AssessmentNotEligibleException ex = assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.addSection("template-1", request, RECRUITER_ID, false));
        assertTrue(ex.getMessage().contains("clone"));
    }

    @Test
    void cloneTemplate_deepCopiesContentWithFreshIdsAndResetsToDraft() {
        AssessmentTemplate source = draftTemplate();
        source.setStatus(AssessmentTemplateStatus.PUBLISHED);
        // Locked (real assignments exist) — set directly on the entity, not via a mocked
        // repository call; see the comment on cannotEditATemplateThatAlreadyHasAssignments for
        // why. This is also exactly WHY a recruiter would clone rather than edit directly.
        source.setLocked(true);
        AssessmentQuestion coding = AssessmentQuestion.builder().questionId("q1").type(QuestionType.CODING).title("Sum").marks(10)
                .codingProblem(CodingProblem.builder()
                        .testCases(List.of(TestCase.builder().testCaseId("t1").hidden(true).input("1 2").expectedOutput("3").build()))
                        .build())
                .build();
        AssessmentQuestion mcq = AssessmentQuestion.builder().questionId("q2").type(QuestionType.SINGLE_CHOICE).title("Pick one").marks(5)
                .options(List.of(
                        QuestionOption.builder().optionId("o1").text("A").correct(true).order(0).build(),
                        QuestionOption.builder().optionId("o2").text("B").correct(false).order(1).build()))
                .build();
        source.getSections().add(AssessmentSection.builder().sectionId("s1").title("Coding")
                .questions(new java.util.ArrayList<>(List.of(coding, mcq))).build());
        stubTemplate(source);

        ArgumentCaptor<AssessmentTemplate> savedCaptor = ArgumentCaptor.forClass(AssessmentTemplate.class);
        AssessmentTemplateResponse response = templateService.cloneTemplate("template-1", RECRUITER_ID, false);
        verify(templateRepository).save(savedCaptor.capture());
        AssessmentTemplate saved = savedCaptor.getValue();

        assertEquals(AssessmentTemplateStatus.DRAFT, response.getStatus());
        assertFalse(saved.isLocked(), "a clone must start fully unlocked regardless of the source's lock state");
        assertNotEquals("template-1", saved.getTemplateId());
        assertEquals("Backend Round (Copy)", saved.getTitle());
        assertNotEquals("s1", saved.getSections().get(0).getSectionId());
        assertNotEquals("q1", saved.getSections().get(0).getQuestions().get(0).getQuestionId());
        assertNotEquals("t1", saved.getSections().get(0).getQuestions().get(0).getCodingProblem().getTestCases().get(0).getTestCaseId());
        List<QuestionOption> clonedOptions = saved.getSections().get(0).getQuestions().get(1).getOptions();
        assertNotEquals("o1", clonedOptions.get(0).getOptionId());
        assertNotEquals("o2", clonedOptions.get(1).getOptionId());
        assertNotEquals(clonedOptions.get(0).getOptionId(), clonedOptions.get(1).getOptionId(), "cloned options must not collide with each other either");
        // Content itself is preserved even though every id changed.
        assertEquals("1 2", saved.getSections().get(0).getQuestions().get(0).getCodingProblem().getTestCases().get(0).getInput());
        assertEquals("A", clonedOptions.get(0).getText());
        assertTrue(clonedOptions.get(0).isCorrect());
    }

    // ---------- Cross-recruiter / not-found ----------

    @Test
    void recruiterCannotAccessAnotherRecruitersTemplate() {
        AssessmentTemplate template = draftTemplate();
        stubTemplate(template);

        assertThrows(AccessDeniedException.class, () ->
                templateService.getTemplate("template-1", OTHER_RECRUITER_ID, false));
    }

    @Test
    void adminCanAccessAnyRecruitersTemplate() {
        AssessmentTemplate template = draftTemplate();
        stubTemplate(template);

        assertDoesNotThrow(() -> templateService.getTemplate("template-1", "admin-1", true));
    }

    @Test
    void unknownTemplateIdIs404() {
        when(templateRepository.findByTemplateId("nope")).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () ->
                templateService.getTemplate("nope", RECRUITER_ID, false));
    }

    @Test
    void unknownSectionIdIs404() {
        AssessmentTemplate template = draftTemplate();
        stubTemplate(template);

        SectionRequest request = new SectionRequest();
        request.setTitle("x");

        assertThrows(ResourceNotFoundException.class, () ->
                templateService.updateSection("template-1", "no-such-section", request, RECRUITER_ID, false));
    }

    // ---------- Tenant isolation at every child-resource level (Phase 3 verification #3) ----------
    // getOwnedTemplate() is the single choke point every one of these goes through; these tests
    // exist to CONFIRM that holds all the way down to test-case operations, not just assert it.

    @Test
    void recruiterCannotAddQuestionToAnotherRecruitersTemplate() {
        AssessmentTemplate template = draftTemplate();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("A").questions(new java.util.ArrayList<>()).build());
        stubTemplate(template);

        QuestionRequest request = new QuestionRequest();
        request.setType(QuestionType.DESCRIPTIVE);
        request.setTitle("Explain X");

        assertThrows(AccessDeniedException.class, () ->
                templateService.addQuestion("template-1", "s1", request, OTHER_RECRUITER_ID, false));
    }

    @Test
    void recruiterCannotAddTestCaseToAnotherRecruitersQuestion() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion coding = AssessmentQuestion.builder().questionId("q1").type(QuestionType.CODING).title("Sum")
                .codingProblem(CodingProblem.builder().testCases(new java.util.ArrayList<>()).build()).build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("Coding").questions(new java.util.ArrayList<>(List.of(coding))).build());
        stubTemplate(template);

        TestCaseRequest tc = new TestCaseRequest();
        tc.setHidden(false); tc.setInput("x"); tc.setExpectedOutput("y");

        assertThrows(AccessDeniedException.class, () ->
                templateService.addTestCase("template-1", "s1", "q1", tc, OTHER_RECRUITER_ID, false));
        // Confirms the rejection happens BEFORE any mutation — the question's test cases are untouched.
        assertTrue(template.getSections().get(0).getQuestions().get(0).getCodingProblem().getTestCases().isEmpty());
    }

    @Test
    void recruiterCannotDeleteAnotherRecruitersSection() {
        AssessmentTemplate template = draftTemplate();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("A").questions(new java.util.ArrayList<>()).build());
        stubTemplate(template);

        assertThrows(AccessDeniedException.class, () ->
                templateService.deleteSection("template-1", "s1", OTHER_RECRUITER_ID, false));
        assertEquals(1, template.getSections().size(), "section must survive an unauthorized delete attempt");
    }

    // ---------- Locked blocks mutation at every level (Phase 3 verification #7) ----------
    // addSection's version of this was already covered above; these extend the same guarantee to
    // question, reorder, and test-case operations specifically, since each is its own code path.

    @Test
    void lockedTemplateBlocksAddingAQuestion() {
        AssessmentTemplate template = draftTemplate();
        template.setStatus(AssessmentTemplateStatus.PUBLISHED);
        template.setLocked(true);
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("A").questions(new java.util.ArrayList<>()).build());
        stubTemplate(template);

        QuestionRequest request = new QuestionRequest();
        request.setType(QuestionType.DESCRIPTIVE);
        request.setTitle("Explain X");

        assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.addQuestion("template-1", "s1", request, RECRUITER_ID, false));
    }

    @Test
    void lockedTemplateBlocksReorderingSections() {
        AssessmentTemplate template = draftTemplate();
        template.setStatus(AssessmentTemplateStatus.PUBLISHED);
        template.setLocked(true);
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("A").order(0).questions(new java.util.ArrayList<>()).build());
        template.getSections().add(AssessmentSection.builder().sectionId("s2").title("B").order(1).questions(new java.util.ArrayList<>()).build());
        stubTemplate(template);

        ReorderRequest request = new ReorderRequest();
        request.setOrderedIds(List.of("s2", "s1"));

        assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.reorderSections("template-1", request, RECRUITER_ID, false));
    }

    @Test
    void lockedTemplateBlocksDeletingATestCase() {
        AssessmentTemplate template = draftTemplate();
        template.setStatus(AssessmentTemplateStatus.PUBLISHED);
        template.setLocked(true);
        AssessmentQuestion coding = AssessmentQuestion.builder().questionId("q1").type(QuestionType.CODING).title("Sum")
                .codingProblem(CodingProblem.builder().testCases(new java.util.ArrayList<>(List.of(
                        TestCase.builder().testCaseId("t1").hidden(false).build()))).build())
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("Coding").questions(new java.util.ArrayList<>(List.of(coding))).build());
        stubTemplate(template);

        assertThrows(AssessmentNotEligibleException.class, () ->
                templateService.deleteTestCase("template-1", "s1", "q1", "t1", RECRUITER_ID, false));
    }

    // ---------- Every mutation endpoint, swept in one parameterized pass (Phase 3/4 closure pass #8) ----------
    // The three tests above cover addQuestion/reorderSections/deleteTestCase individually and predate
    // this sweep; kept as-is since they still pass and read fine standalone. This test exists because
    // assertMutable() is called from 12 separate methods — proving 3 of them reject a locked template
    // says nothing about whether the other 9 remembered to call it too. `assertMutable` runs as the
    // very first statement in every one of these methods (verified by reading each one), before any
    // request field is ever touched, so a bare `new ...Request()` is safe for all twelve — none of
    // these calls can reach far enough to NPE on an unset field.

    private AssessmentTemplate lockedTemplateWithOneOfEverything() {
        AssessmentQuestion coding = AssessmentQuestion.builder().questionId("q1").type(QuestionType.CODING).title("Sum")
                .codingProblem(CodingProblem.builder().testCases(new java.util.ArrayList<>(List.of(
                        TestCase.builder().testCaseId("t1").hidden(false).build()))).build())
                .build();
        AssessmentTemplate template = draftTemplate();
        template.setStatus(AssessmentTemplateStatus.PUBLISHED);
        template.setLocked(true);
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("Coding").order(0)
                .questions(new java.util.ArrayList<>(List.of(coding))).build());
        return template;
    }

    private static Stream<String> allMutationEndpointNames() {
        return Stream.of("updateTemplate", "addSection", "updateSection", "deleteSection", "reorderSections",
                "addQuestion", "updateQuestion", "deleteQuestion", "reorderQuestions",
                "addTestCase", "updateTestCase", "deleteTestCase");
    }

    @ParameterizedTest(name = "{0} must reject a locked template")
    @MethodSource("allMutationEndpointNames")
    void everyMutationEndpoint_rejectsALockedTemplate(String endpointName) {
        stubTemplate(lockedTemplateWithOneOfEverything());

        Executable action = switch (endpointName) {
            case "updateTemplate" -> () -> templateService.updateTemplate("template-1", new UpdateTemplateRequest(), RECRUITER_ID, false);
            case "addSection" -> () -> templateService.addSection("template-1", new SectionRequest(), RECRUITER_ID, false);
            case "updateSection" -> () -> templateService.updateSection("template-1", "s1", new SectionRequest(), RECRUITER_ID, false);
            case "deleteSection" -> () -> templateService.deleteSection("template-1", "s1", RECRUITER_ID, false);
            case "reorderSections" -> () -> templateService.reorderSections("template-1", new ReorderRequest(), RECRUITER_ID, false);
            case "addQuestion" -> () -> templateService.addQuestion("template-1", "s1", new QuestionRequest(), RECRUITER_ID, false);
            case "updateQuestion" -> () -> templateService.updateQuestion("template-1", "s1", "q1", new QuestionRequest(), RECRUITER_ID, false);
            case "deleteQuestion" -> () -> templateService.deleteQuestion("template-1", "s1", "q1", RECRUITER_ID, false);
            case "reorderQuestions" -> () -> templateService.reorderQuestions("template-1", "s1", new ReorderRequest(), RECRUITER_ID, false);
            case "addTestCase" -> () -> templateService.addTestCase("template-1", "s1", "q1", new TestCaseRequest(), RECRUITER_ID, false);
            case "updateTestCase" -> () -> templateService.updateTestCase("template-1", "s1", "q1", "t1", new TestCaseRequest(), RECRUITER_ID, false);
            case "deleteTestCase" -> () -> templateService.deleteTestCase("template-1", "s1", "q1", "t1", RECRUITER_ID, false);
            default -> throw new IllegalArgumentException("Unmapped endpoint in test parameterization: " + endpointName);
        };

        assertThrows(AssessmentNotEligibleException.class, action, endpointName + " must throw when the template is locked");
    }

    @ParameterizedTest(name = "{0} must also reject an archived template")
    @MethodSource("allMutationEndpointNames")
    void everyMutationEndpoint_rejectsAnArchivedTemplateEvenWhenNotLocked(String endpointName) {
        AssessmentTemplate template = lockedTemplateWithOneOfEverything();
        template.setLocked(false);
        template.setStatus(AssessmentTemplateStatus.ARCHIVED);
        stubTemplate(template);

        Executable action = switch (endpointName) {
            case "updateTemplate" -> () -> templateService.updateTemplate("template-1", new UpdateTemplateRequest(), RECRUITER_ID, false);
            case "addSection" -> () -> templateService.addSection("template-1", new SectionRequest(), RECRUITER_ID, false);
            case "updateSection" -> () -> templateService.updateSection("template-1", "s1", new SectionRequest(), RECRUITER_ID, false);
            case "deleteSection" -> () -> templateService.deleteSection("template-1", "s1", RECRUITER_ID, false);
            case "reorderSections" -> () -> templateService.reorderSections("template-1", new ReorderRequest(), RECRUITER_ID, false);
            case "addQuestion" -> () -> templateService.addQuestion("template-1", "s1", new QuestionRequest(), RECRUITER_ID, false);
            case "updateQuestion" -> () -> templateService.updateQuestion("template-1", "s1", "q1", new QuestionRequest(), RECRUITER_ID, false);
            case "deleteQuestion" -> () -> templateService.deleteQuestion("template-1", "s1", "q1", RECRUITER_ID, false);
            case "reorderQuestions" -> () -> templateService.reorderQuestions("template-1", "s1", new ReorderRequest(), RECRUITER_ID, false);
            case "addTestCase" -> () -> templateService.addTestCase("template-1", "s1", "q1", new TestCaseRequest(), RECRUITER_ID, false);
            case "updateTestCase" -> () -> templateService.updateTestCase("template-1", "s1", "q1", "t1", new TestCaseRequest(), RECRUITER_ID, false);
            case "deleteTestCase" -> () -> templateService.deleteTestCase("template-1", "s1", "q1", "t1", RECRUITER_ID, false);
            default -> throw new IllegalArgumentException("Unmapped endpoint in test parameterization: " + endpointName);
        };

        assertThrows(AssessmentNotEligibleException.class, action, endpointName + " must throw when the template is archived");
    }

    /**
     * The counterpart to the two sweeps above: clone, archive, and read (get) are deliberately
     * EXEMPT from assertMutable — a locked template must still be cloneable (the documented way to
     * keep editing), archivable (stopping further assignment shouldn't require first being
     * unlocked, which is impossible anyway), and always readable/previewable. publishTemplate is
     * exempt too, but for a different reason: it only ever runs on a DRAFT template (enforced by
     * its own status check), and nothing sets `locked` true before a template is first published,
     * so the two states never actually coincide in practice.
     */
    @Test
    void cloneArchiveAndReadRemainAvailableOnALockedTemplate() {
        AssessmentTemplate template = lockedTemplateWithOneOfEverything();
        stubTemplate(template);

        assertDoesNotThrow(() -> templateService.getTemplate("template-1", RECRUITER_ID, false), "read must always work, locked or not");
        assertDoesNotThrow(() -> templateService.cloneTemplate("template-1", RECRUITER_ID, false), "clone must always work, locked or not");
        assertDoesNotThrow(() -> templateService.archiveTemplate("template-1", RECRUITER_ID, false), "archive must not require the template to be unlocked first");
    }

    // ---------- Merge preserves unless explicitly modified (Phase 3 verification #5) ----------

    @Test
    void updateQuestion_omittedAllowedLanguagesAndStarterCodePreserveExistingValues() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion existing = AssessmentQuestion.builder()
                .questionId("q1").type(QuestionType.CODING).title("Sum").marks(10).order(0)
                .codingProblem(CodingProblem.builder()
                        .problemStatement("Old statement")
                        .allowedLanguages(new java.util.ArrayList<>(List.of("python", "java")))
                        .starterCode(new java.util.HashMap<>(Map.of("python", "def sum(a, b): pass")))
                        .tags(new java.util.ArrayList<>(List.of("math")))
                        .testCases(new java.util.ArrayList<>())
                        .build())
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("Coding").questions(new java.util.ArrayList<>(List.of(existing))).build());
        stubTemplate(template);

        // Only touches the time limit — every other coding-problem field is omitted (null).
        QuestionRequest update = new QuestionRequest();
        update.setType(QuestionType.CODING);
        update.setTitle("Sum");
        update.setMarks(10.0);
        CodingProblemRequest cpr = new CodingProblemRequest();
        cpr.setTimeLimitMs(2000);
        update.setCodingProblem(cpr);

        AssessmentTemplateResponse response = templateService.updateQuestion("template-1", "s1", "q1", update, RECRUITER_ID, false);

        CodingProblem updated = response.getSections().get(0).getQuestions().get(0).getCodingProblem();
        assertEquals(2000, updated.getTimeLimitMs(), "the field that was actually sent must apply");
        assertEquals("Old statement", updated.getProblemStatement(), "omitted field must be preserved");
        assertEquals(List.of("python", "java"), updated.getAllowedLanguages(), "omitted list field must be preserved, not cleared");
        assertEquals("def sum(a, b): pass", updated.getStarterCode().get("python"), "omitted map field must be preserved");
        assertEquals(List.of("math"), updated.getTags());
    }

    @Test
    void updateQuestion_explicitlyEmptyAllowedLanguagesClearsIt() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion existing = AssessmentQuestion.builder()
                .questionId("q1").type(QuestionType.CODING).title("Sum").marks(10).order(0)
                .codingProblem(CodingProblem.builder()
                        .allowedLanguages(new java.util.ArrayList<>(List.of("python")))
                        .testCases(new java.util.ArrayList<>())
                        .build())
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("Coding").questions(new java.util.ArrayList<>(List.of(existing))).build());
        stubTemplate(template);

        QuestionRequest update = new QuestionRequest();
        update.setType(QuestionType.CODING);
        update.setTitle("Sum");
        update.setMarks(10.0);
        CodingProblemRequest cpr = new CodingProblemRequest();
        cpr.setAllowedLanguages(List.of()); // explicitly present, explicitly empty
        update.setCodingProblem(cpr);

        AssessmentTemplateResponse response = templateService.updateQuestion("template-1", "s1", "q1", update, RECRUITER_ID, false);

        assertTrue(response.getSections().get(0).getQuestions().get(0).getCodingProblem().getAllowedLanguages().isEmpty(),
                "an explicitly-sent empty list must actually clear the field, not be confused with omission");
    }

    @Test
    void updateQuestion_omittedMarksPreservesExisting() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion existing = AssessmentQuestion.builder()
                .questionId("q1").type(QuestionType.DESCRIPTIVE).title("Explain X").marks(15).negativeMarks(2).order(0)
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("Descriptive").questions(new java.util.ArrayList<>(List.of(existing))).build());
        stubTemplate(template);

        QuestionRequest update = new QuestionRequest();
        update.setType(QuestionType.DESCRIPTIVE);
        update.setTitle("Explain X (reworded)");
        // marks/negativeMarks left null entirely — must not silently reset to 0.

        AssessmentTemplateResponse response = templateService.updateQuestion("template-1", "s1", "q1", update, RECRUITER_ID, false);

        AssessmentQuestion updated = response.getSections().get(0).getQuestions().get(0);
        assertEquals(15.0, updated.getMarks(), "omitted marks must not silently reset to zero");
        assertEquals(2.0, updated.getNegativeMarks());
    }

    @Test
    void updateTestCase_omittedFieldsPreserveExistingValues() {
        AssessmentTemplate template = draftTemplate();
        AssessmentQuestion coding = AssessmentQuestion.builder().questionId("q1").type(QuestionType.CODING).title("Sum")
                .codingProblem(CodingProblem.builder().testCases(new java.util.ArrayList<>(List.of(
                        TestCase.builder().testCaseId("t1").hidden(true).input("1 2").expectedOutput("3").marks(5).build()
                ))).build())
                .build();
        template.getSections().add(AssessmentSection.builder().sectionId("s1").title("Coding").questions(new java.util.ArrayList<>(List.of(coding))).build());
        stubTemplate(template);

        // Only flips visibility; input/output/marks omitted entirely.
        TestCaseRequest update = new TestCaseRequest();
        update.setHidden(false);

        AssessmentTemplateResponse response = templateService.updateTestCase("template-1", "s1", "q1", "t1", update, RECRUITER_ID, false);

        TestCase updated = response.getSections().get(0).getQuestions().get(0).getCodingProblem().getTestCases().get(0);
        assertFalse(updated.isHidden());
        assertEquals("1 2", updated.getInput(), "omitted input must be preserved");
        assertEquals("3", updated.getExpectedOutput(), "omitted expectedOutput must be preserved");
        assertEquals(5.0, updated.getMarks(), "omitted marks must be preserved");
    }

    // ---------- listMyTemplates: real backend-driven filtering/pagination (Phase 3/4 closure pass) ----------

    private Pageable pageable() {
        return PageRequest.of(0, 20, Sort.by(Sort.Direction.DESC, "updatedAt"));
    }

    @Test
    void listMyTemplates_alwaysScopesTheQueryToTheGivenRecruiterId() {
        when(mongoTemplate.count(any(Query.class), eq(AssessmentTemplate.class))).thenReturn(0L);
        when(mongoTemplate.find(any(Query.class), eq(AssessmentTemplate.class))).thenReturn(List.of());

        templateService.listMyTemplates(RECRUITER_ID, null, null, pageable());

        ArgumentCaptor<Query> queryCaptor = ArgumentCaptor.forClass(Query.class);
        verify(mongoTemplate).find(queryCaptor.capture(), eq(AssessmentTemplate.class));
        org.bson.Document queryDoc = queryCaptor.getValue().getQueryObject();
        assertEquals(RECRUITER_ID, queryDoc.get("recruiterId"),
                "recruiterId scoping must be applied unconditionally — never optional, never client-controlled");
        assertFalse(queryDoc.containsKey("status"), "no status filter should be present when none was requested");
        assertFalse(queryDoc.containsKey("title"), "no search filter should be present when none was requested");
    }

    @Test
    void listMyTemplates_appliesStatusFilterWhenProvided() {
        when(mongoTemplate.count(any(Query.class), eq(AssessmentTemplate.class))).thenReturn(0L);
        when(mongoTemplate.find(any(Query.class), eq(AssessmentTemplate.class))).thenReturn(List.of());

        templateService.listMyTemplates(RECRUITER_ID, null, AssessmentTemplateStatus.PUBLISHED, pageable());

        ArgumentCaptor<Query> queryCaptor = ArgumentCaptor.forClass(Query.class);
        verify(mongoTemplate).find(queryCaptor.capture(), eq(AssessmentTemplate.class));
        assertEquals(AssessmentTemplateStatus.PUBLISHED, queryCaptor.getValue().getQueryObject().get("status"));
    }

    @Test
    void listMyTemplates_escapesRegexMetacharactersInSearchInsteadOfInterpretingThem() {
        when(mongoTemplate.count(any(Query.class), eq(AssessmentTemplate.class))).thenReturn(0L);
        when(mongoTemplate.find(any(Query.class), eq(AssessmentTemplate.class))).thenReturn(List.of());

        templateService.listMyTemplates(RECRUITER_ID, "C++ (Advanced)", null, pageable());

        ArgumentCaptor<Query> queryCaptor = ArgumentCaptor.forClass(Query.class);
        verify(mongoTemplate).find(queryCaptor.capture(), eq(AssessmentTemplate.class));
        Object titleCriteria = queryCaptor.getValue().getQueryObject().get("title");
        assertNotNull(titleCriteria, "a search term must produce a title filter");
        // Pattern.quote wraps the literal text in \Q...\E — asserting that marker is present (and
        // the raw metacharacters aren't sitting there un-escaped) is what proves "C++ (Advanced)"
        // is matched literally rather than parsed as a regex with special meaning for + and ().
        assertTrue(titleCriteria.toString().contains("\\Q") && titleCriteria.toString().contains("C++ (Advanced)"),
                "search term must be Pattern.quote-escaped, not passed through as a raw regex: " + titleCriteria);
    }

    @Test
    void listMyTemplates_blankSearchProducesNoTitleFilterAtAll() {
        when(mongoTemplate.count(any(Query.class), eq(AssessmentTemplate.class))).thenReturn(0L);
        when(mongoTemplate.find(any(Query.class), eq(AssessmentTemplate.class))).thenReturn(List.of());

        templateService.listMyTemplates(RECRUITER_ID, "   ", null, pageable());

        ArgumentCaptor<Query> queryCaptor = ArgumentCaptor.forClass(Query.class);
        verify(mongoTemplate).find(queryCaptor.capture(), eq(AssessmentTemplate.class));
        assertFalse(queryCaptor.getValue().getQueryObject().containsKey("title"), "whitespace-only search must be treated as no search");
    }

    @Test
    void listMyTemplates_mapsContentAndComputesTotalsFromMongoTemplateResults() {
        AssessmentTemplate t = draftTemplate();
        when(mongoTemplate.count(any(Query.class), eq(AssessmentTemplate.class))).thenReturn(45L);
        when(mongoTemplate.find(any(Query.class), eq(AssessmentTemplate.class))).thenReturn(List.of(t));

        PageResponse<AssessmentTemplateSummaryResponse> result =
                templateService.listMyTemplates(RECRUITER_ID, null, null, PageRequest.of(0, 20));

        assertEquals(1, result.getContent().size());
        assertEquals("template-1", result.getContent().get(0).getTemplateId());
        assertEquals(45L, result.getTotalElements());
        assertEquals(3, result.getTotalPages(), "45 results at page size 20 must round up to 3 pages");
        assertEquals(0, result.getPage());
        assertEquals(20, result.getSize());
    }
}
