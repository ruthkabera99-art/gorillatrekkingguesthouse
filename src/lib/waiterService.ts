export type WaiterItem = {
  id: string;
  status: string;
  department: "kitchen" | "bar";
  quantity: number;
  unit_price: number;
  note?: string | null;
  product?: { name: string } | null;
};

export type WaiterOrder = {
  id: string;
  source_type: "room" | "table";
  source_id: string;
  status: string;
  payment_status: "unpaid" | "paid" | "charged_to_room";
  total: number;
  created_at: string;
  guest_name: string | null;
  guest_phone: string | null;
  assigned_waiter_id: string | null;
  assigned_waiter: string | null;
  notes: string | null;
  order_items: WaiterItem[];
};

export type WaiterOrderPhase = "new" | "preparing" | "ready" | "delivered" | "cancelled";

export const activeOrderItems = (order: Pick<WaiterOrder, "order_items">) =>
  (order.order_items || []).filter((item) => item.status !== "cancelled");

export function waiterCanSeeOrder(order: Pick<WaiterOrder, "assigned_waiter_id" | "status">, userId: string) {
  return order.assigned_waiter_id === userId || (!order.assigned_waiter_id && order.status === "pending");
}

export function waiterCanAccept(order: Pick<WaiterOrder, "assigned_waiter_id" | "status">, userId: string) {
  return order.status === "pending" && waiterCanSeeOrder(order, userId);
}

export function waiterCanDeliver(order: WaiterOrder, userId: string) {
  const items = activeOrderItems(order);
  return order.assigned_waiter_id === userId
    && !["delivered", "cancelled"].includes(order.status)
    && items.length > 0
    && items.every((item) => ["ready", "delivered"].includes(item.status));
}

export function waiterCanCollectPayment(order: WaiterOrder, userId: string) {
  return order.assigned_waiter_id === userId
    && order.payment_status === "unpaid"
    && order.status !== "cancelled";
}

export function waiterOrderPhase(order: WaiterOrder, userId: string): WaiterOrderPhase {
  if (order.status === "cancelled") return "cancelled";
  if (order.status === "delivered") return "delivered";
  if (waiterCanDeliver(order, userId)) return "ready";
  if (order.status === "preparing" || order.status === "ready") return "preparing";
  return "new";
}

export function waiterOrderTotal(order: Pick<WaiterOrder, "order_items" | "total">) {
  const items = activeOrderItems(order);
  return items.length
    ? items.reduce((sum, item) => sum + Number(item.unit_price) * item.quantity, 0)
    : Number(order.total) || 0;
}
