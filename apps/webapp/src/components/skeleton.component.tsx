import classNames from "classnames";
import styles from "./skeleton.module.css";

export interface SkeletonProps {
  hideImage?: boolean;
  /** "block" renders a single full-size shimmering rectangle (large areas, #300) */
  variant?: "card" | "block";
  className?: string;
}

function Skeleton(props: SkeletonProps) {
  if (props.variant === "block") {
    return <div className={classNames([styles.block, props.className])} aria-hidden={true} />;
  }
  return (
    <div className={styles.skeleton}>
      <div className={classNames([styles.lines, styles.wrapper])}>
        <div></div>
        <div></div>
        <div></div>
      </div>
      {props.hideImage ? null : <div className={styles.image}></div>}
    </div>
  );
}

export default Skeleton;
