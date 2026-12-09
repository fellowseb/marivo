import classNames from "classnames";
import styles from "./dot-loader.module.css";

export interface DotLoaderProps {
  /** accessible label (role="status"), e.g. t("common:loading") */
  label?: string;
  /** "large" renders bigger dots (e.g. on the stage canvas, #300) */
  size?: "medium" | "large";
}

/**
 * Dot loader (#300): three bouncing dots, centered, filling its flex parent.
 * Used e.g. on the Blocking page's stage canvas while the plan loads.
 */
export function DotLoader(props: DotLoaderProps) {
  return (
    <div className={styles.wrap} role="status" aria-label={props.label}>
      <span className={styles.dots} aria-hidden={true}>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={classNames([
              styles.dot,
              props.size === "large" ? styles.large : styles.medium,
            ])}
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </span>
      {props.label ? <span className={styles.label}>{props.label}</span> : null}
    </div>
  );
}

export default DotLoader;
