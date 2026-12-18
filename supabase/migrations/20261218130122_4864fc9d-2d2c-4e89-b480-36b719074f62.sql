CREATE POLICY "Waiters can view checked-in bookings"
ON public.bookings FOR SELECT
TO authenticated
USING (
  private.has_role(auth.uid(), 'waiter'::public.app_role)
  AND status = 'checked_in'::public.booking_status
);

CREATE POLICY "Waiters can create room service orders"
ON public.orders FOR INSERT
TO authenticated
WITH CHECK (
  private.has_role(auth.uid(), 'waiter'::public.app_role)
  AND source_type = 'room'::public.order_source_type
  AND user_id IS NULL
  AND assigned_waiter_id = auth.uid()
  AND payment_status IN ('unpaid'::public.order_payment_status, 'charged_to_room'::public.order_payment_status)
  AND EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.room_id::text = orders.source_id
      AND b.status = 'checked_in'::public.booking_status
      AND (orders.booking_id IS NULL OR orders.booking_id = b.id)
  )
);

UPDATE public.role_permissions
SET tabs = array_append(tabs, 'rooms')
WHERE role = 'waiter'::public.app_role
  AND NOT ('rooms' = ANY(tabs));

CREATE INDEX IF NOT EXISTS orders_waiter_status_idx
ON public.orders (assigned_waiter_id, status);
CREATE INDEX IF NOT EXISTS order_items_order_id_idx
ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS bookings_room_status_idx
ON public.bookings (room_id, status);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'bookings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'restaurant_tables'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.restaurant_tables;
  END IF;
END $$;