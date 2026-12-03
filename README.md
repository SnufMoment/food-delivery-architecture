# Food Delivery Architecture

Учебный прототип (MVP) системы управления заказами и доставкой еды для ресторанов.
Микросервисы: auth-service, menu-service, order-service + API Gateway и PostgreSQL.

## Стек
TypeScript, Node.js, Express.js, PostgreSQL, Prisma ORM, REST API, Swagger UI, Docker, Docker Compose.

## Запуск
1. Установите Docker и Docker Compose.
2. Из корня репозитория:
   docker compose up --build -d
3. При первом старте схема БД создаётся автоматически (prisma migrate deploy / db push),
   затем применяются демонстрационные данные (seed).

## URL
- Единая точка входа API (gateway): http://localhost:8080
- Документация API:                 http://localhost:8080/docs
- PostgreSQL (для DBeaver):         localhost:5432, пользователь app / пароль app_secret,
  базы auth_db, menu_db, order_db

## Демо-учётки (пароль у всех: demo123)
- client@demo.ru  — клиент
- owner@demo.ru   — администратор ресторана
- courier@demo.ru — курьер
- admin@demo.ru   — администратор платформы

## Быстрая проверка
curl -s localhost:8080/menu/restaurants
TOKEN=$(curl -s localhost:8080/auth/login -H 'content-type: application/json' \
-d '{"email":"client@demo.ru","password":"demo123"}' | sed 's/.*"token":"\([^"]*\)".*/\1/')
curl -s localhost:8080/orders/my -H "authorization: Bearer $TOKEN"

## Разработка
- Логи сервиса:            docker compose logs -f <auth|menu|order|gateway>
- Пересборка одного сервиса: docker compose up --build -d <имя>
- Полный сброс данных:     docker compose down -v && docker compose up --build -d