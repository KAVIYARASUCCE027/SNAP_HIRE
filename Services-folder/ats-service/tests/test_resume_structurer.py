from app.parsing.resume_structurer import structure_resume

SAMPLE_RESUME = """Arun Kumar
arun.kumar@example.com
+91 98765 43210
Chennai, India

EXPERIENCE
Software Engineer at Acme Corp
Built REST APIs using Java and Spring Boot, deployed on AWS with Docker.

EDUCATION
B.Tech Computer Science and Engineering, XYZ University
8.4 CGPA

PROJECTS
Inventory Management System
Built a full inventory tracking system using Java, Spring Boot, MySQL and REST API.

CERTIFICATIONS
AWS Certified Developer Associate

I have 1.2 years of professional experience building backend systems.
"""


def test_extracts_contact_fields():
    parsed = structure_resume(SAMPLE_RESUME)
    assert parsed.full_name == "Arun Kumar"
    assert parsed.email == "arun.kumar@example.com"
    assert "98765" in (parsed.phone or "")
    assert parsed.location == "Chennai, India"


def test_extracts_skills_by_category():
    parsed = structure_resume(SAMPLE_RESUME)
    assert "Java" in parsed.programming_languages
    assert "Spring Boot" in parsed.frameworks
    assert "MySQL" in parsed.databases
    assert "AWS" in parsed.cloud_technologies
    assert "Docker" in parsed.cloud_technologies


def test_skill_aliases_normalize_to_canonical():
    parsed = structure_resume("Skills: JS, ECMAScript, javascript\n")
    # All three aliases collapse to the one canonical entry, not three separate ones.
    assert parsed.programming_languages.count("JavaScript") == 1


def test_extracts_education_degree_and_branch():
    parsed = structure_resume(SAMPLE_RESUME)
    assert len(parsed.education) == 1
    assert parsed.education[0].degree == "BTech"
    assert parsed.education[0].branch == "CSE"
    assert "8.4" in (parsed.education[0].grade_text or "")


def test_extracts_years_of_experience():
    parsed = structure_resume(SAMPLE_RESUME)
    assert parsed.years_of_experience == 1.2


def test_extracts_experience_title_and_company():
    parsed = structure_resume(SAMPLE_RESUME)
    assert len(parsed.experience) >= 1
    assert parsed.experience[0].job_title == "Software Engineer"
    assert parsed.experience[0].company == "Acme Corp"


def test_extracts_project_technologies():
    parsed = structure_resume(SAMPLE_RESUME)
    assert len(parsed.projects) >= 1
    project = parsed.projects[0]
    assert project.name == "Inventory Management System"
    assert "Java" in project.technologies
    assert "MySQL" in project.technologies


def test_empty_text_returns_empty_structure_not_error():
    parsed = structure_resume("")
    assert parsed.full_name is None
    assert parsed.skills == []
    assert parsed.years_of_experience is None


def test_does_not_invent_skills_not_present():
    parsed = structure_resume("I am a professional with strong communication skills.\n")
    assert parsed.programming_languages == []
    assert parsed.frameworks == []
