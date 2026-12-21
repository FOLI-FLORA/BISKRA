import { eq } from "drizzle-orm";
import { db, orderItemsTable, type Order as DbOrder, type OrderItem as DbOrderItem } from "@workspace/db";
import { GetOrderResponse } from "@workspace/api-zod";

type SerializableOrderItem = Pick<DbOrderItem, "productId" | "productName" | "unitPriceDzd" | "quantity" | "customDetails">;

export function serializeOrderItem<T extends SerializableOrderItem>(item: T) {
  const { customDetails, ...fields } = item;
  if (customDetails && "kind" in customDetails && customDetails.kind === "flower") {
    return { ...fields, flowerDetails: customDetails };
  }
  return { ...fields, ...(customDetails ? { customDetails } : {}) };
}

export async function serializeOrder(order: DbOrder) {
  const items = await db
    .select({
      productId: orderItemsTable.productId,
      productName: orderItemsTable.productName,
      unitPriceDzd: orderItemsTable.unitPriceDzd,
      quantity: orderItemsTable.quantity,
      customDetails: orderItemsTable.customDetails,
    })
    .from(orderItemsTable)
    .where(eq(orderItemsTable.orderId, order.id));

  return GetOrderResponse.parse({
    ...order,
    items: items.map(serializeOrderItem),
  });
}
