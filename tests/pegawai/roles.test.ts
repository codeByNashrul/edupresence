import assert from "node:assert/strict";
import { test } from "node:test";
import type { Prisma } from "../../src/generated/prisma/client";
import {
  employeeRoles,
  isEmployeeOnly,
  parseEmployeeRoles,
  roleStorage,
} from "../../src/lib/employee-roles";
import {
  changeEmployeeRoles,
  ChangeError,
} from "../../src/lib/employee-role-service";
import { jalurAbsensi } from "../../src/lib/fakultatif/attendance-rules";
import { regularAttendanceRequired } from "../../src/lib/fakultatif/report-rules";

const staff = {
  id: "staff",
  aktif: true,
  role: "STAFF",
  rolesTambahan: [] as string[],
  guru: null,
  _count: { absensi: 4 },
};
function fixture(
  target: unknown = staff,
  actor: unknown = { aktif: true, role: "ADMIN" },
  counts = [0, 0, 0, 0],
) {
  const events: unknown[] = [];
  const scheduleQueries: unknown[] = [];
  const changes: Array<{ where: unknown; data: Record<string, unknown> }> = [];
  const tx = {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === "admin" ? actor : target,
      update: async (args: {
        where: unknown;
        data: Record<string, unknown>;
      }) => {
        changes.push(args);
        return args.data;
      },
    },
    employeeRoleTransition: {
      create: async ({ data }: { data: unknown }) => {
        events.push(data);
      },
    },
    kalenderAkademik: { findMany: async () => [] },
    jadwal: {
      count: async (q: unknown) => {
        scheduleQueries.push(q);
        return counts[0];
      },
    },
    penugasanFakultatif: { count: async () => counts[1] },
    tukarJadwal: { count: async () => counts[2] },
    tukarShiftFakultatif: { count: async () => counts[3] },
  } as unknown as Prisma.TransactionClient;
  return { tx, changes, events, scheduleQueries };
}

test("only nonempty distinct Guru/Staff roles can be selected", () => {
  for (const value of [
    null,
    [],
    ["ADMIN"],
    ["GURU", "PIMPINAN"],
    ["GURU", "GURU"],
    "STAFF",
  ])
    assert.equal(parseEmployeeRoles(value), null);
  assert.deepEqual(parseEmployeeRoles(["STAFF", "GURU"]), ["GURU", "STAFF"]);
  assert.equal(
    isEmployeeOnly({ role: "GURU", rolesTambahan: ["ADMIN"] }),
    false,
  );
});
test("staff with attendance receives Guru profile on same User, no credential/history writes", async () => {
  const { tx, changes, events } = fixture();
  await changeEmployeeRoles(
    tx,
    "admin",
    staff.id,
    ["GURU", "STAFF"],
    ["STAFF"],
    "USTADZAH",
  );
  assert.equal(changes.length, 1);
  assert.equal(events.length, 1);
  assert.deepEqual(changes[0].where, { id: staff.id });
  assert.deepEqual(changes[0].data, {
    role: "GURU",
    rolesTambahan: ["STAFF"],
    guru: {
      upsert: {
        create: { sapaan: "USTADZAH" },
        update: { sapaan: "USTADZAH" },
      },
    },
  });
});
test("dual role continues EF shift/regular behavior", () => {
  const role = roleStorage(["STAFF", "GURU"]);
  assert.deepEqual(employeeRoles(role), ["GURU", "STAFF"]);
  assert.equal(
    jalurAbsensi("REGULER", true, employeeRoles(role), 0),
    "REGULER",
  );
  assert.equal(
    jalurAbsensi("FAKULTATIF", true, employeeRoles(role), 0),
    "STAFF",
  );
  assert.equal(
    jalurAbsensi("FAKULTATIF", true, employeeRoles(role), 1),
    "SHIFT",
  );
  assert.equal(regularAttendanceRequired(true, employeeRoles(role), 0), true);
});
test("historical attendance/profile no longer blocks role removal; same user and profile kept", async () => {
  const target = {
    ...staff,
    role: "GURU",
    rolesTambahan: ["STAFF"],
    guru: { id: "g" },
  };
  const { tx, changes, events, scheduleQueries } = fixture(target);
  const now = new Date("2026-12-28T13:55:00+07:00");
  await changeEmployeeRoles(
    tx,
    "admin",
    staff.id,
    ["STAFF"],
    ["GURU", "STAFF"],
    null,
    now,
  );
  assert.deepEqual(changes[0].data, { role: "STAFF", rolesTambahan: [] });
  assert.deepEqual(events, [
    {
      userId: staff.id,
      actorId: "admin",
      tanggal: new Date("2026-12-28T00:00:00Z"),
      changedAt: now,
      beforeRoles: ["GURU", "STAFF"],
      afterRoles: ["STAFF"],
    },
  ]);
  assert.match(JSON.stringify(scheduleQueries), /GENAP/);
  assert.doesNotMatch(JSON.stringify(scheduleQueries), /GANJIL/);
});
test("each unresolved current/future teacher commitment blocks removal without writes", async () => {
  const target = {
    ...staff,
    role: "GURU",
    rolesTambahan: ["STAFF"],
    guru: { id: "g" },
  };
  for (const counts of [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ]) {
    const { tx, changes, events } = fixture(target, undefined, counts);
    await assert.rejects(
      changeEmployeeRoles(
        tx,
        "admin",
        staff.id,
        ["STAFF"],
        ["GURU", "STAFF"],
        null,
      ),
      (e) => e instanceof ChangeError && e.status === 409,
    );
    assert.equal(changes.length, 0);
    assert.equal(events.length, 0);
  }
});
test("staff with history can become Guru; promotion reuses Guru profile", async () => {
  const { tx, changes, events } = fixture({ ...staff, guru: { id: "g" } });
  await changeEmployeeRoles(
    tx,
    "admin",
    staff.id,
    ["GURU"],
    ["STAFF"],
    "USTADZ",
  );
  assert.deepEqual(changes[0].data, {
    role: "GURU",
    rolesTambahan: [],
    guru: {
      upsert: { create: { sapaan: "USTADZ" }, update: { sapaan: "USTADZ" } },
    },
  });
  assert.equal(events.length, 1);
});
test("unchanged roles do not create history events", async () => {
  const { tx, events } = fixture();
  await changeEmployeeRoles(tx, "admin", staff.id, ["STAFF"], ["STAFF"], null);
  assert.equal(events.length, 0);
});
test("non-admin, inactive admin, privileged target, stale edit produce no write", async () => {
  for (const [target, actor, expected, status] of [
    [staff, { aktif: true, role: "PIMPINAN" }, ["STAFF"], 403],
    [staff, { aktif: false, role: "ADMIN" }, ["STAFF"], 403],
    [
      { ...staff, rolesTambahan: ["ADMIN"] },
      { aktif: true, role: "ADMIN" },
      ["STAFF"],
      404,
    ],
    [
      { ...staff, aktif: false },
      { aktif: true, role: "ADMIN" },
      ["STAFF"],
      404,
    ],
    [staff, { aktif: true, role: "ADMIN" }, ["GURU"], 409],
  ] as const) {
    const { tx, changes, events } = fixture(target, actor);
    await assert.rejects(
      changeEmployeeRoles(
        tx,
        "admin",
        staff.id,
        ["GURU", "STAFF"],
        [...expected],
        "USTADZ",
      ),
      (e: unknown) => e instanceof ChangeError && e.status === status,
    );
    assert.equal(changes.length, 0);
    assert.equal(events.length, 0);
  }
});
