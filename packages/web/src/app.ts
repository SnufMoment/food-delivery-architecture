import type { CreateOrderDto, OrderDto, RestaurantDto, Role } from 'food-delivery-shared';

const API = 'http://localhost:8080';
const $app = () => document.getElementById('app') as HTMLElement;
const $bar = () => document.getElementById('auth-bar') as HTMLElement;
const val = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';
const esc = (s: unknown) => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c] as string);
const notify = (m: string) => { const el = document.getElementById('msg'); if (el) el.textContent = m; else alert(m); };

let token: string | null = localStorage.getItem('token');
let role: Role | null = (localStorage.getItem('role') as Role) || null;
let me: { id: string; role: Role; restaurantId: string | null } | null = null;
let cart: { dishId: string; name: string; qty: number }[] = [];
let currentRestaurant: any = null;
let poll: number | undefined;

async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
    const res = await fetch(API + path, {
        ...opts,
        headers: {
            'content-type': 'application/json',
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...(opts.headers || {}),
        },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body as { error?: string }).error || res.statusText);
    return body as T;
}
function stopPoll() { if (poll) { clearInterval(poll); poll = undefined; } }
function logout() {
    stopPoll(); token = null; role = null; me = null; cart = [];
    localStorage.removeItem('token'); localStorage.removeItem('role');
    renderLogin();
}
function setBar() {
    $bar().innerHTML = token ? `Роль: <b>${esc(role)}</b> <button data-action="logout">Выйти</button>` : '';
}

// ---------- экран входа ----------
function renderLogin() {
    stopPoll(); setBar();
    $app().innerHTML = `
    <h2>Вход</h2>
    <input id="email" placeholder="email" value="client@demo.ru">
    <input id="password" type="password" placeholder="пароль" value="demo123">
    <button data-action="login">Войти</button>
    <h2>Регистрация</h2>
    <input id="reg-email" placeholder="email">
    <input id="reg-password" type="password" placeholder="пароль">
    <select id="reg-role"><option>CLIENT</option><option>COURIER</option></select>
    <button data-action="register">Зарегистрироваться</button>
    <pre id="msg"></pre>`;
}
async function doLogin() {
    const r = await api<{ token: string }>('/auth/login', {
        method: 'POST', body: JSON.stringify({ email: val('email'), password: val('password') }),
    });
    token = r.token; localStorage.setItem('token', token);
    me = await api('/auth/me'); role = me!.role; localStorage.setItem('role', role);
    route();
}
async function doRegister() {
    await api('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email: val('reg-email'), password: val('reg-password'), role: val('reg-role') }),
    });
    notify('Регистрация успешна, можно входить.');
}
async function route() {
    // Если токена нет вообще — сразу показываем вход
    if (!token) return renderLogin();

    try {
        // Пытаемся получить данные пользователя по токену
        if (!me) me = await api('/auth/me');
        role = me!.role;
    } catch (e) {
        // Если токен протух, битый или невалидный — очищаем и показываем вход
        console.warn('Token invalid or expired, redirecting to login');
        logout();
        return;
    }

    // Если всё ок, рисуем нужный экран в зависимости от роли
    if (role === 'CLIENT') return renderClient();
    if (role === 'RESTAURANT') return renderRestaurant();
    if (role === 'COURIER') return renderCourier();

    // Fallback для админа (которого в MVP нет)
    stopPoll();
    setBar();
    $app().innerHTML = '<p>Экран администратора в MVP не реализован: используйте Swagger UI (/docs).</p>';
}

// ---------- экран клиента ----------
async function renderClient() {
    stopPoll(); setBar();
    $app().innerHTML = `
    <h2>Рестораны</h2>
    <input id="area" placeholder="зона доставки (например, Центр)">
    <button data-action="load-restaurants">Показать</button>
    <div id="restaurants"></div>
    <div id="menu"></div>
    <h2>Мои заказы</h2>
    <div id="orders"></div>
    <pre id="msg"></pre>`;
    await loadRestaurants();
    await refreshMyOrders();
    poll = window.setInterval(() => refreshMyOrders().catch(() => {}), 5000); // поллинг статуса
}
async function loadRestaurants() {
    const area = val('area');
    const rows = await api<RestaurantDto[]>(`/menu/restaurants${area ? `?area=${encodeURIComponent(area)}` : ''}`);
    document.getElementById('restaurants')!.innerHTML = rows.map(r => `
    <div class="card"><b>${esc(r.name)}</b> — ${esc(r.address)}
      (мин. сумма: ${r.minOrderAmount} ₽; зоны: ${esc(r.zones.join(', '))})
      <button data-action="open-menu" data-id="${r.id}" data-zones="${esc(r.zones.join(','))}">Меню</button></div>`).join('')
        || '<p>Ничего не найдено</p>';
}
async function openMenu(id: string, zones: string) {
    currentRestaurant = await api<any>(`/menu/restaurants/${id}/menu`);
    currentRestaurant.__zones = zones.split(',').filter(Boolean);
    document.getElementById('menu')!.innerHTML = `
    <h2>Меню: ${esc(currentRestaurant.name)}</h2>
    ${currentRestaurant.categories.map((c: any) => `
      <h3>${esc(c.title)}</h3>
      ${c.dishes.map((d: any) => `
        <div class="card">${esc(d.name)} — ${Number(d.price)} ₽ ${d.isAvailable ? '' : '<b>(недоступно)</b>'}
          <button data-action="add-cart" data-id="${d.id}" data-name="${esc(d.name)}" ${d.isAvailable ? '' : 'disabled'}>В корзину</button></div>`).join('')}`).join('')}
    <h3>Корзина и оформление</h3>
    <div id="cart"></div>
    <select id="order-area">${currentRestaurant.__zones.map((z: string) => `<option>${esc(z)}</option>`).join('')}</select>
    <input id="order-address" placeholder="улица, дом">
    <select id="order-payment"><option>CASH</option><option>CARD_ONLINE</option></select>
    <input id="order-comment" placeholder="комментарий">
    <button data-action="checkout">Оформить заказ</button>`;
    renderCart();
}
function renderCart() {
    const el = document.getElementById('cart'); if (!el) return;
    el.innerHTML = cart.map(i => `
    <div>${esc(i.name)} × ${i.qty}
      <button data-action="cart-minus" data-id="${i.dishId}">−</button>
      <button data-action="cart-plus" data-id="${i.dishId}">+</button></div>`).join('')
        || '<p>Корзина пуста</p>';
}
function addCart(dishId: string, name: string) {
    const f = cart.find(i => i.dishId === dishId);
    if (f) f.qty += 1; else cart.push({ dishId, name, qty: 1 });
    renderCart();
}
function bump(dishId: string, d: number) {
    const f = cart.find(i => i.dishId === dishId); if (!f) return;
    f.qty += d;
    if (f.qty <= 0) cart = cart.filter(i => i.dishId !== dishId);
    renderCart();
}
async function checkout() {
    if (!currentRestaurant || !cart.length) throw new Error('Корзина пуста');
    const dto: CreateOrderDto = {
        restaurantId: currentRestaurant.id,
        area: val('order-area'),
        address: `${val('order-area')}, ${val('order-address')}`,
        comment: val('order-comment') || undefined,
        paymentMethod: val('order-payment') as CreateOrderDto['paymentMethod'],
        items: cart.map(i => ({ dishId: i.dishId, qty: i.qty })),
    };
    await api<OrderDto>('/orders', { method: 'POST', body: JSON.stringify(dto) });
    cart = [];
    notify('Заказ создан');
    renderCart();
    await refreshMyOrders();
}
async function refreshMyOrders() {
    const el = document.getElementById('orders'); if (!el) return;
    const rows = await api<OrderDto[]>('/orders/my');
    el.innerHTML = rows.map(o => `
    <div class="card">Заказ ${esc(o.id.slice(0, 8))}… — <b>${esc(o.status)}</b>, ${o.total} ₽, ${esc(o.address)}
      (${o.items.map(i => `${esc(i.dishName)}×${i.qty}`).join(', ')})</div>`).join('')
        || '<p>Заказов пока нет</p>';
}

// ---------- экран ресторана ----------
const REST_ACTIONS: Record<string, { label: string; status: string }[]> = {
    NEW: [{ label: 'Принять', status: 'CONFIRMED' }, { label: 'Отклонить', status: 'CANCELLED' }],
    CONFIRMED: [{ label: 'На кухню', status: 'PREPARING' }],
    PREPARING: [{ label: 'Готов', status: 'READY' }],
};
async function renderRestaurant() {
    stopPoll(); setBar();
    me = await api('/auth/me');
    $app().innerHTML = `
    <h2>Заказы ресторану</h2>
    <button data-action="rest-refresh">Обновить</button>
    <div id="rest-orders"></div>
    <h2>Управление меню</h2>
    <button data-action="rest-menu">Обновить меню</button>
    <div id="rest-menu"></div>
    <h3>Добавить блюдо</h3>
    <select id="dish-category"></select>
    <input id="dish-name" placeholder="название">
    <input id="dish-price" type="number" placeholder="цена">
    <button data-action="rest-add-dish">Добавить</button>
    <pre id="msg"></pre>`;
    await restRefresh(); await restMenu();
    poll = window.setInterval(() => restRefresh().catch(() => {}), 5000);
}
async function restRefresh() {
    const el = document.getElementById('rest-orders'); if (!el) return;
    const rows = await api<OrderDto[]>('/orders/restaurant');
    el.innerHTML = rows.map(o => `
    <div class="card">Заказ ${esc(o.id.slice(0, 8))}… — <b>${esc(o.status)}</b>, ${o.total} ₽, ${esc(o.address)}
      (${o.items.map(i => `${esc(i.dishName)}×${i.qty}`).join(', ')})
      ${(REST_ACTIONS[o.status] || []).map(a => `
        <button data-action="rest-status" data-id="${o.id}" data-status="${a.status}">${a.label}</button>`).join('')}</div>`).join('')
        || '<p>Заказов нет</p>';
}
async function restMenu() {
    if (!me?.restaurantId) return;
    const m = await api<any>(`/menu/restaurants/${me.restaurantId}/menu`);
    document.getElementById('dish-category')!.innerHTML =
        m.categories.map((c: any) => `<option value="${c.id}">${esc(c.title)}</option>`).join('');
    document.getElementById('rest-menu')!.innerHTML = m.categories.map((c: any) => `
    <h3>${esc(c.title)}</h3>` + c.dishes.map((d: any) => `
      <div class="card">${esc(d.name)} — ${Number(d.price)} ₽, ${d.isAvailable ? 'доступно' : 'недоступно'}
        <button data-action="rest-toggle" data-id="${d.id}" data-available="${d.isAvailable}">
          ${d.isAvailable ? 'Снять с продажи' : 'Вернуть в продажу'}</button>
        <button data-action="rest-delete" data-id="${d.id}">Удалить</button></div>`).join('')).join('');
}
async function restStatus(id: string, status: string) {
    await api(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    await restRefresh();
}
async function restToggle(id: string, available: boolean) {
    await api(`/menu/dishes/${id}`, { method: 'PUT', body: JSON.stringify({ isAvailable: !available }) });
    await restMenu();
}
async function restDelete(id: string) {
    await api(`/menu/dishes/${id}`, { method: 'DELETE' });
    await restMenu();
}
async function restAddDish() {
    await api('/menu/dishes', {
        method: 'POST',
        body: JSON.stringify({ categoryId: val('dish-category'), name: val('dish-name'), price: Number(val('dish-price')) }),
    });
    notify('Блюдо добавлено');
    await restMenu();
}

// ---------- экран курьера ----------
const activeIds = (): string[] => { try { return JSON.parse(localStorage.getItem('courier-active') || '[]'); } catch { return []; } };
const setActiveIds = (ids: string[]) => localStorage.setItem('courier-active', JSON.stringify(ids));
async function renderCourier() {
    stopPoll(); setBar();
    $app().innerHTML = `
    <h2>Доступные заказы</h2>
    <button data-action="courier-refresh">Обновить</button>
    <div id="courier-available"></div>
    <h2>Мои доставки</h2>
    <div id="courier-active"></div>
    <pre id="msg"></pre>`;
    await courierRefresh(); await courierActive();
    poll = window.setInterval(() => { courierRefresh().catch(() => {}); courierActive().catch(() => {}); }, 5000);
}
async function courierRefresh() {
    const el = document.getElementById('courier-available'); if (!el) return;
    const rows = await api<OrderDto[]>('/orders/available');
    el.innerHTML = rows.map(o => `
    <div class="card">Заказ ${esc(o.id.slice(0, 8))}… — ${esc(o.address)}, ${o.total} ₽
      <button data-action="courier-accept" data-id="${o.id}">Взять</button></div>`).join('')
        || '<p>Свободных заказов нет</p>';
}
async function courierActive() {
    const el = document.getElementById('courier-active'); if (!el) return;
    const rows: OrderDto[] = [];
    for (const id of activeIds()) { try { rows.push(await api<OrderDto>(`/orders/${id}`)); } catch { /* заказ более не доступен */ } }
    setActiveIds(rows.filter(o => o.status === 'IN_DELIVERY').map(o => o.id));
    el.innerHTML = rows.map(o => `
    <div class="card">Заказ ${esc(o.id.slice(0, 8))}… — <b>${esc(o.status)}</b>, ${esc(o.address)}
      ${o.status === 'IN_DELIVERY' ? `<button data-action="courier-deliver" data-id="${o.id}">Доставлен</button>` : ''}</div>`).join('')
        || '<p>Активных доставок нет</p>';
}
async function courierAccept(id: string) {
    await api(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'IN_DELIVERY' }) });
    setActiveIds([...activeIds(), id]);
    await courierRefresh(); await courierActive();
}
async function courierDeliver(id: string) {
    await api(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'DELIVERED' }) });
    setActiveIds(activeIds().filter(x => x !== id));
    await courierRefresh(); await courierActive();
}

// ---------- единая точка обработки кликов (делегирование) ----------
document.addEventListener('click', e => {
    const el = (e.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
    if (!el) return;
    const id = el.dataset.id || '';
    const run = async () => {
        switch (el.dataset.action) {
            case 'login': return doLogin();
            case 'register': return doRegister();
            case 'logout': return logout();
            case 'load-restaurants': return loadRestaurants();
            case 'open-menu': return openMenu(id, el.dataset.zones || '');
            case 'add-cart': return addCart(id, el.dataset.name || '');
            case 'cart-plus': return bump(id, +1);
            case 'cart-minus': return bump(id, -1);
            case 'checkout': return checkout();
            case 'rest-refresh': return restRefresh();
            case 'rest-menu': return restMenu();
            case 'rest-status': return restStatus(id, el.dataset.status || '');
            case 'rest-toggle': return restToggle(id, el.dataset.available === 'true');
            case 'rest-delete': return restDelete(id);
            case 'rest-add-dish': return restAddDish();
            case 'courier-refresh': return courierRefresh();
            case 'courier-accept': return courierAccept(id);
            case 'courier-deliver': return courierDeliver(id);
        }
    };
    run().catch(err => notify((err as Error).message));
});
route();