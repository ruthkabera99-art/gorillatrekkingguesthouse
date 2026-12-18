import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  BedDouble, BellRing, CheckCircle2, ClipboardList, Clock3, CreditCard,
  Minus, Plus, Printer, Receipt, RefreshCw, Search, Send, ShoppingCart,
  Trash2, Truck, Users, UtensilsCrossed, Wine,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import OrderStepper from "./OrderStepper";
import { printOrder } from "@/lib/printOrder";
import {
  activeOrderItems, waiterCanAccept, waiterCanCollectPayment, waiterCanDeliver,
  waiterCanSeeOrder, waiterOrderPhase, waiterOrderTotal, type WaiterOrder,
} from "@/lib/waiterService";

export type WaiterView = "orders" | "tables" | "rooms";

type TableRow = { id: string; table_number: number; capacity: number; status: string };
type BookingRow = {
  id: string;
  room_id: string;
  guest_name: string | null;
  guest_phone: string | null;
  check_in: string;
  check_out: string;
  rooms: { name: string } | null;
};
type ProductRow = {
  id: string;
  name: string;
  price: number;
  department: "kitchen" | "bar";
  category: string;
  stock: number;
};
type ServiceType = "table" | "room";
type Action = "accept" | "deliver" | "paid" | "cancel";

const money = (value: number) => `RWF ${Math.round(Number(value) || 0).toLocaleString()}`;
const phaseLabels = { new: "New order", preparing: "Being prepared", ready: "Ready to serve", delivered: "Delivered", cancelled: "Cancelled" } as const;

const WaiterPanel = ({ view }: { view: WaiterView }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [newOpen, setNewOpen] = useState(false);
  const [serviceType, setServiceType] = useState<ServiceType>("table");
  const [tableId, setTableId] = useState("");
  const [bookingId, setBookingId] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [paymentChoice, setPaymentChoice] = useState<"room" | "direct">("room");
  const [notes, setNotes] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [productSearch, setProductSearch] = useState("");
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userId = user?.id || "";

  const ordersQuery = useQuery({
    queryKey: ["waiter-orders", userId],
    enabled: !!userId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("orders")
        .select("*, order_items(*, product:products(name))")
        .order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return (data || []) as WaiterOrder[];
    },
  });
  const tablesQuery = useQuery({
    queryKey: ["waiter-tables"],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("restaurant_tables").select("id, table_number, capacity, status").order("table_number");
      if (error) throw error;
      return (data || []) as TableRow[];
    },
  });
  const bookingsQuery = useQuery({
    queryKey: ["waiter-bookings", userId],
    enabled: !!userId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("bookings")
        .select("id, room_id, guest_name, guest_phone, check_in, check_out, rooms(name)")
        .eq("status", "checked_in").order("check_out");
      if (error) throw error;
      return (data || []) as unknown as BookingRow[];
    },
  });
  const profileQuery = useQuery({
    queryKey: ["waiter-profile", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("full_name").eq("user_id", userId).maybeSingle();
      if (error) throw error;
      return data?.full_name || user?.email?.split("@")[0] || "Waiter";
    },
  });
  const productsQuery = useQuery({
    queryKey: ["waiter-products"],
    enabled: newOpen,
    queryFn: async () => {
      const { data, error } = await supabase.from("products")
        .select("id, name, price, department, category, stock")
        .eq("available", true).order("category").order("name");
      if (error) throw error;
      return (data || []) as ProductRow[];
    },
  });

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: ["waiter-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["waiter-tables"] });
      void queryClient.invalidateQueries({ queryKey: ["waiter-bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["waiter-products"] });
    }, 150);
  }, [queryClient]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel(`waiter-service-${userId}-${Math.random().toString(36).slice(2)}`);
    for (const table of ["orders", "order_items", "bookings", "restaurant_tables", "products"]) {
      channel.on("postgres_changes", { event: "INSERT", schema: "public", table }, scheduleRefresh);
      channel.on("postgres_changes", { event: "UPDATE", schema: "public", table }, scheduleRefresh);
    }
    channel.subscribe();
    return () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      supabase.removeChannel(channel);
    };
  }, [userId, scheduleRefresh]);

  const orders = useMemo(() => (ordersQuery.data || []).filter((order) => waiterCanSeeOrder(order, userId)), [ordersQuery.data, userId]);
  const tables = tablesQuery.data || [];
  const bookings = bookingsQuery.data || [];
  const products = productsQuery.data || [];
  const myName = profileQuery.data || user?.email?.split("@")[0] || "Waiter";
  const selectedBooking = bookings.find((booking) => booking.id === bookingId);
  const selectedProducts = products.filter((product) => (quantities[product.id] || 0) > 0);
  const draftTotal = selectedProducts.reduce((sum, product) => sum + Number(product.price) * quantities[product.id], 0);
  const visibleProducts = products.filter((product) => product.name.toLowerCase().includes(productSearch.trim().toLowerCase()));

  const updateParams = (changes: Record<string, string | null>) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      Object.entries(changes).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key));
      return next;
    });
  };

  const openNewOrder = (kind: ServiceType = "table", sourceId = "") => {
    setServiceType(kind);
    setTableId(kind === "table" ? sourceId : "");
    setBookingId(kind === "room" ? sourceId : "");
    const booking = kind === "room" ? bookings.find((row) => row.id === sourceId) : undefined;
    setGuestName(booking?.guest_name || "");
    setGuestPhone(booking?.guest_phone || "");
    setPaymentChoice("room");
    setNotes("");
    setQuantities({});
    setItemNotes({});
    setProductSearch("");
    setNewOpen(true);
  };

  const chooseServiceType = (kind: ServiceType) => {
    setServiceType(kind);
    setTableId("");
    setBookingId("");
    setGuestName("");
    setGuestPhone("");
  };

  const chooseBooking = (id: string) => {
    setBookingId(id);
    const booking = bookings.find((row) => row.id === id);
    setGuestName(booking?.guest_name || "");
    setGuestPhone(booking?.guest_phone || "");
  };

  const setQuantity = (product: ProductRow, change: number) => {
    setQuantities((current) => {
      const maximum = product.stock > 0 ? product.stock : 50;
      return { ...current, [product.id]: Math.max(0, Math.min(maximum, (current[product.id] || 0) + change)) };
    });
  };

  const invalidateOrders = () => queryClient.invalidateQueries({ queryKey: ["waiter-orders"] });

  const placeOrder = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Please sign in again.");
      if (serviceType === "table" && !tableId) throw new Error("Choose a table.");
      if (serviceType === "room" && !selectedBooking) throw new Error("Choose a checked-in room.");
      if (!selectedProducts.length) throw new Error("Add at least one food or drink item.");
      const { data: created, error } = await supabase.from("orders").insert({
        source_type: serviceType,
        source_id: serviceType === "room" ? selectedBooking!.room_id : tableId,
        user_id: null,
        guest_name: guestName.trim() || selectedBooking?.guest_name || null,
        guest_phone: guestPhone.trim() || selectedBooking?.guest_phone || null,
        payment_status: serviceType === "room" && paymentChoice === "room" ? "charged_to_room" : "unpaid",
        notes: notes.trim() || null,
        assigned_waiter_id: userId,
        assigned_waiter: myName,
      } as any).select("id").single();
      if (error || !created) throw error || new Error("The order was not created.");
      const { error: itemError } = await supabase.from("order_items").insert(selectedProducts.map((product) => ({
        order_id: created.id,
        product_id: product.id,
        quantity: quantities[product.id],
        unit_price: product.price,
        department: product.department,
        note: itemNotes[product.id]?.trim() || null,
      })) as any);
      if (itemError) {
        await supabase.from("orders").update({ status: "cancelled" } as any).eq("id", created.id);
        throw new Error(`The order could not be sent and was cancelled: ${itemError.message}`);
      }
      return created.id as string;
    },
    onSuccess: (_id) => {
      toast.success(serviceType === "room" ? "Room-service order sent to kitchen/bar" : `Order sent for Table ${tableId}`);
      setNewOpen(false);
      updateParams({ tab: "orders", service_status: "active", service_source: null });
      void invalidateOrders();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not place the order."),
  });

  const orderAction = useMutation({
    mutationFn: async ({ action, order }: { action: Action; order: WaiterOrder }) => {
      if (!userId) throw new Error("Please sign in again.");
      if (action === "accept") {
        let query = supabase.from("orders").update({
          status: "preparing", assigned_waiter_id: userId, assigned_waiter: myName,
        } as any).eq("id", order.id).eq("status", "pending");
        query = order.assigned_waiter_id ? query.eq("assigned_waiter_id", userId) : query.is("assigned_waiter_id", null);
        const { data, error } = await query.select("id").maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Another waiter has already accepted this order.");
        const { error: itemsError } = await supabase.from("order_items").update({ status: "preparing" } as any)
          .eq("order_id", order.id).eq("status", "pending");
        if (itemsError) throw itemsError;
      } else if (action === "deliver") {
        if (!waiterCanDeliver(order, userId)) throw new Error("Wait until every kitchen and bar item is ready.");
        const { error } = await supabase.from("orders").update({ status: "delivered" } as any)
          .eq("id", order.id).eq("assigned_waiter_id", userId);
        if (error) throw error;
        const { error: itemsError } = await supabase.from("order_items").update({ status: "delivered" } as any)
          .eq("order_id", order.id).eq("status", "ready");
        if (itemsError) throw itemsError;
      } else if (action === "paid") {
        const { error } = await supabase.from("orders").update({ payment_status: "paid" } as any)
          .eq("id", order.id).eq("assigned_waiter_id", userId).eq("payment_status", "unpaid");
        if (error) throw error;
      } else {
        const { error } = await supabase.from("orders").update({ status: "cancelled" } as any)
          .eq("id", order.id).eq("assigned_waiter_id", userId);
        if (error) throw error;
        const { error: itemsError } = await supabase.from("order_items").update({ status: "cancelled" } as any)
          .eq("order_id", order.id).neq("status", "cancelled");
        if (itemsError) throw itemsError;
      }
      return action;
    },
    onSuccess: (action) => {
      const messages: Record<Action, string> = {
        accept: "Order accepted and sent to kitchen/bar",
        deliver: "Order marked delivered",
        paid: "Payment marked paid",
        cancel: "Order cancelled and stock restored",
      };
      toast.success(messages[action]);
      void invalidateOrders();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "The order could not be updated.");
      void invalidateOrders();
    },
  });

  const runAction = (action: Action, order: WaiterOrder) => {
    if (action === "cancel" && !window.confirm("Cancel this order? Its items will be cancelled and stock restored.")) return;
    orderAction.mutate({ action, order });
  };

  const newCount = orders.filter((order) => order.status === "pending" && !order.assigned_waiter_id).length;
  const activeCount = orders.filter((order) => order.assigned_waiter_id === userId && !["delivered", "cancelled"].includes(order.status)).length;
  const readyCount = orders.filter((order) => waiterCanDeliver(order, userId)).length;
  const filter = searchParams.get("service_status") || "active";
  const sourceFilter = searchParams.get("service_source");
  const filteredOrders = orders.filter((order) => {
    if (sourceFilter && `${order.source_type}:${order.source_id}` !== sourceFilter) return false;
    if (filter === "all") return true;
    if (filter === "active") return !["delivered", "cancelled"].includes(order.status);
    return waiterOrderPhase(order, userId) === filter;
  });
  const loading = ordersQuery.isLoading || tablesQuery.isLoading || bookingsQuery.isLoading;
  const loadError = ordersQuery.error || tablesQuery.error || bookingsQuery.error;

  const retry = () => {
    void ordersQuery.refetch();
    void tablesQuery.refetch();
    void bookingsQuery.refetch();
  };

  const roomName = (roomId: string) => bookings.find((booking) => booking.room_id === roomId)?.rooms?.name || "Room";
  const destination = (order: WaiterOrder) => order.source_type === "room"
    ? `${roomName(order.source_id)} · Room service`
    : order.source_id === "online" ? "Online / takeaway" : `Table ${order.source_id}`;

  if (loading) return <div role="status" className="flex justify-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-serif text-xl font-semibold">Waiter service</h2>
          <p className="text-sm text-muted-foreground">Take orders, follow kitchen/bar progress, serve guests, and record payment.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" onClick={retry} aria-label="Refresh waiter service"><RefreshCw className="h-4 w-4" /></Button>
          <Button onClick={() => openNewOrder(view === "rooms" ? "room" : "table")} className="gap-2"><Plus className="h-4 w-4" />New order</Button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm text-destructive">Some service information could not be loaded. Your orders have not been changed.</p>
          <Button variant="outline" size="sm" onClick={retry}>Try again</Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "New guest orders", value: newCount, icon: BellRing },
          { label: "My active orders", value: activeCount, icon: ClipboardList },
          { label: "Ready to serve", value: readyCount, icon: Truck },
          { label: "Checked-in rooms", value: bookings.length, icon: BedDouble },
        ].map((stat) => (
          <Card key={stat.label}><CardContent className="flex items-center gap-3 p-4"><stat.icon className="h-5 w-5 shrink-0 text-primary" /><div><p className="text-2xl font-bold">{stat.value}</p><p className="text-xs text-muted-foreground">{stat.label}</p></div></CardContent></Card>
        ))}
      </div>

      {view === "orders" && (
        <section className="space-y-4" aria-label="Waiter orders">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select value={filter} onValueChange={(value) => updateParams({ service_status: value })}>
              <SelectTrigger className="w-full sm:w-48" aria-label="Filter orders"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active orders</SelectItem>
                <SelectItem value="new">New orders</SelectItem>
                <SelectItem value="preparing">Being prepared</SelectItem>
                <SelectItem value="ready">Ready to serve</SelectItem>
                <SelectItem value="delivered">Delivered</SelectItem>
                <SelectItem value="all">All visible orders</SelectItem>
              </SelectContent>
            </Select>
            {sourceFilter && <Button variant="outline" size="sm" onClick={() => updateParams({ service_source: null })}>Clear destination filter</Button>}
            <span className="text-sm text-muted-foreground sm:ml-auto">{filteredOrders.length} orders</span>
          </div>

          {filteredOrders.length === 0 ? (
            <Card><CardContent className="py-12 text-center"><ClipboardList className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">No orders in this view</p><p className="mt-1 text-sm text-muted-foreground">New guest orders appear here automatically.</p></CardContent></Card>
          ) : filteredOrders.map((order) => {
            const phase = waiterOrderPhase(order, userId);
            const own = order.assigned_waiter_id === userId;
            const busy = orderAction.isPending && orderAction.variables?.order.id === order.id;
            return (
              <Card key={order.id} className="overflow-hidden">
                <CardHeader className="gap-3 p-4 pb-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2"><CardTitle className="text-base">{destination(order)}</CardTitle><Badge variant={phase === "cancelled" ? "destructive" : phase === "ready" ? "default" : "secondary"}>{phaseLabels[phase]}</Badge></div>
                    <CardDescription>#{order.id.slice(0, 8).toUpperCase()} · {new Date(order.created_at).toLocaleString()}</CardDescription>
                  </div>
                  <div className="text-left sm:text-right"><p className="text-lg font-bold text-primary">{money(waiterOrderTotal(order))}</p><p className="text-xs capitalize text-muted-foreground">{order.payment_status.replaceAll("_", " ")}</p></div>
                </CardHeader>
                <CardContent className="space-y-4 p-4 pt-0">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {(order.guest_name || order.guest_phone) && <span className="inline-flex items-center gap-1"><Users className="h-4 w-4 text-muted-foreground" />{order.guest_name || "Guest"}{order.guest_phone ? ` · ${order.guest_phone}` : ""}</span>}
                    {order.assigned_waiter && <span className="text-muted-foreground">Waiter: {order.assigned_waiter}{own ? " (you)" : ""}</span>}
                  </div>
                  <OrderStepper order={order} />
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {activeOrderItems(order).map((item) => (
                      <div key={item.id} className="flex flex-col gap-1 p-3 text-sm sm:flex-row sm:items-center">
                        <span className="flex flex-1 items-center gap-2">{item.department === "kitchen" ? <UtensilsCrossed className="h-4 w-4 text-primary" /> : <Wine className="h-4 w-4 text-primary" />}<span className="font-medium">{item.product?.name || "Menu item"} × {item.quantity}</span></span>
                        <span className="capitalize text-muted-foreground">{item.department} · {item.status}</span>
                        <span className="sm:w-28 sm:text-right">{money(item.unit_price * item.quantity)}</span>
                        {item.note && <p className="text-xs italic text-muted-foreground sm:basis-full">Note: {item.note}</p>}
                      </div>
                    ))}
                  </div>
                  {order.notes && <p className="rounded-md bg-muted/50 p-3 text-sm"><span className="font-medium">Order notes:</span> {order.notes}</p>}
                  <div className="flex flex-wrap gap-2">
                    {waiterCanAccept(order, userId) && <Button size="sm" disabled={busy} onClick={() => runAction("accept", order)} className="gap-2"><Send className="h-4 w-4" />{own ? "Send to kitchen/bar" : "Accept order"}</Button>}
                    {waiterCanDeliver(order, userId) && <Button size="sm" disabled={busy} onClick={() => runAction("deliver", order)} className="gap-2"><Truck className="h-4 w-4" />Mark delivered</Button>}
                    {own && phase === "preparing" && <span className="inline-flex items-center gap-1 px-2 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />Waiting for all items to be ready</span>}
                    {waiterCanCollectPayment(order, userId) && <Button size="sm" variant="secondary" disabled={busy} onClick={() => runAction("paid", order)} className="gap-2"><CreditCard className="h-4 w-4" />Mark paid</Button>}
                    <Button size="sm" variant="outline" onClick={() => printOrder(order, "order")} className="gap-2"><Printer className="h-4 w-4" />Print order</Button>
                    <Button size="sm" variant="outline" onClick={() => printOrder(order, "bill")} className="gap-2"><Receipt className="h-4 w-4" />Print bill</Button>
                    {own && !["delivered", "cancelled"].includes(order.status) && <Button size="sm" variant="ghost" disabled={busy} onClick={() => runAction("cancel", order)} className="gap-2 text-destructive"><Trash2 className="h-4 w-4" />Cancel</Button>}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </section>
      )}

      {view === "tables" && (
        <section className="space-y-4" aria-label="Restaurant tables">
          <div><h3 className="font-serif text-lg font-semibold">Restaurant tables</h3><p className="text-sm text-muted-foreground">Choose a table to take an order or see its current orders.</p></div>
          {tables.length === 0 ? <Card><CardContent className="py-10 text-center text-muted-foreground">No restaurant tables have been set up yet.</CardContent></Card> : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tables.map((table) => {
                const tableOrders = orders.filter((order) => order.source_type === "table" && order.source_id === String(table.table_number) && !["delivered", "cancelled"].includes(order.status));
                return <Card key={table.id}><CardHeader><div className="flex items-center justify-between"><CardTitle>Table {table.table_number}</CardTitle><Badge variant={table.status === "available" ? "secondary" : "outline"} className="capitalize">{table.status}</Badge></div><CardDescription>{table.capacity} seats · {tableOrders.length} active orders visible to you</CardDescription></CardHeader><CardContent className="flex flex-wrap gap-2"><Button size="sm" onClick={() => openNewOrder("table", String(table.table_number))} className="gap-2"><Plus className="h-4 w-4" />Take order</Button>{tableOrders.length > 0 && <Button size="sm" variant="outline" onClick={() => updateParams({ tab: "orders", service_status: "active", service_source: `table:${table.table_number}` })}>View orders</Button>}</CardContent></Card>;
              })}
            </div>
          )}
        </section>
      )}

      {view === "rooms" && (
        <section className="space-y-4" aria-label="Checked-in rooms">
          <div><h3 className="font-serif text-lg font-semibold">Checked-in rooms</h3><p className="text-sm text-muted-foreground">Only guests currently checked in appear here. Room charges go onto their stay bill.</p></div>
          {bookings.length === 0 ? <Card><CardContent className="py-10 text-center"><BedDouble className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">No checked-in rooms</p><p className="mt-1 text-sm text-muted-foreground">Reception must check a guest in before you can take a room-service order.</p></CardContent></Card> : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {bookings.map((booking) => {
                const roomOrders = orders.filter((order) => order.source_type === "room" && order.source_id === booking.room_id && !["delivered", "cancelled"].includes(order.status));
                return <Card key={booking.id}><CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle>{booking.rooms?.name || "Room"}</CardTitle><CardDescription>{booking.guest_name || "Hotel guest"}{booking.guest_phone ? ` · ${booking.guest_phone}` : ""}</CardDescription></div><Badge>Checked in</Badge></div></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">Check-out: {new Date(`${booking.check_out}T00:00:00`).toLocaleDateString()} · {roomOrders.length} active orders</p><div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => openNewOrder("room", booking.id)} className="gap-2"><Plus className="h-4 w-4" />Room-service order</Button>{roomOrders.length > 0 && <Button size="sm" variant="outline" onClick={() => updateParams({ tab: "orders", service_status: "active", service_source: `room:${booking.room_id}` })}>View orders</Button>}</div></CardContent></Card>;
              })}
            </div>
          )}
        </section>
      )}

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-h-[92svh] max-w-3xl overflow-y-auto p-4 sm:p-6">
          <DialogHeader><DialogTitle className="font-serif">New waiter order</DialogTitle><DialogDescription>Choose a table or checked-in room. Prices and stock are checked again when the order is sent.</DialogDescription></DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label>Service type</Label><Select value={serviceType} onValueChange={(value) => chooseServiceType(value as ServiceType)}><SelectTrigger aria-label="Service type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="table">Restaurant table</SelectItem><SelectItem value="room">Hotel room service</SelectItem></SelectContent></Select></div>
            {serviceType === "table" ? <div className="space-y-2"><Label>Table</Label><Select value={tableId} onValueChange={setTableId}><SelectTrigger aria-label="Order table"><SelectValue placeholder="Choose a table" /></SelectTrigger><SelectContent>{tables.map((table) => <SelectItem key={table.id} value={String(table.table_number)}>Table {table.table_number} · {table.capacity} seats</SelectItem>)}</SelectContent></Select></div> : <div className="space-y-2"><Label>Checked-in room</Label><Select value={bookingId} onValueChange={chooseBooking} disabled={!bookings.length}><SelectTrigger aria-label="Checked-in room"><SelectValue placeholder={bookings.length ? "Choose a room" : "No checked-in rooms"} /></SelectTrigger><SelectContent>{bookings.map((booking) => <SelectItem key={booking.id} value={booking.id}>{booking.rooms?.name || "Room"} · {booking.guest_name || "Hotel guest"}</SelectItem>)}</SelectContent></Select></div>}
            <div className="space-y-2"><Label htmlFor="waiter-guest-name">Guest name</Label><Input id="waiter-guest-name" value={guestName} onChange={(event) => setGuestName(event.target.value)} placeholder="Guest name (optional)" maxLength={100} /></div>
            <div className="space-y-2"><Label htmlFor="waiter-guest-phone">Guest phone</Label><Input id="waiter-guest-phone" type="tel" value={guestPhone} onChange={(event) => setGuestPhone(event.target.value)} placeholder="Phone (optional)" maxLength={30} /></div>
            {serviceType === "room" && <div className="space-y-2 md:col-span-2"><Label>Billing</Label><Select value={paymentChoice} onValueChange={(value) => setPaymentChoice(value as "room" | "direct")}><SelectTrigger aria-label="Room order billing"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="room">Charge to this guest's room bill</SelectItem><SelectItem value="direct">Guest pays directly</SelectItem></SelectContent></Select></div>}
          </div>

          <div className="space-y-3">
            <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Search food and drinks" aria-label="Search order items" className="pl-9" /></div>
            {productsQuery.isLoading ? <div role="status" className="flex justify-center py-8"><div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div> : productsQuery.error ? <div role="alert" className="space-y-2 text-sm text-destructive"><p>The menu could not be loaded.</p><Button variant="outline" size="sm" onClick={() => void productsQuery.refetch()}>Try again</Button></div> : (
              <div className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {visibleProducts.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No available menu items match.</p> : visibleProducts.map((product) => {
                  const quantity = quantities[product.id] || 0;
                  return <div key={product.id} className="space-y-2 p-3"><div className="flex items-center gap-2"><span className="flex min-w-0 flex-1 items-center gap-2">{product.department === "kitchen" ? <UtensilsCrossed className="h-4 w-4 shrink-0 text-primary" /> : <Wine className="h-4 w-4 shrink-0 text-primary" />}<span className="min-w-0"><span className="block truncate text-sm font-medium">{product.name}</span><span className="text-xs text-muted-foreground">{money(Number(product.price))}{product.stock > 0 ? ` · ${product.stock} in stock` : ""}</span></span></span><Button type="button" size="icon" variant="outline" className="h-8 w-8" onClick={() => setQuantity(product, -1)} disabled={!quantity} aria-label={`Less ${product.name}`}><Minus className="h-4 w-4" /></Button><span className="w-6 text-center text-sm">{quantity}</span><Button type="button" size="icon" variant="outline" className="h-8 w-8" onClick={() => setQuantity(product, 1)} disabled={product.stock > 0 && quantity >= product.stock} aria-label={`More ${product.name}`}><Plus className="h-4 w-4" /></Button></div>{quantity > 0 && <Input value={itemNotes[product.id] || ""} onChange={(event) => setItemNotes((current) => ({ ...current, [product.id]: event.target.value }))} placeholder={`Note for ${product.name} (optional)`} aria-label={`Note for ${product.name}`} maxLength={200} />}</div>;
                })}
              </div>
            )}
          </div>

          <div className="space-y-2"><Label htmlFor="waiter-order-notes">Notes for kitchen/bar</Label><Textarea id="waiter-order-notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="General order notes (optional)" maxLength={500} /></div>
          <div className="flex items-center justify-between rounded-lg bg-muted/50 p-3"><span className="inline-flex items-center gap-2 text-sm"><ShoppingCart className="h-4 w-4" />{selectedProducts.reduce((sum, product) => sum + quantities[product.id], 0)} items</span><span className="text-lg font-bold text-primary">{money(draftTotal)}</span></div>
          <DialogFooter className="gap-2"><Button variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button><Button onClick={() => placeOrder.mutate()} disabled={placeOrder.isPending || productsQuery.isLoading || !selectedProducts.length || (serviceType === "table" ? !tableId : !selectedBooking)} className="gap-2">{placeOrder.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Send order</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default WaiterPanel;
