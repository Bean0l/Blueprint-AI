import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXAMPLE_NAMES } from "@/lib/examples";
import { ProjectMapSchema } from "@/lib/map-schema";

const examplesDir = join(process.cwd(), "public", "examples");
const files = readdirSync(examplesDir).filter((file) => file.endsWith(".json"));

describe("example maps", () => {
  it.each(files)("%s matches the map schema", (file) => {
    const json: unknown = JSON.parse(readFileSync(join(examplesDir, file), "utf8"));
    const result = ProjectMapSchema.safeParse(json);
    expect(result.success ? [] : result.error.issues).toEqual([]);
  });

  it("every example file is listed in EXAMPLE_NAMES, and every name has a file", () => {
    expect(files.map((file) => file.replace(/\.json$/, "")).sort()).toEqual([...EXAMPLE_NAMES].sort());
  });
});
