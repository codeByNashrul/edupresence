import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "../../src/generated/prisma/client";
import { employeeRoles, isEmployeeOnly, parseEmployeeRoles, roleStorage } from "../../src/lib/employee-roles";
import { changeEmployeeRoles, ChangeError } from "../../src/lib/employee-role-service";
import { jalurAbsensi } from "../../src/lib/fakultatif/attendance-rules";
import { regularAttendanceRequired } from "../../src/lib/fakultatif/report-rules";

const staff = { id: "staff", aktif: true, role: "STAFF", rolesTambahan: [] as string[], guru: null, _count: { absensi: 4 } };
function fixture(target: unknown = staff, actor: unknown = { aktif: true, role: "ADMIN" }) {
  const changes: Array<{where: unknown; data: Record<string, unknown>}> = [];
  const tx = { user: {
    findUnique: async ({where}: {where: {id: string}}) => where.id === "admin" ? actor : target,
    update: async (args: {where: unknown; data: Record<string, unknown>}) => { changes.push(args); return args.data; },
  }} as unknown as Prisma.TransactionClient;
  return { tx, changes };
}

test("only nonempty distinct Guru/Staff roles can be selected", () => {
  for (const value of [null, [], ["ADMIN"], ["GURU", "PIMPINAN"], ["GURU", "GURU"], "STAFF"]) assert.equal(parseEmployeeRoles(value), null);
  assert.deepEqual(parseEmployeeRoles(["STAFF","GURU"]), ["GURU","STAFF"]);
  assert.equal(isEmployeeOnly({ role: "GURU", rolesTambahan: ["ADMIN"] }), false);
});
test("staff with attendance receives Guru profile on same User, no credential/history writes", async () => {
  const { tx, changes } = fixture();
  await changeEmployeeRoles(tx, "admin", staff.id, ["GURU", "STAFF"], ["STAFF"], "USTADZAH");
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].where, { id: staff.id });
  assert.deepEqual(changes[0].data, { role: "GURU", rolesTambahan: ["STAFF"], guru: { upsert: { create: { sapaan: "USTADZAH" }, update: { sapaan: "USTADZAH" } } } });
});
test("dual role continues EF shift/regular behavior", () => {
  const role = roleStorage(["STAFF","GURU"]);
  assert.deepEqual(employeeRoles(role), ["GURU","STAFF"]);
  assert.equal(jalurAbsensi("REGULER", true, employeeRoles(role), 0), "REGULER");
  assert.equal(jalurAbsensi("FAKULTATIF", true, employeeRoles(role), 0), "STAFF");
  assert.equal(jalurAbsensi("FAKULTATIF", true, employeeRoles(role), 1), "SHIFT");
  assert.equal(regularAttendanceRequired(true, employeeRoles(role), 0), true);
});
test("role removal blocked for historical attendance or schedule", async () => {
  for (const target of [
    staff, {...staff, role: "GURU", rolesTambahan: ["STAFF"], _count: {absensi: 0}, guru: {id: "g", _count: {jadwal: 1}}},
  ]) {
    const { tx, changes } = fixture(target);
    await assert.rejects(changeEmployeeRoles(tx, "admin", staff.id, target.role === "GURU" ? ["STAFF"] : ["GURU"], employeeRoles(target), "USTADZ"), (e: unknown) => e instanceof ChangeError && e.status === 409);
    assert.equal(changes.length, 0);
  }
});
test("unused staff can transfer to Guru; unused Guru profile may be removed", async () => {
  const fresh = {...staff, _count: {absensi: 0}};
  const { tx, changes } = fixture(fresh);
  await changeEmployeeRoles(tx, "admin", staff.id, ["GURU"], ["STAFF"], "USTADZ");
  assert.equal(changes[0].data.role, "GURU");
  const other = fixture({...fresh, role: "GURU", guru: {id: "g", _count: {jadwal: 0}}});
  await changeEmployeeRoles(other.tx, "admin", staff.id, ["STAFF"], ["GURU"], null);
  assert.deepEqual(other.changes[0].data, {role: "STAFF", rolesTambahan: [], guru: {delete: true}});
});
test("non-admin, inactive admin, privileged target, stale edit produce no write", async () => {
  for (const [target,actor,expected,status] of [
    [staff, {aktif:true,role:"PIMPINAN"}, ["STAFF"], 403],
    [staff, {aktif:false,role:"ADMIN"}, ["STAFF"], 403],
    [{...staff,rolesTambahan:["ADMIN"]}, {aktif:true,role:"ADMIN"}, ["STAFF"], 404],
    [{...staff,aktif:false}, {aktif:true,role:"ADMIN"}, ["STAFF"], 404],
    [staff, {aktif:true,role:"ADMIN"}, ["GURU"], 409],
  ] as const) {
    const { tx, changes } = fixture(target, actor);
    await assert.rejects(changeEmployeeRoles(tx,"admin",staff.id,["GURU","STAFF"],[...expected],"USTADZ"), (e: unknown) => e instanceof ChangeError && e.status === status);
    assert.equal(changes.length,0);
  }
});
