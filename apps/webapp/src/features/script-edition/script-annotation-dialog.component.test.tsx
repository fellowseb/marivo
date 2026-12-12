import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ScriptAnnotationDialog from "./script-annotation-dialog.component";

function renderDialog(overrides: Partial<Parameters<typeof ScriptAnnotationDialog>[0]> = {}) {
  const props = {
    selection: null,
    onClose: vi.fn(),
    onSave: vi.fn(),
    ...overrides,
  };
  render(<ScriptAnnotationDialog {...props} />);
  return props;
}

describe("ScriptAnnotationDialog (#310)", () => {
  afterEach(() => cleanup());

  it("Save is disabled until text is entered, then saves and closes", () => {
    const props = renderDialog();
    const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("New annotation"), {
      target: { value: "  check this  " },
    });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(props.onSave).toHaveBeenCalledWith("check this"); // trimmed
    expect(props.onClose).toHaveBeenCalled();
  });

  it("Cancel and Escape close without saving", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(props.onClose).toHaveBeenCalled();
    expect(props.onSave).not.toHaveBeenCalled();
    cleanup();
    const props2 = renderDialog();
    fireEvent.keyDown(screen.getByLabelText("New annotation"), { key: "Escape" });
    expect(props2.onClose).toHaveBeenCalled();
  });

  it("shows the selection hint when annotating a word range", () => {
    renderDialog({ selection: { startChar: 6, endChar: 11 } });
    expect(screen.getByText(/attached to the selected words/)).toBeTruthy();
  });
});
