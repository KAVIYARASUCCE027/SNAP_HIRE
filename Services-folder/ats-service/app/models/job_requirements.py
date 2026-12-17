"""
The scoring engine's view of a job — a subset of job-service's JobResponse, fetched fresh for
every scoring run rather than cached, so a job edit is always reflected in the next application
scored against it.
"""
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, field_validator
from pydantic.alias_generators import to_camel

_camel_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class JobRequirements(BaseModel):
    model_config = _camel_config

    job_id: str
    title: str = ""
    company_name: str = ""
    description: str = ""
    responsibilities: list[str] = []

    skills: list[str] = []            # required — field name kept as job-service's for direct JSON mapping
    preferred_skills: list[str] = []
    experience_min: Optional[int] = None
    experience_max: Optional[int] = None
    required_degrees: list[str] = []
    required_branches: list[str] = []
    qualifications: list[str] = []

    # job-service serializes an unset list or text field as null, not [] / "" — e.g. every job
    # posted without preferred skills has "preferredSkills": null. A default only applies when the
    # key is absent, so without this every scoring run against such a job failed validation.
    @field_validator("responsibilities", "skills", "preferred_skills", "required_degrees",
                     "required_branches", "qualifications", mode="before")
    @classmethod
    def _null_list_to_empty(cls, value: Any) -> Any:
        return [] if value is None else value

    @field_validator("title", "company_name", "description", mode="before")
    @classmethod
    def _null_text_to_empty(cls, value: Any) -> Any:
        return "" if value is None else value
