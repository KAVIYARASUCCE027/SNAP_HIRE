import axios from 'axios';

const RESUME_SERVICE_URL = process.env.RESUME_SERVICE_URL || 'http://localhost:8088';

export const getResumeData = async (resumeId: string, token: string, correlationId: string) => {
    try {
        const response = await axios.get(`${RESUME_SERVICE_URL}/api/v1/resumes/${resumeId}`, {
            headers: {
                Authorization: token,
                'X-Correlation-ID': correlationId
            }
        });
        
        // Return structured text from resume
        // Depending on resume service structure, we extract the text or structured parts
        const data = response.data;
        if (data.parsedContent) {
            return JSON.stringify(data.parsedContent);
        }
        if (data.rawText) {
            return data.rawText;
        }
        
        // Fallback, just stringify the whole response
        return JSON.stringify(data);
    } catch (error: any) {
        if (error.response?.status === 404) {
            throw { status: 404, code: 'NOT_FOUND_ERROR', message: 'Resume not found' };
        }
        if (error.response?.status === 403) {
            throw { status: 403, code: 'AUTHORIZATION_ERROR', message: 'Not authorized to access this resume' };
        }
        console.error('Resume Service error:', error.message);
        throw { status: 503, code: 'DOWNSTREAM_SERVICE_UNAVAILABLE', message: 'Failed to fetch resume' };
    }
};

export const getCandidateResume = async (candidateId: string, token: string, correlationId: string) => {
    try {
        const response = await axios.get(`${RESUME_SERVICE_URL}/api/v1/resumes/candidate/${candidateId}`, {
            headers: {
                Authorization: token,
                'X-Correlation-ID': correlationId
            }
        });
        return JSON.stringify(response.data);
    } catch (error: any) {
        if (error.response?.status === 404) {
            throw { status: 404, code: 'NOT_FOUND_ERROR', message: 'Resume not found for candidate' };
        }
        console.error('Resume Service error:', error.message);
        throw { status: 503, code: 'DOWNSTREAM_SERVICE_UNAVAILABLE', message: 'Failed to fetch candidate resume' };
    }
};
