import { createApiClient } from '../utils/apiClient.js';
import { v4 as uuidv4 } from 'uuid';

describe('Users and Candidates E2E', () => {
    const api = createApiClient();
    const candidateEmail = `candidate-${uuidv4()}@test.com`;
    const password = 'Password123!';

    let candidateToken: string;
    let userId: string;

    beforeAll(async () => {
        // Register and login
        await api.post('/api/v1/auth/register', {
            email: candidateEmail,
            password: password,
            role: 'CANDIDATE',
            firstName: 'Test',
            lastName: 'UserFlow'
        });
        const loginRes = await api.post('/api/v1/auth/login', {
            email: candidateEmail,
            password: password
        });
        candidateToken = loginRes.data.accessToken;
    });

    it('should retrieve own user profile', async () => {
        const authApi = createApiClient(candidateToken);
        const response = await authApi.get('/api/v1/users/me');

        expect(response.status).toBe(200);
        expect(response.data.email).toBe(candidateEmail);
        userId = response.data.id;
    });

    it('should update user profile', async () => {
        const authApi = createApiClient(candidateToken);
        const response = await authApi.put('/api/v1/users/me', {
            firstName: 'Updated',
            lastName: 'Name'
        });

        expect(response.status).toBe(200);
        
        const verifyRes = await authApi.get('/api/v1/users/me');
        expect(verifyRes.data.firstName).toBe('Updated');
    });

    it('should create candidate profile', async () => {
        const authApi = createApiClient(candidateToken);
        const response = await authApi.post('/api/v1/candidates/me', {
            headline: 'Software Engineer',
            summary: 'Experienced developer',
            yearsOfExperience: 5
        });

        // 201 Created or 200 OK depending on implementation
        expect([200, 201]).toContain(response.status);
        expect(response.data).toHaveProperty('id');
    });

    it('should retrieve candidate profile', async () => {
        const authApi = createApiClient(candidateToken);
        const response = await authApi.get('/api/v1/candidates/me');

        expect(response.status).toBe(200);
        expect(response.data.headline).toBe('Software Engineer');
        // Validate isolation: the profile user ID must match the JWT user ID
        expect(response.data.userId).toBe(userId);
    });

    it('should prevent client from overriding userId in candidate profile creation', async () => {
        const fakeUserId = uuidv4();
        const authApi = createApiClient(candidateToken);
        
        // This update attempt using a fake userId should either ignore the userId field or fail
        const response = await authApi.put('/api/v1/candidates/me', {
            userId: fakeUserId,
            headline: 'Hacker'
        });

        expect([200, 400]).toContain(response.status);
        
        const verify = await authApi.get('/api/v1/candidates/me');
        // The userId must still be the original valid one, not the fake one
        expect(verify.data.userId).toBe(userId);
    });
});
