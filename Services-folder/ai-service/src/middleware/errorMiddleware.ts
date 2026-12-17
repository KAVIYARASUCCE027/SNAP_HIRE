import { Request, Response, NextFunction } from 'express';

export const errorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
    console.error(`[ERROR] ${req.method} ${req.url}:`, err);

    const status = err.status || 500;
    const code = err.code || (status === 500 ? 'INTERNAL_ERROR' : 'VALIDATION_ERROR');
    const message = status === 500 ? 'An unexpected error occurred' : err.message;
    
    // Never expose stack traces or secrets
    res.status(status).json({
        timestamp: new Date().toISOString(),
        status,
        code,
        message,
        path: req.originalUrl,
        traceId: req.headers['x-correlation-id'] || 'unknown'
    });
};
