// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: Zygmunt Krynicki

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { changed, diff, manifest, parseList, prune } from "./manifest.ts";

async function withDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "manifest-test-"));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const LIST = [
  `{"path":"apt/objects/h/pool/a.deb","size":5,"immutable":true}`,
  `{"path":"apt/objects/h/dists/s/InRelease","size":7,"immutable":false}`,
  "",
].join("\n");

test("the manifest holds the immutable objects only", () => {
  assert.deepEqual(manifest(parseList(LIST)), { "apt/objects/h/pool/a.deb": 5 });
  assert.deepEqual(manifest(parseList("")), {});
});

test("prune deletes the mutable objects and their sidecars", () =>
  withDir(async (dir) => {
    const files = ["pool/a.deb", "pool/a.deb.meta.json", "dists/s/InRelease", "dists/s/InRelease.meta.json"];
    await mkdir(join(dir, "apt/objects/h/pool"), { recursive: true });
    await mkdir(join(dir, "apt/objects/h/dists/s"), { recursive: true });
    for (const f of files) {
      await writeFile(join(dir, "apt/objects/h", f), "x");
    }
    assert.equal(await prune(dir, parseList(LIST)), 1);
    const left = await readdir(join(dir, "apt/objects/h"), { recursive: true });
    assert.deepEqual(left.filter((f) => /\.(deb|json)$|InRelease/.test(f)).sort(), ["pool/a.deb", "pool/a.deb.meta.json"]);
  }));

test("diff counts added, removed and resized files", () => {
  const d = diff({ a: 1, b: 2, c: 3 }, { a: 1, b: 20, d: 4 });
  assert.deepEqual(d, { added: 1, removed: 1, resized: 1, bytes: 25, files: 3 });
  assert.ok(changed(d));
});

test("an identical cache is unchanged", () => {
  const d = diff({ a: 1 }, { a: 1 });
  assert.ok(!changed(d));
  assert.equal(d.bytes, 1);
});
