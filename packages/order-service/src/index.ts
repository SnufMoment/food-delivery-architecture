import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { PrismaClient } from '@prisma/client';
import type { CreateOrderDto, DishDto, OrderStatus, Role } from 'food-delivery-shared';
import { AppError, asyncH, actor, errorHandler } from './http';
import { openapi } from './openapi';

const prisma = new PrismaClient();
const app = express();
app.use(express.json());
app.use('/orders/docs', swaggerUi.serve, swaggerUi.setup(openapi));
const MENU_URL = process.env.MENU_URL || 'http://localhost:3002';

// допустимые дуги диаграммы состояний и роли-инициаторы
const RULES: Record<OrderStatus, { from: OrderStatus[]; roles: Role[] }> = {
    CONFIRMED:   { from: ['NEW'],                          roles: ['RESTAURANT'] },
    PREPARING:   { from: ['CONFIRMED'],                    roles: ['RESTAURANT'] },
    READY:       { from: ['PREPARING'],                    roles: ['RESTAURANT'] },
    CANCELLED:   { from: ['NEW', 'CONFIRMED', 'PREPARING'],roles: ['RESTAURANT', 'CLIENT'] },
    IN_DELIVERY: { from: ['READY'],                        roles: ['COURIER'] },
    DELIVERED:   { from: ['IN_DELIVERY'],                  roles: ['COURIER'] },
    NEW:         { from: [],                               roles: [] },
};

function toDto(o: any) {
    return {
        id: o.id, status: o.status, total: Number(o.total), area: o.area, address: o.address,
        comment: o.comment, paymentMethod: o.paymentMethod, courierId: o.courierId,
        restaurantId: o.restaurantId, clientId: o.clientId, createdAt: o.createdAt,
        items: o.items.map((i: any) => ({ dishId: i.dishId, dishName: i.dishName, price: Number(i.priceSnapshot), qty: i.qty })),
    };
}

app.post('/orders', asyncH(async (req, res) => {
    const a = actor(req);
    if (a.role !== 'CLIENT') throw new AppError(403, 'Clients only');
    const dto = req.body as CreateOrderDto;
    if (!dto.items?.length || !dto.area || !dto.address || !dto.paymentMethod)
        throw new AppError(400, 'items, area, address, paymentMethod required');

    const ids = [...new Set(dto.items.map(i => i.dishId))];
    const r = await fetch(`${MENU_URL}/menu/dishes/internal?ids=${ids.join(',')}`);
    if (!r.ok) throw new AppError(502, 'menu-service unavailable');
    const dishes = new Map<string, DishDto>((await r.json() as DishDto[]).map(d => [d.id, d]));

    let total = 0;
    const snapshots = dto.items.map(i => {
        const d = dishes.get(i.dishId);
        if (!d) throw new AppError(404, `Dish ${i.dishId} not found`);
        if (!d.isAvailable) throw new AppError(409, `Dish ${d.name} unavailable`);
        if (d.restaurantId !== dto.restaurantId) throw new AppError(400, 'Dishes from different restaurants');
        if (i.qty <= 0) throw new AppError(400, 'qty must be positive');
        total += d.price * i.qty;
        return { dishId: d.id, dishName: d.name, priceSnapshot: d.price, qty: i.qty };
    });

    const rr = await fetch(`${MENU_URL}/menu/restaurants/internal/${dto.restaurantId}`);
    if (!rr.ok) throw new AppError(404, 'Restaurant not found');
    const rest = await rr.json() as { minOrderAmount: number; zones: string[] };
    if (!rest.zones.includes(dto.area)) throw new AppError(400, 'Address outside delivery zones');
    if (total < rest.minOrderAmount) throw new AppError(400, `Below minimum order amount ${rest.minOrderAmount}`);

    // шаг 2 саги: одна локальная ACID-транзакция со снапшотами цен
    const order = await prisma.$transaction((tx: any) =>
        tx.order.create({
            data: {
                clientId: a.id, restaurantId: dto.restaurantId, area: dto.area,
                address: dto.address, comment: dto.comment ?? null,
                paymentMethod: dto.paymentMethod, total,
                items: { create: snapshots },
                payment: { create: { method: dto.paymentMethod, amount: total } },
                statusHistory: { create: { status: 'NEW', changedBy: a.id } },
            },
            include: { items: true },
        }),
    );
    res.status(201).json(toDto(order));
}));

app.patch('/orders/:id/status', asyncH(async (req, res) => {
    const a = actor(req);
    const next = req.body.status as OrderStatus;
    const rule = RULES[next];
    if (!rule) throw new AppError(400, 'Unknown status');
    if (!rule.roles.includes(a.role)) throw new AppError(403, 'Role cannot set this status');

    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) throw new AppError(404, 'Order not found');
    if (!rule.from.includes(order.status)) throw new AppError(409, `Cannot go ${order.status} -> ${next}`);
    if (a.role === 'RESTAURANT' && order.restaurantId !== a.restaurantId) throw new AppError(403, 'Not your order');
    if (a.role === 'CLIENT' && order.clientId !== a.id) throw new AppError(403, 'Not your order');
    if (a.role === 'COURIER' && next === 'DELIVERED' && order.courierId !== a.id) throw new AppError(403, 'Not your order');

    // оптимистичное обновление: защита от гонки двух курьеров / двух подтверждений
    const updated = await prisma.order.updateMany({
        where: {
            id: order.id, status: order.status,
            ...(next === 'IN_DELIVERY' ? { courierId: null } : {}),
        },
        data: { status: next, ...(next === 'IN_DELIVERY' ? { courierId: a.id } : {}) },
    });
    if (updated.count === 0) throw new AppError(409, 'Status already changed');

    await prisma.$transaction([
        prisma.orderStatusHistory.create({ data: { orderId: order.id, status: next, changedBy: a.id } }),
        ...(next === 'DELIVERED'
            ? [prisma.payment.updateMany({ where: { orderId: order.id }, data: { status: 'PAID' } })]
            : []),
    ]);
    res.json({ ok: true, status: next });
}));

app.get('/orders/my', asyncH(async (req, res) => {
    const a = actor(req);
    const rows = await prisma.order.findMany({ where: { clientId: a.id }, include: { items: true }, orderBy: { createdAt: 'desc' } });
    res.json(rows.map(toDto));
}));
app.get('/orders/restaurant', asyncH(async (req, res) => {
    const a = actor(req);
    if (a.role !== 'RESTAURANT' || !a.restaurantId) throw new AppError(403, 'Restaurants only');
    const rows = await prisma.order.findMany({ where: { restaurantId: a.restaurantId }, include: { items: true }, orderBy: { createdAt: 'desc' } });
    res.json(rows.map(toDto));
}));
app.get('/orders/available', asyncH(async (req, res) => {
    const a = actor(req);
    if (a.role !== 'COURIER') throw new AppError(403, 'Couriers only');
    const rows = await prisma.order.findMany({ where: { status: 'READY', courierId: null }, include: { items: true } });
    res.json(rows.map(toDto));
}));
app.get('/orders/:id', asyncH(async (req, res) => {
    const a = actor(req);
    const o = await prisma.order.findUnique({ where: { id: req.params.id }, include: { items: true, statusHistory: true, payment: true } });
    if (!o) throw new AppError(404, 'Order not found');
    const allowed = a.role === 'ADMIN' || o.clientId === a.id || o.restaurantId === a.restaurantId || o.courierId === a.id;
    if (!allowed) throw new AppError(403, 'Forbidden');
    res.json(toDto(o));
}));

app.use(errorHandler);
app.listen(3003, '0.0.0.0', () => console.log('order-service :3003'));