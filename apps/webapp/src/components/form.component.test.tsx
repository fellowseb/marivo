import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Form, FormInput, FormLabel, FormRow, FormSection } from "./form.component";

describe("Form components (issue 325)", () => {
  afterEach(() => cleanup());

  it("renders sections with titles and rows with labels and controls", () => {
    render(
      <Form>
        <FormSection title="General">
          <FormRow label="Play title" htmlFor="title">
            <FormInput id="title" type="text" defaultValue="Hamlet" />
          </FormRow>
        </FormSection>
      </Form>,
    );
    expect(screen.getByText("General")).toBeTruthy();
    const label = screen.getByText("Play title");
    expect(label.tagName).toBe("LABEL");
    expect(label.getAttribute("for")).toBe("title");
    const input = screen.getByDisplayValue("Hamlet");
    expect(input.id).toBe("title");
  });

  it("renders a row without a label when none is given", () => {
    render(
      <Form>
        <FormRow>
          <FormInput type="text" aria-label="role name" />
        </FormRow>
      </Form>,
    );
    expect(screen.getByLabelText("role name")).toBeTruthy();
    expect(document.querySelectorAll("label")).toHaveLength(0);
  });

  it("applies the danger variant to a section", () => {
    const { container } = render(
      <Form>
        <FormSection title="Danger zone" variant="danger">
          <FormRow label="Delete">
            <button type="button">Delete</button>
          </FormRow>
        </FormSection>
      </Form>,
    );
    const section = container.querySelector("section");
    expect(section?.className).toContain("sectionDanger");
  });

  it("FormLabel renders a standalone label", () => {
    render(<FormLabel htmlFor="x">Standalone</FormLabel>);
    const label = screen.getByText("Standalone");
    expect(label.tagName).toBe("LABEL");
    expect(label.getAttribute("for")).toBe("x");
  });
});
