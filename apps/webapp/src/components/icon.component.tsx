import classNames from "classnames";
import styles from "./icon.module.css";
import iconsStyles from "./icons.module.css";

const ICON_CLASSES = {
  accept: iconsStyles.accept,
  addToStage: iconsStyles.addToStage,
  animatedWaiting: iconsStyles.animatedWaiting,
  archive: iconsStyles.archive,
  asc: iconsStyles.asc,
  blocking: iconsStyles.blocking,
  browseFiles: iconsStyles.browseFiles,
  character: iconsStyles.character,
  characterLine: iconsStyles.characterLine,
  chevronLeftDouble: iconsStyles.chevronLeftDouble,
  chevronRightDouble: iconsStyles.chevronRightDouble,
  cueLine: iconsStyles.cueLine,
  cueMovement: iconsStyles.cueMovement,
  statusSaved: iconsStyles.statusSaved,
  statusUnsaved: iconsStyles.statusUnsaved,
  statusSaving: iconsStyles.statusSaving,
  statusError: iconsStyles.statusError,
  clear: iconsStyles.clear,
  command: iconsStyles.command,
  close: iconsStyles.close,
  decline: iconsStyles.decline,
  delete: iconsStyles.delete,
  desc: iconsStyles.desc,
  dotsVertical: iconsStyles.dotsVertical,
  downloadCloud: iconsStyles.downloadCloud,
  downloadFile: iconsStyles.downloadFile,
  dragNdrop: iconsStyles.dragNdrop,
  error: iconsStyles.error,
  filter: iconsStyles.filter,
  flipView: iconsStyles.flipView,
  freetextLine: iconsStyles.freetextLine,
  grab: iconsStyles.grab,
  hardDrive: iconsStyles.hardDrive,
  heading: iconsStyles.heading,
  help: iconsStyles.help,
  import: iconsStyles.import,
  info: iconsStyles.info,
  install: iconsStyles.install,
  layerSingle: iconsStyles.layerSingle,
  layoutFloat: iconsStyles.layoutFloat,
  layoutLeft: iconsStyles.layoutLeft,
  layoutRight: iconsStyles.layoutRight,
  memorize: iconsStyles.memorize,
  menu: iconsStyles.menu,
  navigate: iconsStyles.navigate,
  new: iconsStyles.new,
  newPlay: iconsStyles.newPlay,
  next: iconsStyles.next,
  notification: iconsStyles.notification,
  offline: iconsStyles.offline,
  online: iconsStyles.online,
  planning: iconsStyles.planning,
  play: iconsStyles.play,
  prop: iconsStyles.prop,
  previous: iconsStyles.previous,
  redo: iconsStyles.redo,
  removeFromStage: iconsStyles.removeFromStage,
  save: iconsStyles.save,
  script: iconsStyles.script,
  search: iconsStyles.search,
  settings: iconsStyles.settings,
  palette: iconsStyles.palette,
  translate: iconsStyles.translate,
  keyboard: iconsStyles.keyboard,
  signout: iconsStyles.signout,
  skipBack: iconsStyles.skipBack,
  skipForward: iconsStyles.skipForward,
  staging: iconsStyles.staging,
  timelinePosition: iconsStyles.timelinePosition,
  stop: iconsStyles.stop,
  triangleDown: iconsStyles.triangleDown,
  undo: iconsStyles.undo,
  user: iconsStyles.user,
  versions: iconsStyles.versions,
  view2d: iconsStyles.view2d,
  view3d: iconsStyles.view3d,
  voiceRecording: iconsStyles.voiceRecording,
  web: iconsStyles.web,
  wall: iconsStyles.wall,
  separator: iconsStyles.separator,
  door: iconsStyles.door,
  window: iconsStyles.window,
  seat: iconsStyles.seat,
  grid: iconsStyles.grid,
  zoomIn: iconsStyles.zoomIn,
  zoomOut: iconsStyles.zoomOut,
  reframe: iconsStyles.reframe,
};

export type IconValue = keyof typeof ICON_CLASSES;

export type IconSize = "small" | "medium" | "large";

export type IconColorMode = "primary" | "secondary" | "disabled";

export interface IconProps {
  value: IconValue;
  size: IconSize;
  mode: IconColorMode;
  customClassNames?: string[];
}

function Icon(props: IconProps) {
  return (
    <div
      className={classNames({
        [styles.icon]: true,
        [styles.sizeSmall]: props.size === "small",
        [styles.sizeMedium]: props.size === "medium",
        [styles.sizeLarge]: props.size === "large",
        [styles.primary]: props.mode === "primary",
        [styles.secondary]: props.mode === "secondary",
        [styles.disabled]: props.mode === "disabled",
        [ICON_CLASSES[props.value]]: true,
        ...(props.customClassNames ?? []).reduce(
          (acc, curr) => ({
            ...acc,
            [curr]: true,
          }),
          {},
        ),
      })}
    />
  );
}

export default Icon;
