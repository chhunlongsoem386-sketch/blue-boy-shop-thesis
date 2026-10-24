import { expect, it, vi } from "vitest";
import { replaceWithDocumentNavigation } from "./googleCompletionNavigation";

it("uses location.replace with the already-resolved internal destination", () => {
  const location = { replace: vi.fn() };

  replaceWithDocumentNavigation("/home", location);

  expect(location.replace).toHaveBeenCalledOnce();
  expect(location.replace).toHaveBeenCalledWith("/home");
});
