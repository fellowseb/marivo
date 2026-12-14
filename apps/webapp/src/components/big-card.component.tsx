import classNames from "classnames";
import type { PropsWithChildren, ReactNode } from "react";
import { NavLink } from "react-router";
import Icon, { type IconValue } from "./icon.component";
import styles from "./big-card.module.css";

interface BigCardProps {
  title: ReactNode;
  icon?: IconValue;
  /** when set, the card renders as a link */
  to?: string;
  onClick?: () => void;
  className?: string;
}

/** Large centered card with an optional icon and details — link (`to`) or clickable. */
function BigCard(props: PropsWithChildren<BigCardProps>) {
  const className = classNames(styles.card, props.className);
  const content = (
    <>
      {props.icon ? <Icon value={props.icon} size="large" mode="secondary" /> : null}
      <span className={styles.cardTitle}>{props.title}</span>
      {props.children ? <span className={styles.cardDetails}>{props.children}</span> : null}
    </>
  );
  if (props.to) {
    return (
      <NavLink to={props.to} className={className} onClick={props.onClick}>
        {content}
      </NavLink>
    );
  }
  if (props.onClick) {
    return (
      <button type="button" className={className} onClick={props.onClick}>
        {content}
      </button>
    );
  }
  return <div className={className}>{content}</div>;
}

export default BigCard;
