import {
  type KeyboardEventHandler,
  type MouseEventHandler,
  type PropsWithChildren,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import styles from "./dialog.module.css";
import classNames from "classnames";
import type { IconValue } from "./icon.component";
import Icon from "./icon.component";

interface DialogProps {
  title?: string;
  actions: ReactNode;
  onKeyUp?: KeyboardEventHandler;
  /** called when the blurred backdrop is clicked (e.g. to cancel) */
  onBackdropClick?: () => void;
  customClassNames?: string[];
  icon?: IconValue;
}

export function Dialog(props: PropsWithChildren<DialogProps>) {
  const handleBackgroundClick: MouseEventHandler = (event) => {
    event.stopPropagation();
  };
  // portal to <body>: the backdrop is position:fixed with a high z-index, but
  // if rendered inside a stacking context (e.g. a position:sticky menu) that
  // z-index is trapped and overlays like the editor would cover the dialog
  return createPortal(
    <div className={styles.backdrop} onClick={props.onBackdropClick}>
      <dialog
        className={classNames([styles.dialog].concat(props.customClassNames ?? []))}
        open={true}
        onKeyUp={props.onKeyUp}
        onClick={handleBackgroundClick}
      >
        <div className={styles.header}>
          {props.icon ? <Icon mode="primary" size="large" value={props.icon} /> : null}
          {props.title ? <h2 className={styles.title}>{props.title}</h2> : null}
        </div>
        {props.children}
        <div className={styles.actions}>{props.actions}</div>
      </dialog>
    </div>,
    document.body,
  );
}
