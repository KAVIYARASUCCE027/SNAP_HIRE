import { createHash } from 'node:crypto';
import { EncryptJWT, SignJWT } from 'jose';
import { decryptToken, getJwtKey } from './jwt.js';

const SECRET = 'test-only-jwt-secret-0123456789abcdef0123456789abcdef';
const keyFor = (secret: string) => new Uint8Array(createHash('sha256').update(secret, 'utf8').digest());

const encrypted = (claims: Record<string, unknown>, secret = SECRET, expiresIn: string | number = '5m') =>
    new EncryptJWT(claims)
        .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
        .setSubject('user-1')
        .setIssuedAt()
        .setExpirationTime(expiresIn)
        .encrypt(keyFor(secret));

describe('decryptToken', () => {
    const original = process.env.JWT_SECRET;
    beforeEach(() => { process.env.JWT_SECRET = SECRET; });
    afterAll(() => { process.env.JWT_SECRET = original; });

    it('returns the claims of a token encrypted with the shared key', async () => {
        const payload = await decryptToken(await encrypted({ role: 'CANDIDATE', email: 'person@example.com' }));
        expect(payload.sub).toBe('user-1');
        expect(payload.role).toBe('CANDIDATE');
        expect(payload.email).toBe('person@example.com');
    });

    it('rejects a token encrypted with another secret', async () => {
        const foreign = await encrypted({ role: 'ADMIN' }, 'another-secret-0123456789abcdef0123456789abcdef');
        await expect(decryptToken(foreign)).rejects.toThrow();
    });

    it('rejects an expired token', async () => {
        const expired = await encrypted({ role: 'CANDIDATE' }, SECRET, Math.floor(Date.now() / 1000) - 10);
        await expect(decryptToken(expired)).rejects.toThrow();
    });

    it('rejects a token that is only signed, not encrypted', async () => {
        const signed = await new SignJWT({ role: 'ADMIN' })
            .setProtectedHeader({ alg: 'HS256' })
            .setSubject('user-1')
            .setExpirationTime('5m')
            .sign(new TextEncoder().encode(SECRET));
        await expect(decryptToken(signed)).rejects.toThrow();
    });

    it('rejects an altered token', async () => {
        const parts = (await encrypted({ role: 'CANDIDATE' })).split('.');
        parts[3] = (parts[3][0] === 'A' ? 'B' : 'A') + parts[3].slice(1);
        await expect(decryptToken(parts.join('.'))).rejects.toThrow();
    });

    it('refuses a secret shorter than 32 bytes', () => {
        process.env.JWT_SECRET = 'too-short';
        expect(() => getJwtKey()).toThrow(/at least 32 bytes/);
    });
});
