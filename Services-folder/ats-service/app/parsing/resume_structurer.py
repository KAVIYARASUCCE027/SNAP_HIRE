"""
Deterministic, regex + dictionary based extraction of structured data from a resume's raw text
(already extracted from the PDF/DOC/DOCX bytes by resume-service's Tika step — this module never
touches the original file, only the text). No LLM involved: this feeds the ATS engine's
hard-eligibility scoring (required skills, experience, education), which must be reproducible and
must never "invent" a qualification the resume doesn't actually contain.

Extraction reliability is not uniform across fields. Skills/education/years-of-experience — the
fields the ATS rubric weights most heavily (40+10+15+10 = 75%) — come from whole-document regex
and dictionary matching, reliable regardless of resume layout. Section-based fields (experience
entries, project entries, certifications) depend on the resume having recognizable section
headers and are best-effort by nature — arbitrary resume layouts are a genuinely hard problem
without ML-based document understanding, and the ATS rubric weights those fields lower (10% each)
in proportion to that lower confidence.
"""
import re
from datetime import datetime, timezone

from app.dictionary.qualifications_dictionary import BRANCH_ALIASES, DEGREE_ALIASES
from app.dictionary.skills_dictionary import ALIAS_TO_SKILL
from app.models.parsed_resume import Education, Experience, ParsedResume, Project

_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
# Loose on purpose — resume phone formatting varies widely across countries.
_PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s.-]?)?(?:\d{3,5}[\s.-]?){2,3}\d{2,4}")
_YEARS_EXPERIENCE_RE = re.compile(
    r"(\d+(?:\.\d+)?)\s*\+?\s*years?\s*(?:of)?\s*(?:relevant\s+|professional\s+|work\s+)?experience",
    re.IGNORECASE,
)
_GRADE_RE = re.compile(r"(\d{1,2}\.\d{1,2})\s*(?:cgpa|gpa)|(\d{2,3}(?:\.\d{1,2})?)\s*%", re.IGNORECASE)
_LOCATION_LINE_RE = re.compile(r"^[A-Z][a-zA-Z .]+,\s*[A-Z][a-zA-Z .]+$")
_TITLE_COMPANY_RE = re.compile(r"^(.{3,60}?)\s*(?:\bat\b|@|[|–-])\s*(.{2,60})$", re.IGNORECASE)

_SECTION_HEADERS = {
    "experience": "experience", "work experience": "experience",
    "professional experience": "experience", "employment history": "experience",
    "education": "education", "academic background": "education", "qualifications": "education",
    "projects": "projects", "personal projects": "projects", "academic projects": "projects",
    "skills": "skills", "technical skills": "skills", "core competencies": "skills",
    "certifications": "certifications", "certificates": "certifications", "licenses": "certifications",
    "achievements": "achievements", "awards": "achievements",
    "accomplishments": "achievements", "honors": "achievements",
}


def _contains_token(haystack: str, alias: str) -> bool:
    if any(c in alias for c in ".+#/"):
        return alias in haystack
    return re.search(r"\b" + re.escape(alias) + r"\b", haystack) is not None


def _extract_skills_by_category(lower_text: str) -> dict[str, list[str]]:
    by_category: dict[str, set[str]] = {}
    for alias, (canonical, category) in ALIAS_TO_SKILL.items():
        if _contains_token(lower_text, alias):
            by_category.setdefault(category, set()).add(canonical)
    return {k: sorted(v) for k, v in by_category.items()}


def _matched_skill_names(lower_text: str) -> list[str]:
    found = []
    for alias, (canonical, _category) in ALIAS_TO_SKILL.items():
        if _contains_token(lower_text, alias):
            found.append(canonical)
    return found


def _split_into_sections(lines: list[str]) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {}
    current: str | None = None
    for raw_line in lines:
        trimmed = raw_line.strip()
        if not trimmed:
            continue
        normalized = re.sub(r"[:\-–]+$", "", trimmed.lower()).strip()
        if normalized in _SECTION_HEADERS:
            current = _SECTION_HEADERS[normalized]
            sections.setdefault(current, [])
            continue
        if current is not None:
            sections[current].append(trimmed)
    return sections


def _extract_full_name(lines: list[str]) -> str | None:
    for line in lines:
        trimmed = line.strip()
        if not trimmed:
            continue
        if _EMAIL_RE.search(trimmed):
            continue
        lowered = trimmed.lower()
        if "resume" in lowered or "curriculum vitae" in lowered:
            continue
        if sum(c.isdigit() for c in trimmed) > 3:
            continue  # phone/address-like line
        words = trimmed.split()
        if 1 <= len(words) <= 5 and len(trimmed) <= 60:
            return trimmed
        return None  # first substantial line didn't look like a name — don't guess further
    return None


def _extract_location(lines: list[str]) -> str | None:
    for line in lines[:8]:
        trimmed = line.strip()
        if _LOCATION_LINE_RE.match(trimmed) and len(trimmed) < 50:
            return trimmed
    return None


def _extract_phone(text: str) -> str | None:
    for match in _PHONE_RE.finditer(text):
        digits = re.sub(r"[\s.-]", "", match.group())
        if len(digits.lstrip("+")) >= 10:
            return match.group().strip()
    return None


def _extract_education(education_lines: list[str], full_text_lower: str) -> list[Education]:
    joined = " . ".join(education_lines).lower()
    # Fall back to the whole document when there's no clearly-sectioned education block — some
    # resumes list "B.Tech CSE, XYZ University" inline near the top instead of under a header.
    search_space = joined if joined.strip() else full_text_lower

    found_degrees: list[str] = []
    for alias, canonical in DEGREE_ALIASES.items():
        if _contains_token(search_space, alias) and canonical not in found_degrees:
            found_degrees.append(canonical)

    found_branch = None
    for alias, canonical in BRANCH_ALIASES.items():
        if _contains_token(search_space, alias):
            found_branch = canonical
            break

    grade = None
    grade_match = _GRADE_RE.search(" ".join(education_lines))
    if grade_match:
        grade = grade_match.group()

    return [Education(degree=d, branch=found_branch, grade_text=grade) for d in found_degrees]


def _extract_experience(experience_lines: list[str]) -> list[Experience]:
    result = []
    for line in experience_lines:
        if not (4 <= len(line) <= 120):
            continue
        m = _TITLE_COMPANY_RE.match(line)
        if m:
            result.append(Experience(job_title=m.group(1).strip(), company=m.group(2).strip(), raw_line=line))
    return result


def _extract_projects(project_lines: list[str]) -> list[Project]:
    result: list[Project] = []
    current_name: str | None = None
    desc_parts: list[str] = []
    current_tech: list[str] = []

    def flush():
        if current_name is not None:
            result.append(Project(
                name=current_name,
                description=(" ".join(desc_parts).strip() or None),
                technologies=sorted(set(current_tech)),
            ))

    for line in project_lines:
        looks_like_title = len(line) <= 70 and not line.endswith(".") and len(line.split()) <= 8
        if looks_like_title:
            flush()
            current_name = line
            desc_parts = []
            current_tech = []
        elif current_name is not None:
            desc_parts.append(line)
            current_tech.extend(_matched_skill_names(line.lower()))
    flush()
    return result


def _clean_lines(lines: list[str]) -> list[str]:
    result = []
    for line in lines:
        trimmed = re.sub(r"^[•\-*]\s*", "", line).strip()
        if trimmed and len(trimmed) <= 200:
            result.append(trimmed)
    return result


def _extract_years_of_experience(text: str) -> float | None:
    m = _YEARS_EXPERIENCE_RE.search(text)
    if not m:
        return None
    try:
        return float(m.group(1))
    except ValueError:
        return None


def structure_resume(raw_text: str) -> ParsedResume:
    if not raw_text or not raw_text.strip():
        return ParsedResume(extracted_at=datetime.now(timezone.utc))

    lines = raw_text.splitlines()
    lower = raw_text.lower()

    skills_by_category = _extract_skills_by_category(lower)
    sections = _split_into_sections(lines)

    return ParsedResume(
        full_name=_extract_full_name(lines),
        email=(_EMAIL_RE.search(raw_text).group() if _EMAIL_RE.search(raw_text) else None),
        phone=_extract_phone(raw_text),
        location=_extract_location(lines),
        skills=skills_by_category.get("OTHER", []),
        programming_languages=skills_by_category.get("PROGRAMMING_LANGUAGE", []),
        frameworks=skills_by_category.get("FRAMEWORK", []),
        databases=skills_by_category.get("DATABASE", []),
        cloud_technologies=skills_by_category.get("CLOUD", []),
        tools=skills_by_category.get("TOOL", []),
        education=_extract_education(sections.get("education", []), lower),
        experience=_extract_experience(sections.get("experience", [])),
        projects=_extract_projects(sections.get("projects", [])),
        certifications=_clean_lines(sections.get("certifications", [])),
        achievements=_clean_lines(sections.get("achievements", [])),
        years_of_experience=_extract_years_of_experience(raw_text),
        extracted_at=datetime.now(timezone.utc),
    )
