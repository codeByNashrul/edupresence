import assert from "node:assert/strict";
import { test } from "node:test";
import {
  academicPeriodForDate, currentAcademicPeriod, parseAcademicPeriod,
  resolveAcademicPeriod, sameAcademicPeriod, academicPeriodsForDates, validAcademicStart, academicStartForPeriod,
} from "../../src/lib/academic-period";

const even = { tahunAjaran: "2026/2027", semester: "GENAP" } as const;
const odd = { tahunAjaran: "2026/2027", semester: "GANJIL" } as const;
const date = (day: string) => new Date(day + "T00:00:00Z");

test("confirmed Genap 2026/2027 starts on December 28; standard July boundary remains", () => {
  assert.deepEqual(academicPeriodForDate(date("2026-12-27")), odd);
  assert.deepEqual(academicPeriodForDate(date("2026-12-28")), even);
  assert.deepEqual(academicPeriodForDate(date("2027-01-01")), even);
  assert.deepEqual(academicPeriodForDate(date("2027-06-30")), even);
  assert.deepEqual(academicPeriodForDate(date("2027-07-01")), { tahunAjaran: "2027/2028", semester: "GANJIL" });
});
test("current period uses Jakarta midnight, not UTC or browser timezone", () => {
  assert.deepEqual(currentAcademicPeriod(new Date("2026-12-27T16:59:59Z")), odd);
  assert.deepEqual(currentAcademicPeriod(new Date("2026-12-27T17:00:00Z")), even);
  assert.deepEqual(currentAcademicPeriod(new Date("2027-06-30T17:00:00Z")), { tahunAjaran: "2027/2028", semester: "GANJIL" });
});
test("invalid, partial and malformed period inputs do not select all periods", () => {
  for (const [year, semester] of [["2026/2028","GENAP"], ["2026/2027","OTHER"], ["","GANJIL"], [null,"GENAP"], ["2026/2027",null], ["2026-2027","GANJIL"]]) {
    assert.equal(resolveAcademicPeriod(year, semester, odd), null);
  }
  assert.deepEqual(resolveAcademicPeriod(null,null,odd),odd);
  assert.deepEqual(parseAcademicPeriod("2026/2027","GENAP"),even);
});
test("same slot in different semesters is not a duplicate of the queried period", () => {
  const common = { hari: "SENIN", jamMulai: "07:10", kelas: "IX-A" };
  const rows = [{...common, ...odd, id:"ganjil"}, {...common, ...even, id:"genap"}, {...common,tahunAjaran:"2025/2026",semester:"GENAP" as const,id:"lama"}];
  assert.deepEqual(rows.filter(row => sameAcademicPeriod(row, odd)).map(row=>row.id),["ganjil"]);
  assert.deepEqual(rows.filter(row => sameAcademicPeriod(row, even)).map(row=>row.id),["genap"]);
});
test("leave range crossing semester fetches both period pairs but matches per date", () => {
  const dates = [date("2026-12-26"),date("2026-12-27"),date("2026-12-28"),date("2026-12-29")];
  assert.deepEqual(academicPeriodsForDates(dates), [odd,even]);
  assert.deepEqual(academicPeriodsForDates([]), []);
  const schedules = [{...odd,id:"old"},{...even,id:"new"}];
  assert.deepEqual(dates.map(day=>schedules.filter(row=>sameAcademicPeriod(row,academicPeriodForDate(day))).map(row=>row.id)), [["old"],["old"],["new"],["new"]]);
});

test("configured early or late boundary replaces the default without changing other years", () => {
  const custom = [{...even,tanggalMulai:"2027-01-04"}];
  assert.equal(academicStartForPeriod(even,custom),"2027-01-04");
  assert.deepEqual(academicPeriodForDate(date("2026-12-28"),custom),odd);
  assert.deepEqual(academicPeriodForDate(date("2027-01-03"),custom),odd);
  assert.deepEqual(academicPeriodForDate(date("2027-01-04"),custom),even);
  assert.deepEqual(academicPeriodForDate(date("2025-12-28"),custom),{tahunAjaran:"2025/2026",semester:"GANJIL"});
  assert.equal(validAcademicStart(even,"2026-12-28"),true);
  assert.equal(validAcademicStart(even,"2026-10-01"),false);
  assert.equal(validAcademicStart(even,"2026-02-30"),false);
  const ganjilNext = {tahunAjaran:"2027/2028",semester:"GANJIL" as const,tanggalMulai:"2027-06-28"};
  assert.deepEqual(academicPeriodForDate(date("2027-06-28"),[ganjilNext]),{tahunAjaran:"2027/2028",semester:"GANJIL"});
});
