from app.models.job_requirements import JobRequirements
from app.models.parsed_resume import Education, Experience, ParsedResume, Project
from app.scoring.ats_engine import score_application


def _resume(**overrides) -> ParsedResume:
    defaults = dict(
        programming_languages=["Java"],
        frameworks=["Spring Boot"],
        databases=["MySQL"],
        cloud_technologies=["AWS"],
        education=[Education(degree="BTech", branch="CSE")],
        years_of_experience=2.0,
    )
    defaults.update(overrides)
    return ParsedResume(**defaults)


def _job(**overrides) -> JobRequirements:
    defaults = dict(job_id="job-1", title="Software Engineer")
    defaults.update(overrides)
    return JobRequirements(**defaults)


def test_full_required_skill_match_scores_full_forty_points():
    resume = _resume()
    job = _job(skills=["Java", "Spring Boot"])
    result = score_application("a1", "job-1", "c1", "r1", resume, job)
    assert result.required_skills.score == 40.0
    assert set(result.matched_required_skills) == {"Java", "Spring Boot"}
    assert result.missing_required_skills == []


def test_partial_required_skill_match_is_proportional():
    resume = _resume()
    job = _job(skills=["Java", "Kubernetes"])  # candidate has one of two
    result = score_application("a2", "job-1", "c1", "r1", resume, job)
    assert result.required_skills.score == 20.0  # 1/2 of 40
    assert result.missing_required_skills == ["Kubernetes"]


def test_no_required_skills_listed_awards_full_marks():
    resume = _resume()
    job = _job(skills=[])
    result = score_application("a3", "job-1", "c1", "r1", resume, job)
    assert result.required_skills.score == 40.0


def test_skill_aliases_match_across_resume_and_job_wording():
    resume = _resume(programming_languages=["JS"])
    job = _job(skills=["JavaScript"])
    result = score_application("a4", "job-1", "c1", "r1", resume, job)
    assert result.required_skills.score == 40.0


def test_unrelated_skill_is_never_falsely_matched():
    resume = _resume(programming_languages=["Python"])
    job = _job(skills=["Java"])
    result = score_application("a5", "job-1", "c1", "r1", resume, job)
    assert result.required_skills.score == 0.0
    assert result.missing_required_skills == ["Java"]


class TestExperienceScoring:
    """Regression coverage for the `experience_min=0` bug: 0 is a real, meaningful value
    ("freshers welcome") and must not be treated the same as "no minimum specified"."""

    def test_zero_minimum_is_entry_level_not_unset(self):
        resume = _resume(years_of_experience=0.0)
        job = _job(experience_min=0)
        result = score_application("a6", "job-1", "c1", "r1", resume, job)
        assert result.experience.score == 15.0
        assert "entry-level" in result.experience.detail.lower()

    def test_unset_minimum_awards_full_marks(self):
        resume = _resume(years_of_experience=0.0)
        job = _job(experience_min=None)
        result = score_application("a7", "job-1", "c1", "r1", resume, job)
        assert result.experience.score == 15.0
        assert "no minimum" in result.experience.detail.lower()

    def test_below_minimum_gets_proportional_partial_credit(self):
        resume = _resume(years_of_experience=1.5)
        job = _job(experience_min=3)
        result = score_application("a8", "job-1", "c1", "r1", resume, job)
        assert result.experience.score == 7.5  # 15 * (1.5/3)

    def test_missing_years_gets_half_credit_not_zero(self):
        resume = _resume(years_of_experience=None)
        job = _job(experience_min=2)
        result = score_application("a9", "job-1", "c1", "r1", resume, job)
        assert result.experience.score == 7.5  # half of 15
        assert "could not determine" in result.experience.detail.lower()


class TestEducationScoring:
    def test_degree_and_branch_both_match_full_marks(self):
        resume = _resume()
        job = _job(required_degrees=["BTech"], required_branches=["CSE"])
        result = score_application("a10", "job-1", "c1", "r1", resume, job)
        assert result.education.score == 10.0

    def test_only_degree_matches_partial_credit(self):
        resume = _resume(education=[Education(degree="BTech", branch="ECE")])
        job = _job(required_degrees=["BTech"], required_branches=["CSE"])
        result = score_application("a11", "job-1", "c1", "r1", resume, job)
        assert result.education.score == 6.0  # degree only

    def test_no_requirement_awards_full_marks(self):
        resume = _resume(education=[])
        job = _job()
        result = score_application("a12", "job-1", "c1", "r1", resume, job)
        assert result.education.score == 10.0


class TestDomainScoring:
    """Domain relevance runs on real sentence-embedding cosine similarity (semantic_similarity.py)
    rather than keyword overlap. Embedding scores for arbitrary text pairs aren't hand-predictable
    the way ratio/set-based categories are, so these assert relative and structural properties —
    a genuinely related resume/job pair scores higher than a genuinely unrelated one — rather than
    exact values, which is the correct way to test a real model rather than a fixed formula."""

    def test_related_content_scores_higher_than_unrelated_content(self):
        related_job = _job(title="Backend Engineer",
                            description="Build scalable backend services and APIs using Java and Spring Boot.")
        related_resume = _resume(
            experience=[Experience(raw_line="Backend Engineer building scalable Java services and REST APIs")])
        related = score_application("d1", "job-1", "c1", "r1", related_resume, related_job)

        unrelated_job = _job(title="Pastry Chef",
                              description="Prepare French pastries and wedding cakes in a professional kitchen.")
        unrelated_resume = _resume(
            experience=[Experience(raw_line="Backend Engineer building scalable Java services and REST APIs")])
        unrelated = score_application("d2", "job-1", "c1", "r1", unrelated_resume, unrelated_job)

        assert related.domain.score > unrelated.domain.score

    def test_no_job_description_awards_full_marks(self):
        resume = _resume()
        job = _job(title="", description="", responsibilities=[])
        result = score_application("d3", "job-1", "c1", "r1", resume, job)
        assert result.domain.score == 10.0
        assert "full marks" in result.domain.detail.lower()

    def test_no_resume_content_scores_zero(self):
        resume = _resume(programming_languages=[], frameworks=[], databases=[], cloud_technologies=[],
                          skills=[], experience=[], projects=[])
        job = _job(title="Backend Engineer", description="Build backend services.")
        result = score_application("d4", "job-1", "c1", "r1", resume, job)
        assert result.domain.score == 0.0

    def test_detail_message_describes_semantic_similarity_not_keywords(self):
        resume = _resume()
        job = _job(title="Backend Engineer", description="Build backend services.")
        result = score_application("d5", "job-1", "c1", "r1", resume, job)
        assert "semantic similarity" in result.domain.detail.lower()
        assert "keyword" not in result.domain.detail.lower() or "not keyword overlap" in result.domain.detail.lower()


class TestOverallCategorization:
    def test_ninety_plus_is_excellent(self):
        # Projects (10%) and domain relevance (10%) are real, separate signals that need their
        # own evidence on the resume — a bare skills list can't coast to EXCELLENT on skills
        # and education alone, by design. This candidate has to actually demonstrate all of it.
        resume = _resume(
            years_of_experience=5.0,
            experience=[Experience(job_title="Backend Engineer", company="Acme",
                                    raw_line="Backend Engineer building scalable backend systems")],
            projects=[Project(name="Order Service", technologies=["Java", "Spring Boot", "AWS"],
                               description="Backend service handling scalable order processing")],
        )
        job = _job(
            title="Backend Engineer",
            description="Build scalable backend systems as part of our engineering team.",
            skills=["Java", "Spring Boot"], preferred_skills=["AWS"],
            required_degrees=["BTech"], required_branches=["CSE"],
        )
        result = score_application("a13", "job-1", "c1", "r1", resume, job)
        assert result.overall_score >= 90
        assert result.category.value == "EXCELLENT"

    def test_low_match_below_sixty_five(self):
        resume = _resume(programming_languages=[], frameworks=[], databases=[], cloud_technologies=[],
                          education=[], years_of_experience=None)
        job = _job(skills=["Kubernetes", "Terraform"], experience_min=5,
                    required_degrees=["PhD"], required_branches=["CSE"])
        result = score_application("a14", "job-1", "c1", "r1", resume, job)
        assert result.overall_score < 65
        assert result.category.value == "LOW"

    def test_score_never_exceeds_one_hundred(self):
        resume = _resume(years_of_experience=10.0)
        job = _job(skills=["Java"], preferred_skills=["AWS"])
        result = score_application("a15", "job-1", "c1", "r1", resume, job)
        assert result.overall_score <= 100.0


class TestSuggestions:
    """Candidate self-check's core value: concrete, traceable advice, not generic filler."""

    def test_missing_required_skill_produces_named_suggestion(self):
        resume = _resume(programming_languages=["Java"])
        job = _job(skills=["Java", "Kubernetes"])
        result = score_application("a16", "job-1", "c1", "r1", resume, job)
        assert any("Kubernetes" in s for s in result.suggestions)

    def test_missing_years_suggests_stating_experience_explicitly(self):
        resume = _resume(years_of_experience=None)
        job = _job(experience_min=2)
        result = score_application("a17", "job-1", "c1", "r1", resume, job)
        assert any("years of experience" in s.lower() for s in result.suggestions)

    def test_no_projects_suggests_adding_some(self):
        resume = _resume(projects=[])
        job = _job(skills=["Java"], preferred_skills=["AWS"])
        result = score_application("a18", "job-1", "c1", "r1", resume, job)
        assert any("project" in s.lower() for s in result.suggestions)

    def test_strong_match_has_no_generic_filler_when_nothing_is_wrong(self):
        resume = _resume(
            years_of_experience=5.0,
            experience=[Experience(job_title="Backend Engineer", company="Acme", raw_line="Backend Engineer")],
            projects=[Project(name="Order Service", technologies=["Java", "Spring Boot", "AWS"],
                               description="Backend service for order processing")],
        )
        job = _job(title="Backend Engineer", description="Build backend systems.",
                    skills=["Java", "Spring Boot"], preferred_skills=["AWS"],
                    required_degrees=["BTech"], required_branches=["CSE"])
        result = score_application("a19", "job-1", "c1", "r1", resume, job)
        assert result.suggestions == ["Your resume already covers this job's key requirements well."]
