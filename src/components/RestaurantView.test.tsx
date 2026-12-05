import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Category, Dish, RestaurantInfo } from "@/data/restaurant";
import RestaurantView from "./RestaurantView";

const trackEventMock = vi.hoisted(() => vi.fn());
const reviewsModalMock = vi.hoisted(() => ({ onRender: vi.fn() }));
const presentationMocks = vi.hoisted(() => ({
  classic: vi.fn(),
  gallery: vi.fn(),
  feed: vi.fn(),
  stories: vi.fn(),
  grid: vi.fn(),
}));

vi.mock("@/lib/analytics", () => ({
  trackEvent: trackEventMock,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: null, roles: [] }),
  getDefaultRouteForRoles: () => "/login",
}));

vi.mock("@/contexts/CartContext", () => ({
  useCart: () => ({
    setDishResolver: vi.fn(),
    setRestaurantScope: vi.fn(),
    joinSharedCart: vi.fn(),
    shared: null,
  }),
  getStoredName: () => null,
}));

vi.mock("@/components/ProfileHeader", () => ({ default: () => null }));
vi.mock("@/components/CategoryStories", () => ({
  default: (props: { activeCategory: string | null; onCategoryClick: (id: string) => void }) => {
    presentationMocks.stories(props);
    return (
      <>
        <button onClick={() => props.onCategoryClick("category-1")}>Entradas</button>
        <button onClick={() => props.onCategoryClick("populares")}>Populares</button>
      </>
    );
  },
}));
vi.mock("@/components/DishGrid", () => ({
  default: (props: { dishes: Dish[]; emptyMessage?: string; onDishClick: (index: number) => void }) => {
    presentationMocks.grid(props);
    if (props.dishes.length === 0) {
      return <div role="status">{props.emptyMessage}</div>;
    }
    return (
      <div>
        {props.dishes.map((item, index) => (
          <button key={item.id} type="button" onClick={() => props.onDishClick(index)}>
            Abrir {item.name}
          </button>
        ))}
      </div>
    );
  },
}));
vi.mock("@/components/DishFeed", () => ({
  default: (props: {
    dishes: Dish[];
    startIndex: number;
    initialDishId?: string;
    isOverlayOpen?: boolean;
    presentation?: string;
  }) => {
    presentationMocks.feed(props);
    return <div data-testid="dish-feed-open">{props.initialDishId}</div>;
  },
}));
vi.mock("@/components/menu-layouts/ClassicMenu", () => ({
  default: (props: { activeCategory: string | null; onCategoryActivate: (id: string) => void }) => {
    presentationMocks.classic(props);
    return (
      <>
        <button onClick={() => props.onCategoryActivate("category-1")}>Classic Entradas</button>
        <button onClick={() => props.onCategoryActivate("populares")}>Classic Populares</button>
      </>
    );
  },
}));
vi.mock("@/components/menu-layouts/GalleryMenu", () => ({
  default: (props: { activeCategory: string | null; onCategoryActivate: (id: string) => void }) => {
    presentationMocks.gallery(props);
    return (
      <>
        <button onClick={() => props.onCategoryActivate("category-1")}>Gallery Entradas</button>
        <button onClick={() => props.onCategoryActivate("populares")}>Gallery Populares</button>
      </>
    );
  },
}));
vi.mock("@/components/CartFloatingButton", () => ({ default: () => null }));
vi.mock("@/components/CartModal", () => ({ default: () => null }));
vi.mock("@/components/AssistantFloatingButton", () => ({
  default: ({ onClick }: { onClick: () => void }) => (
    <button type="button" onClick={onClick}>Abrir asistente mock</button>
  ),
}));
vi.mock("@/components/AssistantModal", () => ({
  default: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? (
      <div data-testid="assistant-modal-open">
        <button type="button" onClick={onClose}>Cerrar asistente mock</button>
      </div>
    ) : null,
}));
vi.mock("@/components/ReviewsModal", () => ({
  default: (props: { open: boolean; allowRestaurantSubmission?: boolean }) => {
    reviewsModalMock.onRender(props);
    return props.open ? <div data-testid="restaurant-reviews-modal" /> : null;
  },
}));

const restaurant = {
  id: "restaurant-1",
  name: "Dragón Dorado",
  username: "dragon-dorado",
  bio: "Sabores tradicionales",
  posts: 0,
  whatsappLink: "",
  whatsappEnabled: false,
  instagramUsername: "",
  logo: "/logo.jpg",
  menuLayout: "social",
  menuTheme: "light",
  ownerId: "owner-1",
  cuisineTemplate: "generic",
  showByRating: false,
  showRating: false,
} satisfies RestaurantInfo;

const categories = [
  { id: "category-1", name: "Entradas", image: "/category.jpg", emoji: "🥑" },
] satisfies Category[];

const dishes = [] satisfies Dish[];
const dish = {
  id: "dish-1",
  name: "Guacamole",
  description: "Con totopos",
  price: 100,
  image: "/dish.jpg",
  category: "category-1",
  rating: 4.5,
  likes: 2,
  tags: [],
  showRating: true,
} satisfies Dish;

function renderView(
  isPreview = false,
  options: { menuLayout?: RestaurantInfo["menuLayout"]; dishes?: Dish[]; route?: string } = {},
) {
  return render(
    <MemoryRouter initialEntries={[options.route ?? "/r/dragon-dorado"]}>
      <RestaurantView
        restaurant={{ ...restaurant, menuLayout: options.menuLayout ?? restaurant.menuLayout }}
        categories={categories}
        dishes={options.dishes ?? dishes}
        isPreview={isPreview}
      />
    </MemoryRouter>,
  );
}

describe("RestaurantView analytics boundary", () => {
  beforeEach(() => {
    trackEventMock.mockReset();
    presentationMocks.classic.mockReset();
    presentationMocks.gallery.mockReset();
    presentationMocks.feed.mockReset();
    presentationMocks.stories.mockReset();
    presentationMocks.grid.mockReset();
  });

  it("keeps Social on its existing category experience and starts at Populares", () => {
    renderView();

    expect(presentationMocks.stories).toHaveBeenCalledWith(expect.objectContaining({ activeCategory: "populares" }));
    expect(presentationMocks.classic).not.toHaveBeenCalled();
    expect(presentationMocks.gallery).not.toHaveBeenCalled();
  });

  it("applies the selected dark theme to the public menu root", () => {
    const { container } = render(
      <MemoryRouter>
        <RestaurantView
          restaurant={{ ...restaurant, menuTheme: "dark" }}
          categories={categories}
          dishes={dishes}
        />
      </MemoryRouter>,
    );

    const themedRoot = container.querySelector("[data-menu-theme='dark']");
    expect(themedRoot).toBeInTheDocument();
    expect(themedRoot).toHaveStyle({
      "--background": "222 30% 10%",
      "--foreground": "210 25% 96%",
    });
  });

  it("does not track category views in preview", () => {
    renderView(true);

    fireEvent.click(screen.getByRole("button", { name: "Entradas" }));

    expect(trackEventMock).not.toHaveBeenCalled();
  });

  it("tracks category views for the normal public menu", () => {
    renderView();

    fireEvent.click(screen.getByRole("button", { name: "Entradas" }));

    expect(trackEventMock).toHaveBeenCalledWith({
      restaurantId: "restaurant-1",
      eventType: "category_view",
      categoryId: "category-1",
      isPreview: false,
    });
  });

  it("routes Classic and Gallery with all categories initially selected and tracks only activated categories", () => {
    const { rerender } = renderView(false, { menuLayout: "classic" });

    expect(presentationMocks.classic).toHaveBeenCalledWith(expect.objectContaining({ activeCategory: null }));
    expect(presentationMocks.stories).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Classic Populares" }));
    expect(trackEventMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Classic Entradas" }));
    expect(trackEventMock).toHaveBeenCalledWith(expect.objectContaining({ eventType: "category_view", categoryId: "category-1" }));

    rerender(
      <MemoryRouter>
        <RestaurantView restaurant={{ ...restaurant, menuLayout: "gallery" }} categories={categories} dishes={dishes} />
      </MemoryRouter>,
    );
    expect(presentationMocks.gallery).toHaveBeenCalledWith(expect.objectContaining({ activeCategory: null }));
  });

  it("does not count dish cards as intentional dish views", () => {
    renderView();

    expect(trackEventMock).not.toHaveBeenCalled();
  });

  it("opens a valid deep link in the selected presentation with only that dish", () => {
    renderView(false, {
      menuLayout: "classic",
      dishes: [dish],
      route: "/r/dragon-dorado?dish=dish-1",
    });

    expect(presentationMocks.feed).toHaveBeenCalledWith(expect.objectContaining({
      dishes: [dish],
      startIndex: 0,
      presentation: "classic",
    }));
  });

  it("does not open an invalid deep link", () => {
    renderView(false, {
      menuLayout: "gallery",
      dishes: [dish],
      route: "/r/dragon-dorado?dish=belongs-to-another-menu",
    });

    expect(presentationMocks.feed).not.toHaveBeenCalled();
  });

  it("does not expose restaurant review submission in preview", () => {
    render(
      <MemoryRouter>
        <RestaurantView
          restaurant={{ ...restaurant, showRating: true }}
          categories={categories}
          dishes={[dish]}
          isPreview
        />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("button", { name: "Ver reseñas del restaurante" })).not.toBeInTheDocument();
  });

  it("keeps restaurant review access when the aggregate rating is hidden", () => {
    render(
      <MemoryRouter>
        <RestaurantView
          restaurant={{ ...restaurant, showRating: false, allowReviews: false }}
          categories={categories}
          dishes={[dish]}
        />
      </MemoryRouter>,
    );

    expect(screen.queryByText("4.5")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver reseñas del restaurante" }));
    expect(screen.getByTestId("restaurant-reviews-modal")).toBeInTheDocument();
    expect(reviewsModalMock.onRender).toHaveBeenLastCalledWith(expect.objectContaining({
      open: true,
      allowRestaurantSubmission: false,
    }));
  });

  it("toggles Populares off on a second tap in Classic and Gallery layouts", () => {
    renderView(false, { menuLayout: "classic" });

    fireEvent.click(screen.getByRole("button", { name: "Classic Populares" }));
    expect(presentationMocks.classic).toHaveBeenLastCalledWith(expect.objectContaining({ activeCategory: "populares" }));

    fireEvent.click(screen.getByRole("button", { name: "Classic Populares" }));
    expect(presentationMocks.classic).toHaveBeenLastCalledWith(expect.objectContaining({ activeCategory: null }));
  });

  it("exposes accessible labels on Social view tabs and search clear control", () => {
    renderView(false, { menuLayout: "social", dishes: [dish] });

    const allTab = screen.getByRole("tab", { name: "Todos los platillos" });
    const featuredTab = screen.getByRole("tab", { name: "Platillos destacados" });
    expect(allTab).toHaveAttribute("aria-selected", "true");
    expect(featuredTab).toHaveAttribute("aria-selected", "false");

    fireEvent.click(featuredTab);
    expect(featuredTab).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    const searchInput = screen.getByRole("textbox", { name: "Buscar en todos los platillos" });
    fireEvent.change(searchInput, { target: { value: "guac" } });
    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(searchInput).toHaveValue("");
  });

  it("matches search across description and tags in Social and provides contextual empty messages", () => {
    const taggedDish: Dish = { ...dish, description: "Aguacate fresco con totopos", tags: ["Vegano"] };
    renderView(false, { menuLayout: "social", dishes: [taggedDish] });

    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    const searchInput = screen.getByRole("textbox", { name: "Buscar en todos los platillos" });

    fireEvent.change(searchInput, { target: { value: "totopos" } });
    expect(presentationMocks.grid).toHaveBeenLastCalledWith(
      expect.objectContaining({ dishes: [taggedDish] }),
    );

    fireEvent.change(searchInput, { target: { value: "vegano" } });
    expect(presentationMocks.grid).toHaveBeenLastCalledWith(
      expect.objectContaining({ dishes: [taggedDish] }),
    );

    fireEvent.change(searchInput, { target: { value: "inexistente" } });
    expect(screen.getByRole("status")).toHaveTextContent("No encontramos platillos con esa búsqueda.");

    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    fireEvent.click(screen.getByRole("tab", { name: "Platillos destacados" }));
    expect(screen.getByRole("status")).toHaveTextContent("No hay platillos destacados en esta selección");
  });

  it("preserves the selected dish identity in Social when rating order changes after a refresh and closes safely if the dish disappears (A03.1)", () => {
    const dishA: Dish = { ...dish, id: "dish-a", name: "Pollo Kung Pao", rating: 4.8 };
    const dishB: Dish = { ...dish, id: "dish-b", name: "Dumplings", rating: 4.2, isFeatured: true };

    const { rerender } = render(
      <MemoryRouter initialEntries={["/r/dragon-dorado"]}>
        <RestaurantView
          restaurant={{ ...restaurant, showByRating: true }}
          categories={categories}
          dishes={[dishA, dishB]}
        />
      </MemoryRouter>,
    );

    // Open Dumplings from Featured tab
    fireEvent.click(screen.getByRole("tab", { name: "Platillos destacados" }));
    fireEvent.click(screen.getByRole("button", { name: "Abrir Dumplings" }));

    expect(screen.getByTestId("dish-feed-open")).toHaveTextContent("dish-b");
    expect(presentationMocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ initialDishId: "dish-b", startIndex: 1 }),
    );

    // After a review, Dumplings rises above Pollo Kung Pao in rating order
    rerender(
      <MemoryRouter initialEntries={["/r/dragon-dorado"]}>
        <RestaurantView
          restaurant={{ ...restaurant, showByRating: true }}
          categories={categories}
          dishes={[dishA, { ...dishB, rating: 5.0 }]}
        />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("dish-feed-open")).toHaveTextContent("dish-b");
    expect(presentationMocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ initialDishId: "dish-b", startIndex: 0 }),
    );

    // If Dumplings is no longer publicly available, the feed closes safely instead of jumping to dish-a
    rerender(
      <MemoryRouter initialEntries={["/r/dragon-dorado"]}>
        <RestaurantView
          restaurant={{ ...restaurant, showByRating: true }}
          categories={categories}
          dishes={[dishA]}
        />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId("dish-feed-open")).not.toBeInTheDocument();
  });

  it("forwards AssistantModal open state as isOverlayOpen to DishFeed (A01)", () => {
    renderView(false, { menuLayout: "social", dishes: [dish] });

    fireEvent.click(screen.getByRole("button", { name: "Abrir Guacamole" }));
    expect(presentationMocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ isOverlayOpen: false }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Abrir asistente mock" }));
    expect(presentationMocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ isOverlayOpen: true }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Cerrar asistente mock" }));
    expect(presentationMocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ isOverlayOpen: false }),
    );
  });
});
