import { describe, expect, it } from "vitest";
import {
  waiterCanAccept,
  waiterCanCollectPayment,
  waiterCanDeliver,
  waiterCanSeeOrder,
  waiterOrderPhase,
  waiterOrderTotal,
  type WaiterOrder,
} from "./waiterService";

const order = (overrides: Partial<WaiterOrder> = {}): WaiterOrder => ({
  id: "order-1",
  source_type: "table",
  source_id: "4",
  status: "preparing",
  payment_status: "unpaid",
  total: 0,
  created_at: "2026-12-18T12:00:00Z",
  guest_name: "Aline",
  guest_phone: "0788000000",
  assigned_waiter_id: "waiter-1",
  assigned_waiter: "Jean",
  notes: null,
  order_items: [
    { id: "item-1", status: "ready", department: "kitchen", quantity: 2, unit_price: 3000 },
    { id: "item-2", status: "ready", department: "bar", quantity: 1, unit_price: 1500 },
  ],
  ...overrides,
});

describe("waiter service rules", () => {
  it("shows new unassigned guest orders and the waiter's own orders, but not another waiter's orders", () => {
    expect(waiterCanSeeOrder(order({ status: "pending", assigned_waiter_id: null }), "waiter-1")).toBe(true);
    expect(waiterCanSeeOrder(order(), "waiter-1")).toBe(true);
    expect(waiterCanSeeOrder(order({ assigned_waiter_id: "waiter-2" }), "waiter-1")).toBe(false);
  });

  it("lets a waiter accept only pending orders they can see", () => {
    expect(waiterCanAccept(order({ status: "pending", assigned_waiter_id: null }), "waiter-1")).toBe(true);
    expect(waiterCanAccept(order({ status: "pending" }), "waiter-1")).toBe(true);
    expect(waiterCanAccept(order(), "waiter-1")).toBe(false);
  });

  it("allows delivery only after every kitchen and bar item is ready", () => {
    expect(waiterCanDeliver(order(), "waiter-1")).toBe(true);
    expect(waiterCanDeliver(order({ order_items: [order().order_items[0], { ...order().order_items[1], status: "preparing" }] }), "waiter-1")).toBe(false);
    expect(waiterCanDeliver(order(), "waiter-2")).toBe(false);
    expect(waiterOrderPhase(order(), "waiter-1")).toBe("ready");
  });

  it("keeps room-charged orders on the guest bill instead of collecting payment again", () => {
    expect(waiterCanCollectPayment(order(), "waiter-1")).toBe(true);
    expect(waiterCanCollectPayment(order({ payment_status: "charged_to_room" }), "waiter-1")).toBe(false);
    expect(waiterCanCollectPayment(order({ payment_status: "paid" }), "waiter-1")).toBe(false);
  });

  it("totals only active items using their recorded quantities and prices", () => {
    expect(waiterOrderTotal(order())).toBe(7500);
    expect(waiterOrderTotal(order({ order_items: [{ ...order().order_items[0], status: "cancelled" }, order().order_items[1]] }))).toBe(1500);
  });
});
