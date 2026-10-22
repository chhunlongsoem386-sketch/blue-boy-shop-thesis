// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import { confirmToast } from "../utils/notify";
import AdminUsers from "./AdminUsers";
import ProtectedRoute from "../components/ProtectedRoute";
import langData from "../lang";
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), defaults: { headers: { common: {} } } } }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/notify", () => ({ confirmToast: vi.fn() }));
vi.mock("../utils/sounds", () => ({ playError: vi.fn(), playSuccess: vi.fn() }));
let users;
const t = langData.EN;
const start = (lang = "EN") => render(<AdminUsers lang={lang} />);
const table = async () => {
  await waitFor(() => expect(screen.getByRole("table")).toHaveTextContent("Alice Admin"));
  return screen.getByRole("table");
};
const userRow = (name) => within(screen.getByRole("table")).getByText(name).closest("tr");
const edit = (name = "Sam Staff") => fireEvent.click(within(userRow(name)).getByRole("button", { name: t.edit }));
const more = (name = "Sam Staff") => fireEvent.click(within(userRow(name)).getByRole("button", { name: t.productActionsMore }));
const fill = (dialog, label, value) => fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
beforeEach(() => {
  users = [
    { id: 1, name: "Alice Admin", email: "alice@example.test", role: "admin" },
    { id: 2, name: "Bob Admin", email: "bob@example.test", role: "admin" },
    { id: 3, name: "Sam Staff", email: "sam.long.address@example.test", role: "staff" },
    ...[4, 5, 6, 7].map(id => ({ id, name: `Staff ${id}`, email: `staff${id}@example.test`, role: "staff" })),
    { id: 8, name: "Customer Hidden", email: "customer@example.test", role: "customer" },
  ];
  users = users.map(u => ({ ...u, is_active: true }));
  localStorage.setItem("user", JSON.stringify(users[0]));
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: vi.fn(function () { this.setAttribute("open", ""); }) });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: vi.fn(function () { this.removeAttribute("open"); }) });
  axios.get.mockImplementation(async url => ({ data: url === "/users" ? users.map(user => ({ ...user })) : url === "/me" ? users[0] : { total_users: 100 } }));
  axios.post.mockResolvedValue({ data: {} });
  axios.put.mockImplementation(async (url, data) => {
    if (url.endsWith("/role")) users = users.map(u => u.id === Number(url.split("/")[2]) ? { ...u, role: data.role } : u);
    if (/\/(deactivate|reactivate)$/.test(url)) users = users.map(u => u.id === Number(url.split("/")[2]) ? { ...u, is_active: url.endsWith("/reactivate") } : u);
    return { data: {} };
  });
  axios.delete.mockResolvedValue({ data: {} });
  confirmToast.mockResolvedValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); localStorage.clear(); });

it.each(["EN", "KH", "CN"])("shows compact counts, filters and badge-only rows in %s", async lang => {
  const tx = langData[lang]; start(lang); const list = await table();
  expect(screen.getByRole("heading", { name: tx.usersStaffAccounts })).toBeInTheDocument();
  expect(screen.queryByText(tx.businessWorkspace)).toBeNull();
  expect(screen.queryByText(tx.usersStaffDescription)).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.querySelector('input[name="password"]')).toBeNull();
  expect(screen.getByRole("button", { name: `${tx.usersStaffAccounts} 7` })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: `${tx.adminUsersAdmins} 2` })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: `${tx.staff} 5` })).toBeInTheDocument();
  expect(within(list).queryByRole("columnheader", { name: tx.id })).toBeNull();
  expect(within(list).getAllByRole("columnheader")).toHaveLength(5);
  expect(within(list).queryByRole("combobox")).toBeNull();
  expect(list.querySelectorAll(".admin-users-role-badge")).toHaveLength(5);
  expect(list).not.toHaveTextContent("Customer Hidden");
  expect(within(list).getByText("sam.long.address@example.test")).toHaveAttribute("title", "sam.long.address@example.test");
  fireEvent.click(screen.getByRole("button", { name: tx.addUser }));
  const dialog = screen.getByRole("dialog", { name: tx.adminUsersAddTitle });
  expect(within(dialog).getAllByRole("option").map(option => option.value)).toEqual(["staff", "admin"]);
  fireEvent.click(within(dialog).getByRole("button", { name: tx.cancel }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("preserves name/email search, role/card filters and pagination", async () => {
  start(); await table();
  fireEvent.click(screen.getByRole("button", { name: t.next }));
  expect(screen.getByRole("table")).toHaveTextContent("Staff 6");
  fireEvent.change(screen.getByLabelText(t.adminUsersSearch), { target: { value: "sam.long" } });
  expect(screen.getByRole("table")).toHaveTextContent("Sam Staff");
  expect(screen.getByRole("button", { name: t.previous })).toBeDisabled();
  fireEvent.change(screen.getByLabelText(t.adminUsersSearch), { target: { value: "Alice" } });
  expect(screen.getByRole("table")).toHaveTextContent("Alice Admin");
  fireEvent.change(screen.getByLabelText(t.role), { target: { value: "staff" } });
  expect(within(screen.getByRole("table")).getByText(t.noUsersFound)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(t.adminUsersSearch), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: `${t.adminUsersAdmins} 2` }));
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(3);
  expect(axios.put).not.toHaveBeenCalled();
});

it("submits the unchanged create payload, clears fields on success and keeps validation", async () => {
  start(); await table(); fireEvent.click(screen.getByRole("button", { name: t.addUser }));
  const dialog = screen.getByRole("dialog");
  expect(dialog.querySelector("form").checkValidity()).toBe(false);
  fill(dialog, t.name, "New Staff"); fill(dialog, t.email, "new@example.test"); fill(dialog, t.password, "test-password");
  expect(within(dialog).getByLabelText(t.password)).toHaveAttribute("type", "password");
  expect(dialog.querySelector("form").checkValidity()).toBe(true);
  fireEvent.submit(dialog.querySelector("form"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(axios.post).toHaveBeenCalledExactlyOnceWith("/users", { name: "New Staff", email: "new@example.test", password: "test-password", role: "staff" });
  fireEvent.click(screen.getByRole("button", { name: t.addUser }));
  expect(within(screen.getByRole("dialog")).getByLabelText(t.password)).toHaveValue("");
});

it("keeps the create dialog open and shows existing server validation errors", async () => {
  axios.post.mockRejectedValueOnce({ response: { data: { errors: { email: ["Email already registered"] } } } });
  start(); await table(); fireEvent.click(screen.getByRole("button", { name: t.addUser }));
  const dialog = screen.getByRole("dialog");
  fireEvent.submit(dialog.querySelector("form"));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Email already registered");
  expect(toast.error).toHaveBeenCalledWith("Email already registered");
});

it("preserves separate name/email save and immediate role endpoint inside Edit", async () => {
  start(); await table(); edit(); const dialog = screen.getByRole("dialog", { name: t.editUser });
  expect(within(dialog).getByText(t.adminUsersRoleImmediate)).toBeInTheDocument();
  fill(dialog, t.role, "admin");
  await waitFor(() => expect(within(dialog).getByLabelText(t.role)).toHaveValue("admin"));
  expect(axios.put).toHaveBeenCalledWith("/users/3/role", { role: "admin" });
  fill(dialog, t.name, "Sam Updated"); fill(dialog, t.email, "updated@example.test");
  fireEvent.submit(dialog.querySelector("form"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(axios.put).toHaveBeenLastCalledWith("/users/3", { name: "Sam Updated", email: "updated@example.test" });
});

it.each(["self", "last admin"])("preserves %s role/deactivation protections", async protection => {
  if (protection === "last admin") { users = users.filter(u => u.id !== 2); localStorage.setItem("user", JSON.stringify({ id: 99, role: "admin" })); }
  start(); await table(); edit("Alice Admin");
  expect(within(screen.getByRole("dialog")).getByLabelText(t.role)).toBeDisabled();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.cancel }));
  more("Alice Admin"); expect(screen.getByRole("menuitem", { name: t.adminUserState.deactivate })).toBeDisabled();
  fireEvent.click(screen.getByRole("menuitem", { name: t.adminUserState.deactivate }));
  expect(confirmToast).not.toHaveBeenCalled(); expect(axios.delete).not.toHaveBeenCalled(); expect(axios.put).not.toHaveBeenCalled();
});

it("opens only one More menu, dismisses outside/Escape and supports keyboard actions", async () => {
  start(); await table(); more();
  expect(screen.getAllByRole("menu")).toHaveLength(1);
  expect(screen.getByRole("menuitem", { name: t.resetPassword })).toHaveFocus();
  more("Bob Admin"); expect(screen.getAllByRole("menu")).toHaveLength(1);
  expect(within(userRow("Sam Staff")).getByRole("button", { name: t.productActionsMore })).toHaveAttribute("aria-expanded", "false");
  fireEvent.keyDown(screen.getByRole("menu"), { key: "End" });
  expect(screen.getByRole("menuitem", { name: t.adminUserState.deactivate })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
  more(); fireEvent.pointerDown(document.body); expect(screen.queryByRole("menu")).toBeNull();
});

it("opens the unchanged reset workflow from More and identifies the selected user", async () => {
  start(); await table(); more(); fireEvent.click(screen.getByRole("menuitem", { name: t.resetPassword }));
  expect(screen.queryByRole("menu")).toBeNull();
  const dialog = screen.getByRole("dialog", { name: t.resetPassword });
  expect(dialog).toHaveTextContent("Sam Staff"); expect(dialog).toHaveTextContent("sam.long.address@example.test");
  fill(dialog, t.newPassword, "new-test-password"); fill(dialog, t.confirmPassword, "new-test-password");
  expect(within(dialog).getByLabelText(t.newPassword)).toHaveAttribute("type", "password");
  fireEvent.submit(dialog.querySelector("form"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(axios.put).toHaveBeenCalledExactlyOnceWith("/users/3/reset-password", { password: "new-test-password", confirm_password: "new-test-password" });
});

it("requires confirmation, deactivates without deleting and refreshes status", async () => {
  confirmToast.mockResolvedValueOnce(false);
  start(); await table(); more(); fireEvent.click(screen.getByRole("menuitem", { name: t.adminUserState.deactivate }));
  await waitFor(() => expect(confirmToast).toHaveBeenCalled());
  expect(axios.put).not.toHaveBeenCalled();
  more(); fireEvent.click(screen.getByRole("menuitem", { name: t.adminUserState.deactivate }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledExactlyOnceWith("/users/3/deactivate"));
  expect(confirmToast).toHaveBeenCalledWith(t.adminUserState.deactivateConfirm, { confirmText: t.adminUserState.deactivate, cancelText: t.cancel });
  await waitFor(() => expect(userRow("Sam Staff")).toHaveTextContent(t.adminUserState.inactive));
  expect(toast.success).toHaveBeenCalledWith(t.adminUserState.deactivateSuccess);
  more(); expect(screen.queryByRole("menuitem", { name: t.resetPassword })).toBeNull();
  expect(screen.queryByRole("menuitem", { name: t.delete })).toBeNull();
  expect(axios.delete).not.toHaveBeenCalled();
});

it.each(["EN", "KH", "CN"])("filters account status and reactivates with localized confirmation in %s", async lang => {
  users[2].is_active = false;
  const tx = langData[lang];
  start(lang); await table();
  fireEvent.change(screen.getByLabelText(tx.adminUserState.filter), { target: { value: "inactive" } });
  expect(screen.getByRole("table")).toHaveTextContent("Sam Staff");
  expect(screen.getByRole("table")).not.toHaveTextContent("Alice Admin");
  fireEvent.click(within(userRow("Sam Staff")).getByRole("button", { name: tx.productActionsMore }));
  expect(screen.getAllByRole("menuitem")).toHaveLength(1);
  fireEvent.click(screen.getByRole("menuitem", { name: tx.adminUserState.reactivate }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledExactlyOnceWith("/users/3/reactivate"));
  expect(confirmToast).toHaveBeenCalledWith(tx.adminUserState.reactivateConfirm, { confirmText: tx.adminUserState.reactivate, cancelText: tx.cancel });
  await waitFor(() => expect(screen.getByRole("table")).toHaveTextContent(tx.noUsersFound));
  expect(toast.success).toHaveBeenCalledWith(tx.adminUserState.reactivateSuccess);
  fireEvent.change(screen.getByLabelText(tx.adminUserState.filter), { target: { value: "active" } });
  expect(screen.getByRole("table")).toHaveTextContent("Sam Staff");
  expect(axios.post).not.toHaveBeenCalled();
});

it("counts only active Admins for last-Admin UX", async () => {
  users[1].is_active = false;
  localStorage.setItem("user", JSON.stringify({ id: 99, role: "admin" }));
  start(); await table(); more("Alice Admin");
  expect(screen.getByRole("menuitem", { name: t.adminUserState.deactivate })).toBeDisabled();
});

it("blocks duplicate state requests while pending and reports safe errors", async () => {
  let reject;
  axios.put.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
  start(); await table(); more(); fireEvent.click(screen.getByRole("menuitem", { name: t.adminUserState.deactivate }));
  await waitFor(() => expect(axios.put).toHaveBeenCalledTimes(1));
  more(); expect(screen.getByRole("menuitem", { name: t.adminUserState.deactivate })).toBeDisabled();
  fireEvent.click(screen.getByRole("menuitem", { name: t.adminUserState.deactivate }));
  expect(axios.put).toHaveBeenCalledTimes(1);
  reject({ response: { status: 500, data: { message: "private internal failure" } } });
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(t.adminUserState.failed));
  expect(userRow("Sam Staff")).toHaveTextContent(t.adminUserState.active);
});

it("maps authoritative last-active-Admin rejection safely", async () => {
  axios.put.mockRejectedValueOnce({ response: { status: 422, data: { code: "last_active_admin" } } });
  start(); await table(); more("Bob Admin"); fireEvent.click(screen.getByRole("menuitem", { name: t.adminUserState.deactivate }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(t.adminUserState.last_active_admin));
  expect(userRow("Bob Admin")).toHaveTextContent(t.adminUserState.active);
});

it("uses the same Edit/More actions on mobile cards", async () => {
  start(); await table();
  const card = within(document.querySelector(".admin-users-mobile-list")).getByText("Sam Staff").closest("article");
  fireEvent.click(within(card).getByRole("button", { name: t.edit }));
  expect(within(screen.getByRole("dialog")).getByLabelText(t.name)).toHaveValue("Sam Staff");
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.cancel }));
  fireEvent.click(within(card).getByRole("button", { name: t.productActionsMore }));
  expect(screen.getByRole("menuitem", { name: t.resetPassword })).toBeInTheDocument();
});

it.each(["staff", "customer", "missing"])("existing route protection blocks %s before users data loads", async role => {
  if (role !== "missing") localStorage.setItem("token", "test-token");
  axios.get.mockResolvedValue({ data: { id: 1, role } });
  render(<MemoryRouter initialEntries={["/admin/users"]}><Routes>
    <Route path="/admin/users" element={<ProtectedRoute roles={["admin"]}><AdminUsers lang="EN" /></ProtectedRoute>} />
    <Route path="*" element={<h1>Access redirected</h1>} />
  </Routes></MemoryRouter>);
  expect(await screen.findByRole("heading", { name: "Access redirected" })).toBeInTheDocument();
  expect(axios.get.mock.calls.some(([url]) => url === "/users")).toBe(false);
});
