export function maskRecoveryEmail(email) {
  if (typeof email !== "string") return "";
  const parts = email.trim().split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1] || /\s/.test(parts[1])) return "";
  const local = Array.from(parts[0]);
  const visible = local.length <= 2 ? 0 : Math.min(3, Math.floor(local.length / 3));
  return `${local.slice(0, visible).join("")}${"*".repeat(Math.max(3, local.length - visible))}@${parts[1]}`;
}
