import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import ConfigurationDialog from "./blocking-configuration-dialog.component";
import { VISUAL_LIBRARY, visualsByKind } from "./blocking-visuals.lib";

// the catalog thumbnails and preview mount Konva stages; jsdom has no canvas
// (capture props so tests can assert what the big preview receives)
const previewProps: Record<string, unknown>[] = [];
vi.mock("./blocking-visual-preview.component", () => ({
  default: (props: Record<string, unknown>) => {
    previewProps.push(props);
    return <div data-testid="visual-preview" />;
  },
}));

function renderDialog(overrides: Partial<Parameters<typeof ConfigurationDialog>[0]> = {}) {
  const props = {
    mode: "create" as const,
    kind: "prop" as const,
    defaultElementName: "PROP 1",
    onSave: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
  render(<ConfigurationDialog {...props} />);
  return props;
}

const catalogList = () => screen.getByRole("listbox", { name: "Visual" });

describe("ConfigurationDialog catalog (#247)", () => {
  afterEach(() => cleanup());

  it("lists every prop visual of the catalog as a selectable option", () => {
    renderDialog();
    const options = within(catalogList()).getAllByRole("option");
    expect(options).toHaveLength(visualsByKind("prop").length);
    expect(VISUAL_LIBRARY.filter((v) => v.kind === "prop").length).toBeGreaterThanOrEqual(9);
  });

  it("filters the catalog by free-text search on labels and descriptions", () => {
    renderDialog();
    fireEvent.change(screen.getByRole("textbox", { name: "Filter..." }), {
      target: { value: "lamp" },
    });
    const options = within(catalogList()).getAllByRole("option");
    expect(options).toHaveLength(1);
    expect(options[0].textContent).toContain("Floor lamp");
  });

  it("shows an empty state when no visual matches the search", () => {
    renderDialog();
    fireEvent.change(screen.getByRole("textbox", { name: "Filter..." }), {
      target: { value: "zzzz" },
    });
    expect(within(catalogList()).queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("No visual matches")).toBeTruthy();
  });

  it("filters the catalog by category via the category tabs", () => {
    renderDialog();
    // categories are tabs on the left; clicking one filters the grid
    fireEvent.click(screen.getByRole("tab", { name: "Luminaires" }));
    const labels = within(catalogList())
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(labels).toEqual(["Candelabra", "Floor lamp"]);
  });

  it("adopts the visual's default parameters when a thumbnail is selected", () => {
    const props = renderDialog();
    fireEvent.click(within(catalogList()).getByRole("option", { name: "Table" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onSave).toHaveBeenCalledWith({
      elementName: "PROP 1",
      configuration: {
        name: "Default configuration",
        description: undefined,
        visualId: "prop-table",
        color: "#8b5a2b",
        widthMm: 3000,
        heightMm: 1000,
        params: undefined,
      },
    });
  });

  it("persists extra catalog parameters (e.g. chair fabric) in params", () => {
    const props = renderDialog();
    fireEvent.click(within(catalogList()).getByRole("option", { name: "Chair" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0].configuration;
    expect(saved.visualId).toBe("prop-chair");
    expect(saved.params).toEqual({ fabric: "#b91c1c" });
  });

  it("keeps the configured parameters when switching catalog items and coming back", () => {
    renderDialog();
    const list = () => within(catalogList());
    // select the chair and change its fabric color
    fireEvent.click(list().getByRole("option", { name: "Chair" }));
    fireEvent.change(screen.getByLabelText("Fabric"), { target: { value: "#00ff00" } });
    // switch to the table and back to the chair: the fabric edit is kept
    fireEvent.click(list().getByRole("option", { name: "Table" }));
    fireEvent.click(list().getByRole("option", { name: "Chair" }));
    expect((screen.getByLabelText("Fabric") as HTMLInputElement).value).toBe("#00ff00");
  });

  it("passes ALL the configured parameters to the big preview (#247)", () => {
    renderDialog();
    previewProps.length = 0;
    fireEvent.click(within(catalogList()).getByRole("option", { name: "Chair" }));
    // the last rendered preview is the big configured one (sizePx 140)
    const bigPreview = previewProps.filter((p) => p.sizePx === 140).at(-1);
    expect(bigPreview).toMatchObject({
      visualId: "prop-chair",
      params: expect.objectContaining({ fabric: "#b91c1c", color: "#92400e" }),
    });
  });

  it("keeps the save button disabled in create mode while the element name is empty", () => {
    const props = renderDialog({ defaultElementName: "" });
    const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Element name" }), {
      target: { value: "TABLE X" },
    });
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onSave.mock.calls[0][0].elementName).toBe("TABLE X");
  });

  it("calls onCancel on Escape and on Cancel", () => {
    const props = renderDialog();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(props.onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(props.onCancel).toHaveBeenCalledTimes(2);
  });

  it("seeds the form from an existing configuration in edit mode", () => {
    const props = renderDialog({
      mode: "edit",
      kind: "prop",
      initial: {
        elementName: "CHAIR 1",
        configuration: {
          name: "Velvet",
          description: "red chair",
          visualId: "prop-chair",
          color: "#111111",
          widthMm: 700,
          heightMm: 650,
          params: { fabric: "#00ff00" },
        },
      },
    });
    // element name is disabled in edit mode
    expect(
      (screen.getByRole("textbox", { name: "Element name" }) as HTMLInputElement).disabled,
    ).toBe(true);
    // the catalog opens on the tab of the current visual's category (furniture)
    const labels = within(catalogList())
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(labels).toEqual(["Table", "Folded table", "Chair"]);
    expect(
      (screen.getByRole("textbox", { name: "Configuration name" }) as HTMLInputElement).value,
    ).toBe("Velvet");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onSave.mock.calls[0][0].configuration).toMatchObject({
      name: "Velvet",
      description: "red chair",
      visualId: "prop-chair",
      color: "#111111",
      widthMm: 700,
      heightMm: 650,
      params: { fabric: "#00ff00" },
    });
  });
});
