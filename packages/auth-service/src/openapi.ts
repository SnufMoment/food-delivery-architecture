export const openapi = {
    openapi: '3.0.3',
    info: { title: 'auth-service', version: '1.0.0' },
    paths: {
        '/auth/register': { post: { summary: 'Регистрация пользователя', responses: { '201': { description: 'Создан' } } } },
        '/auth/login':    { post: { summary: 'Вход, выдача JWT',        responses: { '200': { description: 'Токен' } } } },
        '/auth/me':       { get:  { summary: 'Текущий пользователь',     responses: { '200': { description: 'Профиль' } } } },
    },
};