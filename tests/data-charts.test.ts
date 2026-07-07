import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeDataCharts } from "../packages/core/src/project";

test("normalizeDataCharts keeps valid widgets and drops junk", () => {
  const out = normalizeDataCharts([
    {
      id: "a",
      connectionId: "server",
      schema: "public",
      table: "readings",
      type: "bar",
      aggregation: "sum",
      measure: "value",
      dimension: "region",
    },
    {
      id: "b",
      connectionId: "server",
      schema: "public",
      table: "x",
      type: "invalid",
      aggregation: "count",
    },
    { nope: true },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, "a");
  assert.equal(out[0].aggregation, "sum");
});

test("normalizeDataCharts defaults unknown aggregation to count", () => {
  const out = normalizeDataCharts([
    {
      id: "c",
      connectionId: "server",
      schema: "public",
      table: "x",
      type: "pie",
      aggregation: "bogus",
    },
  ]);
  assert.equal(out[0].aggregation, "count");
});

test("normalizeDataCharts drops charts missing connection/schema/table", () => {
  const out = normalizeDataCharts([
    { id: "d", schema: "public", table: "x", type: "bar", aggregation: "count" },
    { id: "e", connectionId: "server", table: "x", type: "bar", aggregation: "count" },
    { id: "f", connectionId: "server", schema: "public", type: "bar", aggregation: "count" },
  ]);
  assert.equal(out.length, 0);
});

test("normalizeDataCharts never carries a connection string / secret", () => {
  const out = normalizeDataCharts([
    {
      id: "g",
      connectionId: "abc",
      schema: "public",
      table: "readings",
      type: "line",
      aggregation: "avg",
      measure: "value",
      // hostile extra keys that must not survive into the widget
      connectionString: "postgresql://user:secret@host/db",
      password: "secret",
    },
  ]);
  assert.equal(out.length, 1);
  assert.ok(!("connectionString" in out[0]));
  assert.ok(!("password" in out[0]));
});
