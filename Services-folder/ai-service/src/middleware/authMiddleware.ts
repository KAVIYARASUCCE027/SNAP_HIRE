import { Request, Response, NextFunction } from 'express';
import { decryptToken } from '../config/jwt.js';

export interface AuthRequest extends Request {
    user?: {
        id: string;
        email: string;
        role: string;
    };
}

export const authenticateJwt = async (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
            timestamp: new Date().toISOString(),
            status: 401,
            code: 'AUTHENTICATION_ERROR',
            message: 'Missing or invalid token',
            path: req.originalUrl,
            traceId: req.headers['x-correlation-id'] || 'unknown'
        });
    }

    const token = authHeader.split(' ')[1];
    try {
        const decoded = await decryptToken(token);
        req.user = {
            id: decoded.sub as string,
            email: decoded.email as string,
            role: decoded.role as string
        };
    } catch (error) {
        return res.status(401).json({
            timestamp: new Date().toISOString(),
            status: 401,
            code: 'AUTHENTICATION_ERROR',
            message: 'Invalid or expired token',
            path: req.originalUrl,
            traceId: req.headers['x-correlation-id'] || 'unknown'
        });
    }
    next();
};

export const requireRole = (allowedRoles: string[]) => {
    return (req: AuthRequest, res: Response, next: NextFunction) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                timestamp: new Date().toISOString(),
                status: 403,
                code: 'AUTHORIZATION_ERROR',
                message: 'Insufficient permissions',
                path: req.originalUrl,
                traceId: req.headers['x-correlation-id'] || 'unknown'
            });
        }
        next();
    };
};
