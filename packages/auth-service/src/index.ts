import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import swaggerUi from 'swagger-ui-express';
import { PrismaClient } from '@prisma/client';
import { AppError, asyncH, actor, errorHandler } from './http';
import { openapi } from './openapi';

const prisma = new PrismaClient(); // Singleton: один клиент на процесс
const app = express();
app.use(express.json());
app.use('/auth/docs', swaggerUi.serve, swaggerUi.setup(openapi));
const SECRET = process.env.JWT_SECRET || 'dev-secret';
const MENU_URL = process.env.MENU_URL || 'http://localhost:3002';

app.post('/auth/register', asyncH(async (req, res) => {
    const { email, password, role, restaurantName, address, areaName } = req.body;
    if (!email || !password || !role) throw new AppError(400, 'email, password, role required');
    if (await prisma.user.findUnique({ where: { email } })) throw new AppError(409, 'Email already registered');
    let restaurantId: string | undefined;
    if (role === 'RESTAURANT') {
        if (!restaurantName || !address || !areaName) throw new AppError(400, 'restaurantName, address, areaName required');
        const r = await fetch(`${MENU_URL}/menu/restaurants/internal`, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: restaurantName, address, areaName }),
        });
        if (!r.ok) throw new AppError(502, 'menu-service unavailable');
        restaurantId = (await r.json() as { id: string }).id;
    }
    const user = await prisma.user.create({
        data: { email, passwordHash: await bcrypt.hash(password, 10), role, restaurantId },
    });
    res.status(201).json({ id: user.id, email: user.email, role: user.role, restaurantId: user.restaurantId });
}));

app.post('/auth/login', asyncH(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { email: req.body?.email } });
    if (!user || !(await bcrypt.compare(req.body?.password ?? '', user.passwordHash)))
        throw new AppError(401, 'Invalid credentials');
    const token = jwt.sign({ sub: user.id, role: user.role, restaurantId: user.restaurantId }, SECRET, { expiresIn: '12h' });
    res.json({ token });
}));

app.get('/auth/me', asyncH(async (req, res) => {
    const a = actor(req);
    const user = await prisma.user.findUnique({ where: { id: a.id } });
    if (!user) throw new AppError(404, 'User not found');
    res.json({ id: user.id, email: user.email, role: user.role, restaurantId: user.restaurantId });
}));

app.use(errorHandler);

async function seed() { // демонстрационные данные, идемпотентно
    if ((await prisma.user.count()) > 0) return;
    const hash = await bcrypt.hash('demo123', 10);
    const REST_ID = '11111111-1111-4111-8111-111111111111';
    await prisma.user.createMany({
        data: [
            { email: 'client@demo.ru',  passwordHash: hash, role: 'CLIENT' },
            { email: 'owner@demo.ru',   passwordHash: hash, role: 'RESTAURANT', restaurantId: REST_ID },
            { email: 'courier@demo.ru', passwordHash: hash, role: 'COURIER' },
            { email: 'admin@demo.ru',   passwordHash: hash, role: 'ADMIN' },
        ],
    });
    console.log('seeded demo users');
}
seed().then(() => app.listen(3001, '0.0.0.0', () => console.log('auth-service :3001')));