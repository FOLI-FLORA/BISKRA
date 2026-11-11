import { eq } from "drizzle-orm";
import { db, orderItemsTable, type Order as DbOrder } from "@workspace/db";
import { GetOrderResponse } from "@workspace/api-zod";

export async function serializeOrder(order: DbOrder) {
  const items = await db
    .select({
      productId: orderItemsTable.productId,
      productName: orderItemsTable.productName,
      unitPriceDzd: orderItemsTable.unitPriceDzd,
      quantity: orderItemsTable.quantity,
    })
    .from(orderItemsTable)
    .where(eq(orderItemsTable.orderId, order.id));

  return GetOrderResponse.parse({ ...order, items });
}
