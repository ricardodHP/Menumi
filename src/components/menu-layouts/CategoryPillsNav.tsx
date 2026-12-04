import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface CategoryPillItem {
  id: string;
  label: string;
}

interface CategoryPillsNavProps {
  ariaLabel: string;
  items: CategoryPillItem[];
  activeCategory: string | null;
  onActivate: (categoryId: string) => void;
}

export default function CategoryPillsNav({
  ariaLabel,
  items,
  activeCategory,
  onActivate,
}: CategoryPillsNavProps) {
  const scrollRef = useRef<HTMLElement>(null);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;

    const update = () => {
      const overflow = element.scrollWidth > element.clientWidth + 4;
      setHasOverflow(overflow);
      setAtStart(element.scrollLeft <= 4);
      setAtEnd(element.scrollLeft + element.clientWidth >= element.scrollWidth - 4);
    };

    update();
    element.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      element.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [items.length]);

  const scrollByStep = (direction: -1 | 1) => {
    const element = scrollRef.current;
    if (!element) return;
    const step = Math.max(160, Math.round(element.clientWidth * 0.65));
    element.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  const showHintRight = hasOverflow && !atEnd;
  const showHintLeft = hasOverflow && !atStart;

  return (
    <div className="relative">
      <nav
        ref={scrollRef}
        aria-label={ariaLabel}
        className="flex gap-2 overflow-x-auto scrollbar-hide pb-1 scroll-smooth"
      >
        {items.map((category) => (
          <button
            key={category.id}
            type="button"
            aria-pressed={activeCategory === category.id}
            onClick={() => onActivate(category.id)}
            className={`min-h-[44px] shrink-0 rounded-full border px-3.5 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
              activeCategory === category.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-muted"
            }`}
          >
            {category.label}
          </button>
        ))}
      </nav>

      {showHintRight && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 bottom-1 w-12 bg-gradient-to-l from-background via-background/85 to-transparent"
          />
          <button
            type="button"
            aria-label="Desplazar categorías a la derecha"
            onClick={() => scrollByStep(1)}
            className="absolute right-0 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <span className="rounded-full bg-foreground/80 p-1.5 text-background shadow-md">
              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
            </span>
          </button>
        </>
      )}

      {showHintLeft && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 bottom-1 w-12 bg-gradient-to-r from-background via-background/85 to-transparent"
          />
          <button
            type="button"
            aria-label="Desplazar categorías a la izquierda"
            onClick={() => scrollByStep(-1)}
            className="absolute left-0 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <span className="rounded-full bg-foreground/80 p-1.5 text-background shadow-md">
              <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" />
            </span>
          </button>
        </>
      )}
    </div>
  );
}
