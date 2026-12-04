import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Dish, RestaurantInfo } from "@/data/restaurant";
import DishFeed from "./DishFeed";

const trackEventMock = vi.hoisted(() => vi.fn());
const trackDishImpressionOnceMock = vi.hoisted(() => vi.fn());
const addItemMock = vi.hoisted(() => vi.fn());
const toggleLikeMock = vi.hoisted(() => vi.fn());

class MockIntersectionObserver implements IntersectionObserver {
  readonly targets: Element[] = [];
  readonly root: Element | Document | null;
  readonly rootMargin: string;
  readonly thresholds: ReadonlyArray<number>;
  disconnected = false;

  constructor(
    private readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    this.root = options?.root ?? null;
    this.rootMargin = options?.rootMargin ?? "0px";
    const threshold = options?.threshold ?? 0;
    this.thresholds = Array.isArray(threshold) ? threshold : [threshold];
    intersectionObservers.push(this);
  }

  observe(target: Element) {
    this.targets.push(target);
  }

  disconnect() {
    this.disconnected = true;
  }

  unobserve(target: Element) {
    const index = this.targets.indexOf(target);
    if (index >= 0) this.targets.splice(index, 1);
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  trigger(target: Element, intersectionRatio: number) {
    const rect = target.getBoundingClientRect();
    const entry = {
      target,
      isIntersecting: intersectionRatio > 0,
      intersectionRatio,
      boundingClientRect: rect,
      intersectionRect: rect,
      rootBounds: null,
      time: 0,
    } satisfies IntersectionObserverEntry;
    this.callback([entry], this as unknown as IntersectionObserver);
  }
}

const intersectionObservers: MockIntersectionObserver[] = [];

vi.mock("@/lib/analytics", () => ({
  trackEvent: trackEventMock,
  trackDishImpressionOnce: trackDishImpressionOnceMock,
}));

vi.mock("@/contexts/CartContext", () => ({
  useCart: () => ({ items: [], addItem: addItemMock }),
}));

vi.mock("@/contexts/LikesContext", () => ({
  useLikes: () => ({ toggleLike: toggleLikeMock, isLiked: () => false }),
}));

vi.mock("@/components/ReviewsModal", () => ({
  default: ({ open, onClose }: { open: boolean; onClose: () => void }) => (
    open ? (
      <div role="dialog">
        Reviews
        <button type="button" onClick={onClose}>Cerrar reseñas</button>
      </div>
    ) : null
  ),
}));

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

const restaurant = {
  id: "restaurant-1",
  name: "Dragón Dorado",
  username: "dragon-dorado",
  bio: "Sabores tradicionales",
  posts: 1,
  whatsappLink: "",
  whatsappEnabled: false,
  instagramUsername: "",
  logo: "/logo.jpg",
  menuLayout: "social",
  menuTheme: "light",
  ownerId: null,
  cuisineTemplate: "generic",
  showByRating: false,
  showRating: true,
} satisfies RestaurantInfo;

describe("DishFeed analytics boundary", () => {
  beforeEach(() => {
    trackEventMock.mockReset();
    trackDishImpressionOnceMock.mockReset();
    addItemMock.mockReset();
    toggleLikeMock.mockReset();
    HTMLElement.prototype.scrollIntoView = vi.fn();
    intersectionObservers.length = 0;
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
  });

  afterEach(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("does not track dish views or cart additions in preview", () => {
    render(
      <DishFeed
        dishes={[dish]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
        isPreview
      />,
    );

    expect(trackEventMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));

    expect(addItemMock).toHaveBeenCalledWith(dish);
    expect(trackEventMock).not.toHaveBeenCalled();
  });

  it("does not persist likes or open review submission in preview", () => {
    render(
      <DishFeed
        dishes={[dish]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
        isPreview
      />,
    );

    const likeButton = screen.getByRole("button", { name: "Me gusta" });
    const reviewButton = screen.getByRole("button", { name: "Ver comentarios" });

    expect(likeButton).toBeDisabled();
    expect(reviewButton).toBeDisabled();
    fireEvent.click(likeButton);
    fireEvent.click(reviewButton);

    expect(toggleLikeMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("tracks an intentionally opened dish and one selection add", () => {
    render(
      <DishFeed
        dishes={[dish]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
      />,
    );

    expect(trackEventMock).toHaveBeenCalledWith({
      restaurantId: "restaurant-1",
      eventType: "dish_view",
      dishId: "dish-1",
      categoryId: "category-1",
      isPreview: false,
    });

    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));

    expect(trackEventMock).toHaveBeenCalledWith({
      restaurantId: "restaurant-1",
      eventType: "selection_add",
      dishId: "dish-1",
      categoryId: "category-1",
      isPreview: false,
    });
  });

  it("tracks another social-feed dish after its details stay at least half visible for three seconds", () => {
    vi.useFakeTimers();
    render(
      <DishFeed
        dishes={[dish, { ...dish, id: "dish-2", name: "Tacos" }]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
      />,
    );

    const target = document.querySelector<HTMLElement>('[data-dish-exposure="dish-2"]');
    const observer = intersectionObservers[0];
    expect(target).not.toBeNull();
    expect(observer.targets).toContain(target);
    observer.trigger(target!, 0.5);

    vi.advanceTimersByTime(2999);
    expect(trackDishImpressionOnceMock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(trackDishImpressionOnceMock).toHaveBeenCalledWith({
      restaurantId: "restaurant-1",
      dishId: "dish-2",
      categoryId: "category-1",
      isPreview: false,
    });
    expect(trackEventMock).not.toHaveBeenCalledWith(expect.objectContaining({
      eventType: "dish_view",
      dishId: "dish-2",
    }));
  });

  it("resets the three-second exposure timer when the dish details leave the threshold", () => {
    vi.useFakeTimers();
    render(
      <DishFeed
        dishes={[dish, { ...dish, id: "dish-2", name: "Tacos" }]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
      />,
    );

    const target = document.querySelector<HTMLElement>('[data-dish-exposure="dish-2"]')!;
    const observer = intersectionObservers[0];
    observer.trigger(target, 0.5);
    vi.advanceTimersByTime(1500);
    observer.trigger(target, 0.49);
    vi.advanceTimersByTime(3000);

    expect(trackDishImpressionOnceMock).not.toHaveBeenCalled();
  });

  it("does not create exposure tracking outside the Social layout", () => {
    render(
      <DishFeed
        dishes={[dish]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
        presentation="gallery"
      />,
    );

    expect(intersectionObservers).toHaveLength(0);
    expect(trackDishImpressionOnceMock).not.toHaveBeenCalled();
  });

  it("keeps the shared detail actions in Carta clásica without inventing a photo", () => {
    render(
      <DishFeed
        dishes={[dish]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
        presentation="classic"
      />,
    );

    expect(document.querySelector('[data-menu-presentation="classic"]')).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Guacamole" })).not.toBeInTheDocument();
    expect(screen.getByText("$100.00 MXN")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Me gusta" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver comentarios" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(addItemMock).toHaveBeenCalledWith(dish);
    expect(trackEventMock).toHaveBeenCalledWith(expect.objectContaining({ eventType: "selection_add" }));
  });

  it.each(["classic", "gallery"] as const)("tracks an intentionally opened %s detail once", (presentation) => {
    render(
      <DishFeed
        dishes={[dish]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
        presentation={presentation}
      />,
    );

    expect(trackEventMock).toHaveBeenCalledTimes(1);
    expect(trackEventMock).toHaveBeenCalledWith({
      restaurantId: "restaurant-1",
      eventType: "dish_view",
      dishId: "dish-1",
      categoryId: "category-1",
      isPreview: false,
    });
  });

  it("uses a neutral gallery placeholder without a real photo and shows real photos when present", () => {
    const { unmount } = render(
      <DishFeed
        dishes={[dish]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
        presentation="gallery"
      />,
    );

    expect(screen.getAllByText("Guacamole")).toHaveLength(2);
    expect(screen.queryByRole("img", { name: "Guacamole" })).not.toBeInTheDocument();
    unmount();

    render(
      <DishFeed
        dishes={[{ ...dish, hasRealImage: true }]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
        presentation="gallery"
      />,
    );
    expect(screen.getByRole("img", { name: "Guacamole" })).toHaveAttribute("src", "/dish.jpg");
  });

  it("preserves the existing Social fallback image by default and formats prices consistently", () => {
    render(
      <DishFeed
        dishes={[dish, { ...dish, id: "dish-2", name: "Tacos", image: "/tacos.jpg" }]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
      />,
    );

    expect(document.querySelector('[data-menu-presentation="social"]')).toBeInTheDocument();
    const firstImg = screen.getByRole("img", { name: "Guacamole" });
    const secondImg = screen.getByRole("img", { name: "Tacos" });
    expect(firstImg).toHaveAttribute("src", "/dish.jpg");
    expect(firstImg).toHaveAttribute("loading", "eager");
    expect(secondImg).toHaveAttribute("loading", "lazy");
    expect(screen.getAllByText("$100.00 MXN")).toHaveLength(2);

    fireEvent.error(firstImg);
    expect(screen.queryByRole("img", { name: "Guacamole" })).not.toBeInTheDocument();
  });

  it("keeps an unavailable dish visible but blocks adding it to Mi pedido", () => {
    const unavailableDish = { ...dish, isAvailable: false };
    render(<DishFeed dishes={[unavailableDish]} startIndex={0} restaurant={restaurant} onClose={vi.fn()} />);

    const addButton = screen.getByRole("button", { name: "Agotado" });
    expect(addButton).toBeDisabled();
    expect(addButton).toHaveClass("bg-muted", "text-muted-foreground", "cursor-not-allowed");
    expect(addButton).not.toHaveClass("bg-primary");
    fireEvent.click(addButton);
    expect(addItemMock).not.toHaveBeenCalled();
    expect(trackEventMock).not.toHaveBeenCalledWith(expect.objectContaining({ eventType: "selection_add" }));
  });

  it("hides rating display without disabling dish reviews", () => {
    render(<DishFeed dishes={[{ ...dish, showRating: false }]} startIndex={0} restaurant={restaurant} onClose={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "Ver y dejar reseñas" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver comentarios" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("scrolls directly to the selected dish card when startIndex is greater than zero", () => {
    const secondDish: Dish = { ...dish, id: "dish-2", name: "Tacos al pastor" };
    const scrollIntoViewSpy = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoViewSpy;

    render(
      <DishFeed
        dishes={[dish, secondDish]}
        startIndex={1}
        restaurant={restaurant}
        onClose={vi.fn()}
      />,
    );

    const secondCard = document.querySelector<HTMLElement>('[data-dish-card="dish-2"]');
    expect(secondCard).not.toBeNull();
    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1);
    expect(scrollIntoViewSpy.mock.instances[0]).toBe(secondCard);
    expect(scrollIntoViewSpy).toHaveBeenCalledWith({ behavior: "instant", block: "start" });
    expect(trackEventMock).toHaveBeenCalledWith({
      restaurantId: "restaurant-1",
      eventType: "dish_view",
      dishId: "dish-2",
      categoryId: "category-1",
      isPreview: false,
    });
  });

  it("cancels exposure timers when the tab becomes hidden and restarts a full 3s window on return", () => {
    vi.useFakeTimers();
    render(
      <DishFeed
        dishes={[dish, { ...dish, id: "dish-2", name: "Tacos" }]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
      />,
    );

    const target = document.querySelector<HTMLElement>('[data-dish-exposure="dish-2"]')!;
    const observer = intersectionObservers[0];
    observer.trigger(target, 0.6);
    vi.advanceTimersByTime(2000);

    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    fireEvent(document, new Event("visibilitychange"));
    vi.advanceTimersByTime(5000);
    expect(trackDishImpressionOnceMock).not.toHaveBeenCalled();

    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    fireEvent(document, new Event("visibilitychange"));
    vi.advanceTimersByTime(2999);
    expect(trackDishImpressionOnceMock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(trackDishImpressionOnceMock).toHaveBeenCalledTimes(1);
    expect(trackDishImpressionOnceMock).toHaveBeenCalledWith({
      restaurantId: "restaurant-1",
      dishId: "dish-2",
      categoryId: "category-1",
      isPreview: false,
    });
  });

  it("pauses exposure tracking while the image lightbox or reviews modal is open", () => {
    vi.useFakeTimers();
    render(
      <DishFeed
        dishes={[dish]}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
      />,
    );

    const target = document.querySelector<HTMLElement>('[data-dish-exposure="dish-1"]')!;
    intersectionObservers[0].trigger(target, 0.8);
    vi.advanceTimersByTime(1500);

    // Open reviews modal
    fireEvent.click(screen.getByRole("button", { name: "Ver comentarios" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(intersectionObservers[0].disconnected).toBe(true);
    vi.advanceTimersByTime(4000);
    expect(trackDishImpressionOnceMock).not.toHaveBeenCalled();

    // Close reviews modal -> new observer resumes cleanly
    fireEvent.click(screen.getByRole("button", { name: "Cerrar reseñas" }));
    expect(intersectionObservers).toHaveLength(2);
    intersectionObservers[1].trigger(target, 0.8);
    vi.advanceTimersByTime(1500);

    // Open lightbox via single tap (280ms delay)
    fireEvent.click(screen.getByRole("img", { name: "Guacamole" }));
    act(() => {
      vi.advanceTimersByTime(280);
    });
    expect(screen.getByRole("button", { name: "Cerrar imagen" })).toBeInTheDocument();
    expect(intersectionObservers[1].disconnected).toBe(true);
    vi.advanceTimersByTime(4000);
    expect(trackDishImpressionOnceMock).not.toHaveBeenCalled();

    // Close lightbox -> requires a fresh 3s window
    fireEvent.click(screen.getByRole("button", { name: "Cerrar imagen" }));
    expect(intersectionObservers).toHaveLength(3);
    intersectionObservers[2].trigger(target, 0.8);
    vi.advanceTimersByTime(2999);
    expect(trackDishImpressionOnceMock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(trackDishImpressionOnceMock).toHaveBeenCalledTimes(1);
  });

  it("does not reset active exposure timers when dishes re-render with a new array reference for the same IDs", () => {
    vi.useFakeTimers();
    const dishesInitial: Dish[] = [dish, { ...dish, id: "dish-2", name: "Tacos" }];
    const { rerender } = render(
      <DishFeed
        dishes={dishesInitial}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
      />,
    );

    const target = document.querySelector<HTMLElement>('[data-dish-exposure="dish-2"]')!;
    intersectionObservers[0].trigger(target, 0.7);
    vi.advanceTimersByTime(1500);

    rerender(
      <DishFeed
        dishes={dishesInitial.map((item) => ({ ...item }))}
        startIndex={0}
        restaurant={restaurant}
        onClose={vi.fn()}
      />,
    );

    expect(intersectionObservers).toHaveLength(1);
    expect(intersectionObservers[0].disconnected).toBe(false);
    vi.advanceTimersByTime(1500);
    expect(trackDishImpressionOnceMock).toHaveBeenCalledTimes(1);
    expect(trackDishImpressionOnceMock).toHaveBeenCalledWith({
      restaurantId: "restaurant-1",
      dishId: "dish-2",
      categoryId: "category-1",
      isPreview: false,
    });
  });

  it("cleans up pending tap timers on unmount and closes cleanly on browser back without extra history.back()", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    window.history.replaceState({ idx: 2, key: "menu-entry" }, "");
    const pushStateSpy = vi.spyOn(window.history, "pushState");
    const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});

    const { unmount } = render(
      <DishFeed
        dishes={[dish]}
        startIndex={0}
        restaurant={restaurant}
        onClose={onClose}
      />,
    );

    expect(pushStateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ idx: 2, key: "menu-entry", dishFeed: true, dishFeedToken: expect.any(String) }),
      "",
    );

    // Trigger pending single-tap timer before closing
    fireEvent.click(screen.getByRole("img", { name: "Guacamole" }));

    // Simulate browser back: history returns to previous state and fires popstate
    window.history.replaceState({ idx: 2, key: "menu-entry" }, "");
    fireEvent(window, new PopStateEvent("popstate"));

    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    expect(backSpy).not.toHaveBeenCalled();

    // Advance timers to verify cleared tap timer causes no side effects
    act(() => {
      vi.advanceTimersByTime(1000);
    });
  });
});
