import { describe, it, expect } from "vitest";
import { ElementConfigurationSchema, StageElementSchema } from "./blocking.models.ts";

const baseElement = {
  id: "prop-1",
  kind: "prop" as const,
  label: "Table",
  parentId: null,
  xMm: 1000,
  yMm: 2000,
  layer: "props" as const,
};

describe("ElementConfigurationSchema (#238)", () => {
  it("accepts a full configuration", () => {
    const res = ElementConfigurationSchema.safeParse({
      id: "cfg-1",
      name: "TABLE DÉPLIÉE",
      description: "open table",
      visualId: "prop-table",
      color: "#8b5a2b",
      widthMm: 3000,
      heightMm: 1000,
    });
    expect(res.success).toBe(true);
  });

  it("rejects non-integer or negative dimensions", () => {
    const res = ElementConfigurationSchema.safeParse({
      id: "cfg-1",
      name: "Bad",
      visualId: "prop-rect",
      widthMm: 100.5,
      heightMm: -10,
    });
    expect(res.success).toBe(false);
  });

  it("accepts optional catalog params and still parses configurations without them (#247)", () => {
    const withParams = ElementConfigurationSchema.safeParse({
      id: "cfg-1",
      name: "Chair",
      visualId: "prop-chair",
      color: "#92400e",
      widthMm: 600,
      heightMm: 600,
      params: { fabric: "#b91c1c" },
    });
    expect(withParams.success).toBe(true);
    if (withParams.success) expect(withParams.data.params?.fabric).toBe("#b91c1c");

    const without = ElementConfigurationSchema.safeParse({
      id: "cfg-2",
      name: "Table",
      visualId: "prop-table",
      widthMm: 3000,
      heightMm: 1000,
    });
    expect(without.success).toBe(true);
    if (without.success) expect(without.data.params).toBeUndefined();
  });
});

describe("StageElementSchema configurations (#238)", () => {
  it("still parses legacy elements without configurations (pre-#238 rows)", () => {
    const res = StageElementSchema.safeParse(baseElement);
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.configurations).toBeUndefined();
      expect(res.data.activeConfigurationId).toBeUndefined();
    }
  });

  it("parses an element with configurations and an active configuration id", () => {
    const res = StageElementSchema.safeParse({
      ...baseElement,
      configurations: [
        {
          id: "cfg-a",
          name: "TABLE DÉPLIÉE",
          visualId: "prop-table",
          widthMm: 3000,
          heightMm: 1000,
        },
        {
          id: "cfg-b",
          name: "TABLE REPLIÉE",
          visualId: "prop-table-folded",
          widthMm: 1000,
          heightMm: 1000,
        },
      ],
      activeConfigurationId: "cfg-b",
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.configurations).toHaveLength(2);
      expect(res.data.activeConfigurationId).toBe("cfg-b");
    }
  });

  it("parses the onStage flag and defaults to absent (on stage) for legacy rows", () => {
    const off = StageElementSchema.safeParse({ ...baseElement, onStage: false });
    expect(off.success).toBe(true);
    if (off.success) expect(off.data.onStage).toBe(false);
    const legacy = StageElementSchema.safeParse(baseElement);
    expect(legacy.success).toBe(true);
    if (legacy.success) expect(legacy.data.onStage).toBeUndefined();
  });

  it("rejects an element whose configuration is invalid", () => {
    const res = StageElementSchema.safeParse({
      ...baseElement,
      configurations: [
        { id: "cfg-a", name: "", visualId: "prop-table", widthMm: 3000, heightMm: 1000 },
      ],
    });
    expect(res.success).toBe(false);
  });
});
