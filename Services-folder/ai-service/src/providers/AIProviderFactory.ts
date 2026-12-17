import { AIProvider } from './AIProvider.js';
import { MockAIProvider } from './MockAIProvider.js';
import { OpenAIProvider } from './OpenAIProvider.js';

export const getAIProvider = (): AIProvider => {
    const providerName = process.env.AI_PROVIDER || 'mock';
    
    if (providerName.toLowerCase() === 'openai') {
        try {
            return new OpenAIProvider();
        } catch (error) {
            console.error('Failed to initialize OpenAIProvider, falling back to MockAIProvider:', error);
            return new MockAIProvider();
        }
    }
    
    return new MockAIProvider();
};
