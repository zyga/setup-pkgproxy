// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: Zygmunt Krynicki

// What of the cache is kept, and whether it changed during the job: only
// the immutable objects (packages, snaps, images, module zips) are worth
// carrying to another job. The rest (indices, snap details, tags) is
// deleted before the cache is archived, and does not make the post step
// save it: a save uploads the whole cache.

import { rm } from "node:fs/promises";
import { join } from "node:path";

/** One object, as `pkgproxyctl cache list` reports it in JSON. */
export interface Entry {
  /** The object's file, relative to the cache dir. */
  path: string;
  size: number;
  immutable: boolean;
}

/** Relative path to size in bytes, for every immutable object. */
export type Manifest = Record<string, number>;

/** Parses the output of `pkgproxyctl cache list`: a JSON object a line. */
export function parseList(output: string): Entry[] {
  return output
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as Entry);
}

export function manifest(entries: Entry[]): Manifest {
  return Object.fromEntries(entries.filter((e) => e.immutable).map((e) => [e.path, e.size]));
}

/**
 * Deletes the mutable objects of the cache in dir, each with the
 * .meta.json file pkgproxy keeps beside it, and returns how many.
 */
export async function prune(dir: string, entries: Entry[]): Promise<number> {
  const mutable = entries.filter((e) => !e.immutable);
  for (const e of mutable) {
    const path = join(dir, e.path);
    await rm(path, { force: true });
    await rm(`${path}.meta.json`, { force: true });
  }
  return mutable.length;
}

export interface ManifestDiff {
  added: number;
  removed: number;
  resized: number;
  /** Total bytes of the files in the newer manifest. */
  bytes: number;
  files: number;
}

export function diff(before: Manifest, after: Manifest): ManifestDiff {
  let added = 0;
  let resized = 0;
  let bytes = 0;
  let files = 0;
  for (const [path, size] of Object.entries(after)) {
    files++;
    bytes += size;
    const old = before[path];
    if (old === undefined) {
      added++;
    } else if (old !== size) {
      resized++;
    }
  }
  let removed = 0;
  for (const path of Object.keys(before)) {
    if (!(path in after)) {
      removed++;
    }
  }
  return { added, removed, resized, bytes, files };
}

export function changed(d: ManifestDiff): boolean {
  return d.added + d.removed + d.resized > 0;
}
