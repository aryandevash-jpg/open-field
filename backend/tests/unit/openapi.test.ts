// Keeps the OpenAPI document (src/docs/openapi.ts) in step with the routers:
// every route is documented, nothing documented is missing, and each entry's
// access level matches the route's middleware.

import assert from "node:assert/strict";
import { test } from "node:test";
import { apiRouters } from "../../src/app.js";
import { openApiDocument, operations, type Access } from "../../src/docs/openapi.js";

type RouteLayer = { route?: { path: string; methods: Record<string, boolean>; stack: { name: string }[] } };

const routes = apiRouters.flatMap(([prefix, router]) =>
  (router.stack as RouteLayer[]).flatMap((layer) => {
    if (!layer.route) return [];
    const { path, methods, stack } = layer.route;
    const names = stack.map((handler) => handler.name);
    const access: Access = names.includes("requirePlatformAdmin") ? "admin" : names.includes("requireAuth") ? "user" : "public";
    return Object.keys(methods)
      .filter((method) => method !== "_all")
      .map((method) => ({ key: `${method.toUpperCase()} ${prefix}${path === "/" ? "" : path}`, access }));
  })
);

const documented = new Map(operations.map((op) => [`${op.method.toUpperCase()} ${op.path}`, op]));

test("every route is documented and every documented route exists", () => {
  const actual = new Set(routes.map((route) => route.key));
  assert.deepEqual([...actual].filter((key) => !documented.has(key)), [], "routes missing from src/docs/openapi.ts");
  assert.deepEqual([...documented.keys()].filter((key) => !actual.has(key)), [], "documented routes that do not exist");
  assert.equal(documented.size, operations.length, "duplicate entries in operations");
});

test("documented access matches the route middleware", () => {
  const mismatched = routes
    .filter((route) => documented.get(route.key)?.access !== route.access)
    .map((route) => `${route.key}: route is ${route.access}, docs say ${documented.get(route.key)?.access}`);
  assert.deepEqual(mismatched, []);
});

test("the document is well formed", () => {
  const document = openApiDocument();
  assert.equal(document.openapi, "3.1.0");
  const ids = new Set<string>();
  for (const [path, item] of Object.entries(document.paths)) {
    const placeholders = [...path.matchAll(/\{([A-Za-z]+)\}/g)].map(([, name]) => name);
    for (const operation of Object.values(item) as { operationId: string; parameters?: { name: string; in: string }[] }[]) {
      assert.ok(!ids.has(operation.operationId), `duplicate operationId ${operation.operationId}`);
      ids.add(operation.operationId);
      const declared = (operation.parameters ?? []).filter((p) => p.in === "path").map((p) => p.name);
      assert.deepEqual(declared, placeholders, `path parameters of ${path}`);
    }
  }
  // Generated from the error handler: a few known codes must be listed.
  for (const code of ["REPORT_NOT_FOUND", "LAST_OWNER", "VALIDATION_FAILED"]) assert.match(document.info.description, new RegExp(code));
});
