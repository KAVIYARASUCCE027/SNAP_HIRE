import { createApiClient } from '../utils/apiClient.js';
import { v4 as uuidv4 } from 'uuid';

describe('Applications E2E', () => {
    const api = createApiClient();
    
    let candidateToken: string;
    let recruiterToken: string;
    let jobId: string;
    let applicationId: string;

    beforeAll(async () => {
        // Setup Recruiter & Job
        const recEmail = `recruiter-${uuidv4()}@test.com`;
        await api.post('/api/v1/auth/register', { email: recEmail, password: 'Password123!', role: 'RECRUITER', firstName: 'R', lastName: 'Test' });
        const recLogin = await api.post('/api/v1/auth/login', { email: recEmail, password: 'Password123!' });
        recruiterToken = recLogin.data.accessToken;

        const recApi = createApiClient(recruiterToken);
        const jobRes = await recApi.post('/api/v1/jobs', {
            title: 'Engineer', description: 'Desc', location: 'Remote', employmentType: 'FULL_TIME', workMode: 'REMOTE', experienceYears: 2
        });
        jobId = jobRes.data.id;
        await recApi.post(`/api/v1/jobs/${jobId}/publish`);

        // Setup Candidate
        const candEmail = `candidate-${uuidv4()}@test.com`;
        await api.post('/api/v1/auth/register', { email: candEmail, password: 'Password123!', role: 'CANDIDATE', firstName: 'C', lastName: 'Test' });
        const candLogin = await api.post('/api/v1/auth/login', { email: candEmail, password: 'Password123!' });
        candidateToken = candLogin.data.accessToken;

        const candApi = createApiClient(candidateToken);
        await candApi.post('/api/v1/candidates/me', { headline: 'Developer', summary: 'Bio', yearsOfExperience: 3 });
    });

    it('should allow candidate to apply to a job', async () => {
        const candApi = createApiClient(candidateToken);
        const response = await candApi.post(`/api/v1/applications`, {
            jobId: jobId
        });

        expect([200, 201]).toContain(response.status);
        expect(response.data).toHaveProperty('id');
        applicationId = response.data.id;
    });

    it('should reject duplicate applications', async () => {
        const candApi = createApiClient(candidateToken);
        const response = await candApi.post(`/api/v1/applications`, {
            jobId: jobId
        });

        expect(response.status).toBe(409);
    });

    it('should allow recruiter to view applications for their job', async () => {
        const recApi = createApiClient(recruiterToken);
        const response = await recApi.get(`/api/v1/applications/job/${jobId}`);

        expect(response.status).toBe(200);
        // The endpoint might wrap in `content` if it's paginated
        const apps = response.data.content || response.data;
        expect(apps.length).toBeGreaterThan(0);
        expect(apps[0].id).toBe(applicationId);
    });
});
