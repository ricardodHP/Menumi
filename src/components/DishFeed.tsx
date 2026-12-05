import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from "react";
import { Heart, Star, Plus, Check, X, MessageCircle, Share2 } from "lucide-react";
import type { Dish, RestaurantInfo } from "@/data/restaurant";
import type { MenuLayout } from "@/lib/menu-layout";
import { useCart } from "@/contexts/CartContext";
import { useLikes } from "@/contexts/LikesContext";
import { trackDishImpressionOnce, trackEvent } from "@/lib/analytics";
import ReviewsModal from "@/components/ReviewsModal";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/currency";

interface DishFeedProps {
  dishes: Dish[];
  startIndex: number;
  /** Stable dish ID opened by the user; falls back to dishes[startIndex]?.id when omitted. */
  initialDishId?: string;
  restaurant: RestaurantInfo;
  /** What to show in the top header (defaults to restaurant slug). */
  headerTitle?: string;
  onClose: () => void;
  onReviewSubmitted?: () => void;
  isPreview?: boolean;
  /** True when an external overlay (e.g. AssistantModal) covers the feed. */
  isOverlayOpen?: boolean;
  presentation?: MenuLayout;
}

let nextDishFeedHistoryToken = 0;

const DishFeed = ({
  dishes,
  startIndex,
  initialDishId,
  restaurant,
  headerTitle,
  onClose,
  onReviewSubmitted,
  isPreview = false,
  isOverlayOpen = false,
  presentation = "social",
}: DishFeedProps) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { addItem, items, isCartOpen } = useCart();
  const { toggleLike, isLiked } = useLikes();
  const [heartAnimation, setHeartAnimation] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null);
  const lastTapRef = useRef<Record<string, number>>({});
  const trackedRef = useRef<Set<string>>(new Set());
  const trackedImpressionsRef = useRef<Set<string>>(new Set());
  const [reviewsForDish, setReviewsForDish] = useState<Dish | null>(null);
  const [failedImageIds, setFailedImageIds] = useState<Set<string>>(() => new Set());

  const initialDishIdRef = useRef<string | null>(initialDishId ?? dishes[startIndex]?.id ?? null);
  const lastReviewedDishIdRef = useRef<string | null>(null);
  if (initialDishId !== undefined && initialDishId !== initialDishIdRef.current) {
    initialDishIdRef.current = initialDishId;
    lastReviewedDishIdRef.current = null;
  }
  const activeDishId = initialDishIdRef.current;

  const markImageFailed = useCallback((dishId: string) => {
    setFailedImageIds((prev) => {
      if (prev.has(dishId)) return prev;
      const next = new Set(prev);
      next.add(dishId);
      return next;
    });
  }, []);

  const dishesRef = useRef(dishes);
  dishesRef.current = dishes;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const singleTapTimerRef = useRef<Record<string, ReturnType<typeof setTimeout> | null>>({});
  const heartAnimationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dishIdsKey = useMemo(() => dishes.map((item) => item.id).join(","), [dishes]);
  const isExposurePaused = Boolean(
    lightboxImage || reviewsForDish || isCartOpen || isOverlayOpen,
  );

  useEffect(() => {
    const singleTapTimers = singleTapTimerRef.current;
    return () => {
      if (heartAnimationTimerRef.current) {
        clearTimeout(heartAnimationTimerRef.current);
        heartAnimationTimerRef.current = null;
      }
      Object.values(singleTapTimers).forEach((timer) => {
        if (timer) clearTimeout(timer);
      });
    };
  }, []);

  const handleImageTap = useCallback((dish: Dish) => {
    const now = Date.now();
    const last = lastTapRef.current[dish.id] || 0;
    if (now - last < 300) {
      // Double tap → like
      if (!isPreview && !isLiked(dish.id)) toggleLike(dish.id);
      if (heartAnimationTimerRef.current) {
        clearTimeout(heartAnimationTimerRef.current);
      }
      setHeartAnimation(dish.id);
      heartAnimationTimerRef.current = setTimeout(() => {
        setHeartAnimation(null);
        heartAnimationTimerRef.current = null;
      }, 800);
      lastTapRef.current[dish.id] = 0;
      const t = singleTapTimerRef.current[dish.id];
      if (t) {
        clearTimeout(t);
        singleTapTimerRef.current[dish.id] = null;
      }
    } else {
      lastTapRef.current[dish.id] = now;
      // Delay single-tap action so double-tap can cancel it
      const existingTimer = singleTapTimerRef.current[dish.id];
      if (existingTimer) clearTimeout(existingTimer);
      singleTapTimerRef.current[dish.id] = setTimeout(() => {
        setLightboxImage({ src: dish.image, alt: dish.name });
        singleTapTimerRef.current[dish.id] = null;
      }, 280);
    }
  }, [isLiked, isPreview, toggleLike]);

  const reviewsForDishIdRef = useRef<string | null>(null);
  reviewsForDishIdRef.current = reviewsForDish?.id ?? null;

  useLayoutEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const pendingReviewedDishId = lastReviewedDishIdRef.current;
    const anchorDishId = pendingReviewedDishId ?? reviewsForDishIdRef.current ?? activeDishId;
    const targetCard = anchorDishId
      ? (Array.from(container.children).find(
          (child) => (child as HTMLElement).dataset.dishCard === anchorDishId,
        ) as HTMLElement | undefined)
      : (container.children[startIndex] as HTMLElement | undefined);
    if (targetCard) {
      targetCard.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" });
    }
    if (pendingReviewedDishId) {
      lastReviewedDishIdRef.current = null;
    }
  }, [activeDishId, dishIdsKey, startIndex]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Push a history entry so the browser back button closes the feed
    // instead of navigating away from the menu, while preserving router state.
    const historyToken = `dish-feed-${++nextDishFeedHistoryToken}`;
    const currentState = window.history.state;
    const baseState = currentState && typeof currentState === "object" ? currentState : {};
    let closedByPopState = false;

    window.history.pushState({ ...baseState, dishFeed: true, dishFeedToken: historyToken }, "");
    const handlePop = () => {
      if (window.history.state?.dishFeedToken === historyToken) return;
      closedByPopState = true;
      onCloseRef.current();
    };
    window.addEventListener("popstate", handlePop);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("popstate", handlePop);
      // If we're closing without popstate (user clicked button), pop only our entry
      if (!closedByPopState && window.history.state?.dishFeedToken === historyToken) {
        window.history.back();
      }
    };
  }, []);

  // Track the dish explicitly opened in the feed by stable dish ID;
  // card rendering and catalog reorders do not emit extra dish views.
  useEffect(() => {
    if (isPreview || !activeDishId || trackedRef.current.has(activeDishId)) return;
    const dish = dishesRef.current.find((item) => item.id === activeDishId);
    if (!dish) return;
    trackedRef.current.add(dish.id);
    trackEvent({
      restaurantId: restaurant.id,
      eventType: "dish_view",
      dishId: dish.id,
      categoryId: dish.category || undefined,
      isPreview,
    });
  }, [activeDishId, restaurant.id, isPreview]);

  useEffect(() => {
    if (presentation !== "social" || isPreview || isExposurePaused) return;

    const root = scrollRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;

    const timers = new Map<string, number>();
    const visibleDishes = new Set<string>();

    const clearTimer = (dishId: string) => {
      const timer = timers.get(dishId);
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timers.delete(dishId);
      }
    };

    const clearAllTimers = () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };

    const scheduleImpression = (dishId: string) => {
      const impressionKey = `${restaurant.id}:${dishId}`;
      if (document.hidden || trackedImpressionsRef.current.has(impressionKey) || timers.has(dishId)) {
        return;
      }
      const timer = window.setTimeout(() => {
        timers.delete(dishId);
        if (document.hidden || !visibleDishes.has(dishId)) return;
        trackedImpressionsRef.current.add(impressionKey);
        const dish = dishesRef.current.find((item) => item.id === dishId);
        if (!dish) return;
        trackDishImpressionOnce({
          restaurantId: restaurant.id,
          dishId: dish.id,
          categoryId: dish.category || undefined,
          isPreview,
        });
      }, 3000);
      timers.set(dishId, timer);
    };

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const dishId = (entry.target as HTMLElement).dataset.dishExposure;
        if (!dishId) continue;

        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          visibleDishes.add(dishId);
          scheduleImpression(dishId);
        } else {
          visibleDishes.delete(dishId);
          clearTimer(dishId);
        }
      }
    }, { root, threshold: [0, 0.5] });

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearAllTimers();
        return;
      }
      visibleDishes.forEach((dishId) => scheduleImpression(dishId));
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    root.querySelectorAll<HTMLElement>("[data-dish-exposure]").forEach((element) => observer.observe(element));

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      observer.disconnect();
      clearAllTimers();
    };
  }, [dishIdsKey, isExposurePaused, isPreview, presentation, restaurant.id]);

  return (
    <div
      className="fixed inset-0 z-50 flex h-[100dvh] flex-col bg-background"
      data-menu-presentation={presentation}
    >
      {/* Header */}
      <div className="sticky top-0 z-10 flex shrink-0 items-center justify-between px-4 py-1.5 bg-background border-b border-border">
        <div className="flex items-center gap-2 min-w-0">
          <img src={restaurant.logo} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" />
          <span className="text-sm font-semibold text-foreground truncate">
            {headerTitle ?? restaurant.username}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex min-h-[44px] items-center gap-1 px-1 text-sm font-medium text-primary hover:opacity-80 transition-opacity shrink-0"
        >
          ← Volver al menú
        </button>
      </div>

      {/* Scrollable feed */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto pb-40 lg:px-6 lg:py-6 lg:pb-24">
        <div
          ref={listRef}
          className={`lg:mx-auto ${presentation === "social" ? "lg:grid lg:max-w-7xl lg:grid-cols-3 lg:gap-6" : "lg:max-w-3xl"}`}
        >
        {dishes.map((dish, index) => {
          const imageFailed = failedImageIds.has(dish.id);
          const hasDisplayablePhoto =
            !imageFailed && (presentation === "social" || dish.hasRealImage === true);
          const isInitialDish = activeDishId ? dish.id === activeDishId : index === startIndex;
          return (
          <div
            key={dish.id}
            data-dish-card={dish.id}
            className={`border-b border-border animate-fade-in ${presentation === "social" ? "lg:overflow-hidden lg:rounded-xl lg:border" : "mx-auto w-full max-w-3xl"}`}
          >
            {/* Dish image */}
            {presentation !== "classic" || (dish.hasRealImage === true && !imageFailed) ? (
              <div
                className={`relative w-full select-none ${presentation === "classic" ? "mx-auto aspect-[4/3] max-h-[55vh] max-w-2xl" : "aspect-square"}`}
                onClick={hasDisplayablePhoto ? () => handleImageTap(dish) : undefined}
              >
                {!hasDisplayablePhoto ? (
                  <div className="flex h-full w-full items-center justify-center bg-secondary/50 px-8 text-center font-serif text-2xl font-semibold text-secondary-foreground">
                    {dish.name}
                  </div>
                ) : (
                  <img
                    src={dish.image}
                    alt={dish.name}
                    loading={isInitialDish ? "eager" : "lazy"}
                    onError={() => markImageFailed(dish.id)}
                    width={512}
                    height={512}
                    className="h-full w-full object-cover"
                  />
                )}
                {heartAnimation === dish.id && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <Heart className="w-20 h-20 text-white fill-white drop-shadow-lg animate-heart-pop" />
                  </div>
                )}
              </div>
            ) : null}

            {/* Action bar */}
            <div className="flex items-center justify-between px-2 py-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (!isPreview) toggleLike(dish.id);
                  }}
                  disabled={isPreview}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center active:scale-125 transition-transform"
                  aria-label="Me gusta"
                >
                  <Heart className={`w-6 h-6 transition-colors ${isLiked(dish.id) ? "text-red-500 fill-red-500" : "text-foreground"}`} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isPreview) setReviewsForDish(dish);
                  }}
                  disabled={isPreview}
                  className="relative flex min-h-[44px] min-w-[44px] items-center justify-center active:scale-125 transition-transform"
                  aria-label="Ver comentarios"
                >
                  <MessageCircle className="w-6 h-6 text-foreground" />
                  {(dish.reviewsCount ?? 0) > 0 && (
                    <span className="absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold flex items-center justify-center">
                      {dish.reviewsCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (dish.isAvailable === false) return;
                    addItem(dish);
                    if (!isPreview) {
                      trackEvent({
                        restaurantId: restaurant.id,
                        eventType: "selection_add",
                        dishId: dish.id,
                        categoryId: dish.category || undefined,
                        isPreview,
                      });
                    }
                  }}
                  disabled={dish.isAvailable === false}
                  aria-label={dish.isAvailable === false ? "Agotado" : undefined}
                  className={`flex min-h-[44px] items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-full transition-opacity ${
                    dish.isAvailable === false
                      ? "bg-muted text-muted-foreground border border-border cursor-not-allowed opacity-80"
                      : "bg-primary text-primary-foreground hover:opacity-90 active:scale-95"
                  }`}
                >
                  {dish.isAvailable === false ? (
                    "Agotado"
                  ) : items.some((i) => i.dish.id === dish.id) ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Agregar más
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" /> Agregar
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const url = `${window.location.origin}/r/${restaurant.username}?dish=${dish.id}`;
                    try {
                      await navigator.clipboard.writeText(url);
                      toast.success("Enlace del platillo copiado", {
                        description: "Compártelo con tus amigos para que lo vean.",
                      });
                    } catch {
                      toast.error("No se pudo copiar el enlace");
                    }
                  }}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center active:scale-125 transition-transform"
                  aria-label="Compartir platillo"
                >
                  <Share2 className="w-6 h-6 text-foreground" />
                </button>
              </div>
              {dish.showRating && (
                <button
                  type="button"
                  onClick={() => {
                    if (!isPreview) setReviewsForDish(dish);
                  }}
                  disabled={isPreview}
                  className="flex min-h-[44px] items-center gap-1 px-2 hover:opacity-80 transition-opacity"
                  aria-label="Ver y dejar reseñas"
                >
                  <Star className="w-4 h-4 text-accent fill-accent" />
                  <span className="text-sm font-semibold text-foreground">{Number(dish.rating).toFixed(1)}</span>
                </button>
              )}
            </div>

            {/* Likes */}
            <div className="px-4 pb-1">
              <p className="text-sm font-semibold text-foreground">
                {(dish.likes + (isLiked(dish.id) ? 1 : 0)).toLocaleString()} me gusta
              </p>
            </div>

            <div data-dish-exposure={dish.id}>
              {/* Name + description */}
              <div className="px-4 pb-1">
                <p className="text-sm text-foreground">
                  <span className="font-semibold">{dish.name}</span>{" "}
                  {dish.description}
                </p>
              </div>

              {/* Price + tags */}
              <div className="px-4 pb-3 flex items-center gap-2 flex-wrap">
                <span className="text-base font-bold text-primary">
                  {formatCurrency(dish.price)}
                </span>
                {dish.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-[10px] font-medium bg-secondary text-secondary-foreground px-2 py-0.5 rounded-full"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
          );
        })}
        </div>
      </div>

      {/* Image lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center animate-fade-in overflow-hidden touch-none"
          onClick={() => setLightboxImage(null)}
          onWheel={() => setLightboxImage(null)}
          onTouchStart={(e) => {
            (e.currentTarget as HTMLDivElement).dataset.startY = String(e.touches[0].clientY);
          }}
          onTouchMove={(e) => {
            const startY = Number((e.currentTarget as HTMLDivElement).dataset.startY ?? 0);
            if (Math.abs(e.touches[0].clientY - startY) > 40) setLightboxImage(null);
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxImage(null);
            }}
            className="absolute top-4 right-4 flex min-h-[44px] min-w-[44px] items-center justify-center text-white/90 hover:text-white"
            aria-label="Cerrar imagen"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={lightboxImage.src}
            alt={lightboxImage.alt}
            className="max-w-[95vw] max-h-[90vh] object-contain animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {reviewsForDish && !isPreview && (
        <ReviewsModal
          open={!!reviewsForDish}
          onClose={() => setReviewsForDish(null)}
          title={`Reseñas de ${reviewsForDish.name}`}
          restaurantId={restaurant.id}
          dishId={reviewsForDish.id}
          onSubmitted={() => {
            lastReviewedDishIdRef.current = reviewsForDish.id;
            onReviewSubmitted?.();
          }}
        />
      )}
    </div>
  );
};

export default DishFeed;
