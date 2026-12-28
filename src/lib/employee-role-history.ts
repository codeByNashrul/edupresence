import type { RoleState } from "./employee-roles";
import { employeeRoles } from "./employee-roles";

export type RoleTransition = {
  id: number;
  tanggal: Date;
  beforeRoles: readonly string[];
  afterRoles: readonly string[];
};
export type RoleHistoryState = RoleState & {
  roleTransitions?: readonly RoleTransition[];
};
export const roleHistorySelect = {
  orderBy: { id: "asc" as const },
  select: { id: true, tanggal: true, beforeRoles: true, afterRoles: true },
};

/** Calendar-day reporting: retain both sides on a transition day; prior dates never change.
 * Authorization always uses current user roles, never this reporting helper.
 * Before the first recorded transition, use the observed previous roles (no invented history).
 */
export function rolesOnDate(user: RoleHistoryState, key: string): string[] {
  const history = user.roleTransitions ?? [];
  if (!history.length) return [user.role, ...user.rolesTambahan];
  let roles = [...history[0].beforeRoles];
  const during = new Set<string>();
  for (const event of history) {
    const day = event.tanggal.toISOString().slice(0, 10);
    if (day > key) break;
    if (day === key) {
      event.beforeRoles.forEach((r) => during.add(r));
      event.afterRoles.forEach((r) => during.add(r));
    }
    roles = [...event.afterRoles];
  }
  return during.size ? [...during] : roles;
}
export function rolesInRange(
  user: RoleHistoryState,
  from: string,
  to: string,
): string[] {
  const result = new Set(rolesOnDate(user, from));
  for (const event of user.roleTransitions ?? []) {
    const day = event.tanggal.toISOString().slice(0, 10);
    if (day >= from && day <= to)
      [...event.beforeRoles, ...event.afterRoles].forEach((r) => result.add(r));
  }
  return [...result];
}
/** Report primary role at the start of the requested range, not the live role. */
export function primaryRoleInRange(user: RoleHistoryState, from: string, to: string) {
  return rolesInRange(user, from, to).find(
    role => role === "GURU" || role === "STAFF",
  ) ?? user.role;
}
export function matchesRoleScope(
  roles: readonly string[],
  scope: "guru" | "staff" | "semua",
) {
  return scope === "guru"
    ? roles.includes("GURU")
    : scope === "staff"
      ? roles.includes("STAFF")
      : roles.some((r) => r === "GURU" || r === "STAFF");
}
export function hasGuruRole(user: RoleState) {
  return employeeRoles(user).includes("GURU");
}
