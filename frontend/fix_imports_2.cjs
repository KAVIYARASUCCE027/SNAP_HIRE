const fs = require('fs');
const path = require('path');

function fixImports(filePath) {
    if (!fs.existsSync(filePath)) return;
    let content = fs.readFileSync(filePath, 'utf8');
    
    // Look for lines like:
    // import { something }
    // import type { something } from 'something'
    // Actually, in my previous script I did:
    // replace: "import { aiService }\nimport type { AIJobResponse }"
    // So the code looks like:
    // import { aiService }
    // import type { AIJobResponse } from '../../../api/aiService';
    // Let's just fix it by regex: "import { [^}]+ }\nimport type { [^}]+ } from '([^']+)'"
    // Wait, let's use a simpler approach. I will just revert those files to the original syntax using git and then do it properly. Or I can just fix the missing `from 'path'` on the first line.
    
    // The previous script turned:
    // import { aiService, AIJobResponse } from '../../../api/aiService';
    // into:
    // import { aiService }
    // import type { AIJobResponse } from '../../../api/aiService';
    //
    // So the first line is missing ` from '...'`.
    
    const lines = content.split('\n');
    for (let i = 0; i < lines.length - 1; i++) {
        if (lines[i].match(/^import \{[^}]+\}$/) && lines[i+1].match(/^import type \{[^}]+\} from '([^']+)';$/)) {
            const match = lines[i+1].match(/^import type \{[^}]+\} from '([^']+)';$/);
            if (match) {
                lines[i] = lines[i] + ` from '${match[1]}';`;
            }
        }
    }
    
    const newContent = lines.join('\n');
    if (newContent !== content) {
        fs.writeFileSync(filePath, newContent, 'utf8');
        console.log('Fixed', filePath);
    }
}

const files = [
    'src/pages/candidate/ai/CandidateAI.tsx',
    'src/pages/candidate/applications/ApplicationDetails.tsx',
    'src/pages/candidate/applications/MyApplications.tsx',
    'src/pages/candidate/interviews/CandidateInterviews.tsx',
    'src/pages/candidate/resumes/ResumeManagement.tsx',
    'src/pages/jobs/JobDetails.tsx',
    'src/pages/jobs/JobMarketplace.tsx',
    'src/pages/recruiter/applications/RecruiterApplications.tsx',
    'src/pages/recruiter/interviews/RecruiterInterviews.tsx',
    'src/pages/recruiter/jobs/RecruiterJobs.tsx',
    'src/pages/recruiter/RecruiterDashboard.tsx'
];

for (const f of files) {
    fixImports(path.join(__dirname, f));
}
