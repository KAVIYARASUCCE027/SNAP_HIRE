from app.clients.resume_client import parsed_resume_from

RAW_TEXT = """Arun Kumar
arun.kumar@example.com
Chennai, India

EXPERIENCE
Software Engineer at Acme Corp
Built REST APIs using Java and Spring Boot, deployed on AWS with Docker.

EDUCATION
B.Tech Computer Science and Engineering, XYZ University
"""


def test_uses_stored_structured_data_when_present():
    parsed = parsed_resume_from({"parsingStatus": "COMPLETED", "parsedData": {"fullName": "Stored Name", "skills": ["Go"]}, "rawText": RAW_TEXT})
    assert parsed is not None
    assert parsed.full_name == "Stored Name"
    assert parsed.skills == ["Go"]


def test_structures_raw_text_when_structured_data_is_missing():
    # A resume uploaded while ats-service was unreachable: text extracted, never structured.
    parsed = parsed_resume_from({"parsingStatus": "COMPLETED", "parsedData": None, "rawText": RAW_TEXT})
    assert parsed is not None
    assert parsed.full_name == "Arun Kumar"
    assert "Java" in parsed.programming_languages
    assert "Spring Boot" in parsed.frameworks


def test_returns_none_without_structured_data_or_text():
    assert parsed_resume_from({"parsingStatus": "COMPLETED", "parsedData": None, "rawText": "   "}) is None
    assert parsed_resume_from({"parsingStatus": "FAILED"}) is None
