import { createHash } from 'node:crypto';
import { jwtDecrypt, type JWTPayload } from 'jose';

/**
 * The shared JWT secret. Deliberately no fallback: a default committed to source would let anyone
 * mint tokens this service accepts. server.ts checks it at startup (via getJwtKey) so a missing or
 * too-short variable fails fast instead of surfacing as a 401 on every request.
 */
export const getJwtSecret = (): string => {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('JWT_SECRET environment variable is not set');
    }
    return secret;
};

const MIN_SECRET_BYTES = 32;
let cachedKey: { secret: string; key: Uint8Array } | undefined;

/**
 * The AES-256 key that decrypts SnapHire tokens: the SHA-256 of JWT_SECRET, derived exactly like
 * the Java services' JweKeys and the Python services' jwt_auth, so all of them share one key.
 */
export const getJwtKey = (): Uint8Array => {
    const secret = getJwtSecret();
    if (cachedKey?.secret !== secret) {
        const bytes = Buffer.from(secret, 'utf8');
        if (bytes.length < MIN_SECRET_BYTES) {
            throw new Error(`JWT_SECRET must be at least ${MIN_SECRET_BYTES} bytes long`);
        }
        cachedKey = { secret, key: new Uint8Array(createHash('sha256').update(bytes).digest()) };
    }
    return cachedKey.key;
};

/**
 * Decrypts and checks a token. Every SnapHire token is an encrypted JWT (compact JWE, "alg":"dir",
 * "enc":"A256GCM"): AES-GCM is authenticated encryption, so a token that was altered, made with
 * another key, or merely signed instead of encrypted is rejected here, as is an expired one.
 */
export const decryptToken = async (token: string): Promise<JWTPayload> => {
    const { payload } = await jwtDecrypt(token, getJwtKey(), {
        keyManagementAlgorithms: ['dir'],
        contentEncryptionAlgorithms: ['A256GCM'],
        requiredClaims: ['sub', 'exp'],
    });
    return payload;
};
