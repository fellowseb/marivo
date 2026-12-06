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
    onAction: () => void;
  }[];
}

export interface ToolbarProps {
  definition: ToolbarDefinition;
}

function Toolbar(props: ToolbarProps) {
  return (
    <div className={styles.container}>
      {props.definition.items.map(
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
      )}
    </div>
  );
}

export default Toolbar;
