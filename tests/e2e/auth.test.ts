import { createApiClient } from '../utils/apiClient.js';
import { v4 as uuidv4 } from 'uuid';

describe('Auth Service E2E', () => {
    const api = createApiClient();
    const candidateEmail = `candidate-${uuidv4()}@test.com`;
    const recruiterEmail = `recruiter-${uuidv4()}@test.com`;
    const password = 'Password123!';

    let candidateToken: string;

    it('should register a candidate', async () => {
        const response = await api.post('/api/v1/auth/register', {
            email: candidateEmail,
            password: password,
            role: 'CANDIDATE',
            firstName: 'Test',
            lastName: 'Candidate'
        });

        expect(response.status).toBe(201);
        expect(response.data).toHaveProperty('id');
        expect(response.data.email).toBe(candidateEmail);
    });

    it('should register a recruiter', async () => {
        const response = await api.post('/api/v1/auth/register', {
            email: recruiterEmail,
            password: password,
            role: 'RECRUITER',
            firstName: 'Test',
            lastName: 'Recruiter'
        });

        expect(response.status).toBe(201);
        expect(response.data).toHaveProperty('id');
        expect(response.data.email).toBe(recruiterEmail);
    });

    it('should prevent duplicate registration', async () => {
        const response = await api.post('/api/v1/auth/register', {
            email: candidateEmail,
            password: password,
            role: 'CANDIDATE',
            firstName: 'Test',
            lastName: 'Duplicate'
        });

        expect(response.status).toBe(409);
    });

    it('should login candidate and return JWT', async () => {
        const response = await api.post('/api/v1/auth/login', {
            email: candidateEmail,
            password: password
        });

        expect(response.status).toBe(200);
        expect(response.data).toHaveProperty('accessToken');
        expect(response.data).toHaveProperty('refreshToken');
        
        candidateToken = response.data.accessToken;
    });

    it('should reject invalid password', async () => {
        const response = await api.post('/api/v1/auth/login', {
            email: candidateEmail,
            password: 'WrongPassword!'
        });

        expect(response.status).toBe(401);
    });

    it('should access protected endpoint with valid JWT', async () => {
        const authApi = createApiClient(candidateToken);
        const response = await authApi.get('/api/v1/users/me');

        expect(response.status).toBe(200);
        expect(response.data.email).toBe(candidateEmail);
        expect(response.data.role).toBe('CANDIDATE');
    });

    it('should reject access with missing JWT', async () => {
        const response = await api.get('/api/v1/users/me');
        expect(response.status).toBe(401);
    });

    it('should reject access with invalid JWT', async () => {
        const invalidApi = createApiClient('invalid.jwt.token');
        const response = await invalidApi.get('/api/v1/users/me');
        expect(response.status).toBe(401);
    });
});
