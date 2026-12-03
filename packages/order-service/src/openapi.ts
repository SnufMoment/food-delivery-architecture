export const openapi = {
    openapi: '3.0.3',
    info: { title: 'order-service', version: '1.0.0' },
    paths: {
        '/orders': { post: { summary: 'Создать заказ (CLIENT)', responses: { '201': { description: 'Заказ создан' }, '400': { description: 'Ошибка валидации' }, '409': { description: 'Блюдо недоступно' } } } },
        '/orders/my': { get: { summary: 'История заказов клиента', responses: { '200': { description: 'Список заказов' } } } },
        '/orders/restaurant': { get: { summary: 'Заказы ресторана', responses: { '200': { description: 'Список заказов' } } } },
        '/orders/available': { get: { summary: 'Заказы, доступные для доставки (COURIER)', responses: { '200': { description: 'Список заказов' } } } },
        '/orders/{id}': { get: { summary: 'Заказ по id (для участников)', responses: { '200': { description: 'Заказ' }, '403': { description: 'Нет доступа' }, '404': { description: 'Не найден' } } } },
        '/orders/{id}/status': { patch: { summary: 'Смена статуса по диаграмме состояний', responses: { '200': { description: 'Статус изменён' }, '409': { description: 'Конфликт: статус уже изменён' } } } },
    },
};