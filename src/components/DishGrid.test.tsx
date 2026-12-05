import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Dish } from "@/data/restaurant";
import DishGrid from "./DishGrid";

const sampleDish: Dish = {
  id: "dish-1",
  name: "Guacamole",
  description: "Con totopos",
  price: 100,
  image: "/dish.jpg",
  category: "cat-1",
  rating: 4.5,
  likes: 12,
  tags: [],
  showRating: true,
};

describe("DishGrid hover overlay contrast", () => {
  it("uses an explicit dark scrim with white text instead of primary-foreground on photo hover overlays (A04)", () => {
    render(<DishGrid dishes={[sampleDish]} onDishClick={vi.fn()} />);

    const likesText = screen.getByText("❤️ 12");
    const textWrapper = likesText.parentElement!;
    const scrimOverlay = textWrapper.parentElement!;

    expect(textWrapper).toHaveClass("text-white");
    expect(textWrapper).not.toHaveClass("text-primary-foreground");
    expect(scrimOverlay).toHaveClass("group-hover:bg-black/40");
    expect(scrimOverlay).not.toHaveClass("group-hover:bg-foreground/30");
  });
});
