import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { createProxyMiddleware } from 'http-proxy-middleware';

const app = express();
app.use(cors());
const SECRET = process.env.JWT_SECRET || 'dev-secret';
const TARGETS = {
    auth:  process.env.AUTH_URL  || 'http://localhost:3001',
    menu:  process.env.MENU_URL  || 'http://localhost:3002',
    order: process.env.ORDER_URL || 'http://localhost:3003',
};
const proxies = Object.fromEntries(
    Object.entries(TARGETS).map(([k, t]) => [k, createProxyMiddleware({ target: t, changeOrigin: true })]),
);

function verify(req: express.Request, res: express.Response, next: express.NextFunction) {
    const h = req.header('authorization') || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Token required' });
    try {
        (req as any).user = jwt.verify(token, SECRET);
        next();
    } catch { return res.status(401).json({ error: 'Invalid or expired token' }); }
}

function forward(key: 'auth' | 'menu' | 'order') {
    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
        const u = (req as any).user;
        if (u) {
            req.headers['x-user-id'] = u.sub;
            req.headers['x-user-role'] = u.role;
            if (u.restaurantId) req.headers['x-user-restaurant'] = u.restaurantId;
        }
        return (proxies[key] as any)(req, res, next);
    };
}

// --- AUTH ---
app.all('/auth/login', forward('auth'));
app.all('/auth/register', forward('auth'));
app.all('/auth/me', verify, forward('auth'));

// --- MENU (чтение открыто) ---
app.get('/menu/restaurants', forward('menu'));
app.get('/menu/restaurants/*', forward('menu'));

// --- MENU (управление требует токен) ---
app.post('/menu/categories', verify, forward('menu'));
app.post('/menu/dishes', verify, forward('menu'));
app.put('/menu/dishes/*', verify, forward('menu'));
app.delete('/menu/dishes/*', verify, forward('menu'));

// --- ORDERS (всё требует токен) ---
app.post('/orders', verify, forward('order'));
app.get('/orders', verify, forward('order'));
app.get('/orders/*', verify, forward('order'));
app.patch('/orders/*', verify, forward('order'));

app.get('/docs', (_req, res) => res
    .status(200)
    .send('<h1>API documentation</h1><ul><li><a href="/auth/docs">auth-service</a></li><li><a href="/menu/docs">menu-service</a></li><li><a href="/orders/docs">order-service</a></li></ul>'));

app.listen(8080, '0.0.0.0', () => console.log('api-gateway :8080'));