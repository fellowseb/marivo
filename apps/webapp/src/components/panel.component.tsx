import type { CSSProperties, PropsWithChildren, Ref } from "react";
import Button from "./button.component";
import Icon, { type IconValue } from "./icon.component";
import styles from "./panel.module.css";
import classNames from "classnames";

interface PanelProps {
  title: string;
  icon: IconValue;
  closeLabel?: string;
  onClose?: () => void;
  /** docked mode: the cross becomes a collapse/expand toggle; collapsed hides the content */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  collapseLabel?: string;
  expandLabel?: string;
  /** ref on the header, used as drag handle by floating panels */
  headerRef?: Ref<HTMLDivElement>;
  className?: string;
  style?: CSSProperties;
}

function Panel(props: PropsWithChildren<PanelProps>) {
  const collapsible = props.onToggleCollapsed !== undefined;
  return (
    <div
      className={classNames({ [styles.panel]: true, [props.className ?? ""]: true })}
      style={props.style}
    >
      <div
        className={classNames({
          [styles.header]: true,
          [styles.dragHandle]: props.headerRef !== undefined,
        })}
        ref={props.headerRef}
      >
        <div className={styles.headerTitleIcon}>
          <Icon value={props.icon} mode="primary" size="small" />
          {props.title}
        </div>
        {collapsible ? (
          <Button
            icon="close"
            variant="discrete"
            ariaLabel={props.collapsed ? props.expandLabel : props.collapseLabel}
            title={props.collapsed ? props.expandLabel : props.collapseLabel}
            iconCustomClassNames={[styles.closeButton]}
            onClick={props.onToggleCollapsed}
          />
        ) : (
          <Button
            icon="close"
            variant="discrete"
            ariaLabel={props.closeLabel}
            title={props.closeLabel}
            iconCustomClassNames={[styles.closeButton]}
            onClick={props.onClose}
          />
        )}
      </div>
      {props.collapsed ? null : <div className={styles.content}>{props.children}</div>}
    </div>
  );
}

export default Panel;
