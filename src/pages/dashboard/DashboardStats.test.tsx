import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DashboardEvent } from "@/lib/dashboard-statistics";
import DashboardStats from "./DashboardStats";

const state = vi.hoisted(() => ({
  restaurant: {
    id: "restaurant-1",
    name: "Dragón Dorado",
    slug: "dragon-dorado",
    menu_layout: "social",
    whatsapp_enabled: true,
  },
  events: [] as DashboardEvent[],
  dishes: [
    { id: "dish-1", name: "Pollo Kung Pao", category_id: "cat-1", is_featured: false },
    { id: "dish-2", name: "Arroz frito", category_id: "cat-1", is_featured: false },
    { id: "dish-3", name: "Cerdo agridulce", category_id: "cat-1", is_featured: true },
  ],
  categories: [
    { id: "cat-1", name: "Platos fuertes", emoji: "🍜" },
  ],
  failNextEventsQuery: false,
  untilQueries: [] as string[],
}));

vi.mock("@/components/layouts/DashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/hooks/useManagedRestaurant", () => ({
  useManagedRestaurant: () => ({
    restaurant: state.restaurant,
    loading: false,
    reload: vi.fn(),
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: vi.fn((table: string) => {
      if (table === "dish_events") {
        const query = {
          select: vi.fn(() => query),
          eq: vi.fn(() => query),
          gte: vi.fn(() => query),
          lte: vi.fn((_column: string, value: string) => {
            state.untilQueries.push(value);
            return query;
          }),
          order: vi.fn(() => query),
          range: vi.fn(() => {
            if (state.failNextEventsQuery) {
              state.failNextEventsQuery = false;
              return Promise.resolve({ data: null, error: { message: "network error" } });
            }
            return Promise.resolve({ data: state.events, error: null });
          }),
        };
        return query;
      }

      if (table === "dishes") {
        const query = {
          select: vi.fn(() => query),
          eq: vi.fn((column: string) => {
            if (column === "is_active") {
              return Promise.resolve({ data: state.dishes, error: null });
            }
            return query;
          }),
        };
        return query;
      }

      if (table === "categories") {
        const query = {
          select: vi.fn(() => query),
          eq: vi.fn(() => Promise.resolve({ data: state.categories, error: null })),
        };
        return query;
      }

      throw new Error(`Unexpected table ${table}`);
    }),
  },
}));

function makeEvent(
  event_type: DashboardEvent["event_type"],
  session_id: string,
  overrides: Partial<DashboardEvent> = {},
): DashboardEvent {
  return {
    restaurant_id: "restaurant-1",
    event_type,
    dish_id: null,
    category_id: null,
    session_id,
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

function buildOpportunityEvents(): DashboardEvent[] {
  const rows: DashboardEvent[] = [];
  for (let i = 1; i <= 10; i++) {
    rows.push(makeEvent("menu_view", `s-${i}`));
  }
  for (let i = 1; i <= 6; i++) {
    rows.push(makeEvent("dish_impression", `s-${i}`, { dish_id: "dish-1", category_id: "cat-1" }));
    rows.push(makeEvent("dish_impression", `s-${i}`, { dish_id: "dish-2", category_id: "cat-1" }));
  }
  rows.push(makeEvent("dish_impression", "s-1", { dish_id: "dish-3", category_id: "cat-1" }));
  return rows;
}

describe("DashboardStats", () => {
  beforeEach(() => {
    state.restaurant = {
      id: "restaurant-1",
      name: "Dragón Dorado",
      slug: "dragon-dorado",
      menu_layout: "social",
      whatsapp_enabled: true,
    };
    state.events = [];
    state.failNextEventsQuery = false;
    state.untilQueries = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("explains that Carta clásica and Galería do not record feed exposures when there is no impression history", async () => {
    state.restaurant.menu_layout = "gallery";
    state.events = [makeEvent("menu_view", "s-1")];

    const { unmount } = render(<DashboardStats />);

    expect(
      await screen.findByText(
        /Tu menú usa actualmente el diseño Galería, que no registra exposiciones de feed/i,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Se requieren al menos 10 sesiones/i)).not.toBeInTheDocument();

    unmount();

    state.restaurant.menu_layout = "classic";
    render(<DashboardStats />);

    expect(
      await screen.findByText(
        /Tu menú usa actualmente el diseño Carta clásica, que no registra exposiciones de feed/i,
      ),
    ).toBeInTheDocument();
  });

  it("distinguishes partial prior Red social history when switched to a non-Social layout", async () => {
    state.restaurant.menu_layout = "gallery";
    state.events = [
      makeEvent("menu_view", "s-1"),
      makeEvent("dish_impression", "s-1", { dish_id: "dish-1", category_id: "cat-1" }),
    ];

    render(<DashboardStats />);

    expect(
      await screen.findByText(
        /Tu menú usa actualmente el diseño Galería, donde no se registran nuevas exposiciones\. En este período hay historial previo de Red social, pero no alcanza para mostrar oportunidades comparables\./i,
      ),
    ).toBeInTheDocument();
  });

  it("labels historical Red social opportunities clearly after switching to Carta clásica", async () => {
    state.restaurant.menu_layout = "classic";
    state.events = buildOpportunityEvents();

    render(<DashboardStats />);

    expect(
      await screen.findByText(
        /Historial previo de Red social: tu menú ahora usa Carta clásica, donde ya no se registran nuevas exposiciones/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Cerdo agridulce")).toBeInTheDocument();
    expect(
      screen.getByText("Baja exposición: 1 sesión frente a una mediana de 6 en su categoría."),
    ).toBeInTheDocument();
  });

  it("keeps standard threshold messaging in Social layout", async () => {
    state.restaurant.menu_layout = "social";
    state.events = [makeEvent("menu_view", "s-1")];

    render(<DashboardStats />);

    expect(
      await screen.findByText(/Se requieren al menos 10 sesiones en este período/i),
    ).toBeInTheDocument();
  });

  it("uses unified aperture terminology and accurate singular/plural labels in rankings", async () => {
    state.events = [
      makeEvent("menu_view", "s-1"),
      makeEvent("menu_view", "s-2"),
      // dish-1: 1 apertura, 1 agregado, 1 sesión
      makeEvent("dish_view", "s-1", { dish_id: "dish-1", category_id: "cat-1" }),
      makeEvent("selection_add", "s-1", { dish_id: "dish-1", category_id: "cat-1" }),
      // dish-2: 2 aperturas, 2 agregados, 2 sesiones
      makeEvent("dish_view", "s-1", { dish_id: "dish-2", category_id: "cat-1" }),
      makeEvent("dish_view", "s-2", { dish_id: "dish-2", category_id: "cat-1" }),
      makeEvent("selection_add", "s-1", { dish_id: "dish-2", category_id: "cat-1" }),
      makeEvent("selection_add", "s-2", { dish_id: "dish-2", category_id: "cat-1" }),
    ];

    render(<DashboardStats />);

    expect(await screen.findByText("1 apertura · 1 agregado")).toBeInTheDocument();
    expect(screen.getByText("1/1 sesión con apertura y agregado · 100% tasa")).toBeInTheDocument();
    expect(screen.getByText("1 agregado")).toBeInTheDocument();
    expect(screen.getByText("1 sesión agregó · 1/1 sesión con apertura y agregado · 100% tasa")).toBeInTheDocument();

    expect(screen.getByText("2 aperturas · 2 agregados")).toBeInTheDocument();
    expect(screen.getByText("2/2 sesiones con apertura y agregado · 100% tasa")).toBeInTheDocument();
    expect(screen.getByText("2 agregados")).toBeInTheDocument();
    expect(screen.getByText("2 sesiones agregaron · 2/2 sesiones con apertura y agregado · 100% tasa")).toBeInTheDocument();
  });

  it("recalculates period.until when clicking Reintentar after a failed load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const nowSpy = vi.spyOn(Date, "now");
    const firstDate = new Date("2026-12-03T18:00:00.000Z");
    const retryDate = new Date("2026-12-03T18:05:00.000Z");

    const RealDate = Date;
    let current = firstDate;
    vi.stubGlobal(
      "Date",
      class extends RealDate {
        constructor(value?: string | number | Date) {
          if (value === undefined) {
            super(current.getTime());
          } else {
            super(value);
          }
        }
      },
    );
    nowSpy.mockImplementation(() => current.getTime());

    state.failNextEventsQuery = true;

    render(<DashboardStats />);

    const retryButton = await screen.findByRole("button", { name: "Reintentar" });
    expect(state.untilQueries).toEqual(["2026-12-03T18:00:00.000Z"]);

    current = retryDate;
    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(state.untilQueries).toEqual([
        "2026-12-03T18:00:00.000Z",
        "2026-12-03T18:05:00.000Z",
      ]);
    });

    vi.unstubAllGlobals();
  });
});
