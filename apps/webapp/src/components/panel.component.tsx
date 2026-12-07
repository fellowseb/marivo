import type { CSSProperties, PropsWithChildren, Ref } from "react";
import { useTranslation } from "react-i18next";
import Button from "./button.component";
import Icon, { type IconValue } from "./icon.component";
import styles from "./panel.module.css";
import classNames from "classnames";

/** props a page's panel must forward to Panel to participate in the
    side-panels dock (collapse in docked mode, drag handle when floating) */
export interface PanelDockProps {
  /** docked mode: no cross, the header itself toggles collapse/expand and
      shows a triangle (up = expanded, down = collapsed) */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** ref on the header, used as drag handle by floating panels */
  headerRef?: Ref<HTMLDivElement>;
}

interface PanelProps extends PanelDockProps {
  title: string;
  icon: IconValue;
  closeLabel?: string;
  onClose?: () => void;
  collapseLabel?: string;
  expandLabel?: string;
  className?: string;
  style?: CSSProperties;
}

function Panel(props: PropsWithChildren<PanelProps>) {
  const { t } = useTranslation("common");
  const collapseLabel = props.collapseLabel ?? t("collapsePanel");
  const expandLabel = props.expandLabel ?? t("expandPanel");
  const closeLabel = props.closeLabel ?? t("close");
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
          [styles.collapsibleHeader]: collapsible,
        })}
        ref={props.headerRef}
        onClick={collapsible ? props.onToggleCollapsed : undefined}
        onKeyDown={
          collapsible
            ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  props.onToggleCollapsed?.();
                }
              }
            : undefined
        }
        tabIndex={collapsible ? 0 : undefined}
        role={collapsible ? "button" : undefined}
        aria-expanded={collapsible ? !props.collapsed : undefined}
        aria-label={collapsible ? (props.collapsed ? expandLabel : collapseLabel) : undefined}
        title={collapsible ? (props.collapsed ? expandLabel : collapseLabel) : undefined}
      >
        <div className={styles.headerTitleIcon}>
          <Icon value={props.icon} mode="primary" size="small" />
          {props.title}
        </div>
        {collapsible ? (
          <Icon
            value="triangleDown"
            mode="primary"
            size="small"
            customClassNames={[styles.collapseTriangle, props.collapsed ? "" : styles.triangleUp]}
          />
        ) : (
          <Button
            icon="close"
            variant="discrete"
            ariaLabel={closeLabel}
            title={closeLabel}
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
