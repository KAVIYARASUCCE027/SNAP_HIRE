import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';

export const GATEWAY_URL = process.env.GATEWAY_URL || 'http://localhost:8080';

export const createApiClient = (token?: string) => {
    const client = axios.create({
        baseURL: GATEWAY_URL,
        headers: {
            'Content-Type': 'application/json',
            'X-Correlation-ID': uuidv4()
        },
        // Don't throw errors on 4xx/5xx for easier testing of error paths
        validateStatus: () => true,
    });

    if (token) {
        client.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    }

    return client;
};
