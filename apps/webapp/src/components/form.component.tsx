import classNames from "classnames";
import type { InputHTMLAttributes, PropsWithChildren, ReactNode } from "react";
import styles from "./form.module.css";

/**
 * Generic form building blocks. Desktop renders label and control side by
 * side (label right-aligned, fixed min width); on phones (issue 325) each
 * row stacks the label above a full-width control.
 */

/** Vertical stack of form sections and rows, with the standard page padding. */
export function Form(props: PropsWithChildren<{ className?: string }>) {
  return <div className={classNames(styles.form, props.className)}>{props.children}</div>;
}

/** Bordered group of rows with an optional title. */
export function FormSection(
  props: PropsWithChildren<{
    title?: ReactNode;
    variant?: "default" | "danger";
    className?: string;
  }>,
) {
  return (
    <section
      className={classNames(
        styles.section,
        props.variant === "danger" && styles.sectionDanger,
        props.className,
      )}
    >
      {props.title != null ? <div className={styles.sectionTitle}>{props.title}</div> : null}
      {props.children}
    </section>
  );
}

export function FormLabel(props: PropsWithChildren<{ htmlFor?: string; className?: string }>) {
  return (
    <label htmlFor={props.htmlFor} className={classNames(styles.label, props.className)}>
      {props.children}
    </label>
  );
}

/** One label + control line. Pass `htmlFor` (and the same id on the control) to associate them. */
export function FormRow(
  props: PropsWithChildren<{ label?: ReactNode; htmlFor?: string; className?: string }>,
) {
  return (
    <div className={classNames(styles.row, props.className)}>
      {props.label != null ? <FormLabel htmlFor={props.htmlFor}>{props.label}</FormLabel> : null}
      {props.children}
    </div>
  );
}

/** Text-like input inside a form; styling comes from the global input rules. */
export function FormInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={classNames(styles.input, props.className)} />;
}
