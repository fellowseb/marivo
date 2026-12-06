import { Fragment } from "react";
import styles from "./toolbar.module.css";
import type { IconValue } from "./icon.component";
import Icon from "./icon.component";
import ToolbarExclusiveGroup, {
  type ToolbarExclusiveOption,
} from "./toolbar-exclusive-group.component";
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

export interface ToolbarItemDefinition {
  id: string;
  label: string;
  icon: IconValue;
  disabled: boolean;
  active?: boolean;
  iconOnly?: boolean;
  tooltip?: string;
  onAction: () => void;
}

export interface ToolbarExclusiveGroupDefinition {
  type: "exclusive-group";
  id: string;
  /** accessible label of the group */
  label: string;
  /** id of the currently active option (exactly one is active) */
  activeId: string;
  options: ToolbarExclusiveOption[];
}

export interface ToolbarDefinition {
  items: (ToolbarItemDefinition | ToolbarExclusiveGroupDefinition)[];
}

export interface ToolbarProps {
  definition: ToolbarDefinition;
}

function Toolbar(props: ToolbarProps) {
  const items = props.definition.items;
  return (
    <div className={styles.container}>
      {items.map((item, i) => {
        const isGroup = "type" in item;
        const prevIsGroup = i > 0 && "type" in items[i - 1];
        // separator between a plain item and an exclusive group
        const separator = isGroup !== prevIsGroup && i > 0;
        if (isGroup) {
          return (
            <Fragment key={item.id}>
              {separator ? <span className={styles.separator} aria-hidden /> : null}
              <ToolbarExclusiveGroup
                label={item.label}
                activeId={item.activeId}
                options={item.options}
              />
            </Fragment>
          );
        }
        return (
          <Fragment key={item.id}>
            {separator ? <span className={styles.separator} aria-hidden /> : null}
            <ToolbarItem
              label={item.label}
              icon={item.icon}
              disabled={item.disabled}
              active={item.active}
              iconOnly={item.iconOnly}
              tooltip={item.tooltip}
              onAction={item.onAction}
            />
          </Fragment>
        );
      })}
    </div>
  );
}

export default Toolbar;
