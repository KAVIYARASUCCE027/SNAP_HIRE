import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Request, Response } from 'express';

// A stand-in for the Mongoose model: records each query and serves `rows` from it.
let rows: Array<{ notificationId: string }> = [];
const queries: Array<{ filter: unknown; skip?: number; limit?: number }> = [];
const find = jest.fn((filter: unknown) => {
    const query = { filter } as { filter: unknown; skip?: number; limit?: number };
    queries.push(query);
    const chain = {
        sort: () => chain,
        skip: (n: number) => { query.skip = n; return chain; },
        limit: (n: number) => { query.limit = n; return Promise.resolve(rows.slice(0, n)); },
    };
    return chain;
});
const countDocuments = jest.fn(async (_filter: unknown) => 42);

jest.unstable_mockModule('../models/Notification.js', () => ({
    default: { find, countDocuments },
    toApiShape: (n: { notificationId: string }) => ({ id: n.notificationId }),
}));

const { getNotifications } = await import('./notificationController.js');

const call = async (query: Record<string, string>) => {
    let status = 200;
    let body: any;
    const res = {
        status: (code: number) => { status = code; return res; },
        json: (payload: unknown) => { body = payload; return res; },
    } as unknown as Response;
    await getNotifications({ user: { sub: 'user-1' }, query } as unknown as Request, res);
    return { status, body };
};

const notifications = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ notificationId: `n${i + 1}` }));

describe('GET /notifications', () => {
    beforeEach(() => {
        rows = [];
        queries.length = 0;
        find.mockClear();
        countDocuments.mockClear();
    });

    it('lists only unread notifications, and counts only those, when asked', async () => {
        rows = notifications(2);

        const { body } = await call({ unread: 'true' });

        expect(queries[0].filter).toEqual({ userId: 'user-1', read: false });
        expect(countDocuments).toHaveBeenCalledWith({ userId: 'user-1', read: false });
        expect(body).toMatchObject({ content: [{ id: 'n1' }, { id: 'n2' }], totalElements: 42, hasMore: false });
    });

    it('continues after a given time instead of skipping by page, and says whether more follow', async () => {
        rows = notifications(4);

        const { body } = await call({ before: '2026-11-21T07:00:00.000Z', size: '3', page: '5' });

        expect(queries[0]).toEqual({
            filter: { userId: 'user-1', createdAt: { $lt: new Date('2026-11-21T07:00:00.000Z') } },
            skip: 0,
            limit: 4,
        });
        expect(countDocuments).toHaveBeenCalledWith({ userId: 'user-1' }); // the whole list, not just what follows
        expect(body.content).toEqual([{ id: 'n1' }, { id: 'n2' }, { id: 'n3' }]);
        expect(body.hasMore).toBe(true);
    });

    it('still pages the way the header bell asks', async () => {
        rows = notifications(1);

        const { body } = await call({});

        expect(queries[0]).toEqual({ filter: { userId: 'user-1' }, skip: 0, limit: 21 });
        expect(body).toMatchObject({ page: 0, size: 20, hasMore: false });
    });

    it('rejects a before value that is not a date', async () => {
        const { status, body } = await call({ before: 'yesterday-ish' });

        expect(status).toBe(400);
        expect(body.message).toMatch(/ISO date-time/);
        expect(find).not.toHaveBeenCalled();
    });
});
