import { createApiClient } from '../utils/apiClient.js';
import { v4 as uuidv4 } from 'uuid';

describe('RBAC and IDOR Security E2E', () => {
    const api = createApiClient();
    const candidateAEmail = `candidateA-${uuidv4()}@test.com`;
    const candidateBEmail = `candidateB-${uuidv4()}@test.com`;
    const password = 'Password123!';

    let candidateAToken: string;
    let candidateBToken: string;
    let candidateAUserId: string;

    beforeAll(async () => {
        // Create Candidate A
        await api.post('/api/v1/auth/register', {
            email: candidateAEmail, password, role: 'CANDIDATE', firstName: 'A', lastName: 'Test'
        });
        const loginA = await api.post('/api/v1/auth/login', { email: candidateAEmail, password });
        candidateAToken = loginA.data.accessToken;

        // Create Candidate B
        await api.post('/api/v1/auth/register', {
            email: candidateBEmail, password, role: 'CANDIDATE', firstName: 'B', lastName: 'Test'
        });
        const loginB = await api.post('/api/v1/auth/login', { email: candidateBEmail, password });
        candidateBToken = loginB.data.accessToken;

        // Get User A ID
        const authApiA = createApiClient(candidateAToken);
        const meA = await authApiA.get('/api/v1/users/me');
        candidateAUserId = meA.data.id;
    });

    it('should prevent Candidate B from fetching Candidate A user profile', async () => {
        const authApiB = createApiClient(candidateBToken);
        const response = await authApiB.get(`/api/v1/users/${candidateAUserId}`);
        
        // Either they don't have the route at all (only /me) or it returns 403
        expect([403, 404, 405]).toContain(response.status);
    });

    it('should prevent Candidate A from modifying Candidate B user profile', async () => {
        const authApiB = createApiClient(candidateBToken);
        const meB = await authApiB.get('/api/v1/users/me');
        const candidateBUserId = meB.data.id;

        const authApiA = createApiClient(candidateAToken);
        const response = await authApiA.put(`/api/v1/users/${candidateBUserId}`, {
            firstName: 'Hacked'
        });

        expect([403, 404, 405]).toContain(response.status);
    });

});
