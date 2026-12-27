export type EmployeeRole = "GURU" | "STAFF";
export type Greeting = "USTADZ" | "USTADZAH";
export type RoleState = { role: string; rolesTambahan: readonly string[] };
export function employeeRoles(state: RoleState): EmployeeRole[] {
  const all = [state.role, ...state.rolesTambahan];
  return (["GURU", "STAFF"] as const).filter(role => all.includes(role));
}
export function isEmployeeOnly(state: RoleState) {
  return [state.role, ...state.rolesTambahan].every(role => role === "GURU" || role === "STAFF");
}
export function parseEmployeeRoles(value: unknown): EmployeeRole[] | null {
  if (!Array.isArray(value) || !value.length || value.length > 2 ||
      !value.every(role => role === "GURU" || role === "STAFF") ||
      new Set(value).size !== value.length) return null;
  return (["GURU", "STAFF"] as const).filter(role => value.includes(role));
}
export function roleStorage(roles: EmployeeRole[]): { role: EmployeeRole; rolesTambahan: EmployeeRole[] } {
  // Legacy endpoints still check primary GURU. Keep that convention for dual accounts.
  if (roles.includes("GURU")) return { role: "GURU", rolesTambahan: roles.includes("STAFF") ? ["STAFF"] : [] };
  return { role: "STAFF", rolesTambahan: [] };
}
export function sameRoles(a: EmployeeRole[], b: EmployeeRole[]) {
  return a.length === b.length && a.every(role => b.includes(role));
}
export function parseGreeting(value: unknown): Greeting | null {
  return value === "USTADZ" || value === "USTADZAH" ? value : null;
}
