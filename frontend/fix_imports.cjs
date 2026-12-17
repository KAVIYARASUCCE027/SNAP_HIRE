const fs = require('fs');
const path = require('path');

function replaceInFile(filePath, replacements) {
    let content = fs.readFileSync(filePath, 'utf8');
    let original = content;
    for (const { search, replace } of replacements) {
        content = content.replace(search, replace);
    }
    if (content !== original) {
        fs.writeFileSync(filePath, content, 'utf8');
        console.log(`Updated ${filePath}`);
    }
}

// 1. Fix path in Home.tsx
replaceInFile(path.join(__dirname, 'src/pages/Home.tsx'), [
    { search: "from '../../store/authStore'", replace: "from '../store/authStore'" }
]);

// 2. Fix paths in RecruiterDashboard.tsx
replaceInFile(path.join(__dirname, 'src/pages/recruiter/RecruiterDashboard.tsx'), [
    { search: "from '../../../api/jobService'", replace: "from '../../api/jobService'" },
    { search: "from '../../../api/applicationService'", replace: "from '../../api/applicationService'" },
    { search: "from '../../../api/interviewService'", replace: "from '../../api/interviewService'" },
    { search: "import { jobService, Job, Page }", replace: "import { jobService }\nimport type { Job, Page }" },
    { search: "jobsData.content.filter(j => j.status", replace: "jobsData.content.filter((j: any) => j.status" },
    { search: "jobsData.content.slice(0, 10).map(job => (", replace: "jobsData.content.slice(0, 10).map((job: any) => (" },
    { search: "const draft = jobsData.content.filter(j =>", replace: "const draft = jobsData.content.filter((j: any) =>" }
]);

// 3. Fix type imports in CandidateAI.tsx
replaceInFile(path.join(__dirname, 'src/pages/candidate/ai/CandidateAI.tsx'), [
    { search: "import { aiService, AIJobResponse }", replace: "import { aiService }\nimport type { AIJobResponse }" },
    { search: "import { resumeService, Resume }", replace: "import { resumeService }\nimport type { Resume }" }
]);

// 4. Fix type imports in ApplicationDetails.tsx
replaceInFile(path.join(__dirname, 'src/pages/candidate/applications/ApplicationDetails.tsx'), [
    { search: "import { applicationService, Application }", replace: "import { applicationService }\nimport type { Application }" },
    { search: "import { jobService, Job }", replace: "import { jobService }\nimport type { Job }" }
]);

// 5. Fix type imports in MyApplications.tsx
replaceInFile(path.join(__dirname, 'src/pages/candidate/applications/MyApplications.tsx'), [
    { search: "import { applicationService, Application }", replace: "import { applicationService }\nimport type { Application }" },
    { search: "import { jobService, Job }", replace: "import { jobService }\nimport type { Job }" }
]);

// 6. Fix type imports in CandidateInterviews.tsx
replaceInFile(path.join(__dirname, 'src/pages/candidate/interviews/CandidateInterviews.tsx'), [
    { search: "import { interviewService, Interview }", replace: "import { interviewService }\nimport type { Interview }" },
    { search: "import { jobService, Job }", replace: "import { jobService }\nimport type { Job }" }
]);

// 7. Fix type imports in ResumeManagement.tsx
replaceInFile(path.join(__dirname, 'src/pages/candidate/resumes/ResumeManagement.tsx'), [
    { search: "import { resumeService, Resume }", replace: "import { resumeService }\nimport type { Resume }" }
]);

// 8. Fix type imports in JobDetails.tsx
replaceInFile(path.join(__dirname, 'src/pages/jobs/JobDetails.tsx'), [
    { search: "import { jobService, Job }", replace: "import { jobService }\nimport type { Job }" },
    { search: "import { resumeService, Resume }", replace: "import { resumeService }\nimport type { Resume }" }
]);

// 9. Fix type imports in JobMarketplace.tsx
replaceInFile(path.join(__dirname, 'src/pages/jobs/JobMarketplace.tsx'), [
    { search: "import { jobService, Job, Page }", replace: "import { jobService }\nimport type { Job, Page }" }
]);

// 10. Fix type imports in RecruiterApplications.tsx
replaceInFile(path.join(__dirname, 'src/pages/recruiter/applications/RecruiterApplications.tsx'), [
    { search: "import { applicationService, Application }", replace: "import { applicationService }\nimport type { Application }" }
]);

// 11. Fix type imports in RecruiterInterviews.tsx
replaceInFile(path.join(__dirname, 'src/pages/recruiter/interviews/RecruiterInterviews.tsx'), [
    { search: "import { interviewService, Interview, InterviewRequest }", replace: "import { interviewService }\nimport type { Interview, InterviewRequest }" }
]);

// 12. Fix type imports in RecruiterJobs.tsx
replaceInFile(path.join(__dirname, 'src/pages/recruiter/jobs/RecruiterJobs.tsx'), [
    { search: "import { jobService, Job, Page }", replace: "import { jobService }\nimport type { Job, Page }" }
]);

// 13. Fix type imports in NotificationContext.tsx
const notifCtxPath = path.join(__dirname, 'src/contexts/NotificationContext.tsx');
if (fs.existsSync(notifCtxPath)) {
    replaceInFile(notifCtxPath, [
        { search: "import { Notification }", replace: "import type { Notification }" }
    ]);
}

// 14. Fix AIAssistant.tsx NodeJS error (delete it since we built CandidateAI)
const aiAssistantPath = path.join(__dirname, 'src/components/AI/AIAssistant.tsx');
if (fs.existsSync(aiAssistantPath)) {
    fs.unlinkSync(aiAssistantPath);
    console.log("Deleted old AIAssistant.tsx");
}

// 15. Fix aiService.ts (old one in src/services)
const oldAiServicePath = path.join(__dirname, 'src/services/aiService.ts');
if (fs.existsSync(oldAiServicePath)) {
    fs.unlinkSync(oldAiServicePath);
    console.log("Deleted old aiService.ts");
}
