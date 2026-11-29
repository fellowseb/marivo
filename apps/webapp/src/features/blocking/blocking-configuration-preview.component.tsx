import VisualPreview from "./blocking-visual-preview.component";
import { STAGE_COLORS } from "./blocking.config";
import { activeConfiguration } from "./stage-state.lib";
import type { StageElement } from "./stage-plan.models";

const PREVIEW_SIZE_PX = 72;

interface ConfigurationPreviewProps {
  el: StageElement;
}

/**
 * Small 2D preview of the element's active configuration (#238), shown in
 * the Details pane of the stage directions panel.
 */
export function ConfigurationPreview(props: ConfigurationPreviewProps) {
  const { el } = props;
  const cfg = activeConfiguration(el);
  return (
    <VisualPreview
      kind={el.kind}
      visualId={cfg?.visualId ?? (el.kind === "character" ? "character-base" : "prop-rect")}
      color={
        cfg?.color ??
        (el.kind === "character" ? STAGE_COLORS.character : (el.color ?? STAGE_COLORS.prop))
      }
      widthMm={cfg?.widthMm ?? el.widthMm ?? 800}
      heightMm={cfg?.heightMm ?? el.heightMm ?? 600}
      sizePx={PREVIEW_SIZE_PX}
    />
  );
}

export default ConfigurationPreview;
