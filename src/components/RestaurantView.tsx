import { useState, useMemo, useEffect, useLayoutEffect, type CSSProperties } from "react";
import { useSearchParams } from "react-router-dom";
import { useCart, getStoredName } from "@/contexts/CartContext";
import { toast } from "sonner";
import { Grid3X3, Star, Search, X, MessageSquare } from "lucide-react";
import ProfileHeader from "@/components/ProfileHeader";
import CategoryStories from "@/components/CategoryStories";
import DishGrid from "@/components/DishGrid";
import DishFeed from "@/components/DishFeed";
import ClassicMenu from "@/components/menu-layouts/ClassicMenu";
import GalleryMenu from "@/components/menu-layouts/GalleryMenu";
import { matchesDishSearch } from "@/components/menu-layouts/menu-sections";
import CartFloatingButton from "@/components/CartFloatingButton";
import CartModal from "@/components/CartModal";
import AssistantFloatingButton from "@/components/AssistantFloatingButton";
import AssistantModal from "@/components/AssistantModal";
import ReviewsModal from "@/components/ReviewsModal";
import type { Category, Dish, RestaurantInfo } from "@/data/restaurant";
import { getTemplateStyles } from "@/lib/templates";
import { getMenuThemeStyles, normalizeMenuTheme } from "@/lib/menu-theme";
import { trackEvent } from "@/lib/analytics";

interface RestaurantViewProps {
  restaurant: RestaurantInfo;
  categories: Category[];
  dishes: Dish[];
  isPreview?: boolean;
  onReviewSubmitted?: () => void;
}

const RestaurantView = ({
  restaurant,
  categories,
  dishes,
  isPreview = false,
  onReviewSubmitted,
}: RestaurantViewProps) => {
  const [activeCategory, setActiveCategory] = useState<string | null>(() => (
    restaurant.menuLayout === "social" ? "populares" : null
  ));
  const [feedOpen, setFeedOpen] = useState(false);
  const [selectedDishId, setSelectedDishId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "ranked">("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [restaurantReviewsOpen, setRestaurantReviewsOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const { setRestaurantScope, joinSharedCart, shared } = useCart();

  useEffect(() => {
    setActiveCategory(restaurant.menuLayout === "social" ? "populares" : null);
  }, [restaurant.menuLayout]);

  // Register a resolver so the shared cart can map dish_id → Dish.
  useLayoutEffect(() => {
    setRestaurantScope(restaurant.id, dishes, { persist: !isPreview });
  }, [dishes, isPreview, restaurant.id, setRestaurantScope]);

  // Handle ?group=<code> deep link: join the shared cart.
  useEffect(() => {
    const code = searchParams.get("group");
    if (isPreview) {
      if (code) {
        const next = new URLSearchParams(searchParams);
        next.delete("group");
        setSearchParams(next, { replace: true });
      }
      return;
    }
    if (!code || shared) return;
    const stored = getStoredName();
    const name = stored ?? window.prompt("Tu nombre para el carrito compartido:", "")?.trim() ?? "";
    if (!name) {
      toast.error("Necesitas un nombre para unirte al carrito");
      const next = new URLSearchParams(searchParams);
      next.delete("group");
      setSearchParams(next, { replace: true });
      return;
    }
    joinSharedCart(code, name).then((ok) => {
      if (ok) toast.success("Te uniste al carrito compartido");
      else toast.error("Carrito no encontrado o expirado");
      const next = new URLSearchParams(searchParams);
      next.delete("group");
      setSearchParams(next, { replace: true });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPreview, searchParams.get("group")]);


  const tpl = getTemplateStyles(restaurant.cuisineTemplate);
  const menuTheme = normalizeMenuTheme(restaurant.menuTheme);
  const rootStyle: CSSProperties = {
    ...(tpl.vars as CSSProperties),
    ...(getMenuThemeStyles(menuTheme, restaurant.cuisineTemplate) as CSSProperties),
    fontFamily: tpl.fontFamily,
  };

  const filteredDishes = useMemo(() => {
    let result = dishes;
    if (searchQuery.trim()) {
      // Search ignores category filter and looks in ALL dishes of the restaurant
      result = result.filter((dish) => matchesDishSearch(dish, searchQuery));
    } else if (activeCategory === "populares") {
      result = [...result].sort((a, b) =>
        restaurant.showByRating ? b.rating - a.rating : b.likes - a.likes,
      );
    } else if (activeCategory) {
      result = result.filter((d) => d.category === activeCategory);
    }
    return result;
  }, [activeCategory, searchQuery, dishes, restaurant.showByRating]);

  const featuredDishes = useMemo(
    () => filteredDishes
      .filter((dish) => dish.isFeatured)
      .sort((a, b) => b.rating - a.rating),
    [filteredDishes],
  );

  // Handle ?dish=<id> deep link only when the dish belongs to this menu.
  useEffect(() => {
    const dishId = searchParams.get("dish");
    if (!dishId || dishes.length === 0) return;

    const dish = dishes.find((item) => item.id === dishId);
    if (dish) {
      if (restaurant.menuLayout === "social") {
        const existsInFeed = filteredDishes.some((item) => item.id === dishId);
        if (existsInFeed) {
          setSelectedDishId(dish.id);
          setFeedOpen(true);
        }
      } else {
        setSelectedDishId(dish.id);
        setFeedOpen(true);
      }
    }

    const next = new URLSearchParams(searchParams);
    next.delete("dish");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dishes, restaurant.menuLayout]);

  const activeSelectedDish = useMemo(() => {
    if (!selectedDishId) return null;
    const source = restaurant.menuLayout === "social" ? filteredDishes : dishes;
    return source.find((item) => item.id === selectedDishId) ?? null;
  }, [dishes, filteredDishes, restaurant.menuLayout, selectedDishId]);

  const resolvedFeedStartIndex = useMemo(() => {
    if (restaurant.menuLayout !== "social" || !selectedDishId) return 0;
    const index = filteredDishes.findIndex((item) => item.id === selectedDishId);
    return index >= 0 ? index : 0;
  }, [filteredDishes, restaurant.menuLayout, selectedDishId]);

  // Safely close the feed if the selected dish is no longer publicly available.
  useEffect(() => {
    if (feedOpen && selectedDishId && !activeSelectedDish) {
      setFeedOpen(false);
      setSelectedDishId(null);
    }
  }, [activeSelectedDish, feedOpen, selectedDishId]);

  const handleDishClick = (index: number) => {
    const dish = filteredDishes[index];
    if (!dish) return;
    setSelectedDishId(dish.id);
    setFeedOpen(true);
  };

  const handleLayoutDishOpen = (dish: Dish) => {
    setSelectedDishId(dish.id);
    setFeedOpen(true);
  };

  const handleCloseFeed = () => {
    setFeedOpen(false);
    setSelectedDishId(null);
  };

  const handleCategoryClick = (categoryId: string) => {
    const shouldClear =
      (restaurant.menuLayout === "social" && activeCategory === categoryId) ||
      (categoryId === "populares" && activeCategory === "populares");
    setActiveCategory(shouldClear ? null : categoryId);
    const isPersistentCategory = categories.some((category) => category.id === categoryId);
    if (!isPreview && isPersistentCategory && activeCategory !== categoryId) {
      trackEvent({
        restaurantId: restaurant.id,
        eventType: "category_view",
        categoryId,
        isPreview,
      });
    }
  };

  const avgRating = restaurant.showRating && dishes.length > 0
    ? (dishes.reduce((sum, dish) => sum + dish.rating, 0) / dishes.length).toFixed(1)
    : null;

  const activeCategoryName = useMemo(() => {
    if (searchQuery.trim()) return `Resultados: "${searchQuery.trim()}"`;
    if (!activeCategory) return null;
    if (activeCategory === "populares") return "Populares";
    return categories.find((c) => c.id === activeCategory)?.name ?? null;
  }, [activeCategory, categories, searchQuery]);

  const featuredContextLabel = useMemo(() => {
    if (searchQuery.trim()) return `Resultados para “${searchQuery.trim()}”`;
    if (!activeCategory || activeCategory === "populares") return null;
    return categories.find((category) => category.id === activeCategory)?.name ?? null;
  }, [activeCategory, categories, searchQuery]);

  return (
    <div className="min-h-screen bg-background" style={rootStyle} data-menu-theme={menuTheme}>
      <div className="mx-auto min-h-screen max-w-6xl bg-background" data-menu-layout={restaurant.menuLayout}>
      {/* Top bar + optional search */}
      <div
        className="sticky z-20 bg-background"
        style={{ top: "var(--menu-sticky-offset, 0px)" }}
      >
        <div className="border-b border-border px-4 py-1 flex items-center justify-between">
          <h2 className="text-base font-bold text-foreground">
            {tpl.emoji} {restaurant.username}
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setSearchOpen(!searchOpen);
                setSearchQuery("");
              }}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center text-foreground"
              aria-label="Buscar"
            >
              <Search className="w-5 h-5" />
            </button>
            {!isPreview && (
              <button
                type="button"
                onClick={() => setRestaurantReviewsOpen(true)}
                className="flex min-h-[44px] items-center gap-1 px-2 text-accent hover:opacity-80 transition-opacity"
                aria-label="Ver reseñas del restaurante"
              >
                {restaurant.showRating && avgRating ? (
                  <>
                    <Star className="w-4 h-4 fill-accent" />
                    <span className="text-sm font-semibold text-foreground">{avgRating}</span>
                  </>
                ) : (
                  <>
                    <MessageSquare className="w-4 h-4" />
                    <span className="text-sm font-semibold text-foreground">Reseñas</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {searchOpen && (
          <div className="border-b border-border px-4 py-1 flex items-center gap-2">
            <Search className="w-4 h-4 text-muted-foreground shrink-0" />
            <input
              autoFocus
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar en todos los platillos..."
              aria-label="Buscar en todos los platillos"
              className="flex-1 min-h-[44px] bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Limpiar búsqueda"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      <ProfileHeader
        restaurant={restaurant}
        variant={restaurant.menuLayout === "classic" ? "classic" : "social"}
      />

      {restaurant.menuLayout === "social" ? (
        <>
          <CategoryStories
            categories={categories}
            activeCategory={activeCategory}
            onCategoryClick={handleCategoryClick}
          />

          {/* Tab bar */}
          <div role="tablist" aria-label="Vista del menú" className="flex border-b border-border">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "grid"}
              aria-label="Todos los platillos"
              onClick={() => setViewMode("grid")}
              className={`flex-1 min-h-[44px] py-2.5 flex items-center justify-center border-b-2 transition-colors ${
                viewMode === "grid"
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted-foreground"
              }`}
            >
              <Grid3X3 className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "ranked"}
              aria-label="Platillos destacados"
              onClick={() => setViewMode("ranked")}
              className={`flex-1 min-h-[44px] py-2.5 flex items-center justify-center border-b-2 transition-colors ${
                viewMode === "ranked"
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted-foreground"
              }`}
            >
              <Star className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {viewMode === "ranked" && (
            <div
              className="flex items-center gap-1.5 px-3 py-2 text-sm text-muted-foreground"
              aria-live="polite"
            >
              <Star className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {featuredContextLabel
                  ? `Destacados · ${featuredContextLabel}`
                  : "Todos los destacados"}
              </span>
            </div>
          )}

          {viewMode === "grid" ? (
            <DishGrid
              dishes={filteredDishes}
              onDishClick={handleDishClick}
              resetKey={`${activeCategory ?? "none"}|${searchQuery}|${viewMode}`}
              emptyMessage={
                searchQuery.trim()
                  ? "No encontramos platillos con esa búsqueda."
                  : "No hay platillos en esta categoría"
              }
            />
          ) : (
            <DishGrid
              dishes={featuredDishes}
              onDishClick={(index) => {
                const dish = featuredDishes[index];
                if (!dish) return;
                if (filteredDishes.some((item) => item.id === dish.id)) {
                  setSelectedDishId(dish.id);
                  setFeedOpen(true);
                }
              }}
              resetKey={`${activeCategory ?? "none"}|${searchQuery}|${viewMode}`}
              emptyMessage={
                searchQuery.trim()
                  ? "No encontramos platillos destacados con esa búsqueda."
                  : "No hay platillos destacados en esta selección"
              }
            />
          )}
        </>
      ) : restaurant.menuLayout === "classic" ? (
        <ClassicMenu
          categories={categories}
          dishes={dishes}
          searchQuery={searchQuery}
          activeCategory={activeCategory}
          showByRating={restaurant.showByRating}
          onCategoryActivate={handleCategoryClick}
          onDishOpen={handleLayoutDishOpen}
        />
      ) : (
        <GalleryMenu
          categories={categories}
          dishes={dishes}
          searchQuery={searchQuery}
          activeCategory={activeCategory}
          showByRating={restaurant.showByRating}
          onCategoryActivate={handleCategoryClick}
          onDishOpen={handleLayoutDishOpen}
        />
      )}

      {feedOpen && activeSelectedDish && (
        <DishFeed
          dishes={restaurant.menuLayout === "social" ? filteredDishes : [activeSelectedDish]}
          startIndex={resolvedFeedStartIndex}
          initialDishId={activeSelectedDish.id}
          restaurant={restaurant}
          headerTitle={restaurant.menuLayout === "social" ? activeCategoryName ?? restaurant.username : activeSelectedDish.name}
          onClose={handleCloseFeed}
          onReviewSubmitted={onReviewSubmitted}
          isPreview={isPreview}
          isOverlayOpen={assistantOpen || restaurantReviewsOpen}
          presentation={restaurant.menuLayout}
        />
      )}
      <AssistantFloatingButton onClick={() => setAssistantOpen(true)} used={assistantOpen} />
      <AssistantModal open={assistantOpen} onClose={() => setAssistantOpen(false)} dishes={dishes} />
      <CartFloatingButton />
      <CartModal isPreview={isPreview} />
      {!isPreview && (
        <ReviewsModal
          open={restaurantReviewsOpen}
          onClose={() => setRestaurantReviewsOpen(false)}
          title={`Reseñas de ${restaurant.name}`}
          restaurantId={restaurant.id}
          allowRestaurantSubmission={restaurant.allowReviews !== false}
          onSubmitted={onReviewSubmitted}
        />
      )}
      </div>
    </div>
  );
};

export default RestaurantView;
