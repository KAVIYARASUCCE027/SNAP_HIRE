"""
Deterministic ATS scoring engine. This is the single most important design constraint in the
whole feature: the score must be explainable and reproducible, never an LLM's free-form guess.
Six of the seven categories are computed by a plain, auditable rule — set matching, ratio
arithmetic — never a model call; every matched/missing skill traces back to something the resume
or job actually contains. Nothing here "invents" a candidate qualification.

The one deliberate exception is domain relevance (10%), which uses a sentence-embedding model
(see semantic_similarity.py) instead of keyword overlap — a soft "is this resume even about the
same kind of work" signal where matching on *meaning* rather than exact words is the whole point
(a resume saying "NLP" against a JD saying "Natural Language Processing" is a real match that
keyword overlap missed). Required/preferred skill matching deliberately stays on the exact/alias
dictionary below rather than embeddings — similarity between two short technology names is a
known false-positive trap for hard requirements, so that stays precise by construction.

Rubric (must sum to 100): required skills 40, preferred skills 10, experience 15, education 10,
projects 10, domain relevance 10, certifications 5.
"""
from app.dictionary.skills_dictionary import normalize_skill
from app.models.ats_result import AtsResult, AtsStatus, CategoryScore, MatchCategory
from app.models.job_requirements import JobRequirements
from app.models.parsed_resume import ParsedResume
from app.scoring import semantic_similarity

_WEIGHT_REQUIRED_SKILLS = 40.0
_WEIGHT_PREFERRED_SKILLS = 10.0
_WEIGHT_EXPERIENCE = 15.0
_WEIGHT_EDUCATION = 10.0
_WEIGHT_PROJECTS = 10.0
_WEIGHT_DOMAIN = 10.0
_WEIGHT_CERTIFICATIONS = 5.0


def _resume_skill_set(resume: ParsedResume) -> set[str]:
    all_skills = (
        resume.skills + resume.programming_languages + resume.frameworks
        + resume.databases + resume.cloud_technologies + resume.tools
    )
    return {normalize_skill(s) for s in all_skills}


def _score_skill_match(required: list[str], resume_skills: set[str], weight: float, label: str) -> tuple[CategoryScore, list[str], list[str]]:
    normalized_required = [normalize_skill(s) for s in required if s and s.strip()]
    if not normalized_required:
        return (
            CategoryScore(label=label, score=weight, max_score=weight,
                           detail=f"Job listed no {label.lower()} — full marks by default."),
            [], [],
        )

    matched = [s for s in normalized_required if s in resume_skills]
    missing = [s for s in normalized_required if s not in resume_skills]
    ratio = len(matched) / len(normalized_required)
    score = round(weight * ratio, 2)

    return (
        CategoryScore(label=label, score=score, max_score=weight,
                       detail=f"{len(matched)}/{len(normalized_required)} {label.lower()} matched."),
        matched, missing,
    )


def _score_experience(resume: ParsedResume, job: JobRequirements) -> CategoryScore:
    years = resume.years_of_experience
    min_years = job.experience_min

    # `min_years is None` means the job never set an experience floor at all. `min_years == 0` is
    # a real, common, DIFFERENT value ("0-2 years", i.e. freshers welcome) — `if not min_years`
    # would treat 0 as falsy and silently collapse these two distinct cases into one bug.
    if min_years is None:
        return CategoryScore(label="Experience", score=_WEIGHT_EXPERIENCE, max_score=_WEIGHT_EXPERIENCE,
                              detail="Job specifies no minimum experience — full marks by default.")

    if years is None:
        # Don't let an extraction gap silently tank the score — flag it for the recruiter instead
        # of guessing. Half credit keeps the candidate visible in the ranked list rather than
        # burying them under a hard 0 for something the resume text may simply not state plainly.
        half = round(_WEIGHT_EXPERIENCE / 2, 2)
        return CategoryScore(label="Experience", score=half, max_score=_WEIGHT_EXPERIENCE,
                              detail="Could not determine years of experience from the resume text — recruiter should verify manually.")

    if years >= min_years:
        detail = ("Job accepts entry-level candidates (0-year minimum)." if min_years == 0
                   else f"{years} years meets the {min_years}-year minimum.")
        return CategoryScore(label="Experience", score=_WEIGHT_EXPERIENCE, max_score=_WEIGHT_EXPERIENCE, detail=detail)

    ratio = max(0.0, years / min_years)
    score = round(_WEIGHT_EXPERIENCE * ratio, 2)
    return CategoryScore(label="Experience", score=score, max_score=_WEIGHT_EXPERIENCE,
                          detail=f"{years} years is below the {min_years}-year minimum (partial credit).")


def _score_education(resume: ParsedResume, job: JobRequirements) -> CategoryScore:
    if not job.required_degrees and not job.required_branches:
        return CategoryScore(label="Education", score=_WEIGHT_EDUCATION, max_score=_WEIGHT_EDUCATION,
                              detail="Job specifies no education requirement — full marks by default.")

    resume_degrees = {e.degree for e in resume.education if e.degree}
    resume_branches = {e.branch for e in resume.education if e.branch}

    degree_ok = (not job.required_degrees) or bool(resume_degrees & set(job.required_degrees))
    branch_ok = (not job.required_branches) or bool(resume_branches & set(job.required_branches))

    degree_points = 6.0 if degree_ok else 0.0
    branch_points = 4.0 if branch_ok else 0.0
    score = round(degree_points + branch_points, 2)

    parts = []
    if job.required_degrees:
        parts.append(f"degree {'matched' if degree_ok else 'not found'}")
    if job.required_branches:
        parts.append(f"branch {'matched' if branch_ok else 'not found'}")
    return CategoryScore(label="Education", score=score, max_score=_WEIGHT_EDUCATION, detail="; ".join(parts) or "No education detected on resume.")


def _score_projects(resume: ParsedResume, job: JobRequirements) -> CategoryScore:
    relevant_skills = {normalize_skill(s) for s in (job.skills + job.preferred_skills) if s and s.strip()}
    if not relevant_skills:
        return CategoryScore(label="Projects", score=_WEIGHT_PROJECTS, max_score=_WEIGHT_PROJECTS,
                              detail="Job lists no specific skills to check project relevance against.")
    if not resume.projects:
        return CategoryScore(label="Projects", score=0.0, max_score=_WEIGHT_PROJECTS,
                              detail="No projects detected on the resume (recruiter should check the resume directly — project-section extraction is best-effort).")

    project_tech = {normalize_skill(t) for p in resume.projects for t in p.technologies}
    overlap = project_tech & relevant_skills
    ratio = min(1.0, len(overlap) / len(relevant_skills))
    score = round(_WEIGHT_PROJECTS * ratio, 2)
    return CategoryScore(label="Projects", score=score, max_score=_WEIGHT_PROJECTS,
                          detail=f"{len(resume.projects)} project(s) detected; {len(overlap)}/{len(relevant_skills)} job skills reflected in project technologies.")


def _score_domain(resume: ParsedResume, job: JobRequirements) -> CategoryScore:
    job_text = " ".join([job.title, job.description, *job.responsibilities]).strip()
    if not job_text:
        return CategoryScore(label="Domain Relevance", score=_WEIGHT_DOMAIN, max_score=_WEIGHT_DOMAIN,
                              detail="Job description too short to assess domain relevance — full marks by default.")

    resume_text = " ".join([
        resume.full_name or "", " ".join(resume.skills + resume.programming_languages + resume.frameworks),
        " ".join(e.raw_line or "" for e in resume.experience),
        " ".join((p.name + " " + (p.description or "")) for p in resume.projects),
    ]).strip()
    if not resume_text:
        return CategoryScore(label="Domain Relevance", score=0.0, max_score=_WEIGHT_DOMAIN,
                              detail="No resume content (skills, experience, or projects) available to compare against the job description.")

    similarity = semantic_similarity.text_similarity(job_text, resume_text)
    score = round(_WEIGHT_DOMAIN * similarity, 2)
    return CategoryScore(label="Domain Relevance", score=score, max_score=_WEIGHT_DOMAIN,
                          detail=f"{round(similarity * 100)}% semantic similarity between resume content and the job description (sentence-embedding cosine similarity, not keyword overlap).")


def _score_certifications(resume: ParsedResume, job: JobRequirements) -> CategoryScore:
    job_text = " ".join([job.description, *job.qualifications]).lower()
    job_mentions_certs = "certif" in job_text or "licens" in job_text

    if not job_mentions_certs:
        # No structured "required certifications" field exists on Job yet (Phase 1 scope) — this
        # category can only react to the JD's free text mentioning certifications at all.
        return CategoryScore(label="Certifications", score=_WEIGHT_CERTIFICATIONS, max_score=_WEIGHT_CERTIFICATIONS,
                              detail="Job does not call out certification requirements — full marks by default.")

    if resume.certifications:
        return CategoryScore(label="Certifications", score=_WEIGHT_CERTIFICATIONS, max_score=_WEIGHT_CERTIFICATIONS,
                              detail=f"Job mentions certifications; {len(resume.certifications)} found on resume.")

    half = round(_WEIGHT_CERTIFICATIONS / 2, 2)
    return CategoryScore(label="Certifications", score=half, max_score=_WEIGHT_CERTIFICATIONS,
                          detail="Job mentions certifications but none were detected on the resume (partial credit — extraction is best-effort).")


def _categorize(score: float) -> MatchCategory:
    if score >= 90:
        return MatchCategory.EXCELLENT
    if score >= 80:
        return MatchCategory.STRONG
    if score >= 65:
        return MatchCategory.POTENTIAL
    return MatchCategory.LOW


def _recommendation(category: MatchCategory, missing_required: list[str]) -> str:
    if category == MatchCategory.EXCELLENT:
        return "Highly Recommended — strong match across required skills, experience, and education."
    if category == MatchCategory.STRONG:
        return "Recommended — meets most requirements" + (f"; missing: {', '.join(missing_required[:3])}." if missing_required else ".")
    if category == MatchCategory.POTENTIAL:
        return "Worth reviewing — partial match" + (f"; missing required: {', '.join(missing_required[:5])}." if missing_required else ".")
    return "Low match against this job's stated requirements — recruiter judgment advised before ruling out."


def _generate_suggestions(
    required_score: CategoryScore, preferred_score: CategoryScore, experience_score: CategoryScore,
    education_score: CategoryScore, projects_score: CategoryScore, domain_score: CategoryScore,
    certifications_score: CategoryScore, missing_required: list[str], missing_preferred: list[str],
) -> list[str]:
    """
    Concrete "what to add or fix" advice, one bullet per weak category — every line traces back
    to an actual gap in the score breakdown above, never a generic "improve your resume" filler.
    Mainly useful for a candidate self-checking their own resume against a job (see
    routers/self_check.py); harmless to compute for the automatic recruiter-facing scoring too.
    """
    suggestions: list[str] = []

    if missing_required:
        suggestions.append(
            f"Add these required skills to your resume if you have hands-on experience with them: {', '.join(missing_required)}.")
    if missing_preferred:
        suggestions.append(
            f"Consider adding these preferred (nice-to-have) skills: {', '.join(missing_preferred)}.")

    if experience_score.score < experience_score.max_score:
        if "could not determine" in experience_score.detail.lower():
            suggestions.append(
                "State your total years of experience explicitly near the top of your resume (e.g. \"3 years of experience in backend development\") — it couldn't be detected automatically.")
        else:
            suggestions.append(
                "Your years of experience are below what this role is looking for — highlight any additional relevant internships, freelance work, or projects that show you're ready for it.")

    if education_score.score < education_score.max_score:
        suggestions.append(
            "Make sure your degree and field of study are stated clearly and explicitly in your education section (e.g. \"B.Tech, Computer Science\").")

    if projects_score.score < projects_score.max_score:
        if projects_score.score == 0:
            suggestions.append(
                "Add 1-2 projects to your resume — ideally ones that use this job's required or preferred skills, with the technologies named explicitly.")
        else:
            suggestions.append(
                "Expand your project descriptions to explicitly name the technologies you used, especially ones this job asks for.")

    # Threshold is deliberately low relative to the other categories' 50%-style cutoffs. Real
    # sentence-embedding cosine similarity for related-but-not-paraphrased text (a resume section
    # vs. a job description) clusters much lower than intuition suggests — measured directly
    # against this engine's own model: unrelated text scores ~5-10%, genuinely well-matched
    # short text scores ~30-60%, and only near-verbatim text approaches 90-100%. 25% reliably
    # separates "essentially unrelated" from "genuinely related, just worded differently".
    if domain_score.score < domain_score.max_score * 0.25:
        suggestions.append(
            "Your resume's wording doesn't closely match this job description's language — where genuinely true of your experience, mirror some of its key terms rather than using only synonyms.")

    if certifications_score.score < certifications_score.max_score:
        suggestions.append(
            "This job calls out certifications — add any relevant ones you hold, or consider pursuing one that matches the role.")

    if not suggestions:
        suggestions.append("Your resume already covers this job's key requirements well.")

    return suggestions


def score_application(application_id: str, job_id: str, candidate_id: str, resume_id: str | None,
                       resume: ParsedResume, job: JobRequirements) -> AtsResult:
    resume_skills = _resume_skill_set(resume)

    required_score, matched_required, missing_required = _score_skill_match(
        job.skills, resume_skills, _WEIGHT_REQUIRED_SKILLS, "Required Skills")
    preferred_score, matched_preferred, missing_preferred = _score_skill_match(
        job.preferred_skills, resume_skills, _WEIGHT_PREFERRED_SKILLS, "Preferred Skills")

    experience_score = _score_experience(resume, job)
    education_score = _score_education(resume, job)
    projects_score = _score_projects(resume, job)
    domain_score = _score_domain(resume, job)
    certifications_score = _score_certifications(resume, job)

    overall = round(sum([
        required_score.score, preferred_score.score, experience_score.score,
        education_score.score, projects_score.score, domain_score.score, certifications_score.score,
    ]), 2)
    category = _categorize(overall)

    reasons = [c.detail for c in [
        required_score, preferred_score, experience_score, education_score,
        projects_score, domain_score, certifications_score,
    ]]
    suggestions = _generate_suggestions(
        required_score, preferred_score, experience_score, education_score,
        projects_score, domain_score, certifications_score, missing_required, missing_preferred,
    )

    return AtsResult(
        application_id=application_id, job_id=job_id, candidate_id=candidate_id, resume_id=resume_id,
        status=AtsStatus.SCORED, overall_score=overall, category=category,
        required_skills=required_score, preferred_skills=preferred_score, experience=experience_score,
        education=education_score, projects=projects_score, domain=domain_score,
        certifications=certifications_score,
        matched_required_skills=matched_required, missing_required_skills=missing_required,
        matched_preferred_skills=matched_preferred, missing_preferred_skills=missing_preferred,
        recommendation=_recommendation(category, missing_required), reasons=reasons,
        suggestions=suggestions,
    )
