import Icon, { type IconValue } from "./icon.component";
import styles from "./toolbar.module.css";
import classNames from "classnames";

export interface ToolbarExclusiveOption {
  id: string;
  label: string;
  icon: IconValue;
  onAction: () => void;
}

interface ToolbarExclusiveGroupProps {
  /** accessible label of the group */
  label: string;
  /** id of the currently active option (exactly one is active) */
  activeId: string;
  options: ToolbarExclusiveOption[];
}

/**
 * A toolbar group of icon-only buttons with mutually exclusive states:
 * exactly one option is active (pushed) at a time, like a segmented control.
 * Used e.g. for the "Panels layout" dock left/right/float actions.
 */
function ToolbarExclusiveGroup(props: ToolbarExclusiveGroupProps) {
  return (
    <span className={styles.group} role="group" aria-label={props.label}>
      {props.options.map((option) => {
        const active = option.id === props.activeId;
        return (
          <button
            key={option.id}
            className={classNames({
              [styles.item]: true,
              [styles.active]: active,
            })}
            aria-pressed={active}
            aria-label={option.label}
            title={option.label}
            onClick={option.onAction}
          >
            <div className={styles.iconContainer}>
              <Icon size="small" mode="primary" value={option.icon} />
            </div>
          </button>
        );
      })}
    </span>
  );
}

export default ToolbarExclusiveGroup;
