export const ROLE_ACCESS = Object.freeze({
  customer: Object.freeze(["customer"]),
  staff: Object.freeze(["staff"]),
  operations: Object.freeze(["admin", "staff"]),
  admin: Object.freeze(["admin"]),
});

export const roleHome = (role) => {
  if (role === "admin") return "/dashboard";
  if (role === "staff") return "/admin/orders";
  return "/home";
};

export const roleCanAccess = (role, roles) =>
  !roles || roles.includes(role);
