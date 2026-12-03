import { NextFunction, Request, Response } from 'express';
import type { Role } from 'food-delivery-shared';

export class AppError extends Error {
    constructor(public status: number, message: string) { super(message); }
}
export const asyncH =
    (fn: (req: Request, res: Response) => Promise<unknown>) =>
        (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction) {
    const status = err instanceof AppError ? err.status : 500;
    res.status(status).json({ error: err.message });
}
export interface Actor { id: string; role: Role; restaurantId: string | null; }
export function actor(req: Request): Actor {
    const id = req.header('x-user-id');
    const role = req.header('x-user-role') as Role | undefined;
    if (!id || !role) throw new AppError(401, 'Auth headers missing');
    return { id, role, restaurantId: req.header('x-user-restaurant') ?? null };
}
export function roleRequired(...roles: Role[]) {
    return (req: Request, _res: Response, next: NextFunction) => {
        const r = req.header('x-user-role') as Role | undefined;
        if (!r || !roles.includes(r)) return next(new AppError(403, 'Forbidden'));
        next();
    };
}