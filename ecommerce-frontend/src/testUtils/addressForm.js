import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, vi } from "vitest";
import { addressOptions, emptyAddress, locationFields } from "../utils/customerAddresses";
import { getLocationLabel } from "../data/cambodiaLocations";

beforeEach(() => {
  window.scrollTo = vi.fn();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});

export function chooseAddressLocation(codes = {}) {
  fireEvent.click(screen.getByRole("button", { name: /Address Information/ }));
  const dialog = screen.getByRole("dialog");
  let value = emptyAddress();
  for (const [index, field] of locationFields.entries()) {
    const options = addressOptions(value)[index];
    const selected = codes[field] ? options.find(option => option.code === codes[field]) : options[0];
    fireEvent.click(within(dialog).getByRole("button", { name: getLocationLabel(selected, "EN"), exact: true }));
    value = { ...value, [field]: selected.code };
  }
  return Object.fromEntries(locationFields.map(field => [field, value[field]]));
}
