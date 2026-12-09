import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import BlockingStageDirectionsPanel from "./blocking-stage-directions-panel.component";
import {
  addCharacter,
  addConfiguration,
  createConfiguration,
  createEmptyStagePlanState,
  createProp,
  setOnStage,
  findElement,
} from "./stage-state.lib";

// the Details preview mounts a Konva stage; jsdom has no canvas
vi.mock("./blocking-visual-preview.component", () => ({
  default: () => <div data-testid="visual-preview" />,
}));

const characters = [
  { id: "c1", label: "DORANTE" },
  { id: "c2", label: "CLÉON" },
];

function renderPanel(overrides: Partial<Parameters<typeof BlockingStageDirectionsPanel>[0]> = {}) {
  const props = {
    state: createEmptyStagePlanState("Acte I"),
    characters,
    selectedId: null,
    onSelect: vi.fn(),
    onAddCharacter: vi.fn(),
    onCreateProp: vi.fn(),
    onDeleteSelected: vi.fn(),
    onSwitchConfiguration: vi.fn(),
    onUpdateConfiguration: vi.fn(),
    onAddConfiguration: vi.fn(),
    onRemoveConfiguration: vi.fn(),
    onMoveElement: vi.fn(),
    onSetOnStage: vi.fn(),
    ...overrides,
  };
  render(<BlockingStageDirectionsPanel {...props} />);
  return props;
}

describe("BlockingStageDirectionsPanel (#210)", () => {
  afterEach(() => cleanup());

  it("characters tab lists script characters and syncs selection with the stage marker", () => {
    const withChar = addCharacter(createEmptyStagePlanState("Acte I"), characters[0]);
    const props = renderPanel({ state: withChar });
    // DORANTE is on stage: clicking its row selects the canvas marker
    fireEvent.click(screen.getByRole("button", { name: "DORANTE" }));
    expect(props.onSelect).toHaveBeenCalledWith("char-c1");
    // CLÉON is not on stage: clicking selects nothing on canvas
    fireEvent.click(screen.getByRole("button", { name: "CLÉON" }));
    expect(props.onSelect).toHaveBeenCalledWith(null);
  });

  it("characters list shows a layer icon only for on-stage characters, no '(not on stage)' text", () => {
    const withChar = addCharacter(createEmptyStagePlanState("Acte I"), characters[0]);
    renderPanel({ state: withChar });
    const onStageRow = screen.getByRole("button", { name: "DORANTE" });
    expect(onStageRow.querySelector('[class*="layerSingle"]')).toBeTruthy();
    // each on-stage row shows a mini rendering of the active configuration on the far right
    expect(within(onStageRow).getByTestId("visual-preview")).toBeTruthy();
    const offStageRow = screen.getByRole("button", { name: "CLÉON" });
    expect(offStageRow.querySelector('[class*="layerSingle"]')).toBeNull();
    expect(within(offStageRow).queryByTestId("visual-preview")).toBeNull();
    expect(screen.queryByText(/not on stage/)).toBeNull();
  });

  it("add character button adds the selected (not yet on stage) character", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /CLÉON/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add to stage" }));
    expect(props.onAddCharacter).toHaveBeenCalledWith(characters[1]);
    // the new marker becomes the selection (list + canvas)
    expect(props.onSelect).toHaveBeenCalledWith("char-c2");
  });

  it("create character opens the configuration dialog and creates the character on save", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Add character" }));
    // dialog is open with the default element name pre-filled (CHARACTER 3)
    expect(screen.getByText("Create character")).toBeTruthy();
    expect((screen.getByLabelText("Element name") as HTMLInputElement).value).toBe("CHARACTER 3");
    expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(false);
    fireEvent.change(screen.getByLabelText("Configuration name"), {
      target: { value: "Wig look" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const [created, config] = props.onAddCharacter.mock.calls[0] as [
      { id: string; label: string },
      { name: string; visualId: string },
    ];
    expect(created.label).toBe("CHARACTER 3");
    expect(config.name).toBe("Wig look");
    expect(config.visualId).toBe("character-base");
    expect(props.onSelect).toHaveBeenCalledWith(`char-${created.id}`);
    // the created character now appears in the characters list
    expect(screen.getByRole("button", { name: /CHARACTER 3/ })).toBeTruthy();
  });

  it("create prop opens the configuration dialog and creates the prop with the chosen config on save", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Add prop" }));
    expect(screen.getByText("Create prop")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Configuration name"), {
      target: { value: "TABLE DÉPLIÉE" },
    });
    // pick the table visual in the catalog (#247)
    fireEvent.click(
      within(screen.getByRole("listbox", { name: "Visual" })).getByRole("option", {
        name: "Table",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const [label, config] = props.onCreateProp.mock.calls[0] as [
      string,
      { name: string; visualId: string; widthMm: number; heightMm: number },
    ];
    // element name defaults to PROP 1, configuration name was entered
    expect(label).toBe("PROP 1");
    expect(config.name).toBe("TABLE DÉPLIÉE");
    expect(config.visualId).toBe("prop-table");
    expect(config.widthMm).toBe(3000);
    expect(config.heightMm).toBe(1000);
  });

  it("ESC in the configuration dialog behaves like Cancel, and the backdrop is blurred", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Add prop" }));
    expect(screen.getByText("Create prop")).toBeTruthy();
    // the shared Dialog wraps the modal in a blurred backdrop
    expect(document.querySelector('[class*="backdrop"]')).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Create prop")).toBeNull();
    expect(props.onCreateProp).not.toHaveBeenCalled();
  });

  it("clicking the blurred backdrop cancels the configuration dialog", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Add prop" }));
    expect(screen.getByText("Create prop")).toBeTruthy();
    fireEvent.click(document.querySelector('[class*="backdrop"]')!);
    expect(screen.queryByText("Create prop")).toBeNull();
    expect(props.onCreateProp).not.toHaveBeenCalled();
  });

  it("the Details pane can reopen the configuration dialog to edit the active configuration", () => {
    const withProp = createProp(createEmptyStagePlanState("Acte I"), "Table", 250);
    const propId = withProp.elements[0].id;
    const cfgId = withProp.elements[0].configurations![0].id;
    const props = renderPanel({ state: withProp, selectedId: propId });
    fireEvent.click(screen.getByRole("button", { name: "Edit configuration" }));
    expect(screen.getByText("Edit configuration", { selector: "h2" })).toBeTruthy();
    // the element name input is shown but disabled in edit mode
    const elementNameInput = screen.getByLabelText("Element name") as HTMLInputElement;
    expect(elementNameInput.value).toBe("Table");
    expect(elementNameInput.disabled).toBe(true);
    const nameInput = screen.getByLabelText("Configuration name") as HTMLInputElement;
    expect(nameInput.value).toBe("Default configuration");
    fireEvent.change(nameInput, { target: { value: "Table pliée" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onUpdateConfiguration).toHaveBeenCalledWith(
      propId,
      cfgId,
      expect.objectContaining({ name: "Table pliée" }),
    );
  });

  it("action buttons expose native tooltips (title)", () => {
    renderPanel();
    expect(screen.getByRole("button", { name: "Add to stage" }).getAttribute("title")).toBe(
      "Add to stage",
    );
    expect(screen.getByRole("button", { name: "Add character" }).getAttribute("title")).toBe(
      "Add character",
    );
    expect(screen.getByRole("button", { name: "Add prop" }).getAttribute("title")).toBe("Add prop");
    expect(screen.getByRole("button", { name: "Remove from stage" }).getAttribute("title")).toBe(
      "Remove from stage",
    );
  });

  it("delete is enabled when a character marker is selected and calls onDeleteSelected", () => {
    const withChar = addCharacter(createEmptyStagePlanState("Acte I"), characters[0]);
    const props = renderPanel({ state: withChar, selectedId: "char-c1" });
    const del = screen.getByRole("button", { name: "Remove from stage" });
    expect(del.disabled).toBe(false);
    fireEvent.click(del);
    expect(props.onDeleteSelected).toHaveBeenCalled();
  });

  it("remove from stage keeps the character selected in the list", () => {
    const withChar = addCharacter(createEmptyStagePlanState("Acte I"), characters[0]);
    const props = {
      state: withChar,
      characters,
      selectedId: "char-c1" as string | null,
      onSelect: vi.fn(),
      onAddCharacter: vi.fn(),
      onCreateProp: vi.fn(),
      onDeleteSelected: vi.fn(),
      onSwitchConfiguration: vi.fn(),
      onUpdateConfiguration: vi.fn(),
      onAddConfiguration: vi.fn(),
      onRemoveConfiguration: vi.fn(),
      onMoveElement: vi.fn(),
      onSetOnStage: vi.fn(),
    };
    const { rerender } = render(<BlockingStageDirectionsPanel {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove from stage" }));
    // parent removes the marker and clears the canvas selection
    rerender(
      <BlockingStageDirectionsPanel
        {...props}
        state={createEmptyStagePlanState("Acte I")}
        selectedId={null}
      />,
    );
    expect(screen.getByRole("button", { name: /DORANTE/ }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("details section shows the selected item name, position (mm) and orientation (deg)", () => {
    const withChar = addCharacter(createEmptyStagePlanState("Acte I"), characters[0]);
    renderPanel({ state: withChar, selectedId: "char-c1" });
    const details = screen.getByLabelText("Details");
    expect(within(details).getByText("DORANTE")).toBeTruthy();
    // props-table layout like the Cues panel: muted label left, value right
    expect(within(details).getByText("Name")).toBeTruthy();
    expect(within(details).getByText("Position")).toBeTruthy();
    // addCharacter places the marker at the snapped stage center of a 7000x7000 plan
    expect(within(details).getByText("3500 mm, 3500 mm")).toBeTruthy();
    expect(within(details).getByText("Orientation")).toBeTruthy();
    expect(within(details).getByText("0°")).toBeTruthy();
    // no visible "Details" title anymore (the section is labelled, not headed)
    expect(within(details).queryByText("Details")).toBeNull();
  });

  it("details show live position/orientation while the marker is being dragged", () => {
    const withChar = addCharacter(createEmptyStagePlanState("Acte I"), characters[0]);
    const props = {
      state: withChar,
      characters,
      selectedId: "char-c1" as string | null,
      onSelect: vi.fn(),
      onAddCharacter: vi.fn(),
      onCreateProp: vi.fn(),
      onDeleteSelected: vi.fn(),
      onSwitchConfiguration: vi.fn(),
      onUpdateConfiguration: vi.fn(),
      onAddConfiguration: vi.fn(),
      onRemoveConfiguration: vi.fn(),
      onMoveElement: vi.fn(),
      onSetOnStage: vi.fn(),
    };
    const { rerender } = render(<BlockingStageDirectionsPanel {...props} />);
    // simulate a drag in progress (uncommitted patch coming from the 2D view)
    rerender(
      <BlockingStageDirectionsPanel
        {...props}
        livePatch={{ id: "char-c1", xMm: 1250, yMm: 2000, rotationDeg: 90 }}
      />,
    );
    const details = screen.getByLabelText("Details");
    expect(within(details).getByText("1250 mm, 2000 mm")).toBeTruthy();
    expect(within(details).getByText("90°")).toBeTruthy();
  });

  it("clears the Details section when the canvas selection is cleared (ESC on the 2D view)", () => {
    const withChar = addCharacter(createEmptyStagePlanState("Acte I"), characters[0]);
    const props = {
      state: withChar,
      characters,
      selectedId: null as string | null,
      onSelect: vi.fn(),
      onAddCharacter: vi.fn(),
      onCreateProp: vi.fn(),
      onDeleteSelected: vi.fn(),
      onSwitchConfiguration: vi.fn(),
      onUpdateConfiguration: vi.fn(),
      onAddConfiguration: vi.fn(),
      onRemoveConfiguration: vi.fn(),
      onMoveElement: vi.fn(),
      onSetOnStage: vi.fn(),
    };
    const { rerender } = render(<BlockingStageDirectionsPanel {...props} />);
    // click a not-on-stage character in the list: details show it
    fireEvent.click(screen.getByRole("button", { name: /CLÉON/ }));
    let details = screen.getByLabelText("Details");
    expect(within(details).getByText("CLÉON")).toBeTruthy();
    // select the marker on the 2D view, then ESC (selection -> null)
    rerender(<BlockingStageDirectionsPanel {...props} selectedId="char-c1" />);
    rerender(<BlockingStageDirectionsPanel {...props} selectedId={null} />);
    // like the Cues panel, the Details section is hidden when nothing is selected
    expect(screen.queryByLabelText("Details")).toBeNull();
  });

  it("merged list shows characters and props together, no tabs, kind icons on each row (#296)", () => {
    let state = addCharacter(createEmptyStagePlanState("Acte I"), characters[0]);
    state = createProp(state, "Table", 250);
    const props = {
      state,
      characters,
      selectedId: null as string | null,
      onSelect: vi.fn(),
      onAddCharacter: vi.fn(),
      onCreateProp: vi.fn(),
      onDeleteSelected: vi.fn(),
      onSwitchConfiguration: vi.fn(),
      onUpdateConfiguration: vi.fn(),
      onAddConfiguration: vi.fn(),
      onRemoveConfiguration: vi.fn(),
      onMoveElement: vi.fn(),
      onSetOnStage: vi.fn(),
    };
    const { rerender } = render(<BlockingStageDirectionsPanel {...props} />);
    // no tab bar anymore
    expect(screen.queryByRole("tab")).toBeNull();
    // both kinds in one list; character rows carry the user icon, prop rows the prop icon
    const charRow = screen.getByRole("button", { name: "DORANTE" });
    expect(charRow.querySelector('[class*="character"]')).toBeTruthy();
    const propRow = screen.getByRole("button", { name: "Table" });
    expect(propRow.querySelector('[class*="prop"]')).toBeTruthy();
    expect(propRow.querySelector('[class*="character"]')).toBeNull();
    // both Add buttons are available below the single list
    expect(screen.getByRole("button", { name: "Add character" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add prop" })).toBeTruthy();
    // selecting the prop on the 2D view keeps the merged list as-is
    rerender(<BlockingStageDirectionsPanel {...props} selectedId={state.elements[1].id} />);
    expect(screen.getByRole("button", { name: "DORANTE" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Table" })).toBeTruthy();
  });

  it("merged list: props are selectable and Add prop opens the create dialog", () => {
    const withProp = createProp(createEmptyStagePlanState("Acte I"), "Table", 250);
    const props = renderPanel({ state: withProp });
    const propRow = screen.getByRole("button", { name: "Table" });
    // prop rows show the active configuration visual on the far right
    expect(within(propRow).getByTestId("visual-preview")).toBeTruthy();
    fireEvent.click(propRow);
    expect(props.onSelect).toHaveBeenCalledWith(withProp.elements[0].id);
    // merged list: with no selection, "Add to stage" targets a missing character (c1/c2), so it is enabled
    expect(screen.getByRole("button", { name: "Add to stage" }).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Add prop" }));
    fireEvent.change(screen.getByLabelText("Configuration name"), { target: { value: "Chaise" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // one prop already exists, so the default element name is PROP 2
    expect(props.onCreateProp).toHaveBeenCalledWith(
      "PROP 2",
      expect.objectContaining({ name: "Chaise" }),
    );
  });
});

describe("configuration switcher in Details (#238)", () => {
  afterEach(() => cleanup());

  it("shows the active configuration name, a preview, and switches via the config list", () => {
    let state = createProp(createEmptyStagePlanState("Acte I"), "Table", 250);
    const propId = state.elements[0].id;
    const folded = createConfiguration({
      name: "TABLE REPLIÉE",
      visualId: "prop-table-folded",
      widthMm: 1000,
      heightMm: 1000,
    });
    state = addConfiguration(state, propId, folded);
    const props = {
      state,
      characters,
      selectedId: propId as string | null,
      onSelect: vi.fn(),
      onAddCharacter: vi.fn(),
      onCreateProp: vi.fn(),
      onDeleteSelected: vi.fn(),
      onSwitchConfiguration: vi.fn(),
      onUpdateConfiguration: vi.fn(),
      onAddConfiguration: vi.fn(),
      onRemoveConfiguration: vi.fn(),
      onMoveElement: vi.fn(),
      onSetOnStage: vi.fn(),
    };
    render(<BlockingStageDirectionsPanel {...props} />);
    const details = screen.getByLabelText("Details");
    // no big preview in Details anymore; the combobox shows the active configuration
    expect(within(details).queryByTestId("config-preview")).toBeNull();
    const combobox = screen.getByRole("button", { name: "Configuration" });
    expect(combobox.textContent).toContain("Default");
    // open the dropdown and switch to the folded configuration
    fireEvent.click(combobox);
    const option = screen.getByRole("option", { name: "TABLE REPLIÉE" });
    expect(
      screen.getByRole("option", { name: "Default configuration" }).getAttribute("aria-selected"),
    ).toBe("true");
    // each option shows a mini rendering of its configuration on the far right
    expect(within(option).getByTestId("visual-preview")).toBeTruthy();
    expect(
      within(screen.getByRole("option", { name: "Default configuration" })).getByTestId(
        "visual-preview",
      ),
    ).toBeTruthy();
    fireEvent.click(option);
    expect(props.onSwitchConfiguration).toHaveBeenCalledWith(propId, folded.id);
    expect(findElement(state, propId)!.activeConfigurationId).not.toBe(folded.id);
  });

  it("Details pane can add a configuration (dialog) and remove one", () => {
    let state = createProp(createEmptyStagePlanState("Acte I"), "Table", 250);
    const propId = state.elements[0].id;
    const defaultCfgId = state.elements[0].configurations![0].id;
    const folded = createConfiguration({
      name: "TABLE REPLIÉE",
      visualId: "prop-table-folded",
      widthMm: 1000,
      heightMm: 1000,
    });
    state = addConfiguration(state, propId, folded);
    const props = renderPanel({ state, selectedId: propId });
    // add: opens the dialog in "add" mode, save calls onAddConfiguration
    fireEvent.click(screen.getByRole("button", { name: "Add configuration" }));
    expect(screen.getByText("Add configuration", { selector: "h2" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Configuration name"), {
      target: { value: "TABLE RONDE" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onAddConfiguration).toHaveBeenCalledWith(
      propId,
      expect.objectContaining({ name: "TABLE RONDE" }),
    );
    // remove: enabled with 2 configs, calls onRemoveConfiguration with the active one
    fireEvent.click(screen.getByRole("button", { name: "Remove configuration" }));
    expect(props.onRemoveConfiguration).toHaveBeenCalledWith(propId, defaultCfgId);
  });

  it("editing a character configuration shows the character color, not the prop default", () => {
    const withChar = addCharacter(createEmptyStagePlanState("Acte I"), characters[0]);
    renderPanel({ state: withChar, selectedId: "char-c1" });
    fireEvent.click(screen.getByRole("button", { name: "Edit configuration" }));
    const colorInput = screen.getByLabelText("Color") as HTMLInputElement;
    expect(colorInput.value).toBe("#3b82f6");
  });

  it("remove configuration is disabled when only one configuration remains", () => {
    const withProp = createProp(createEmptyStagePlanState("Acte I"), "Table", 250);
    renderPanel({ state: withProp, selectedId: withProp.elements[0].id });
    expect(screen.getByRole("button", { name: "Remove configuration" }).disabled).toBe(true);
  });
});

describe("move up/down buttons (#238)", () => {
  afterEach(() => cleanup());

  it("move buttons call onMoveElement with the selected prop and direction, disabled at edges", () => {
    let state = createProp(createEmptyStagePlanState("Acte I"), "Chair", 250);
    state = createProp(state, "Table", 250);
    const chairId = state.elements[0].id;
    const props = renderPanel({ state, selectedId: chairId });
    const up = screen.getByRole("button", { name: "Move up (on top)" });
    const down = screen.getByRole("button", { name: "Move down (beneath)" });
    expect(down.disabled).toBe(true); // chair is already first (bottom)
    expect(up.disabled).toBe(false);
    fireEvent.click(up);
    // "up" = later in the layer array = painted on top
    expect(props.onMoveElement).toHaveBeenCalledWith(chairId, 1);
    // the Select list is topmost-first: Table (created last, on top) comes before Chair
    const rows = screen.getAllByRole("button", { name: /^(Chair|Table)$/ });
    expect(rows[0].textContent).toContain("Table");
    expect(rows[1].textContent).toContain("Chair");
  });
});

describe("props on/off stage (#238)", () => {
  afterEach(() => cleanup());

  it("remove from stage on a prop flags it off-stage (does not delete) and keeps it selected", () => {
    const withProp = createProp(createEmptyStagePlanState("Acte I"), "Table", 250);
    const propId = withProp.elements[0].id;
    const props = renderPanel({ state: withProp, selectedId: propId });
    fireEvent.click(screen.getByRole("button", { name: "Remove from stage" }));
    expect(props.onSetOnStage).toHaveBeenCalledWith(propId, false);
    expect(props.onDeleteSelected).not.toHaveBeenCalled();
  });

  it("add to stage re-adds an off-stage prop and selects it", () => {
    const withProp = createProp(createEmptyStagePlanState("Acte I"), "Table", 250);
    const propId = withProp.elements[0].id;
    const offStage = setOnStage(withProp, propId, false);
    const props = renderPanel({ state: offStage, selectedId: null });
    // the off-stage prop row has no layer icon and clicking it selects nothing on canvas
    const row = screen.getByRole("button", { name: "Table" });
    expect(row.querySelector('[class*="layerSingle"]')).toBeNull();
    fireEvent.click(row);
    expect(props.onSelect).toHaveBeenCalledWith(null);
    // add to stage is now enabled for it
    const add = screen.getByRole("button", { name: "Add to stage" });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    expect(props.onSetOnStage).toHaveBeenCalledWith(propId, true);
    expect(props.onSelect).toHaveBeenCalledWith(propId);
  });
});
