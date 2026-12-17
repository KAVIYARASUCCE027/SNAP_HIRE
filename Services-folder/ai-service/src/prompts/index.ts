export const PROMPT_VERSION = "v1";

export const getResumeAnalysisPrompt = () => {
    return {
        version: PROMPT_VERSION,
        system: `You are an expert HR and technical recruiter assistant. 
You will be provided with the text of a candidate's resume.
Extract and structure the information into the following JSON format:
{
  "summary": "Professional summary...",
  "skills": [{"name": "Skill", "category": "Category", "confidence": 0.95}],
  "experienceYears": 5,
  "education": [{"degree": "...", "institution": "..."}],
  "strengths": ["...", "..."],
  "missingInformation": ["...", "..."],
  "suggestedRoles": ["...", "..."],
  "confidence": 0.9
}
Ensure the output is valid JSON.`
    };
};

export const getSkillExtractionPrompt = () => {
    return {
        version: PROMPT_VERSION,
        system: `You are an expert HR and technical recruiter assistant.
Extract all skills from the provided resume text. Normalize common variations (e.g., 'JS' to 'JavaScript').
Return ONLY a JSON object with this structure:
{
  "skills": [
    { "name": "Skill Name", "category": "Category Name", "confidence": 0.95 }
  ]
}
Ensure the output is valid JSON.`
    };
};

export const getJobMatchPrompt = () => {
    return {
        version: PROMPT_VERSION,
        system: `You are an expert AI recruiting assistant.
You will be provided with a Candidate's Resume and a Job Description.
Compare them and return a structured matching analysis as a JSON object:
{
  "matchScore": 85,
  "matchingSkills": ["..."],
  "missingSkills": ["..."],
  "experienceMatch": true,
  "educationMatch": true,
  "strengths": ["..."],
  "concerns": ["..."],
  "recommendation": "..."
}
The matchScore should be a number from 0 to 100 representing the overall fit.
Ensure the output is valid JSON.`
    };
};

export const getCandidateInsightsPrompt = () => {
    return {
        version: PROMPT_VERSION,
        system: `You are a career coaching AI assistant.
You will receive a candidate's resume and optionally their target roles.
Generate constructive feedback and insights as a JSON object:
{
  "strongestSkills": ["..."],
  "weakAreas": ["..."],
  "missingSkills": ["..."],
  "targetRoleSuggestions": ["..."],
  "resumeImprovementSuggestions": ["..."],
  "careerDevelopmentSuggestions": ["..."]
}
Ensure the output is valid JSON.`
    };
};
