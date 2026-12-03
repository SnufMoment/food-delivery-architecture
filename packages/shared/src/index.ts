export type Role = 'CLIENT' | 'RESTAURANT' | 'COURIER' | 'ADMIN';
export type OrderStatus =
    | 'NEW' | 'CONFIRMED' | 'PREPARING' | 'READY'
    | 'IN_DELIVERY' | 'DELIVERED' | 'CANCELLED';
export type PaymentMethod = 'CASH' | 'CARD_ONLINE';

export interface DishDto {
    id: string; categoryId: string; name: string; description: string | null;
    composition: string | null; price: number; isAvailable: boolean;
    restaurantId: string;
}
export interface RestaurantDto { id: string; name: string; address: string; minOrderAmount: number; zones: string[]; }
export interface CreateOrderDto {
    restaurantId: string; area: string; address: string;
    comment?: string; paymentMethod: PaymentMethod;
    items: { dishId: string; qty: number }[];
}
export interface OrderDto {
    id: string; status: OrderStatus; total: number; area: string; address: string;
    comment: string | null; paymentMethod: PaymentMethod; courierId: string | null;
    restaurantId: string; clientId: string; createdAt: string;
    items: { dishId: string; dishName: string; price: number; qty: number }[];
}