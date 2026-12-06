import { Fragment } from "react";
import styles from "./toolbar.module.css";
import type { IconValue } from "./icon.component";
import Icon from "./icon.component";
import classNames from "classnames";

interface ToolbarItemProps {
  label: string;
  icon: IconValue;
  disabled: boolean;
  /** pushed-down state (e.g. the active dock mode) */
  active?: boolean;
  /** render the icon only, keep the label as tooltip (used in floating panels mode) */
  iconOnly?: boolean;
  tooltip?: string;
  onAction: () => void;
}

function ToolbarItem(props: ToolbarItemProps) {
  return (
    <button
      className={classNames({
        [styles.item]: true,
        [styles.disabled]: !!props.disabled,
        [styles.active]: !!props.active,
      })}
      disabled={props.disabled}
      aria-pressed={props.active ?? false}
      aria-label={props.label}
      title={props.tooltip ?? props.label}
      onClick={props.onAction}
    >
      <div className={styles.iconContainer}>
        <Icon size="small" mode={props.disabled ? "disabled" : "primary"} value={props.icon} />
      </div>
      {props.iconOnly ? null : <span className={styles.label}>{props.label}</span>}
    </button>
  );
}

export interface ToolbarDefinition {
  items: {
    id: string;
    label: string;
    icon: IconValue;
    disabled: boolean;
    active?: boolean;
    iconOnly?: boolean;
    tooltip?: string;
    /** group consecutive items with the same group id (separator + a11y group) */
    group?: string;
    /** accessible label of the group, set on the group's first item */
    groupLabel?: string;
    onAction: () => void;
  }[];
}

export interface ToolbarProps {
  definition: ToolbarDefinition;
}

function Toolbar(props: ToolbarProps) {
  // group consecutive items sharing the same `group` id into a labelled
  // group, with a visual separator before each group
  const groups: { key: string; label?: string; items: ToolbarDefinition["items"] }[] = [];
  for (const item of props.definition.items) {
    const key = item.group ?? "";
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.items.push(item);
    } else {
      groups.push({ key, label: item.group ? item.groupLabel : undefined, items: [item] });
    }
  }
  return (
    <div className={styles.container}>
      {groups.map((group, gi) => {
        const items = group.items.map(
          ({ id, label, icon, disabled, active, iconOnly, tooltip, onAction }) => (
            <ToolbarItem
              key={id}
              label={label}
              icon={icon}
              disabled={disabled}
              active={active}
              iconOnly={iconOnly}
              tooltip={tooltip}
              onAction={onAction}
            />
          ),
        );
        return (
          <Fragment key={gi}>
            {gi > 0 && (group.label !== undefined || groups[gi - 1].label !== undefined) ? (
              <span className={styles.separator} aria-hidden />
            ) : null}
            {group.label !== undefined ? (
              <span className={styles.group} role="group" aria-label={group.label}>
                {items}
              </span>
            ) : (
              items
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

export default Toolbar;
