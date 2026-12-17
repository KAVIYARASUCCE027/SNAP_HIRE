import { createApiClient } from '../utils/apiClient.js';
import { v4 as uuidv4 } from 'uuid';

describe('Failure Paths E2E', () => {
    const api = createApiClient();
    
    it('should return 401 for protected route without auth', async () => {
        const response = await api.get('/api/v1/users/me');
        expect(response.status).toBe(401);
        expect(response.data).toHaveProperty('timestamp');
        expect(response.data).toHaveProperty('traceId'); // Correlation ID propagation
    });

    it('should return 404 for non-existent service/route', async () => {
        const response = await api.get('/api/v1/invalid-service/route');
        expect(response.status).toBe(404);
    });
});
