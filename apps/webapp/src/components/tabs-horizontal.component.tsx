import { useState, type ReactElement, type ReactNode } from "react";
import styles from "./tabs-horizontal.module.css";
import classNames from "classnames";

interface HorizontalTabsProps {
  tabs: {
    name: string | ReactElement;
    ContentComponent: ReactNode;
  }[];
  containerClass?: string;
  onTabChange?: (tabIndex: number) => void;
  activeTab?: number;
}

/**
 * Horizontal tabs: the tab strip runs vertically on the LEFT side of the
 * content (as opposed to Tabs, where tabs are on top). Same API as Tabs.
 * Remount with a `key` to change the active tab programmatically.
 */
function HorizontalTabs(props: HorizontalTabsProps) {
  const [activeTab, setActiveTab] = useState(props.activeTab ?? 0);
  const handleTabClick = (tabIndex: number) => () => {
    setActiveTab(tabIndex);
    props.onTabChange?.(tabIndex);
  };
  return (
    <div
      className={classNames([
        styles.container,
        ...(props.containerClass ? [props.containerClass] : []),
      ])}
      role="tablist"
    >
      <div className={styles.tabsContainer}>
        {props.tabs.map((tab, tabIndex) => (
          <button
            key={tabIndex}
            type="button"
            role="tab"
            aria-selected={tabIndex === activeTab}
            className={classNames({
              [styles.tab]: true,
              [styles.active]: tabIndex === activeTab,
              [styles.inactive]: tabIndex !== activeTab,
            })}
            onClick={handleTabClick(tabIndex)}
          >
            {tab.name}
          </button>
        ))}
      </div>
      <div className={styles.contentContainer} role="tabpanel">
        {props.tabs[activeTab].ContentComponent}
      </div>
    </div>
  );
}

export default HorizontalTabs;
