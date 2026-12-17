import axios from 'axios';

const JOB_SERVICE_URL = process.env.JOB_SERVICE_URL || 'http://localhost:8084';

export const getJobData = async (jobId: string, token: string, correlationId: string) => {
    try {
        const response = await axios.get(`${JOB_SERVICE_URL}/api/v1/jobs/${jobId}`, {
            headers: {
                Authorization: token,
                'X-Correlation-ID': correlationId
            }
        });
        
        return JSON.stringify(response.data);
    } catch (error: any) {
        if (error.response?.status === 404) {
            throw { status: 404, code: 'NOT_FOUND_ERROR', message: 'Job not found' };
        }
        if (error.response?.status === 403) {
            throw { status: 403, code: 'AUTHORIZATION_ERROR', message: 'Not authorized to access this job' };
        }
        console.error('Job Service error:', error.message);
        throw { status: 503, code: 'DOWNSTREAM_SERVICE_UNAVAILABLE', message: 'Failed to fetch job' };
    }
};
