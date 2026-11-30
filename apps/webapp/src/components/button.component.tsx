import type { MouseEvent, PropsWithChildren, RefObject } from "react";
import Icon, { type IconValue } from "./icon.component";
import styles from "./button.module.css";
import classNames from "classnames";

export interface ButtonProps {
  icon?: IconValue;
  rightIcon?: IconValue;
  onClick?: (event: MouseEvent) => void;
  disabled?: boolean;
  customClassNames?: string[];
  iconCustomClassNames?: string[];
  variant?: "standout" | "normal" | "discrete";
  ref?: RefObject<HTMLButtonElement | null>;
  autoFocus?: boolean;
  /** Accessible name for icon-only buttons. */
  ariaLabel?: string;
  /** Native tooltip shown on hover. */
  title?: string;
  /** Pushed-down (active/pressed) state, e.g. a toggled play button. */
  active?: boolean;
  /** "small" renders a compact icon-only button (e.g. in dense rows). */
  size?: "medium" | "small";
}

function Button(props: PropsWithChildren<ButtonProps>) {
  const variant = props.variant ?? "normal";
  return (
    <button
      autoFocus={props.autoFocus}
      ref={props.ref}
      className={classNames({
        [styles.normal]: variant === "normal",
        [styles.discrete]: variant === "discrete",
        [styles.button]: true,
        [styles.active]: props.active === true,
        [styles.small]: props.size === "small",
        ...(props.customClassNames ?? []).reduce(
          (acc, cls) => ({
            ...acc,
            [cls]: true,
          }),
          {},
        ),
      })}
      onClick={props.onClick}
      disabled={props.disabled}
      aria-label={props.ariaLabel}
      aria-pressed={props.active !== undefined ? props.active : undefined}
      title={props.title}
    >
      {props.icon ? (
        <Icon
          value={props.icon}
          size={props.size === "small" ? "small" : "medium"}
          mode="secondary"
          customClassNames={[styles.icon].concat(props.iconCustomClassNames ?? [])}
        />
      ) : null}
      {props.children}
      {props.rightIcon ? (
        <Icon
          value={props.rightIcon}
          size={props.size === "small" ? "small" : "medium"}
          mode="secondary"
          customClassNames={[styles.icon].concat(props.iconCustomClassNames ?? [])}
        />
      ) : null}
    </button>
  );
}

export default Button;
