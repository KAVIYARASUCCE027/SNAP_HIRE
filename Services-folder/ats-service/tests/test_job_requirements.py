from app.models.job_requirements import JobRequirements


def test_null_lists_and_text_from_job_service_become_empty():
    # Shape job-service actually returns for a job posted without preferred skills etc.
    job = JobRequirements.model_validate({
        "jobId": "job-1", "title": "Backend Developer", "companyName": None, "description": None,
        "skills": ["Java"], "preferredSkills": None, "responsibilities": None,
        "requiredDegrees": None, "requiredBranches": None, "qualifications": None,
    })
    assert job.preferred_skills == []
    assert job.responsibilities == []
    assert job.required_degrees == []
    assert job.qualifications == []
    assert job.company_name == ""
    assert job.description == ""
    assert job.skills == ["Java"]
