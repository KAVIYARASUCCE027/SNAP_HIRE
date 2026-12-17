export interface AIProvider {
    analyzeResume(resumeText: string): Promise<any>;
    extractSkills(resumeText: string): Promise<any>;
    matchJob(resumeText: string, jobDescription: string): Promise<any>;
    generateInsights(resumeText: string, targetRoles?: string[]): Promise<any>;
}
