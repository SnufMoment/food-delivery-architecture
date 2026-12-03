export const openapi = {
    openapi: '3.0.3',
    info: { title: 'menu-service', version: '1.0.0' },
    paths: {
        '/menu/restaurants': { get: { summary: 'Список ресторанов с фильтром по зоне доставки', responses: { '200': { description: 'Список ресторанов' } } } },
        '/menu/restaurants/{id}/menu': { get: { summary: 'Меню ресторана', responses: { '200': { description: 'Категории и блюда' }, '404': { description: 'Ресторан не найден' } } } },
        '/menu/categories': { post: { summary: 'Создать категорию (RESTAURANT)', responses: { '201': { description: 'Категория создана' } } } },
        '/menu/dishes': { post: { summary: 'Создать блюдо (RESTAURANT)', responses: { '201': { description: 'Блюдо создано' } } } },
        '/menu/dishes/{id}': {
            put: { summary: 'Обновить блюдо (RESTAURANT)', responses: { '200': { description: 'Блюдо обновлено' } } },
            delete: { summary: 'Удалить блюдо (RESTAURANT)', responses: { '200': { description: 'Блюдо удалено' } } },
        },
        '/menu/dishes/internal': { get: { summary: 'Внутренний: блюда по id (для order-service)', responses: { '200': { description: 'Блюда со данными для снапшота' } } } },
        '/menu/restaurants/internal/{id}': { get: { summary: 'Внутренний: мин. сумма и зоны ресторана', responses: { '200': { description: 'Параметры ресторана' } } } },
        '/menu/restaurants/internal': { post: { summary: 'Внутренний: создать ресторан (для auth-service)', responses: { '201': { description: 'Ресторан создан' } } } },
    },
};