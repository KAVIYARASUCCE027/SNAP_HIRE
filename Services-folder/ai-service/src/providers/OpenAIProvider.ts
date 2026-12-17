import { AIProvider } from './AIProvider.js';
import OpenAI from 'openai';
import { getResumeAnalysisPrompt, getSkillExtractionPrompt, getJobMatchPrompt, getCandidateInsightsPrompt } from '../prompts/index.js';

export class OpenAIProvider implements AIProvider {
    private openai: OpenAI;
    private model: string;

    constructor() {
        if (!process.env.AI_API_KEY) {
            throw new Error('AI_API_KEY is missing for OpenAIProvider');
        }
        
        this.openai = new OpenAI({
            apiKey: process.env.AI_API_KEY,
            timeout: parseInt(process.env.AI_REQUEST_TIMEOUT || '30000', 10),
            maxRetries: parseInt(process.env.AI_MAX_RETRIES || '3', 10)
        });
        
        this.model = process.env.AI_MODEL || 'gpt-4o-mini';
    }

    private async callOpenAI(systemPrompt: string, userPrompt: string): Promise<any> {
        const response = await this.openai.chat.completions.create({
            model: this.model,
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userPrompt }
            ],
            response_format: { type: "json_object" }
        });

        const content = response.choices[0]?.message?.content;
        if (!content) {
            throw new Error("OpenAI returned empty response");
        }
        return JSON.parse(content);
    }

    async analyzeResume(resumeText: string): Promise<any> {
        return this.callOpenAI(getResumeAnalysisPrompt().system, resumeText);
    }

    async extractSkills(resumeText: string): Promise<any> {
        return this.callOpenAI(getSkillExtractionPrompt().system, resumeText);
    }

    async matchJob(resumeText: string, jobDescription: string): Promise<any> {
        const userPrompt = `Resume:\n${resumeText}\n\nJob Description:\n${jobDescription}`;
        return this.callOpenAI(getJobMatchPrompt().system, userPrompt);
    }

    async generateInsights(resumeText: string, targetRoles?: string[]): Promise<any> {
        let userPrompt = `Resume:\n${resumeText}`;
        if (targetRoles && targetRoles.length > 0) {
            userPrompt += `\n\nTarget Roles: ${targetRoles.join(', ')}`;
        }
        return this.callOpenAI(getCandidateInsightsPrompt().system, userPrompt);
    }
}
