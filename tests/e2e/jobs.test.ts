import { createApiClient } from '../utils/apiClient.js';
import { v4 as uuidv4 } from 'uuid';

describe('Job Lifecycle E2E', () => {
    const api = createApiClient();
    const recruiterEmail = `recruiter-${uuidv4()}@test.com`;
    const password = 'Password123!';

    let recruiterToken: string;
    let jobId: string;

    beforeAll(async () => {
        await api.post('/api/v1/auth/register', {
            email: recruiterEmail, password, role: 'RECRUITER', firstName: 'R', lastName: 'Test'
        });
        const login = await api.post('/api/v1/auth/login', { email: recruiterEmail, password });
        recruiterToken = login.data.accessToken;
    });

    it('should allow recruiter to create a draft job', async () => {
        const authApi = createApiClient(recruiterToken);
        const response = await authApi.post('/api/v1/jobs', {
            title: 'Senior Software Engineer',
            description: 'Develop backend microservices',
            location: 'Remote',
            employmentType: 'FULL_TIME',
            workMode: 'REMOTE',
            experienceYears: 5
        });

        expect([200, 201]).toContain(response.status);
        expect(response.data).toHaveProperty('id');
        expect(response.data.status).toBe('DRAFT');
        jobId = response.data.id;
    });

    it('should publish the job', async () => {
        const authApi = createApiClient(recruiterToken);
        const response = await authApi.post(`/api/v1/jobs/${jobId}/publish`);
        
        expect(response.status).toBe(200);
        
        const getRes = await authApi.get(`/api/v1/jobs/${jobId}`);
        expect(getRes.data.status).toBe('PUBLISHED');
    });

    it('should allow candidate to discover published jobs', async () => {
        // Unauthenticated or candidate can search published jobs
        const response = await api.get('/api/v1/jobs?status=PUBLISHED&keyword=Senior');
        
        expect(response.status).toBe(200);
        // Ensure our job is in the list
        const found = response.data.content?.find((j: any) => j.id === jobId) || response.data.find((j: any) => j.id === jobId);
        expect(found).toBeDefined();
    });

    it('should pause the job', async () => {
        const authApi = createApiClient(recruiterToken);
        const response = await authApi.post(`/api/v1/jobs/${jobId}/pause`);
        
        expect(response.status).toBe(200);
    });
});
