import { describe, expect, it } from "vitest";
import {
  analyzeDishVisibilityOpportunities,
  aggregateDashboardEvents,
  fetchAllDashboardEventPages,
  getTopDishRankings,
  getDashboardPeriod,
  MIN_MENU_VISITS_FOR_VISIBILITY_INSIGHT,
  MIN_REFERENCE_DISH_IMPRESSION_SESSIONS,
  type DashboardEvent,
  type DishVisibilityCandidate,
} from "@/lib/dashboard-statistics";

const event = (
  event_type: DashboardEvent["event_type"],
  session_id: string | null,
  overrides: Partial<DashboardEvent> = {},
): DashboardEvent => ({
  restaurant_id: "restaurant-a",
  event_type,
  dish_id: null,
  category_id: null,
  session_id,
  created_at: "2026-09-24T18:00:00.000Z",
  ...overrides,
});

describe("dashboard statistics", () => {
  it("counts menu sessions uniquely and ignores rows from another restaurant", () => {
    const result = aggregateDashboardEvents([
      event("menu_view", "session-1"),
      event("menu_view", "session-1"),
      event("menu_view", "session-2"),
      event("menu_view", "foreign-session", { restaurant_id: "restaurant-b" }),
    ], "restaurant-a");

    expect(result.menuVisits).toBe(2);
  });

  it("counts raw intentional dish views, including compatible historical view rows", () => {
    const result = aggregateDashboardEvents([
      event("dish_view", "session-1", { dish_id: "dish-a" }),
      event("dish_view", "session-1", { dish_id: "dish-a" }),
      event("view", null, { dish_id: "dish-a" }),
    ], "restaurant-a");

    expect(result.dishViews).toBe(3);
    expect(result.viewedDishes).toEqual([{ dishId: "dish-a", count: 3, addRate: 0 }]);
    expect(result.dishPerformance).toEqual([{
      dishId: "dish-a",
      views: 3,
      viewingSessions: 1,
      adds: 0,
      addingSessions: 0,
      viewingSessionsWithAdd: 0,
      addRate: 0,
    }]);
  });

  it("counts selection additions and compatible historical cart_add rows", () => {
    const result = aggregateDashboardEvents([
      event("selection_add", "session-1", { dish_id: "dish-a" }),
      event("cart_add", "session-1", { dish_id: "dish-a" }),
    ], "restaurant-a");

    expect(result.selectionAdds).toBe(2);
    expect(result.addedDishes).toEqual([{ dishId: "dish-a", count: 2 }]);
    expect(result.dishPerformance).toEqual([{
      dishId: "dish-a",
      views: 0,
      viewingSessions: 0,
      adds: 2,
      addingSessions: 1,
      viewingSessionsWithAdd: 0,
      addRate: null,
    }]);
  });

  it("counts dish exposures once per anonymous session and excludes foreign or inactive catalog entries", () => {
    const result = aggregateDashboardEvents([
      event("dish_impression", "session-1", { dish_id: "dish-a" }),
      event("dish_impression", "session-1", { dish_id: "dish-a" }),
      event("dish_impression", "session-2", { dish_id: "dish-a" }),
      event("dish_impression", "foreign-session", { dish_id: "dish-b", restaurant_id: "restaurant-b" }),
      event("dish_impression", null, { dish_id: "dish-c" }),
    ], "restaurant-a", undefined, new Set(["dish-a", "dish-c"]));

    expect(result.dishExposureSessions).toEqual([{ dishId: "dish-a", count: 2 }]);
  });

  it("computes selection rate from unique sessions rather than raw event counts", () => {
    const result = aggregateDashboardEvents([
      event("menu_view", "session-1"),
      event("menu_view", "session-2"),
      event("selection_add", "session-1", { dish_id: "dish-a" }),
      event("selection_add", "session-1", { dish_id: "dish-a" }),
    ], "restaurant-a");

    expect(result.selectionRate).toBe(50);
  });

  it("returns a safe zero selection rate when there are no menu sessions", () => {
    expect(aggregateDashboardEvents([], "restaurant-a").selectionRate).toBe(0);
  });

  it("uses the selected local calendar period and excludes earlier events", () => {
    const now = new Date(2026, 8, 24, 15, 30);
    const today = getDashboardPeriod("day", now);
    const week = getDashboardPeriod("week", now);
    const month = getDashboardPeriod("month", now);

    expect(today.since).toBe(new Date(2026, 8, 24, 0, 0, 0, 0).toISOString());
    expect(week.since).toBe(new Date(2026, 8, 18, 0, 0, 0, 0).toISOString());
    expect(month.since).toBe(new Date(2026, 7, 26, 0, 0, 0, 0).toISOString());
    expect(today.until).toBe(now.toISOString());
  });

  it("counts only current-tenant events in the selected period for the no-activity state", () => {
    const result = aggregateDashboardEvents([
      event("menu_view", "current", { created_at: "2026-09-24T10:00:00.000Z" }),
      event("menu_view", "old", { created_at: "2026-09-20T10:00:00.000Z" }),
      event("menu_view", "foreign", {
        restaurant_id: "restaurant-b",
        created_at: "2026-09-24T10:00:00.000Z",
      }),
    ], "restaurant-a", {
      since: "2026-09-24T00:00:00.000Z",
      until: "2026-09-24T23:59:59.999Z",
    });

    expect(result.activityEventCount).toBe(1);
    expect(aggregateDashboardEvents([], "restaurant-a").activityEventCount).toBe(0);
  });

  it("changes reported totals when the selected event period changes", () => {
    const events = [
      event("menu_view", "session-1", { created_at: "2026-09-24T10:00:00.000Z" }),
      event("menu_view", "session-2", { created_at: "2026-09-20T10:00:00.000Z" }),
    ];

    expect(aggregateDashboardEvents(events, "restaurant-a", {
      since: "2026-09-24T00:00:00.000Z",
      until: "2026-09-24T23:59:59.999Z",
    }).menuVisits).toBe(1);
    expect(aggregateDashboardEvents(events, "restaurant-a", {
      since: "2026-09-18T00:00:00.000Z",
      until: "2026-09-24T23:59:59.999Z",
    }).menuVisits).toBe(2);
  });

  it("uses whatsapp_clicked for the WhatsApp interaction metric", () => {
    const result = aggregateDashboardEvents([
      event("whatsapp_clicked", "session-1"),
      event("selection_add", "session-1", { dish_id: "dish-a" }),
    ], "restaurant-a");

    expect(result.whatsappClicks).toBe(1);
  });

  it("retains category_view ranking within the selected restaurant", () => {
    const result = aggregateDashboardEvents([
      event("category_view", "session-1", { category_id: "category-a" }),
      event("category_view", "session-2", { category_id: "category-a" }),
    ], "restaurant-a");

    expect(result.categories).toEqual([{ categoryId: "category-a", count: 2 }]);
  });

  it("computes per-dish add rate from unique sessions and leaves a zero-view rate undefined", () => {
    const result = aggregateDashboardEvents([
      event("dish_view", "session-1", { dish_id: "dish-a" }),
      event("dish_view", "session-1", { dish_id: "dish-a" }),
      event("dish_view", "session-2", { dish_id: "dish-a" }),
      event("selection_add", "session-1", { dish_id: "dish-a" }),
      event("selection_add", "session-1", { dish_id: "dish-a" }),
      event("selection_add", "session-3", { dish_id: "dish-b" }),
    ], "restaurant-a");

    expect(result.viewedDishes).toEqual([{ dishId: "dish-a", count: 3, addRate: 50 }]);
    expect(result.addedDishes).toEqual([{ dishId: "dish-a", count: 2 }, { dishId: "dish-b", count: 1 }]);
  });

  it("exposes raw counts and unique dish sessions without repeated events inflating the rate", () => {
    const result = aggregateDashboardEvents([
      event("dish_view", "session-1", { dish_id: "dish-a" }),
      event("dish_view", "session-1", { dish_id: "dish-a" }),
      event("dish_view", "session-2", { dish_id: "dish-a" }),
      event("selection_add", "session-1", { dish_id: "dish-a" }),
      event("selection_add", "session-1", { dish_id: "dish-a" }),
      event("selection_add", "session-3", { dish_id: "dish-a" }),
      event("selection_add", null, { dish_id: "dish-without-session" }),
    ], "restaurant-a");

    expect(result.dishPerformance).toEqual([
      {
        dishId: "dish-a",
        views: 3,
        viewingSessions: 2,
        adds: 3,
        addingSessions: 2,
        viewingSessionsWithAdd: 1,
        addRate: 50,
      },
      {
        dishId: "dish-without-session",
        views: 0,
        viewingSessions: 0,
        adds: 1,
        addingSessions: 0,
        viewingSessionsWithAdd: 0,
        addRate: null,
      },
    ]);
  });

  it("requires enough menu traffic before generating visibility recommendations", () => {
    expect(MIN_MENU_VISITS_FOR_VISIBILITY_INSIGHT).toBe(10);
    const dishes: DishVisibilityCandidate[] = [
      { dishId: "dish-a", categoryId: "category-a", isFeatured: false, exposureSessions: 20 },
      { dishId: "dish-b", categoryId: "category-a", isFeatured: false, exposureSessions: 12 },
      { dishId: "dish-low", categoryId: "category-a", isFeatured: false, exposureSessions: 0 },
    ];

    expect(analyzeDishVisibilityOpportunities(dishes, 9)).toMatchObject({
      eligibleDishCount: 0,
      opportunities: [],
      reason: "insufficient_traffic",
    });
  });

  it("flags materially lower exposure relative to active dishes in the same category", () => {
    expect(MIN_REFERENCE_DISH_IMPRESSION_SESSIONS).toBe(5);
    const dishes: DishVisibilityCandidate[] = [
      { dishId: "dish-a", categoryId: "category-a", isFeatured: false, exposureSessions: 20 },
      { dishId: "dish-b", categoryId: "category-a", isFeatured: true, exposureSessions: 12 },
      { dishId: "dish-low", categoryId: "category-a", isFeatured: false, exposureSessions: 2 },
      { dishId: "dish-other-category", categoryId: "category-b", isFeatured: false, exposureSessions: 0 },
    ];

    const result = analyzeDishVisibilityOpportunities(dishes, 30);

    expect(result.reason).toBe("opportunities_found");
    expect(result.eligibleDishCount).toBe(2);
    expect(result.opportunities).toEqual([
      {
        dishId: "dish-low",
        categoryId: "category-a",
        isFeatured: false,
        exposureSessions: 2,
        categoryMedianExposureSessions: 16,
        exposureGapSessions: 14,
      },
      {
        dishId: "dish-b",
        categoryId: "category-a",
        isFeatured: true,
        exposureSessions: 12,
        categoryMedianExposureSessions: 16,
        exposureGapSessions: 4,
      },
    ]);
  });

  it("does not compare dishes across categories or invent an opportunity without reference dishes", () => {
    const dishes: DishVisibilityCandidate[] = [
      { dishId: "popular-a", categoryId: "category-a", isFeatured: false, exposureSessions: 20 },
      { dishId: "popular-b", categoryId: "category-b", isFeatured: false, exposureSessions: 18 },
      { dishId: "new-low", categoryId: "category-c", isFeatured: false, exposureSessions: 0 },
    ];

    expect(analyzeDishVisibilityOpportunities(dishes, 25)).toMatchObject({
      eligibleDishCount: 0,
      opportunities: [],
      reason: "insufficient_comparison_data",
    });
  });

  it("caps visibility suggestions at three", () => {
    const dishes: DishVisibilityCandidate[] = [
      { dishId: "reference-a", categoryId: "category-a", isFeatured: true, exposureSessions: 20 },
      { dishId: "reference-b", categoryId: "category-a", isFeatured: true, exposureSessions: 18 },
      ...Array.from({ length: 5 }, (_, index) => ({
        dishId: `low-${index}`,
        categoryId: "category-a",
        isFeatured: false,
        exposureSessions: 0,
      })),
    ];

    expect(analyzeDishVisibilityOpportunities(dishes, 40).opportunities).toHaveLength(3);
  });

  it("limits dish rankings to five and excludes hidden or orphan dish events", () => {
    const events: DashboardEvent[] = [];
    for (let index = 1; index <= 7; index++) {
      events.push(event("dish_view", `s-${index}`, { dish_id: `dish-${index}` }));
      for (let repeat = 0; repeat < index; repeat++) {
        events.push(event("selection_add", `a-${index}-${repeat}`, { dish_id: `dish-${index}` }));
      }
    }
    events.push(event("dish_view", "hidden-view", { dish_id: "hidden-dish" }));
    events.push(event("selection_add", "orphan-add", { dish_id: "deleted-dish" }));
    events.push(event("dish_view", "foreign-view", { dish_id: "foreign-dish", restaurant_id: "restaurant-b" }));

    const stats = aggregateDashboardEvents(events, "restaurant-a", undefined, new Set(
      Array.from({ length: 7 }, (_, index) => `dish-${index + 1}`),
    ));

    expect(getTopDishRankings(stats.dishPerformance, "views").map(({ dishId }) => dishId)).toEqual([
      "dish-1", "dish-2", "dish-3", "dish-4", "dish-5",
    ]);
    expect(getTopDishRankings(stats.dishPerformance, "adds").map(({ dishId }) => dishId)).toEqual([
      "dish-7", "dish-6", "dish-5", "dish-4", "dish-3",
    ]);
    expect(stats.dishViews).toBe(8);
    expect(stats.selectionAdds).toBe(29);
    expect(stats.dishPerformance).toHaveLength(7);
  });

  it("keeps dish performance scoped to the selected period, tenant, and current active catalog", () => {
    const events = [
      event("dish_view", "session-now", { dish_id: "dish-a", created_at: "2026-09-24T10:00:00.000Z" }),
      event("selection_add", "session-now", { dish_id: "dish-a", created_at: "2026-09-24T10:05:00.000Z" }),
      event("dish_view", "session-old", { dish_id: "dish-a", created_at: "2026-09-20T10:00:00.000Z" }),
      event("dish_view", "session-foreign", {
        restaurant_id: "restaurant-b",
        dish_id: "dish-a",
        created_at: "2026-09-24T10:00:00.000Z",
      }),
      event("dish_view", "session-orphan", {
        dish_id: "deleted-dish",
        created_at: "2026-09-24T10:00:00.000Z",
      }),
    ];

    const result = aggregateDashboardEvents(events, "restaurant-a", {
      since: "2026-09-24T00:00:00.000Z",
      until: "2026-09-24T23:59:59.999Z",
    }, new Set(["dish-a"]));

    expect(result.dishPerformance).toEqual([{
      dishId: "dish-a",
      views: 1,
      viewingSessions: 1,
      adds: 1,
      addingSessions: 1,
      viewingSessionsWithAdd: 1,
      addRate: 100,
    }]);

    const expandedPeriod = aggregateDashboardEvents(events, "restaurant-a", {
      since: "2026-09-18T00:00:00.000Z",
      until: "2026-09-24T23:59:59.999Z",
    }, new Set(["dish-a"]));
    expect(expandedPeriod.dishPerformance[0]).toMatchObject({ views: 2, viewingSessions: 2 });
  });

  it("loads every page so event totals are not silently capped", async () => {
    const pages: number[] = [];
    const rows = await fetchAllDashboardEventPages(async (from, to) => {
      pages.push(from);
      const all = Array.from({ length: 1501 }, (_, index) => index);
      return all.slice(from, to + 1);
    }, 1000);

    expect(pages).toEqual([0, 1000]);
    expect(rows).toHaveLength(1501);
  });
});
