import { env } from '../config/env.js';
export function errorHandler(err, _req, res, next) {
    if (env.NODE_ENV !== 'test') {
        console.error('Unhandled Application Error:', err);
    }
    if (res.headersSent) {
        next(err);
        return;
    }
    const statusCode = err.status || err.statusCode || 500;
    const message = err.message || 'Internal Server Error';
    res.status(statusCode).json({
        success: false,
        error: message,
        ...(err.retryAfterSeconds ? { retryAfterSeconds: err.retryAfterSeconds } : {}),
        ...(env.NODE_ENV === 'development' ? { stack: err.stack } : {}),
    });
}
