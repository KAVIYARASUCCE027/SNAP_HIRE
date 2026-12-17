import { AIProvider } from './AIProvider.js';

export class MockAIProvider implements AIProvider {
    private delayMs: number;

    constructor() {
        this.delayMs = parseInt(process.env.MOCK_AI_DELAY_MS || '1500', 10);
    }

    private delay(): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, this.delayMs));
    }

    async analyzeResume(resumeText: string): Promise<any> {
        await this.delay();
        return {
            summary: "Experienced software engineer with a strong background in backend development and cloud architecture.",
            skills: [
                { name: "Java", category: "Programming Language", confidence: 0.95 },
                { name: "Node.js", category: "Programming Language", confidence: 0.90 },
                { name: "AWS", category: "Cloud", confidence: 0.85 }
            ],
            experienceYears: 5,
            education: [{ degree: "B.S. Computer Science", institution: "Tech University" }],
            strengths: ["System Design", "Microservices"],
            missingInformation: ["Certifications"],
            suggestedRoles: ["Senior Backend Engineer", "Software Developer"],
            confidence: 0.92
        };
    }

    async extractSkills(resumeText: string): Promise<any> {
        await this.delay();
        return {
            skills: [
                { name: "Java", category: "Programming Language", confidence: 0.95 },
                { name: "JavaScript", category: "Programming Language", confidence: 0.95 },
                { name: "React", category: "Frontend Framework", confidence: 0.85 }
            ]
        };
    }

    async matchJob(resumeText: string, jobDescription: string): Promise<any> {
        await this.delay();
        return {
            matchScore: 85,
            matchingSkills: ["Java", "Spring Boot", "Microservices"],
            missingSkills: ["Kubernetes", "GraphQL"],
            experienceMatch: true,
            educationMatch: true,
            strengths: ["Strong backend framework experience", "Matches required years of experience"],
            concerns: ["Lacks container orchestration experience"],
            recommendation: "Strong candidate for backend roles, may require training in Kubernetes."
        };
    }

    async generateInsights(resumeText: string, targetRoles?: string[]): Promise<any> {
        await this.delay();
        return {
            strongestSkills: ["Java", "Microservices"],
            weakAreas: ["Frontend technologies", "DevOps orchestration"],
            missingSkills: ["Kubernetes", "Docker Swarm", "CI/CD pipelines"],
            targetRoleSuggestions: ["Backend Developer", "Java Developer"],
            resumeImprovementSuggestions: ["Add quantifiable metrics to previous experiences.", "Expand on cloud certifications."],
            careerDevelopmentSuggestions: ["Consider gaining a Kubernetes certification to improve full-stack appeal."]
        };
    }
}
