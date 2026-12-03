import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { PrismaClient } from '@prisma/client';
import { AppError, asyncH, actor, roleRequired, errorHandler } from './http';
import { openapi } from './openapi';

const prisma = new PrismaClient();
const app = express();
app.use(express.json());
app.use('/menu/docs', swaggerUi.serve, swaggerUi.setup(openapi));

app.get('/menu/restaurants', asyncH(async (req, res) => {
    const area = req.query.area as string | undefined;
    const rows = await prisma.restaurant.findMany({
        where: area ? { zones: { some: { areaName: area } } } : undefined,
        include: { zones: true },
    });
    res.json(rows.map((r: any) => ({
        id: r.id, name: r.name, address: r.address,
        minOrderAmount: Number(r.minOrderAmount), zones: r.zones.map((z: any) => z.areaName),
    })));
}));

app.get('/menu/restaurants/:id/menu', asyncH(async (req, res) => {
    const r = await prisma.restaurant.findUnique({
        where: { id: req.params.id },
        include: { categories: { include: { dishes: true } } },
    });
    if (!r) throw new AppError(404, 'Restaurant not found');
    res.json(r);
}));

// внутренние эндпоинты для order-service и auth-service
app.get('/menu/restaurants/internal/:id', asyncH(async (req, res) => {
    const r = await prisma.restaurant.findUnique({ where: { id: req.params.id }, include: { zones: true } });
    if (!r) throw new AppError(404, 'Restaurant not found');
    res.json({ id: r.id, minOrderAmount: Number(r.minOrderAmount), zones: r.zones.map((z: any) => z.areaName) });
}));
app.post('/menu/restaurants/internal', asyncH(async (req, res) => {
    const { name, address, areaName } = req.body;
    const r = await prisma.restaurant.create({
        data: { name, address, minOrderAmount: 0, zones: { create: { areaName } }, categories: { create: { title: 'Основное меню' } } },
    });
    res.status(201).json({ id: r.id });
}));
app.get('/menu/dishes/internal', asyncH(async (req, res) => {
    const ids = String(req.query.ids ?? '').split(',').filter(Boolean);
    const dishes = await prisma.dish.findMany({ where: { id: { in: ids } }, include: { category: true } });
    res.json(dishes.map((d: any) => ({
        id: d.id, categoryId: d.categoryId, name: d.name, description: d.description,
        composition: d.composition, price: Number(d.price), isAvailable: d.isAvailable,
        restaurantId: d.category.restaurantId,
    })));
}));

// управление меню: только роль RESTAURANT и только своим рестораном
async function assertOwnDish(dishId: string, restaurantId: string | null) {
    if (!restaurantId) throw new AppError(403, 'No restaurant bound to account');
    const dish = await prisma.dish.findUnique({ where: { id: dishId }, include: { category: true } });
    if (!dish || dish.category.restaurantId !== restaurantId) throw new AppError(403, 'Not your dish');
    return dish;
}
app.post('/menu/categories', roleRequired('RESTAURANT'), asyncH(async (req, res) => {
    const a = actor(req);
    if (!a.restaurantId) throw new AppError(403, 'No restaurant bound to account');
    const c = await prisma.menuCategory.create({ data: { title: req.body.title, restaurantId: a.restaurantId } });
    res.status(201).json(c);
}));
app.post('/menu/dishes', roleRequired('RESTAURANT'), asyncH(async (req, res) => {
    const a = actor(req);
    const cat = await prisma.menuCategory.findUnique({ where: { id: req.body.categoryId } });
    if (!cat || cat.restaurantId !== a.restaurantId) throw new AppError(403, 'Not your category');
    const d = await prisma.dish.create({
        data: {
            categoryId: cat.id, name: req.body.name, description: req.body.description ?? null,
            composition: req.body.composition ?? null, price: req.body.price, isAvailable: req.body.isAvailable ?? true,
        },
    });
    res.status(201).json(d);
}));
app.put('/menu/dishes/:id', roleRequired('RESTAURANT'), asyncH(async (req, res) => {
    const a = actor(req);
    await assertOwnDish(req.params.id, a.restaurantId);
    const { name, description, composition, price, isAvailable } = req.body;
    const d = await prisma.dish.update({
        where: { id: req.params.id },
        data: { name, description, composition, price, isAvailable },
    });
    res.json(d);
}));
app.delete('/menu/dishes/:id', roleRequired('RESTAURANT'), asyncH(async (req, res) => {
    const a = actor(req);
    await assertOwnDish(req.params.id, a.restaurantId);
    await prisma.dish.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
}));

app.use(errorHandler);

async function seed() { // демонстрационные данные
    if ((await prisma.restaurant.count()) > 0) return;
    await prisma.restaurant.create({
        data: {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'Демо Пицца', address: 'Москва, Тверская 1', minOrderAmount: 500,
            zones: { create: { areaName: 'Центр' } },
            categories: {
                create: [
                    { title: 'Пицца', dishes: { create: [
                                { name: 'Маргарита', price: 499, composition: 'томаты, моцарелла, базилик' },
                                { name: 'Пепперони', price: 599, composition: 'пепперони, моцарелла' },
                            ] } },
                    { title: 'Напитки', dishes: { create: [{ name: 'Морс клюквенный', price: 199 }] } },
                ],
            },
        },
    });
    console.log('seeded demo restaurant');
}
seed().then(() => app.listen(3002, '0.0.0.0', () => console.log('menu-service :3002')));