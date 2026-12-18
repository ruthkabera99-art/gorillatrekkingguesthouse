import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import {
  SidebarProvider,
  SidebarTrigger,
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
} from "@/components/ui/sidebar";
import { NavLink } from "@/components/NavLink";
import {
  LayoutDashboard, ShoppingCart, Receipt, BedDouble, UtensilsCrossed,
  Settings, Users, Tag, ChefHat, Wine, LogOut, BarChart3, CalendarDays, ShieldCheck, ShieldAlert, History, Palette
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import AdminOverview from "@/components/admin/AdminOverview";
import AdminOrders from "@/components/admin/AdminOrders";
import AdminInvoices from "@/components/admin/AdminInvoices";
import AdminRooms from "@/components/admin/AdminRooms";
import AdminProducts from "@/components/admin/AdminProducts";
import AdminTables from "@/components/admin/AdminTables";
import AdminPromotions from "@/components/admin/AdminPromotions";
import AdminSettings from "@/components/admin/AdminSettings";
import AdminKitchen from "@/components/admin/AdminKitchen";
import AdminBar from "@/components/admin/AdminBar";
import AdminBookings from "@/components/admin/AdminBookings";
import AdminSecurity from "@/components/admin/AdminSecurity";
import AdminAuditLog from "@/components/admin/AdminAuditLog";
import AdminSiteContent from "@/components/admin/AdminSiteContent";
import AdminStaff from "@/components/admin/AdminStaff";
import AdminLogin from "@/components/admin/AdminLogin";
import WaiterPanel from "@/components/admin/WaiterPanel";
import { useStaffRole, ROLE_LABELS } from "@/hooks/useStaffRole";

const tabs = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "orders", label: "Orders", icon: ShoppingCart },
  { key: "kitchen", label: "Kitchen", icon: ChefHat },
  { key: "bar", label: "Bar", icon: Wine },
  { key: "invoices", label: "Invoices & Billing", icon: Receipt },
  { key: "rooms", label: "Rooms", icon: BedDouble },
  { key: "bookings", label: "Bookings", icon: CalendarDays },
  { key: "products", label: "Menu Products", icon: UtensilsCrossed },
  { key: "tables", label: "Tables", icon: BarChart3 },
  { key: "promotions", label: "Promotions", icon: Tag },
  { key: "staff", label: "Staff & Roles", icon: Users },
  { key: "audit", label: "Audit & SMS Log", icon: History },
  { key: "security", label: "Security", icon: ShieldCheck },
  { key: "content", label: "Website Design", icon: Palette },
  { key: "settings", label: "Settings", icon: Settings },

];

const AdminDashboard = () => {
  const { user, signOut, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { role, isAdmin, can, loading: roleLoading, error: accessError, retry } = useStaffRole();
  const [pendingCounts, setPendingCounts] = useState<{ kitchen: number; bar: number }>({ kitchen: 0, bar: 0 });
  const visibleTabs = tabs.filter((t) => can(t.key)).map((tab) => role === "waiter"
    ? { ...tab, label: ({ orders: "My Orders", rooms: "Room Service", tables: "Restaurant Tables" } as Record<string, string>)[tab.key] || tab.label }
    : tab);
  const fallbackTab = visibleTabs[0]?.key || "overview";
  const requestedTab = searchParams.get("tab") || "";
  const activeTab = requestedTab && can(requestedTab) ? requestedTab : fallbackTab;

  // Real-time pending counts for kitchen & bar
  useEffect(() => {
    if (!user || roleLoading || !role || accessError) return;
    const fetchCounts = async () => {
      const [kitchenRes, barRes] = await Promise.all([
        supabase.from("order_items").select("id", { count: "exact", head: true }).eq("department", "kitchen").eq("status", "pending"),
        supabase.from("order_items").select("id", { count: "exact", head: true }).eq("department", "bar").eq("status", "pending"),
      ]);
      setPendingCounts({
        kitchen: kitchenRes.count ?? 0,
        bar: barRes.count ?? 0,
      });
    };

    fetchCounts();

    const channel = supabase.channel("sidebar-counts")
      .on("postgres_changes", { event: "*", schema: "public", table: "order_items" }, () => fetchCounts())
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user?.id, roleLoading, role, accessError]);

  if (authLoading) return (
    <div role="status" className="min-h-[100svh] flex flex-col items-center justify-center gap-3 bg-background">
      <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      <span className="text-sm text-muted-foreground">Loading your account…</span>
    </div>
  );

  if (!user) return <AdminLogin />;

  if (roleLoading) return (
    <div role="status" className="min-h-[100svh] flex flex-col items-center justify-center gap-3 bg-background">
      <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      <span className="text-sm text-muted-foreground">Checking your staff role and page access…</span>
    </div>
  );

  if (accessError) return (
    <div className="min-h-[100svh] flex items-center justify-center bg-background p-6">
      <div role="alert" className="w-full max-w-md rounded-xl border border-border bg-card p-8 text-center shadow-luxury">
        <ShieldAlert className="mx-auto mb-4 h-10 w-10 text-destructive" aria-hidden="true" />
        <h1 className="font-serif text-2xl">We could not check your access</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{accessError} Your account has not been changed.</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button onClick={retry}>Try again</Button>
          <Button variant="outline" onClick={() => void signOut()}>Sign out</Button>
        </div>
      </div>
    </div>
  );

  if (!role) return (
    <div className="min-h-[100svh] flex items-center justify-center bg-background p-6">
      <div role="alert" className="w-full max-w-md rounded-xl border border-border bg-card p-8 text-center shadow-luxury">
        <ShieldAlert className="mx-auto mb-4 h-10 w-10 text-primary" aria-hidden="true" />
        <h1 className="font-serif text-2xl">Staff access required</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {user.email || "This account"} is signed in, but it has no staff role. Ask an administrator to assign your role in Staff &amp; Roles.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button onClick={() => navigate("/dashboard")}>My guest account</Button>
          <Button variant="outline" onClick={() => void signOut()}>Sign out</Button>
        </div>
      </div>
    </div>
  );

  const setTab = (key: string) => setSearchParams((previous) => {
    const next = new URLSearchParams(previous);
    next.set("tab", key);
    next.delete("service_source");
    return next;
  });

  const getBadgeCount = (key: string): number | null => {
    if (key === "kitchen" && pendingCounts.kitchen > 0) return pendingCounts.kitchen;
    if (key === "bar" && pendingCounts.bar > 0) return pendingCounts.bar;
    return null;
  };

  const renderContent = () => {
    if (role === "waiter" && ["orders", "tables", "rooms"].includes(activeTab)) {
      return <WaiterPanel view={activeTab as "orders" | "tables" | "rooms"} />;
    }
    switch (activeTab) {
      case "orders": return <AdminOrders />;
      case "kitchen": return <AdminKitchen />;
      case "bar": return <AdminBar />;
      case "invoices": return <AdminInvoices />;
      case "rooms": return <AdminRooms />;
      case "bookings": return <AdminBookings />;
      case "products": return <AdminProducts />;
      case "tables": return <AdminTables />;
      case "promotions": return <AdminPromotions />;
      case "audit": return <AdminAuditLog />;
      case "security": return <AdminSecurity />;
      case "content": return <AdminSiteContent />;
      case "settings": return <AdminSettings />;
      case "staff": return <AdminStaff />;

      default: return can("overview") ? <AdminOverview /> : <p className="text-muted-foreground">No pages are assigned to your role. Ask an administrator to review your page access.</p>;
    }
  };

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full">
        <Sidebar className="border-r border-sidebar-border">
          <SidebarContent>
            <div className="p-4 border-b border-sidebar-border">
              <h2 className="font-serif text-lg font-bold text-sidebar-foreground">{isAdmin ? "Admin Panel" : `${ROLE_LABELS[role]} Panel`}</h2>
              <p className="text-xs text-muted-foreground font-sans">Gorilla Trekking GH</p>
            </div>
            <SidebarGroup>
              <SidebarGroupLabel>Management</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {visibleTabs.map((tab) => {
                    const count = getBadgeCount(tab.key);
                    return (
                      <SidebarMenuItem key={tab.key}>
                        <SidebarMenuButton
                          onClick={() => setTab(tab.key)}
                          isActive={activeTab === tab.key}
                          className="cursor-pointer"
                        >
                          <tab.icon className="mr-2 h-4 w-4" />
                          <span className="flex-1">{tab.label}</span>
                          {count !== null && (
                            <Badge variant="destructive" className="ml-auto h-5 min-w-5 px-1.5 text-[10px] font-bold">
                              {count}
                            </Badge>
                          )}
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel>Quick Links</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {can("kitchen") && <SidebarMenuItem>
                    <SidebarMenuButton onClick={() => navigate("/kitchen")} className="cursor-pointer">
                      <ChefHat className="mr-2 h-4 w-4" /><span>Kitchen Screen</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>}
                  {can("bar") && <SidebarMenuItem>
                    <SidebarMenuButton onClick={() => navigate("/bar")} className="cursor-pointer">
                      <Wine className="mr-2 h-4 w-4" /><span>Bar Screen</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <div className="mt-auto p-4">
              <Button variant="outline" size="sm" className="w-full font-sans gap-2" onClick={async () => { await signOut(); navigate("/"); }}>
                <LogOut size={14} /> Sign Out
              </Button>
            </div>
          </SidebarContent>
        </Sidebar>

        <main className="flex-1 min-w-0 overflow-auto">
          <header className="sticky top-0 z-40 bg-background/95 backdrop-blur-lg border-b border-border h-14 flex items-center px-6 gap-4">
            <SidebarTrigger />
            <h1 className="font-serif text-lg font-semibold text-foreground">{tabs.find((t) => t.key === activeTab)?.label}</h1>
            <div className="ml-auto flex items-center gap-3">
              <span className="hidden max-w-56 truncate text-xs text-muted-foreground md:block">{user.email}</span>
              <Badge variant="outline" className="gap-1.5 border-primary/30 bg-primary/10 text-primary">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {ROLE_LABELS[role]}
              </Badge>
            </div>
          </header>
          <div className="p-3 sm:p-6">
            {renderContent()}
          </div>
        </main>
      </div>
    </SidebarProvider>
  );
};

export default AdminDashboard;
