import assert from "node:assert/strict";
import { test } from "node:test";

import {
  bacaJson,
  wajibId,
  wajibTeks,
  ambilInputPeriode,
  ambilInputShift,
  mapApiError,
} from "../../src/lib/fakultatif/api-rules";

import {
  FakultatifError,
} from "../../src/lib/fakultatif/periode-rules";

function request(body: string) {
  return new Request("http://localhost/test", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body,
  });
}

test("API-01 Accept valid JSON", async () => {
  assert.deepEqual(
    await bacaJson(request('{"nama":"Test"}')),
    { nama: "Test" },
  );
});

test("API-02 Reject malformed JSON", async () => {
  await assert.rejects(
    () => bacaJson(request("{invalid")),
    /JSON_TIDAK_VALID/,
  );
});

test("API-03 Reject JSON array", async () => {
  await assert.rejects(
    () => bacaJson(request("[]")),
    /REQUEST_BODY_TIDAK_VALID/,
  );
});

test("API-04 Reject JSON null", async () => {
  await assert.rejects(
    () => bacaJson(request("null")),
    /REQUEST_BODY_TIDAK_VALID/,
  );
});

test("API-05 Reject non-JSON request", async () => {
  await assert.rejects(
    () => bacaJson(
      new Request("http://localhost/test", {
        method: "POST",
        body: "invalid",
      }),
    ),
    /CONTENT_TYPE_TIDAK_VALID/,
  );
});

test("API-06 Normalize ID", () => {
  assert.equal(wajibId(" guru-a "), "guru-a");
});

test("API-07 Reject invalid ID", () => {
  assert.throws(
    () => wajibId(123),
    /ID_TIDAK_VALID/,
  );
});

test("API-08 Reject empty reason", () => {
  assert.throws(
    () => wajibTeks(" "),
    /TEKS_TIDAK_VALID/,
  );
});

test("API-09 Period input whitelisting", () => {
  const input = ambilInputPeriode({
    nama: "Test",
    tanggalMulai: "2026-12-14",
    tanggalSelesai: "2026-12-20",
    batasAbsensi: "22:30",
    status: "PUBLISHED",
    actorId: "unauthorized",
  });

  assert.equal("status" in input, false);
  assert.equal("actorId" in input, false);
});

test("API-10 Shift input whitelisting", () => {
  const input = ambilInputShift({
    nama: "Pagi",
    tanggal: "2026-12-14",
    aktif: false,
    periodeId: "other-period",
  });

  assert.equal("aktif" in input, false);
  assert.equal("periodeId" in input, false);
});

test("API-11 Map authorization error", () => {
  assert.deepEqual(
    mapApiError(
      new FakultatifError("AKSES_DITOLAK", 403),
    ),
    {
      status: 403,
      code: "AKSES_DITOLAK",
    },
  );
});

test("API-12 Map duplicate record error", () => {
  assert.equal(
    mapApiError({ code: "P2002" }).status,
    409,
  );
});

test("API-13 Map concurrency conflict", () => {
  assert.deepEqual(
    mapApiError({ code: "P2034" }),
    {
      status: 409,
      code: "KONFLIK_TRANSAKSI_COBA_LAGI",
    },
  );
});

test("API-14 Map missing record", () => {
  assert.equal(
    mapApiError({ code: "P2025" }).status,
    404,
  );
});

test("API-15 Map integrity constraint error", () => {
  assert.equal(
    mapApiError({ code: "P2004" }).status,
    409,
  );
});

test("API-16 Hide internal error details", () => {
  assert.deepEqual(
    mapApiError(
      new Error("Internal database information"),
    ),
    {
      status: 500,
      code: "INTERNAL_SERVER_ERROR",
    },
  );
});
