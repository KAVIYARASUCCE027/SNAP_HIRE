// Native-ESM Jest (see jest.config.ts) does not inject the `jest` object as a global; it has to
// be imported. describe/it/expect are still globals.
import { jest } from '@jest/globals';
import { getAIProvider } from '../src/providers/AIProviderFactory.js';
import { MockAIProvider } from '../src/providers/MockAIProvider.js';
import { OpenAIProvider } from '../src/providers/OpenAIProvider.js';

describe('AIProviderFactory', () => {
    const originalEnv = process.env;

    beforeEach(() => {
        jest.resetModules();
        process.env = { ...originalEnv };
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    it('should return MockAIProvider by default', () => {
        process.env.AI_PROVIDER = 'mock';
        const provider = getAIProvider();
        expect(provider).toBeInstanceOf(MockAIProvider);
    });

    it('should fallback to MockAIProvider if OpenAI fails to initialize (missing API key)', () => {
        process.env.AI_PROVIDER = 'openai';
        delete process.env.AI_API_KEY;
        
        // This will log an error to console, which is expected
        const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        
        const provider = getAIProvider();
        expect(provider).toBeInstanceOf(MockAIProvider);
        
        consoleSpy.mockRestore();
    });

    it('should return OpenAIProvider if configured correctly', () => {
        process.env.AI_PROVIDER = 'openai';
        process.env.AI_API_KEY = 'test_key';
        
        const provider = getAIProvider();
        expect(provider).toBeInstanceOf(OpenAIProvider);
    });
});

describe('MockAIProvider', () => {
    it('should return structured resume analysis', async () => {
        const provider = new MockAIProvider();
        const result = await provider.analyzeResume('Sample resume text');
        
        expect(result).toHaveProperty('summary');
        expect(result).toHaveProperty('skills');
        expect(result.skills).toBeInstanceOf(Array);
        expect(result).toHaveProperty('confidence');
    });

    it('should return match score for job matching', async () => {
        const provider = new MockAIProvider();
        const result = await provider.matchJob('Resume', 'Job');
        
        expect(result).toHaveProperty('matchScore');
        expect(result).toHaveProperty('recommendation');
    });
});
