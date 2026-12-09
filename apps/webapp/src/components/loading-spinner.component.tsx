import Icon from "./icon.component";
import styles from "./loading-spinner.module.css";

export interface LoadingSpinnerProps {
  /** accessible label (role="status"), e.g. t("common:loading") */
  label?: string;
}

/**
 * Generic full-area loading indicator (#300): a centered spinning icon that
 * fills its (flex) parent. Used e.g. on the Blocking page's timeline and stage
 * canvas while their data loads. The statusSaving icon class already carries
 * the spin animation.
 */
export function LoadingSpinner(props: LoadingSpinnerProps) {
  return (
    <div className={styles.wrap} role="status" aria-label={props.label}>
      <Icon value="statusSaving" size="large" mode="primary" />
      {props.label ? <span className={styles.label}>{props.label}</span> : null}
    </div>
  );
}

export default LoadingSpinner;
