import useTelegramCartSummary from "./useTelegramCartSummary";

// Presentation only: the Shop's existing bootstrap establishes the binding.
// Never use a cached localStorage user or a guest cart to supply this count.
export default function useTelegramCartCount() {
  return useTelegramCartSummary()?.count ?? null;
}
