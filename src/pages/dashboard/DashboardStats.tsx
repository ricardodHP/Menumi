import DashboardLayout from "@/components/layouts/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useManagedRestaurant } from "@/hooks/useManagedRestaurant";
import { Button } from "@/components/ui/button";
import { BarChart3, Eye, MessageCircle, ShoppingBag, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  analyzeDishVisibilityOpportunities,
  aggregateDashboardEvents,
  fetchAllDashboardEventPages,
  getTopDishRankings,
  getDashboardPeriod,
  type DishVisibilityOpportunity,
  type DashboardPeriod,
  TOP_DISH_RANKING_LIMIT,
  type DashboardEvent,
  type DashboardRange,
} from "@/lib/dashboard-statistics";
import { normalizeMenuLayout, type MenuLayout } from "@/lib/menu-layout";

interface DishMeta {
  id: string;
  name: string;
  category_id: string | null;
  is_featured: boolean;
}

interface CategoryMeta {
  id: string;
  name: string;
  emoji: string | null;
}

const rangeLabel: Record<DashboardRange, string> = {
  day: "Hoy",
  week: "Últimos 7 días",
  month: "Últimos 30 días",
};

const compactRangeLabel: Record<DashboardRange, string> = {
  day: "Día",
  week: "7 días",
  month: "30 días",
};

const layoutDisplayLabel: Record<MenuLayout, string> = {
  social: "Red social",
  classic: "Carta clásica",
  gallery: "Galería",
};

function formatCount(count: number, singular: string, plural: string): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

export default function DashboardStats() {
  const { restaurant, loading: loadingR } = useManagedRestaurant();
  const [range, setRange] = useState<DashboardRange>("week");
  const [period, setPeriod] = useState<DashboardPeriod>(() => getDashboardPeriod("week"));
  const [events, setEvents] = useState<DashboardEvent[]>([]);
  const [dishes, setDishes] = useState<DishMeta[]>([]);
  const [categories, setCategories] = useState<CategoryMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleRangeChange = (nextRange: DashboardRange) => {
    if (nextRange === range) return;
    setRange(nextRange);
    setPeriod(getDashboardPeriod(nextRange));
  };

  const handleRetry = () => {
    setPeriod(getDashboardPeriod(range));
    setRefreshKey((key) => key + 1);
  };

  useEffect(() => {
    const restaurantId = restaurant?.id;
    if (!restaurantId) return;

    let cancelled = false;
    const { since, until } = period;
    setLoading(true);
    setError(false);

    async function load() {
      try {
        const [eventRows, dishResult, categoryResult] = await Promise.all([
          fetchAllDashboardEventPages(async (from, to) => {
            const { data, error: queryError } = await supabase
              .from("dish_events")
              .select("restaurant_id, event_type, dish_id, category_id, session_id, created_at")
              .eq("restaurant_id", restaurantId)
              .gte("created_at", since)
              .lte("created_at", until)
              .order("created_at", { ascending: false })
              .range(from, to);
            if (queryError) throw queryError;
            return (data ?? []) as DashboardEvent[];
          }),
          supabase.from("dishes").select("id, name, category_id, is_featured").eq("restaurant_id", restaurantId).eq("is_active", true),
          supabase.from("categories").select("id, name, emoji").eq("restaurant_id", restaurantId),
        ]);

        if (dishResult.error) throw dishResult.error;
        if (categoryResult.error) throw categoryResult.error;
        if (cancelled) return;

        setEvents(eventRows);
        setDishes((dishResult.data ?? []) as DishMeta[]);
        setCategories((categoryResult.data ?? []) as CategoryMeta[]);
        setLoading(false);
      } catch (loadError) {
        console.error("Failed to load dashboard statistics", loadError);
        if (cancelled) return;
        setError(true);
        setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [restaurant?.id, period, refreshKey]);

  const stats = useMemo(
    () => aggregateDashboardEvents(events, restaurant?.id ?? "", period, new Set(dishes.map((dish) => dish.id))),
    [events, restaurant?.id, period, dishes],
  );
  const dishById = useMemo(() => new Map(dishes.map((dish) => [dish.id, dish])), [dishes]);
  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );
  const exposureSessionsByDish = useMemo(
    () => new Map(stats.dishExposureSessions.map(({ dishId, count }) => [dishId, count])),
    [stats.dishExposureSessions],
  );
  const opportunities = useMemo(
    () => analyzeDishVisibilityOpportunities(
      dishes.map((dish) => ({
        dishId: dish.id,
        categoryId: dish.category_id,
        isFeatured: dish.is_featured,
        exposureSessions: exposureSessionsByDish.get(dish.id) ?? 0,
      })),
      stats.menuVisits,
    ),
    [dishes, exposureSessionsByDish, stats.menuVisits],
  );

  if (loadingR) {
    return (
      <DashboardLayout>
        <p className="text-sm text-muted-foreground">Cargando...</p>
      </DashboardLayout>
    );
  }

  if (!restaurant) {
    return (
      <DashboardLayout>
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            Aún no tienes un restaurante asignado.
          </CardContent>
        </Card>
      </DashboardLayout>
    );
  }

  const viewedDishes = getTopDishRankings(stats.dishPerformance, "views")
    .map((entry) => ({ ...entry, dish: dishById.get(entry.dishId) }))
    .filter((entry) => entry.dish)
    .slice(0, TOP_DISH_RANKING_LIMIT);
  const addedDishes = getTopDishRankings(stats.dishPerformance, "adds")
    .map((entry) => ({ ...entry, dish: dishById.get(entry.dishId) }))
    .filter((entry) => entry.dish)
    .slice(0, TOP_DISH_RANKING_LIMIT);
  const topCategories = stats.categories
    .map((entry) => ({ ...entry, category: categoryById.get(entry.categoryId) }))
    .filter((entry) => entry.category)
    .slice(0, 5);
  const visibleOpportunities = opportunities.opportunities
    .map((opportunity) => ({
      ...opportunity,
      dish: dishById.get(opportunity.dishId),
    }))
    .filter((opportunity) => opportunity.dish);

  const activeMenuLayout = normalizeMenuLayout(restaurant.menu_layout);
  const hasExposureHistory = stats.dishExposureSessions.length > 0;

  return (
    <DashboardLayout>
      <div className="flex items-start justify-between gap-3 mb-6 flex-wrap">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <BarChart3 className="h-6 w-6" /> Estadísticas
          </h2>
          <p className="text-sm text-muted-foreground">
            Interacciones con tu menú — {rangeLabel[range].toLowerCase()}
          </p>
        </div>
        <div className="grid w-full grid-cols-3 gap-1 rounded-md border p-1 sm:flex sm:w-auto">
          {(["day", "week", "month"] as DashboardRange[]).map((optionRange) => (
            <Button
              key={optionRange}
              size="sm"
              variant={range === optionRange ? "default" : "ghost"}
              onClick={() => handleRangeChange(optionRange)}
              aria-pressed={range === optionRange}
              className="h-8 min-w-0 whitespace-nowrap px-2 text-xs sm:px-3"
            >
              <span className="sm:hidden">{compactRangeLabel[optionRange]}</span>
              <span className="hidden sm:inline">{rangeLabel[optionRange]}</span>
            </Button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Cargando...</p>
      ) : error ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-sm text-muted-foreground mb-3">No se pudieron cargar las estadísticas.</p>
            <Button size="sm" variant="outline" onClick={handleRetry}>
              Reintentar
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard icon={<Eye className="h-4 w-4" />} label="Visitas al menú" value={stats.menuVisits} />
            <StatCard icon={<Eye className="h-4 w-4" />} label="Detalles abiertos" value={stats.dishViews} />
            <StatCard
              icon={<ShoppingBag className="h-4 w-4" />}
              label="Toques en Agregar"
              value={stats.selectionAdds}
            />
            <StatCard
              icon={<BarChart3 className="h-4 w-4" />}
              label="Tasa de uso de Agregar"
              value={stats.selectionRate}
              suffix="%"
            />
            {restaurant.whatsapp_enabled && (
              <StatCard
                icon={<MessageCircle className="h-4 w-4" />}
                label="Clicks en WhatsApp"
                value={stats.whatsappClicks}
              />
            )}
          </div>

          {stats.activityEventCount === 0 && (
            <p role="status" className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              Aún no hay actividad suficiente para mostrar estadísticas en {rangeLabel[range].toLowerCase()}.
            </p>
          )}

          <OpportunitiesCard
            opportunities={visibleOpportunities}
            eligibleDishCount={opportunities.eligibleDishCount}
            reason={opportunities.reason}
            periodLabel={rangeLabel[range].toLowerCase()}
            menuLayout={activeMenuLayout}
            hasExposureHistory={hasExposureHistory}
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ListCard
              title="Detalles más abiertos"
              icon={<Eye className="h-4 w-4" />}
              empty="Sin aperturas de detalle en este período"
              items={viewedDishes.map(({ dish, views, adds, viewingSessions, viewingSessionsWithAdd, addRate }) => ({
                name: dish!.name,
                value: `${formatCount(views, "apertura", "aperturas")} · ${formatCount(adds, "agregado", "agregados")}`,
                detail: addRate === null
                  ? "Sin sesiones únicas para calcular una tasa"
                  : `${viewingSessionsWithAdd}/${viewingSessions} ${viewingSessions === 1 ? "sesión" : "sesiones"} con apertura y agregado · ${Math.round(addRate)}% tasa`,
              }))}
            />
            <ListCard
              title="Más agregados a Mi pedido"
              icon={<ShoppingBag className="h-4 w-4" />}
              empty="Sin agregados en este período"
              items={addedDishes.map(({ dish, adds, views, viewingSessions, addingSessions, viewingSessionsWithAdd, addRate }) => ({
                name: dish!.name,
                value: formatCount(adds, "agregado", "agregados"),
                detail: addRate === null
                  ? `${formatCount(addingSessions, "sesión agregó", "sesiones agregaron")} · ${formatCount(views, "apertura", "aperturas")} · sin tasa de embudo`
                  : `${formatCount(addingSessions, "sesión agregó", "sesiones agregaron")} · ${viewingSessionsWithAdd}/${viewingSessions} ${viewingSessions === 1 ? "sesión" : "sesiones"} con apertura y agregado · ${Math.round(addRate)}% tasa`,
              }))}
            />
            <ListCard
              title="Categorías más vistas"
              icon={<BarChart3 className="h-4 w-4" />}
              empty="Sin vistas a categorías"
              items={topCategories.map(({ category, count }) => ({
                name: `${category!.emoji ?? "🍽️"} ${category!.name}`,
                value: `${count}`,
              }))}
            />
          </div>

          <p className="text-xs text-muted-foreground">
            Los períodos usan el día calendario y la zona horaria local del navegador. Las visitas al menú se registran desde la nueva analítica; no hay sesiones históricas reconstruibles.
          </p>
        </div>
      )}
    </DashboardLayout>
  );
}

function StatCard({
  icon,
  label,
  value,
  suffix = "",
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  suffix?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="mb-1 flex min-h-9 items-start gap-2 text-xs text-muted-foreground">
          <span className="shrink-0">{icon}</span>
          <span className="min-w-0 break-words leading-tight">{label}</span>
        </div>
        <p className="text-xl font-bold sm:text-2xl">{value.toLocaleString()}{suffix}</p>
      </CardContent>
    </Card>
  );
}

function ListCard({
  title,
  icon,
  items,
  empty,
}: {
  title: string;
  icon: React.ReactNode;
  items: { name: string; value: string; detail?: string }[];
  empty: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          {icon} {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {items.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">{empty}</p>
        ) : (
          <ol className="space-y-3">
            {items.map((item, index) => (
              <li key={`${item.name}-${index}`} className="flex min-w-0 flex-col gap-1 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                <span className="flex min-w-0 items-start gap-2">
                  <Badge variant="outline" className="h-5 w-5 p-0 flex items-center justify-center text-[10px] shrink-0">
                    {index + 1}
                  </Badge>
                  <span className="min-w-0">
                    <span className="block break-words">{item.name}</span>
                    {item.detail && <span className="block text-xs text-muted-foreground">{item.detail}</span>}
                  </span>
                </span>
                <span className="pl-7 font-semibold tabular-nums sm:pl-0 sm:text-right">{item.value}</span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

function OpportunitiesCard({
  opportunities,
  eligibleDishCount,
  reason,
  periodLabel,
  menuLayout,
  hasExposureHistory,
}: {
  opportunities: (DishVisibilityOpportunity & { dish: DishMeta | undefined })[];
  eligibleDishCount: number;
  reason: "insufficient_traffic" | "insufficient_comparison_data" | "no_clear_difference" | "opportunities_found";
  periodLabel: string;
  menuLayout: MenuLayout;
  hasExposureHistory: boolean;
}) {
  const isSocialLayout = menuLayout === "social";
  const layoutName = layoutDisplayLabel[menuLayout];

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <Target className="h-4 w-4" /> Oportunidades de visibilidad
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Platillos con menos exposición que opciones comparables de su categoría en {periodLabel}.
        </p>
      </CardHeader>
      <CardContent className="pt-0">
        {!isSocialLayout && !hasExposureHistory ? (
          <p role="status" className="py-2 text-sm text-muted-foreground">
            Tu menú usa actualmente el diseño {layoutName}, que no registra exposiciones de feed. Las oportunidades de visibilidad solo se generan cuando el menú está configurado en Red social.
          </p>
        ) : opportunities.length === 0 ? (
          <p role="status" className="py-2 text-sm text-muted-foreground">
            {!isSocialLayout
              ? `Tu menú usa actualmente el diseño ${layoutName}, donde no se registran nuevas exposiciones. En este período hay historial previo de Red social, pero no alcanza para mostrar oportunidades comparables.`
              : reason === "insufficient_traffic"
                ? "Aún faltan aperturas del menú para generar sugerencias confiables. Se requieren al menos 10 sesiones en este período."
                : reason === "insufficient_comparison_data"
                  ? "Aún falta exposición suficiente para comparar dos o más platillos dentro de una misma categoría."
                  : eligibleDishCount === 0
                    ? "No hay datos suficientes para comparar platillos en este período."
                    : "No aparecen diferencias claras de exposición entre platillos comparables en este período."}
          </p>
        ) : (
          <div className="space-y-3">
            {!isSocialLayout && (
              <p role="status" className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                Historial previo de Red social: tu menú ahora usa {layoutName}, donde ya no se registran nuevas exposiciones. Estas sugerencias corresponden a actividad anterior en {periodLabel}.
              </p>
            )}
            <ol className="space-y-2">
              {opportunities.map((opportunity) => (
                <li key={opportunity.dishId} className="rounded-md border p-3">
                  <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold">{opportunity.dish!.name}</p>
                      <p className="text-sm text-muted-foreground">
                        Baja exposición: {formatCount(opportunity.exposureSessions, "sesión", "sesiones")} frente a una mediana de {opportunity.categoryMedianExposureSessions} en su categoría.
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {opportunity.isFeatured
                      ? "Prueba subirlo dentro de su categoría."
                      : "Prueba destacarlo o subirlo dentro de su categoría."}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Cuenta una exposición cuando el nombre, la descripción y el precio están al menos 50% visibles durante 3 segundos en el diseño Red social. Es una señal de pantalla, no confirma lectura ni pedidos.
        </p>
      </CardContent>
    </Card>
  );
}
