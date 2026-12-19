import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import Icon from "./icon.component";
import iconsStyles from "./icons.module.css";

describe("Icon", () => {
  it("renders each value with its mask class", () => {
    const { container } = render(<Icon value="menu" size="medium" mode="primary" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).toContain(iconsStyles.menu);
  });

  // issue 325 regression: the mobile tab-switcher icon pointed to a
  // non-existent /src/assets/icons/dots-vertical.svg path
  it("has a dotsVertical mask class", () => {
    expect(iconsStyles.dotsVertical).toBeTruthy();
    const { container } = render(<Icon value="dotsVertical" size="medium" mode="primary" />);
    expect((container.firstElementChild as HTMLElement).className).toContain(
      iconsStyles.dotsVertical,
    );
  });
});
