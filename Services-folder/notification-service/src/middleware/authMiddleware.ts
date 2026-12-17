import { Request, Response, NextFunction } from 'express';
import { decryptToken } from '../config/jwt.js';

declare global {
    namespace Express {
        interface Request {
            user?: any;
        }
    }
}

export const authenticateJwt = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }

    const token = authHeader.split(' ')[1];
    try {
        req.user = await decryptToken(token);
    } catch (err) {
        res.status(401).json({ message: 'Invalid token' });
        return;
    }
    next();
};
