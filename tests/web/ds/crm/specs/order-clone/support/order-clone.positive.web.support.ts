import { requireDefined, type CrmOrderDetail } from '@shared/api/common/schemas/order.schema.js';

export function extractCategoryId(order: CrmOrderDetail): string {
    if (typeof order.category === 'string') return order.category;
    return requireDefined(order.category?.id, `Order ${order.id} missing category id`);
}
