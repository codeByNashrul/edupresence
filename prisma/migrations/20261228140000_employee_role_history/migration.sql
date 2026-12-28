BEGIN;
CREATE TABLE "employee_role_transitions" (
  "id" SERIAL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "actorId" TEXT NOT NULL,
  "tanggal" DATE NOT NULL,
  "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "beforeRoles" "Role"[] NOT NULL,
  "afterRoles" "Role"[] NOT NULL,
  CONSTRAINT "employee_role_transition_roles_check" CHECK (
    cardinality("beforeRoles") BETWEEN 1 AND 2 AND cardinality("afterRoles") BETWEEN 1 AND 2
    AND "beforeRoles" <@ ARRAY['GURU','STAFF']::"Role"[]
    AND "afterRoles" <@ ARRAY['GURU','STAFF']::"Role"[]
  )
);
CREATE INDEX "employee_role_transitions_userId_tanggal_id_idx" ON "employee_role_transitions"("userId", "tanggal", "id");
COMMIT;
