import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { it } from "node:test";
import { inflateSync } from "node:zlib";

import { BADGE_ASSET } from "../worker-script.ts";

const LOGO = ["###.", "#.#.", "##.#", "#..#"] as const;
const SCALE = 24;

it("packages a transparent monochrome Pi Roam pixel-logo badge", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  ) as { readonly files: string[] };
  assert.ok(manifest.files.includes(BADGE_ASSET));

  const png = await readFile(new URL(`../${BADGE_ASSET}`, import.meta.url));
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  assert.equal(width, LOGO[0].length * SCALE);
  assert.equal(height, LOGO.length * SCALE);
  assert.equal(png[24], 8);
  assert.equal(png[25], 6);

  const compressed: Buffer[] = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("ascii");
    if (type === "IDAT") {
      compressed.push(png.subarray(offset + 8, offset + 8 + length));
    }
    offset += length + 12;
  }
  const scanlines = inflateSync(Buffer.concat(compressed));
  const stride = width * 4;
  assert.equal(scanlines.length, height * (stride + 1));

  for (let y = 0; y < height; y += 1) {
    const row = scanlines.subarray(y * (stride + 1));
    assert.equal(row[0], 0);
    for (let x = 0; x < width; x += 1) {
      const offset = 1 + x * 4;
      const opaque =
        LOGO[Math.floor(y / SCALE)]![Math.floor(x / SCALE)] === "#";
      assert.equal(
        row.subarray(offset, offset + 4).toString("hex"),
        opaque ? "ffffffff" : "00000000",
        `unexpected badge pixel at ${x},${y}`,
      );
    }
  }
});
