"""
Structured resume data, mirroring resume-service's Java ParsedResumeData DTO field-for-field.
`alias_generator=to_camel` serializes Python's idiomatic snake_case attributes as camelCase JSON
keys (fullName, programmingLanguages, ...) so Jackson on the Java side deserializes this response
with zero custom mapping — same shape, same names, just each language's own casing convention.

Extraction confidence is not uniform: email/phone/skills/education/yearsOfExperience come from
reliable regex + dictionary matching; fullName/experience/projects/certifications are best-effort
heuristics over free-form resume text. See ResumeStructurer for what each field actually promises.
"""
from datetime import datetime, timezone
from typing import Optional

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

_camel_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class Education(BaseModel):
    model_config = _camel_config
    degree: Optional[str] = None
    branch: Optional[str] = None
    institution: Optional[str] = None
    grade_text: Optional[str] = None


class Experience(BaseModel):
    model_config = _camel_config
    job_title: Optional[str] = None
    company: Optional[str] = None
    raw_line: Optional[str] = None


class Project(BaseModel):
    model_config = _camel_config
    name: str
    technologies: list[str] = []
    description: Optional[str] = None


class ParsedResume(BaseModel):
    model_config = _camel_config

    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None

    skills: list[str] = []
    programming_languages: list[str] = []
    frameworks: list[str] = []
    databases: list[str] = []
    cloud_technologies: list[str] = []
    tools: list[str] = []

    education: list[Education] = []
    experience: list[Experience] = []
    projects: list[Project] = []
    certifications: list[str] = []
    achievements: list[str] = []

    years_of_experience: Optional[float] = None
    extracted_at: datetime = datetime.now(timezone.utc)


class ParseResumeRequest(BaseModel):
    model_config = _camel_config
    resume_id: str
    candidate_id: str
    raw_text: str
