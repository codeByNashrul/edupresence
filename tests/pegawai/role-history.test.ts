import assert from "node:assert/strict";
import { test } from "node:test";
import {
  rolesOnDate,
  rolesInRange,
  matchesRoleScope,
  primaryRoleInRange,
} from "../../src/lib/employee-role-history";
import {
  assertActiveGuruIds,
  ScheduleRoleError,
} from "../../src/lib/schedule-role-guard";
import { regularAttendanceRequired } from "../../src/lib/fakultatif/report-rules";
import type { Prisma } from "../../src/generated/prisma/client";
const d = (key: string) => new Date(key + "T00:00:00Z");
const user = {
  role: "STAFF",
  rolesTambahan: [],
  roleTransitions: [
    {
      id: 1,
      tanggal: d("2026-12-28"),
      beforeRoles: ["GURU", "STAFF"],
      afterRoles: ["STAFF"],
    },
  ],
};
test("historical role, transition day, and next-day Staff only", () => {
  assert.deepEqual(rolesOnDate(user, "2026-12-15"), ["GURU", "STAFF"]);
  assert.deepEqual(rolesOnDate(user, "2026-12-28"), ["GURU", "STAFF"]);
  assert.deepEqual(rolesOnDate(user, "2026-12-29"), ["STAFF"]);
  assert.deepEqual(rolesInRange(user, "2026-12-01", "2026-12-31"), [
    "GURU",
    "STAFF",
  ]);
  assert.equal(
    matchesRoleScope(rolesInRange(user, "2026-12-29", "2026-12-31"), "guru"),
    false,
  );
  assert.equal(
    regularAttendanceRequired(true, rolesOnDate(user, "2026-12-15"), 1),
    false,
  );
  assert.equal(
    regularAttendanceRequired(true, rolesOnDate(user, "2026-12-29"), 0),
    true,
  );
});
test("multiple same-day transitions preserve all roles actually held; later role restored", () => {
  const history = {
    role: "GURU",
    rolesTambahan: [],
    roleTransitions: [
      ...user.roleTransitions,
      {
        id: 2,
        tanggal: d("2026-12-28"),
        beforeRoles: ["STAFF"],
        afterRoles: ["GURU"],
      },
    ],
  };
  assert.deepEqual(rolesOnDate(history, "2026-12-28"), ["GURU", "STAFF"]);
  assert.deepEqual(rolesOnDate(history, "2026-12-29"), ["GURU"]);
});
test("users without history retain existing role behavior", () => {
  assert.deepEqual(
    rolesOnDate({ role: "STAFF", rolesTambahan: ["GURU"] }, "2026-01-01"),
    ["STAFF", "GURU"],
  );
});
test("schedule write guard rejects historical profile and accepts only live Guru", async () => {
  let n = 1;
  let query: unknown;
  const tx = {
    guru: {
      count: async (q: unknown) => {
        query = q;
        return n;
      },
    },
  } as unknown as Prisma.TransactionClient;
  await assertActiveGuruIds(tx, ["g", "g"]);
  assert.match(JSON.stringify(query), /GURU/);
  n = 0;
  await assert.rejects(assertActiveGuruIds(tx, ["g"]), ScheduleRoleError);
});

test("historical primary label no longer follows live role", () => {
  assert.equal(primaryRoleInRange(user,"2026-12-15","2026-12-15"),"GURU");
  assert.equal(primaryRoleInRange(user,"2026-12-28","2026-12-28"),"GURU");
  assert.equal(primaryRoleInRange(user,"2026-12-29","2026-12-29"),"STAFF");
  assert.equal(primaryRoleInRange({role:"STAFF",rolesTambahan:["GURU"]},"2026-12-15","2026-12-15"),"STAFF");
});
