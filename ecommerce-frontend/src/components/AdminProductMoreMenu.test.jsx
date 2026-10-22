// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { StrictMode, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AdminProductMoreMenu from "./AdminProductMoreMenu";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function Example({ action }) {
  const [open, setOpen] = useState(false);
  return <AdminProductMoreMenu open={open} onToggle={() => setOpen(current => !current)} onClose={() => setOpen(false)} label="More">
    <button type="button" disabled>Unavailable</button>
    <button type="button" onClick={action}>Share</button>
    <button type="button">Delete</button>
  </AdminProductMoreMenu>;
}

it("positions above a bottom/right-edge trigger and clamps to the viewport", () => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    return this.matches("[aria-haspopup]")
      ? { top: 690, bottom: 730, right: 1100, width: 80, height: 40 }
      : { width: 250, height: 150 };
  });
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(150);
  render(<Example action={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  const menu = screen.getByRole("menu");
  expect(menu).toHaveStyle({ left: `${window.innerWidth - 258}px`, top: "536px", maxHeight: "678px" });
  expect(screen.getByRole("menuitem", { name: "Share" })).toHaveFocus();
});

it("supports keyboard dismissal and cleans up its portal/listeners in StrictMode", () => {
  const action = vi.fn();
  const view = render(<StrictMode><Example action={action} /></StrictMode>);
  const trigger = screen.getByRole("button", { name: "More" });
  fireEvent.keyDown(trigger, { key: "ArrowUp" });
  expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Home" });
  expect(screen.getByRole("menuitem", { name: "Share" })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Tab" });
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("menuitem", { name: "Share" }));
  expect(action).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  fireEvent.click(trigger);
  view.unmount();
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  fireEvent.resize(window); fireEvent.pointerDown(document.body);
});
