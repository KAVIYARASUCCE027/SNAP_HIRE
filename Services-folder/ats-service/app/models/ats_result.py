"""
The ATS scoring result — this service's source of truth for the rich, explainable breakdown a
recruiter reviews. application-service gets only a denormalized summary (score + category) via
the ats.scoring.completed event; the full breakdown (matched/missing skills, per-category scores,
reasons) lives here and is served directly to the recruiter dashboard's detail view.

Deliberately explainable, not a single opaque number: every sub-score names what it measured and
why, satisfying the "ATS must not be a black box the recruiter has to blindly trust" requirement.
"""
from datetime import datetime, timezone
from enum import Enum
from typing import Optional

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

_camel_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class MatchCategory(str, Enum):
    EXCELLENT = "EXCELLENT"   # 90-100
    STRONG = "STRONG"          # 80-89
    POTENTIAL = "POTENTIAL"    # 65-79
    LOW = "LOW"                 # <65


class AtsStatus(str, Enum):
    PENDING = "PENDING"
    SCORED = "SCORED"
    FAILED = "FAILED"
    NO_RESUME = "NO_RESUME"


class CategoryScore(BaseModel):
    model_config = _camel_config
    label: str
    score: float
    max_score: float
    detail: str


class AtsResult(BaseModel):
    model_config = _camel_config

    application_id: str
    job_id: str
    candidate_id: str
    resume_id: Optional[str] = None

    status: AtsStatus = AtsStatus.PENDING
    overall_score: Optional[float] = None
    category: Optional[MatchCategory] = None

    required_skills: Optional[CategoryScore] = None
    preferred_skills: Optional[CategoryScore] = None
    experience: Optional[CategoryScore] = None
    education: Optional[CategoryScore] = None
    projects: Optional[CategoryScore] = None
    domain: Optional[CategoryScore] = None
    certifications: Optional[CategoryScore] = None

    matched_required_skills: list[str] = []
    missing_required_skills: list[str] = []
    matched_preferred_skills: list[str] = []
    missing_preferred_skills: list[str] = []

    recommendation: Optional[str] = None
    reasons: list[str] = []
    # Concrete, actionable "what to add/fix" advice — derived deterministically from the category
    # breakdown above (missing skills, weak categories), same as everything else here: never an
    # LLM guessing what a candidate "should" put on their resume.
    suggestions: list[str] = []

    error_message: Optional[str] = None
    scored_at: Optional[datetime] = None
    created_at: datetime = datetime.now(timezone.utc)
