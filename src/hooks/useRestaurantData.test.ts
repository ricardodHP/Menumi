import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartProvider, useCart } from "@/contexts/CartContext";
import { readSelection } from "@/lib/cart-selection";
import { createElement, useEffect, type ReactNode } from "react";
import { useRestaurantData } from "./useRestaurantData";

const supabaseMock = vi.hoisted(() => {
  const eqCalls: Array<{ table: string; column: string; value: unknown }> = [];
  const orderCalls: Array<{ table: string; column: string; ascending: boolean | undefined }> = [];
  const restaurant = {
    id: "restaurant-1",
    name: "Dragón Dorado",
    slug: "dragon-dorado",
    bio: "Sabores tradicionales",
    logo_url: null,
    owner_id: "owner-1",
    phone: null,
    address: null,
    hours: null,
    whatsapp_link: null,
    whatsapp_enabled: true,
    instagram_link: null,
    cuisine_template: "generic",
    menu_layout: "social",
    menu_theme: "light",
    status: "draft",
    show_by_rating: false,
    show_rating: true,
  };
  const categoryRows: Array<{
    id: string;
    name: string;
    emoji: string | null;
    image_url: string | null;
    position: number;
    is_visible: boolean;
  }> = [
    { id: "visible-category", name: "Entradas", emoji: "🥑", image_url: null, position: 0, is_visible: true },
    { id: "hidden-category", name: "Secretos", emoji: "🤫", image_url: null, position: 1, is_visible: false },
  ];
  const dishRows: Array<{
    id: string;
    name: string;
    description: string | null;
    price: number;
    image_url: string | null;
    rating: number;
    likes_count: number;
    tags: string[];
    category_id: string;
    position: number;
    is_active: boolean;
    is_available?: boolean;
    show_rating: boolean;
  }> = [
    {
      id: "visible-dish",
      name: "Guacamole",
      description: null,
      price: 100,
      image_url: null,
      rating: 4.5,
      likes_count: 2,
      tags: [],
      category_id: "visible-category",
      position: 0,
      is_active: true,
      is_available: true,
      show_rating: true,
    },
    {
      id: "hidden-category-dish",
      name: "Platillo oculto",
      description: null,
      price: 200,
      image_url: null,
      rating: 4,
      likes_count: 1,
      tags: [],
      category_id: "hidden-category",
      position: 1,
      is_active: true,
      is_available: true,
      show_rating: true,
    },
  ];
  let restaurantResult: typeof restaurant | null = restaurant;
  let restaurantError: { message: string } | null = null;
  let categoriesOverride: typeof categoryRows | null = null;
  let categoriesError: { message: string } | null = null;
  let dishesOverride: typeof dishRows | null = null;
  let dishesError: { message: string } | null = null;
  let reviewsRows: Array<{ dish_id: string | null }> = [];
  let reviewsError: { message: string } | null = null;
  let customTableHandler: ((table: string) => Promise<{ data: unknown; error: unknown }> | null) | null = null;
  const fromCalls: string[] = [];

  const from = vi.fn((table: string) => {
    fromCalls.push(table);
    let requiresPublished = false;
    type Query = {
      select: () => Query;
      eq: (column: string, value: unknown) => Query;
      in: () => Query;
      order: (column: string, options?: { ascending?: boolean }) => Promise<{ data: unknown; error: unknown }>;
      maybeSingle: () => Promise<{ data: unknown; error: unknown }>;
      not: () => Promise<{ data: unknown; error: unknown }>;
    };
    const query = {} as Query;
    query.select = vi.fn(() => query) as Query["select"];
    query.eq = vi.fn((column: string, value: unknown) => {
      eqCalls.push({ table, column, value });
      if (table === "restaurants" && column === "status" && value === "published") {
        requiresPublished = true;
      }
      return query;
    }) as Query["eq"];
    query.in = vi.fn(() => query) as Query["in"];
    query.order = vi.fn((column: string, options?: { ascending?: boolean }) => {
      orderCalls.push({ table, column, ascending: options?.ascending });
      const custom = customTableHandler?.(table);
      if (custom) return custom;
      if (table === "categories") {
        return Promise.resolve({
          data: categoriesError ? null : (categoriesOverride ?? categoryRows),
          error: categoriesError,
        });
      }
      if (table === "dishes") {
        return Promise.resolve({
          data: dishesError ? null : (dishesOverride ?? dishRows),
          error: dishesError,
        });
      }
      return Promise.resolve({ data: [], error: null });
    }) as Query["order"];
    query.maybeSingle = vi.fn(() => {
      const custom = customTableHandler?.(table);
      if (custom) return custom;
      if (restaurantError) {
        return Promise.resolve({ data: null, error: restaurantError });
      }
      return Promise.resolve({
        data: restaurantResult
          ? { ...restaurantResult, status: requiresPublished ? "published" : restaurantResult.status }
          : null,
        error: null,
      });
    }) as Query["maybeSingle"];
    query.not = vi.fn(() => {
      const custom = customTableHandler?.(table);
      if (custom) return custom;
      return Promise.resolve({
        data: reviewsError ? null : reviewsRows,
        error: reviewsError,
      });
    }) as Query["not"];
    return query;
  });

  return {
    from,
    fromCalls,
    eqCalls,
    orderCalls,
    setRestaurantResult: (value: typeof restaurant | null) => { restaurantResult = value; },
    setRestaurantError: (error: { message: string } | null) => { restaurantError = error; },
    setCategoriesOverride: (rows: typeof categoryRows | null) => { categoriesOverride = rows; },
    setCategoriesError: (error: { message: string } | null) => { categoriesError = error; },
    setDishesOverride: (rows: typeof dishRows | null) => { dishesOverride = rows; },
    setDishesError: (error: { message: string } | null) => { dishesError = error; },
    setReviewsRows: (rows: Array<{ dish_id: string | null }>) => { reviewsRows = rows; },
    setReviewsError: (error: { message: string } | null) => { reviewsError = error; },
    setCustomTableHandler: (fn: typeof customTableHandler) => { customTableHandler = fn; },
    setImageUrls: (categoryUrl: string | null, dishUrl: string | null) => {
      categoryRows[0].image_url = categoryUrl;
      dishRows[0].image_url = dishUrl;
    },
    resetOverrides: () => {
      restaurantError = null;
      categoriesOverride = null;
      categoriesError = null;
      dishesOverride = null;
      dishesError = null;
      reviewsRows = [];
      reviewsError = null;
      customTableHandler = null;
      fromCalls.length = 0;
    },
  };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: supabaseMock.from },
}));

describe("useRestaurantData publication boundary", () => {
  beforeEach(() => {
    supabaseMock.eqCalls.length = 0;
    supabaseMock.orderCalls.length = 0;
    supabaseMock.resetOverrides();
    supabaseMock.setImageUrls(null, null);
    localStorage.clear();
    supabaseMock.setRestaurantResult({
      id: "restaurant-1",
      name: "Dragón Dorado",
      slug: "dragon-dorado",
      bio: "Sabores tradicionales",
      logo_url: null,
      owner_id: "owner-1",
      phone: null,
      address: null,
      hours: null,
      whatsapp_link: null,
      whatsapp_enabled: true,
      instagram_link: null,
      cuisine_template: "generic",
      menu_layout: "social",
      menu_theme: "light",
      status: "draft",
      show_by_rating: false,
      show_rating: true,
    });
  });

  it("requires published status for the public route and removes hidden public content", async () => {
    const { result } = renderHook(() => useRestaurantData("dragon-dorado"));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(supabaseMock.eqCalls).toContainEqual({
      table: "restaurants",
      column: "status",
      value: "published",
    });
    expect(result.current.categories.map((category) => category.id)).toEqual(["visible-category"]);
    expect(result.current.categories[0].image).toBe("/seed/dishes/tacos-pastor.jpg");
    expect(result.current.categories[0].hasRealImage).toBe(false);
    expect(result.current.dishes.map((dish) => dish.id)).toEqual(["visible-dish"]);
    expect(result.current.dishes[0].hasRealImage).toBe(false);
    expect(result.current.restaurant?.whatsappEnabled).toBe(true);
  });

  it("requests public categories in their persisted position order", async () => {
    const { result } = renderHook(() => useRestaurantData("dragon-dorado"));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(supabaseMock.orderCalls).toContainEqual({
      table: "categories",
      column: "position",
      ascending: true,
    });
  });

  it("loads a draft preview when the database authorization boundary returns it", async () => {
    const { result } = renderHook(() =>
      useRestaurantData("dragon-dorado", { preview: true }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(supabaseMock.eqCalls).not.toContainEqual({
      table: "restaurants",
      column: "status",
      value: "published",
    });
    expect(result.current.restaurant?.name).toBe("Dragón Dorado");
  });

  it("maps the saved menu layout, owner and real photos to the public model", async () => {
    supabaseMock.setRestaurantResult({
      id: "restaurant-1",
      name: "Dragón Dorado",
      slug: "dragon-dorado",
      bio: "Sabores tradicionales",
      logo_url: null,
      owner_id: "owner-1",
      phone: null,
      address: null,
      hours: null,
      whatsapp_link: null,
      whatsapp_enabled: true,
      instagram_link: null,
      cuisine_template: "generic",
      menu_layout: "classic",
      menu_theme: "dark",
      status: "draft",
      show_by_rating: false,
      show_rating: true,
    });
    supabaseMock.setImageUrls("/images/entradas.jpg", "/images/guacamole.jpg");

    const { result } = renderHook(() => useRestaurantData("dragon-dorado", { preview: true }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.restaurant).toMatchObject({ menuLayout: "classic", ownerId: "owner-1" });
    expect(result.current.categories[0]).toMatchObject({
      image: "/images/entradas.jpg",
      hasRealImage: true,
    });
    expect(result.current.dishes[0]).toMatchObject({
      image: "/images/guacamole.jpg",
      hasRealImage: true,
    });
  });

  it("falls back to Social and seed images for an unsupported layout", async () => {
    supabaseMock.setRestaurantResult({
      id: "restaurant-1",
      name: "Dragón Dorado",
      slug: "dragon-dorado",
      bio: "Sabores tradicionales",
      logo_url: null,
      owner_id: "owner-1",
      phone: null,
      address: null,
      hours: null,
      whatsapp_link: null,
      whatsapp_enabled: true,
      instagram_link: null,
      cuisine_template: "generic",
      menu_layout: "unsupported",
      menu_theme: "unsupported",
      status: "draft",
      show_by_rating: false,
      show_rating: true,
    });
    supabaseMock.setImageUrls(null, null);

    const { result } = renderHook(() => useRestaurantData("dragon-dorado", { preview: true }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.restaurant?.menuLayout).toBe("social");
    expect(result.current.categories[0]).toMatchObject({
      image: "/seed/dishes/tacos-pastor.jpg",
      hasRealImage: false,
    });
    expect(result.current.dishes[0]).toMatchObject({
      image: "/seed/dishes/tacos-pastor.jpg",
      hasRealImage: false,
    });
  });

  it("denies the regular public route when an unpublished restaurant is omitted", async () => {
    supabaseMock.setRestaurantResult(null);

    const { result } = renderHook(() => useRestaurantData("dragon-dorado"));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.notFound).toBe(true);
    expect(result.current.restaurant).toBeNull();
  });

  it("treats a draft omitted by the database authorization boundary as unavailable", async () => {
    supabaseMock.setRestaurantResult(null);

    const { result } = renderHook(() =>
      useRestaurantData("dragon-dorado", { preview: true }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.notFound).toBe(true);
    expect(result.current.restaurant).toBeNull();
  });

  describe("A03.2 safe background refresh and focused review refresh", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("preserves the last valid catalog and local cart selection when categories or dishes fail on reload", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});

      const wrapper = ({ children }: { children: ReactNode }) => createElement(CartProvider, null, children);
      const { result } = renderHook(() => {
        const menu = useRestaurantData("dragon-dorado");
        const cart = useCart();
        const { setRestaurantScope } = cart;
        useEffect(() => {
          if (menu.restaurant) {
            setRestaurantScope(menu.restaurant.id, menu.dishes, { persist: true });
          }
        }, [menu.restaurant, menu.dishes, setRestaurantScope]);
        return { menu, cart };
      }, { wrapper });

      await waitFor(() => expect(result.current.menu.loading).toBe(false));
      expect(result.current.menu.dishes).toHaveLength(1);

      act(() => {
        result.current.cart.addItem(result.current.menu.dishes[0]);
        result.current.cart.addItem(result.current.menu.dishes[0]);
        result.current.cart.setSelectionNote("Sin cebolla");
      });

      expect(result.current.cart.items[0].quantity).toBe(2);
      expect(result.current.cart.selectionNote).toBe("Sin cebolla");

      // Transient error on categories during background refresh
      supabaseMock.setCategoriesError({ message: "temporary categories failure" });
      act(() => {
        result.current.menu.reload();
      });

      await waitFor(() => {
        expect(supabaseMock.fromCalls.filter((t) => t === "categories").length).toBeGreaterThanOrEqual(2);
      });

      expect(result.current.menu.notFound).toBe(false);
      expect(result.current.menu.categories.map((c) => c.id)).toEqual(["visible-category"]);
      expect(result.current.menu.dishes.map((d) => d.id)).toEqual(["visible-dish"]);
      expect(result.current.cart.items).toHaveLength(1);
      expect(result.current.cart.items[0].quantity).toBe(2);
      expect(result.current.cart.selectionNote).toBe("Sin cebolla");
      expect(readSelection("restaurant-1")).toEqual({
        items: [{ dishId: "visible-dish", quantity: 2 }],
        note: "Sin cebolla",
      });

      // Transient error on dishes during background refresh
      supabaseMock.setCategoriesError(null);
      supabaseMock.setDishesError({ message: "temporary dishes failure" });
      act(() => {
        result.current.menu.reload();
      });

      await waitFor(() => {
        expect(supabaseMock.fromCalls.filter((t) => t === "dishes").length).toBeGreaterThanOrEqual(3);
      });

      expect(result.current.menu.dishes.map((d) => d.id)).toEqual(["visible-dish"]);
      expect(result.current.cart.items).toHaveLength(1);
      expect(result.current.cart.items[0].quantity).toBe(2);
      expect(result.current.cart.selectionNote).toBe("Sin cebolla");
    });

    it("does not confuse a transient restaurant query error with a confirmed unpublish on reload", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { result } = renderHook(() => useRestaurantData("dragon-dorado"));
      await waitFor(() => expect(result.current.loading).toBe(false));

      // Transient restaurant error -> keep valid state
      supabaseMock.setRestaurantError({ message: "network timeout" });
      act(() => {
        result.current.reload();
      });

      await waitFor(() => {
        expect(supabaseMock.fromCalls.filter((t) => t === "restaurants").length).toBe(2);
      });
      expect(result.current.notFound).toBe(false);
      expect(result.current.restaurant?.id).toBe("restaurant-1");
      expect(result.current.dishes).toHaveLength(1);

      // Confirmed unpublish (no error, null row) -> transition to notFound
      supabaseMock.setRestaurantError(null);
      supabaseMock.setRestaurantResult(null);
      act(() => {
        result.current.reload();
      });

      await waitFor(() => expect(result.current.notFound).toBe(true));
      expect(result.current.restaurant).toBeNull();
    });

    it("accepts a legitimate empty catalog response when there is no query error", async () => {
      const { result } = renderHook(() => useRestaurantData("dragon-dorado"));
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.dishes).toHaveLength(1);

      supabaseMock.setCategoriesOverride([]);
      supabaseMock.setDishesOverride([]);
      act(() => {
        result.current.reload();
      });

      await waitFor(() => expect(result.current.dishes).toHaveLength(0));
      expect(result.current.categories).toHaveLength(0);
      expect(result.current.notFound).toBe(false);
    });

    it("updates ratings and review counts via refreshReviews without re-fetching restaurant or categories and preserves state on error", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { result } = renderHook(() => useRestaurantData("dragon-dorado"));
      await waitFor(() => expect(result.current.loading).toBe(false));

      const restaurantCallsBefore = supabaseMock.fromCalls.filter((t) => t === "restaurants").length;
      const categoryCallsBefore = supabaseMock.fromCalls.filter((t) => t === "categories").length;

      supabaseMock.setDishesOverride([
        {
          id: "visible-dish",
          name: "Guacamole",
          description: null,
          price: 100,
          image_url: null,
          rating: 4.9,
          likes_count: 2,
          tags: [],
          category_id: "visible-category",
          position: 0,
          is_active: true,
          is_available: true,
          show_rating: true,
        },
      ]);
      supabaseMock.setReviewsRows([{ dish_id: "visible-dish" }, { dish_id: "visible-dish" }]);

      await act(async () => {
        await result.current.refreshReviews();
      });

      expect(result.current.dishes[0].rating).toBe(4.9);
      expect(result.current.dishes[0].reviewsCount).toBe(2);
      expect(supabaseMock.fromCalls.filter((t) => t === "restaurants").length).toBe(restaurantCallsBefore);
      expect(supabaseMock.fromCalls.filter((t) => t === "categories").length).toBe(categoryCallsBefore);

      // Failed review refresh keeps the previous valid rating & review count intact
      supabaseMock.setReviewsError({ message: "reviews query failed" });
      await act(async () => {
        await result.current.refreshReviews();
      });

      expect(result.current.dishes[0].rating).toBe(4.9);
      expect(result.current.dishes[0].reviewsCount).toBe(2);
    });

    it("ignores stale review refresh responses after switching to another tenant slug", async () => {
      let resolveStaleDishes!: (value: { data: unknown; error: null }) => void;
      const { result, rerender } = renderHook(
        ({ slug }) => useRestaurantData(slug),
        { initialProps: { slug: "dragon-dorado" } },
      );

      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.restaurant?.id).toBe("restaurant-1");

      // Hold the in-flight refreshReviews dishes query
      supabaseMock.setCustomTableHandler((table) => {
        if (table === "dishes") {
          return new Promise((resolve) => {
            resolveStaleDishes = resolve;
          });
        }
        return null;
      });

      const pendingRefresh = result.current.refreshReviews();

      // Switch tenant before the stale refresh resolves
      supabaseMock.setCustomTableHandler(null);
      supabaseMock.setRestaurantResult({
        id: "restaurant-2",
        name: "Pasta Bella",
        slug: "pasta-bella",
        bio: "Italiana",
        logo_url: null,
        owner_id: "owner-2",
        phone: null,
        address: null,
        hours: null,
        whatsapp_link: null,
        whatsapp_enabled: false,
        instagram_link: null,
        cuisine_template: "italian",
        menu_layout: "social",
        menu_theme: "light",
        status: "published",
        show_by_rating: false,
        show_rating: true,
      });
      supabaseMock.setDishesOverride([
        {
          id: "pasta-dish",
          name: "Lasaña",
          description: null,
          price: 180,
          image_url: null,
          rating: 4.2,
          likes_count: 5,
          tags: [],
          category_id: "visible-category",
          position: 0,
          is_active: true,
          is_available: true,
          show_rating: true,
        },
      ]);

      rerender({ slug: "pasta-bella" });
      await waitFor(() => expect(result.current.restaurant?.id).toBe("restaurant-2"));
      expect(result.current.dishes[0].id).toBe("pasta-dish");

      // Now resolve the stale refresh from restaurant-1 -> must be ignored
      resolveStaleDishes({
        data: [{ id: "pasta-dish", rating: 1.0 }],
        error: null,
      });
      await act(async () => {
        await pendingRefresh;
      });

      expect(result.current.restaurant?.id).toBe("restaurant-2");
      expect(result.current.dishes[0].rating).toBe(4.2);
    });
  });
});
